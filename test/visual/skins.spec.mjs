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

test('changing team competitions updates tabs and stacks without rewriting the dashboard', async ({page}) => {
  const errors = await open(page, {mode:'hub', lang:'pt-PT'});
  const result = await page.evaluate(() => {
    const team = 'Portugal', entity = 'sensor.portugal';
    const modules = [
      {id:'world',type:'team',entity,team,category:'Mundial',league_slug:'fifa.world'},
      {id:'group',type:'standings',entity:'sensor.world',team,category:'Mundial',league_slug:'fifa.world'},
      {id:'nations',type:'team',entity,team,category:'Liga das Nações',league_slug:'uefa.nations'},
    ];
    const competitions = modules.filter(m => m.type === 'team').map(m => ({slug:m.league_slug,name:m.category}));
    const state = selected => ({
      ...window.__previewHass, language:'pt-PT', states:{
        [entity]:{state:'empty', attributes:{
          team_name:team, team_id:'482', hub_domain:'soccer_live_hub', config_entry_id:'example',
          sensor_type:'team_matches_mixed', selected_competitions:selected,
          competitions:competitions.filter(c => !selected || selected.includes(c.slug)),
          matches:[],previous_matches:[],upcoming_matches:[],
        }},
        'sensor.world':{state:'ready',attributes:{...window.__previewHass.states['sensor.preview_standings'].attributes,
          hub_domain:'soccer_live_hub',config_entry_id:'example',league_slug:'fifa.world',sensor_type:'standings'}},
      },
    });
    const mount = (layout, list) => {
      const card = document.createElement('soccer-live-hub');
      card.setConfig({layout, modules:list, language:'pt'});
      card.hass = state();
      document.body.replaceChildren(card);
      return card;
    };
    const tabs = mount('tabs',modules);
    tabs.hass = state(['uefa.nations']);
    const text = tabs._tabBar.textContent;
    const active = tabs._activeModuleId;
    const previous = tabs._contentContainer.firstElementChild;
    tabs.hass = state(['uefa.nations']);
    const stable = previous === tabs._contentContainer.firstElementChild;
    tabs.hass = state();
    const restored = tabs._tabBar.textContent;
    const stack = mount('stack',modules);
    const sizes = [stack.querySelectorAll('[data-hub-module]').length];
    for (const selection of [['uefa.nations'],undefined]) {
      stack.hass = state(selection);
      sizes.push(stack.querySelectorAll('[data-hub-module]').length);
    }
    const single = mount('tabs',modules.slice(0,1));
    single.hass = state(['uefa.nations']);
    const message = single.textContent;
    single.hass = state();
    return {text,active,stable,restored,sizes,message,final:single._activeModuleId,saved:tabs._config.modules.length};
  });
  expect(result.text).toContain('Liga das Nações');
  expect(result.text).not.toContain('Mundial');
  expect(result.active).toBe('nations');
  expect(result.stable).toBe(true);
  expect(result.restored).toContain('Mundial');
  expect(result.sizes).toEqual([3,1,3]);
  expect(result.message).toContain('desativadas');
  expect(result.final).toBe('world');
  expect(result.saved).toBe(3);
  expect(errors).toEqual([]);
});

test('editor distinguishes a disabled saved competition from the all-competitions option', async ({page}) => {
  const errors = await open(page, {mode:'editor',lang:'pt-PT'});
  await page.evaluate(() => {
    const editor = document.querySelector('soccer-live-hub-editor');
    editor.hass = {...window.__previewHass, states:{
      'sensor.portugal':{state:'empty', attributes:{
        hub_domain:'soccer_live_hub',sensor_type:'team_matches_mixed',team_name:'Portugal',
        selected_competitions:['uefa.nations'],competitions:[{slug:'uefa.nations',name:'UEFA Nations League'}],
      }},
    }};
    editor.setConfig({language:'pt',modules:[
      {id:'m1',type:'team',entity:'sensor.portugal',team:'Portugal',category:'Mundial',league_slug:'fifa.world'},
    ]});
    editor.addEventListener('config-changed', e => { window.savedModule = e.detail.config.modules[0]; });
  });
  const choice = page.locator('select[data-config-value=league_slug]');
  await expect(choice).toHaveValue('fifa.world');
  await expect(choice.locator('option:disabled')).toContainText('Desativada na integração');
  await expect(choice.locator('option:enabled')).toHaveText(['Todas as competições','Liga das Nações']);
  await choice.selectOption('');
  expect(await page.evaluate(() => window.savedModule.all_competitions)).toBe(true);
  expect(errors).toEqual([]);
});

test('editor keeps the selected module, scroll and colours when HA recreates the preview', async ({page}) => {
  const errors = await open(page, {mode: 'editor', lang: 'pt-PT'});
  const results = await page.evaluate(async () => {
    const editor = document.querySelector('soccer-live-hub-editor');
    const root = document.createElement('hui-card-preview');
    document.body.append(root);
    const team = 'FC Porto', league = 'Primeira Liga', cup = 'Taça de Portugal';
    const config = {
      title: 'Desporto', type: 'custom:soccer-live-hub', appearance: 'ha',
      modules: [
        {id:'m1', type:'team', team, category:league, entity:'sensor.preview_team'},
        {id:'m2', type:'standings', team, category:league, entity:'sensor.preview_standings'},
        {id:'m3', type:'bracket', team, category:cup, entity:'sensor.preview_bracket'},
      ],
    };
    const editorWrap = editor.parentElement;
    editorWrap.style.cssText = 'height:280px;overflow:auto';
    const key = 'soccer_live_hub_desporto_cat';
    sessionStorage.setItem(key, cup);
    let preview, change;
    const mount = (cfg, attachFirst = false) => {
      preview = document.createElement('soccer-live-hub');
      if (attachFirst) root.replaceChildren(preview);
      preview.setConfig(cfg);
      preview.hass = window.__previewHass;
      if (!attachFirst) root.replaceChildren(preview);
    };
    const snap = () => {
      const child = preview._contentContainer.firstElementChild;
      return [preview._activeModuleId, preview._activeCategory,
        getComputedStyle(child).getPropertyValue('--cl-accent').trim()];
    };
    editor.setConfig(config);
    mount(config);
    editor._selectModule(0);
    await editor.updateComplete;
    await editor._subEditor.updateComplete;
    editorWrap.scrollTop = 90;
    editor.addEventListener('config-changed', e => {
      change = e.detail.config;
      mount(change);
      editor.setConfig(change);
    });
    const toggle = editor._subEditor.shadowRoot.querySelector('[data-config-value=hide_broadcasts]');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await editor.updateComplete;
    const afterToggle = snap();
    const scroll = editorWrap.scrollTop;
    const changed = change.modules.filter(m => m.hide_broadcasts).map(m => m.id);
    editor._selectModule(1);
    await editor.updateComplete;
    editor._updateSelectedModule('title', 'Tabela');
    const second = snap();
    sessionStorage.removeItem(key);
    mount(change, true);
    const reattached = snap();
    editor._selectModule(2);
    const firstPaint = snap();
    await new Promise(resolve => setTimeout(resolve, 100));
    const later = snap();
    const themes = [];
    for (const appearance of ['light', 'dark', 'ha']) {
      mount({...change, appearance});
      const bracket = preview._contentContainer.firstElementChild;
      themes.push([bracket.dataset.appearance, snap()[2]]);
    }
    return {afterToggle, scroll, changed, second, reattached, firstPaint, later, themes,
      savedPreview: Object.keys(change).some(k => k.startsWith('_preview'))};
  });
  const blue = '#0284c7';
  expect(results.afterToggle).toEqual(['m1', 'Primeira Liga', blue]);
  expect(results.scroll).toBe(90);
  expect(results.changed).toEqual(['m1']);
  expect(results.second).toEqual(['m2', 'Primeira Liga', blue]);
  expect(results.reattached).toEqual(results.second);
  expect(results.firstPaint).toEqual(['m3', 'Taça de Portugal', blue]);
  expect(results.later).toEqual(results.firstPaint);
  expect(results.themes).toEqual(['light', 'dark', 'ha'].map(theme => [theme, blue]));
  expect(results.savedPreview).toBe(false);
  expect(errors).toEqual([]);
});

test('team history, last match and form agree on a shootout on a narrow screen', async ({page}) => {
  await page.setViewportSize({width: 350, height: 800});
  const errors = await open(page, {mode: 'hub', lang: 'pt-PT'});
  const result = await page.evaluate(async () => {
    const hub = document.querySelector('soccer-live-hub');
    const team = 'FC Porto', entity = 'sensor.porto';
    const match = {
      home_team: team, away_team:'Paredes', home_abbrev:'FCP', away_abbrev:'PAR',
      event_id:'101', state:'post', date:'20-11-2026 20:00', date_iso:'2026-11-20T20:00Z',
      home_score:'1', away_score:'1', home_winner:true, home_penalty:3, away_penalty:1,
    };
    const attrs = {team_name:team, matches:[{...match, event_id:'102', state:'pre', date_iso:'2027-01-19T20:00Z'}], previous_matches:[match]};
    hub.hass = {...window.__previewHass, states:{[entity]:{state:'pre', attributes:attrs}}};
    hub.setConfig({layout:'stack', modules:['team', 'last-match', 'team-form'].map(type => ({
      id:type, type, team, entity, show_previous_matches:true,
    }))});
    const children = [...hub.querySelector('.soccer-live-stack-wrapper').children];
    await Promise.all(children.map(el => el.updateComplete));
    const history = children[0].shadowRoot;
    const row = history.querySelector('.fixture');
    row.click();
    return [children.length, row.querySelector('.fixture-score.W')?.textContent,
      row.querySelector('.form-badge')?.textContent, document.querySelector('.popup-clock')?.textContent];
  });
  expect(result[0]).toBe(1);
  expect(result[1]).toContain('3-1 pen.');
  expect(result[2]).toBe('V');
  expect(result[3]).toContain('3-1 pen.');
  expect(errors).toEqual([]);
});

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
  const picker = await page.evaluate(() => window.customCards
    .map(card => card.type).filter(type => /^(custom:)?soccer-live/.test(type)));
  expect(picker).toEqual(['soccer-live-hub']);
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
      const haCard = card.shadowRoot.querySelector('soccer-live-rounds').shadowRoot.querySelector('.knockout');
      const nav = card.shadowRoot.querySelector('.standings-views button[aria-pressed=true]');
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

