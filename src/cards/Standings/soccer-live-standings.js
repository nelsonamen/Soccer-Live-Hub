import { StandingDialog, standingRowStyles } from '../shared-standing-dialog.js';
import { LitElement, html, css } from "lit";
import { t, resolveLang } from "../../i18n.js";
import { skinStyles, applySkin } from "../../skins.js";
import { renderSyncStatus } from "../card-error.js";
import {competitionView} from '../shared-competition-view.js';
import '../Bracket/soccer-live-bracket.js';
import { claimLiveEvent, liveEventToast } from '../shared-live-event.js';
import { sortStandingsRows, standingFixtures } from '../shared-standing.js';
import { teamMatchesName, isTeamResultForSide } from '../shared-match-result.js';
import { formatGroupLabel, localizeTeamName } from '../shared-localization.js';

// Generate an inclusive integer range
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Default i18n keys for the 4 zone labels.
const DEFAULT_ZONE_LABELS = {
  champions: 'zone.champions',
  europa: 'zone.europa',
  conference: 'zone.conference',
  relegation: 'zone.relegation',
};

// Zone presets per competition. Each preset defines:
// - match(code, entity): function that decides whether to apply this preset
// - champions / europa / conference / relegation: position range or "bottomN"
// - labels (optional): override i18n key per zone; null = hide in legend
// Users can override with `zone_config` or select a preset with `zone_preset`.
const ZONE_PRESETS = {
  // Italian Serie A (20 teams): 1-4 CL, 5 EL, 6 CnL, bottom 3 relegated
  serie_a: {
    match: (code, entity) => code === 'ita.1' || entity.includes('italian_serie_a'),
    champions: [1, 2, 3, 4], europa: [5], conference: [6], relegation: 'bottom3',
  },
  // English Premier League (20): 1-5 CL, 6 EL, 7 CnL, ult. 3 retrocesse
  premier_league: {
    match: (code, entity) => code === 'eng.1' || entity.includes('english_premier'),
    champions: [1, 2, 3, 4, 5], europa: [6], conference: [7], relegation: 'bottom3',
  },
  // Spanish LaLiga (20): 1-4 CL, 5 EL, 6 CnL, ult. 3 retrocesse
  laliga: {
    match: (code, entity) => code === 'esp.1' || entity.includes('spanish_la_liga') || entity.includes('spanish_laliga'),
    champions: [1, 2, 3, 4], europa: [5], conference: [6], relegation: 'bottom3',
  },
  // Bundesliga (18): 1-4 CL, 5 EL, 6 CnL, 17-18 retrocesse, 16 spareggio
  bundesliga: {
    match: (code, entity) => code === 'ger.1' || entity.includes('german_bundesliga'),
    champions: [1, 2, 3, 4], europa: [5], conference: [6], relegation: [17, 18],
  },
  // Ligue 1 (18): 1-3 CL (3° via spareggio), 4 EL, 5 CnL, 17-18 retrocesse
  ligue_1: {
    match: (code, entity) => code === 'fra.1' || entity.includes('french_ligue_1'),
    champions: [1, 2, 3], europa: [4], conference: [5], relegation: [17, 18],
  },
  // Eredivisie (18): 1-2 CL, 3 EL, 4-5 CnL, 17-18 retrocesse
  eredivisie: {
    match: (code, entity) => code === 'ned.1' || entity.includes('dutch_eredivisie'),
    champions: [1, 2], europa: [3], conference: [4, 5], relegation: [17, 18],
  },
  // Primeira Liga (18): 1-2 CL, 3 EL, 4 CnL, 17-18 retrocesse
  primeira_liga: {
    match: (code, entity) => code === 'por.1' || entity.includes('portuguese_primeira'),
    champions: [1, 2], europa: [3], conference: [4], relegation: [17, 18],
  },
  // UEFA Champions League — league phase of 36: top 8 advance directly to R16,
  // 9-24 enter KO playoff, 25-36 eliminated
  ucl_league_phase: {
    match: (code, entity) => code === 'uefa.champions' || entity.includes('uefa_champions_league'),
    champions: range(1, 8), europa: range(9, 24), conference: [], relegation: 'bottom12',
  },
  // UEFA Europa League — same logic as UCL league phase
  uel_league_phase: {
    match: (code, entity) => code === 'uefa.europa' || entity.includes('uefa_europa_league'),
    champions: range(1, 8), europa: range(9, 24), conference: [], relegation: 'bottom12',
  },
  // UEFA Conference League — league phase of 36: top 8 to R16, 9-24 playoff, 25-36 eliminated
  uecl_league_phase: {
    match: (code, entity) => code === 'uefa.europa.conf' || entity.includes('uefa_conference'),
    champions: range(1, 8), europa: range(9, 24), conference: [], relegation: 'bottom12',
  },
  // FIFA World Cup — group stage: top 2 advance to R16,
  // 3rd place may advance as one of the 8 best third-placed teams (2026 format),
  // bottom team eliminated
  world_cup: {
    match: (code, entity) => code === 'fifa.world' || entity.includes('fifa_world_cup') || entity.includes('world_cup'),
    champions: [1, 2], europa: [3], conference: [], relegation: 'bottom1',
    kind: 'cup_group',
    labels: {
      champions: 'zone.qualified',
      europa: 'zone.third_place_playoff',
      conference: null,
      relegation: 'zone.eliminated',
    },
  },
  // UEFA European Championship — group stage: top 2 + best 4 third-placed teams advance to round of 16
  uefa_euro: {
    match: (code, entity) => code === 'uefa.euro' || entity.includes('uefa_euro') || entity.includes('european_championship'),
    champions: [1, 2], europa: [3], conference: [], relegation: 'bottom1',
    kind: 'cup_group',
    labels: {
      champions: 'zone.qualified',
      europa: 'zone.third_place_playoff',
      conference: null,
      relegation: 'zone.eliminated',
    },
  },
  // Copa America — group stage: top 2 advance to quarterfinals, others eliminated
  copa_america: {
    match: (code, entity) => code === 'conmebol.america' || entity.includes('copa_america') || entity.includes('conmebol_america'),
    champions: [1, 2], europa: [], conference: [], relegation: 'bottom2',
    kind: 'cup_group',
    labels: {
      champions: 'zone.qualified',
      europa: null,
      conference: null,
      relegation: 'zone.eliminated',
    },
  },
};

