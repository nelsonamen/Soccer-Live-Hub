import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const HARNESS = pathToFileURL(resolve('test/visual/harness.html')).href;

async function open(page, params = {}) {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const q = new URLSearchParams(params).toString();
  await page.goto(q ? `${HARNESS}?${q}` : HARNESS);
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await page.evaluate(() => document.fonts && document.fonts.ready);
  return errors;
}

const target = (page) => page.locator('#target');

async function expectHealthyCard(page, label) {
  await expect(target(page).locator(':scope > *')).toHaveCount(1);
  const health = await page.evaluate(() => {
    const el = document.querySelector('#target > *');
    const card = el?.shadowRoot?.querySelector('ha-card') || el?.querySelector('ha-card') || el;
    const text = (el?.shadowRoot?.textContent || el?.textContent || '').replace(/\s+/g, ' ').trim();
    return {
      text,
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cardWidth: card?.getBoundingClientRect().width || 0,
      cardHeight: card?.getBoundingClientRect().height || 0,
    };
  });
  expect(health.text, `${label} should render non-empty content`).not.toBe('');
  expect(health.documentOverflow, `${label} should not overflow viewport`).toBeLessThanOrEqual(2);
  expect(health.cardWidth, `${label} should have visible width`).toBeGreaterThan(0);
  expect(health.cardHeight, `${label} should have visible height`).toBeGreaterThan(0);
}

test('all Hub and module custom elements register cleanly without page errors', async ({ page }) => {
  const errors = await open(page);
  const registered = await page.evaluate(() => {
    const tags = [
      'soccer-live-hub',
      'soccer-live-hub-editor',
      'soccer-live-card',
      'soccer-live-card-editor',
      'soccer-live-team',
      'soccer-live-standings',
      'soccer-live-mini-standings',
      'soccer-live-last-match',
      'soccer-live-team-form',
      'soccer-live-bracket',
    ];
    return tags.every(tag => Boolean(customElements.get(tag)));
  });
  expect(errors).toEqual([]);
  expect(registered).toBe(true);
});

test('legacy soccer-live-card wrapper remains functional with card_type', async ({ page }) => {
  const errors = await open(page, { lang: 'pt' });
  await page.evaluate(() => {
    const wrap = document.getElementById('target');
    wrap.replaceChildren();
    const card = document.createElement('soccer-live-card');
    card.setConfig({ type: 'custom:soccer-live-card', card_type: 'team', entity: 'sensor.preview_team', language: 'pt' });
    card.hass = window.__previewHass;
    wrap.appendChild(card);
  });
  await expect(target(page)).toContainText('Feyenoord');
  expect(errors).toEqual([]);
});

for (const app of ['dark', 'light', 'ha']) {
  test(`themes & contrast — bracket and team in ${app}`, async ({ page }) => {
    const params = { mode: 'matrix', type: 'bracket', appearance: app, lang: 'pt' };
    if (app === 'ha') params.ha_theme = '1';
    const errors = await open(page, params);
    await expectHealthyCard(page, `bracket-${app}`);
    const contrast = await page.evaluate(() => {
      const card = document.querySelector('soccer-live-bracket');
      const haCard = card.shadowRoot.querySelector('ha-card');
      const nav = card.shadowRoot.querySelector('.bracket-round-nav');
      return {
        cardBg: getComputedStyle(haCard).backgroundColor,
        navBg: getComputedStyle(nav).backgroundColor,
      };
    });
    expect(contrast.cardBg).not.toBe('rgba(0, 0, 0, 0)');
    expect(contrast.navBg).not.toBe('rgba(0, 0, 0, 0)');
    expect(errors).toEqual([]);
  });
}

const ACTIVE_MODULES = ['team', 'standings', 'mini-standings', 'last-match', 'team-form', 'bracket'];

for (const type of ACTIVE_MODULES) {
  test(`${type} — desktop, mobile partial and empty standalone`, async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 1100 });
    const errsDesktop = await open(page, { mode: 'matrix', type, lang: 'pt' });
    await expectHealthyCard(page, `${type}-desktop`);

    await page.setViewportSize({ width: 320, height: 900 });
    const errsMobile = await open(page, { mode: 'matrix', type, data: 'partial', lang: 'pt' });
    await expectHealthyCard(page, `${type}-mobile-partial`);

    const errsEmpty = await open(page, { mode: 'matrix', type, data: 'empty', lang: 'pt' });
    await expectHealthyCard(page, `${type}-empty`);

    expect([...errsDesktop, ...errsMobile, ...errsEmpty]).toEqual([]);
  });
}

test('live and post-match phases render cleanly on team and last-match', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const e1 = await open(page, { mode: 'matrix', type: 'team', phase: 'live', lang: 'pt' });
  await expect(target(page)).toContainText(/2\s*[-–]\s*1|67/);

  const e2 = await open(page, { mode: 'matrix', type: 'last-match', phase: 'post', lang: 'pt' });
  await expect(target(page)).toContainText(/3\s*[-–]\s*1/);
  expect([...e1, ...e2]).toEqual([]);
});

