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
      innerHeaders: bracket.shadowRoot.querySelectorAll('.card-header').length,
      pastRoundCols: bracket.shadowRoot.querySelectorAll('.past-round').length,
      heightR16: Math.round(container.getBoundingClientRect().height),
      finalText: bracket.shadowRoot.getElementById('round-col-3')?.textContent.replace(/\s+/g, ' ').trim() || '',
      finalDashes: bracket.shadowRoot.getElementById('round-col-3')?.querySelectorAll('.leg').length || 0,
    };
  });

  expect(initial.chevrons).toBe(0);
  expect(initial.innerHeaders).toBe(0);
  expect(initial.pastRoundCols).toBe(0);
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

test('Bracket aligns progression slots, hides pre-match 0-0 & N/A venue, and avoids fake Nations League Semifinals', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 760 });
  const errors = await open(page, { mode: 'hub', appearance: 'ha', ha_theme: '1', lang: 'pt' });

  const uclCheck = await page.evaluate(async () => {
    const el = document.createElement('soccer-live-bracket');
    const mkTie = (h, a, w, ha, aa) => ({
      team_a: { name: h, abbrev: ha },
      team_b: { name: a, abbrev: aa },
      leg1: { state: 'post', home_team: h, away_team: a, home_score: 1, away_score: 0 },
      leg2: { state: 'post', home_team: a, away_team: h, home_score: 0, away_score: w === h ? 2 : 3 },
      winner_team: w,
      completed: true,
    });
    el.setConfig({ entity: 'sensor.test_ucl_align', show_my_next: true, my_team: 'Portugal' });
    el.hass = {
      language: 'pt',
      states: {
        'sensor.test_ucl_align': {
          state: 'ok',
          attributes: {
            competition_name: 'Liga dos Campeões',
            rounds: [
              {
                name: 'Oitavos de final',
                ties: [
                  mkTie('Galatasaray', 'Liverpool', 'Liverpool', 'GAL', 'LIV'),
                  mkTie('Atalanta', 'Bayern', 'Bayern', 'ATA', 'MUN'),
                  mkTie('Atletico Madrid', 'Tottenham', 'Atletico Madrid', 'ATM', 'TOT'),
                  mkTie('Newcastle', 'Barcelona', 'Barcelona', 'NEW', 'BAR'),
                  mkTie('Leverkusen', 'Arsenal', 'Arsenal', 'B04', 'ARS'),
                  mkTie('Bodo/Glimt', 'Sporting', 'Sporting', 'BODO', 'SCP'),
                  mkTie('Paris Saint-Germain', 'Chelsea', 'Paris Saint-Germain', 'PSG', 'CHE'),
                  mkTie('Real Madrid', 'Man City', 'Real Madrid', 'RMA', 'MCI'),
                ],
              },
              {
                name: 'Quartos de final',
                ties: [
                  mkTie('Real Madrid', 'Bayern', 'Bayern', 'RMA', 'MUN'),
                  mkTie('Sporting', 'Arsenal', 'Arsenal', 'SCP', 'ARS'),
                  mkTie('Barcelona', 'Atletico Madrid', 'Atletico Madrid', 'BAR', 'ATM'),
                  mkTie('Paris Saint-Germain', 'Liverpool', 'Paris Saint-Germain', 'PSG', 'LIV'),
                ],
              },
              {
                name: 'Meias-finais',
                ties: [
                  mkTie('Paris Saint-Germain', 'Bayern', 'Paris Saint-Germain', 'PSG', 'MUN'),
                  mkTie('Atletico Madrid', 'Arsenal', 'Arsenal', 'ATM', 'ARS'),
                ],
              },
              {
                name: 'Final',
                ties: [{
                  team_a: { name: 'Paris Saint-Germain', abbrev: 'PSG' },
                  team_b: { name: 'Arsenal', abbrev: 'ARS' },
                  single: { state: 'pre', home_team: 'Paris Saint-Germain', away_team: 'Arsenal', home_score: 0, away_score: 0 },
                }],
              },
            ],
          },
        },
      },
    };
    document.body.appendChild(el);
    await new Promise(r => setTimeout(r, 150));
    const root = el.shadowRoot;
    const colText = id => [...(root.getElementById(id)?.querySelectorAll('.tie') || [])]
      .map(c => [...c.querySelectorAll('.tname')].map(n => n.textContent.trim()).join('-'));
    const headers = root.querySelectorAll('.card-header').length;
    el.remove();
    return { col0: colText('round-col-0'), col1: colText('round-col-1'), headers };
  });

  expect(uclCheck.headers).toBe(0);
  expect(uclCheck.col1).toEqual(['PSG-LIV', 'RMA-MUN', 'BAR-ATM', 'SCP-ARS']);
  expect(uclCheck.col0).toEqual([
    'PSG-CHE', 'GAL-LIV',
    'RMA-MCI', 'ATA-MUN',
    'NEW-BAR', 'ATM-TOT',
    'BODO-SCP', 'B04-ARS',
  ]);

  const nlCheck = await page.evaluate(async () => {
    const el = document.createElement('soccer-live-bracket');
    const futureIso = new Date(Date.now() + 3 * 86400000).toISOString();
    el.setConfig({ entity: 'sensor.test_nl_bracket', show_next_match: true, my_team: 'Portugal' });
    el.hass = {
      language: 'pt',
      states: {
        'sensor.test_nl_bracket': {
          state: 'ok',
          attributes: {
            competition_name: 'UEFA Nations League',
            matches: [
              {
                home_team: 'Netherlands',
                away_team: 'Portugal',
                state: 'pre',
                venue: 'N/A',
                date_iso: futureIso,
                season_info: 'Quarterfinals',
              },
            ],
            rounds: [
              {
                name: '16 avos-de-final',
                ties: Array.from({ length: 16 }, (_, i) => ({
                  team_a: { name: i === 0 ? 'Portugal' : `TeamA${i}`, abbrev: i === 0 ? 'POR' : `A${i}` },
                  team_b: { name: `TeamB${i}`, abbrev: `B${i}` },
                  leg1: { state: 'pre', home_team: i === 0 ? 'Portugal' : `TeamA${i}`, away_team: `TeamB${i}`, home_score: 0, away_score: 0, date_iso: futureIso },
                  leg2: { state: 'pre', home_team: `TeamB${i}`, away_team: i === 0 ? 'Portugal' : `TeamA${i}`, home_score: 0, away_score: 0, date_iso: futureIso },
                  tied: true,
                })),
              },
              {
                name: 'Semifinals',
                ties: [
                  {
                    team_a: { name: 'Gibraltar', abbrev: 'GIB' },
                    team_b: { name: 'Latvia', abbrev: 'LVA' },
                    leg1: { state: 'pre', home_team: 'Gibraltar', away_team: 'Latvia', home_score: 0, away_score: 0 },
                    leg2: { state: 'pre', home_team: 'Latvia', away_team: 'Gibraltar', home_score: 0, away_score: 0 },
                    tied: true,
                  },
                ],
              },
            ],
          },
        },
      },
    };
    document.body.appendChild(el);
    await new Promise(r => setTimeout(r, 150));
    const root = el.shadowRoot;
    const tabs = [...root.querySelectorAll('.round-nav-tab')].map(n => n.textContent.trim());
    const legValues = [...root.querySelectorAll('.leg')].map(n => n.textContent.trim());
    const connectorPaths = root.querySelectorAll('.connector-svg path').length;
    const bodyText = root.textContent.replace(/\s+/g, ' ');
    const bannerEl = root.querySelector('.my-next-banner');
    const bannerText = bannerEl?.textContent.replace(/\s+/g, ' ') || '';
    const venuePills = root.querySelectorAll('.mnb-venue').length;
    el.remove();
    return { tabs, legValues, connectorPaths, bodyText, hasBanner: Boolean(bannerEl), bannerText, venuePills };
  });

  expect(nlCheck.tabs.some(t => /Meias-finais/i.test(t))).toBe(false);
  expect(nlCheck.tabs.some(t => /16 avos/i.test(t))).toBe(false);
  expect(nlCheck.tabs).toContain('Quartos de final');
  expect(nlCheck.tabs).toContain('Play-offs');
  expect(nlCheck.legValues.length).toBeGreaterThan(0);
  expect(nlCheck.legValues.every(v => v === '-')).toBe(true);
  expect(nlCheck.connectorPaths).toBe(0);
  expect(nlCheck.bodyText).not.toContain('Empate no agregado');
  expect(nlCheck.hasBanner).toBe(true);
  expect(nlCheck.venuePills).toBe(0);
  expect(nlCheck.bannerText).not.toContain('N/A');
  expect(errors).toEqual([]);
});