class SoccerLiveStandingsCard extends LitElement {
  _teamDialog = new StandingDialog(this);

  shouldUpdate(changes) { return this._teamDialog.needsUpdate(changes); }

  static get properties() {
    return {
      hass: {},
      _config: {},
      _view: {},
      maxTeamsVisible: { type: Number },
      selectedGroup: { type: String },
      showEventToasts: { type: Boolean },
      highlightTeam: { type: String },
      showStats: { type: Boolean },
      showGoalsFor: { type: Boolean },
      compactMode: { type: Boolean },
      compactTop: { type: Number },
      compactBottom: { type: Number },
      _eventSubscriptions: { type: Array },
      _toastMessage: { type: String },
      _toastVisible: { type: Boolean },
      _toastVariant: { type: String },
    };
  }

  setConfig(config) {
    if (!config.entity) {
      throw new Error("Entity required");
    }
    if (this._config?.entity !== config.entity || this._config?.matches_entity !== config.matches_entity ||
        this._config?.initial_view !== config.initial_view) this._view = config.initial_view;
    this._config = config;
    applySkin(this, config);
    this.maxTeamsVisible = config.max_teams_visible ? config.max_teams_visible : 10;
    this.selectedGroup = config.selected_group || '';
    this.showEventToasts = config.show_event_toasts === true;
    this.highlightTeam = config.highlight === false ? '' : (config.highlight_team || config.my_team || '').toLowerCase();
    this.showStats = config.show_stats !== false;
    this.showGoalsFor = config.show_goals_for === true;
    this.compactMode = config.compact_mode === true;
    this.compactTop = parseInt(config.compact_top) || 5;
    this.compactBottom = parseInt(config.compact_bottom) || 3;
    this._toastMessage = '';
    this._toastVisible = false;
    this._toastVariant = 'goal';
    this._toastTimer = null;
  }

  _t(key, vars) {
    return t(key, resolveLang(this.hass, this._config), vars);
  }

  connectedCallback() {
    super.connectedCallback();
    this._subscribeToEvents();
  }

  disconnectedCallback() {
    super.disconnectedCallback();

    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._eventSubscriptionGeneration = (this._eventSubscriptionGeneration || 0) + 1;
    this._eventSubscriptionPromise = null;

    if (this._eventSubscriptions && Array.isArray(this._eventSubscriptions)) {
      this._eventSubscriptions.forEach(unsub => {
        if (typeof unsub === 'function') {
          unsub();
        }
      });
      this._eventSubscriptions = [];
    }
  }

  updated(changedProperties) {
    if (changedProperties.has('hass') && this.hass && !this._eventSubscriptions?.length) {
      this._subscribeToEvents();
    }
  }

  _subscribeToEvents() {
    if (!this.showEventToasts || !this.hass?.connection || this.hass.states?.[this._config?.entity]?.attributes?.hub_domain === 'soccer_live_hub') return;
    if (this._eventSubscriptionPromise || this._eventSubscriptions?.length) return;

    const generation = this._eventSubscriptionGeneration || 0;
    const handler = this._handleSoccerLiveEvent.bind(this);
    const subscriptionPromise = Promise.allSettled(
      ['soccer_live_goal', 'soccer_live_goal_cancelled', 'soccer_live_yellow_card', 'soccer_live_red_card', 'soccer_live_match_finished'].map(evt =>
        this.hass.connection.subscribeEvents(handler, evt)
      )
    );
    this._eventSubscriptionPromise = subscriptionPromise;

    subscriptionPromise.then(results => {
      const subscriptions = results
        .filter(result => result.status === 'fulfilled' && typeof result.value === 'function')
        .map(result => result.value);

      if ((this._eventSubscriptionGeneration || 0) !== generation || !this.isConnected) {
        subscriptions.forEach(unsub => unsub());
        return;
      }

      const failed = results.filter(r => r.status === 'rejected');
      if (failed.length > 0) {
        subscriptions.forEach(unsub => unsub());
        this._eventSubscriptions = [];
        failed.forEach(r => console.warn('Soccer Live Standings subscription failed:', r.reason));
      } else {
        this._eventSubscriptions = subscriptions;
      }
    }).finally(() => {
      if (this._eventSubscriptionPromise === subscriptionPromise) {
        this._eventSubscriptionPromise = null;
      }
    });
  }

  _eventBelongsToThisCard(eventData) {
    if (!this.hass || !this._config) return false;
    const entityId = this._config.entity || '';
    const eventCode = eventData.competition_code;
    if (!eventCode) return false;
    const normalized = eventCode.replace(/\./g, '_').toLowerCase();
    return entityId.toLowerCase().includes(normalized);
  }