for (const status of ['initializing', 'rate_limited', 'authentication_failed', 'provider_unavailable']) {
  test(`sync status — ${status}`, async ({ page }) => {
    const errors = await open(page, { mode: 'matrix', type: 'team', sync_status: status, lang: 'pt' });
    await expectHealthyCard(page, `sync-${status}`);
    expect(errors).toEqual([]);
  });
}

test('Hub and Editor rename Chave to Eliminatórias and hide inner hide_header toggle', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 900 });
  const errors = await open(page, { mode: 'editor', lang: 'pt' });
  await page.waitForFunction(() => Boolean(
    document.querySelector('soccer-live-hub-editor')?.shadowRoot?.querySelector('select')
  ));
  const edState = await page.evaluate(async () => {
    const editor = document.querySelector('soccer-live-hub-editor');
    editor._selectModule(1);
    await new Promise(r => setTimeout(r, 250));
    const subEditor = editor.shadowRoot.querySelector('soccer-live-bracket-editor');
    const hasHideHeader = Boolean(subEditor?.shadowRoot?.querySelector('[data-config-value="hide_header"]'));
    return {
      listText: editor.shadowRoot.textContent.replace(/\s+/g, ' '),
      hasSubEditor: Boolean(subEditor),
      hasHideHeader,
    };
  });
  expect(edState.hasSubEditor).toBe(true);
  expect(edState.hasHideHeader).toBe(false);
  expect(edState.listText).toContain('Eliminatórias');
  expect(errors).toEqual([]);
});

test('Bracket Google UI: permanently open rounds, sticky nav, dynamic height, Final snap & unplayed Final polish', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 640 });
  const errors = await open(page, { mode: 'hub', appearance: 'ha', ha_theme: '1', lang: 'pt' });

  const initial = await page.evaluate(() => {
    const hub = document.querySelector('soccer-live-hub');
    const bracket = hub.querySelector('soccer-live-bracket');
    const navTabs = [...bracket.shadowRoot.querySelectorAll('.round-nav-tab')].map(t => t.textContent.trim());
    const chevrons = bracket.shadowRoot.querySelectorAll('.round-chevron').length;
    const container = bracket.shadowRoot.querySelector('.rounds-container');
    return {
      hubText: hub.textContent,
      navTabs,
      chevrons,
      heightR16: Math.round(container.getBoundingClientRect().height),
      finalText: bracket.shadowRoot.getElementById('round-col-3')?.textContent.replace(/\s+/g, ' ').trim() || '',
      finalDashes: bracket.shadowRoot.getElementById('round-col-3')?.querySelectorAll('.leg').length || 0,
    };
  });

  expect(initial.chevrons).toBe(0);
  expect(initial.navTabs).toEqual(['Oitavos de final', 'Quartos de final', 'Meias-finais', 'Final']);
  expect(initial.finalDashes).toBe(0);
  expect(initial.finalText).not.toContain('Empate no agregado');

  // Verify sticky nav top === 0 when scrolling vertically inside Hub
  const stickyTop = await page.evaluate(async () => {
    window.scrollTo(0, 260);
    await new Promise(r => setTimeout(r, 120));
    const nav = document.querySelector('soccer-live-hub soccer-live-bracket')
      .shadowRoot.querySelector('.bracket-round-nav');
    return Math.round(nav.getBoundingClientRect().top);
  });
  expect(stickyTop).toBe(0);

  // Switch rounds and verify dynamic height shrink + Final snap
  const bracketTabs = page.locator('soccer-live-bracket >> .round-nav-tab');
  await bracketTabs.nth(1).click();
  await page.waitForTimeout(450);
  const heightQF = await page.evaluate(() => Math.round(
    document.querySelector('soccer-live-bracket').shadowRoot.querySelector('.rounds-container').getBoundingClientRect().height
  ));

  await bracketTabs.nth(3).click();
  await page.waitForTimeout(450);
  const finalState = await page.evaluate(() => {
    const root = document.querySelector('soccer-live-bracket').shadowRoot;
    const c = root.querySelector('.rounds-container');
    const active = [...root.querySelectorAll('.round-nav-tab')].findIndex(el => el.classList.contains('active'));
    return { heightFinal: Math.round(c.getBoundingClientRect().height), active };
  });

  expect(heightQF).toBeLessThan(initial.heightR16);
  expect(finalState.heightFinal).toBeLessThan(heightQF);
  expect(finalState.active).toBe(3);

  // Standings tab in UCL League Phase says "Classificação"
  const groupsTab = page.locator('soccer-live-bracket >> .bracket-tab').nth(1);
  await expect(groupsTab).toContainText('Classificação');
  await groupsTab.click();
  await expect(page.locator('soccer-live-bracket >> .group-title')).toContainText('Fase de Liga');
  expect(errors).toEqual([]);
});
