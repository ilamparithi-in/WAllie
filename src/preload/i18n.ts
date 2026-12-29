const { ipcRenderer } = require('electron');
import type { PreloadStrings } from '../shared/i18n/languages';

const DEFAULT_PRELOAD_STRINGS: PreloadStrings = {
  dir: 'ltr',
  devToolsTitle: 'DevTools',
  defaultAccountBadge: 'Account',
  pinStayOnTop: 'Pin (Stay on Top)',
  minimize: 'Minimize',
  maximize: 'Maximize',
  close: 'Close',
  clickToReopenPrompt: 'Click to reopen prompt',
  dismiss: 'Dismiss',
  webstoreAddToWallie: 'Install in WAllie',
  webstoreInstalling: 'Installing...',
  webstoreAdded: 'Installed ✓',
  webstoreInstallError: 'Failed. Try Again',
};

let currentStrings: PreloadStrings = { ...DEFAULT_PRELOAD_STRINGS };
const listeners = new Set<(strings: PreloadStrings) => void>();
let initialized = false;

export function getPreloadI18n(): PreloadStrings {
  if (!initialized) {
    initialized = true;
    ipcRenderer
      .invoke('i18n:get-preload-strings')
      .then((strings: PreloadStrings | undefined) => {
        if (strings && typeof strings === 'object') {
          currentStrings = { ...DEFAULT_PRELOAD_STRINGS, ...strings };
          for (const cb of listeners) cb(currentStrings);
        }
      })
      .catch(() => {});

    ipcRenderer.on('i18n:preload-strings-changed', (_event: unknown, strings: PreloadStrings | undefined) => {
      if (strings && typeof strings === 'object') {
        currentStrings = { ...DEFAULT_PRELOAD_STRINGS, ...strings };
        for (const cb of listeners) cb(currentStrings);
      }
    });
  }
  return currentStrings;
}

export function onPreloadI18nChange(callback: (strings: PreloadStrings) => void): () => void {
  getPreloadI18n();
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
