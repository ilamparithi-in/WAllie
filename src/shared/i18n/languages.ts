export const I18N_NAMESPACES = ['common', 'main', 'settings', 'dialogs'] as const;
export type I18nNamespace = (typeof I18N_NAMESPACES)[number];

export interface LanguageMetadata {
  code: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

export const RTL_LANGUAGE_PREFIXES = new Set([
  'ar',
  'dv',
  'fa',
  'he',
  'iw',
  'ku',
  'ps',
  'sd',
  'ug',
  'ur',
  'yi',
]);

/**
 * Curated display names for common Weblate locales.
 * Any additional locale JSON added by Weblate will still work automatically
 * using Intl.DisplayNames as a fallback.
 */
const KNOWN_NATIVE_NAMES: Record<string, string> = {
  en: 'English',
  'en-GB': 'English (UK)',
  'en-US': 'English (US)',
  ar: 'العربية',
  bn: 'বাংলা',
  ca: 'Català',
  cs: 'Čeština',
  da: 'Dansk',
  de: 'Deutsch',
  el: 'Ελληνικά',
  es: 'Español',
  fa: 'فارسی',
  fi: 'Suomi',
  fr: 'Français',
  he: 'עברית',
  hi: 'हिन्दी',
  hu: 'Magyar',
  id: 'Bahasa Indonesia',
  it: 'Italiano',
  ja: '日本語',
  ko: '한국어',
  ml: 'മലയാളം',
  nb: 'Norsk bokmål',
  nl: 'Nederlands',
  pl: 'Polski',
  pt: 'Português',
  'pt-BR': 'Português (Brasil)',
  'pt-PT': 'Português (Portugal)',
  ro: 'Română',
  ru: 'Русский',
  sv: 'Svenska',
  ta: 'தமிழ்',
  te: 'తెలుగు',
  th: 'ไทย',
  tr: 'Türkçe',
  uk: 'Українська',
  ur: 'اردو',
  vi: 'Tiếng Việt',
  'zh-CN': '简体中文',
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  'zh-TW': '繁體中文',
};

export function normalizeLocaleTag(tag: string | undefined | null): string {
  if (!tag || typeof tag !== 'string') return '';
  const cleaned = tag.trim().replace(/_/g, '-');
  if (!cleaned) return '';
  const parts = cleaned.split('-');
  return parts
    .map((part, idx) => {
      if (idx === 0) return part.toLowerCase();
      if (part.length === 2) return part.toUpperCase();
      if (part.length === 4) return part[0].toUpperCase() + part.slice(1).toLowerCase();
      return part;
    })
    .join('-');
}

export function getLanguageDirection(locale: string | undefined | null): 'ltr' | 'rtl' {
  const normalized = normalizeLocaleTag(locale);
  const base = normalized.split('-')[0];
  return RTL_LANGUAGE_PREFIXES.has(base) ? 'rtl' : 'ltr';
}

export function getNativeLanguageName(code: string): string {
  const normalized = normalizeLocaleTag(code);
  if (KNOWN_NATIVE_NAMES[normalized]) return KNOWN_NATIVE_NAMES[normalized];
  const base = normalized.split('-')[0];
  if (KNOWN_NATIVE_NAMES[base] && normalized === base) return KNOWN_NATIVE_NAMES[base];
  try {
    const display = new Intl.DisplayNames([normalized, 'en'], { type: 'language' });
    const resolved = display.of(normalized);
    if (resolved) return resolved;
  } catch {}
  return normalized || code;
}

export function getLanguageMetadata(code: string): LanguageMetadata {
  const normalized = normalizeLocaleTag(code) || 'en';
  return {
    code: normalized,
    nativeName: getNativeLanguageName(normalized),
    dir: getLanguageDirection(normalized),
  };
}

/**
 * Resolves a preferred language setting ('system' or BCP-47 tag) against
 * the system locale and the list of available translation bundles.
 */
export function resolveLocale(
  preferred: string | undefined | null,
  systemLocale: string | undefined | null,
  available: string[]
): string {
  const normalizedAvailable = available.map(normalizeLocaleTag).filter(Boolean);
  const availableSet = new Set(normalizedAvailable);
  const fallback = availableSet.has('en') ? 'en' : (normalizedAvailable[0] || 'en');

  const matchTag = (raw: string | undefined | null): string | null => {
    const tag = normalizeLocaleTag(raw);
    if (!tag || tag === 'system') return null;

    // 1. Exact case-normalized match (e.g. pt-BR)
    if (availableSet.has(tag)) return tag;

    // 2. Base language match (e.g. es-MX -> es)
    const base = tag.split('-')[0];
    if (availableSet.has(base)) return base;

    // 3. First available regional variant sharing the base tag (e.g. pt -> pt-BR)
    const regional = normalizedAvailable.find((avail) => avail.startsWith(`${base}-`));
    if (regional) return regional;

    return null;
  };

  if (preferred && normalizeLocaleTag(preferred) !== 'system') {
    const prefMatch = matchTag(preferred);
    if (prefMatch) return prefMatch;
  }

  const sysMatch = matchTag(systemLocale);
  if (sysMatch) return sysMatch;

  return fallback;
}

export interface LocaleInfo {
  preferred: string;
  resolved: string;
  startupLocale: string;
  dir: 'ltr' | 'rtl';
  availableLanguages: LanguageMetadata[];
  needsRestartForExtensions: boolean;
}

export interface PreloadStrings {
  dir: 'ltr' | 'rtl';
  devToolsTitle: string;
  defaultAccountBadge: string;
  pinStayOnTop: string;
  minimize: string;
  maximize: string;
  close: string;
  clickToReopenPrompt: string;
  dismiss: string;
  webstoreAddToWallie: string;
  webstoreInstalling: string;
  webstoreAdded: string;
  webstoreInstallError: string;
}

export interface SandboxStrings {
  dir: 'ltr' | 'rtl';
  windowTitle: string;
  defaultBrowserName: string;
  pageTitle: string;
  backTitle: string;
  forwardTitle: string;
  refreshTitle: string;
  loadingTitle: string;
  certTitleDefault: string;
  certTitleSecure: string;
  certTitleInsecure: string;
  urlPlaceholder: string;
  privacyBadge: string;
  privacyTooltip: string;
  copiedPill: string;
  copyUrlTitle: string;
  moreOptionsTitle: string;
}