test('Hub and Editor migrate Chave to Standings and hide inner hide_header toggle', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 900 });
  const errors = await open(page, { mode: 'editor', lang: 'pt' });
  await page.waitForFunction(() => Boolean(
    document.querySelector('soccer-live-hub-editor')?.shadowRoot?.querySelector('select')
  ));
  const edState = await page.evaluate(async () => {
    const editor = document.querySelector('soccer-live-hub-editor');
    editor._selectModule(1);
    await new Promise(r => setTimeout(r, 250));
    const subEditor = editor.shadowRoot.querySelector('soccer-live-standings-editor');
    subEditor.setConfig({...subEditor.config, style:'tree', tree_show_playoffs:true});
    await subEditor.updateComplete;
    const hasHideHeader = Boolean(subEditor?.shadowRoot?.querySelector('[data-config-value="hide_header"]'));
    return {
      listText: editor.shadowRoot.textContent.replace(/\s+/g, ' '),
      hasSubEditor: Boolean(subEditor),
      styleSelector: !!subEditor.shadowRoot.querySelector('[data-config-value="style"],[data-config-value="tree_show_playoffs"]'),
      stale: 'style' in subEditor.config || 'tree_show_playoffs' in subEditor.config,
      hasHideHeader,
    };
  });
  expect(edState.hasSubEditor).toBe(true);
  expect(edState.styleSelector).toBe(false);
  expect(edState.stale).toBe(false);
  expect(edState.hasHideHeader).toBe(false);
  expect(edState.listText).toContain('Classificação');
  expect(errors).toEqual([]);
});

test('the legacy cup module opens one round at a time and shares its table and calendar', async ({page}) => {
  const errors = await open(page, {mode:'hub',lang:'pt'});
  const hub = page.locator('soccer-live-hub');
  const card = hub.locator('soccer-live-standings');
  const rounds = card.locator('.round-nav-tab');
  await expect(rounds).toHaveCount(4);
  await rounds.last().click();
  await expect(rounds.last()).toHaveAttribute('aria-pressed','true');
  await expect(card.locator('.tie')).toHaveCount(1);
  await expect(card.locator('.leg')).toHaveCount(0);
  await rounds.first().click();
  await expect(card.locator('.tie')).toHaveCount(8);
  await card.locator('.standings-views button').first().click();
  await expect(card.locator('.team-link').first()).toBeVisible();
  await expect(card.locator('.tie')).toHaveCount(0);
  await hub.locator('.schedule-button').click();
  await expect(page.locator('.sched-match').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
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
    const rounds = el.shadowRoot.querySelector('soccer-live-rounds');
    const root = rounds.shadowRoot;
    const names = () => [...root.querySelectorAll('.tie')]
      .map(c => [...c.querySelectorAll('.tname')].map(n => n.textContent.trim()).join(' / '));
    const col0 = names();
    root.querySelectorAll('.round-nav-tab')[1].click();
    await rounds.updateComplete;
    const col1 = names();
    el.remove();
    return {col0,col1};
  });
  expect(uclCheck.col1).toEqual(['Paris Saint-Germain / Liverpool', 'Real Madrid / Bayern', 'Barcelona / Atletico Madrid', 'Sporting / Arsenal']);
  expect(uclCheck.col0).toEqual(['Paris Saint-Germain / Chelsea','Galatasaray / Liverpool',
    'Real Madrid / Man City','Atalanta / Bayern','Newcastle / Barcelona','Atletico Madrid / Tottenham',
    'Bodo/Glimt / Sporting','Leverkusen / Arsenal']);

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
            league_info: [{ name: 'UEFA Nations League', startDate: '01-06-2026', endDate: '01-07-2027' }],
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
                name: 'Promotionrelegation Playoffs',
                ties: [
                  {
                    team_a: { name: 'Cyprus', abbrev: 'CYP' },
                    team_b: { name: 'North Macedonia', abbrev: 'MKD' },
                    division: 'B/C',
                    leg1: { state: 'pre', home_team: 'Cyprus', away_team: 'North Macedonia', date_iso: futureIso },
                    leg2: { state: 'pre', home_team: 'North Macedonia', away_team: 'Cyprus', date_iso: futureIso },
                  },
                ],
              },
              {
                name: 'Quarterfinals',
                ties: [
                  {
                    team_a: { name: 'Netherlands', abbrev: 'NED' },
                    team_b: { name: 'Portugal', abbrev: 'POR' },
                    leg1: { state: 'pre', home_team: 'Netherlands', away_team: 'Portugal', home_score: 0, away_score: 0, date_iso: futureIso },
                    leg2: { state: 'pre', home_team: 'Portugal', away_team: 'Netherlands', home_score: 0, away_score: 0, date_iso: futureIso },
                    tied: true,
                  },
                ],
              },
              {
                name: 'Semifinals',
                ties: [
                  // Stale 2024-25 C/D play-off played in March 2026 -> filtered out by season window
                  {
                    team_a: { name: 'Gibraltar', abbrev: 'GIB' },
                    team_b: { name: 'Latvia', abbrev: 'LVA' },
                    leg1: { state: 'post', home_team: 'Gibraltar', away_team: 'Latvia', home_score: 0, away_score: 1, date_iso: '2026-03-26T17:00:00Z' },
                    leg2: { state: 'post', home_team: 'Latvia', away_team: 'Gibraltar', home_score: 1, away_score: 0, date_iso: '2026-03-31T17:00:00Z' },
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
    const root = el.shadowRoot.querySelector('soccer-live-rounds').shadowRoot;
    const tabs = [...root.querySelectorAll('.round-nav-tab')].map(n => n.textContent.trim());
    const mainTitle = root.querySelector('.knockout > h4')?.textContent.trim() || '';
    const parallelTitle = root.querySelector('.parallel-track-section h4')?.textContent.trim() || '';
    const parallelDiv = root.querySelector('.parallel-division-label')?.textContent.trim() || '';
    const legValues = [...root.querySelectorAll('.leg')].map(n => n.textContent.trim());
    const connectorPaths = root.querySelectorAll('.connector-svg path').length;
    const bodyText = root.textContent.replace(/\s+/g, ' ');
    const bannerEl = root.querySelector('.my-next-banner');
    const bannerText = bannerEl?.textContent.replace(/\s+/g, ' ') || '';
    const venuePills = root.querySelectorAll('.mnb-venue').length;
    el.remove();
    return { tabs, mainTitle, parallelTitle, parallelDiv, legValues, connectorPaths, bodyText, hasBanner: Boolean(bannerEl), bannerText, venuePills };
  });

  expect(nlCheck.tabs.some(t => /Meias-finais/i.test(t))).toBe(false);
  expect(nlCheck.bodyText).not.toContain('GIB');
  expect(nlCheck.bodyText).not.toContain('Promotionrelegation');
  expect(nlCheck.mainTitle).toBe('Quartos de final');
  expect(nlCheck.parallelTitle).toContain('Play-offs de subida/descida');
  expect(nlCheck.parallelDiv).toContain('B/C');
  expect(nlCheck.legValues.length).toBeGreaterThan(0);
  expect(nlCheck.legValues.every(v => v === '-')).toBe(true);
  expect(nlCheck.connectorPaths).toBe(0);
  expect(nlCheck.bodyText).not.toContain('Empate no agregado');
  expect(nlCheck.hasBanner).toBe(false);
  expect(nlCheck.bodyText).toContain('Países Baixos');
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
    const blocks = [...bracket.shadowRoot.querySelectorAll('.group-cell')];
    const groupA1Title = blocks[0].querySelector('.group-title')?.textContent.trim() || '';
    const groupA1Names = [...blocks[0].querySelectorAll('.team-link')].map(n => n.textContent.trim());
    const groupA2Names = [...blocks[1].querySelectorAll('.team-link')].map(n => n.textContent.trim());
    bracket.remove();

    const cup = document.createElement('soccer-live-bracket');
    cup.setConfig({ entity: 'sensor.soccer_live_por_taca_portugal', my_team: 'FC Porto' });
    cup.hass = bracket.hass;
    document.body.appendChild(cup);
    await new Promise(r => setTimeout(r, 120));
    const cupRoundTitle = cup.shadowRoot.querySelector('soccer-live-rounds').shadowRoot.querySelector('h4')?.textContent.trim() || '';
    const cupTeams = [...cup.shadowRoot.querySelector('soccer-live-rounds').shadowRoot.querySelectorAll('.tname')].map(n => n.textContent.trim());
    cup.remove();

    const cupPens = document.createElement('soccer-live-bracket');
    cupPens.setConfig({ entity: 'sensor.taca_pens', my_team: 'FC Porto' });
    cupPens.hass = {
      language: 'pt',
      states: {
        'sensor.taca_pens': {
          state: 'ok',
          attributes: {
            sensor_type: 'match_day',
            league_name: 'Taca de Portugal',
            league_info: [{ name: 'Taca de Portugal', startDate: '01-06-2026', endDate: '01-07-2027' }],
            matches: [
              {
                event_id: 'fcp-r4',
                home_team: 'FC Porto',
                away_team: 'Paredes',
                home_score: '1',
                away_score: '1',
                state: 'post',
                status: 'Final Score - After Penalties',
                status_detail: 'FT-Pens',
                period: 5,
                season_info: '4th-round',
                group: '4th Round',
                date_iso: '2026-11-20T20:45:00Z',
                post_match_analysis: { winner: 'draw' },
              },
              {
                event_id: 'fcp-r5',
                home_team: 'União Leiria',
                away_team: 'Porto',
                home_score: '0',
                away_score: '2',
                state: 'post',
                status: 'Full Time',
                status_detail: 'FT',
                season_info: '5th-round',
                group: '5th Round',
                date_iso: '2026-12-17T20:45:00Z',
              },
            ],
          },
        },
      },
    };
    document.body.appendChild(cupPens);
    await new Promise(r => setTimeout(r, 120));
    const rounds = cupPens.shadowRoot.querySelector('soccer-live-rounds');
    const root = rounds.shadowRoot;
    const pick = async index => {
      root.querySelectorAll('.round-nav-tab')[index].click();
      await rounds.updateComplete;
      return root.querySelector('.round-ties').textContent.replace(/\s+/g,' ').trim();
    };
    const r4Col = await pick(0);
    const r5Col = await pick(1);
    const r5Scores = [...root.querySelectorAll('.leg')].map(n => n.textContent.trim());
    cupPens.remove();

    return { groupA1Title, groupA1Names, groupA2Names, cupRoundTitle, cupTeams, r4Col, r5Col, r5Scores };
  });

  expect(check.groupA1Title).toBe('Grupo A1');
  expect(check.groupA1Names).toEqual(['França', 'Bélgica', 'Itália', 'Turquia']);
  expect(check.groupA2Names).toEqual(['Países Baixos', 'Grécia', 'Alemanha', 'Sérvia']);
  expect(check.cupRoundTitle).toBe('4ª Eliminatória');
  expect(check.cupTeams).toEqual(['Lusitânia Lourosa', 'FC Porto']);
  expect(check.r4Col).toContain('PEN');
  expect(check.r4Col).toContain('Ganhou');
  expect(check.r4Col).not.toContain('Eliminado');
  expect(check.r5Scores).toEqual(['0', '2']);
  expect(check.r5Col).toContain('Ganhou');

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
    const subEditor = editor.shadowRoot.querySelector('soccer-live-standings-editor');
    return [...(subEditor?.shadowRoot?.querySelector('select')?.querySelectorAll('option') || [])].map(o => o.value);
  });
  expect(editorOptions).toContain('sensor.soccer_live_por_taca_portugal');
  expect([...errors, ...editorErrors]).toEqual([]);
});

