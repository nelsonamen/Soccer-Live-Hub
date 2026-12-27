import { StandingDialog, standingRowStyles } from '../shared-standing-dialog.js';
import { LitElement, html, svg, css, nothing } from "lit";
import { t, resolveLang, parseMatchDate } from "../../i18n.js";
import { skinStyles, applySkin } from "../../skins.js";
import { soccerCardShellStyles } from "../card-shell.js";
import { renderSyncStatusOrEmpty } from '../card-error.js';
import { scoreText } from '../shared-score.js';
import { MatchDialog } from '../shared-match-dialog.js';
import { matchHasDetails } from '../shared-detail-loader.js';
import { matchTimestamp } from '../shared-match-order.js';
import { sortStandingsRows, competitionSchedule } from '../shared-standing.js';
import {
  teamMatchesName,
  extractSeasonContext,
  filterItemsByContext,
  resolveMatchOutcome,
  resolveTieOutcome,
} from '../shared-match-result.js';
import { formatGroupLabel, localizeTeamName } from '../shared-localization.js';
import {
  drawSlot,
  isGroupPhaseMatch,
  resolveRoundInfo,
  formatBracketRoundLabel,
  sortBracketRounds,
  shouldConnectRounds,
  splitBracketTracks,
  groupParallelRoundByDivision,
  extractRawBracketRounds,
} from './bracket-model.js';

class SoccerLiveBracketCard extends LitElement {
  _teamDialog = new StandingDialog(this);

  _dialog = new MatchDialog(this);

  static get properties() {
    return {
      hass: {},
      _config: {},
      _compact: { type: Boolean },
      _myTeam: { type: String },
      _activeTab: { type: String },
      _schedFilter: { type: String },
      _activeRoundIdx: { type: Number },
    };
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    this._dialog.close();
    clearTimeout(this._scrollLockTimer);
    clearTimeout(this._heightSyncTimer);
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._observedContainer = null;
  }

  setConfig(config) {
    if (!config.entity) throw new Error("Entity required");
    const sameEntity = this._config?.entity === config.entity && this._config.matches_entity === config.matches_entity;
    this._config = config;
    applySkin(this, config);
    this._compact = config.compact === true;
    this._myTeam = config.my_team || '';
    if (!sameEntity) {
      this._dialog.close();
      this._activeTab = 'bracket';
      this._userSelectedTab = false;
      this._activeRoundIdx = 0;
      this._lastMeasuredWidth = 0;
      this._schedFilter = 'auto';
    }
  }

  updated(changedProps) {
    super.updated?.(changedProps);
    this._dialog.update(this._matchSource);
    if (changedProps.has('_activeTab') && this._activeTab === 'schedule') {
      this._scrollScheduleAfterRender();
    }
    if (changedProps.has('_config') || changedProps.has('hass') || changedProps.has('_compact') || changedProps.has('_activeTab')) {
      requestAnimationFrame(() => this._syncBracketLayout(true));
    }
  }

  _scrollScheduleAfterRender() {
    requestAnimationFrame(() => {
      const tz = this.hass?.config?.time_zone;
      const todayKey = new Date().toLocaleDateString('en-CA', tz ? { timeZone: tz } : {});
      const days = [...(this.shadowRoot?.querySelectorAll('.sched-day[data-date]') || [])];
      const target = days.find(d => d.dataset.date === todayKey) || days.find(d => d.dataset.date > todayKey) || null;
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  _lang() {
    return resolveLang(this.hass, this._config);
  }

  _t(key, vars) {
    return t(key, this._lang(), vars);
  }

  _teamLabel(name) {
    return localizeTeamName(name, this._lang());
  }

  _slotLabel(label) {
    if (!label) return this._t('bracket.pending_team');
    const options = label.split(/\s*\/\s*|\s+(?:or|ou|vs\.?)\s+/i);
    if (options.length > 1) return options.map(name => this._teamLabel(name)).join(' / ');
    return this._t('bracket.winner_of') + ' ' + label;
  }

  _formatDate(iso, forceYear = false) {
    if (!iso) return '';
    const d = parseMatchDate(iso);
    if (!d) return '';
    const month = this._t('month.' + (d.getMonth() + 1));
    const showYear = forceYear || d.getFullYear() !== new Date().getFullYear();
    return showYear ? `${d.getDate()} ${month} ${d.getFullYear()}` : `${d.getDate()} ${month}`;
  }

  _dateKey(value) {
    const date = parseMatchDate(value);
    if (!date) return '';
    const tz = this.hass?.config?.time_zone;
    return date.toLocaleDateString('en-CA', tz ? { timeZone: tz } : {});
  }

  _matchDate(match) {
    return match?.date_iso || match?.date || '';
  }

  _roundLabel(round) {
    return formatBracketRoundLabel(round, (k, vars) => this._t(k, vars));
  }

  _formatSeasonInfo(s) {
    const info = resolveRoundInfo(s);
    if (info.key) return this._t(info.key, info.vars);
    return info.fallback;
  }

  _matchesMyTeam(name) {
    if (!this._myTeam || !name || drawSlot(name) !== null) return false;
    return teamMatchesName(name, this._myTeam);
  }

  _tieHasMyTeam(tie) {
    return this._matchesMyTeam((tie.team_a || {}).name) || this._matchesMyTeam((tie.team_b || {}).name);
  }

  // Keyboard activation for non-button clickable elements (Enter/Space).
  _kbActivate(e, fn) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
  }

  _matchAction(...matches) {
    const games = matches.filter(m => m && drawSlot(m.home_team) === null && drawSlot(m.away_team) === null &&
      ((m.event_id && this._matchSource?.detail_service) || matchHasDetails(m)));
    if (!games.length) return null;
    const first = games[0];
    return {
      label: `${this._t('team.details')} · ${this._teamLabel(first.home_team)} – ${this._teamLabel(first.away_team)}`,
      open: () => this._dialog.open(games, this._matchSource),
    };
  }

  _formatTime(iso) {
    if (!iso) return '';
    const date = parseMatchDate(iso);
    if (!date) return '';
    const tz = this.hass?.config?.time_zone;
    return date.toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit',
      ...(tz ? { timeZone: tz } : {}),
    });
  }

