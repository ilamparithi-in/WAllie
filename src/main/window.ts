import { app, BrowserWindow, WebContentsView, Tray, Menu, Notification, session, dialog, nativeTheme } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { state } from './state';
import { getAppIcon, getAccountById, getAccountsWithLoadedStatus, getPreloadPath, getInitialWindowSize, isAccountLoaded, getActiveWindow } from './utils';
import { createAccountView, injectCustomCssForView, registerZoomShortcuts, registerContextMenu, handleExternalLinkClick } from './views';
import { safeDeleteExtensionDir } from './extensions';
import { saveAccounts, saveSettings } from './config';
import { TITLEBAR_HEIGHT, MACOS_TRAFFIC_LIGHT_POSITION } from '../shared/constants';
import { DEFAULT_MIN_WINDOW_WIDTH, DEFAULT_MIN_WINDOW_HEIGHT } from '../shared/types';
import { loadWindowState, saveWindowStateImmediate, debouncedSaveWindowState } from './windowState';
import { mt } from './i18n';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DRAWER_WIDTH = 450;

let closeTimeout: NodeJS.Timeout | null = null;
let resizeTimeout: NodeJS.Timeout | null = null;
let pendingMaximizeOnShow = false;

export { getInitialWindowSize };

export function applyActiveViewBoundsImmediately(aView: WebContentsView) {
  if (!state.mainWindow || state.mainWindow.isDestroyed() || !aView) return;
  const [w, h] = state.mainWindow.getContentSize();
  const scaleFactor = (state.globalSettings?.appScale || 100) / 100;
  const isFullScreen = state.mainWindow.isFullScreen() || state.isHtmlFullScreen;
  const scaledTitlebarHeight = isFullScreen ? 0 : Math.round(TITLEBAR_HEIGHT * scaleFactor);
  const scaledDrawerWidth = isFullScreen ? 0 : Math.round(state.settingsDrawerWidth * scaleFactor);
  const vWidth = w - scaledDrawerWidth;

  const hasError = state.accountErrors.has(state.activeAccountId);
  aView.setVisible(!hasError);
  aView.setBounds({
    x: 0,
    y: isFullScreen ? 0 : scaledTitlebarHeight,
    width: Math.max(0, vWidth),
    height: Math.max(0, h - (isFullScreen ? 0 : scaledTitlebarHeight)),
  });
  if (aView.webContents && !aView.webContents.isDestroyed()) {
    aView.webContents.invalidate();
  }
}

export function updateActiveViewBounds() {
  if (!state.mainWindow || state.mainWindow.isDestroyed()) return;

  if (resizeTimeout) {
    clearTimeout(resizeTimeout);
  }

  resizeTimeout = setTimeout(() => {
    if (!state.mainWindow || state.mainWindow.isDestroyed()) return;
    const aView = state.accountViews.get(state.activeAccountId);
    if (aView) {
      applyActiveViewBoundsImmediately(aView);
    }
    resizeTimeout = null;
  }, 50);
}

