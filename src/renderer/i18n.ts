import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  I18N_NAMESPACES,
  getLanguageDirection,
  resolveLocale,
} from '../shared/i18n/languages';
import { getLoadedLocaleResources } from '../shared/i18n/resources';

let initialized = false;

export function applyDocumentLocale(locale: string): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.documentElement.dir = getLanguageDirection(locale);
}

export function initRendererI18n(initialLocale?: string): typeof i18next {
  if (initialized) return i18next;
  const { resources, availableCodes } = getLoadedLocaleResources();
  const navLocale = typeof navigator !== 'undefined' ? navigator.language : 'en';
  const resolved = resolveLocale(initialLocale || 'system', navLocale, availableCodes);

  i18next.use(initReactI18next).init({
    resources,
    lng: resolved,
    fallbackLng: 'en',
    ns: [...I18N_NAMESPACES],
    defaultNS: 'common',
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
    returnNull: false,
    returnEmptyString: false,
  });

  applyDocumentLocale(resolved);
  initialized = true;
  return i18next;
}

export async function setRendererLocale(resolvedLocale: string): Promise<void> {
  if (!initialized) {
    initRendererI18n(resolvedLocale);
    return;
  }
  const { availableCodes } = getLoadedLocaleResources();
  const resolved = resolveLocale(resolvedLocale, typeof navigator !== 'undefined' ? navigator.language : 'en', availableCodes);
  if (i18next.language !== resolved) {
    await i18next.changeLanguage(resolved);
  }
  applyDocumentLocale(resolved);
}

export function getActiveLocale(): string {
  return i18next.language || (typeof navigator !== 'undefined' ? navigator.language : 'en');
}

export default i18next;