test('last match reads offline attributes and drops them on entity change', async ({ page }) => {
  const errors = await open(page);
  const values = await page.evaluate(async () => {
    const card = document.createElement('soccer-live-last-match');
    card.setConfig({ entity: 'sensor.first' });
    card.hass = { ...window.__previewHass, states: {
      'sensor.first': { state: 'ready', attributes: { matches: [{state:'post',home_team:'Porto',away_team:'Braga',home_score:2,away_score:0,date:'2026-04-04T20:00Z'}], season_id: 2 } },
    } };
    document.body.append(card);
    await card.updateComplete;
    card.hass = { ...card.hass, states: {} };
    await card.updateComplete;
    const cached = card.shadowRoot.querySelector('.fixture')?.textContent.includes('Porto');
    card.setConfig({ entity: 'sensor.second' });
    await card.updateComplete;
    return [cached, !!card.shadowRoot.querySelector('.fixture')];
  });
  expect(values).toEqual([true, false]);
  expect(errors).toEqual([]);
});

test('documentation preview renders both modules and switches appearance', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**', route => route.abort());
  await page.goto(pathToFileURL(resolve('docs/preview.html')).href);
  await page.selectOption('#language', 'pt');
  await page.selectOption('#skin', 'light');
  for (const type of ['team','standings']) {
    const module = page.locator('soccer-live-hub soccer-live-' + type).first();
    await expect(module.locator('ha-card').first()).toBeVisible();
    expect(await module.evaluate(el => el._config.appearance)).toBe('light');
  }
  expect(errors).toEqual([]);
});

test('draw slots use the list even with legacy tree settings, and remain in schedule and banner', async ({ page }) => {
  const errors = await open(page);
  await page.setViewportSize({ width: 375, height: 900 });
  const result = await page.evaluate(async () => {
    const card = document.createElement('soccer-live-bracket');
    const config = { entity: 'sensor.draw', my_team: 'Alpha', language: 'pt' };
    const game = { date_iso: new Date(Date.now() + 86400000).toISOString(), state: 'pre',
      home_team: 'Alpha', away_team: 'TBD', away_logo: 'wrong.png', time_tbd: true,
      home_score: 0, away_score: 0, season_info: 'quarterfinals' };
    const matches = [game, { ...game, home_team: 'Bravo', away_team: 'Charlie / Delta' },
      { ...game, home_team: 'Winner of QF 1', away_team: 'Unknown', season_info: 'semifinals' }];
    const update = games => {
      card.hass = { ...window.__previewHass, states: { 'sensor.draw': { state: 'ok', attributes: { matches: games } } } };
    };
    card.setConfig(config);
    update(matches);
    document.querySelector('#target').replaceChildren(card);
    await card.updateComplete;
    const el = card.shadowRoot.querySelector('soccer-live-rounds');
    const root = el.shadowRoot;
    const texts = sel => [...root.querySelectorAll(sel)].map(e => e.textContent.trim());
    const slots = async () => {
      const result = [];
      for (const btn of root.querySelectorAll('.round-nav-tab')) {
        btn.click();
        await el.updateComplete;
        result.push(...texts('.tie-row [data-slot]'));
      }
      return result;
    };
    const list = await slots();
    const invalid = root.querySelectorAll('.winner-arrow, .leg, img[src="wrong.png"]').length;
    el.schedule = true;
    await el.updateComplete;
    const schedule = texts('.sched-name');
    el.schedule = false;
    card.setConfig({...config,style:'tree'});
    await card.updateComplete;
    const legacy = await slots();
    const tree = root.querySelector('.tree-wrap') !== null;
    update([{...game,away_team:'Echo',away_abbrev:'ECH',away_logo:''}]);
    await card.updateComplete;
    await el.updateComplete;
    return {list,invalid,schedule,legacy,tree,confirmed:texts('.tie-row .tname')};
  });
  for (const labels of [result.list, result.schedule, result.legacy]) {
    expect(labels).toContain('Por definir');
    expect(labels).toContain('Charlie / Delta');
    expect(labels).toContain('Vencedor de QF 1');
  }
  expect(result.invalid).toBe(0);
  expect(result.tree).toBe(false);
  expect(result.confirmed).toContain('Echo');
  expect(errors).toEqual([]);
});

test('editor assigns the corresponding source for both Hub modules', async ({ page }) => {
  const errors = await open(page, { mode: 'editor', lang: 'pt' });
  const result = await page.evaluate(() => {
    const editor = document.createElement('soccer-live-hub-editor');
    editor.hass = { ...window.__previewHass, states: {} };
    editor.setConfig({
      type: 'custom:soccer-live-hub', modules: [], language: 'pt',
      match_model: 'sensor.team', standings_model: 'sensor.table',
      last_match_model: 'sensor.last', bracket_model: 'sensor.cup',
    });
    const output = {};
    editor.addEventListener('config-changed', e => {
      const mod = e.detail.config.modules.at(-1);
      output[mod.type] = mod.entity;
    });
    for (const type of ['team','standings']) {
      editor._addModule(type);
    }
    return output;
  });
  expect(result).toEqual({
    team: 'sensor.team',
    standings: 'sensor.table',
  });
  expect(errors).toEqual([]);
});

test('Hub keeps its header stable and releases removed modules across layout changes', async ({ page }) => {
  const errors = await open(page, { mode: 'hub' });
  const result = await page.evaluate(async () => {
    const hub = document.querySelector('soccer-live-hub');
    const config = hub._config;
    const header = hub.querySelector('.soccer-live-card-title');
    const first = header.firstElementChild;
    for (let i = 0; i < 20; i++) hub.hass = { ...window.__previewHass };
    const stable = first === header.firstElementChild;
    for (let i = 0; i < 20; i++) {
      hub.setConfig({ ...config, modules: [{ ...config.modules[0], id: 'tmp' + i }] });
    }
    const retained = hub._childElements.size;
    hub.setConfig({ ...config, modules: [] });
    const empty = hub._childElements.size;
    hub.setConfig(config);
    const restored = Boolean(hub.querySelector('soccer-live-standings'));
    hub.setConfig({ ...config, layout: 'stack' });
    const stacked = hub.querySelector('.soccer-live-stack-wrapper').children.length;
    hub.setConfig({ ...config, title: 'Updated' });
    return { stable, retained, empty, restored, stacked, title: hub.querySelector('.soccer-live-card-title').textContent.includes('Updated') };
  });
  expect(result).toEqual({ stable: true, retained: 1, empty: 0, restored: true, stacked: 2, title: true });
  expect(errors).toEqual([]);
});

test('on-demand ESPN details survive new HA snapshots for finished and upcoming games', async ({page}) => {
  await page.setViewportSize({width: 350, height: 800});
  const errors = await open(page, {lang: 'pt'});
  const result = await page.evaluate(async () => {
    const reports = [];
    for (const phase of ['post', 'pre']) {
      const last = phase === 'post';
      const card = document.createElement(last ? 'soccer-live-last-match' : 'soccer-live-team');
      const entity = 'sensor.test';
      const match = Object.freeze({event_id:'101', state:phase, league_slug:'por.1',
        date_iso:'2026-12-17T20:00Z', date:'2026-12-17T20:00Z', home_team:'FC Porto',
        away_team:'Arouca', home_score:last ? '2' : '', away_score:last ? '0' : ''});
      const attributes = {team_name:'FC Porto', hub_domain:'soccer_live_hub', sensor_type:'team_matches_mixed',
        detail_service:'soccer_live_hub.get_match_details', matches:[match]};
      let calls = 0, reply;
      const update = () => {
        card.hass = {...window.__previewHass, states:{[entity]:{state:phase,
          attributes:{...attributes, matches:[Object.freeze({...match})]}}}, callWS: req => {
          if (req.service_data.match_id !== '101' || !req.return_response) throw Error('Wrong request');
          calls++;
          return new Promise(resolve => {reply = resolve;});
        }};
      };
      card.setConfig({entity, language:'pt'});
      document.querySelector('#target').replaceChildren(card);
      update();
      await card.updateComplete;
      await card.updateComplete;
      card.shadowRoot.querySelector(last ? '.fixture' : '.info-btn').click();
      await card.updateComplete;
      update();
      await card.updateComplete;
      const dialog = document.querySelector('dialog[open]');
      const loading = dialog.innerText.includes('A carregar');
      reply({response: {match: {
        detail_loaded:true, venue:'Estádio do Dragão', referee:'Referee Test',
        home_statistics: last ? {totalShots:'12', possessionPct:'52'} : {goalsConceded:'12'},
        away_statistics: last ? {totalShots:'7', possessionPct:'48', yellowCards:'2'} : {goalsConceded:'21'},
        home_recent:[{home:true, opponent:'Santa Clara', result:'D', home_score:'2', away_score:'2'}],
        away_leaders:[{name:'Player Test', value:'7', stat:'totalGoals'}],
        key_events:last ? [{type:'goal', type_text:'Goal', athletes:['Scorer Test'], clock:"52'"}] : [],
        lineup_home:last ? [{name:'Starter Test', jersey:1, starter:true}] : [],
      }}});
      await new Promise(resolve => setTimeout(resolve, 20));
      const loaded = dialog.innerText.includes('Referee Test');
      update();
      await card.updateComplete;
      const box = dialog.querySelector('.lmp-box,.popup-box');
      reports.push({calls, loading, loaded, text:dialog.innerText,
        bars:dialog.querySelectorAll('.lmp-bar').length,
        overflow:box.scrollWidth - box.clientWidth, stats:dialog.querySelectorAll('.lmp-stat').length});
      card.remove();
    }
    return reports;
  });
  for (const report of result) {
    expect(report.calls).toBe(1);
    expect(report.loading && report.loaded).toBe(true);
    expect(report.overflow).toBeLessThanOrEqual(1);
    expect(report.text).toContain('Santa Clara');
    expect(report.text).toContain('Player Test');
    expect(report.text).toContain('Árbitro');
    expect(report.text).not.toContain('A carregar');
  }
  expect(result[0].stats).toBe(3);
  expect(result[0].bars).toBe(2);
  expect(result[0].text).toContain('Scorer Test');
  expect(result[0].text).toContain('Starter Test');
  expect(result[1].text.toLowerCase()).toContain('estatísticas da época');
  expect(result[1].text).toContain('Golos sofridos');
  expect(errors).toEqual([]);
});

