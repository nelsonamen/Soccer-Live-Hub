import { LitElement, html, svg, css, nothing } from "lit";
import { t, resolveLang, parseMatchDate } from "../../i18n.js";
import { skinStyles, applySkin } from "../../skins.js";
import { soccerCardShellStyles } from "../card-shell.js";
import { renderSyncStatusOrEmpty } from '../card-error.js';
import { scoreText } from '../shared-score.js';
import { matchTimestamp } from '../shared-match-order.js';
import { sortStandingsRows, competitionSchedule } from '../shared-standing.js';
import {
  teamMatchesName,
  sameTeamRef,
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
  static get properties() {
    return {
      hass: {},
      _config: {},
      _compact: { type: Boolean },
      _cardStyle: { type: String },
      _treeShowPlayoffs: { type: Boolean },
      _myTeam: { type: String },
      _activeTab: { type: String },
      _matchesEntity: { type: String },
      _collapsedRounds: { type: Object },
      _expandedRounds: { type: Object },
      _schedFilter: { type: String },
      _activeRoundIdx: { type: Number },
    };
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    clearTimeout(this._scrollLockTimer);
    clearTimeout(this._heightSyncTimer);
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._observedContainer = null;
  }

  setConfig(config) {
    if (!config.entity) throw new Error("Entity required");
    const sameEntity = this._config?.entity === config.entity;
    const sameStyle = (this._config?.style === 'tree') === (config.style === 'tree');
    this._config = config;
    applySkin(this, config);
    this._compact = config.compact === true;
    this._cardStyle = config.style === 'tree' ? 'tree' : 'list';
    this._treeShowPlayoffs = config.tree_show_playoffs === true;
    this._myTeam = config.my_team || '';
    this._matchesEntity = config.matches_entity || '';
    if (!sameEntity || !sameStyle) {
      this._activeTab = 'bracket';
      this._userSelectedTab = false;
      this._activeRoundIdx = 0;
      this._lastMeasuredWidth = 0;
      this._collapsedRounds = new Set();
      this._expandedRounds = new Set();
      this._schedFilter = 'auto';
    }
  }

  updated(changedProps) {
    super.updated?.(changedProps);
    if (changedProps.has('_activeTab') && this._activeTab === 'schedule') {
      this._scrollScheduleAfterRender();
    }
    if (changedProps.has('_config') || changedProps.has('hass') || changedProps.has('_compact') || changedProps.has('_cardStyle') || changedProps.has('_activeTab')) {
      requestAnimationFrame(() => this._syncBracketLayout(true));
    }
  }

  _scrollScheduleAfterRender() {
    requestAnimationFrame(() => {
      const tz = this.hass?.config?.time_zone;
      let target = null;
      if (this._schedScrollToDate) {
        target = this.shadowRoot?.querySelector(`.sched-day[data-date="${this._schedScrollToDate}"]`);
        this._schedScrollToDate = null;
      }
      if (!target) {
        const todayKey = new Date().toLocaleDateString('en-CA', tz ? { timeZone: tz } : {});
        const days = [...(this.shadowRoot?.querySelectorAll('.sched-day[data-date]') || [])];
        target = days.find(d => d.dataset.date === todayKey) || days.find(d => d.dataset.date > todayKey) || null;
      }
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

  _localizeRoundName(round) {
    if (!round) return '';
    const rawName = typeof round === 'string' ? round : (round.name || '');
    const info = resolveRoundInfo(rawName);
    if (info.key) return this._t(info.key, info.vars);
    return info.fallback;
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

  _getBracketSide(earlyRounds, qfSplit, sfSplit) {
    if (!this._myTeam) return null;
    for (const tie of sfSplit.left) { if (this._tieHasMyTeam(tie)) return 'left'; }
    for (const tie of sfSplit.right) { if (this._tieHasMyTeam(tie)) return 'right'; }
    for (const tie of qfSplit.left) { if (this._tieHasMyTeam(tie)) return 'left'; }
    for (const tie of qfSplit.right) { if (this._tieHasMyTeam(tie)) return 'right'; }
    for (const round of earlyRounds) {
      const ties = round.ties || [];
      const mid = Math.ceil(ties.length / 2);
      for (let i = 0; i < ties.length; i++) {
        if (this._tieHasMyTeam(ties[i])) return i < mid ? 'left' : 'right';
      }
    }
    return null;
  }

  _isCollapsed(round) {
    const allDone = round.ties.length > 0 && round.ties.every(t => t.completed);
    if (allDone) return !this._expandedRounds.has(round.name);
    return this._collapsedRounds.has(round.name);
  }

  _toggleRound(round) {
    const allDone = round.ties.length > 0 && round.ties.every(t => t.completed);
    if (allDone) {
      const s = new Set(this._expandedRounds);
      if (s.has(round.name)) s.delete(round.name); else s.add(round.name);
      this._expandedRounds = s;
    } else {
      const s = new Set(this._collapsedRounds);
      if (s.has(round.name)) s.delete(round.name); else s.add(round.name);
      this._collapsedRounds = s;
    }
  }

  // Keyboard activation for non-button clickable elements (Enter/Space).
  _kbActivate(e, fn) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
  }

  _roundProgress(round) {
    const total = round.ties.length;
    if (!total) return null;
    const done = round.ties.filter(t => t.completed).length;
    const live = round.ties.filter(t =>
      (t.single && t.single.state === 'in') ||
      (t.leg1 && t.leg1.state === 'in') ||
      (t.leg2 && t.leg2.state === 'in')
    ).length;
    return { total, done, live };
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
    return html`
      <div class="my-next-banner ${isLive ? 'live' : ''}">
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
          const dayLogo = ms[0].league_logo && ms.every(m => m.league_logo === ms[0].league_logo) ? ms[0].league_logo : null;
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
                return html`
                  <div class="sched-match ${isLive ? 'live' : ''} ${isDone ? 'done' : ''} ${matchMyTeam && this._myTeam ? 'my-team' : ''}">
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
    return { entity: "sensor.soccer_live_bracket", compact: false, style: 'list' };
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

    return html`
      <div class="tie ${isLive ? 'live' : ''} ${completed ? 'done' : ''} ${hasMyTeam === true ? 'my-team' : ''} ${hasMyTeam === false ? 'other-team' : ''}">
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

  _aggregateFor(tie, side) {
    const outcome = resolveTieOutcome(tie);
    if (!outcome.isTwoLegs) return side === 'a' ? outcome.aSingle : outcome.bSingle;
    const v1 = side === 'a' ? outcome.aL1 : outcome.bL1;
    const v2 = side === 'a' ? outcome.aL2 : outcome.bL2;
    if (v1 === null && v2 === null) return null;
    return (v1 ?? 0) + (v2 ?? 0);
  }

  _renderMiniTie(tie) {
    const a = tie.team_a || {};
    const b = tie.team_b || {};
    const outcome = resolveTieOutcome(tie);
    const aAgg = this._aggregateFor(tie, 'a');
    const bAgg = this._aggregateFor(tie, 'b');
    const isAW = outcome.winnerSide === 'a';
    const isBW = outcome.winnerSide === 'b';
    const isLive = outcome.isLive;
    const liveLeg = (tie.leg1?.state === 'in' ? tie.leg1 : null) ||
                   (tie.leg2?.state === 'in' ? tie.leg2 : null) ||
                   (tie.single?.state === 'in' ? tie.single : null);
    const liveClock = liveLeg?.clock || '';
    const isPending = outcome.isPending;
    const cleanStr = (v) => (v && v !== 'N/A' && v !== 'Unknown' ? v : '');
    const abbrA = cleanStr(a.abbrev) || (cleanStr(a.name) ? this._teamLabel(a.name).substring(0, 3).toUpperCase() : this._t('bracket.tbd'));
    const abbrB = cleanStr(b.abbrev) || (cleanStr(b.name) ? this._teamLabel(b.name).substring(0, 3).toUpperCase() : this._t('bracket.tbd'));

    const hasMyTeam = this._myTeam ? this._tieHasMyTeam(tie) : null;
    const tieDate = this._matchDate(tie.leg1) || this._matchDate(tie.leg2) || this._matchDate(tie.single) || tie.first_leg_date || null;
    const canNavSched = !!(this._matchesEntity && tieDate);
    return html`
      <div class="mini-tie ${isLive ? 'live' : ''} ${outcome.completed ? 'done' : ''} ${isPending ? 'pending' : ''} ${hasMyTeam === true ? 'my-team' : ''} ${hasMyTeam === false ? 'other-team' : ''} ${canNavSched ? 'sched-link' : ''}"
        role="${canNavSched ? 'button' : nothing}" tabindex="${canNavSched ? '0' : nothing}"
        aria-label="${canNavSched ? this._t('bracket.view_schedule') : nothing}"
        @click=${canNavSched ? () => {
          this._schedScrollToDate = this._dateKey(tieDate);
          this._schedFilter = 'all';
          this._activeTab = 'schedule';
        } : null}
        @keydown=${canNavSched ? e => this._kbActivate(e, () => {
          this._schedScrollToDate = this._dateKey(tieDate);
          this._schedFilter = 'all';
          this._activeTab = 'schedule';
        }) : null}>
        <div class="mini-team ${isAW ? 'winner' : ''} ${isBW ? 'loser' : ''}">
          ${a.logo && a.logo !== 'N/A' ? html`<img src="${a.logo}" alt="${this._teamLabel(a.name)}" />` : html`<div class="logo-ph"></div>`}
          <span class="abbr" data-slot=${a.drawLabel != null ? '' : nothing}>${a.drawLabel != null ? this._slotLabel(a.drawLabel) : abbrA}</span>
          <span class="agg-num">${aAgg !== null ? aAgg : '-'}</span>
        </div>
        <div class="mini-team ${isBW ? 'winner' : ''} ${isAW ? 'loser' : ''}">
          ${b.logo && b.logo !== 'N/A' ? html`<img src="${b.logo}" alt="${this._teamLabel(b.name)}" />` : html`<div class="logo-ph"></div>`}
          <span class="abbr" data-slot=${b.drawLabel != null ? '' : nothing}>${b.drawLabel != null ? this._slotLabel(b.drawLabel) : abbrB}</span>
          <span class="agg-num">${bAgg !== null ? bAgg : '-'}</span>
        </div>
        ${isLive ? html`
          <div class="mini-clock">
            <span class="dot"></span>
            ${liveClock ? html`<span class="mini-clock-text">${liveClock}</span>` : ''}
          </div>
        ` : ''}
        ${isPending && tie.first_leg_date ? html`<div class="mini-date">${this._formatDate(tie.first_leg_date)}</div>` : ''}
        ${outcome.completed && hasMyTeam && outcome.winnerName
          ? html`<div class="mini-result ${this._matchesMyTeam(outcome.winnerName) ? 'won' : 'lost'}">${this._matchesMyTeam(outcome.winnerName) ? '✓' : '✗'}</div>`
          : ''}
      </div>
    `;
  }

  _renderTreeRound(ties, labelKey) {
    return html`
      <div class="tree-col">
        <div class="tree-col-label">
          <span class="tree-col-label-en">${this._t(labelKey)}</span>
        </div>
        <div class="tree-col-ties">
          ${ties.map(t => this._renderMiniTie(t))}
        </div>
      </div>
    `;
  }

  _renderArrows(outputCount, direction) {
    // Bracket connectors: for each tie in the next round, draw a bracket connecting
    // two ties from the previous round. SVG with % coordinates.
    if (outputCount <= 0) return '';
    const inputCount = outputCount * 2;
    const parts = [];
    const isLeft = direction === 'left';
    const markerId = `arrow-${direction}`;

    for (let j = 0; j < outputCount; j++) {
      const yTop = ((2 * j + 0.5) / inputCount) * 100;
      const yBot = ((2 * j + 1.5) / inputCount) * 100;
      const yMid = ((j + 0.5) / outputCount) * 100;
      if (isLeft) {
        // 2 horizontal lines (from the two source ties toward the right)
        parts.push(svg`<line x1="0" y1="${yTop}%" x2="50%" y2="${yTop}%" stroke-linecap="round" />`);
        parts.push(svg`<line x1="0" y1="${yBot}%" x2="50%" y2="${yBot}%" stroke-linecap="round" />`);
        // verticale
        parts.push(svg`<line x1="50%" y1="${yTop}%" x2="50%" y2="${yBot}%" />`);
        // final horizontal line toward the right (with arrowhead marker)
        parts.push(svg`<line x1="50%" y1="${yMid}%" x2="100%" y2="${yMid}%" marker-end="url(#${markerId})" />`);
      } else {
        parts.push(svg`<line x1="100%" y1="${yTop}%" x2="50%" y2="${yTop}%" stroke-linecap="round" />`);
        parts.push(svg`<line x1="100%" y1="${yBot}%" x2="50%" y2="${yBot}%" stroke-linecap="round" />`);
        parts.push(svg`<line x1="50%" y1="${yTop}%" x2="50%" y2="${yBot}%" />`);
        parts.push(svg`<line x1="50%" y1="${yMid}%" x2="0" y2="${yMid}%" marker-end="url(#${markerId})" />`);
      }
    }

    // Two fixed markers (no orient="auto" which misbehaves with marker-end on lines
    // going leftward). Explicit path per direction.
    const marker = isLeft
      ? svg`<marker id="${markerId}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" markerUnits="strokeWidth" overflow="visible"><path d="M0,0 L10,5 L0,10 z" fill="var(--cl-accent)" /></marker>`
      : svg`<marker id="${markerId}" viewBox="0 0 10 10" refX="0" refY="5" markerWidth="7" markerHeight="7" markerUnits="strokeWidth" overflow="visible"><path d="M10,0 L0,5 L10,10 z" fill="var(--cl-accent)" /></marker>`;

    return html`
      <div class="tree-arrows ${direction}">
        <svg class="connector-svg ${direction}" preserveAspectRatio="none">
          <defs>${marker}</defs>
          ${parts}
        </svg>
      </div>
    `;
  }

  _renderTree(rounds) {
    const { mainRounds, parallelRounds, placementRounds } = splitBracketTracks(rounds);
    const byKey = (key) => mainRounds.find(r => resolveRoundInfo(r?.name).key === key) || null;
    const playoffsRound = byKey('round.knockout_playoffs');
    const thirdPlaceRound = placementRounds.find(r => resolveRoundInfo(r?.name).key === 'round.third_place') || null;
    const r32 = byKey('round.r32');
    const r16 = byKey('round.r16');
    const qf = byKey('round.quarterfinals');
    const sf = byKey('round.semifinals');
    const finalRound = byKey('round.final');

    // When QF+SF are both present, move R32 and R16 to the early-rounds grid below the
    // tree so the tree shows only QF → SF → Final (max 2 columns per side).
    const fullBracket = !!(qf && sf);
    const r32InEarly = !!(r32 && fullBracket);
    const r16InEarly = !!(r16 && fullBracket);

    // Early rounds shown below tree: anything on the main track not in the tree columns, plus parallel play-offs.
    const treeRounds = new Set([
      thirdPlaceRound, finalRound, playoffsRound,
      qf, sf,
      r32InEarly ? null : r32,
      r16InEarly ? null : r16,
    ].filter(Boolean));
    const earlyRounds = [...mainRounds.filter(r => !treeRounds.has(r)), ...parallelRounds];

    const split = (round) => {
      if (!round) return { left: [], right: [] };
      const ties = round.ties || [];
      const mid = Math.ceil(ties.length / 2);
      return { left: ties.slice(0, mid), right: ties.slice(mid) };
    };
    const r32Split = split(r32InEarly ? null : r32);
    const r16Split = split(r16InEarly ? null : r16);
    const qfSplit = split(qf);
    const sfSplit = split(sf);
    const playoffsSplit = this._treeShowPlayoffs ? split(playoffsRound) : null;
    const finalTie = finalRound ? finalRound.ties[0] : null;
    const thirdPlaceTie = thirdPlaceRound ? thirdPlaceRound.ties[0] : null;
    const hasSides = r32Split.left.length || r16Split.left.length || qfSplit.left.length || sfSplit.left.length;

    // Outermost left/right column count (for playoff arrows)
    const outerLeft = r32Split.left.length || r16Split.left.length;
    const outerRight = r32Split.right.length || r16Split.right.length;

    const pathSide = this._getBracketSide(earlyRounds, qfSplit, sfSplit);

    return html`
      <div class="tree-wrap ${earlyRounds.length ? 'has-early' : ''}">
        <div class="tree ${!hasSides ? 'tree-center-only' : ''} ${r32InEarly ? 'no-r32' : ''} ${r16InEarly ? 'no-r16' : ''}">
          <div class="tree-half left ${pathSide === 'left' ? 'path-my-team' : pathSide ? 'path-other' : ''}">
            ${playoffsSplit && playoffsSplit.left.length ? html`
              ${this._renderTreeRound(playoffsSplit.left, 'round.knockout_playoffs')}
              ${outerLeft ? this._renderArrows(outerLeft, 'left') : ''}
            ` : ''}
            ${r32Split.left.length ? this._renderTreeRound(r32Split.left, 'round.r32') : ''}
            ${r32Split.left.length && r16Split.left.length ? this._renderArrows(r16Split.left.length, 'left') : ''}
            ${r16Split.left.length ? this._renderTreeRound(r16Split.left, 'round.r16') : ''}
            ${r16Split.left.length && qfSplit.left.length ? this._renderArrows(qfSplit.left.length, 'left') : ''}
            ${qfSplit.left.length ? this._renderTreeRound(qfSplit.left, 'round.quarterfinals') : ''}
            ${qfSplit.left.length && sfSplit.left.length ? this._renderArrows(sfSplit.left.length, 'left') : ''}
            ${sfSplit.left.length ? this._renderTreeRound(sfSplit.left, 'round.semifinals') : ''}
            ${sfSplit.left.length ? this._renderArrows(1, 'left') : ''}
          </div>

          <div class="tree-center">
            <div class="trophy">🏆</div>
            <div class="trophy-label">${this._t('round.final')}</div>
            ${finalTie
              ? html`<div class="final-tie-wrap">${this._renderMiniTie(finalTie)}</div>`
              : html`<div class="final-placeholder">${this._t('bracket.tbd')}</div>`
            }
            ${(() => {
              const finalOutcome = finalTie ? resolveTieOutcome(finalTie) : null;
              const champion = finalOutcome?.completed && finalOutcome.winnerSide
                ? (finalOutcome.winnerSide === 'a' ? finalTie.team_a : finalTie.team_b)
                : null;
              return champion ? html`
                <div class="champion-banner">
                  ${champion.logo ? html`<img class="champion-logo" src="${champion.logo}" alt="">` : ''}
                  <span class="champion-crown">👑</span>
                  <span class="champion-name">${this._teamLabel(champion.name)}</span>
                </div>
              ` : '';
            })()}
            ${thirdPlaceTie ? html`
              <div class="third-place-wrap">
                <div class="third-place-label">🥉 ${this._t('round.third_place')}</div>
                <div class="final-tie-wrap third">${this._renderMiniTie(thirdPlaceTie)}</div>
              </div>
            ` : ''}
            ${!hasSides && !earlyRounds.length
              ? html`<div class="tree-pending">${this._t('bracket.empty.sub')}</div>`
              : ''}
          </div>

          <div class="tree-half right ${pathSide === 'right' ? 'path-my-team' : pathSide ? 'path-other' : ''}">
            ${sfSplit.right.length ? this._renderArrows(1, 'right') : ''}
            ${sfSplit.right.length ? this._renderTreeRound(sfSplit.right, 'round.semifinals') : ''}
            ${sfSplit.right.length && qfSplit.right.length ? this._renderArrows(sfSplit.right.length, 'right') : ''}
            ${qfSplit.right.length ? this._renderTreeRound(qfSplit.right, 'round.quarterfinals') : ''}
            ${qfSplit.right.length && r16Split.right.length ? this._renderArrows(qfSplit.right.length, 'right') : ''}
            ${r16Split.right.length ? this._renderTreeRound(r16Split.right, 'round.r16') : ''}
            ${r16Split.right.length && r32Split.right.length ? this._renderArrows(r16Split.right.length, 'right') : ''}
            ${r32Split.right.length ? this._renderTreeRound(r32Split.right, 'round.r32') : ''}
            ${playoffsSplit && playoffsSplit.right.length ? html`
              ${outerRight ? this._renderArrows(outerRight, 'right') : ''}
              ${this._renderTreeRound(playoffsSplit.right, 'round.knockout_playoffs')}
            ` : ''}
          </div>
        </div>

        ${earlyRounds.map(round => {
          const collapsed = this._isCollapsed(round);
          const prog = this._roundProgress(round);
          const allDone = prog && prog.done === prog.total && prog.total > 0;
          const roundDates = round.ties
            .map(t => t.first_leg_date || this._matchDate(t.leg1) || this._matchDate(t.single) || this._matchDate(t.leg2))
            .filter(Boolean)
            .sort((a, b) => (parseMatchDate(a)?.getTime() || 0) - (parseMatchDate(b)?.getTime() || 0));
          const dateRange = roundDates.length
            ? (roundDates[0] === roundDates[roundDates.length - 1]
                ? this._formatDate(roundDates[0])
                : `${this._formatDate(roundDates[0])} – ${this._formatDate(roundDates[roundDates.length - 1])}`)
            : '';
          return html`
            <div class="early-round-section ${collapsed ? 'collapsed' : ''}">
              <div class="early-round-label" role="button" tabindex="0" aria-expanded="${!collapsed}"
                   @click=${() => this._toggleRound(round)}
                   @keydown=${e => this._kbActivate(e, () => this._toggleRound(round))}>
                <span class="early-round-name">
                  ${this._localizeRoundName(round)}
                  ${dateRange ? html`<span class="early-date-range"> · ${dateRange}</span>` : ''}
                </span>
                ${prog ? html`
                  <span class="round-prog ${allDone ? 'done' : prog.live ? 'live' : ''}">
                    ${allDone ? '✓' : prog.live ? html`<span class="dot"></span>` : ''}
                    ${prog.done}/${prog.total}
                  </span>
                ` : ''}
                ${this._matchesEntity ? html`
                  <span class="early-sched-btn" role="button" tabindex="0"
                        title="${this._t('bracket.view_schedule')}" aria-label="${this._t('bracket.view_schedule')}"
                        @click=${e => {
                    e.stopPropagation();
                    this._schedScrollToDate = roundDates[0] || null;
                    this._schedFilter = 'all';
                    this._activeTab = 'schedule';
                  }}
                        @keydown=${e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); this._schedScrollToDate = roundDates[0] || null; this._schedFilter = 'all'; this._activeTab = 'schedule'; } }}>📅</span>
                ` : ''}
                <span class="round-chevron">${collapsed ? '›' : '‹' }</span>
              </div>
              ${collapsed ? '' : html`
                <div class="early-round-ties">
                  ${round.ties.map(tie => this._renderTie(tie))}
                </div>
              `}
            </div>
          `;
        })}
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
              <div class="group-row ${isMy ? 'my-team' : ''} ${i < qualifyCount ? 'qualify' : ''}" style="${zoneStyle}">
                <span class="g-rank">${row.rank}</span>
                ${row.team_logo && row.team_logo !== 'N/A'
                  ? html`<img class="g-logo" src="${row.team_logo}" alt="" @error=${e => e.target.style.display='none'}>`
                  : html`<div class="g-logo-ph"></div>`}
                <span class="g-name">${this._teamLabel(row.team_name || row.team)}</span>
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

  _normalizeBracketRounds(rawRounds) {
    return sortBracketRounds(rawRounds);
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

    if (this._compact || this._cardStyle === 'tree' || container.classList.contains('single-round')) {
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
    applySkin(this, this._config);
    if (!this.hass || !this._config) return html``;
    const stateObj = this.hass.states[this._config.entity];
    if (!stateObj) return html`<ha-card class="empty">${this._t('generic.unknown_entity')}: ${this._config.entity}</ha-card>`;

    const matchesEntityId = this._config.matches_entity || this._matchesEntity;
    const calendar = matchesEntityId || stateObj.attributes.rounds?.length
      ? competitionSchedule(this.hass.states, stateObj.attributes, matchesEntityId) : null;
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
    const rawGroups = groupsStateObj?.attributes?.standings_groups || stateObj.attributes.standings_groups || [];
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
      <ha-card class="${this._compact ? 'compact' : ''} style-${this._cardStyle}">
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
              : this._cardStyle === 'tree'
                ? this._renderTree(rounds)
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
    return [skinStyles, soccerCardShellStyles, css`
      :host {
        --cl-accent: #6366f1;
        --cl-accent-2: #ec4899;
        --cl-live: #ef4444;
        --cl-live-glow: rgba(239,68,68,0.5);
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
      .tie:hover {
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
      .mini-tie.my-team { border-color: var(--cl-green) !important; box-shadow: 0 0 12px rgba(16,185,129,0.3); }
      .mini-tie.other-team { opacity: 0.38; filter: grayscale(0.3); }

      /* Keyboard focus ring for interactive (non-button) elements */
      .sched-chip:focus-visible,
      .mini-tie.sched-link:focus-visible,
      .early-round-label:focus-visible,
      .early-sched-btn:focus-visible,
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
        ha-card.style-list .rounds-container:not(.compact) {
          padding: 10px 12px 14px 12px;
          gap: 0;
        }
        ha-card.style-list .rounds-container:not(.compact) .round {
          flex: 0 0 212px;
          min-width: 212px;
          max-width: 232px;
          scroll-snap-align: start;
        }
      }

      /* ============== STYLE: TREE ============== */
      .tree-wrap {
        position: relative;
        z-index: 1;
        overflow-x: auto;
        padding: 24px 12px 24px;
      }
      .tree {
        display: flex;
        align-items: stretch;
        justify-content: center;
        min-height: 480px;
        gap: 0;
        min-width: max-content;
      }
      .tree-half {
        flex: 1 0 auto;
        display: flex;
        align-items: stretch;
      }
      .tree-half.path-my-team {
        background: rgba(16, 185, 129, 0.05);
        border-radius: 12px;
        outline: 1px solid rgba(16, 185, 129, 0.15);
      }
      .tree-half.path-other {
        opacity: 0.55;
        filter: saturate(0.6);
      }
      /* No row-reverse: the right side's mirror effect is achieved by rendering
         children directly in SF→QF→R16 order (see _renderTree). */

      .tree-col {
        flex: 1;
        display: flex;
        flex-direction: column;
        padding: 0 6px;
        min-width: 110px;
        max-width: 140px;
      }
      .tree-col-label {
        text-align: center;
        padding: 4px 8px;
        background: rgba(var(--cl-accent-rgb),0.12);
        border-radius: 8px;
        margin-bottom: 10px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1px;
      }
      .tree-col-label-en {
        font-size: 9px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: var(--cl-accent);
        line-height: 1;
      }
      .tree-col-ties {
        flex: 1;
        display: flex;
        flex-direction: column;
        justify-content: space-around;
        gap: 6px;
        position: relative;
      }

      /* SVG bracket arrow connectors — wider columns, arrows always visible */
      .tree-arrows {
        flex: 0 0 36px;
        min-width: 36px;
        display: flex;
        align-items: stretch;
        padding-top: 44px; /* offset for round labels */
        padding-bottom: 0;
      }
      .connector-svg {
        width: 100%;
        height: 100%;
        stroke: var(--cl-accent);
        stroke-width: 2;
        fill: none;
        overflow: visible;
        display: block;
      }
      .connector-svg .arrow-head {
        fill: var(--cl-accent);
        stroke: none;
      }

      /* Mini tie card */
      .mini-tie {
        background: var(--cl-bg);
        border: 1.5px solid var(--cl-accent);
        border-radius: 10px;
        padding: 7px 9px;
        display: flex;
        flex-direction: column;
        gap: 2px;
        transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
        position: relative;
        box-shadow: 0 2px 8px rgba(var(--cl-accent-rgb),0.15);
      }
      .mini-tie.sched-link { cursor: pointer; }
      .mini-tie.sched-link:hover { border-color: var(--cl-accent) !important; box-shadow: 0 0 10px rgba(var(--cl-accent-rgb),0.25); }
      .mini-tie:hover {
        border-color: var(--cl-accent);
        transform: scale(1.04);
        z-index: 5;
      }
      .mini-tie.live {
        border-color: var(--cl-live);
        box-shadow: 0 0 0 1px var(--cl-live), 0 0 16px var(--cl-live-glow);
        animation: tie-pulse 2s ease-in-out infinite;
      }
      .mini-tie.done {
        border-color: rgba(16,185,129,0.3);
      }
      .mini-tie.pending {
        opacity: 0.55;
        background: transparent;
        border-style: dashed;
      }
      .mini-team {
        display: grid;
        grid-template-columns: 18px 1fr auto;
        align-items: center;
        gap: 6px;
        padding: 2px 0;
      }
      .mini-team img {
        width: 18px; height: 18px;
        object-fit: contain;
      }
      .mini-team .logo-ph {
        width: 18px; height: 18px;
        border-radius: 50%;
        background: var(--cl-card-2);
      }
      .mini-team .abbr {
        font-size: 11px;
        font-weight: 700;
        color: var(--cl-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        letter-spacing: -0.01em;
      }
      .sched-name[data-slot], .mnb-name[data-slot],
      .mini-team .abbr[data-slot], .tie-row .tname[data-slot] {
        white-space: normal;
        overflow-wrap: anywhere;
        color: var(--cl-text-2);
        font-weight: 500;
      }
      .mini-team .agg-num {
        font-size: 12px;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        min-width: 14px;
        text-align: right;
        color: var(--cl-text-2);
      }
      .mini-team.winner .abbr {
        font-weight: 800;
      }
      .mini-team.winner .agg-num {
        color: var(--cl-green);
      }
      .mini-team.loser .abbr {
        color: var(--cl-text-2);
      }
      .mini-team.loser img {
        opacity: 0.5;
      }
      .mini-team.loser .agg-num {
        opacity: 0.55;
      }
      .mini-clock {
        display: flex; align-items: center; gap: 4px;
        padding: 3px 6px 0;
      }
      .mini-clock .dot {
        width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0;
        background: var(--cl-live);
        box-shadow: 0 0 6px var(--cl-live-glow);
        animation: dot-pulse 1.2s ease-in-out infinite;
      }
      .mini-clock-text {
        font-size: 9px; font-weight: 700; color: var(--cl-live);
        font-variant-numeric: tabular-nums;
      }

      /* Tree center (trophy + final) */
      .tree-center {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 20px 16px;
        gap: 14px;
        min-width: 200px;
        flex: 0 0 200px;
        position: relative;
      }
      .tree-center::before {
        content: '';
        position: absolute;
        inset: 20% 8%;
        background:
          radial-gradient(circle at center, rgba(251,191,36,0.20), transparent 65%);
        pointer-events: none;
        border-radius: 50%;
      }
      .trophy {
        position: relative;
        font-size: 64px;
        line-height: 1;
        filter: drop-shadow(0 4px 24px rgba(251,191,36,0.7));
        animation: trophy-shine 4s ease-in-out infinite;
        z-index: 2;
      }
      @keyframes trophy-shine {
        0%, 100% { filter: drop-shadow(0 4px 24px rgba(251,191,36,0.7)); transform: scale(1); }
        50% { filter: drop-shadow(0 4px 36px rgba(251,191,36,1)) drop-shadow(0 0 12px #fbbf24); transform: scale(1.04); }
      }
      .trophy-label {
        position: relative;
        font-size: 12px;
        font-weight: 900;
        text-transform: uppercase;
        letter-spacing: 0.18em;
        background: linear-gradient(135deg, var(--cl-gold), #d97706);
        -webkit-background-clip: text;
        background-clip: text;
        -webkit-text-fill-color: transparent;
        text-align: center;
        z-index: 2;
      }
      .champion-banner {
        display: flex; align-items: center; justify-content: center; gap: 6px;
        margin-top: 8px; padding: 5px 10px; border-radius: 10px;
        background: rgba(251,191,36,0.12); border: 1px solid rgba(251,191,36,0.3);
      }
      .champion-logo { width: 18px; height: 18px; object-fit: contain; }
      .champion-crown { font-size: 13px; }
      .champion-name { font-size: 10px; font-weight: 800; color: var(--cl-gold, #fbbf24); text-transform: uppercase; letter-spacing: 0.08em; }
      .final-tie-wrap {
        position: relative;
        width: 100%;
        max-width: 170px;
        z-index: 2;
      }
      .final-tie-wrap .mini-tie {
        background: linear-gradient(135deg, rgba(251,191,36,0.12), rgba(251,191,36,0.02));
        border-color: rgba(251,191,36,0.4);
        box-shadow: 0 4px 16px rgba(251,191,36,0.2);
      }
      .final-tie-wrap .mini-team.winner .agg-num {
        color: var(--cl-gold);
      }
      .final-placeholder {
        position: relative;
        font-size: 11px;
        font-weight: 800;
        color: var(--cl-text-2);
        padding: 8px 14px;
        background: var(--cl-card-2);
        border: 1px dashed var(--cl-glass-border);
        border-radius: 8px;
        letter-spacing: 0.1em;
      }

      .third-place-wrap {
        position: relative;
        width: 100%;
        max-width: 170px;
        z-index: 2;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }
      .third-place-label {
        font-size: 9px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.12em;
        color: var(--cl-text-2);
        text-align: center;
        opacity: 0.8;
      }
      .final-tie-wrap.third .mini-tie {
        background: linear-gradient(135deg, rgba(var(--cl-accent-rgb),0.08), transparent);
        border-color: rgba(var(--cl-accent-rgb),0.3);
        box-shadow: none;
      }
      .final-tie-wrap.third .mini-team.winner .agg-num {
        color: var(--cl-accent);
      }
      .tree-pending {
        font-size: 11px;
        font-weight: 600;
        color: var(--cl-text-2);
        text-align: center;
        padding: 6px 12px;
        border-radius: 8px;
        background: var(--cl-card-2);
        border: 1px dashed var(--cl-glass-border);
        max-width: 160px;
        line-height: 1.4;
      }
      .tree.tree-center-only {
        justify-content: center;
        min-height: 0;
      }
      .tree.tree-center-only .tree-half {
        display: none;
      }
      .tree.tree-center-only .tree-center {
        flex: 0 0 auto;
        min-width: 0;
        padding: 16px 24px;
      }

      /* Mobile per tree */
      @media (max-width: 720px) {
        ha-card.style-tree .tree-col {
          min-width: 100px;
        }
        ha-card.style-tree .tree-center {
          min-width: 140px;
        }
        ha-card.style-tree .trophy {
          font-size: 56px;
        }
      }
      @media (max-width: 520px) {
        ha-card.style-tree .tree {
          flex-direction: column;
          min-height: 0;
          min-width: 0;
          width: 100%;
        }
        ha-card.style-tree .tree-half {
          flex: 1 1 auto;
          flex-direction: row;
        }
        ha-card.style-tree .tree-half.right {
          flex-direction: row;
        }
        ha-card.style-tree .tree-center {
          order: -1;
          padding: 12px;
        }
      }

      /* Early rounds below tree (e.g. Round of 64 for WK 2026) */
      .tree-wrap.has-early {
        padding-bottom: 0;
      }
      .early-round-section {
        padding: 0 18px 18px;
      }
      .early-round-label {
        display: flex; align-items: center; justify-content: space-between;
        gap: 8px; cursor: pointer; user-select: none;
        font-size: 11px; font-weight: 800; text-transform: uppercase;
        letter-spacing: 0.12em; color: var(--cl-accent);
        padding: 8px 12px; margin-bottom: 12px;
        background: rgba(var(--cl-accent-rgb),0.10);
        border-radius: 10px; transition: background 0.15s;
      }
      .early-round-label:hover { background: rgba(var(--cl-accent-rgb),0.18); }
      .early-round-name { flex: 1; }
      .early-date-range { font-size: 9px; font-weight: 400; opacity: 0.65; letter-spacing: 0; }
      .round-prog {
        font-size: 10px; font-weight: 700; letter-spacing: 0.05em;
        display: flex; align-items: center; gap: 4px;
        color: var(--cl-text-2);
      }
      .round-prog.done { color: var(--cl-green); }
      .round-prog.live { color: var(--cl-live); }
      .round-prog .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--cl-live); animation: pulse 1.2s ease-in-out infinite; }
      .round-chevron { font-size: 14px; font-weight: 400; color: var(--cl-text-2); transform: rotate(90deg); display: inline-block; transition: transform 0.2s; }
      .early-round-section.collapsed .round-chevron { transform: rotate(-90deg); }
      .early-round-section.collapsed { padding-bottom: 0; }
      .early-round-section.collapsed .early-round-label { margin-bottom: 0; }
      .early-round-ties {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      @media (max-width: 480px) {
        .early-round-ties {
          grid-template-columns: 1fr;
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

      .mini-result { font-size: 9px; font-weight: 900; text-align: center; padding: 2px 0 1px; line-height: 1; }
      .mini-result.won { color: var(--cl-green); }
      .mini-result.lost { color: var(--cl-live); }
      .early-sched-btn {
        font-size: 12px; opacity: 0.45; cursor: pointer; padding: 2px 5px;
        border-radius: 4px; transition: opacity 0.15s; flex-shrink: 0;
      }
      .early-sched-btn:hover { opacity: 1; background: rgba(var(--cl-accent-rgb),0.15); }

      /* Pending mini-tie date */
      .mini-date {
        font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
        color: var(--cl-text-2); text-align: center; padding: 3px 0 0; opacity: 0.8;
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