export async function switchActiveAccount(newAccountId: string) {
  if (!state.mainWindow || state.mainWindow.isDestroyed()) return;

  // Track active account history (MRU stack)
  state.accountHistory = state.accountHistory.filter((id) => id !== newAccountId);
  state.accountHistory.push(newAccountId);

  const currentView = state.accountViews.get(state.activeAccountId);
  const currentHasError = state.accountErrors.has(newAccountId);
  if (state.activeAccountId === newAccountId && currentView) {
    currentView.setVisible(!currentHasError);
    applyActiveViewBoundsImmediately(currentView);
    if (currentView.webContents && !currentView.webContents.isDestroyed() && !currentHasError) {
      currentView.webContents.focus();
    }
    return;
  }

  // Hide the previous active view cleanly without detaching from the window composition
  if (currentView && currentView !== state.accountViews.get(newAccountId)) {
    currentView.setVisible(false);
  }

  state.activeAccountId = newAccountId;
  let targetView = state.accountViews.get(newAccountId);

  if (!targetView) {
    const acc = getAccountById(newAccountId);
    if (acc) {
      targetView = await createAccountView(acc);
      state.accountViews.set(newAccountId, targetView);
    }
  }

  if (targetView) {
    // Add or bring the target view to the top of the stack
    state.mainWindow.contentView.addChildView(targetView);
    const errorDetails = state.accountErrors.get(newAccountId);
    if (errorDetails) {
      targetView.setVisible(false);
      state.mainWindow.webContents.send('account:load-error', errorDetails);
    } else {
      targetView.setVisible(true);
      applyActiveViewBoundsImmediately(targetView);
      updateActiveViewBounds();
      state.mainWindow.webContents.send('account:load-error-cleared', { accountId: newAccountId });
    }

    if (state.mainWindow?.isVisible() && targetView.webContents && !targetView.webContents.isDestroyed() && !errorDetails) {
      targetView.webContents.focus();
    }

    injectCustomCssForView(newAccountId, targetView.webContents);

    const zoomPercent = Math.round(targetView.webContents.getZoomFactor() * 100);
    state.mainWindow.webContents.send('zoom:changed', zoomPercent);
  }

  notifyAccountListChanged();
}

export async function initializeAccountsLoad() {
  await switchActiveAccount(state.activeAccountId);

  const preloadIds = state.globalSettings?.preloadAccountIds || [];
  if (preloadIds.length > 0) {
    console.log('Preloading configured accounts in the background...', preloadIds);
    for (const account of state.accounts) {
      if (account.id !== state.activeAccountId && !state.accountViews.has(account.id) && preloadIds.includes(account.id)) {
        createAccountView(account).then((view) => {
          state.accountViews.set(account.id, view);
          if (state.mainWindow && !state.mainWindow.isDestroyed()) {
            state.mainWindow.contentView.addChildView(view);
            view.setVisible(false);
          }
          console.log(`Preloaded account: ${account.name} (${account.id})`);
          notifyAccountListChanged();
        }).catch((err) => {
          console.error(`Failed to preload account ${account.name}:`, err);
        });
      }
    }
  }
}

export function animateSettingsTransition(targetOpen: boolean) {
  if (!state.mainWindow || state.mainWindow.isDestroyed()) return;

  if (closeTimeout) {
    clearTimeout(closeTimeout);
    closeTimeout = null;
  }

  if (resizeTimeout) {
    clearTimeout(resizeTimeout);
    resizeTimeout = null;
  }

  state.settingsOpen = targetOpen;
  state.settingsDrawerWidth = targetOpen ? DRAWER_WIDTH : 0;

  const aView = state.accountViews.get(state.activeAccountId);
  if (aView) {
    applyActiveViewBoundsImmediately(aView);
  } else {
    updateActiveViewBounds();
  }
}

export function enforceWindowMinimumSize(win?: BrowserWindow | null): void {
  const targetWin = win || state.mainWindow;
  if (!targetWin || targetWin.isDestroyed()) return;
  const unblocked = !!state.globalSettings?.unblockMinWindowSize;
  if (unblocked) {
    targetWin.setMinimumSize(0, 0);
  } else {
    targetWin.setMinimumSize(DEFAULT_MIN_WINDOW_WIDTH, DEFAULT_MIN_WINDOW_HEIGHT);
    if (!targetWin.isMaximized()) {
      const [w, h] = targetWin.getSize();
      if (w < DEFAULT_MIN_WINDOW_WIDTH || h < DEFAULT_MIN_WINDOW_HEIGHT) {
        const nextW = Math.max(w, DEFAULT_MIN_WINDOW_WIDTH);
        const nextH = Math.max(h, DEFAULT_MIN_WINDOW_HEIGHT);
        console.log(`[Window] Restoring window size from ${w}x${h} to minimum ${nextW}x${nextH} to prevent softlock`);
        targetWin.setSize(nextW, nextH);
      }
    }
  }
}