test('a successful empty ESPN summary shows the same message in both sheets', async ({page}) => {
  const errors = await open(page, {lang:'pt'});
  const messages = await page.evaluate(async () => {
    const result = [];
    for (const phase of ['post', 'pre']) {
      const last = phase === 'post';
      const card = document.createElement(last ? 'soccer-live-last-match' : 'soccer-live-team');
      const entity = 'sensor.test';
      const match = {event_id:'101', state:phase, league_slug:'por.1', date:'2026-12-17T20:00Z',
        home_team:'FC Porto', away_team:'Arouca', detail_loaded:true, key_events:[]};
      card.setConfig({entity, language:'pt'});
      document.querySelector('#target').replaceChildren(card);
      card.hass = {...window.__previewHass, states:{[entity]:{state:phase, attributes:{
        team_name:'FC Porto', hub_domain:'soccer_live_hub', matches:[match],
        detail_service:'soccer_live_hub.get_match_details'}}}};
      await card.updateComplete;
      await card.updateComplete;
      card.shadowRoot.querySelector(last ? '.fixture' : '.info-btn').click();
      await card.updateComplete;
      result.push(document.querySelector('dialog[open] .lmp-empty-info')?.innerText);
      card.remove();
    }
    return result;
  });
  expect(messages[0]).toContain('indisponíveis');
  expect(messages[1]).toBe(messages[0]);
  expect(errors).toEqual([]);
});

test('open last-match dialog updates scores and closes on removal', async ({ page }) => {
  const errors = await open(page);
  const scores = await page.evaluate(async () => {
    const card = document.createElement('soccer-live-last-match');
    card.setConfig({ entity: 'sensor.result', language: 'pt' });
    const update = async score => {
      const fixture = { event_id: '42', state: 'post', home_team: 'Alpha', away_team: 'Beta',
        home_score: score, away_score: 1, date_iso: '2026-04-04T20:00Z' };
      card.hass = { ...window.__previewHass, states: { 'sensor.result': { state: 'ok', attributes: { matches: [fixture] } } } };
      await card.updateComplete;
      return document.querySelector('.popup-score')?.textContent.trim();
    };
    document.body.append(card);
    await update(2);
    await card.updateComplete;
    card.shadowRoot.querySelector('.fixture').click();
    const before = document.querySelector('.popup-score').textContent.trim();
    const after = await update(3);
    card.remove();
    return [before, after, !!document.querySelector('.popup-score')];
  });
  expect(scores[0]).toMatch(/^2.*1$/);
  expect(scores[1]).toMatch(/^3.*1$/);
  expect(scores[2]).toBe(false);
  expect(errors).toEqual([]);
});

