import { css, html, render } from 'lit';
import { formatDateOnly, formatMatchDate, resolveLang, t } from '../i18n.js';
import { displayCompetitionName } from './shared-competition.js';
import { matchHasDetails } from './shared-detail-loader.js';
import { localizeTeamName, formatGroupLabel } from './shared-localization.js';
import { MatchDialog } from './shared-match-dialog.js';
import { resolveMatchOutcome, sameTeamRef } from './shared-match-result.js';
import { finalStatusText, scoreText } from './shared-score.js';
import { sortStandingsRows, standingFixtures, standingsSource, scopedStandingsMatches } from './shared-standing.js';

export const standingRowStyles = css`
  .team-link { padding:0; border:0; background:none; color:inherit; font:inherit; text-align:inherit; cursor:pointer; }
  .team-link:focus-visible { outline:2px solid var(--cl-accent); outline-offset:-2px; }
  tr:has(.team-link), .group-row:has(.team-link) { cursor:pointer; }
`;

// A Lit controller keeps the standings sheet and its nested match sheet together.
export class StandingDialog {
  constructor(host) {
    this.host = host;
    this.match = new MatchDialog(host);
    host.addController(this);
  }

  // HA replaces hass on unrelated state changes. Skip sorting and rendering
  // an unchanged table, but always check the linked calendar and UI settings.
  needsUpdate(changes) {
    if (changes.size !== 1 || !changes.has('hass') || !this.context) return true;
    const {hass, _config: config} = this.host;
    const previous = changes.get('hass');
    const attrs = hass?.states?.[config.entity]?.attributes;
    if (!attrs || attrs !== this.context.attrs || !previous || previous.themes !== hass.themes ||
        previous.locale !== hass.locale || previous.language !== hass.language ||
        previous.config !== hass.config) return true;
    return standingsSource(hass.states, attrs, config.matches_entity) !== this.context.source;
  }

  table(attrs) {
    const source = standingsSource(this.host.hass.states, attrs, this.host._config.matches_entity);
    this.bind(attrs, source);
    return this.context.matches;
  }

  bind(attrs, source, matches) {
    this.context = {attrs, source, matches: scopedStandingsMatches(attrs, source, matches)};
  }

  hostDisconnected() { this.close(); }

  hostUpdated() {
    if (!this.dialog) return;
    const {attrs, source} = this.context;
    const config = this.host._config;
    if (!this.host.hass?.states?.[config.entity] || this.entity !== config.entity ||
        ['config_entry_id', 'league_slug', 'season_year', 'season_id'].some(k => this.shown.attrs[k] !== attrs[k])) {
      this.close();
    } else if (attrs !== this.shown.attrs || source !== this.shown.source || this.lang !== this.currentLang) {
      this.match.update(source);
      this.draw();
    }
  }

  get currentLang() { return resolveLang(this.host.hass, this.host._config); }

  open(row, group) {
    this.close();
    this.row = row;
    this.group = group;
    this.entity = this.host._config.entity;
    const dialog = this.dialog = document.createElement('dialog');
    dialog.className = 'slh-standing';
    dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    dialog.addEventListener('click', event => { if (event.target === dialog) this.close(); });
    const theme = getComputedStyle(this.host);
    for (const key of ['--cl-bg', '--cl-text', '--cl-text-2', '--cl-accent', '--cl-divider']) {
      dialog.style.setProperty(key, theme.getPropertyValue(key));
    }
    document.body.appendChild(dialog);
    this.draw();
    if (this.dialog) dialog.showModal();
  }

  close() {
    this.match.close();
    if (!this.dialog) return;
    this.dialog.close();
    this.dialog.remove();
    this.dialog = this.shown = this.row = null;
  }

