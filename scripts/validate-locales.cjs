#!/usr/bin/env node
/**
 * Validates WAllie core i18next locale JSON files (`src/locales/<lang>/<ns>.json`)
 * and independent bundled MV3 extension locale files (`extensions/<ext>/_locales/<lang>/messages.json`).
 *
 * Checks:
 *  - Valid JSON syntax
 *  - Non-empty object root
 *  - Placeholder parity against English source (`{{var}}` for i18next, `$NAME$`/`$1` for Chrome MV3)
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const errors = [];
let checkedFiles = 0;

function flattenI18next(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenI18next(v, key, out);
    } else if (typeof v === 'string') {
      out[key] = v;
    } else {
      errors.push(`Unexpected value type at key "${key}" (expected string or object)`);
    }
  }
  return out;
}

function extractI18nextPlaceholders(str) {
  const matches = str.match(/\{\{[^}]+\}\}/g) || [];
  return [...new Set(matches.map((m) => m.replace(/\s+/g, '')))].sort();
}

function extractMv3Placeholders(str) {
  const matches = str.match(/\$[A-Za-z0-9_@]+\$|\$[1-9]/g) || [];
  return [...new Set(matches.map((m) => m.toUpperCase()))].sort();
}

function readJson(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      errors.push(`${path.relative(ROOT, filePath)}: root must be a JSON object`);
      return null;
    }
    return parsed;
  } catch (err) {
    errors.push(`${path.relative(ROOT, filePath)}: invalid JSON (${err.message})`);
    return null;
  }
}

function validateCoreLocales() {
  const localesDir = path.join(ROOT, 'src', 'locales');
  if (!fs.existsSync(localesDir)) {
    errors.push('src/locales directory is missing');
    return;
  }

  const enDir = path.join(localesDir, 'en');
  if (!fs.existsSync(enDir)) {
    errors.push('src/locales/en directory is missing');
    return;
  }

  const enNamespaces = {};
  for (const file of fs.readdirSync(enDir).filter((f) => f.endsWith('.json')).sort()) {
    const full = path.join(enDir, file);
    checkedFiles++;
    const data = readJson(full);
    if (data) enNamespaces[file] = flattenI18next(data);
  }

  for (const lang of fs.readdirSync(localesDir).sort()) {
    if (lang === 'en') continue;
    const langDir = path.join(localesDir, lang);
    if (!fs.statSync(langDir).isDirectory()) continue;

    for (const file of fs.readdirSync(langDir).filter((f) => f.endsWith('.json')).sort()) {
      const full = path.join(langDir, file);
      const rel = path.relative(ROOT, full);
      checkedFiles++;
      const data = readJson(full);
      if (!data) continue;
      const source = enNamespaces[file];
      if (!source) {
        errors.push(`${rel}: unknown namespace (missing src/locales/en/${file})`);
        continue;
      }

      const flat = flattenI18next(data);
      for (const [key, value] of Object.entries(flat)) {
        // Strip i18next plural suffixes (_zero, _one, _two, _few, _many, _other)
        const baseKey = key.replace(/_(zero|one|two|few|many|other)$/, '');
        const srcVal = source[key] ?? source[baseKey] ?? source[`${baseKey}_other`] ?? source[`${baseKey}_one`];
        if (srcVal === undefined) continue; // Allow extra plural forms

        const expected = extractI18nextPlaceholders(srcVal);
        const actual = extractI18nextPlaceholders(value);
        if (expected.length > 0 && value.trim() !== '') {
          const missing = expected.filter((p) => !actual.includes(p));
          if (missing.length > 0) {
            errors.push(`${rel} [${key}]: missing placeholder(s): ${missing.join(', ')}`);
          }
        }
      }
    }
  }
}

function validateExtensionLocales() {
  const extRoot = path.join(ROOT, 'extensions');
  if (!fs.existsSync(extRoot)) return;

  for (const ext of fs.readdirSync(extRoot).sort()) {
    const extDir = path.join(extRoot, ext);
    if (!fs.statSync(extDir).isDirectory()) continue;

    const manifestPath = path.join(extDir, 'manifest.json');
    const localesDir = path.join(extDir, '_locales');
    if (!fs.existsSync(manifestPath) || !fs.existsSync(localesDir)) continue;

    const manifest = readJson(manifestPath);
    if (!manifest) continue;
    const defaultLocale = manifest.default_locale || 'en';
    const enPath = path.join(localesDir, defaultLocale, 'messages.json');
    if (!fs.existsSync(enPath)) {
      errors.push(`${path.relative(ROOT, enPath)}: missing default_locale messages.json`);
      continue;
    }

    checkedFiles++;
    const sourceMsgs = readJson(enPath);
    if (!sourceMsgs) continue;

    for (const [key, entry] of Object.entries(sourceMsgs)) {
      if (!entry || typeof entry.message !== 'string') {
        errors.push(`${path.relative(ROOT, enPath)} [${key}]: missing string "message"`);
      }
    }

    for (const lang of fs.readdirSync(localesDir).sort()) {
      if (lang === defaultLocale) continue;
      const msgPath = path.join(localesDir, lang, 'messages.json');
      if (!fs.existsSync(msgPath)) continue;
      const rel = path.relative(ROOT, msgPath);
      checkedFiles++;
      const msgs = readJson(msgPath);
      if (!msgs) continue;

      for (const [key, entry] of Object.entries(msgs)) {
        if (!entry || typeof entry.message !== 'string') {
          errors.push(`${rel} [${key}]: missing string "message"`);
          continue;
        }
        const srcEntry = sourceMsgs[key];
        if (!srcEntry || typeof srcEntry.message !== 'string') continue;
        const expected = extractMv3Placeholders(srcEntry.message);
        const actual = extractMv3Placeholders(entry.message);
        const missing = expected.filter((p) => !actual.includes(p));
        if (missing.length > 0 && entry.message.trim() !== '') {
          errors.push(`${rel} [${key}]: missing placeholder(s): ${missing.join(', ')}`);
        }
      }
    }
  }
}

validateCoreLocales();
validateExtensionLocales();

if (errors.length > 0) {
  console.error(`Locale validation failed with ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`Locale validation passed (${checkedFiles} files checked).`);