  _renderMyNextMatch(scheduleMatches, rounds = []) {
    if (this._config.show_next_match === false) return '';
    if (!this._myTeam) return '';
    const now = Date.now();
    const minPreTs = now - 12 * 3600 * 1000;
    const roundFallback = [];
    for (const r of rounds || []) {
      for (const tie of r?.ties || []) {
        for (const leg of [tie?.single, tie?.leg1, tie?.leg2]) {
          if (leg && (leg.home_team || leg.away_team)) {
            roundFallback.push(leg.season_info ? leg : { ...leg, season_info: r.name });
          }
        }
      }
    }
    const pool = (scheduleMatches && scheduleMatches.length) ? scheduleMatches : roundFallback;
    if (!pool.length) return '';

    const candidates = pool.filter(m => {
      if (!(this._matchesMyTeam(m.home_team) || this._matchesMyTeam(m.away_team))) return false;
      if (m.state === 'in') return true;
      if (m.state === 'pre') return (matchTimestamp(m) || 0) >= minPreTs;
      return false;
    }).sort((a, b) => {
      if (a.state === 'in' && b.state !== 'in') return -1;
      if (b.state === 'in' && a.state !== 'in') return 1;
      return (matchTimestamp(a) || Infinity) - (matchTimestamp(b) || Infinity);
    });
    const next = candidates[0];
    if (!next) return '';
    const homeSlot = drawSlot(next.home_team);
    const awaySlot = drawSlot(next.away_team);
    const isLive = next.state === 'in' && homeSlot === null && awaySlot === null;
    const round = (next.season_info && next.season_info !== 'N/A') ? this._formatSeasonInfo(next.season_info) : '';
    const hourUnit = this._lang() === 'nl' ? 'u' : 'h';
    const action = this._matchAction(next);
    return html`
      <div class="my-next-banner ${isLive ? 'live' : ''}"
           role=${action ? 'button' : nothing} tabindex=${action ? 0 : nothing}
           aria-label=${action?.label ?? nothing} aria-haspopup=${action ? 'dialog' : nothing}
           @click=${action?.open} @keydown=${action && (e => this._kbActivate(e, action.open))}>
        <div class="mnb-teams">
          ${homeSlot === null && next.home_logo && next.home_logo !== 'N/A' ? html`<img src="${next.home_logo}" class="mnb-logo">` : ''}
          <span class="mnb-name" data-slot=${homeSlot === null ? nothing : ''}>${homeSlot === null ? this._teamLabel(next.home_team) : this._slotLabel(homeSlot)}</span>
          ${isLive
            ? html`<span class="mnb-score">${scoreText(next.home_score)} – ${scoreText(next.away_score)}</span>`
            : html`<span class="mnb-vs">${this._t('match.vs')}</span>`}
          <span class="mnb-name away" data-slot=${awaySlot === null ? nothing : ''}>${awaySlot === null ? this._teamLabel(next.away_team) : this._slotLabel(awaySlot)}</span>
          ${awaySlot === null && next.away_logo && next.away_logo !== 'N/A' ? html`<img src="${next.away_logo}" class="mnb-logo">` : ''}
        </div>
        <div class="mnb-meta">
          ${round ? html`<span class="mnb-round-tag">${round}</span>` : ''}
          ${!isLive && this._matchDate(next) ? (() => {
            if (next.time_tbd) return html`<span class="mnb-date">${this._formatDate(this._matchDate(next))}</span>`;
            const diff = (matchTimestamp(next) || 0) - now;
            if (diff > 0 && diff < 24 * 3600 * 1000) {
              const h = Math.floor(diff / 3600000);
              const m = Math.floor((diff % 3600000) / 60000);
              return html`<span class="mnb-countdown">⏱ ${h > 0 ? `${h}${hourUnit} ${m}m` : `${m}m`}</span>`;
            }
            const date = this._matchDate(next);
            return html`<span class="mnb-date">${this._formatDate(date)} · ${this._formatTime(date)}</span>`;
          })() : ''}
          ${next.venue && next.venue !== 'N/A' && next.venue !== 'Unknown' ? html`<span class="mnb-venue">📍 ${next.venue}</span>` : ''}
        </div>
      </div>
    `;
  }

