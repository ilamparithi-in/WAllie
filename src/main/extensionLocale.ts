import fs from 'node:fs';
import path from 'node:path';

/**
 * Resolves a Chrome MV3 manifest message token (`__MSG_key__`) using the extension's
 * own `_locales/<lang>/messages.json` files (falling back to `manifest.default_locale`).
 *
 * This does NOT inject translations into the extension; it strictly follows the
 * Chrome WebExtensions specification so WAllie's extension cards display the localized
 * name/description provided by the extension itself.
 */
export function resolveManifestMessage(
  extDir: string,
  manifest: { default_locale?: string },
  value: unknown,
  preferredLocale: string
): string {
  if (typeof value !== 'string') return '';
  const match = value.match(/^__MSG_([A-Za-z0-9_@]+)__$/);
  if (!match) return value;

  const key = match[1];
  const localesRoot = path.join(extDir, '_locales');
  if (!fs.existsSync(localesRoot)) return value;

  const norm = (loc: string) => loc.trim().replace(/-/g, '_');
  const candidates: string[] = [];
  if (preferredLocale) {
    const p = norm(preferredLocale);
    candidates.push(p);
    const base = p.split('_')[0];
    if (base && base !== p) candidates.push(base);
  }
  if (manifest.default_locale) {
    const def = norm(manifest.default_locale);
    if (!candidates.includes(def)) candidates.push(def);
  }
  if (!candidates.includes('en')) candidates.push('en');

  let availableDirs: string[] = [];
  try {
    availableDirs = fs.readdirSync(localesRoot);
  } catch {
    return value;
  }

  for (const candidate of candidates) {
    const dirName = availableDirs.find((d) => d.toLowerCase() === candidate.toLowerCase());
    if (!dirName) continue;
    const msgFile = path.join(localesRoot, dirName, 'messages.json');
    if (!fs.existsSync(msgFile)) continue;
    try {
      const messages = JSON.parse(fs.readFileSync(msgFile, 'utf8'));
      const entry = Object.entries(messages).find(
        ([k]) => k.toLowerCase() === key.toLowerCase()
      )?.[1] as { message?: string } | undefined;
      if (entry && typeof entry.message === 'string') {
        return entry.message;
      }
    } catch {
      continue;
    }
  }

  return value;
}
