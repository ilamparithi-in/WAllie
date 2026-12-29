import type { Resource } from 'i18next';
import { I18N_NAMESPACES, getLanguageMetadata, normalizeLocaleTag, type LanguageMetadata } from './languages';

const localeModules = import.meta.glob<Record<string, unknown>>('../../locales/*/*.json', {
  eager: true,
  import: 'default',
});

export interface LoadedLocaleResources {
  resources: Resource;
  availableCodes: string[];
  availableLanguages: LanguageMetadata[];
}

let cached: LoadedLocaleResources | null = null;

export function getLoadedLocaleResources(): LoadedLocaleResources {
  if (cached) return cached;

  const resources: Resource = {};
  const codes = new Set<string>();
  const allowedNs = new Set<string>(I18N_NAMESPACES);

  for (const [filePath, mod] of Object.entries(localeModules)) {
    const match = filePath.match(/\/locales\/([^/]+)\/([^/]+)\.json$/);
    if (!match) continue;
    const rawLang = match[1];
    const ns = match[2];
    if (!allowedNs.has(ns)) continue;
    const lang = normalizeLocaleTag(rawLang);
    if (!lang) continue;

    if (!resources[lang]) {
      resources[lang] = {};
    }
    resources[lang][ns] = mod;
    codes.add(lang);
  }

  const availableCodes = Array.from(codes).sort((a, b) => {
    if (a === 'en') return -1;
    if (b === 'en') return 1;
    return a.localeCompare(b);
  });

  const availableLanguages = availableCodes.map(getLanguageMetadata);

  cached = { resources, availableCodes, availableLanguages };
  return cached;
}
