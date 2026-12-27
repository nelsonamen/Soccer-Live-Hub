import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLang, t } from '../../src/i18n.js';

test('European Portuguese football terminology', () => {
  const keys = ['status.live', 'status.first_half', 'event.shot', 'event.own_goal', 'tab.lineup'];
  assert.deepEqual(keys.map(key => t(key, 'pt')), ['Em direto', '1.ª parte', 'Remate', 'Autogolo', 'Onze inicial']);
});

const hass = (sharedLang, locale) => ({
  states: { 'sensor.x': { attributes: { card_defaults: sharedLang ? { language: sharedLang } : {} } } },
  locale: { language: locale },
});

test('resolveLang: explicit language, shared default, HA locale and English fallback', () => {
  const config = {entity:'sensor.x'};
  assert.equal(resolveLang(hass('pt','pt'), {...config,language:'en'}), 'en');
  assert.equal(resolveLang(hass('pt','en'), config), 'pt');
  assert.equal(resolveLang(hass('de','pt-PT'), config), 'pt');
  assert.equal(resolveLang(hass(null,'pt_BR'), config), 'en');
  assert.equal(resolveLang(hass(null,'fr'), config), 'en');
});