export function createMainWindow() {
  const windowState = loadWindowState();
  const unblocked = !!state.globalSettings?.unblockMinWindowSize;
  const appIcon = getAppIcon();
  state.mainWindow = new BrowserWindow({
    icon: appIcon,
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    minWidth: unblocked ? 0 : DEFAULT_MIN_WINDOW_WIDTH,
    minHeight: unblocked ? 0 : DEFAULT_MIN_WINDOW_HEIGHT,
    frame: false,
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: MACOS_TRAFFIC_LIGHT_POSITION } : {}),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111b21' : '#f0f2f5',
    show: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      visualZoom: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    } as any,
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    state.mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    state.mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  registerContextMenu(state.mainWindow.webContents);

  state.mainWindow.webContents.on('console-message', (event) => {
    console.log(`[Renderer Console] [${event.level}] ${event.message} (at ${event.sourceId}:${event.lineNumber})`);
  });

  state.mainWindow.once('ready-to-show', async () => {
    console.log('Main window ready-to-show, activeAccountId:', state.activeAccountId);
    try {
      state.mainWindow?.setIcon(appIcon);
    } catch {}
    enforceWindowMinimumSize(state.mainWindow);
    const startMinimized = Boolean(state.globalSettings?.startMinimized);

    if (windowState.x !== undefined && windowState.y !== undefined) {
      try {
        state.mainWindow?.setPosition(windowState.x, windowState.y);
      } catch (e) { }
    }

    if (!startMinimized) {
      if (windowState.isMaximized) {
        state.mainWindow?.maximize();
      }
      state.mainWindow?.show();
    } else {
      if (windowState.isMaximized) {
        pendingMaximizeOnShow = true;
      }
      setTimeout(() => {
        if (Notification.isSupported()) {
          const icon = getAppIcon();
          const notification = new Notification({
            title: 'WAllie',
            body: 'WAllie started minimized to the system tray.',
            icon: icon,
          });
          notification.on('click', () => {
            state.mainWindow?.show();
            state.mainWindow?.focus();
          });
          notification.show();
        }
      }, 1000);
    }

    if (state.globalSettings?.disclaimerAccepted) {
      await initializeAccountsLoad();
    } else {
      console.log('Legal disclaimer not yet accepted. Deferring account view load.');
    }
  });

  state.mainWindow.on('focus', () => {
    const activeView = state.accountViews.get(state.activeAccountId);
    if (activeView && !activeView.webContents.isDestroyed()) {
      if (!state.disclaimerOpen && !state.protocolPromptOpen) {
        activeView.webContents.focus();
      }
    }
  });

  state.mainWindow.on('show', () => {
    enforceWindowMinimumSize(state.mainWindow);
    if (pendingMaximizeOnShow) {
      pendingMaximizeOnShow = false;
      state.mainWindow?.maximize();
    }
    const activeView = state.accountViews.get(state.activeAccountId);
    if (activeView && !activeView.webContents.isDestroyed()) {
      applyActiveViewBoundsImmediately(activeView);
      if (!state.disclaimerOpen && !state.protocolPromptOpen) {
        activeView.webContents.focus();
      }
    }
  });

  state.mainWindow.on('blur', () => {
    for (const view of state.accountViews.values()) {
      if (view && !view.webContents.isDestroyed()) {
        view.webContents.send('zoom:ctrl-state-changed', false);
      }
    }
  });

  registerZoomShortcuts(state.mainWindow.webContents);

  state.mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const parsedUrl = new URL(url);
      const isLocalHost = parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1';
      const isAppUrl = process.env.VITE_DEV_SERVER_URL
        ? url.startsWith(process.env.VITE_DEV_SERVER_URL)
        : url.startsWith('file://') && (url.includes('renderer/index.html') || url.endsWith('index.html'));
      if (!isAppUrl && !isLocalHost) {
        event.preventDefault();
        if (url.startsWith('http://') || url.startsWith('https://')) {
          handleExternalLinkClick(url);
        }
      }
    } catch (err: any) {
      event.preventDefault();
    }
  });

  state.mainWindow.webContents.setWindowOpenHandler((details) => {
    if (details.url.startsWith('http://') || details.url.startsWith('https://')) {
      handleExternalLinkClick(details.url);
    }
    return { action: 'deny' };
  });

  state.mainWindow.on('resize', () => {
    updateActiveViewBounds();
    debouncedSaveWindowState(state.mainWindow);
  });

  state.mainWindow.on('move', () => {
    debouncedSaveWindowState(state.mainWindow);
  });

  state.mainWindow.on('maximize', () => {
    state.mainWindow?.webContents.send('window:maximized-changed', true);
    setTimeout(updateActiveViewBounds, 100);
    saveWindowStateImmediate(state.mainWindow);
  });

  state.mainWindow.on('unmaximize', () => {
    state.mainWindow?.webContents.send('window:maximized-changed', false);
    setTimeout(updateActiveViewBounds, 100);
    debouncedSaveWindowState(state.mainWindow);
  });

  state.mainWindow.on('enter-full-screen', () => {
    state.mainWindow?.webContents.send('window:fullscreen-changed', true);
    setTimeout(updateActiveViewBounds, 50);
  });

  state.mainWindow.on('leave-full-screen', () => {
    state.mainWindow?.webContents.send('window:fullscreen-changed', state.isHtmlFullScreen);
    setTimeout(updateActiveViewBounds, 50);
  });

  state.mainWindow.on('enter-html-full-screen', () => {
    state.isHtmlFullScreen = true;
    state.mainWindow?.webContents.send('window:fullscreen-changed', true);
    setTimeout(updateActiveViewBounds, 50);
  });

  state.mainWindow.on('leave-html-full-screen', () => {
    state.isHtmlFullScreen = false;
    const isWinFs = state.mainWindow?.isFullScreen() ?? false;
    state.mainWindow?.webContents.send('window:fullscreen-changed', isWinFs);
    setTimeout(updateActiveViewBounds, 50);
  });

  state.mainWindow.on('close', (event) => {
    saveWindowStateImmediate(state.mainWindow);
    if (state.settingsWindow && !state.settingsWindow.isDestroyed()) {
      try {
        state.settingsWindow.close();
      } catch (e) { }
    }
    if (state.mainWindow && !(app as any).isQuitting && !state.isQuitting) {
      if (state.globalSettings?.closeToTray) {
        event.preventDefault();
        state.mainWindow.hide();
        if (Notification.isSupported()) {
          const icon = getAppIcon();
          const notification = new Notification({
            title: 'WAllie',
            body: 'WAllie minimized to the system tray and is still running.',
            icon: icon,
          });
          notification.on('click', () => {
            state.mainWindow?.show();
            state.mainWindow?.focus();
          });
          notification.show();
        }
      } else {
        (app as any).isQuitting = true;
        state.isQuitting = true;
        app.quit();
      }
    }
  });
}

