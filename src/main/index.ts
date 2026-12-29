import { app, session, BrowserWindow } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { state } from './state';
import { loadSettings, loadAccounts } from './config';
import { NOTIFICATION_HISTORY_FILE } from './notificationHistory';
import { registerIpcHandlers } from './ipc';
import { createMainWindow, createTray } from './window';
import { saveWindowStateImmediate } from './windowState';
import { checkForWebStoreUpdates, syncAllAccountsBuiltinExtensions } from './extensions';
import { initTheme } from './theme';
import { initMainI18n } from './i18n';
import { startDevBridge } from './devBridge';
import { getDesktopEntryName } from './utils';

// Memory & CPU Optimization flags & Touchpad / Pinch Gestures
app.commandLine.appendSwitch('enable-pinch');
if (process.platform === 'linux') {
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === 'wayland') {
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
    app.commandLine.appendSwitch('enable-features', 'UseOzonePlatform,WaylandWindowDecorations,TouchpadPinch,PinchToZoom');
  } else {
    app.commandLine.appendSwitch('enable-features', 'TouchpadPinch,PinchToZoom');
  }
} else {
  app.commandLine.appendSwitch('enable-features', 'TouchpadPinch,PinchToZoom');
}
app.commandLine.appendSwitch('disable-features', 'TranslateUI,WaylandColorManagement');

// Configure userData path: If running inside a Snap, point Chromium session & cache storage
// to SNAP_USER_COMMON (~/snap/wallie/common/chromium-data) so heavy WhatsApp Web caches
// are not duplicated across revision updates.
if (process.env.SNAP_USER_COMMON) {
  const commonUserData = path.join(process.env.SNAP_USER_COMMON, 'chromium-data');
  try {
    fs.mkdirSync(commonUserData, { recursive: true });
    // Migrate existing partitions from revision folder to common if present
    if (process.env.SNAP_USER_DATA) {
      const oldPartitions = path.join(process.env.SNAP_USER_DATA, 'Partitions');
      const newPartitions = path.join(commonUserData, 'Partitions');
      if (fs.existsSync(oldPartitions) && !fs.existsSync(newPartitions)) {
        try {
          fs.renameSync(oldPartitions, newPartitions);
          console.log('[Snap] Successfully migrated session partitions to SNAP_USER_COMMON');
        } catch (migErr) {
          console.warn('[Snap] Could not move partitions to SNAP_USER_COMMON:', migErr);
        }
      }
    }
  } catch (err) {
    console.error('[Snap] Failed to initialize SNAP_USER_COMMON directory:', err);
  }
  app.name = 'WAllie';
  app.setPath('userData', commonUserData);
} else {
  // Set application name and keep lowercase userData directory outside Snap
  const originalUserData = app.getPath('userData');
  app.name = 'WAllie';
  app.setPath('userData', originalUserData);
}

if (process.platform === 'linux') {
  (app as any).setDesktopName(getDesktopEntryName());
}

// Load initial configuration accounts and settings
state.accounts = loadAccounts();
state.activeAccountId = state.accounts[0].id;
state.accountHistory = [state.accounts[0].id];
state.globalSettings = loadSettings();

// Disable hardware acceleration if config specifies before app gets ready
if (!state.globalSettings.hardwareAcceleration) {
  app.disableHardwareAcceleration();
}

// Align Chromium UI locale (used by standalone extensions' chrome.i18n and native OS widgets)
// when the user explicitly selects a non-system language in WAllie Settings.
if (state.globalSettings.language && state.globalSettings.language !== 'system') {
  app.commandLine.appendSwitch('lang', state.globalSettings.language);
}

// Enforce single-instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (state.mainWindow) {
      if (state.mainWindow.isMinimized()) state.mainWindow.restore();
      state.mainWindow.show();
      state.mainWindow.focus();

      const protocolUrl = commandLine.find(arg => arg.startsWith('whatsapp://') || arg.startsWith('wallie://'));
      if (protocolUrl) {
        console.log(`Received protocol URL in second-instance: ${protocolUrl}`);
        state.mainWindow.webContents.send('protocol:received-url', protocolUrl);
      }
    } else {
      const protocolUrl = commandLine.find(arg => arg.startsWith('whatsapp://') || arg.startsWith('wallie://'));
      if (protocolUrl) {
        state.pendingProtocolUrl = protocolUrl;
      }
    }
  });

  const startupUrl = process.argv.find(arg => arg.startsWith('whatsapp://') || arg.startsWith('wallie://'));
  if (startupUrl) {
    state.pendingProtocolUrl = startupUrl;
  }
}

// Register all main IPC listeners
registerIpcHandlers();

if (gotTheLock) {
  app.whenReady().then(async () => {
    initMainI18n(state.globalSettings?.language, app.getLocale());
    initTheme();

    // Register custom protocol clients
    if (process.defaultApp) {
      if (process.argv.length >= 2) {
        const execArgs = [path.resolve(process.argv[1])];
        app.setAsDefaultProtocolClient('whatsapp', process.execPath, execArgs);
        app.setAsDefaultProtocolClient('wallie', process.execPath, execArgs);
      }
    } else {
      app.setAsDefaultProtocolClient('whatsapp');
      app.setAsDefaultProtocolClient('wallie');
    }

    // Content Security Policy for the main renderer window (React UI) and sandbox toolbar
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      if (details.url.startsWith('chrome-extension://')) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }
      const isSandbox = details.url.includes('sandbox');
      const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
      const scriptSrc = isDev ? "'self' 'unsafe-inline'" : "'self'";

      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            isSandbox
              ? "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:;"
              : `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https://*.whatsapp.net https://*.whatsapp.com; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' ws://localhost:* http://localhost:* ws://127.0.0.1:* http://127.0.0.1:* https://fonts.googleapis.com;${isDev ? " worker-src 'self' blob:;" : ""}`
          ]
        }
      });
    });

    await syncAllAccountsBuiltinExtensions().catch((err) => {
      console.warn('Failed to sync builtin extensions on launch:', err);
    });

    createMainWindow();
    createTray();

    // Dev bridge is strictly gated: never bundled in production, disabled in standard dev,
    // and only compiled/activated when explicitly launched via `npm run dev:bridge`
    if (typeof __ENABLE_DEV_BRIDGE__ !== 'undefined' && __ENABLE_DEV_BRIDGE__) {
      startDevBridge();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      } else {
        state.mainWindow?.show();
      }
    });

    // Background Web Store extension updates
    const triggerUpdateCheck = () => {
      if (state.globalSettings?.autoUpdateExtensions !== false) {
        checkForWebStoreUpdates().catch((err) => {
          console.error('Background Web Store extension update check failed:', err);
        });
      }
    };
    setTimeout(triggerUpdateCheck, 15000);
    setInterval(triggerUpdateCheck, 12 * 60 * 60 * 1000);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    (app as any).isQuitting = true;
    state.isQuitting = true;
    saveWindowStateImmediate(state.mainWindow);
    // Flush notification history immediately before exit
    if (state.notificationHistoryCache && state.historyFlushTimeout) {
      clearTimeout(state.historyFlushTimeout);
      try {
        const tempFile = `${NOTIFICATION_HISTORY_FILE}.tmp`;
        fs.writeFileSync(tempFile, JSON.stringify(state.notificationHistoryCache, null, 2), 'utf8');
        fs.renameSync(tempFile, NOTIFICATION_HISTORY_FILE);
      } catch (err) {
        console.error('Failed to flush notification history on quit:', err);
      }
    }
  });
}

export { notificationManager } from './notifications/index';
export { downloadManager } from './downloads';