test('live score advances while visible and catches up when reopening an inactive tab', async ({ page }) => {
  const errors = await open(page, { mode: 'hub', phase: 'live', lang: 'pt' });
  await page.evaluate(() => {
    const hub = document.querySelector('soccer-live-hub');
    hub.setConfig({ ...hub._config, modules: [
      { id: 'team', type: 'team', title: 'Live', category: 'League', entity: 'sensor.preview_team' },
      { id: 'table', type: 'standings', title: 'Table', category: 'League', entity: 'sensor.preview_standings' },
    ] });
    window.updateScore = home_score => {
      const hass = window.__previewHass;
      const entity = hass.states['sensor.preview_team'];
      const matches = entity.attributes.matches.map((m, i) => i ? m : { ...m, home_score });
      const state = { ...entity, attributes: { ...entity.attributes, matches } };
      hub.hass = { ...hass, states: { ...hass.states, 'sensor.preview_team': state } };
    };
  });
  const team = page.locator('soccer-live-team');
  await page.evaluate(() => window.updateScore('3'));
  await expect(team).toContainText(/3\s*[-\u2013]\s*1/);
  const tabs = page.locator('.soccer-live-hub-tab-bar');
  await tabs.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(team).toHaveCount(0);
  await page.evaluate(() => window.updateScore('4'));
  await tabs.getByRole('button', { name: 'Live', exact: true }).click();
  await expect(team).toContainText(/4\s*[-\u2013]\s*1/);
  await expect(tabs.getByRole('button', { name: 'Live', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('Hub resolves team sensors after configuration in tabs and stack', async ({page}) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const target = document.querySelector('#target');
    target.replaceChildren();
    for (const layout of ['tabs','stack']) {
      const hub = document.createElement('soccer-live-hub');
      hub.setConfig({type:'custom:soccer-live-hub',layout,team:'FC Porto',modules:[{id:'one',type:'team'}]});
      target.appendChild(hub);
      const attrs = window.__previewHass.states['sensor.preview_team'].attributes;
      hub.hass = {...window.__previewHass, states:{'sensor.renamed':{state:'pre',attributes:{
        ...attrs,hub_domain:'soccer_live_hub',sensor_type:'team_matches_mixed',team_name:'FC Porto',
        matches:[{...attrs.matches[0],home_team:'FC Porto',away_team:'Nacional'}]
      }}}};
    }
  });
  const teams = page.locator('#target soccer-live-team');
  await expect(teams).toHaveCount(2);
  for (const team of await teams.all()) await expect(team.locator('ha-card.featured')).toContainText('Nacional');
  expect(errors).toEqual([]);
});

test('standings open an untracked team and nested match without losing the list on mobile', async ({page}) => {
  await page.setViewportSize({width:340,height:780});
  const errors = await open(page, {lang:'pt'});
  await page.evaluate(() => {
    const card = document.createElement('soccer-live-standings');
    card.setConfig({entity:'sensor.table',language:'pt',highlight_team:'FC Porto'});
    const source = {league_slug:'por.1',league_name:'Portuguese Primeira Liga',season_year:2026,
      config_entry_id:'example',hub_domain:'soccer_live_hub',detail_service:'soccer_live_hub.get_match_details'};
    const matches = Array.from({length:14},(_,i)=>({event_id:String(i+1),league_slug:'por.1',
      home_team:'Rio Ave',away_team:'Benfica',home_id:'2',away_id:'1929',home_score:'2',away_score:'5',
      date_iso:new Date(Date.UTC(2026,11,i+1,19)).toISOString(),state:i<7?'post':'pre'}));
    window.requests = [];
    window.refreshTable = (points = 40, season_year = 2026) => {
      const standings = [{rank:1,team_name:'FC Porto',team_id:'437',points:43},
        {rank:2,team_name:'Benfica',team_id:'1929',games_played:15,points,
          wins:13,draws:1,losses:1,goals_for:46,goals_against:14,goal_difference:32}];
      card.hass = {...window.__previewHass,states:{
        'sensor.table':{state:'ready',attributes:{...source,sensor_type:'standings',season_year,
          standings_groups:[{name:'Liga',standings}]}},
        'sensor.calendar':{state:'pre',attributes:{...source,sensor_type:'match_day',season_year,matches}},
      },callWS:async req=>{
        window.requests.push(req.service_data.match_id);
        return {response:{match:{detail_loaded:true,venue:'Estádio do Rio Ave'}}};
      }};
    };
    window.refreshTable();
    document.querySelector('#target').replaceChildren(card);
  });
  const sheet = page.locator('dialog.slh-standing[open]');
  const card = page.locator('#target soccer-live-standings');
  await card.getByRole('button',{name:'Benfica'}).press('Enter');
  await expect(sheet).toHaveAccessibleName('Benfica');
  await expect(sheet.locator('dd')).toHaveText(['#2','40','15','13','1','1','46','14','+32']);
  await expect(sheet.locator('.fixture')).toHaveCount(10);
  expect(await sheet.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>window.requests)).toEqual([]);
  const updates = await card.evaluate(async el=>{
    const sort = el._sortStandings.bind(el);
    let sorts = 0;
    el._sortStandings = (...args) => {sorts++;return sort(...args);};
    el.hass = {...el.hass,states:{...el.hass.states,'sensor.other':{state:'on'}}};
    await el.updateComplete;
    const unrelated = sorts;
    const calendar = el.hass.states['sensor.calendar'].attributes;
    el.hass = {...el.hass,states:{...el.hass.states,
      'sensor.calendar':{state:'in',attributes:{...calendar,matches:calendar.matches.map(m=>
        m.event_id === '8' ? {...m,state:'in'} : m)}}}};
    await el.updateComplete;
    return {unrelated,calendar:sorts};
  });
  expect(updates).toEqual({unrelated:0,calendar:1});
  await expect(sheet.locator('.fixture')).toHaveCount(11);
  await expect(sheet.locator('.fixture').first()).toContainText('Em direto');
  await card.evaluate(el => {
    const calendar = el.hass.states['sensor.calendar'].attributes;
    el.hass = {...el.hass,states:{...el.hass.states,
      'sensor.calendar':{state:'in',attributes:{...calendar,matches:calendar.matches.map(m=>
        m.state === 'in' ? {...m,status:'STATUS_HALFTIME',clock:"45'+1'"} : m)}}}};
  });
  await expect(sheet.locator('.fixture .paused')).toHaveText('Intervalo');
  expect(await sheet.locator('.fixture .paused').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.evaluate(()=>window.refreshTable());
  await expect(sheet.locator('.fixture')).toHaveCount(10);
  await sheet.locator('.fixture').first().click();
  const details = page.locator('.soccer-live-popup-portal[open]');
  await expect(details).toContainText('Estádio do Rio Ave');
  await page.evaluate(()=>window.refreshTable(41));
  await expect(sheet.locator('dd').nth(1)).toHaveText('41');
  await page.evaluate(()=>window.refreshTable(46));
  await expect(sheet.locator('dd').first()).toHaveText('#1');
  await expect(details).toContainText('Estádio do Rio Ave');
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await sheet.locator('.fixture').last().click();
  await expect(details.locator('.popup-score')).toHaveText('VS');
  expect(await page.evaluate(()=>window.requests)).toEqual(['7','12']);
  await page.evaluate(()=>window.refreshTable(0,2027));
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('mini, grouped and bracket tables open the selected row even without a calendar', async ({page}) => {
  const errors = await open(page, {lang:'en'});
  for (const tag of ['soccer-live-standings','soccer-live-mini-standings','soccer-live-bracket']) {
    await page.evaluate(tag=>{
      const card = document.createElement(tag);
      card.setConfig({entity:'sensor.table',language:'en'});
      const standings_groups = ['A','B'].map((name,i)=>({name,standings:[
        {team_id:String(i+1),team_name:'Team '+name,rank:1,points:0,wins:0,losses:0},
      ]}));
      card.hass = {...window.__previewHass,states:{'sensor.table':{state:'ready',
        attributes:{sensor_type:'standings',standings_groups,stale:true}}}};
      document.querySelector('#target').replaceChildren(card);
    },tag);
    const card = page.locator('#target '+tag);
    const name = tag === 'soccer-live-mini-standings' ? 'Team A' : 'Team B';
    await card.getByRole('button',{name,exact:true}).click();
    const dialog = page.locator('dialog.slh-standing[open]');
    await expect(dialog).toHaveAccessibleName(name);
    await expect(dialog.getByRole('status')).toContainText('last available');
    await expect(dialog.locator('dd').nth(1)).toHaveText('0');
    await expect(dialog.locator('dd')).toHaveCount(4);
    await expect(dialog.locator('.fixture')).toHaveCount(0);
    await card.evaluate(el=>el.remove());
    await expect(dialog).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('knockout ties and schedule open the exact ESPN match on demand', async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  const errors = await open(page, {lang:'pt'});
  await page.evaluate(() => {
    const card = document.createElement('soccer-live-hub');
    card.setConfig({language:'pt',modules:[{id:'cup',type:'standings',entity:'sensor.cup',my_team:'FC Porto'}]});
    const base = {season_info:'Round 5',state:'post',league_slug:'por.taca.portugal'};
    const matches = [
      {...base,event_id:'401931828',home_team:'Uniao Leiria',away_team:'FC Porto',
        date_iso:'2026-12-17T19:00Z',home_score:'0',away_score:'2'},
      {...base,event_id:'401931836',home_team:'Vianense',away_team:'Mafra',
        date_iso:'2026-12-16T14:00Z',home_score:'0',away_score:'0',home_penalty:3,away_penalty:5},
      {...base,event_id:'3',state:'pre',home_team:'TBD',away_team:'TBD',date_iso:'2026-12-31T14:00Z'},
    ];
    window.requests = [];
    card.hass = {...window.__previewHass, states:{'sensor.cup':{state:'post',attributes:{
      matches, hub_domain:'soccer_live_hub', detail_service:'soccer_live_hub.get_match_details'}}},
      callWS:async req=>{
        window.requests.push(req.service_data.match_id);
        const venue = req.service_data.match_id === '401931828' ? 'Magalhães Pessoa' : 'José de Matos';
        return {response:{match:{detail_loaded:true,venue}}};
      }};
    document.querySelector('#target').replaceChildren(card);
  });
  const card = page.locator('#target soccer-live-hub');
  const dialog = page.locator('dialog.soccer-live-popup-portal[open]');
  const selected = card.locator('.tie.my-team');
  await expect(selected).toHaveAccessibleName(/Leiria.*FC Porto/);
  await expect(card.locator('.tie[role="button"]')).toHaveCount(2);
  expect(await page.evaluate(() => window.requests)).toEqual([]);
  await selected.click();
  await expect(dialog).toContainText('Magalhães Pessoa');
  await expect(dialog.locator('.popup-score')).toHaveText('0 - 2');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await card.locator('.tie.other-team[role="button"]').press('Enter');
  await expect(dialog).toContainText('José de Matos');
  await expect(dialog).toContainText('3-5 pen.');
  expect(await dialog.locator('.popup-box').evaluate(box => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.locator('.popup-close-btn').click();
  await card.locator('.schedule-button').click();
  await card.locator('.sched-match.my-team').press('Space');
  await expect(dialog).toContainText('Magalhães Pessoa');
  expect(await page.evaluate(() => window.requests)).toEqual(['401931828','401931836','401931828']);
  await card.evaluate(el => el.remove());
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('each leg has its own details and a late reply cannot overwrite the other leg', async ({page}) => {
  const errors = await open(page, {lang:'pt'});
  await page.evaluate(() => {
    const card = document.createElement('soccer-live-bracket');
    card.setConfig({entity:'sensor.cup',matches_entity:'sensor.calendar',my_team:'FC Porto',language:'pt'});
    const base = {season_info:'Semi-finals',tie_id:'9',league_slug:'por.taca.portugal'};
    const matches = [
      {...base,event_id:'100',home_team:'Arouca',away_team:'FC Porto',
        date_iso:'2026-12-17T19:00Z',state:'post',home_score:'1',away_score:'2'},
      {...base,event_id:'101',home_team:'FC Porto',away_team:'Arouca',
        date_iso:'2026-12-31T19:00Z',state:'pre'},
    ];
    window.requests = [];
    window.reply = {};
    card.hass = {...window.__previewHass, states:{
      'sensor.cup':{state:'pre',attributes:{}},
      'sensor.calendar':{state:'pre',attributes:{
        matches,hub_domain:'soccer_live_hub',detail_service:'soccer_live_hub.get_match_details'}}},
      callWS:req=>new Promise(resolve=>{
        const id = req.service_data.match_id;
        window.requests.push(id);
        window.reply[id] = venue=>resolve({response:{match:{detail_loaded:true,venue}}});
      })};
    document.querySelector('#target').replaceChildren(card);
  });
  const card = page.locator('#target soccer-live-bracket');
  await card.locator('.tie.my-team').click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('.popup-legs [aria-pressed=true]')).toHaveText('2.ª mão');
  expect(await page.evaluate(() => window.requests)).toEqual(['101']);
  await dialog.getByRole('button',{name:'1.ª mão'}).click();
  await page.evaluate(() => {window.reply['100']('Municipal'); window.reply['101']('Dragão');});
  await expect(dialog).toContainText('Municipal');
  await expect(dialog).not.toContainText('Dragão');
  await expect(dialog.locator('.popup-score')).toHaveText('1 - 2');
  await dialog.getByRole('button',{name:'2.ª mão'}).click();
  await expect(dialog).toContainText('Dragão');
  await expect(dialog.locator('.popup-score')).toHaveText('VS');
  expect(await page.evaluate(() => window.requests)).toEqual(['101','100']);
  await card.evaluate(el => {
    const calendar = el.hass.states['sensor.calendar'].attributes;
    el.hass = {...el.hass,states:{...el.hass.states,
      'sensor.calendar':{state:'in',attributes:{...calendar,matches:calendar.matches.map(m=>
        m.event_id === '101' ? {...m,state:'in',status:'STATUS_HALFTIME',clock:"45'+1'",detail_loaded:true} : m)}}}};
  });
  await expect(card.locator('.tie .paused')).toHaveText('Intervalo');
  await expect(dialog.locator('.popup-clock')).toHaveText('Intervalo');
  expect(await page.evaluate(() => window.requests)).toEqual(['101','100']);
  await card.evaluate(el => el.setConfig({entity:'sensor.different'}));
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Champions league phase stays in standings and schedule, outside knockout view', async ({page}) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const card = document.createElement('soccer-live-hub');
    card.setConfig({language:'pt',modules:[{id:'ucl',type:'standings',entity:'sensor.calendar',my_team:'FC Porto'}]});
    const matches = [{event_id:'1',season_info:'league-phase',home_team:'FC Porto',away_team:'Slavia Prague',
      date_iso:new Date(Date.now()+86400000).toISOString(),state:'pre'}];
    const standings_groups = [{name:'League Phase',standings:[{rank:1,team_name:'FC Porto',points:3}]}];
    card.hass = {...window.__previewHass, states:{'sensor.calendar':{state:'pre',attributes:{matches,standings_groups}}}};
    document.querySelector('#target').replaceChildren(card);
  });
  const card = page.locator('#target soccer-live-hub');
  await expect(card.locator('.standings-views,.tie-row,.empty-state')).toHaveCount(0);
  await expect(card.locator('.team-link')).toContainText('FC Porto');
  await card.locator('.schedule-button').click();
  await expect(card.locator('.sched-name').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('mobile Matches keeps the featured match, venue, TV updates and independent fixture limits', async ({page}) => {
  const errors = await open(page, {lang:'pt-PT'});
  await page.setViewportSize({width:340,height:840});
  await page.evaluate(() => {
    const hub = document.createElement('soccer-live-hub');
    document.querySelector('#target').replaceChildren(hub);
    const matches = Array.from({length:11}, (_,i) => ({
      home_team:'FC Porto',away_team:'Vitória de Guimarães',home_id:'437',away_id:'2',
      event_id:String(i+1), league_slug:'por.1', league_name:'Primeira Liga',
      state:i<5?'post':i===5?'in':'pre', date_iso:new Date(Date.UTC(2026, 8, i+1, 18)).toISOString(),
      venue:'Estádio do Dragão', ...(i<=5?{home_score:2,away_score:0}:{}),
    }));
    const sensor = {state:'live',attributes:{hub_domain:'soccer_live_hub',sensor_type:'team_matches_mixed',
      team_name:'FC Porto',team_id:'437',matches:matches.slice(5),upcoming_matches:matches.slice(6),
      previous_matches:matches.slice(0,5),competitions:[{slug:'por.1',name:'Primeira Liga'}]}};
    const options = {id:'m',type:'team',team:'FC Porto',entity:'sensor.t',league_slug:'por.1',
      broadcast_entity:'sensor.tv',hide_meta:true};
    window.changeLimits = changes => hub.setConfig({language:'pt',modules:[{...options,...changes}]});
    window.changeChannel = channel => {
      hub.hass = {...window.__previewHass, states:{'sensor.t':sensor,'sensor.tv':{state:channel}}};
    };
    window.changeLimits({});
    window.changeChannel('Canal A');
  });
  const featured = target(page).locator('.featured.live');
  await expect(featured).toHaveCount(1);
  await expect(featured.locator('.smm-venue')).toContainText('Estádio do Dragão');
  await expect(featured.locator('.smm-broadcast-banner')).toContainText('Canal A');
  const fixtures = target(page).locator('.fixture');
  await expect(fixtures).toHaveCount(10);
  expect(await fixtures.evaluateAll(rows => rows.map(row=>row.dataset.event)))
    .toEqual(['5','4','3','2','1','7','8','9','10','11']);
  expect(await fixtures.evaluateAll(rows => rows.every(row=>row.scrollWidth<=row.clientWidth+1))).toBe(true);
  await page.evaluate(()=>window.changeChannel('Canal B'));
  await expect(featured.locator('.smm-broadcast-banner')).toContainText('Canal B');
  await page.evaluate(()=>window.changeLimits({previous_count:0,upcoming_count:0,hide_broadcasts:true}));
  await expect(fixtures).toHaveCount(0);
  await expect(featured.locator('.smm-venue')).toContainText('Estádio do Dragão');
  await expect(featured.locator('.smm-broadcast-banner')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the kickoff badge follows the HA day without redrawing the card or ticking live', async ({page}) => {
  await page.setViewportSize({width:320,height:590});
  const errors = await open(page, {lang:'en'});
  await page.clock.install({time:new Date('2026-10-12T22:59:00Z')});
  await page.clock.pauseAt(new Date('2026-10-12T22:59:40Z'));
  await page.evaluate(() => {
    const card = document.createElement('soccer-live-team');
    const match = {event_id:'45',home_team:'Porto',away_team:'Benfica',date_iso:'2026-10-13T19:30Z',state:'pre'};
    card.setConfig({entity:'sensor.team',language:'en'});
    window.setGame = state => {
      const attributes = {hub_domain:'soccer_live_hub',team_name:'Porto',matches:[{...match,state,clock:'42'}]};
      card.hass = {...window.__previewHass,config:{time_zone:'Europe/Lisbon'},states:{'sensor.team':{state,attributes}}};
    };
    window.setGame('pre');
    document.querySelector('#target').replaceChildren(card);
  });
  const team = target(page).locator('soccer-live-team');
  await expect(team.locator('.clock')).toHaveText('Tomorrow · 20:30');
  await expect(team.locator('.clock svg')).toBeVisible();
  expect(await team.locator('.scoreboard').evaluate(board => {
    const rect = selector => board.querySelector(selector).getBoundingClientRect();
    const clock = rect('.clock');
    return rect('.home').right <= clock.left && clock.right <= rect('.away').left &&
      Math.abs(clock.left + clock.width/2 - rect('.score-vs').left - rect('.score-vs').width/2) < 1;
  })).toBe(true);
  await expect(team.locator('.smm-date')).toContainText('13/10/2026 20:30');
  await team.evaluate(card => {
    const render = card.render.bind(card);
    card.renders = 0;
    card.render = () => { card.renders++; return render(); };
  });
  await page.clock.fastForward(31000);
  await expect(team.locator('.clock')).toHaveText('Today · 20:30');
  expect(await team.evaluate(card => card.renders)).toBe(0);
  await page.evaluate(() => window.setGame('in'));
  await page.clock.fastForward(60000);
  await expect(team.locator('.clock')).toHaveText('42');
  expect(await team.evaluate(card => card.renders)).toBe(1);
  await page.evaluate(() => window.setGame('pre'));
  await expect(team.locator('.clock')).toHaveText('Today · 20:30');
  await team.evaluate(card => { window.savedTeam = card; card.remove(); });
  await page.clock.fastForward(86400000);
  expect(await page.evaluate(() => window.savedTeam.shadowRoot.querySelector('.clock').textContent.trim())).toBe('Today · 20:30');
  expect(errors).toEqual([]);
});

test('an open calendar skips unrelated updates and follows live scores, timezone, filters and language', async ({page}) => {
  const errors = await open(page, {lang:'en'});
  await page.evaluate(() => {
    const hub = document.createElement('soccer-live-hub');
    const game = {event_id:'one',date_iso:'2026-07-08T23:10Z',home_team:'Porto',away_team:'Benfica',
      home_score:0,away_score:0,state:'in',clock:'11'};
    const calendar = {state:'in',attributes:{sensor_type:'match_day',matches:[game],league_slug:'por.1'}};
    hub.setConfig({modules:[{id:'one',type:'standings',entity:'sensor.calendar'}]});
    hub.hass = {...window.__previewHass,language:'en',locale:{language:'en'},config:{time_zone:'UTC'},
      states:{'sensor.calendar':calendar}};
    document.querySelector('#target').replaceChildren(hub);
  });
  const hub = target(page).locator('soccer-live-hub');
  await hub.locator('.schedule-button').click();
  const clock = hub.locator('.sched-clock');
  await expect(clock).toContainText('11');
  const day = hub.locator('.sched-day');
  await expect(day).toHaveAttribute('data-date','2026-07-08');
  const renders = await hub.evaluate(async el => {
    const rounds = el.querySelector('soccer-live-rounds');
    let count = 0;
    const render = rounds.render.bind(rounds);
    rounds.render = () => { count++; return render(); };
    for(let i=0;i<5;i++) {
      el.hass = {...el._hass,states:{...el._hass.states,'sensor.temperature':{state:String(i)}}};
      await rounds.updateComplete;
    }
    return count;
  });
  expect(renders).toBe(0);
  await hub.locator('.sched-chip').first().click();
  await hub.evaluate(el => {
    const cal = el._hass.states['sensor.calendar'];
    const matches = [{...cal.attributes.matches[0],home_score:1,clock:'12'}];
    el.hass = {...el._hass,states:{'sensor.calendar':{...cal,attributes:{...cal.attributes,matches}}}};
  });
  await expect(clock).toContainText('12');
  await expect(hub.locator('.sched-match')).toContainText('1 – 0');
  await expect(hub.locator('.sched-chip').first()).toHaveAttribute('aria-pressed','true');
  await hub.evaluate(el => {
    el.hass = {...el._hass,language:'pt-PT',locale:{language:'pt-PT'},config:{time_zone:'Europe/Lisbon'}};
  });
  await expect(day).toHaveAttribute('data-date','2026-07-09');
  await expect(hub.locator('dialog[open] header')).toContainText('Calendário');
  expect(errors).toEqual([]);
});

test('an unchanged calendar rechecks midnight and the 12-hour visibility window', async ({page}) => {
  const errors = await open(page, {lang:'en'});
  await page.clock.install({time:new Date('2026-07-08T23:59:00Z')});
  await page.evaluate(() => {
    const hub = document.createElement('soccer-live-hub');
    const matches = ['2026-07-08T12:01Z','2026-07-09T20:00Z'].map((date_iso,i) =>
      ({event_id:String(i+1),home_team:'Porto',away_team:'Benfica',date_iso,state:'pre'}));
    hub.setConfig({language:'en',modules:[{id:'one',type:'standings',entity:'sensor.calendar'}]});
    hub.hass = {...window.__previewHass,config:{time_zone:'UTC'},
      states:{'sensor.calendar':{state:'pre',attributes:{matches,sensor_type:'match_day'}}}};
    document.querySelector('#target').replaceChildren(hub);
  });
  const hub = target(page).locator('soccer-live-hub');
  await hub.locator('.schedule-button').click();
  const day = hub.locator('.sched-day');
  await expect(day).toHaveAttribute('data-date','2026-07-08');
  await page.clock.fastForward(70000);
  await hub.evaluate(el => {el.hass={...el._hass};});
  await expect(day).toHaveAttribute('data-date','2026-07-09');
  await hub.locator('.sched-chip').first().click();
  await expect(day).toHaveCount(2);
  await page.clock.fastForward(60000);
  await hub.evaluate(el => {el.hass={...el._hass};});
  await expect(day).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a calendar with no official rounds or tables keeps its schedule, with no empty standings tab',async ({page})=>{
  const errors = await open(page);
  await page.evaluate(()=>{
    const hub = document.createElement('soccer-live-hub');
    document.querySelector('#target').replaceChildren(hub);
    const attrs = {league_slug:'por.1',hub_domain:'soccer_live_hub',league_name:'Primeira Liga',
      config_entry_id:'example',matches:[{home_team:'A',away_team:'B',state:'pre',event_id:'11',league_slug:'por.1',
        date_iso:'2027-01-05T19:00:00Z',season_info:'2026-27 Portuguese Primeira Liga'}]};
    hub.setConfig({language:'en',modules:[{id:'one',type:'team',entity:'sensor.team',category:'League'},
      {id:'two',type:'standings',entity:'sensor.calendar',category:'League'}]});
    window.feed = standings_groups => {
      hub.hass = {...window.__previewHass,states:{
        'sensor.team':{state:'pre',attributes:{...attrs,sensor_type:'team_matches_mixed'}},
        'sensor.calendar':{state:'pre',attributes:{...attrs,sensor_type:'match_day',standings_groups}},
      }};
    };
    window.feed([]);
  });
  const tabs = target(page).locator('.soccer-live-hub-tab-bar');
  await expect(tabs.locator('.schedule-button')).toBeVisible();
  await expect(tabs.getByText('Standings',{exact:true})).toHaveCount(0);
  await page.evaluate(()=>window.feed([{standings:[{team_name:'A',points:4}]}]));
  await tabs.getByText('Standings',{exact:true}).click();
  await expect(target(page).locator('.team-link')).toHaveCount(1);
  await page.evaluate(()=>window.feed([]));
  await expect(tabs.getByText('Standings',{exact:true})).toHaveCount(0);
  await expect(target(page).locator('.featured')).toBeVisible();
  expect(errors).toEqual([]);
});

async function measureRows(rows) {
  return rows.evaluateAll(items => items.map(row => {
    const box = selector => row.querySelector(selector).getBoundingClientRect();
    const rect = row.getBoundingClientRect(), score = box('.slh-score');
    const left = box('.home .slh-crest'), right = box('.away .slh-crest');
    const scoreStyle = getComputedStyle(row.querySelector('.slh-score'));
    return {
      center:Math.abs(score.left + score.width / 2 - rect.left - rect.width / 2) < 1,
      neutral:scoreStyle.color === getComputedStyle(row).color,
      width:score.width,
      inner:box('.home .slh-name').right <= left.left && left.right <= score.left + 1 &&
        right.left >= score.right - 1 && right.right <= box('.away .slh-name').left,
      sameSize:left.width === right.width && left.height === right.height,
      aligned:getComputedStyle(row.querySelector('.home')).textAlign === 'right' &&
        getComputedStyle(row.querySelector('.away')).textAlign === 'left',
      fits:[row,...row.querySelectorAll('.slh-name,.slh-score')].every(node => node.scrollWidth <= node.clientWidth + 1),
    };
  }));
}

for (const [width,appearance,language] of [[320,'dark','pt'],[768,'light','en'],[1280,'dark','en'],[375,'light','pt']]) {
  test(`schedule and match history at ${width}px in ${language}, ${appearance}`,async ({page})=>{
    const errors = await open(page);
    await page.setViewportSize({width,height:900});
    await page.evaluate(({appearance,language})=>{
      const hub = document.createElement('soccer-live-hub');
      const badge = 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle fill="red" cx="10" cy="10" r="8"/></svg>');
      const day = n => new Date(Date.now()+86400000*n).toISOString();
      const long = 'Clube Internacional Desportivo de Vila Nova de Famalicão';
      const other = 'VeryLongUnbrokenFootballClubName';
      const match = {event_id:'one',date_iso:day(-2),state:'post',home_team:'FC Porto',home_id:'437',away_team:long,
        home_logo:badge,away_logo:badge,home_score:2,away_score:0,detail_loaded:true,
        head_to_head:[{home_team:long,away_team:'FC Porto',home_score:2,away_score:2,state:'post',date_iso:day(-20)},
          {home_team:'FC Porto',away_team:long,home_score:10,away_score:1,state:'post',date_iso:day(-28)}],
        home_recent:[
          {opponent:other,home:false,home_score:0,away_score:3,result:'W'},
          {opponent:long,home:true,home_score:2,away_score:2,result:'D'},
          {opponent:long,home:true,home_score:1,away_score:3,result:'L'},
        ],
        away_recent:[
          {opponent:'FC Porto',home:false,home_score:2,away_score:0,result:'L'},
          {opponent:other,home:true,home_score:3,away_score:1,result:'W'},
          {opponent:'Unlisted',home:false,home_score:1,away_score:1,result:'D'},
        ]};
      const matches = [match,{event_id:'two',date_iso:day(0),state:'in',home_team:other,away_team:'FC Porto',
        home_logo:badge,away_logo:badge,clock:'56',home_score:1,away_score:2},
        {event_id:'three',date_iso:day(2),state:'pre',home_team:long,away_team:'Broken crest',home_logo:badge,
          away_logo:'data:image/png;base64,YnJva2Vu'}];
      const calendar = {state:'ok',attributes:{matches,sensor_type:'match_day',config_entry_id:'one',
        hub_domain:'soccer_live_hub',league_slug:'por.1',league_name:'Primeira Liga'}};
      hub.setConfig({language,appearance,modules:[{id:'one',type:'standings',entity:'sensor.calendar',my_team:'FC Porto'}]});
      hub.hass={...window.__previewHass,language:language==='pt'?'en':'pt',config:{time_zone:'UTC'},
        states:{'sensor.calendar':calendar,
          'sensor.foreign':{attributes:{sensor_type:'match_day',config_entry_id:'other',
            matches:[{home_team:'Unlisted',home_logo:badge}]}}}};
      document.querySelector('#target').replaceChildren(hub);
    },{appearance,language});
    await page.locator('.schedule-button').click();
    const filters = page.locator('.sched-chip');
    await expect(filters.locator('.chip-count')).toHaveText(['3','1','1','2']);
    const checks = await filters.evaluateAll(items=>items.map(chip=>{
      const [text,count] = chip.children;
      const style = getComputedStyle(count);
      const gap = count.getBoundingClientRect().left - text.getBoundingClientRect().right;
      return gap >= 6 && gap <= 8 && parseFloat(style.borderRadius)>0 &&
        parseFloat(style.fontSize)<parseFloat(getComputedStyle(text).fontSize) && style.backgroundColor!=='rgba(0, 0, 0, 0)';
    }));
    expect(checks).toEqual([true,true,true,true]);
    const games = page.locator('.sched-match');
    await expect(games).toHaveCount(1);
    await expect(games.locator('.sched-clock')).toContainText('56');
    await filters.nth(2).press('Enter');
    await expect(filters.nth(2)).toHaveAttribute('aria-pressed','true');
    await expect(games).toHaveCount(1);
    await filters.last().press('Space');
    await expect(games).toHaveCount(2);
    await expect(page.locator('.sched-match.my-team')).toHaveCount(2);
    await filters.first().click();
    await expect(games).toHaveCount(3);
    await expect(games.last().locator('.sched-score > span')).toHaveText(/^\d\d:\d\d$/);
    await expect(games.last().locator('.away .slh-crest span')).toBeVisible();
    await games.first().press('Enter');
    const popup = page.locator('.soccer-live-popup-portal[open]');
    await expect(popup.locator('.popup-h2h-date')).toHaveCount(2);
    await expect(popup.locator('.popup-h2h-date').first()).not.toBeEmpty();
    await expect(popup.locator('.popup-h2h-bar')).toBeVisible();
    const recent = popup.locator('.slh-context-team .slh-match-row');
    await expect(recent).toHaveCount(6);
    await expect(recent.locator('.form-badge')).toHaveText(language==='pt'?['V','E','D','D','V','E']:['W','D','L','L','W','D']);
    await expect(recent.first().locator('.away .slh-name')).toHaveText('FC Porto');
    await expect(recent.first().locator('.slh-crest img')).toHaveCount(2);
    await expect(recent.last().locator('.home .slh-crest img')).toHaveCount(0);
    const colors = await recent.locator('.form-badge').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).color));
    expect(new Set(colors).size).toBe(3);
    const measurements = await measureRows(page.locator('.slh-match-row'));
    expect(measurements.length).toBe(11);
    for(const row of measurements) expect(row).toEqual({center:true,neutral:true,width:width<=420?48:54,inner:true,sameSize:true,aligned:true,fits:true});
    expect(await popup.locator('.popup-box').evaluate(box=>box.scrollWidth-box.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(games).toHaveCount(3);
    expect(errors).toEqual([]);
  });
}

test('standings editor offers the two sources and the remaining three display settings', async ({page})=>{
  const errors = await open(page,{mode:'editor'});
  await page.evaluate(()=>{
    document.querySelector('soccer-live-hub-editor').setConfig({
      type:'custom:soccer-live-hub',language:'pt',modules:[{id:'one',type:'standings',entity:'sensor.preview_standings',
        compact_mode:true,compact_top:1,compact_bottom:1,max_teams_visible:2,show_stats:true}]});
  });
  const editor=page.locator('soccer-live-standings-editor');
  await expect(editor).toHaveCount(1);
  await expect(editor.locator('input[type=number]')).toHaveCount(0);
  await expect(editor.locator('select[data-config-value=matches_entity]')).toHaveCount(1);
  await expect(editor.locator('.option ha-switch')).toHaveCount(3);
  for (const key of ['highlight','show_form','show_goals_for']) {
    await expect(editor.locator('[data-config-value="'+key+'"]')).toHaveCount(1);
  }
  expect(await editor.evaluate(el=>el.shadowRoot.textContent)).not.toMatch(/equipas visíveis|modo compacto|totais da época/i);
  expect(errors).toEqual([]);
});

test('legacy limits cannot hide teams, shrink groups or restore the season totals',async ({page})=>{
  const errors=await open(page);
  await page.setViewportSize({width:320,height:820});
  await page.evaluate(()=>{
    const hub=document.createElement('soccer-live-hub');
    const standings=Array.from({length:18},(_,i)=>({rank:i+1,team_name:i===1?'Vitória Sport Clube de Guimarães':'Team '+i,
      team_id:String(i+1),wins:5,draws:3,losses:1,goals_for:20,goals_against:8,points:18,games_played:9}));
    const config={entity:'sensor.table',max_teams_visible:2,compact_mode:true,compact_top:1,compact_bottom:1,
      show_stats:true,show_goals_for:true};
    hub.setConfig({language:'pt',modules:[{...config,type:'standings',id:'s'}]});
    document.querySelector('#target').replaceChildren(hub);
    window.feedTables=groups=>{
      const standings_groups=Array.from({length:groups},(_,i)=>({name:'Group '+(i+1),standings}));
      hub.hass={...window.__previewHass,states:{'sensor.table':{state:'ok',attributes:{standings_groups}}}};
    };
    window.feedTables(1);
  });
  const rows=page.locator('.standings-table tbody tr');
  for(const count of [1,2]){
    if(count===2)await page.evaluate(()=>window.feedTables(2));
    await expect(rows).toHaveCount(count*18);
    await expect(page.locator('.separator-row,.season-stats,.standings-table.compact')).toHaveCount(0);
    await expect(rows.locator('.goals-for-hint')).toHaveCount(count*18);
    await expect(rows.last().locator('td')).toHaveCount(8);
    await rows.last().scrollIntoViewIfNeeded();
    await expect(rows.last()).toBeInViewport();
    expect(await page.locator('.standings-table').evaluateAll(tables=>tables.every(table=>
      table.scrollWidth<=table.parentElement.clientWidth+1 && table.offsetHeight<=table.parentElement.clientHeight+1))).toBe(true);
  }
  expect(errors).toEqual([]);
});

for (const [width,appearance,language] of [[320,'dark','pt'], [1280,'light','en']]) {
  test(`ESPN phases, nested dialogs and scroll restoration at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:590});
    const errors = await open(page,{mode:'hub',lang:language});
    page.on('console',message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.evaluate(({appearance,language}) => {
      const hub = document.createElement('soccer-live-hub');
      const game = {home_team:'FC Porto',away_team:'Vitória Sport Clube de Guimarães',event_id:'45',
        home_score:2,away_score:1,venue:'Estádio do Dragão',season_info:'Quarterfinals',
        date_iso:new Date().toISOString(),league_slug:'por.1',detail_loaded:true};
      hub.setConfig({language,appearance,palette:'custom',accent_color:'#0066bb',
        modules:[{id:'one',type:'team',entity:'sensor.team',matches_entity:'sensor.calendar'}]});
      window.requests = 0;
      window.changeGame = (status,clock="45'+1'",state='in') => {
        const matches = [{...game,state,status,clock}];
        const attrs = {hub_domain:'soccer_live_hub',matches,league_slug:'por.1',league_name:'Primeira Liga',
          detail_service:'soccer_live_hub.get_match_details'};
        hub.hass = {...window.__previewHass,config:{time_zone:'Europe/Lisbon'},callWS:() => window.requests++,
          states:{'sensor.team':{state,attributes:{...attrs,sensor_type:'team_matches',team_name:'FC Porto'}},
            'sensor.calendar':{state,attributes:{...attrs,sensor_type:'match_day'}}}};
      };
      window.changeGame('STATUS_IN_PROGRESS');
      document.body.style.minHeight = '200vh';
      document.querySelector('#target').replaceChildren(hub);
    },{appearance,language});
    const change = (...args) => page.evaluate(args => window.changeGame(...args), args);
    const pt = language === 'pt';
    const team = target(page).locator('soccer-live-team');
    const calendar = page.locator('dialog.slh-calendar');
    const popup = page.locator('dialog.soccer-live-popup-portal');
    const clock = team.locator('.clock');
    await expect(clock).toHaveText("45'+1'");
    await change('STATUS_HALFTIME');
    const paused = pt ? 'Intervalo' : 'Halftime';
    await expect(clock).toHaveText(paused);
    await expect(clock).toHaveCSS('text-transform','uppercase');
    await expect(clock).toHaveCSS('background-color','rgb(254, 243, 199)');
    await expect(clock.locator('i')).toHaveCSS('border-left-width','2px');
    await page.locator('.schedule-button').click();
    await expect(calendar.locator('.sched-clock')).toHaveText(paused);
    const modalState = dialog => dialog.evaluate(d => {
      const s = getComputedStyle(d), b = getComputedStyle(d,'::backdrop');
      const box = d.getBoundingClientRect();
      return {modal:d.matches(':modal'), blur:b.backdropFilter, backdrop:b.backgroundColor, accent:s.borderTopColor,
        base:s.backgroundColor, fits:box.left >= 11 && box.right <= innerWidth - 11 &&
          box.height <= innerHeight - 26 && d.scrollWidth <= d.clientWidth,
        locked:[document.body,document.documentElement].every(el => getComputedStyle(el).overflow === 'hidden')};
    });
    const normal = {modal:true,blur:'none',backdrop:'rgba(0, 0, 0, 0.6)',accent:'rgb(0, 102, 187)',
      base:appearance === 'dark' ? 'rgb(15, 23, 42)' : 'rgb(255, 255, 255)',fits:true,locked:true};
    expect(await modalState(calendar)).toEqual(normal);
    expect(await calendar.evaluate(el => el.offsetHeight)).toBeLessThan(400);
    await page.mouse.move(4,4);
    await page.mouse.wheel(0,360);
    await calendar.locator('.sched-match').press('Enter');
    await expect(popup.locator('.popup-clock')).toHaveText(paused);
    expect(await modalState(calendar)).toEqual({...normal,backdrop:'rgba(0, 0, 0, 0)'});
    expect(await modalState(popup)).toEqual(normal);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    for (const [status,minute,text] of [
      ['STATUS_SECOND_HALF',"46'","46'"],
      ['STATUS_EXTRA_TIME',"102'",(pt ? 'Prol.' : 'ET')+" · 102'"],
      ['STATUS_SHOOTOUT',"120'",pt ? 'Penáltis' : 'Penalty Shootout'],
    ]) {
      await change(status,minute);
      for (const label of [clock,calendar.locator('.sched-clock'),popup.locator('.popup-clock')]) {
        await expect(label).toHaveText(text);
        await expect(label.locator('i')).toHaveCSS('border-left-width','0px');
      }
    }
    await expect(clock).toHaveCSS('color','rgb(239, 68, 68)');
    for (const [status,ptLabel,enLabel] of [
      ['STATUS_SUSPENDED','Suspenso','Suspended'],['STATUS_POSTPONED','Adiado','Postponed'],
      ['STATUS_CANCELLED','Cancelado','Cancelled'],
    ]) {
      await change(status);
      const label = pt ? ptLabel : enLabel;
      await expect(team.locator('.main-title')).toHaveText(label);
      await expect(clock).toHaveCount(0);
      await expect(calendar.locator('.sched-score')).toHaveText(label);
      await expect(popup.locator('.popup-clock')).toHaveText(label);
    }
    await change('STATUS_FINAL_PEN','120','post');
    await expect(popup.locator('.popup-clock')).toHaveText('PEN');
    await expect(team.locator('.fixture-score small')).toHaveText('PEN');
    await page.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
    expect(await modalState(calendar)).toEqual(normal);
    await page.mouse.click(3,3);
    await expect(calendar).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('visible');
    await page.locator('.schedule-button').click();
    await calendar.locator('.sched-match').click();
    await target(page).evaluate(el => el.replaceChildren());
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('visible');
    expect(await page.evaluate(() => window.requests)).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('a long modal scrolls inside a shadow root and stays dimmed without blur', async ({page}) => {
  await page.setViewportSize({width:375,height:480});
  const errors = await open(page,{mode:'hub', lang:'en'});
  await page.evaluate(() => {
    const target = document.querySelector('#target');
    target.replaceChildren();
    const root = target.attachShadow({mode:'open'});
    const hub = document.createElement('soccer-live-hub');
    hub.setConfig({appearance:'ha',modules:[{type:'standings',id:'s',entity:'sensor.calendar'}]});
    const matches = Array.from({length:60},(_,i) => ({
      home_team:'Sporting',away_team:'Porto',state:'pre',event_id:String(i+1),
      date_iso:new Date(Date.now()+3600000).toISOString(),
    }));
    hub.hass = {...window.__previewHass,themes:{darkMode:true},states:{
      'sensor.calendar':{state:'pre',attributes:{sensor_type:'match_day',matches}},
    }};
    hub.style.setProperty('--ha-card-background','rgba(32,40,52,0.5)');
    hub.style.setProperty('--primary-text-color','#ffffff');
    root.append(hub);
  });
  const calendar = page.locator('dialog.slh-calendar');
  await page.locator('.schedule-button').click();
  await expect(calendar.locator('.sched-match')).toHaveCount(60);
  await expect(calendar).toHaveCSS('background-color','rgb(15, 23, 42)');
  const check = await calendar.evaluate(d => {
    const panel = d.querySelector('.slh-content');
    const header = d.querySelector('header');
    const top = header.getBoundingClientRect().top;
    panel.scrollTop = panel.scrollHeight;
    const backdrop = getComputedStyle(d,'::backdrop');
    return [panel.scrollTop > 0, top === header.getBoundingClientRect().top, panel.scrollWidth <= panel.clientWidth,
      d.offsetHeight <= innerHeight - 26, backdrop.backgroundColor, backdrop.backdropFilter];
  });
  expect(check).toEqual([true,true,true,true,'rgba(0, 0, 0, 0.6)','none']);
  await calendar.locator('.sched-match').last().click();
  await page.locator('dialog.soccer-live-popup-portal .popup-dismiss').click();
  expect(await calendar.locator('.slh-content').evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  // A native close queues its event. A sensor refresh in the meantime must
  // leave the details closed and the calendar as the only remaining modal.
  await calendar.locator('.sched-match').last().click();
  const stayedClosed = await calendar.evaluate(async d => {
    const details = document.querySelector('dialog.soccer-live-popup-portal');
    const hub = d.closest('soccer-live-hub');
    const hass = hub._hass;
    const state = hass.states['sensor.calendar'];
    details.close();
    hub.hass = {...hass,states:{...hass.states,'sensor.calendar':{...state,attributes:{
      ...state.attributes,matches:[...state.attributes.matches],
    }}}};
    await d.querySelector('soccer-live-rounds').updateComplete;
    return !details.open;
  });
  expect(stayedClosed).toBe(true);
  await expect(page.locator('dialog.soccer-live-popup-portal')).toHaveCount(0);
  await expect(calendar).not.toHaveAttribute('data-covered','');
  await calendar.evaluate(d => d.close());
  await expect(calendar).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('visible');
  expect(errors).toEqual([]);
});

test('calendar uses the visible dark theme before and after visiting Standings', async ({page}) => {
  await page.setViewportSize({width:393,height:873});
  const errors = await open(page,{mode:'hub',lang:'pt-PT'});
  await page.evaluate(() => {
    const hub = document.createElement('soccer-live-hub');
    const root = document.querySelector('#target');
    root.replaceChildren();
    root.attachShadow({mode:'open'}).append(hub);
    hub.style.setProperty('--ha-card-background','#1c1c1c');
    hub.style.setProperty('--primary-text-color','#ddd');
    hub.style.setProperty('--secondary-background-color','#242424');
    hub.setConfig({language:'pt',appearance:'ha',modules:[
      {id:'games',type:'team',entity:'sensor.team',category:'League'},
      {id:'table',type:'standings',entity:'sensor.calendar',category:'League'},
    ]});
    const matches = Array.from({length:144},(_,i) => ({
      home_team:'FC Porto',away_team:'Vitória SC',home_score:2,away_score:1,event_id:String(i+1),
      state:'post',league_slug:'uefa.champions',season_info:'League Phase',
      date_iso:new Date(Date.now() - (48+i)*3600000).toISOString(),
    }));
    const attrs = {matches,league_slug:'uefa.champions',league_name:'UEFA Champions League',hub_domain:'soccer_live_hub'};
    const standings_groups = [{name:'League Phase',standings:[{team_name:'FC Porto',rank:1,points:4}]}];
    hub.hass = {...window.__previewHass,themes:{darkMode:true},states:{
      'sensor.team':{state:'post',attributes:{...attrs,sensor_type:'team_matches_mixed',team_name:'FC Porto'}},
      'sensor.calendar':{state:'post',attributes:{...attrs,sensor_type:'match_day',standings_groups}},
    }};
  });
  const tabs = target(page).locator('.soccer-live-hub-tab-bar');
  const calendar = page.locator('dialog.slh-calendar');
  for (const tab of ['Jogos','Classificação','Jogos']) {
    await tabs.getByRole('button',{name:tab,exact:true}).click();
    if (tab === 'Classificação') {
      await expect(target(page).locator('.standings-table th').first()).toHaveCSS('backdrop-filter','none');
    }
    await tabs.locator('.schedule-button').click();
    await expect(calendar.locator('header')).toHaveCSS('color','rgb(221, 221, 221)');
    await expect(calendar).toHaveCSS('background-color','rgb(15, 23, 42)');
    await expect(calendar).toHaveCSS('background-image',/rgb\(28, 28, 28\)/);
    await expect(calendar.locator('.sched-match')).toHaveCount(144);
    await calendar.locator('.slh-content').evaluate(el => {el.scrollTop = el.scrollHeight;});
    await expect(calendar.locator('.sched-match').last()).toBeInViewport();
    await expect(calendar.locator('header')).toBeInViewport();
    expect(await calendar.evaluate(el => getComputedStyle(el,'::backdrop').backdropFilter)).toBe('none');
    await calendar.locator('.dismiss').click();
  }
  expect(errors).toEqual([]);
});