export function updateTrayMenu() {
  if (!state.tray) return;
  state.tray.setToolTip(mt('main:tray.tooltip'));

  const contextMenu = Menu.buildFromTemplate([
    {
      label: mt('main:tray.showWhatsApp'),
      click: () => {
        state.mainWindow?.show();
        state.mainWindow?.focus();
      },
    },
    { type: 'separator' },
    {
      label: mt('main:tray.quit'),
      click: () => {
        (app as any).isQuitting = true;
        state.isQuitting = true;
        app.quit();
      },
    },
  ]);

  state.tray.setContextMenu(contextMenu);
}

export function createTray() {
  const icon = getAppIcon({ width: 16, height: 16 });

  state.tray = new Tray(icon);
  updateTrayMenu();
  state.tray.on('click', () => {
    if (state.mainWindow?.isVisible()) {
      state.mainWindow.hide();
    } else {
      state.mainWindow?.show();
      state.mainWindow?.focus();
    }
  });
}

export function toggleDevToolsForAccount(accountId: string) {
  const view = state.accountViews.get(accountId);
  if (!view || view.webContents.isDestroyed()) return;

  if (view.webContents.isDevToolsOpened()) {
    view.webContents.closeDevTools();
  } else {
    view.webContents.openDevTools({ mode: 'detach' });
  }
}