  _renderSchedule(matches) {
    if (!matches || !matches.length) {
      return html`<div class="sched-empty">${this._t('generic.no_match')}</div>`;
    }
    const now = Date.now();
    const maxFuture = now + 210 * 24 * 3600 * 1000;
    const minPreTs = now - 12 * 3600 * 1000;
    const tz = this.hass?.config?.time_zone;

    // Base filter: hide ESPN placeholder dates (post=must be past, pre=within 210 days)
    const relevant = matches.filter(m => {
      const d = matchTimestamp(m);
      if (d === null) return drawSlot(m.home_team) !== null || drawSlot(m.away_team) !== null;
      if (m.state === 'in') return true;
      if (m.state === 'post') return d <= now;
      return d >= minPreTs && d <= maxFuture;
    });
    const base = [...(relevant.length ? relevant : matches)]
      .sort((a, b) => {
        const aTime = matchTimestamp(a);
        const bTime = matchTimestamp(b);
        if (aTime === null && bTime === null) return 0;
        if (aTime === null) return 1;
        if (bTime === null) return -1;
        return aTime - bTime;
      });

    // Precompute chip counts
    const todayKey = new Date().toLocaleDateString('en-CA', tz ? { timeZone: tz } : {});
    const liveCount = base.filter(m => m.state === 'in').length;
    const todayCount = base.filter(m => this._dateKey(this._matchDate(m)) === todayKey).length;
    const myTeamCount = this._myTeam
      ? base.filter(m => this._matchesMyTeam(m.home_team) || this._matchesMyTeam(m.away_team)).length
      : 0;

    // Resolve auto filter
    let effectiveFilter = this._schedFilter;
    if (effectiveFilter === 'auto') {
      effectiveFilter = liveCount > 0 ? 'live' : todayCount > 0 ? 'today' : 'all';
    }

    // Apply filter
    const displayed = effectiveFilter === 'live'
      ? base.filter(m => m.state === 'in')
      : effectiveFilter === 'my-team'
        ? base.filter(m => this._matchesMyTeam(m.home_team) || this._matchesMyTeam(m.away_team))
        : effectiveFilter === 'today'
          ? base.filter(m => this._dateKey(this._matchDate(m)) === todayKey)
          : base;

    const byDate = {};
    for (const m of displayed) {
      const key = this._dateKey(this._matchDate(m));
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push(m);
    }

    return html`
      <div class="sched-view">
        <div class="sched-filters">
          ${[
            ['all', this._t('editor.all_groups'), base.length],
            ['live', this._t('status.live'), liveCount],
            ['today', this._t('time.today'), todayCount],
            ...(this._myTeam ? [['my-team', this._myTeam, myTeamCount]] : []),
          ].map(([f, label, count]) => html`
            <span class="sched-chip ${effectiveFilter === f ? 'active' : ''} ${!count && f !== 'all' ? 'empty' : ''}"
                  role="button" tabindex="0" aria-pressed="${effectiveFilter === f}"
                  @click=${() => { this._schedFilter = f; }}
                  @keydown=${e => this._kbActivate(e, () => { this._schedFilter = f; })}>
              ${label}${count > 0 ? html`<span class="chip-count">${count}</span>` : ''}
            </span>
          `)}
        </div>
        ${!displayed.length ? html`<div class="sched-empty">${this._t('generic.no_match')}</div>` : ''}
        ${Object.entries(byDate).map(([key, ms]) => {
          const logo = m => m.league_logo || (m.league_slug === this._matchSource?.league_slug ? this._matchSource?.league_logo : null);
          const dayLogo = logo(ms[0]) && ms.every(m => logo(m) === logo(ms[0])) ? logo(ms[0]) : null;
          return html`
          <div class="sched-day" data-date=${key}>
            <div class="sched-day-label">
              ${dayLogo ? html`<img class="sched-comp-logo" src="${dayLogo}" alt="" @error=${e => e.target.style.display='none'}>` : ''}
              ${(ms[0].season_info && ms[0].season_info !== 'N/A') ? (() => { const r = this._formatSeasonInfo(ms[0].season_info); return r ? html`<span class="sched-round-chip">${r}</span>` : ''; })() : ''}
              <span>${this._formatDate(this._matchDate(ms[0])) || this._t('bracket.tbd')}</span>
            </div>
            <div class="sched-matches">
              ${ms.map(m => {
                const outcome = resolveMatchOutcome(m);
                const homeSlot = drawSlot(m.home_team);
                const awaySlot = drawSlot(m.away_team);
                const confirmed = homeSlot === null && awaySlot === null;
                const isLive = confirmed && outcome.isLive;
                const isDone = confirmed && outcome.completed;
                const homeName = homeSlot === null ? this._teamLabel(m.home_team) : this._slotLabel(homeSlot);
                const awayName = awaySlot === null ? this._teamLabel(m.away_team) : this._slotLabel(awaySlot);
                const matchMyTeam = this._matchesMyTeam(m.home_team) || this._matchesMyTeam(m.away_team);
                const penSuffix = outcome.penHome !== null && outcome.penAway !== null
                  ? ` (${outcome.penHome}-${outcome.penAway} ${this._t('status.pen_short')})`
                  : outcome.statusCode === 'PEN'
                    ? ` ${this._t('status.pen')}`
                    : outcome.statusCode === 'AET'
                      ? ` ${this._t('status.aet')}`
                      : '';
                const scoreOrTime = (isDone || isLive)
                  ? `${scoreText(outcome.homeScore ?? m.home_score, '-')} – ${scoreText(outcome.awayScore ?? m.away_score, '-')}${penSuffix}`
                  : m.time_tbd || !this._matchDate(m) ? this._t('bracket.tbd') : this._formatTime(this._matchDate(m));
                const action = this._matchAction(m);
                return html`
                  <div class="sched-match ${isLive ? 'live' : ''} ${isDone ? 'done' : ''} ${matchMyTeam && this._myTeam ? 'my-team' : ''}"
                       role=${action ? 'button' : nothing} tabindex=${action ? 0 : nothing}
                       aria-label=${action?.label ?? nothing} aria-haspopup=${action ? 'dialog' : nothing}
                       @click=${action?.open} @keydown=${action && (e => this._kbActivate(e, action.open))}>
                    <div class="sched-team">
                      ${homeSlot === null && m.home_logo ? html`<img class="sched-logo" src="${m.home_logo}" alt="">` : ''}
                      <span class="sched-name" data-slot=${homeSlot === null ? nothing : ''}>${homeName}</span>
                    </div>
                    <div class="sched-score">
                      ${isLive ? html`<span class="dot"></span>` : ''}
                      <span>${scoreOrTime}</span>
                      ${isLive && m.clock ? html`<span class="sched-clock">${m.clock}'</span>` : ''}
                    </div>
                    <div class="sched-team away">
                      ${awaySlot === null && m.away_logo ? html`<img class="sched-logo" src="${m.away_logo}" alt="">` : ''}
                      <span class="sched-name" data-slot=${awaySlot === null ? nothing : ''}>${awayName}</span>
                    </div>
                  </div>
                `;
              })}
            </div>
          </div>
        `;
        })}
      </div>
    `;
  }

  getCardSize() { return 6; }
  static getConfigElement() {
    if (!customElements.get("soccer-live-bracket-editor")) {
      import("./soccer-live-bracket-editor.js");
    }
    return document.createElement("soccer-live-bracket-editor");
  }
  static getStubConfig() {
    return { entity: "sensor.soccer_live_bracket", compact: false };
  }

  _formatScore(s) {
    if (s === null || s === undefined) return '-';
    return String(s);
  }

  _renderTie(tie) {
    const a = tie.team_a || {};
    const b = tie.team_b || {};
    const leg1 = tie.leg1;
    const leg2 = tie.leg2;
    const single = tie.single;
    const outcome = resolveTieOutcome(tie);
    const isAWinner = outcome.winnerSide === 'a';
    const isBWinner = outcome.winnerSide === 'b';
    const {
      isLive, isPending, isTwoLegs, anyPlayed, showScoreBoxes, showTiedAgg,
      aSingle, bSingle, aL1, bL1, aL2, bL2, aPen, bPen, hasPenScores, hasPenalties,
      completed, aggregate, statusCode, winnerName, isPostponed,
    } = outcome;

    const hasMyTeam = this._myTeam ? this._tieHasMyTeam(tie) : null;
    const leg1Unfinished = Boolean(leg1 && leg1.state !== 'post');
    const tieDate = this._matchDate(single)
      || (leg1Unfinished ? (this._matchDate(leg1) || tie.first_leg_date || this._matchDate(leg2)) : (this._matchDate(leg2) || this._matchDate(leg1) || tie.first_leg_date));
    const formatHeadDate = () => {
      if (!tieDate) return '';
      const dStr = this._formatDate(tieDate);
      if (!isTwoLegs && !anyPlayed && !single?.time_tbd) {
        const parsed = parseMatchDate(tieDate);
        if (parsed && (parsed.getHours() !== 0 || parsed.getMinutes() !== 0)) {
          const tStr = this._formatTime(tieDate);
          if (tStr) return `${dStr} · ${tStr}`;
        }
      }
      return dStr;
    };
    const headDate = formatHeadDate();
    const statusLabel = isPostponed
      ? this._t('status.pst')
      : hasPenalties
        ? this._t('status.pen')
        : statusCode === 'AET'
          ? this._t('status.aet')
          : completed
            ? this._t('status.tr')
            : '';
    const hasLogoA = Boolean(a.logo && a.logo !== 'N/A');
    const hasLogoB = Boolean(b.logo && b.logo !== 'N/A');
    const alignLogos = hasLogoA || hasLogoB;
    const showPendingFoot = isPending && !headDate && !tie.pendingParticipants;
    const hasMyBadge = Boolean(completed && hasMyTeam && (winnerName || hasPenalties));
    const hasFoot = isLive || (aggregate && anyPlayed) || showTiedAgg || showPendingFoot || hasMyBadge;
    const cleanStr = (v) => (v && v !== 'N/A' && v !== 'Unknown' ? v : '');

    const renderTeamRow = (team, hasLogo, isWinner, isLoser, singleScore, leg1Score, leg2Score, penScore) => {
      const fullTitle = team.drawLabel != null ? this._slotLabel(team.drawLabel) : this._teamLabel(team.name);
      const displayName = cleanStr(team.abbrev) || fullTitle;
      return html`
      <div class="tie-row ${isWinner ? 'winner' : ''} ${isLoser ? 'loser' : ''}">
        <div class="team-brand">
          ${hasLogo
            ? html`<img src="${team.logo}" alt="${fullTitle}" @error=${e => { e.target.style.visibility = 'hidden'; }} />`
            : alignLogos ? html`<span class="tlogo-ph" aria-hidden="true"></span>` : ''}
          <span class="tname" data-slot=${team.drawLabel != null ? '' : nothing} title="${fullTitle}">${displayName}</span>
        </div>
        ${showScoreBoxes || isWinner ? html`
          <span class="legs">
            ${showScoreBoxes ? (isTwoLegs ? html`
              <span class="leg">${this._formatScore(leg1Score)}</span>
              <span class="leg">${this._formatScore(leg2Score)}</span>
            ` : html`
              <span class="leg">${this._formatScore(singleScore)}${hasPenScores && penScore !== null ? ` (${penScore})` : ''}</span>
            `) : ''}
            ${isWinner ? html`<span class="winner-arrow">◀</span>` : (showScoreBoxes ? html`<span class="winner-arrow-spacer"></span>` : '')}
          </span>
        ` : ''}
      </div>
    `;
    };

    const action = tie.pendingParticipants ? null : single ? this._matchAction(single) : this._matchAction(leg1, leg2);
    return html`
      <div class="tie ${isLive ? 'live' : ''} ${completed ? 'done' : ''} ${hasMyTeam === true ? 'my-team' : ''} ${hasMyTeam === false ? 'other-team' : ''}"
           role=${action ? 'button' : nothing} tabindex=${action ? 0 : nothing}
           aria-label=${action?.label ?? nothing} aria-haspopup=${action ? 'dialog' : nothing}
           @click=${action?.open} @keydown=${action && (e => this._kbActivate(e, action.open))}>
        ${isTwoLegs ? html`
          <div class="tie-head">
            <span class="tie-head-phase">${headDate}</span>
            <div class="tie-head-legs">
              <span class="leg-pill">F1</span>
              <span class="leg-pill">F2</span>
            </div>
          </div>
        ` : (headDate || statusLabel) ? html`
          <div class="tie-head">
            <span class="tie-head-phase">${headDate}</span>
            ${statusLabel ? html`<span class="tie-head-status">${statusLabel}</span>` : ''}
          </div>
        ` : ''}

        ${renderTeamRow(a, hasLogoA, isAWinner, isBWinner, aSingle, aL1, aL2, aPen)}
        ${renderTeamRow(b, hasLogoB, isBWinner, isAWinner, bSingle, bL1, bL2, bPen)}

        ${hasFoot ? html`
          <div class="tie-foot">
            ${isLive ? html`<span class="live-badge"><span class="dot"></span>${this._t('status.live')}</span>` : ''}
            ${aggregate && anyPlayed ? html`<span class="agg">${this._t('bracket.agg')} ${aggregate}</span>` : ''}
            ${showTiedAgg ? html`<span class="agg tied">${this._t('bracket.tied_agg')}</span>` : ''}
            ${showPendingFoot ? html`<span class="date pending">${this._t('bracket.tbd')}</span>` : ''}
            ${completed && hasMyTeam
              ? (winnerName
                  ? (this._matchesMyTeam(winnerName)
                      ? html`<span class="my-result won">✓ ${this._t('bracket.won')}</span>`
                      : html`<span class="my-result lost">✗ ${this._t('bracket.eliminated')}</span>`)
                  : (hasPenalties
                      ? html`<span class="my-result pending">${this._t('status.pen')} · ${this._t('bracket.result_pending')}</span>`
                      : ''))
              : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  _localizeGroupName(name, totalGroups = 1) {
    return formatGroupLabel(name, (k, v) => this._t(k, v), totalGroups);
  }

  _renderGroups(groups, groupMatches = []) {
    return html`
      <div class="groups-view">
        ${groups.map(g => {
          const groupScoped = groupMatches.filter(m => !m?.group || !g?.name || String(m.group).toLowerCase() === String(g.name).toLowerCase());
          const sorted = sortStandingsRows(g.standings || [], { groupMatches: groupScoped });
          const qualifyCount = sorted.length > 16 ? 8 : sorted.length <= 3 ? 1 : 2;
          return html`
          <div class="group-block">
            <div class="group-title">${this._localizeGroupName(g.name, groups.length)}</div>
            <div class="group-header-row">
              <span class="gh-name"></span>
              <span class="gh-stat">${this._t('mini.p')}</span>
              <span class="gh-stat">${this._t('col.wins')}</span>
              <span class="gh-stat">${this._t('col.draws')}</span>
              <span class="gh-stat">${this._t('col.losses')}</span>
              <span class="gh-stat">${this._t('mini.gd')}</span>
              <span class="gh-pts">${this._t('mini.pts')}</span>
            </div>
            ${sorted.map((row, i) => {
              const isMy = this._matchesMyTeam(row.team_name || row.team);
              const played = row.played ?? row.games_played ?? 0;
              const numGd = Number.isFinite(Number(row.goal_difference)) ? Number(row.goal_difference) : null;
              const gdDisplay = numGd !== null ? (numGd > 0 ? `+${numGd}` : `${numGd}`) : '-';
              const zoneStyle = !isMy && row.zone_color ? `box-shadow: inset 3px 0 0 ${row.zone_color};` : '';
              return html`
              <div @click=${() => this._teamDialog.open(row, g.name)} class="group-row ${isMy ? 'my-team' : ''} ${i < qualifyCount ? 'qualify' : ''}" style="${zoneStyle}">
                <span class="g-rank">${row.rank}</span>
                ${row.team_logo && row.team_logo !== 'N/A'
                  ? html`<img class="g-logo" src="${row.team_logo}" alt="" @error=${e => e.target.style.display='none'}>`
                  : html`<div class="g-logo-ph"></div>`}
                <button class="team-link g-name" type="button" aria-haspopup="dialog">${this._teamLabel(row.team_name || row.team)}</button>
                <span class="g-stat">${played}</span>
                <span class="g-stat">${row.wins ?? 0}</span>
                <span class="g-stat">${row.draws ?? 0}</span>
                <span class="g-stat">${row.losses ?? 0}</span>
                <span class="g-stat g-gd ${numGd !== null ? (numGd > 0 ? 'pos' : numGd < 0 ? 'neg' : '') : ''}">${gdDisplay}</span>
                <span class="g-pts">${row.points ?? row.pts ?? 0}</span>
              </div>
              `;
            })}
          </div>
          `;
        })}
      </div>
    `;
  }

  _renderRoundConnector(outputCount) {
    if (outputCount <= 0) return nothing;
    const inputCount = outputCount * 2;
    const lines = [];
    for (let j = 0; j < outputCount; j++) {
      const yTop = ((2 * j + 0.5) / inputCount) * 100;
      const yBot = ((2 * j + 1.5) / inputCount) * 100;
      const yMid = ((j + 0.5) / outputCount) * 100;
      lines.push(svg`<line x1="0" y1="${yTop}%" x2="50%" y2="${yTop}%" />`);
      lines.push(svg`<line x1="0" y1="${yBot}%" x2="50%" y2="${yBot}%" />`);
      lines.push(svg`<line x1="50%" y1="${yTop}%" x2="50%" y2="${yBot}%" />`);
      lines.push(svg`<line x1="50%" y1="${yMid}%" x2="100%" y2="${yMid}%" />`);
    }
    return html`
      <div class="round-connector" aria-hidden="true">
        <svg preserveAspectRatio="none">
          ${lines}
        </svg>
      </div>
    `;
  }

  _syncRoundNavScroll(idx) {
    const nav = this.shadowRoot?.querySelector('.bracket-round-nav');
    const navBtn = nav?.querySelector(`.round-nav-tab:nth-child(${idx + 1})`);
    if (!nav || !navBtn) return;
    const navLeft = navBtn.offsetLeft - (nav.clientWidth - navBtn.offsetWidth) / 2;
    nav.scrollTo({ left: Math.max(0, navLeft), behavior: 'smooth' });
  }

  _syncBracketLayout(updateSpacer = false) {
    const container = this.shadowRoot?.querySelector('.rounds-container');
    if (!container) return;

    if (typeof ResizeObserver !== 'undefined' && this._observedContainer !== container) {
      this._resizeObserver?.disconnect();
      this._resizeObserver = new ResizeObserver(() => {
        const w = container.clientWidth;
        if (Math.abs(w - (this._lastMeasuredWidth || 0)) > 1) {
          this._syncBracketLayout(true);
        }
      });
      this._resizeObserver.observe(container);
      this._observedContainer = container;
    }

    if (this._compact || container.classList.contains('single-round')) {
      if (container.style.height) container.style.height = '';
      return;
    }

    const cols = [...container.querySelectorAll('.round')];
    if (!cols.length) return;

    const activeIdx = Math.min(this._activeRoundIdx ?? 0, cols.length - 1);
    const styles = getComputedStyle(container);
    const padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
    const gapPerTie = 8;

    let maxRemainingInnerH = 0;
    for (let i = activeIdx; i < cols.length; i++) {
      const ties = [...cols[i].querySelectorAll('.tie')];
      let innerH = 0;
      for (const tie of ties) {
        innerH += tie.getBoundingClientRect().height + gapPerTie;
      }
      if (innerH > maxRemainingInnerH) maxRemainingInnerH = innerH;
    }

    if (maxRemainingInnerH > 0) {
      const targetH = `${Math.ceil(maxRemainingInnerH + padY)}px`;
      if (container.style.height !== targetH) container.style.height = targetH;
    }

    const clientW = container.clientWidth;
    if (updateSpacer || Math.abs(clientW - (this._lastMeasuredWidth || 0)) > 1) {
      this._lastMeasuredWidth = clientW;
      const spacer = container.querySelector('.rounds-end-spacer');
      if (spacer) {
        const prevBasis = parseFloat(spacer.style.flexBasis) || 0;
        const baseContentWidth = container.scrollWidth - prevBasis;
        const lastCol = cols[cols.length - 1];
        const needsScroll = baseContentWidth > clientW + 2;
        const endW = needsScroll && lastCol
          ? Math.max(0, clientW - lastCol.offsetWidth - padX)
          : 0;
        const basis = `${Math.round(endW)}px`;
        if (spacer.style.flexBasis !== basis) spacer.style.flexBasis = basis;
      }
    }
  }

  _scheduleHeightSync() {
    clearTimeout(this._heightSyncTimer);
    this._heightSyncTimer = setTimeout(() => {
      this._syncBracketLayout(false);
    }, 140);
  }

  _onScrollEnd() {
    this._scrollLockTarget = null;
    clearTimeout(this._heightSyncTimer);
    this._syncBracketLayout(false);
  }

  _scrollToRound(idx) {
    this._activeRoundIdx = idx;
    this._scrollLockTarget = idx;
    clearTimeout(this._scrollLockTimer);
    clearTimeout(this._heightSyncTimer);
    this._scrollLockTimer = setTimeout(() => { this._scrollLockTarget = null; }, 550);
    this._syncRoundNavScroll(idx);
    this._syncBracketLayout(false);
    const container = this.shadowRoot?.querySelector('.rounds-container');
    const roundCols = container ? [...container.querySelectorAll('.round')] : [];
    const target = roundCols[idx];
    const firstCol = roundCols[0];
    if (container && target && firstCol) {
      const targetLeft = target.offsetLeft - firstCol.offsetLeft;
      const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
      container.scrollTo({ left: Math.min(targetLeft, maxLeft), behavior: 'smooth' });
    }
  }

  _onRoundsScroll(e) {
    const container = e.target;
    if (!container || this._compact) return;
    const roundCols = [...container.querySelectorAll('.round')];
    if (!roundCols.length) return;
    const baseLeft = roundCols[0].offsetLeft;
    const scrollLeft = container.scrollLeft;

    if (this._scrollLockTarget !== null && this._scrollLockTarget !== undefined) {
      const lockCol = roundCols[this._scrollLockTarget];
      const lockLeft = lockCol ? Math.min(lockCol.offsetLeft - baseLeft, Math.max(0, container.scrollWidth - container.clientWidth)) : 0;
      if (Math.abs(scrollLeft - lockLeft) < 6) {
        this._scrollLockTarget = null;
      } else {
        return;
      }
    }

    let closestIdx = 0;
    let minDiff = Infinity;
    roundCols.forEach((col, idx) => {
      const diff = Math.abs((col.offsetLeft - baseLeft) - scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = idx;
      }
    });
    if (this._activeRoundIdx !== closestIdx) {
      this._activeRoundIdx = closestIdx;
      this._syncRoundNavScroll(closestIdx);
    }
    this._scheduleHeightSync();
  }

  render() {
    this._matchSource = null;
    applySkin(this, this._config);
    if (!this.hass || !this._config) return html``;
    const stateObj = this.hass.states[this._config.entity];
    if (!stateObj) return html`<ha-card class="empty">${this._t('generic.unknown_entity')}: ${this._config.entity}</ha-card>`;

    const matchesEntityId = this._config.matches_entity;
    const calendar = matchesEntityId || stateObj.attributes.rounds?.length
      ? competitionSchedule(this.hass.states, stateObj.attributes, matchesEntityId) : null;
    this._matchSource = calendar?.matches ? calendar : stateObj.attributes;
    const rawScheduleMatches = calendar?.matches || stateObj.attributes.matches || [];
    const unfilteredSchedule = rawScheduleMatches.length
      ? rawScheduleMatches
      : [...(stateObj.attributes.upcoming_matches || []), ...(stateObj.attributes.previous_matches || [])];

    const compContext = stateObj.attributes.competition_name
      || stateObj.attributes.league_name
      || (unfilteredSchedule[0]?.league_name && unfilteredSchedule[0].league_name !== 'N/A' ? unfilteredSchedule[0].league_name : '')
      || this._config.category
      || this._config.competition
      || this._config.entity;
    // Calendar coverage (start_date/end_date) can be shorter than the season.
    const seasonContext = extractSeasonContext({
      ...stateObj.attributes,
      league_info: stateObj.attributes.league_info?.length ? stateObj.attributes.league_info
        : calendar?.league_info?.filter(l =>
          String(l.name).trim().toLowerCase() === String(compContext).trim().toLowerCase()),
    }, {
      filterCompetition: this._config.filter_competition,
      competition: this._config.category || this._config.competition || compContext,
      season: this._config.season || stateObj.attributes.season,
    });
    const scheduleMatches = filterItemsByContext(unfilteredSchedule, seasonContext);
    const hasSchedule = scheduleMatches.length > 0;
    const knockoutMatches = scheduleMatches.filter(m => !isGroupPhaseMatch(m));

    const rawRounds = extractRawBracketRounds(stateObj.attributes, scheduleMatches, {
      filterCompetition: this._config.filter_competition,
      competition: this._config.category || this._config.competition || compContext,
      seasonContext,
    });
    const rounds = sortBracketRounds(rawRounds, {
      matches: knockoutMatches,
      competition: compContext,
      seasonContext,
    });
    const { mainRounds, parallelRounds, placementRounds } = splitBracketTracks(rounds);
    const trackRounds = [...mainRounds, ...placementRounds];
    const activeRound = Math.min(this._activeRoundIdx ?? 0, Math.max(0, trackRounds.length - 1));

    const groupsEntityId = this._config.groups_entity;
    const groupsStateObj = groupsEntityId ? this.hass.states[groupsEntityId] : null;
    const groupSource = groupsStateObj?.attributes?.standings_groups ? groupsStateObj.attributes : stateObj.attributes;
    const rawGroups = groupSource.standings_groups || [];
    this._teamDialog.bind(groupSource, this._matchSource, rawGroups.length ? scheduleMatches : []);
    const groupsData = rawGroups.filter(g => g.standings?.length);
    const hasGroups = groupsData.length > 0;

    if (rounds.length === 0 && !hasGroups && !hasSchedule) {
      return renderSyncStatusOrEmpty(stateObj.attributes, (k) => this._t(k), () => html`
        <ha-card class="empty">
          <div class="hero-bg"></div>
          <div class="empty-state">
            <div class="empty-icon">🏆</div>
            <div class="empty-title">${this._t('bracket.empty.title')}</div>
            <div class="empty-sub">${this._t('bracket.empty.sub')}</div>
          </div>
        </ha-card>
      `);
    }

    const effectiveTab = this._userSelectedTab
      ? this._activeTab
      : (rounds.length > 0 || knockoutMatches.length < scheduleMatches.length ? 'bracket' : hasGroups ? 'groups' : hasSchedule ? 'schedule' : 'bracket');
    if (this._activeTab !== effectiveTab && !this._userSelectedTab) {
      this._activeTab = effectiveTab;
    }

    return html`
      <ha-card class="${this._compact ? 'compact' : ''}">
        <div class="hero-bg"></div>

        ${this._renderMyNextMatch(effectiveTab === 'bracket' ? knockoutMatches : scheduleMatches, rounds)}

        ${(hasGroups || hasSchedule) ? html`
          <div class="bracket-tabs" role="tablist">
            <span class="bracket-tab ${effectiveTab === 'bracket' ? 'active' : ''}"
                  role="tab" tabindex="0" aria-selected="${effectiveTab === 'bracket'}"
                  @click=${() => { this._userSelectedTab = true; this._activeTab = 'bracket'; }}
                  @keydown=${e => this._kbActivate(e, () => { this._userSelectedTab = true; this._activeTab = 'bracket'; })}>
              🏆 ${this._t('bracket.tab_bracket')}
            </span>
            ${hasGroups ? html`
              <span class="bracket-tab ${effectiveTab === 'groups' ? 'active' : ''}"
                    role="tab" tabindex="0" aria-selected="${effectiveTab === 'groups'}"
                    @click=${() => { this._userSelectedTab = true; this._activeTab = 'groups'; }}
                    @keydown=${e => this._kbActivate(e, () => { this._userSelectedTab = true; this._activeTab = 'groups'; })}>
                📊 ${groupsData.length <= 1 ? this._t('card.standings') : this._t('bracket.tab_groups')}
              </span>
            ` : ''}
            ${hasSchedule ? html`
              <span class="bracket-tab ${effectiveTab === 'schedule' ? 'active' : ''}"
                    role="tab" tabindex="0" aria-selected="${effectiveTab === 'schedule'}"
                    @click=${() => { this._userSelectedTab = true; this._activeTab = 'schedule'; }}
                    @keydown=${e => this._kbActivate(e, () => { this._userSelectedTab = true; this._activeTab = 'schedule'; })}>
                📅 ${this._t('bracket.tab_schedule')}
              </span>
            ` : ''}
          </div>
        ` : ''}

        ${effectiveTab === 'groups' && hasGroups
          ? this._renderGroups(groupsData, scheduleMatches)
          : effectiveTab === 'schedule' && hasSchedule
            ? this._renderSchedule(scheduleMatches)
            : rounds.length === 0
              ? html`
                <div class="empty-state">
                  <div class="empty-icon">🏆</div>
                  <div class="empty-title">${this._t('bracket.empty.title')}</div>
                  <div class="empty-sub">${this._t('bracket.empty.sub')}</div>
                </div>
              `
                : html`
                  ${trackRounds.length > 1 && !this._compact ? html`
                    <div class="bracket-round-nav" role="tablist">
                      ${trackRounds.map((round, idx) => {
                        const isActive = activeRound === idx;
                        return html`
                          <button
                            class="round-nav-tab ${isActive ? 'active' : ''}"
                            role="tab"
                            aria-selected="${isActive ? 'true' : 'false'}"
                            @click=${() => this._scrollToRound(idx)}
                          >
                            ${this._roundLabel(round)}
                          </button>
                        `;
                      })}
                    </div>
                  ` : ''}
                  ${trackRounds.length > 0 ? html`
                    <div class="rounds-container ${this._compact ? 'compact' : ''} ${trackRounds.length === 1 ? 'single-round' : ''}"
                         @scroll=${(e) => this._onRoundsScroll(e)}
                         @scrollend=${() => this._onScrollEnd()}>
                      ${trackRounds.map((round, idx) => {
                        const nextRound = trackRounds[idx + 1];
                        const hasConnector = !this._compact && shouldConnectRounds(round, nextRound);
                        return html`
                        <div id="round-col-${idx}" class="round">
                          ${this._compact || trackRounds.length <= 1 ? html`
                            <div class="round-col-header">
                              <span class="round-col-name">${this._roundLabel(round)}</span>
                            </div>
                          ` : ''}
                          <div class="round-ties"
                               style="${this._compact ? 'display:grid;grid-template-columns:1fr 1fr;gap:8px;' : ''}">
                            ${round.ties.length
                              ? round.ties.map(tie => this._renderTie(tie))
                              : html`<div class="tie tbd-placeholder"><span class="date pending">${this._t('bracket.tbd')}</span></div>`}
                          </div>
                        </div>
                        ${hasConnector ? this._renderRoundConnector(nextRound.ties.length) : ''}
                      `;})}
                      ${!this._compact && trackRounds.length > 1 ? html`<div class="rounds-end-spacer" aria-hidden="true"></div>` : ''}
                    </div>
                  ` : ''}
                  ${parallelRounds.length > 0 ? html`
                    <div class="parallel-track-section">
                      <div class="parallel-track-header">${this._t('bracket.track_playoffs')}</div>
                      ${parallelRounds.map(round => {
                        const divGroups = groupParallelRoundByDivision(round);
                        const hasMultipleDivs = divGroups.length > 1 || (divGroups.length === 1 && divGroups[0].division);
                        return html`
                          <div class="parallel-round-block">
                            <div class="parallel-round-title">${this._roundLabel(round)}</div>
                            ${divGroups.map(dg => html`
                              ${hasMultipleDivs && dg.division ? html`
                                <div class="parallel-division-label">${this._t('bracket.division', { div: dg.division })}</div>
                              ` : ''}
                              <div class="parallel-ties-grid">
                                ${dg.ties.map(tie => this._renderTie(tie))}
                              </div>
                            `)}
                          </div>
                        `;
                      })}
                    </div>
                  ` : ''}
                `
        }
      </ha-card>
    `;
  }

  static get styles() {
    return [skinStyles, standingRowStyles, soccerCardShellStyles, css`
      :host {
        --cl-green: #10b981;
        --cl-gold: #fbbf24;
        --cl-card-2: rgba(255,255,255,0.05);
        --cl-divider: rgba(255,255,255,0.08);
        --cl-glass-border: rgba(255,255,255,0.08);
      }
      ha-card {
        position: relative;
        overflow: clip;
        overflow-anchor: none;
        border-radius: 20px;
        padding: 0;
        box-shadow: 0 4px 24px rgba(0,0,0,0.15);
        background: var(--cl-bg);
        color: var(--cl-text);
      }
      ha-card.empty {
        padding: 24px;
        text-align: center;
        color: var(--cl-text-2);
      }
      .empty-state {
        display: flex; flex-direction: column;
        align-items: center; gap: 8px;
        padding: 24px;
      }
      .empty-icon { font-size: 38px; opacity: 0.4; }
      .empty-title { font-weight: 800; color: var(--cl-text); }
      .empty-sub { font-size: 12px; color: var(--cl-text-2); }

      .hero-bg {
        position: absolute; inset: 0; z-index: 0;
        background:
          radial-gradient(ellipse at 0% 0%, rgba(var(--cl-accent-rgb),0.10), transparent 50%),
          radial-gradient(ellipse at 100% 100%, rgba(251,191,36,0.10), transparent 50%);
        pointer-events: none;
      }


      .bracket-round-nav {
        display: flex;
        align-items: center;
        gap: 18px;
        padding: 6px 16px 0 16px;
        overflow-x: auto;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        border-bottom: 1px solid var(--cl-divider);
        position: sticky;
        top: 0;
        z-index: 10;
        background: var(--cl-bg);
      }
      .bracket-round-nav::-webkit-scrollbar {
        display: none;
      }
      .round-nav-tab {
        background: none;
        border: none;
        border-bottom: 2px solid transparent;
        padding: 8px 4px 10px 4px;
        font-size: 13px;
        font-weight: 600;
        color: var(--cl-text-2);
        cursor: pointer;
        white-space: nowrap;
        transition: color 0.15s ease, border-color 0.15s ease;
        outline: none;
      }
      .round-nav-tab:hover {
        color: var(--cl-text);
      }
      .round-nav-tab.active {
        color: var(--cl-accent);
        border-bottom-color: var(--cl-accent);
        font-weight: 700;
      }
      :host([data-appearance="dark"]) .round-nav-tab.active {
        color: #8ab4f8;
        border-bottom-color: #8ab4f8;
      }
      .round-nav-tab:focus-visible {
        outline: 2px solid var(--cl-accent);
        outline-offset: -2px;
        border-radius: 6px;
      }

      .rounds-container {
        position: relative; z-index: 1;
        display: flex;
        align-items: stretch;
        gap: 0;
        padding: 10px 12px 14px 12px;
        box-sizing: border-box;
        overflow-x: auto;
        overflow-y: hidden;
        overflow-anchor: none;
        overscroll-behavior-x: contain;
        scroll-snap-type: x proximity;
        touch-action: pan-x pan-y;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        transition: height 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .rounds-container::-webkit-scrollbar {
        display: none;
      }
      @media (pointer: fine) {
        .rounds-container { scrollbar-width: thin; }
        .rounds-container::-webkit-scrollbar { display: block; height: 4px; }
        .rounds-container::-webkit-scrollbar-thumb {
          background: var(--cl-divider);
          border-radius: 2px;
        }
      }
      .round {
        flex: 0 0 212px;
        min-width: 212px;
        max-width: 232px;
        scroll-snap-align: start;
        display: flex; flex-direction: column;
        gap: 8px;
      }
      .round + .round {
        margin-left: 12px;
      }
      .rounds-end-spacer {
        flex: 0 0 0px;
        height: 1px;
        pointer-events: none;
      }
      .rounds-container.single-round {
        overflow-x: visible;
        overflow-y: visible;
      }
      .rounds-container.single-round .round {
        flex: 1 1 100%;
        min-width: 0;
        max-width: none;
      }
      .rounds-container.single-round .round-ties {
        justify-content: flex-start;
        gap: 8px;
        min-height: 0;
      }
      .round-col-header {
        padding: 4px 6px;
        text-align: center;
      }
      .round-col-name {
        font-size: 11px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: var(--cl-accent);
      }
      .round-ties {
        display: flex; flex-direction: column;
        gap: 0;
        justify-content: space-around;
        justify-content: safe space-around;
        flex: 1;
        min-height: 100%;
      }
      .round-connector {
        flex: 0 0 18px;
        min-width: 18px;
        display: flex;
        align-items: stretch;
      }
      .round-connector svg {
        width: 100%;
        height: 100%;
        stroke: var(--cl-bar-separator, var(--cl-glass-border));
        stroke-width: 1.5;
        fill: none;
      }

      .tie {
        background: var(--cl-card-2);
        border: 1px solid var(--cl-glass-border);
        border-radius: 12px;
        padding: 6px 10px;
        transition: border-color 0.2s ease, transform 0.2s ease;
        position: relative;
      }
      [aria-haspopup="dialog"] { cursor: pointer; }
      [aria-haspopup="dialog"]:focus-visible {
        outline: 2px solid var(--cl-accent);
        outline-offset: -2px;
      }
      .tie[role="button"]:hover {
        border-color: var(--cl-accent);
        transform: translateY(-1px);
      }
      .tie.live {
        border-color: var(--cl-live);
        box-shadow: 0 0 0 1px var(--cl-live), 0 0 12px var(--cl-live-glow);
      }
      .tie.done {
        border-color: var(--cl-glass-border);
      }

      .tie-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 4px;
        padding-bottom: 2px;
      }
      .tie-head-phase, .tie-head-date {
        font-size: 10px;
        font-weight: 600;
        color: var(--cl-text-2);
        opacity: 0.85;
        letter-spacing: 0.02em;
      }
      .tie-head-status {
        font-size: 9px;
        font-weight: 700;
        color: var(--cl-text-2);
        padding: 1px 5px;
        border-radius: 4px;
        background: var(--cl-chip-bg, rgba(127, 127, 127, 0.12));
        border: 1px solid var(--cl-divider);
      }
      .tie-head-legs {
        display: flex;
        gap: 4px;
        margin-left: auto;
        padding-right: 14px;
      }
      .leg-pill {
        font-size: 8px;
        font-weight: 700;
        color: var(--cl-text-2);
        background: var(--cl-chip-bg, rgba(127, 127, 127, 0.12));
        border: 1px solid var(--cl-divider);
        padding: 1px 4px;
        border-radius: 4px;
        min-width: 18px;
        text-align: center;
      }
      .team-brand {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        overflow: hidden;
      }
      .tlogo-ph {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: var(--cl-chip-bg, rgba(127, 127, 127, 0.14));
        flex-shrink: 0;
      }
      .winner-arrow {
        font-size: 8px;
        color: var(--cl-text-2);
        width: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .winner-arrow-spacer {
        width: 10px;
        display: inline-block;
      }

      .tie-row {
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: center;
        gap: 6px;
        padding: 3px 0;
      }
      .tie-row + .tie-row {
        border-top: 1px solid var(--cl-divider);
      }
      .tie-row img {
        width: 18px; height: 18px;
        object-fit: contain;
        flex-shrink: 0;
      }
      .tie-row .tname {
        font-size: 12px;
        font-weight: 600;
        color: var(--cl-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        letter-spacing: -0.01em;
      }
      .tie-row.winner .tname { font-weight: 700; }
      .tie-row.loser .tname { color: var(--cl-text-2); }
      .tie-row.loser img { opacity: 0.55; }

      .legs {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .leg {
        min-width: 18px;
        text-align: center;
        font-size: 12px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        padding: 1px 4px;
        border-radius: 4px;
        background: rgba(127, 127, 127, 0.12);
        color: var(--cl-text);
      }
      .tie-row.winner .leg {
        color: var(--cl-green);
        font-weight: 800;
      }
      .tie-row.loser .leg {
        opacity: 0.55;
      }

      .tie-foot {
        margin-top: 4px;
        padding-top: 4px;
        border-top: 1px dashed var(--cl-divider);
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
      }
      .agg {
        font-size: 10px;
        font-weight: 500;
        color: var(--cl-text-2);
      }
      .agg.tied {
        color: var(--cl-gold);
      }
      .date {
        font-size: 10px;
        font-weight: 700;
        color: var(--cl-text-2);
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }
      .date.pending {
        color: var(--cl-accent);
      }
      .my-result {
        font-size: 9px; font-weight: 800; text-transform: uppercase;
        letter-spacing: 0.08em; padding: 2px 7px; border-radius: 6px;
      }
      .my-result.won { color: var(--cl-green); background: rgba(16,185,129,0.12); }
      .my-result.lost { color: var(--cl-live); background: rgba(239,68,68,0.08); }
      .my-result.pending { color: var(--cl-text-2); background: rgba(127,127,127,0.14); }
      .tie.tbd-placeholder { display: flex; align-items: center; justify-content: center; min-height: 62px; border-style: dashed; }
      .parallel-track-section {
        position: relative; z-index: 1;
        margin: 0 12px 14px;
        padding-top: 12px;
        border-top: 1px dashed var(--cl-divider);
      }
      .parallel-track-header {
        font-size: 10px; font-weight: 800; text-transform: uppercase;
        letter-spacing: 0.1em; color: var(--cl-text-2);
        margin-bottom: 8px;
      }
      .parallel-round-block { margin-bottom: 10px; }
      .parallel-round-title {
        font-size: 11px; font-weight: 700; color: var(--cl-accent);
        margin-bottom: 6px;
      }
      .parallel-division-label {
        font-size: 10px; font-weight: 700; text-transform: uppercase;
        letter-spacing: 0.06em; color: var(--cl-text-2);
        margin: 6px 0 4px;
      }
      .parallel-ties-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
        gap: 8px;
      }
      .live-badge {
        display: inline-flex; align-items: center; gap: 5px;
        background: linear-gradient(135deg, var(--cl-live), #f97316);
        color: white;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .live-badge .dot {
        width: 5px; height: 5px;
        border-radius: 50%;
        background: white;
        animation: dot-pulse 1.2s ease-in-out infinite;
      }
      @keyframes dot-pulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.3; transform: scale(0.7); }
      }

      /* Team highlight */
      .tie.my-team { border-color: var(--cl-green) !important; box-shadow: 0 0 16px rgba(16,185,129,0.25); }
      .tie.other-team { opacity: 0.68; }

      /* Keyboard focus ring for interactive (non-button) elements */
      .sched-chip:focus-visible,
      .bracket-tab:focus-visible,
      .round-name:focus-visible {
        outline: 2px solid var(--cl-accent); outline-offset: 2px; border-radius: 8px;
      }

      /* Tab bar */
      .bracket-tabs {
        position: relative; z-index: 1;
        display: flex; gap: 6px; padding: 12px 16px 10px;
      }
      .my-next-banner + .bracket-tabs {
        padding-top: 0;
      }
      .bracket-tab {
        font-size: 11px; font-weight: 700; padding: 5px 14px; border-radius: 99px;
        cursor: pointer; white-space: nowrap;
        border: 1px solid var(--cl-divider); background: var(--cl-surface); color: var(--cl-text-2);
        transition: background 0.15s;
        user-select: none;
      }
      .bracket-tab.active { background: var(--cl-accent); border-color: var(--cl-accent); color: #fff; }

      /* Groups view */
      .groups-view {
        position: relative; z-index: 1;
        padding: 0 14px 18px;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 12px;
      }
      .group-block {
        background: var(--cl-card-2);
        border: 1px solid var(--cl-glass-border);
        border-radius: 12px;
        overflow: hidden;
      }
      .group-title {
        font-size: 10px; font-weight: 800; text-transform: uppercase;
        letter-spacing: 0.12em; color: var(--cl-accent);
        padding: 7px 10px;
        background: rgba(var(--cl-accent-rgb),0.08);
        border-bottom: 1px solid var(--cl-divider);
      }
      .group-header-row {
        display: grid;
        grid-template-columns: 20px 20px 1fr repeat(5, 26px) 28px;
        align-items: center;
        gap: 2px;
        padding: 4px 8px 3px;
        border-bottom: 1px solid var(--cl-divider);
      }
      .gh-name { grid-column: span 3; }
      .gh-stat, .gh-pts {
        font-size: 9px; font-weight: 700; color: var(--cl-text-2);
        text-align: center; text-transform: uppercase;
      }
      .gh-pts { color: var(--cl-accent); }
      .group-row {
        display: grid;
        grid-template-columns: 20px 20px 1fr repeat(5, 26px) 28px;
        align-items: center;
        gap: 2px;
        padding: 5px 8px;
        border-bottom: 1px solid var(--cl-divider);
        transition: background 0.15s;
      }
      .group-row:last-child { border-bottom: none; }
      .group-row.qualify { background: rgba(var(--cl-accent-rgb),0.04); }
      .group-row.my-team {
        background: rgba(16,185,129,0.08);
        border-left: 2px solid var(--cl-green);
      }
      .g-rank { font-size: 10px; font-weight: 700; color: var(--cl-text-2); text-align: center; }
      .g-logo { width: 18px; height: 18px; object-fit: contain; display: block; }
      .g-logo-ph { width: 18px; height: 18px; border-radius: 50%; background: var(--cl-card-2); }
      .g-name { font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .group-row.my-team .g-name { font-weight: 800; color: var(--cl-green); }
      .g-stat { font-size: 11px; font-weight: 600; color: var(--cl-text-2); text-align: center; font-variant-numeric: tabular-nums; }
      .g-gd.pos { color: var(--cl-green); }
      .g-gd.neg { color: var(--cl-live); }
      .g-pts { font-size: 12px; font-weight: 800; color: var(--cl-text); text-align: center; font-variant-numeric: tabular-nums; }
      .group-row.my-team .g-pts { color: var(--cl-green); }

      /* ============== SCHEDULE TAB ============== */
      .sched-view { padding: 8px 16px 16px; }
      .sched-empty { padding: 32px; text-align: center; color: var(--cl-text-2); font-size: 13px; }
      .sched-day { margin-bottom: 16px; }
      .sched-day-label {
        font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em;
        color: var(--cl-accent); padding: 4px 8px; margin-bottom: 6px;
        background: rgba(var(--cl-accent-rgb),0.10); border-radius: 6px; display: inline-block;
      }
      .sched-matches { display: flex; flex-direction: column; gap: 4px; }
      .sched-match {
        display: grid; grid-template-columns: 1fr auto 1fr;
        align-items: center; gap: 8px;
        background: var(--cl-card-2); border-radius: 8px; padding: 7px 10px;
        border: 1px solid var(--cl-glass-border);
      }
      .sched-match.live { border-color: var(--cl-live); box-shadow: 0 0 12px var(--cl-live-glow); }
      .sched-match.my-team { border-color: var(--cl-green); }
      .sched-team {
        display: flex; align-items: center; gap: 6px;
        overflow: hidden;
      }
      .sched-team.away { justify-content: flex-end; text-align: right; flex-direction: row-reverse; }
      .sched-logo { width: 20px; height: 20px; object-fit: contain; flex-shrink: 0; }
      .sched-name { font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sched-score {
        display: flex; align-items: center; gap: 4px; justify-content: center;
        font-size: 13px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums;
        min-width: 56px; text-align: center;
      }
      .sched-match.live .sched-score { color: var(--cl-live); }
      .sched-clock { font-size: 9px; font-weight: 700; color: var(--cl-text-2); opacity: 0.8; }
      .sched-score .dot {
        width: 7px; height: 7px; border-radius: 50%; background: var(--cl-live); flex-shrink: 0;
        animation: pulse 1.2s ease-in-out infinite;
      }

      /* Compact mode (vertical, stacked rounds) */
      .rounds-container.compact {
        flex-direction: column;
        overflow-x: visible;
        overflow-y: visible;
        gap: 14px;
        transition: none;
      }
      .rounds-container.compact .round {
        flex: none;
        min-width: 0;
        max-width: none;
      }
      .rounds-container.compact .round + .round {
        margin-left: 0;
      }
      .rounds-container.compact .round-ties {
        justify-content: flex-start;
        gap: 8px;
        min-height: 0;
      }

      @media (max-width: 600px) {
        ha-card .rounds-container:not(.compact) {
          padding: 10px 12px 14px 12px;
          gap: 0;
        }
        ha-card .rounds-container:not(.compact) .round {
          flex: 0 0 212px;
          min-width: 212px;
          max-width: 232px;
          scroll-snap-align: start;
        }
      }

      /* Schedule filter chips */
      .sched-filters {
        display: flex; gap: 8px; padding: 0 0 12px; flex-wrap: wrap;
      }
      .sched-chip {
        font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 20px;
        cursor: pointer; user-select: none; transition: background 0.15s, color 0.15s;
        background: rgba(var(--cl-accent-rgb),0.10); color: var(--cl-accent);
        border: 1px solid rgba(var(--cl-accent-rgb),0.2);
      }
      .sched-chip.active {
        background: var(--cl-accent); color: #fff; border-color: transparent;
      }
      .sched-chip:hover:not(.active) { background: rgba(var(--cl-accent-rgb),0.20); }
      .sched-chip.empty { opacity: 0.45; }

      /* My next match banner */
      .my-next-banner {
        position: relative; z-index: 1;
        margin: 12px 14px 12px;
        padding: 10px 14px;
        background: rgba(var(--cl-accent-rgb),0.07);
        border: 1px solid rgba(var(--cl-accent-rgb),0.18);
        border-radius: 12px;
      }
      .my-next-banner.live {
        background: rgba(239,68,68,0.07);
        border-color: rgba(239,68,68,0.25);
      }
      .mnb-teams {
        display: flex; align-items: center; gap: 8px;
      }
      .mnb-logo { width: 22px; height: 22px; object-fit: contain; flex-shrink: 0; }
      .mnb-name { font-size: 13px; font-weight: 700; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .mnb-name.away { text-align: right; }
      .mnb-vs { font-size: 11px; font-weight: 600; color: var(--cl-text-2); padding: 0 2px; flex-shrink: 0; }
      .mnb-score { font-size: 17px; font-weight: 900; color: var(--cl-live); font-variant-numeric: tabular-nums; padding: 0 4px; flex-shrink: 0; }
      .mnb-meta { display: flex; align-items: center; gap: 8px; margin-top: 6px; flex-wrap: wrap; }
      .mnb-round-tag {
        font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em;
        color: var(--cl-accent); background: rgba(var(--cl-accent-rgb),0.12);
        padding: 2px 7px; border-radius: 6px;
      }
      .mnb-date { font-size: 11px; font-weight: 600; color: var(--cl-text-2); }
      .mnb-countdown { font-size: 12px; font-weight: 800; color: var(--cl-accent); }
      .mnb-venue { font-size: 10px; color: var(--cl-text-2); opacity: 0.65; }

      /* Schedule round chip in day header */
      .sched-day-label { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; flex-wrap: wrap; }
      .sched-comp-logo { width: 14px; height: 14px; object-fit: contain; opacity: 0.85; flex-shrink: 0; }
      .sched-round-chip {
        font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em;
        color: var(--cl-accent); background: rgba(var(--cl-accent-rgb),0.12);
        padding: 2px 7px; border-radius: 6px; flex-shrink: 0;
      }

      .chip-count {
        display: inline-flex; align-items: center; justify-content: center;
        font-size: 9px; font-weight: 800; padding: 1px 5px;
        background: rgba(0,0,0,0.18); border-radius: 10px; margin-left: 4px;
      }
      .sched-chip.active .chip-count { background: rgba(255,255,255,0.30); }
    `];
  }
}

if (!customElements.get("soccer-live-bracket")) {
  customElements.define("soccer-live-bracket", SoccerLiveBracketCard);
}