test('Nations League groups sort properly & Taça de Portugal cup match_day sensor renders in Eliminatórias', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  const errors = await open(page, { mode: 'hub', appearance: 'ha', ha_theme: '1', lang: 'pt' });

  const check = await page.evaluate(async () => {
    const bracket = document.createElement('soccer-live-bracket');
    bracket.setConfig({ entity: 'sensor.test_nl_groups', my_team: 'Portugal' });
    bracket.hass = {
      language: 'pt',
      states: {
        'sensor.test_nl_groups': {
          state: 'ok',
          attributes: {
            competition_name: 'UEFA Nations League',
            standings_groups: [
              {
                name: 'GROUP A1',
                standings: [
                  { rank: 3, team_name: 'Italy', games_played: 6, wins: 3, draws: 1, losses: 2, goal_difference: '+2', points: 10 },
                  { rank: 2, team_name: 'Belgium', games_played: 6, wins: 4, draws: 0, losses: 2, goal_difference: '+5', points: 12 },
                  { rank: 4, team_name: 'Türkiye', games_played: 6, wins: 0, draws: 0, losses: 6, goal_difference: '-11', points: 0 },
                  { rank: 1, team_name: 'France', games_played: 6, wins: 4, draws: 1, losses: 1, goal_difference: '+4', points: 13 },
                ],
              },
              {
                name: 'GROUP A2',
                standings: [
                  { rank: 1, team_name: 'Netherlands', games_played: 6, wins: 3, draws: 2, losses: 1, goal_difference: '+4', points: 11 },
                  { rank: 2, team_name: 'Greece', games_played: 6, wins: 3, draws: 2, losses: 1, goal_difference: '-4', points: 11 },
                  { rank: 3, team_name: 'Germany', games_played: 6, wins: 3, draws: 2, losses: 1, goal_difference: '+8', points: 11 },
                  { rank: 4, team_name: 'Serbia', games_played: 6, wins: 0, draws: 0, losses: 6, goal_difference: '-8', points: 0 },
                ],
              },
            ],
          },
        },
        'sensor.soccer_live_por_taca_portugal': {
          state: 'ok',
          attributes: {
            sensor_type: 'match_day',
            league_name: 'Taça de Portugal',
            matches: [
              {
                event_id: 'tp-r4-1',
                home_team: 'Lusitânia Lourosa',
                away_team: 'FC Porto',
                state: 'pre',
                season_info: '4th Round',
                date_iso: new Date(Date.now() + 2 * 86400000).toISOString(),
              },
            ],
          },
        },
      },
    };
    document.body.appendChild(bracket);
    await new Promise(r => setTimeout(r, 120));
    const blocks = [...bracket.shadowRoot.querySelectorAll('.group-block')];
    const groupA1Names = [...blocks[0].querySelectorAll('.g-name')].map(n => n.textContent.trim());
    const groupA2Names = [...blocks[1].querySelectorAll('.g-name')].map(n => n.textContent.trim());
    bracket.remove();

    const cup = document.createElement('soccer-live-bracket');
    cup.setConfig({ entity: 'sensor.soccer_live_por_taca_portugal', my_team: 'FC Porto' });
    cup.hass = bracket.hass;
    document.body.appendChild(cup);
    await new Promise(r => setTimeout(r, 120));
    const cupRoundTitle = cup.shadowRoot.querySelector('.round-col-name')?.textContent.trim() || '';
    const cupTeams = [...cup.shadowRoot.querySelectorAll('.tname')].map(n => n.textContent.trim());
    cup.remove();

    return { groupA1Names, groupA2Names, cupRoundTitle, cupTeams };
  });

  expect(check.groupA1Names).toEqual(['France', 'Belgium', 'Italy', 'Türkiye']);
  expect(check.groupA2Names).toEqual(['Netherlands', 'Greece', 'Germany', 'Serbia']);
  expect(check.cupRoundTitle).toBe('4ª Eliminatória');
  expect(check.cupTeams).toEqual(['Lusitânia Lourosa', 'FC Porto']);

  // Also verify Hub Editor exposes Taça de Portugal match_day sensor in the Bracket editor dropdown
  const editorErrors = await open(page, { mode: 'editor', lang: 'pt' });
  await page.waitForFunction(() => Boolean(
    document.querySelector('soccer-live-hub-editor')?.shadowRoot?.querySelector('select')
  ));
  const editorOptions = await page.evaluate(async () => {
    const editor = document.querySelector('soccer-live-hub-editor');
    editor.hass = {
      ...editor.hass,
      states: {
        ...editor.hass.states,
        'sensor.soccer_live_por_taca_portugal': {
          state: 'ok',
          attributes: {
            sensor_type: 'match_day',
            league_name: 'Taça de Portugal',
            matches: [],
          },
        },
      },
    };
    editor._selectModule(1);
    await new Promise(r => setTimeout(r, 250));
    const subEditor = editor.shadowRoot.querySelector('soccer-live-bracket-editor');
    return [...(subEditor?.shadowRoot?.querySelector('select')?.querySelectorAll('option') || [])].map(o => o.value);
  });
  expect(editorOptions).toContain('sensor.soccer_live_por_taca_portugal');
  expect([...errors, ...editorErrors]).toEqual([]);
});
