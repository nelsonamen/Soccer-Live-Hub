import {createModal, closeModal, renderModal} from './shared-modal.js';
import { css, html } from 'lit';
import { resolveLang, t } from '../i18n.js';
import { displayCompetitionName } from './shared-competition.js';
import { fixtureStyles, fixtureList, formBadge } from './shared-fixtures.js';
import { localizeTeamName, formatGroupLabel } from './shared-localization.js';
import { MatchDialog } from './shared-match-dialog.js';
import { isTeamResultForSide, sameTeamRef } from './shared-match-result.js';
import { sortStandingsRows, standingFixtures, standingsSource } from './shared-standing.js';

export const standingRowStyles = css`
  .team-link { padding:0; border:0; background:none; color:inherit; font:inherit; text-align:inherit; cursor:pointer; }
  .team-link:focus-visible { outline:2px solid var(--cl-accent); outline-offset:-2px; }
  tr:has(.team-link) { cursor:pointer; }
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
    if (config.rounds_entity && previous.states[config.rounds_entity] !== hass.states[config.rounds_entity]) return true;
    return standingsSource(hass.states, attrs, config.matches_entity) !== this.context.source;
  }

  bind({table, source, matches}) {
    // competitionView has already scoped this list to the selected edition.
    this.context = {attrs:table, source, matches};
  }

  // The host has already sorted the visible groups and indexed the fixtures
  // for this exact edition. bind() replaces this context on every new view.
  bindTable(groups, index) {
    this.context.groups = groups;
    this.context.index = index;
  }

  hostDisconnected() { this.close(); }

  hostUpdated() {
    if (!this.dialog) return;
    const {attrs, source} = this.context;
    const config = this.host._config;
    if (!this.host.hass?.states?.[config.entity] || this.entity !== config.entity ||
        ['config_entry_id', 'league_slug', 'season_year', 'season_id'].some(k => this.shown.attrs[k] !== attrs[k])) {
      this.close();
    } else if (attrs !== this.shown.attrs || source !== this.shown.source || this.lang !== this.currentLang ||
        this.zone !== this.host.hass.config?.time_zone || this.dialog._theme !== this.host.hass.themes) {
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
    this.dialog = createModal('slh-standing', () => this.close());
    this.draw();
  }

  close() {
    this.match.close();
    if (!this.dialog) return;
    closeModal(this.dialog);
    this.dialog = this.shown = this.row = null;
  }

  draw() {
    this.shown = this.context;
    const {attrs, matches, source} = this.shown;
    const group = attrs.standings_groups?.find(g => g.name === this.group);
    const team = group?.standings?.find(r => sameTeamRef(r, this.row));
    if (!team) return this.close();
    let rows = this.shown.groups?.find(g => g.name === group.name)?.standings;
    if (!rows) {
      const scoped = matches.filter(m => !m.group || !group.name || String(m.group).toLowerCase() === String(group.name).toLowerCase());
      rows = sortStandingsRows(group.standings, {groupMatches: scoped});
    }
    const rank = rows.find(r => sameTeamRef(r, team))?.rank;
    const lang = this.lang = this.currentLang;
    const tr = (key, vars) => t(key, lang, vars);
    const name = localizeTeamName(team.team_name || this.row.team_name, lang);
    const league = displayCompetitionName(attrs.league_name || source.league_name || '', lang);
    const subtitle = attrs.standings_groups.length > 1 && group.name
      ? [league, formatGroupLabel(group.name, tr, attrs.standings_groups.length)].filter(Boolean).join(' · ')
      : league;
    const games = this.shown.index?.get(String(team.team_id)) ?? matches;
    const {past, live, next, interrupted} = standingFixtures(team, games);
    const form = past.map(m => isTeamResultForSide(m, {id:team.team_id, name:team.team_name})).filter(Boolean);
    const difference = Number(team.goal_difference);
    const colors = {position:'A',points:'A',wins:'W',draws:'D',losses:'L',scored:'W',conceded:'L',
      difference:difference > 0 ? 'W' : difference < 0 ? 'L' : 'D'};
    const stats = [
      ['position', rank], ['points', team.points], ['played', team.games_played ?? team.played],
      ['wins', team.wins], ['draws', team.draws], ['losses', team.losses],
      ['scored', team.goals_for], ['conceded', team.goals_against], ['difference', team.goal_difference],
    ].filter(([,v]) => v != null && v !== '' && Number.isFinite(Number(v)));
    this.zone = this.host.hass.config?.time_zone;
    const section = (title, items) => fixtureList(tr(title), items, {id:team.team_id,name:team.team_name}, lang,
      m => this.match.open([m],source), this.zone);
    renderModal(this.dialog, this.host, {
      title:name, subtitle, logo:team.team_logo, lang, cssText:styles.cssText,
      content:html`
        ${attrs.stale || source.stale ? html`<p role="status">${tr('profile.stale')}</p>` : ''}
        ${stats.length ? html`<dl>${stats.map(([key,value]) => html`<div class=${colors[key] || ''}>
          <dt>${tr('profile.' + key)}</dt><dd>${key === 'position' ? '#' : key === 'difference' && difference > 0 ? '+' : ''}${value}</dd>
        </div>`)}</dl>` : ''}
        ${form.length ? html`<div class="recent"><h4>${tr('hub.form')}</h4>${form.map(r=>formBadge(r,lang))}</div>` : ''}
        ${live.length ? section('status.live', live) : ''}
        ${interrupted ? section('card.team', [interrupted]) : ''}
        ${section('popup.recent', past)}
        ${section('team.upcoming_matches', next)}
      `,
    });
  }

}

const styles = css`
  ${fixtureStyles}
  .slh-standing button { font:inherit; border:0; background:none; color:inherit; cursor:pointer; }
  .slh-standing button:focus-visible { outline:2px solid var(--cl-accent,#0284c7); outline-offset:-2px; }
  .slh-standing dl {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:0 0 14px}
  .slh-standing dl>div{display:flex;flex-direction:column;justify-content:space-between;gap:4px;padding:10px 12px;border-radius:11px}
  .slh-standing .A{--tone:color-mix(in srgb,var(--cl-accent) 70%,var(--cl-text))}
  .slh-standing dt{font-size:12px;font-weight:600}
  .slh-standing dd{font-size:21px;font-weight:750;margin:0}
  .slh-standing p{font-size:12px;color:var(--cl-text-2)}
  .slh-standing .recent h4{margin:0 auto 0 0!important}
  @media(max-width:440px){
    .slh-standing dl{gap:5px}.slh-standing dl>div{padding:8px}.slh-standing dt{font-size:11px}
    .slh-standing dd{font-size:18px}.slh-standing .recent{gap:4px}
  }
`;
