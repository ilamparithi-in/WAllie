import i18next, { type i18n as I18nInstance } from 'i18next';
import {
  I18N_NAMESPACES,
  getLanguageDirection,
  resolveLocale,
  type LocaleInfo,
  type PreloadStrings,
  type SandboxStrings,
} from '../shared/i18n/languages';
import { getLoadedLocaleResources } from '../shared/i18n/resources';

let mainI18n: I18nInstance | null = null;
let startupResolvedLocale = 'en';
let currentPreferred = 'system';
let systemLocaleSnapshot = 'en';

export function getMainI18n(): I18nInstance {
  if (!mainI18n) {
    return initMainI18n('system', 'en');
  }
  return mainI18n;
}

export function initMainI18n(preferred: string | undefined, systemLocale: string | undefined): I18nInstance {
  const { resources, availableCodes } = getLoadedLocaleResources();
  currentPreferred = preferred && preferred.trim() ? preferred.trim() : 'system';
  systemLocaleSnapshot = systemLocale && systemLocale.trim() ? systemLocale.trim() : 'en';

  const resolved = resolveLocale(currentPreferred, systemLocaleSnapshot, availableCodes);
  startupResolvedLocale = resolved;

  const instance = i18next.createInstance();
  instance.init({
    resources,
    lng: resolved,
    fallbackLng: 'en',
    ns: [...I18N_NAMESPACES],
    defaultNS: 'common',
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
    returnEmptyString: false,
    initAsync: false,
  });

  mainI18n = instance;
  return instance;
}

export async function changeMainLanguage(preferred: string | undefined): Promise<LocaleInfo> {
  const { availableCodes } = getLoadedLocaleResources();
  currentPreferred = preferred && preferred.trim() ? preferred.trim() : 'system';
  const resolved = resolveLocale(currentPreferred, systemLocaleSnapshot, availableCodes);
  const instance = getMainI18n();
  if (instance.language !== resolved) {
    await instance.changeLanguage(resolved);
  }
  return getMainLocaleInfo();
}

export function getMainLocale(): string {
  return getMainI18n().language || 'en';
}

export function getMainLocaleInfo(): LocaleInfo {
  const { availableLanguages } = getLoadedLocaleResources();
  const resolved = getMainLocale();
  return {
    preferred: currentPreferred,
    resolved,
    startupLocale: startupResolvedLocale,
    dir: getLanguageDirection(resolved),
    availableLanguages,
    needsRestartForExtensions: resolved !== startupResolvedLocale,
  };
}

export function mt(key: string, options?: Record<string, unknown>): string {
  const i18n = getMainI18n();
  return options ? String(i18n.t(key, options)) : String(i18n.t(key));
}

export function getPreloadStrings(): PreloadStrings {
  const resolved = getMainLocale();
  return {
    dir: getLanguageDirection(resolved),
    devToolsTitle: mt('main:preload.devToolsTitle'),
    defaultAccountBadge: mt('main:preload.defaultAccountBadge'),
    pinStayOnTop: mt('main:preload.pinStayOnTop'),
    minimize: mt('main:preload.minimize'),
    maximize: mt('main:preload.maximize'),
    close: mt('main:preload.close'),
    clickToReopenPrompt: mt('main:preload.clickToReopenPrompt'),
    dismiss: mt('main:preload.dismiss'),
    webstoreAddToWallie: mt('main:preload.webstoreAddToWallie'),
    webstoreInstalling: mt('main:preload.webstoreInstalling'),
    webstoreAdded: mt('main:preload.webstoreAdded'),
    webstoreInstallError: mt('main:preload.webstoreInstallError'),
  };
}

export function getSandboxStrings(domain: string): SandboxStrings {
  const resolved = getMainLocale();
  const defaultBrowserName = mt('main:sandbox.defaultBrowserName');
  const displayDomain = domain || defaultBrowserName;
  return {
    dir: getLanguageDirection(resolved),
    windowTitle: mt('main:sandbox.windowTitle', { domain: displayDomain }),
    defaultBrowserName,
    pageTitle: mt('main:sandbox.pageTitle'),
    backTitle: mt('main:sandbox.backTitle'),
    forwardTitle: mt('main:sandbox.forwardTitle'),
    refreshTitle: mt('main:sandbox.refreshTitle'),
    loadingTitle: mt('main:sandbox.loadingTitle'),
    certTitleDefault: mt('main:sandbox.certTitleDefault'),
    certTitleSecure: mt('main:sandbox.certTitleSecure'),
    certTitleInsecure: mt('main:sandbox.certTitleInsecure'),
    urlPlaceholder: mt('main:sandbox.urlPlaceholder'),
    privacyBadge: mt('main:sandbox.privacyBadge'),
    privacyTooltip: mt('main:sandbox.privacyTooltip'),
    copiedPill: mt('main:sandbox.copiedPill'),
    copyUrlTitle: mt('main:sandbox.copyUrlTitle'),
    moreOptionsTitle: mt('main:sandbox.moreOptionsTitle'),
  };
}
