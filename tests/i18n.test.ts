import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  normalizeLocaleTag,
  getLanguageDirection,
  getNativeLanguageName,
  resolveLocale,
} from '../src/shared/i18n/languages.ts';
import { resolveManifestMessage } from '../src/main/extensionLocale.ts';

describe('i18n Language Helpers', () => {
  test('normalizeLocaleTag canonicalizes underscores and casing', () => {
    assert.equal(normalizeLocaleTag('pt_br'), 'pt-BR');
    assert.equal(normalizeLocaleTag('ZH-hant'), 'zh-Hant');
    assert.equal(normalizeLocaleTag('  EN_gb  '), 'en-GB');
    assert.equal(normalizeLocaleTag(''), '');
    assert.equal(normalizeLocaleTag(null), '');
  });

  test('getLanguageDirection detects LTR and RTL languages', () => {
    assert.equal(getLanguageDirection('en'), 'ltr');
    assert.equal(getLanguageDirection('ta'), 'ltr');
    assert.equal(getLanguageDirection('es-MX'), 'ltr');
    assert.equal(getLanguageDirection('ar'), 'rtl');
    assert.equal(getLanguageDirection('ar-SA'), 'rtl');
    assert.equal(getLanguageDirection('he'), 'rtl');
    assert.equal(getLanguageDirection('fa_IR'), 'rtl');
    assert.equal(getLanguageDirection('ur-PK'), 'rtl');
  });

  test('getNativeLanguageName returns curated native names and falls back via Intl', () => {
    assert.equal(getNativeLanguageName('en'), 'English');
    assert.equal(getNativeLanguageName('ta'), 'தமிழ்');
    assert.equal(getNativeLanguageName('ar'), 'العربية');
    assert.equal(getNativeLanguageName('pt-BR'), 'Português (Brasil)');
    assert.ok(getNativeLanguageName('fr-CA').length > 0);
  });

  test('resolveLocale matches exact, base, regional, system, and fallback locales', () => {
    const available = ['en', 'es', 'pt-BR', 'ar'];

    assert.equal(resolveLocale('es', 'en-US', available), 'es');
    assert.equal(resolveLocale('es-MX', 'en-US', available), 'es');
    assert.equal(resolveLocale('pt_br', 'en-US', available), 'pt-BR');
    assert.equal(resolveLocale('pt', 'en-US', available), 'pt-BR');
    assert.equal(resolveLocale('system', 'ar-EG', available), 'ar');
    assert.equal(resolveLocale('system', 'fr-FR', available), 'en');
    assert.equal(resolveLocale('xx-YY', 'es-ES', available), 'es');
    assert.equal(resolveLocale('xx-YY', 'xx-ZZ', available), 'en');
  });
});

describe('Extension MV3 Manifest Locale Resolution', () => {
  test('resolves __MSG_*__ using extension _locales with fallback to default_locale and case-insensitive keys', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallie-ext-locale-'));
    try {
      fs.mkdirSync(path.join(tmpDir, '_locales', 'en'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, '_locales', 'es'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, '_locales', 'pt_BR'), { recursive: true });

      fs.writeFileSync(
        path.join(tmpDir, '_locales', 'en', 'messages.json'),
        JSON.stringify({
          extName: { message: 'Sample Extension' },
          extDesc: { message: 'Default English description' },
        })
      );
      fs.writeFileSync(
        path.join(tmpDir, '_locales', 'es', 'messages.json'),
        JSON.stringify({
          extname: { message: 'Extensión de muestra' },
        })
      );
      fs.writeFileSync(
        path.join(tmpDir, '_locales', 'pt_BR', 'messages.json'),
        JSON.stringify({
          extName: { message: 'Extensão de exemplo' },
        })
      );

      const manifest = { default_locale: 'en' };
      assert.equal(resolveManifestMessage(tmpDir, manifest, '__MSG_extName__', 'es-MX'), 'Extensión de muestra');
      assert.equal(resolveManifestMessage(tmpDir, manifest, '__MSG_extDesc__', 'es-MX'), 'Default English description');
      assert.equal(resolveManifestMessage(tmpDir, manifest, '__MSG_extName__', 'pt-BR'), 'Extensão de exemplo');
      assert.equal(resolveManifestMessage(tmpDir, manifest, '__MSG_extName__', 'ja'), 'Sample Extension');
      assert.equal(resolveManifestMessage(tmpDir, manifest, 'Literal Name', 'es'), 'Literal Name');
      assert.equal(resolveManifestMessage(tmpDir, manifest, '__MSG_missing__', 'es'), '__MSG_missing__');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Locale Validator Script', () => {
  test('validate-locales.cjs passes on repository locales', () => {
    const output = execFileSync(process.execPath, [path.resolve(process.cwd(), 'scripts/validate-locales.cjs')], {
      encoding: 'utf8',
    });
    assert.match(output, /Locale validation passed/);
  });
});