  draw() {
    this.shown = this.context;
    const {attrs, matches, source} = this.shown;
    const group = attrs.standings_groups?.find(g => g.name === this.group);
    const team = group?.standings?.find(r => sameTeamRef(r, this.row));
    if (!team) return this.close();
    const scoped = matches.filter(m => !m.group || !group.name || String(m.group).toLowerCase() === String(group.name).toLowerCase());
    const rank = sortStandingsRows(group.standings, {groupMatches: scoped}).find(r => sameTeamRef(r, team))?.rank;
    const lang = this.lang = this.currentLang;
    const tr = (key, vars) => t(key, lang, vars);
    const name = localizeTeamName(team.team_name || this.row.team_name, lang);
    const league = displayCompetitionName(attrs.league_name || source.league_name || '', lang);
    const subtitle = attrs.standings_groups.length > 1 && group.name
      ? [league, formatGroupLabel(group.name, tr, attrs.standings_groups.length)].filter(Boolean).join(' · ')
      : league;
    const {past, live, next} = standingFixtures(team, matches);
    const stats = [
      ['position', rank], ['points', team.points], ['played', team.games_played ?? team.played],
      ['wins', team.wins], ['draws', team.draws], ['losses', team.losses],
      ['scored', team.goals_for], ['conceded', team.goals_against], ['difference', team.goal_difference],
    ];
    const section = (title, items) => html`
      <h4>${tr(title)}</h4>
      ${items.length ? items.map(m => this.fixture(m, source, tr)) : html`<p>${tr('generic.no_match')}</p>`}
    `;
    this.dialog.setAttribute('aria-label', name);
    render(html`
      <style>${styles.cssText}</style>
      <section>
        <header>
          ${team.team_logo ? html`<img src=${team.team_logo} alt="">` : ''}
          <div><h3>${name}</h3><small>${subtitle}</small></div>
          <button class="dismiss" autofocus aria-label=${tr('generic.close')} @click=${() => this.close()}>×</button>
        </header>
        ${attrs.stale || source.stale ? html`<p role="status">${tr('profile.stale')}</p>` : ''}
        <dl>${stats.map(([key,value]) => html`<div><dt>${tr('profile.' + key)}</dt><dd>${value ?? '—'}</dd></div>`)}</dl>
        ${live.length ? section('status.live', live) : ''}
        ${section('popup.recent', past)}
        ${section('team.upcoming_matches', next)}
      </section>
    `, this.dialog);
  }

  fixture(m, source, tr) {
    const outcome = resolveMatchOutcome(m);
    const date = m.date_iso || m.date;
    const when = outcome.isPending && !m.time_tbd ? formatMatchDate(date, this.lang) : formatDateOnly(date, this.lang);
    const canOpen = Boolean((source.detail_service && m.event_id) || matchHasDetails(m));
    const status = outcome.isLive ? tr('status.live') :
      outcome.completed && (outcome.hasPenalties || outcome.statusCode === 'AET') ? finalStatusText(outcome, tr) : '';
    const score = outcome.isPending ? tr('match.vs') :
      `${scoreText(m.home_score, '–')} – ${scoreText(m.away_score, '–')}`;
    return html`<button class="fixture" ?disabled=${!canOpen} aria-haspopup="dialog"
        @click=${() => this.match.open([m], source)}>
      <small>${[when, status].filter(Boolean).join(' · ')}</small>
      <span>${localizeTeamName(m.home_team, this.lang)}</span>
      <b>${score}</b>
      <span>${localizeTeamName(m.away_team, this.lang)}</span>
    </button>`;
  }
}

const styles = css`
  dialog.slh-standing { width:min(440px, 94vw); max-height:85vh; padding:0; border:1px solid var(--cl-divider,#8884);
    border-radius:18px; background:var(--cl-bg, var(--card-background-color,#fff)); color:var(--cl-text, var(--primary-text-color,#182537));
    font:14px var(--primary-font-family,sans-serif); overscroll-behavior:contain; }
  .slh-standing::backdrop { background:#0009; backdrop-filter:blur(6px); }
  .slh-standing section { padding:14px; overflow-wrap:anywhere; }
  .slh-standing header { display:flex; align-items:center; gap:10px; }
  .slh-standing header img { width:42px; height:42px; object-fit:contain; }
  .slh-standing h3 { margin:0; font-size:19px; }
  .slh-standing button { font:inherit; border:0; background:none; color:inherit; cursor:pointer; }
  .slh-standing button:focus-visible { outline:2px solid var(--cl-accent,#0284c7); outline-offset:-2px; }
  .slh-standing .dismiss { margin-left:auto; min-width:40px; height:40px; font-size:25px; border-radius:50%; }
  .slh-standing dl { display:grid; grid-template-columns:repeat(3,1fr); gap:3px 6px; text-align:center;
    padding:12px 4px; background:color-mix(in srgb,var(--cl-accent,#0284c7) 8%,transparent); border-radius:12px; }
  .slh-standing dl > div { display:grid; grid-template-rows:subgrid; grid-row:span 2; align-items:center; }
  .slh-standing dt, .slh-standing small, .slh-standing p { font-size:12px; color:var(--cl-text-2, inherit); }
  .slh-standing dd { font-size:16px; font-weight:700; margin:0 0 4px; }
  .slh-standing h4 { margin:16px 0 4px; font-size:14px; }
  .slh-standing .fixture { width:100%; display:grid; grid-template-columns:1fr auto 1fr; gap:4px 10px;
    align-items:center; text-align:center; font-size:13px; padding:8px 0; border-bottom:1px solid var(--cl-divider,#8884); }
  .slh-standing .fixture small { grid-column:1/-1; }
  .slh-standing .fixture span { text-align:right; }
  .slh-standing .fixture span:last-child { text-align:left; }
  .slh-standing .fixture:disabled { cursor:default; }
  .slh-standing button:enabled:hover { background:#8882; }
`;
