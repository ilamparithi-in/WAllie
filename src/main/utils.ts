import { nativeImage, NativeImage, WebContents, Session, screen, BrowserWindow, app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { state } from './state';
import { Account, DEFAULT_ACCOUNT_SETTINGS, DEFAULT_MIN_WINDOW_WIDTH, DEFAULT_MIN_WINDOW_HEIGHT, ToastAction, ToastPayload } from '../shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export {
  WHATSAPP_DOMAIN_REGEX,
  getTargetUrlIfLinkShim,
  getDomainFromUrl,
  isDomainTrusted,
  isWhatsAppUrl,
  isSafeHttpUrl,
  isBlockedHostname,
  isPrivateOrReservedIp,
  resolveAndValidateHost,
} from './urlUtils';

/**
 * Calculates initial window dimensions, ensuring the window fits within
 * the available display work area (avoiding taskbar/dock clipping and multi-monitor overflow).
 */
export function getInitialWindowSize(
  targetWidth: number,
  targetHeight: number,
  referenceWindow?: BrowserWindow | null,
  maxRatio = 0.9
): { width: number; height: number } {
  try {
    const electronScreen = screen as unknown as Electron.Screen;
    let display = electronScreen.getPrimaryDisplay();
    if (referenceWindow && !referenceWindow.isDestroyed()) {
      display = electronScreen.getDisplayMatching(referenceWindow.getBounds());
    }

    const { width: workWidth, height: workHeight } = display.workAreaSize;
    const maxWidth = Math.floor(workWidth * maxRatio);
    const maxHeight = Math.floor(workHeight * maxRatio);

    const minW = state.globalSettings?.unblockMinWindowSize ? 0 : DEFAULT_MIN_WINDOW_WIDTH;
    const minH = state.globalSettings?.unblockMinWindowSize ? 0 : DEFAULT_MIN_WINDOW_HEIGHT;

    return {
      width: Math.max(minW, Math.min(targetWidth, maxWidth)),
      height: Math.max(minH, Math.min(targetHeight, maxHeight)),
    };
  } catch (err) {
    console.error('Failed to calculate initial window size:', err);
    return { width: targetWidth, height: targetHeight };
  }
}

export function getPreloadPath(): string {
  return path.join(__dirname, '../preload/index.cjs');
}

export function getAccountById(id: string): Account | undefined {
  return state.accounts.find((a) => a.id === id);
}

export function isAccountLoaded(id: string): boolean {
  const view = state.accountViews.get(id);
  return Boolean(view && view.webContents && !view.webContents.isDestroyed());
}

export function getAccountsWithLoadedStatus(): Account[] {
  return state.accounts.map((acc) => ({
    ...acc,
    isLoaded: isAccountLoaded(acc.id),
  }));
}

export function focusActiveView(): void {
  if (!state.mainWindow?.isVisible()) return;
  if (state.settingsWindow && !state.settingsWindow.isDestroyed()) {
    return;
  }
  const activeView = state.accountViews.get(state.activeAccountId);
  if (activeView && activeView.webContents && !activeView.webContents.isDestroyed()) {
    activeView.webContents.focus();
  }
}

export function getActiveWindow(): BrowserWindow | undefined {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && !focused.isDestroyed()) return focused;
  if (state.settingsWindow && !state.settingsWindow.isDestroyed()) return state.settingsWindow;
  return state.mainWindow && !state.mainWindow.isDestroyed() ? state.mainWindow : undefined;
}



