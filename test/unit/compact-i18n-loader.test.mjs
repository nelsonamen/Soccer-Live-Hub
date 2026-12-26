import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { compactI18n } = require('../../scripts/compact-i18n-loader.cjs');

test('packs repeated translation keys into one indexed dictionary', () => {
  const source = `
    const TRANSLATIONS = {
      en: { 'hello': 'Hello {name}', 'bye': 'Bye' },
      nl: { 'hello': 'Hallo {name}', 'bye': 'Dag' },
    };
    export function t(key, lang, vars) {
      let str = (TRANSLATIONS[lang] || TRANSLATIONS.en)[key];
      return str;
    }
  `;
  const packed = compactI18n(source);
  assert.match(packed, /const TRANSLATION_INDEX=\{"hello":0,"bye":1\}/);
  assert.match(packed, /const TRANSLATION_VALUES=\[\]/);
  assert.match(packed, /"nl":\["Hallo \{name\}","Dag"\]/);
  assert.doesNotMatch(packed, /'hello':/);
  assert.match(packed, /TRANSLATION_INDEX\[key\]/);
});

test('keeps missing translations as fallback slots', () => {
  const source = `
    const TRANSLATIONS = { en: { a: 'A' }, nl: { b: 'B' } };
    export function t(key) { return TRANSLATIONS.en[key]; }
  `;
  const packed = compactI18n(source);
  assert.match(packed, /"en":\["A",null\]/);
  assert.match(packed, /"nl":\[null,"B"\]/);
  assert.match(packed, /if \(token == null\) token = TRANSLATIONS\.en\[index\]/);
});

test('packed production dictionary matches every original key and language', () => {
  const source = readFileSync(new URL('../../src/i18n.js', import.meta.url), 'utf8');
  function load(code) {
    return vm.runInNewContext(code.replaceAll('export ', '') + '\n;({ t, TRANSLATIONS })');
  }
  const original = load(source);
  const packed = load(compactI18n(source));
  const variables = value => (value.match(/\{\w+\}/g) || []).sort();
  for (const [key, english] of Object.entries(original.TRANSLATIONS.en)) {
    const portuguese = original.TRANSLATIONS.pt[key];
    assert.ok(portuguese?.trim(), 'Missing Portuguese translation: ' + key);
    assert.deepEqual(variables(portuguese), variables(english), 'Portuguese placeholders: ' + key);
  }
  const keys = new Set(Object.values(original.TRANSLATIONS).flatMap(Object.keys));
  for (const lang of [...Object.keys(original.TRANSLATIONS), 'unsupported']) {
    for (const key of [...keys, 'missing.key']) {
      assert.equal(packed.t(key, lang), original.t(key, lang), lang + ': ' + key);
    }
    assert.equal(packed.t('group.label', lang, { group: 'A' }), original.t('group.label', lang, { group: 'A' }));
  }
});