  _handleSoccerLiveEvent(event) {
    const eventType = event.event_type;
    const eventData = event.data;
    if (!this._eventBelongsToThisCard(eventData)) return;
    if (!claimLiveEvent(this, eventData)) return;
    if (!this.showEventToasts) return;
    this._showEventToast(eventType, eventData);
  }

  _showEventToast(eventType, eventData) {
    const toast = liveEventToast(key => this._t(key), eventType, eventData);
    if (!toast) return;
    this._toastMessage = toast.message;
    this._toastVariant = toast.variant;
    this._toastVisible = true;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toastVisible = false;
      this.requestUpdate();
    }, 4000);
    this.requestUpdate();
  }

  getCardSize() { return 5; }
  static getConfigElement() { return document.createElement("soccer-live-standings-editor"); }
  static getStubConfig() {
    return {
      entity: "sensor.soccer_live_standings_",
      max_teams_visible: 10,
      selected_group: '',
      show_event_toasts: false,
    };
  }

  _getZoneConfig() {
    // 1) Explicit override in card config
    if (this._config.zone_config) return this._config.zone_config;
    // 2) Named preset (e.g. zone_preset: 'serie_a')
    if (this._config.zone_preset && ZONE_PRESETS[this._config.zone_preset]) {
      return ZONE_PRESETS[this._config.zone_preset];
    }
    // 3) Auto-detect from competition code / entity name
    const preset = this._inferPresetFromEntity();
    if (preset) return preset;
    // 4) Fallback: no colored zones
    return { champions: [], europa: [], conference: [], relegation: null };
  }

  _getZoneLabels() {
    const zones = this._getZoneConfig();
    const overrides = zones.labels || {};
    return {
      champions: overrides.champions !== undefined ? overrides.champions : DEFAULT_ZONE_LABELS.champions,
      europa: overrides.europa !== undefined ? overrides.europa : DEFAULT_ZONE_LABELS.europa,
      conference: overrides.conference !== undefined ? overrides.conference : DEFAULT_ZONE_LABELS.conference,
      relegation: overrides.relegation !== undefined ? overrides.relegation : DEFAULT_ZONE_LABELS.relegation,
    };
  }

  _hasZonePositions(zonePositions) {
    if (!zonePositions) return false;
    if (Array.isArray(zonePositions)) return zonePositions.length > 0;
    if (typeof zonePositions === 'string') return /^bottom\d+$/.test(zonePositions);
    return false;
  }

  _inferPresetFromEntity() {
    const entity = (this._config.entity || '').toLowerCase();
    const stateObj = this.hass && this._config.entity ? this.hass.states[this._config.entity] : null;
    const compCode = stateObj && stateObj.attributes ? String(stateObj.attributes.competition_code || '').toLowerCase() : '';
    // Iterate presets: first match wins
    for (const [, def] of Object.entries(ZONE_PRESETS)) {
      if (def.match && def.match(compCode, entity)) return def;
    }
    return null;
  }

  _positionInZone(rank, total, zonePositions) {
    if (!zonePositions) return false;
    // Stringhe tipo "bottom3", "bottom2", "bottom12"
    const m = String(zonePositions).match(/^bottom(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      return total && rank > total - n;
    }
    if (Array.isArray(zonePositions)) {
      return zonePositions.includes(Number(rank));
    }
    return false;
  }

  _isCupGroupStage() {
    const zones = this._getZoneConfig();
    return zones && zones.kind === 'cup_group';
  }

  _groupHasNoMatches(standings) {
    if (!standings || !standings.length) return false;
    const num = (v) => {
      if (v === null || v === undefined || v === '') return 0;
      const n = parseInt(String(v).replace('+', ''), 10);
      return isNaN(n) ? 0 : n;
    };
    return standings.every(t => num(t.wins) + num(t.draws) + num(t.losses) === 0);
  }

  _zoneClass(rank, total, team) {
    // ESPN provides zone color directly — use it when available
    if (team && team.zone_color) return 'zone-espn';

    const zones = this._getZoneConfig();

    if (this._positionInZone(rank, total, zones.champions)) {
      if (rank === 1 && !this._isCupGroupStage()) return 'zone-cl rank-first';
      return 'zone-cl';
    }
    if (this._positionInZone(rank, total, zones.europa)) return 'zone-el';
    if (this._positionInZone(rank, total, zones.conference)) return 'zone-conf';
    if (this._positionInZone(rank, total, zones.relegation)) return 'zone-rel';
    return 'zone-default';
  }

  _sortStandings(standings, groupMatches = null) {
    return sortStandingsRows(standings, { groupMatches });
  }

  _teamLabel(name) {
    return localizeTeamName(name, resolveLang(this.hass, this._config));
  }

  _groupLabel(name, totalGroups = 1) {
    return formatGroupLabel(name, (k, vars) => this._t(k, vars), totalGroups);
  }

  _currentGroup(standingsGroups) {
    return standingsGroups.find(g => g.name === this.selectedGroup) || standingsGroups[0];
  }

  render() {
    applySkin(this, this._config);
    if (!this.hass || !this._config) return html``;
    const entityId = this._config.entity;
    const stateObj = this.hass.states[entityId];
    if (!stateObj) return html`<ha-card class="empty">${this._t('generic.unknown_entity')}: ${entityId}</ha-card>`;
    const view = competitionView(this.hass.states, this._config);
    this._teamDialog.bind(view);
    const table = view.groups.length > 0;
    const knockout = view.rounds.length > 0;
    if (!table && !knockout) {
      return renderSyncStatus(view.attrs.sync_status, key=>this._t(key)) ||
        html`<p role="status">${this._t('ui.no_standings_data')}</p>`;
    }
    const showRounds = knockout && (!table || this._view === 'knockout');
    return html`
      ${table && knockout ? html`<nav class="standings-views">
        <button type="button" aria-pressed=${!showRounds} @click=${()=>this._view='table'}>
          ${this._t(view.groups.length > 1 ? 'hub.groups' : 'card.standings')}</button>
        <button type="button" aria-pressed=${showRounds} @click=${()=>this._view='knockout'}>
          ${this._t('bracket.tab_bracket')}</button>
      </nav>` : ''}
      ${showRounds ? html`<soccer-live-rounds .config=${this._config} .hass=${this.hass} .view=${view}></soccer-live-rounds>`
        : this._renderTable({attributes:view.table},view.groups,view.matches)}
    `;
  }

  _form(team) {
    if (!this._formMatches) return '';
    const matches = this._formIndex && team.team_id != null
      ? this._formIndex.get(String(team.team_id)) || [] : this._formMatches;
    const results = standingFixtures(team, matches).past.map(m =>
      isTeamResultForSide(m, {id:team.team_id,name:team.team_name})).filter(Boolean);
    const label = results.map(r => this._t('form.' + r)).join(' ');
    return results.length ? html`<span class="recent-form" title=${label} aria-label=${label}>
      ${results.map(r => html`<i class=${r}></i>`)}</span>` : '';
  }

  _renderTable(stateObj,standingsGroups,groupMatches) {
    this._formMatches = this._config.show_form === false || !groupMatches.length ? null : groupMatches;
    this._formIndex = null;
    if (this._formMatches?.every(m => m.home_id && m.away_id)) {
      this._formIndex = new Map();
      for (const match of groupMatches) {
        for (const id of [String(match.home_id), String(match.away_id)]) {
          if (!this._formIndex.has(id)) this._formIndex.set(id, []);
          this._formIndex.get(id).push(match);
        }
      }
    }
    const rawSeasonName = stateObj.attributes.season || '';
    const leagueAbbr = stateObj.attributes.league_abbreviation && stateObj.attributes.league_abbreviation !== 'N/A'
      ? stateObj.attributes.league_abbreviation : null;
    // Vervang de volledige competitienaam in het seizoen door de afkorting ("2026-27 Dutch Eredivisie" → "2026-27 Eredivisie")
    const seasonName = leagueAbbr && stateObj.attributes.league_name
      ? rawSeasonName.replace(stateObj.attributes.league_name, leagueAbbr).trim()
      : rawSeasonName;
    const showAllGroups = !this.selectedGroup && standingsGroups.length > 1;
    const standingsGroup = this._currentGroup(standingsGroups);
    const visibleGroups = showAllGroups ? standingsGroups : [standingsGroup].filter(Boolean);
    const sortedGroups = visibleGroups.map(g => {
      const scoped = groupMatches.filter(m => !m.group || !g.name || String(m.group).toLowerCase() === String(g.name).toLowerCase());
      return {name: g.name, standings: this._sortStandings(g.standings || [], scoped)};
    });
    if (showAllGroups && this.highlightTeam) {
      const mine = sortedGroups.findIndex(g=>g.standings.some(r=>teamMatchesName(r.team_name,this.highlightTeam)));
      if (mine > 0) sortedGroups.unshift(...sortedGroups.splice(mine,1));
    }
    const filteredStandings = sortedGroups[0]?.standings || [];

    const total = filteredStandings.length;
    // No table yet: show the integration's first-fetch / provider status text
    // instead of an empty table that looks like a misconfiguration.
    if (!total) {
      const syncState = renderSyncStatus(stateObj.attributes.sync_status, (k) => this._t(k));
      if (syncState) return syncState;
    }
    const maxVisible = Math.min(this.maxTeamsVisible, total);
    const tableHeight = maxVisible * 48 + 50;

    const allRows = showAllGroups ? sortedGroups.flatMap(g => g.standings) : filteredStandings;

    // Seizoenstotalen
    const totalGames = Math.round(
      allRows.reduce((s, t) => s + (parseInt(t.games_played) || 0), 0) / 2
    );
    const totalGoals = allRows.reduce((s, t) => s + (parseInt(t.goals_for) || 0), 0);

    // Controleer of ergens in het toernooi al gespeeld is (WK: andere groepen kunnen al lopen)
    const anyGroupHasGames = (stateObj.attributes.standings_groups || [])
      .some(g => (g.standings || []).some(t => (parseInt(t.games_played) || 0) > 0));
    const isPreSeason = !anyGroupHasGames && total > 0 && filteredStandings.every(
      t => parseInt(t.wins ?? '0') === 0 &&
           parseInt(t.draws ?? '0') === 0 &&
           parseInt(t.losses ?? '0') === 0
    );

    return html`
      <ha-card>
        ${this.showEventToasts && this._toastVisible ? html`
          <div class="event-toast variant-${this._toastVariant}" .textContent=${this._toastMessage}></div>
        ` : ''}

        ${isPreSeason ? html`
          <div class="preseason-banner">
            <span class="preseason-icon">🗓️</span>
            <span>${this._t('standings.preseason', { season: seasonName || '' })}</span>
          </div>
        ` : ''}

        ${showAllGroups
          ? this._renderGroupsGrid(sortedGroups)
          : html`
            <div class="table-wrap" style="max-height: ${tableHeight}px;">
              ${this._renderFullTable(filteredStandings, total, standingsGroup?.name)}
            </div>
          `}

        ${this.showStats && totalGames > 0 ? html`
          <div class="season-stats">
            <span>${totalGames} ${this._t('standings.stats').split('·')[0].trim()}</span>
            <span class="stats-dot">·</span>
            <span>${totalGoals} ${this._t('standings.goals')}</span>
          </div>
        ` : ''}

        ${this._renderLegend(standingsGroup, filteredStandings)}
      </ha-card>
    `;
  }

  _renderFullTable(standings, total, groupName) {
    // Compact mode: toon alleen top N + bottom N met separator
    let rows = standings;
    if (this.compactMode && total > this.compactTop + this.compactBottom) {
      const top = standings.slice(0, this.compactTop);
      const bottom = standings.slice(total - this.compactBottom);
      const hiddenCount = total - this.compactTop - this.compactBottom;
      // Voeg uitgelicht team toe als het in de verborgen zone zit
      const hiddenHighlight = this.highlightTeam
        ? standings.slice(this.compactTop, total - this.compactBottom)
            .find(t => teamMatchesName(t.team_name, this.highlightTeam))
        : null;
      rows = [...top, ...(hiddenHighlight ? [hiddenHighlight] : []), { _separator: true, hiddenCount }, ...bottom];
    }

    return html`
      <table class="standings-table">
        <thead>
          <tr>
            <th>${this._t('col.pos')}</th>
            <th class="team-col">${this._t('col.team')}</th>
            <th>${this._t('col.played')}</th>
            <th>${this._t('col.wins')}</th>
            <th>${this._t('col.draws')}</th>
            <th>${this._t('col.losses')}</th>
            <th>${this._t('col.gd')}</th>
            <th>${this._t('col.points')}</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(team => {
            if (team._separator) return html`
              <tr class="separator-row">
                <td colspan="8">
                  <span class="separator-dots">· · · ${team.hiddenCount} ${this._t('standings.compact_hidden')} · · ·</span>
                </td>
              </tr>`;
            const isHighlighted = this.highlightTeam && teamMatchesName(team.team_name, this.highlightTeam);
            const num = (v) => {
              if (v === null || v === undefined || v === '') return null;
              const n = parseInt(String(v).replace('+', ''), 10);
              return isNaN(n) ? null : n;
            };
            const w = num(team.wins);
            const d = num(team.draws);
            const l = num(team.losses);
            const gd = num(team.goal_difference);
            const played = team.played ?? team.games_played ?? ((w !== null && d !== null && l !== null) ? (w + d + l) : null);
            const gdClass = gd === null ? '' : (gd > 0 ? 'gd-pos' : (gd < 0 ? 'gd-neg' : ''));
            const gdLabel = gd === null ? '-' : (gd > 0 ? `+${gd}` : `${gd}`);
            const displayTeam = this._teamLabel(team.team_name);
            return html`
              <tr @click=${() => this._teamDialog.open(team, groupName)} class="${this._zoneClass(team.rank, total, team)} ${isHighlighted ? 'highlighted-team' : ''}">
                <td style="${team.zone_color ? `border-left:3px solid ${team.zone_color};padding-left:11px` : ''}"><div class="rank-cell"><div class="rank-num">${team.rank}</div></div></td>
                <td class="team-cell">
                  ${team.team_logo && team.team_logo !== 'N/A' ? html`<img src="${team.team_logo}" alt="" />` : ''}
                  <div class="tname-group">
                    <button class="team-link tname" type="button" aria-haspopup="dialog">${displayTeam}${this._form(team)}</button>
                    ${this.showGoalsFor && team.goals_for && parseInt(team.goals_for) >= 0 ? html`<span class="goals-for-hint">⚽ ${team.goals_for}</span>` : ''}
                  </div>
                </td>
                <td>${played ?? '-'}</td>
                <td>${w ?? '-'}</td>
                <td>${d ?? '-'}</td>
                <td>${l ?? '-'}</td>
                <td class="${gdClass}">${gdLabel}</td>
                <td class="points-cell">${team.points ?? '-'}</td>
              </tr>
            `;
          })}
        </tbody>
      </table>
    `;
  }

  _renderCompactTable(standings, total, groupName) {
    return html`
      <table class="standings-table compact">
        <thead>
          <tr>
            <th>${this._t('col.pos')}</th>
            <th class="team-col">${this._t('col.team')}</th>
            <th>${this._t('col.gd')}</th>
            <th>${this._t('col.points')}</th>
          </tr>
        </thead>
        <tbody>
          ${standings.map(team => {
            const num = (v) => {
              if (v === null || v === undefined || v === '') return null;
              const n = parseInt(String(v).replace('+', ''), 10);
              return isNaN(n) ? null : n;
            };
            const gd = num(team.goal_difference);
            const gdClass = gd === null ? '' : (gd > 0 ? 'gd-pos' : (gd < 0 ? 'gd-neg' : ''));
            const gdLabel = gd === null ? '-' : (gd > 0 ? `+${gd}` : `${gd}`);
            const isHighlighted = this.highlightTeam && teamMatchesName(team.team_name, this.highlightTeam);
            const displayTeam = this._teamLabel(team.team_name);
            return html`
              <tr @click=${() => this._teamDialog.open(team, groupName)} class="${this._zoneClass(team.rank, total, team)} ${isHighlighted ? 'highlighted-team' : ''}">
                <td style="${team.zone_color ? `border-left:3px solid ${team.zone_color};padding-left:11px` : ''}"><div class="rank-cell"><div class="rank-num">${team.rank}</div></div></td>
                <td class="team-cell">
                  ${team.team_logo && team.team_logo !== 'N/A' ? html`<img src="${team.team_logo}" alt="" />` : ''}
                  <button class="team-link tname" type="button" aria-haspopup="dialog">${displayTeam}${this._form(team)}</button>
                </td>
                <td class="${gdClass}">${gdLabel}</td>
                <td class="points-cell">${team.points ?? '-'}</td>
              </tr>
            `;
          })}
        </tbody>
      </table>
    `;
  }

  _renderLegend(standingsGroup, sortedStandings = null) {
    // Build legend from ESPN zone data when available (use sorted rows).
    const espnZones = new Map();
    const list = Array.isArray(sortedStandings) && sortedStandings.length
      ? sortedStandings
      : (standingsGroup && standingsGroup.standings || []);
    for (const team of list) {
      if (team.zone_color && team.zone_label && !espnZones.has(team.zone_label)) {
        espnZones.set(team.zone_label, { color: team.zone_color, abbrev: team.zone_abbrev });
      }
    }
    if (espnZones.size) {
      return html`
        <div class="legend">
          ${[...espnZones.entries()].map(([label, z]) => html`
            <div class="legend-item" title="${label}">
              <span class="legend-dot" style="background:${z.color};"></span>${z.abbrev || label}
            </div>
          `)}
        </div>
      `;
    }

    // Fallback: hardcoded zone presets
    const zones = this._getZoneConfig();
    const labels = this._getZoneLabels();
    const items = [
      { key: 'champions', dot: 'cl', positions: zones.champions, label: labels.champions },
      { key: 'europa', dot: 'el', positions: zones.europa, label: labels.europa },
      { key: 'conference', dot: 'conf', positions: zones.conference, label: labels.conference },
      { key: 'relegation', dot: 'rel', positions: zones.relegation, label: labels.relegation },
    ].filter(item => item.label && this._hasZonePositions(item.positions));
    if (!items.length) return '';
    return html`
      <div class="legend">
        ${items.map(item => html`
          <div class="legend-item">
            <span class="legend-dot ${item.dot}"></span>${this._t(item.label)}
          </div>
        `)}
      </div>
    `;
  }

  _renderGroupsGrid(standingsGroups) {
    const isCupGroup = this._isCupGroupStage();
    return html`
      <div class="groups-grid ${isCupGroup ? 'groups-grid-cup' : ''}">
        ${standingsGroups.map(g => {
          const sorted = g.standings;
          const notStarted = this._groupHasNoMatches(sorted);
          return html`
            <div class="group-cell ${notStarted ? 'group-cell-pending' : ''}">
              <div class="group-title">
                <span>${this._groupLabel(g.name, standingsGroups.length)}</span>
                ${notStarted ? html`<span class="group-pending-badge">${this._t('hero.not_started')}</span>` : ''}
              </div>
              ${this._renderCompactTable(sorted, sorted.length, g.name)}
            </div>
          `;
        })}
      </div>
    `;
  }

  static get styles() {
    return [skinStyles, standingRowStyles, css`
      ha-card {
        position: relative;
        overflow: hidden;
        border-radius: 20px;
        padding: 0;
        background: var(--cl-bg);
        color: var(--cl-text);
        box-shadow: 0 4px 24px var(--cl-shadow);
      }
      ha-card.empty {
        padding: 24px;
        text-align: center;
        color: var(--cl-text-2);
      }

      .table-wrap {
        overflow-y: auto;
      }
      .standings-table {
        width: 100%;
        border-collapse: separate;
        border-spacing: 0;
        font-size: 13px;
      }
      .standings-table thead th {
        position: sticky;
        top: 0;
        background: var(--cl-card-2);
        backdrop-filter: blur(8px);
        padding: 10px 4px;
        text-align: center;
        font-size: 10px;
        font-weight: 800;
        color: var(--cl-text-2);
        text-transform: uppercase;
        letter-spacing: 0.1em;
        border-bottom: 1px solid var(--cl-divider);
        z-index: 1;
      }
      .standings-table thead th:first-child { padding-left: 14px; text-align: left; }
      .standings-table thead th:last-child { padding-right: 14px; }
      .standings-table thead th.team-col { text-align: left; }

      .standings-table tbody tr {
        transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
      }
      .standings-table tbody tr:hover {
        background: var(--cl-card-2);
      }
      .standings-table tbody td {
        padding: 10px 4px;
        text-align: center;
        border-bottom: 1px solid var(--cl-divider);
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        color: var(--cl-text);
      }
      .standings-table tbody tr:last-child td { border-bottom: none; }
      .preseason-banner {
        display: flex; align-items: center; gap: 10px;
        margin: 0 14px 4px;
        padding: 10px 14px;
        background: rgba(var(--cl-accent-rgb),0.08);
        border: 1px solid rgba(var(--cl-accent-rgb, 2,132,199),0.18);
        border-radius: 10px;
        font-size: 12px;
        font-weight: 600;
        color: var(--cl-text-2);
      }
      .preseason-icon { font-size: 16px; }

      .standings-table tbody td:first-child { padding-left: 14px; text-align: left; }
      .season-stats {
        display: flex; align-items: center; gap: 8px;
        padding: 8px 16px;
        font-size: 11px; font-weight: 600;
        color: var(--cl-text-2);
        border-top: 1px solid var(--cl-divider);
        justify-content: center;
      }
      .stats-dot { opacity: 0.5; }
      .separator-row td { padding: 6px 0; text-align: center; border: none; }
      .separator-dots {
        font-size: 10px; font-weight: 700;
        color: var(--cl-text-2); letter-spacing: 0.1em; opacity: 0.6;
      }
      .tname-group { display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
      .goals-for-hint {
        font-size: 9px; font-weight: 600;
        color: var(--cl-text-2); opacity: 0.7;
        margin-top: 1px;
      }
      .highlighted-team { background: rgba(var(--cl-accent-rgb),0.07); }
      .highlighted-team .tname { font-weight: 800; color: var(--cl-text); }
      .highlighted-team .points-cell { color: var(--cl-accent); font-weight: 900; }
      .zone-cl td:first-child   { border-left: 3px solid var(--cl-cl);        padding-left: 11px; }
      .zone-el td:first-child   { border-left: 3px solid var(--cl-el);        padding-left: 11px; }
      .zone-conf td:first-child { border-left: 3px solid var(--cl-conf);      padding-left: 11px; }
      .zone-rel td:first-child  { border-left: 3px solid var(--cl-rel);       padding-left: 11px; }
      .zone-espn td:first-child { border-left: 3px solid var(--cl-zone-espn); padding-left: 11px; }
      .standings-table tbody td:last-child { padding-right: 14px; }

      .rank-cell {
        display: flex; align-items: center; gap: 6px;
        font-weight: 800;
      }
      .rank-num {
        width: 24px; height: 24px;
        border-radius: 7px;
        display: flex; align-items: center; justify-content: center;
        font-size: 11px;
        font-weight: 900;
      }
      .zone-cl .rank-num {
        background: linear-gradient(135deg, var(--cl-cl), #4f46e5);
        color: white;
        box-shadow: 0 2px 12px rgba(var(--cl-accent-rgb),0.4);
      }
      .zone-cl.rank-first .rank-num {
        background: linear-gradient(135deg, var(--cl-gold), #d97706);
        color: #1f1410;
        box-shadow: 0 2px 16px var(--cl-gold-glow);
        animation: gold-shimmer 3s ease-in-out infinite;
      }
      @keyframes gold-shimmer {
        0%, 100% { box-shadow: 0 2px 16px var(--cl-gold-glow); }
        50% { box-shadow: 0 2px 24px var(--cl-gold-glow), 0 0 32px var(--cl-gold-glow); }
      }
      .zone-el .rank-num {
        background: linear-gradient(135deg, var(--cl-el), #ea580c);
        color: white;
        box-shadow: 0 2px 12px rgba(249,115,22,0.4);
      }
      .zone-rel .rank-num {
        background: linear-gradient(135deg, var(--cl-rel), #b91c1c);
        color: white;
        box-shadow: 0 2px 12px rgba(239,68,68,0.4);
      }
      .zone-conf .rank-num {
        background: linear-gradient(135deg, var(--cl-conf), #7e22ce);
        color: white;
        box-shadow: 0 2px 12px rgba(168,85,247,0.4);
      }
      .zone-default .rank-num {
        background: var(--cl-card-2);
        color: var(--cl-text-2);
      }

      .team-cell {
        display: flex; align-items: center; gap: 10px;
        text-align: left !important;
      }
      .team-cell img {
        width: 24px; height: 24px;
        object-fit: contain;
        flex-shrink: 0;
      }
      .team-cell .tname {
        font-weight: 700;
        font-size: 13px;
        letter-spacing: -0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .points-cell {
        font-weight: 900 !important;
        font-size: 14px !important;
      }
      .gd-pos { color: var(--cl-green); font-weight: 800 !important; }
      .gd-neg { color: var(--cl-live); font-weight: 800 !important; }

      .groups-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
        gap: 12px;
        padding: 12px;
      }
      .group-cell {
        background: transparent;
        border: none;
        border-radius: 0;
        box-shadow: none;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        margin-bottom: 16px;
      }
      .group-title {
        padding: 10px 14px;
        font-size: 11px;
        font-weight: 900;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: var(--cl-text);
        background: linear-gradient(135deg, rgba(var(--cl-accent-rgb),0.12), rgba(var(--cl-accent-2-rgb, 15,23,42),0.06));
        border-bottom: 1px solid var(--cl-divider);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .group-pending-badge {
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(255,255,255,0.08);
        color: var(--cl-text-2);
        border: 1px solid var(--cl-divider);
      }
      .groups-grid-cup .group-cell {
        border-left: 3px solid var(--cl-accent);
      }
      .groups-grid-cup .group-cell-pending {
        border-left-color: var(--cl-divider);
        opacity: 0.92;
      }
      .standings-table.compact {
        font-size: 12px;
      }
      .standings-table.compact thead th {
        padding: 8px 4px;
        font-size: 9px;
        letter-spacing: 0.08em;
      }
      .standings-table.compact tbody td {
        padding: 7px 4px;
        font-size: 12px;
      }
      .standings-table.compact .rank-num {
        width: 20px; height: 20px;
        font-size: 10px;
        border-radius: 6px;
      }
      .standings-table.compact .team-cell { gap: 7px; }
      .standings-table.compact .team-cell img {
        width: 18px; height: 18px;
      }
      .standings-table.compact .team-cell .tname {
        font-size: 12px;
        font-weight: 700;
      }
      .standings-table.compact .points-cell {
        font-size: 13px !important;
      }

      .legend {
        display: flex; flex-wrap: wrap;
        gap: 12px;
        padding: 12px 16px;
        border-top: 1px solid var(--cl-divider);
        background: var(--cl-card-2);
      }
      .legend-item {
        display: flex; align-items: center; gap: 6px;
        font-size: 10px;
        color: var(--cl-text-2);
        font-weight: 700;
        letter-spacing: 0.04em;
      }
      .legend-dot {
        display: inline-block; flex-shrink: 0;
        width: 10px; height: 10px; border-radius: 3px;
      }
      .legend-dot.cl { background: linear-gradient(135deg, var(--cl-cl), #4f46e5); }
      .legend-dot.el { background: linear-gradient(135deg, var(--cl-el), #ea580c); }
      .legend-dot.rel { background: linear-gradient(135deg, var(--cl-rel), #b91c1c); }
      .legend-dot.conf { background: linear-gradient(135deg, var(--cl-conf), #7e22ce); }

      /* Toast */
      .event-toast {
        position: absolute;
        top: 12px;
        left: 50%;
        transform: translateX(-50%);
        background: var(--cl-toast-bg);
        color: #ffffff;
        padding: 10px 18px;
        border-radius: 14px;
        font-size: 13px;
        font-weight: 800;
        z-index: 100;
        animation: toast-bounce 4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        pointer-events: none;
        max-width: 90%;
        text-align: center;
        letter-spacing: -0.01em;
        text-shadow: 0 1px 2px rgba(0,0,0,0.8);
      }
      .event-toast.variant-goal {
        box-shadow: 0 0 0 2px var(--cl-gold), 0 0 0 4px rgba(251,191,36,0.3),
                    0 12px 40px rgba(0,0,0,0.7), 0 0 60px rgba(251,191,36,0.4);
      }
      .event-toast.variant-goal strong { color: var(--cl-gold-text); }
      .event-toast.variant-yellow {
        box-shadow: 0 0 0 2px #f59e0b, 0 0 0 4px rgba(245,158,11,0.3), 0 12px 40px rgba(0,0,0,0.7);
      }
      .event-toast.variant-yellow strong { color: #fbbf24; }
      .event-toast.variant-red {
        box-shadow: 0 0 0 2px var(--cl-live), 0 0 0 4px rgba(239,68,68,0.3), 0 12px 40px rgba(0,0,0,0.7);
      }
      .event-toast.variant-red strong { color: #fca5a5; }
      .event-toast.variant-finished {
        box-shadow: 0 0 0 2px var(--cl-green), 0 0 0 4px rgba(16,185,129,0.3), 0 12px 40px rgba(0,0,0,0.7);
      }
      .event-toast.variant-finished strong { color: #6ee7b7; }
      @keyframes toast-bounce {
        0%   { opacity: 0; transform: translate(-50%, -20px) scale(0.7); }
        8%   { opacity: 1; transform: translate(-50%, 0) scale(1.08); }
        14%  { transform: translate(-50%, 0) scale(1); }
        90%  { opacity: 1; transform: translate(-50%, 0) scale(1); }
        100% { opacity: 0; transform: translate(-50%, -10px) scale(0.95); }
      }
      .standings-views{display:flex;flex-wrap:wrap;gap:8px;padding:12px 14px}
      .standings-views button{font:inherit;font-weight:650;font-size:12px;background:var(--cl-divider);color:var(--cl-text);
        padding:7px 14px;border:1px solid var(--cl-divider);border-radius:18px;cursor:pointer}
      .standings-views button[aria-pressed=true]{background:var(--cl-accent);color:#fff}
      .recent-form{display:flex;gap:3px;margin-top:4px}
      .recent-form i{height:6px;width:6px;border-radius:50%;background:#94a3b8}
      .recent-form .W{background:#10ac75}.recent-form .L{background:#ea5761}
      .standings-table .team-cell .team-link{height:auto;white-space:normal;line-height:1.26;max-width:none;overflow-wrap:anywhere;text-align:left}
      .standings-table tr:has(.team-link):hover{background:var(--cl-divider)}
      .groups-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr))}
      :host{container-type:inline-size}
      @container(max-width:480px){
        .standings-table td,.standings-table th{padding:8px 3px!important;font-size:11.5px!important}
        .standings-table .team-cell .team-link{font-size:12px!important}.team-cell{gap:5px!important;min-width:0!important}
        .rank-cell,.rank-num{min-width:14px!important;width:17px!important}
        .standings-table .team-cell img{width:19px!important;height:19px!important}
      }
    `];
  }
}

if (!customElements.get("soccer-live-standings")) {
  customElements.define("soccer-live-standings", SoccerLiveStandingsCard);
}

// Old direct YAML cards resolve to the same implementation without another picker entry.
for (const name of ['soccer-live-mini-standings','soccer-live-bracket']) {
  if (!customElements.get(name)) customElements.define(name, class extends SoccerLiveStandingsCard {
    setConfig(config) {
      super.setConfig(name.endsWith('bracket') ? {initial_view:'knockout', ...config} : config);
    }
  });
}