export function getAppIcon(size?: { width: number; height: number }): NativeImage {
  const candidatePaths = [
    path.join(__dirname, '../renderer/icon.png'),
    path.join(app.getAppPath(), 'dist/renderer/icon.png'),
    path.join(app.getAppPath(), 'public/icon.png'),
    path.join(app.getAppPath(), 'build/icon.png'),
    path.join(app.getAppPath(), 'build/icons/512x512.png'),
    path.join(process.resourcesPath || '', 'build/icons/512x512.png'),
  ];
  let icon: NativeImage | null = null;
  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        const buf = fs.readFileSync(p);
        if (buf && buf.length > 0) {
          const img = nativeImage.createFromBuffer(buf);
          if (!img.isEmpty()) {
            icon = img;
            break;
          }
        }
      }
    } catch {
      // Continue to next candidate
    }
  }
  if (!icon || icon.isEmpty()) {
    for (const p of candidatePaths) {
      try {
        const img = nativeImage.createFromPath(p);
        if (!img.isEmpty()) {
          icon = img;
          break;
        }
      } catch {}
    }
  }
  if (!icon || icon.isEmpty()) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="#00a884"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`;
    icon = nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
  }
  if (size) {
    icon = icon.resize(size);
  }
  return icon;
}

export function checkPermissionForAccount(
  account: Account,
  permission: string,
  mediaType?: string,
  mediaTypes: string[] = []
): boolean {
  const settings = account.settings || DEFAULT_ACCOUNT_SETTINGS;
  if (permission === 'notifications') {
    return settings.notificationsEnabled;
  }
  if (permission === 'media') {
    if (mediaTypes && mediaTypes.length > 0) {
      let granted = true;
      if (mediaTypes.includes('video') && !settings.cameraEnabled) {
        granted = false;
      }
      if (mediaTypes.includes('audio') && !settings.micEnabled) {
        granted = false;
      }
      return granted;
    }
    if (mediaType === 'video') return settings.cameraEnabled;
    if (mediaType === 'audio') return settings.micEnabled;
    return settings.cameraEnabled || settings.micEnabled;
  }
  if (permission === 'geolocation') {
    return !!settings.geolocationEnabled;
  }
  if (permission === 'clipboard-read') {
    return !!settings.clipboardReadEnabled;
  }
  if (
    permission === 'background-sync' ||
    permission === 'fullscreen' ||
    permission === 'durable-storage' ||
    permission === 'storage-access'
  ) {
    return true;
  }
  return false;
}

export function getAccountForWebContents(webContents: WebContents): Account | undefined {
  for (const [accId, view] of state.accountViews.entries()) {
    if (view.webContents === webContents) {
      return getAccountById(accId);
    }
  }
  return undefined;
}

type SessionCompletedListener = (details: Electron.OnCompletedListenerDetails) => void;
const sessionCompletedListeners = new WeakMap<Session, Set<SessionCompletedListener>>();

/**
 * Registers an `onCompleted` listener on an Electron Session without clobbering
 * other listeners (Electron's `webRequest.onCompleted` keeps only one callback
 * per session).
 */
export function registerSessionOnCompleted(sess: Session, listener: SessionCompletedListener): () => void {
  let listeners = sessionCompletedListeners.get(sess);
  if (!listeners) {
    listeners = new Set();
    sessionCompletedListeners.set(sess, listeners);
    sess.webRequest.onCompleted((details) => {
      const current = sessionCompletedListeners.get(sess);
      if (!current) return;
      for (const fn of current) {
        try {
          fn(details);
        } catch (err) {
          console.error('[webRequest] onCompleted listener threw:', err);
        }
      }
    });
  }
  listeners.add(listener);
  return () => {
    listeners?.delete(listener);
  };
}

let lastToastMessage = '';
let lastToastTime = 0;

export function showAppToast(
  message: string,
  url?: string,
  skipMainWindow = false,
  options?: { action?: ToastAction; durationMs?: number; guestAccountId?: string }
): void {
  const now = Date.now();
  if (message === lastToastMessage && now - lastToastTime < 1500) {
    return;
  }
  lastToastMessage = message;
  lastToastTime = now;

  if (state.isNavConfirmActive) {
    console.log('Nav confirmation active in main process, deferring toast:', message);
    state.deferredToasts.push({ message, url });
    return;
  }
  const payload: ToastPayload = {
    message,
    url,
    ...(options?.action ? { action: options.action } : {}),
    ...(options?.durationMs ? { durationMs: options.durationMs } : {}),
  };
  const activeView = state.accountViews.get(state.activeAccountId);

  // 1. Dispatch to mainWindow (for host UI, overlays, and modals)
  if (!skipMainWindow && state.mainWindow && !state.mainWindow.isDestroyed()) {
    state.mainWindow.webContents.send('toast:show', payload);
  }

  // 2. Dispatch to active guest view so when activeView is visible or becomes visible upon modal close,
  // the toast stays seamlessly on the screen without disappearing. If scoped to a specific account,
  // only forward to the guest view when that exact account is active.
  const shouldSendToActiveGuest =
    activeView &&
    !activeView.webContents.isDestroyed() &&
    (!options?.guestAccountId || options.guestAccountId === state.activeAccountId);
  if (shouldSendToActiveGuest) {
    activeView.webContents.send('toast:show', payload);
  }
}

import { parseGnomeFontName } from '../shared/fonts';
export { parseGnomeFontName };

let cachedDesktopFontName: string | null = null;
let cachedDesktopMonoFontName: string | null = null;

export async function getSystemDesktopFontName(): Promise<string> {
  if (cachedDesktopFontName !== null) {
    return cachedDesktopFontName;
  }
  try {
    const { exec } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execAsync = promisify(exec);
    const { stdout } = await execAsync('gsettings get org.gnome.desktop.interface font-name');
    cachedDesktopFontName = parseGnomeFontName(stdout);
  } catch {
    cachedDesktopFontName = '';
  }
  return cachedDesktopFontName || '';
}

export async function getSystemDesktopMonoFontName(): Promise<string> {
  if (cachedDesktopMonoFontName !== null) {
    return cachedDesktopMonoFontName;
  }
  try {
    const { exec } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execAsync = promisify(exec);
    const { stdout } = await execAsync('gsettings get org.gnome.desktop.interface monospace-font-name');
    cachedDesktopMonoFontName = parseGnomeFontName(stdout);
  } catch {
    cachedDesktopMonoFontName = '';
  }
  return cachedDesktopMonoFontName || '';
}

/**
 * Returns the directory for lightweight app configuration and JSON files.
 * In a Snap environment, returns $SNAP_USER_DATA (~/snap/wallie/<rev>) so configs
 * remain revision-tracked and safe for rollbacks.
 * Outside Snap, returns the standard Electron userData directory.
 */
export function getConfigDir(): string {
  if (process.env.SNAP_USER_DATA) {
    return process.env.SNAP_USER_DATA;
  }
  return app.getPath('userData');
}

/**
 * Returns the desktop entry name for system notifications and desktop integration.
 * In Snap, desktop entries follow the snap package name (e.g. 'wallie').
 */
export function getDesktopEntryName(): string {
  if (process.env.SNAP) {
    return process.env.SNAP_NAME || 'wallie';
  }
  return 'dev.ilamparithi.wallie';
}