export async function removeAccountLogic(id: string): Promise<boolean> {
  if (state.accounts.length <= 1) return false;
  const account = getAccountById(id);
  if (!account) return false;

  // Always show confirmation prompt when trying to delete
  const parentWindow = getActiveWindow();

  const choice = await dialog.showMessageBox(parentWindow!, {
    type: 'warning',
    buttons: [
      mt('main:dialogs.confirmRemoveAccount.cancel'),
      mt('main:dialogs.confirmRemoveAccount.remove'),
    ],
    defaultId: 0,
    cancelId: 0,
    title: mt('main:dialogs.confirmRemoveAccount.title'),
    message: mt('main:dialogs.confirmRemoveAccount.message', { name: account.name }),
    detail: mt('main:dialogs.confirmRemoveAccount.detail'),
  });

  if (choice.response !== 1) {
    return false;
  }

  if (account.extensions && account.extensions.length > 0) {
    for (const ext of account.extensions) {
      try {
        safeDeleteExtensionDir(ext.path);
      } catch (err) {
        console.error(`Failed to delete extension directory ${ext.path}:`, err);
      }
    }
  }

  const accountSession = session.fromPartition(account.partition);
  try {
    await accountSession.clearStorageData();
  } catch (err) {
    console.error(`Failed to clear session storage:`, err);
  }

  state.accounts = state.accounts.filter((a) => a.id !== id);
  await saveAccounts();

  if (state.globalSettings) {
    let settingsChanged = false;
    if (state.globalSettings.preloadAccountIds && state.globalSettings.preloadAccountIds.includes(id)) {
      state.globalSettings.preloadAccountIds = state.globalSettings.preloadAccountIds.filter((accId) => accId !== id);
      settingsChanged = true;
    }
    if (state.globalSettings.defaultProtocolAccountId === id) {
      state.globalSettings.defaultProtocolAccountId = 'ask';
      settingsChanged = true;
    }
    if (settingsChanged) {
      await saveSettings(state.globalSettings);
      if (state.mainWindow && !state.mainWindow.isDestroyed()) {
        state.mainWindow.webContents.send('settings:global-changed', state.globalSettings);
      }
      if (state.settingsWindow && !state.settingsWindow.isDestroyed()) {
        state.settingsWindow.webContents.send('settings:global-changed', state.globalSettings);
      }
    }
  }

  const view = state.accountViews.get(id);
  if (view) {
    try {
      (view as any)._cleanup?.();
    } catch (e) { }

    if (view.webContents && !view.webContents.isDestroyed()) {
      try {
        view.webContents.closeDevTools();
      } catch (e) { }
      try {
        (view.webContents as any).destroy();
      } catch (e) { }
    }
    if (state.activeAccountId === id && state.mainWindow && !state.mainWindow.isDestroyed()) {
      try {
        state.mainWindow.contentView.removeChildView(view);
      } catch (e) { }
    }
    state.accountViews.delete(id);
    state.accountErrors.delete(id);
    state.accountLoading.delete(id);
  }

  state.accountHistory = state.accountHistory.filter((accId) => accId !== id);

  if (state.activeAccountId === id) {
    let targetAccountId = '';
    for (let i = state.accountHistory.length - 1; i >= 0; i--) {
      const candidateId = state.accountHistory[i];
      if (candidateId !== id && state.accounts.some((a) => a.id === candidateId)) {
        targetAccountId = candidateId;
        break;
      }
    }
    if (!targetAccountId) {
      const loadedCandidate = state.accounts.find((a) => a.id !== id && isAccountLoaded(a.id));
      targetAccountId = loadedCandidate?.id || state.accounts.find((a) => a.id !== id)?.id || state.accounts[0]?.id;
    }
    if (targetAccountId) {
      await switchActiveAccount(targetAccountId);
    }
  } else {
    notifyAccountListChanged();
  }
  return true;
}

