import { test, expect, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';

const base = '/soccer_live_hub/soccer-live-hub.bundle.js';
const bundle = 'custom_components/soccer_live_hub/www/soccer-live-hub.bundle.js';
const { version } = JSON.parse(readFileSync('custom_components/soccer_live_hub/manifest.json', 'utf8'));

for (const browserName of ['chromium', 'webkit']) {
  test(`one picker entry and first team on ${browserName}`, async ({ playwright }) => {
    const browser = await playwright[browserName].launch();
    try {
      const page = await browser.newPage(browserName === 'webkit' ? devices['iPhone 13'] : {});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://hub.test/**', route => {
        const { pathname } = new URL(route.request().url());
        if (pathname === base) {
          return route.fulfill({ path: bundle, contentType: 'text/javascript' });
        }
        if (pathname !== '/lovelace') return route.abort();
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><body><script>window.picker = window.customCards = [{type:"other"}]</script>',
        });
      });
      await page.goto('https://hub.test/lovelace');
      await page.addScriptTag({ type: 'module', url: base + '?v=' + version });
      expect(await page.evaluate(() => {
        const Card = customElements.get('soccer-live-hub');
        const hass = { states: { 'sensor.porto': { state: 'pre', attributes: {
          hub_domain: 'soccer_live_hub', sensor_type: 'team_matches_mixed',
          team_id: '437', team_name: 'FC Porto',
        } } } };
        return {
          name: window.picker.find(card => card.type === 'soccer-live-hub')?.name,
          teams: Card.getStubConfig(hass).teams,
          editor: Card.getConfigElement().localName,
        };
      })).toEqual({ name: 'Soccer Live Hub', teams: [{ id: '437' }], editor: 'soccer-live-hub-editor' });

      // Simulate a second import through a previously configured, unversioned URL.
      await page.addScriptTag({ type: 'module', url: base });
      expect(await page.evaluate(() => window.picker.map(card => card.type)))
        .toEqual(['other', 'soccer-live-hub']);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