export function notifyAccountListChanged() {
  if (state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('account:list-changed', getAccountsWithLoadedStatus(), state.activeAccountId);
  }
  if (state.settingsWindow && !state.settingsWindow.isDestroyed()) {
    state.settingsWindow.webContents.send('account:list-changed', getAccountsWithLoadedStatus(), state.activeAccountId);
  }
}

export {
  openAuxiliaryWindow,
  closeAuxiliaryWindow,
  openSettingsWindow,
  openAddAccountWindow,
  openDisclaimerWindow,
  openProtocolPromptWindow,
  openAvatarZoomWindow,
} from './auxiliaryWindows';

export function closeSettingsWindow() {
  if (state.settingsWindow && !state.settingsWindow.isDestroyed()) {
    state.settingsWindow.close();
  }
  state.settingsWindow = null;
}

export async function unloadAccountLogic(id: string): Promise<boolean> {
  const account = getAccountById(id);
  if (!account) return false;

  const view = state.accountViews.get(id);
  if (view) {
    try {
      (view as any)._cleanup?.();
    } catch (e) { }

    if (state.mainWindow && !state.mainWindow.isDestroyed()) {
      try {
        state.mainWindow.contentView.removeChildView(view);
      } catch (e) { }
    }
    if (view.webContents && !view.webContents.isDestroyed()) {
      try {
        view.webContents.closeDevTools();
      } catch (e) { }
      try {
        (view.webContents as any).destroy();
      } catch (e) { }
    }
    state.accountViews.delete(id);
    state.accountErrors.delete(id);
    state.accountLoading.delete(id);
  }

  // Remove the unloaded account from active history
  state.accountHistory = state.accountHistory.filter((accId) => accId !== id);

  if (state.activeAccountId === id) {
    // Switch to the previous account in order (last active account)
    let targetAccountId = '';
    for (let i = state.accountHistory.length - 1; i >= 0; i--) {
      const candidateId = state.accountHistory[i];
      if (candidateId !== id && state.accounts.some((a) => a.id === candidateId)) {
        targetAccountId = candidateId;
        break;
      }
    }

    if (!targetAccountId) {
      const loadedCandidate = state.accounts.find((a) => a.id !== id && isAccountLoaded(a.id));
      targetAccountId = loadedCandidate?.id || state.accounts.find((a) => a.id !== id)?.id || state.accounts[0]?.id;
    }

    if (targetAccountId && targetAccountId !== id) {
      await switchActiveAccount(targetAccountId);
    }
  } else {
    notifyAccountListChanged();
  }

  return true;
}

export async function loadAccountLogic(id: string): Promise<boolean> {
  const account = getAccountById(id);
  if (!account) return false;

  if (isAccountLoaded(id)) {
    return true;
  }

  if (state.activeAccountId === id) {
    await switchActiveAccount(id);
  } else {
    try {
      const view = await createAccountView(account);
      state.accountViews.set(id, view);
      if (state.mainWindow && !state.mainWindow.isDestroyed()) {
        state.mainWindow.contentView.addChildView(view);
        view.setVisible(false);
      }
      notifyAccountListChanged();
    } catch (err) {
      console.error(`Failed to load account ${account.name}:`, err);
      return false;
    }
  }
  return true;
}
