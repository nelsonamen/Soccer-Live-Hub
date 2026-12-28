import { LitElement, html, css, nothing } from "lit";
import { t, resolveLang, parseMatchDate } from "../../i18n.js";
import { skinStyles, applySkin } from "../../skins.js";
import { soccerCardShellStyles } from "../card-shell.js";
import { scoreText } from '../shared-score.js';
import { MatchDialog } from '../shared-match-dialog.js';
import { matchHasDetails } from '../shared-detail-loader.js';
import { matchTimestamp } from '../shared-match-order.js';
import {
  teamMatchesName,
  resolveMatchOutcome,
  resolveTieOutcome,
} from '../shared-match-result.js';
import { localizeTeamName } from '../shared-localization.js';
import {
  drawSlot,
  resolveRoundInfo,
  formatBracketRoundLabel,
  splitBracketTracks,
  groupParallelRoundByDivision,
} from './bracket-model.js';

// Internal renderer shared by the standings view and the competition calendar.
class SoccerLiveRounds extends LitElement {
  _dialog = new MatchDialog(this);
  static properties = { hass:{}, config:{}, view:{}, schedule:{type:Boolean}, _schedFilter:{}, _round:{} };
  _schedFilter = 'auto';

  disconnectedCallback() {
    this._dialog.close();
    super.disconnectedCallback();
  }

  updated() { this._dialog.update(this._matchSource); }

  _lang() {
    return resolveLang(this.hass, this.config);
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
    if (info.isGeneric) return '';
    if (info.key) return this._t(info.key, info.vars);
    return /^\d{4}-\d{2}-/.test(s) ? '' : info.fallback;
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
      (m.event_id || matchHasDetails(m) || (m.home_team && m.away_team)));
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
    if (effectiveFilter === 'auto' || (effectiveFilter === 'live' && !liveCount) ||
        (effectiveFilter === 'today' && !todayCount) || (effectiveFilter === 'my-team' && !myTeamCount)) {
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
            ['all', this._t('hub.all_matches'), base.length],
            ['live', this._t('status.live'), liveCount],
            ['today', this._t('time.today'), todayCount],
            ...(this._myTeam ? [['my-team', this._myTeam, myTeamCount]] : []),
          ].filter(([, , count])=>count).map(([f, label, count]) => html`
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
      const displayName = fullTitle || cleanStr(team.abbrev);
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
              <span class="leg-pill">${this._t(`bracket.first_leg`)}</span>
              <span class="leg-pill">${this._t(`bracket.second_leg`)}</span>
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

  render() {
    if (!this.view || !this.config || !this.hass) return '';
    applySkin(this,this.config);
    this._matchSource = this.view.source;
    this._myTeam = this.config.highlight === false ? '' : this.config.highlight_team || this.config.my_team || '';
    if (this.schedule) return this._renderSchedule(this.view.matches);
    const {mainRounds, placementRounds, parallelRounds} = splitBracketTracks(this.view.rounds);
    const rounds = [...mainRounds, ...placementRounds];
    const current = rounds.find(r => r.name === this._round)
      || rounds.findLast(r => this._myTeam && r.ties.some(tie => this._tieHasMyTeam(tie))) || rounds[0];
    const ties = items => html`<div class="round-ties">${items.map(tie => this._renderTie(tie))}</div>`;
    return html`<div class="knockout">
      ${rounds.length > 1 ? html`<div class="bracket-round-nav">
        ${rounds.map(r => html`<button type="button" class="round-nav-tab ${current === r ? 'active' : ''}"
          aria-pressed=${current === r} @click=${() => this._round = r.name}>${this._roundLabel(r)}</button>`)}
      </div>` : current ? html`<h4>${this._roundLabel(current)}</h4>` : ''}
      ${current ? ties(current.ties) : ''}
      ${parallelRounds.map(round => html`<div class="parallel-track-section">
        <h4>${this._roundLabel(round)}</h4>
        ${groupParallelRoundByDivision(round).map(dg => html`
          ${dg.division ? html`<div class="parallel-division-label">${this._t('bracket.division',{div:dg.division})}</div>` : ''}
          ${ties(dg.ties)}
        `)}
      </div>`)}
    </div>`;
  }

  static get styles() {
    return [skinStyles, soccerCardShellStyles, css`
      :host {
        --cl-green: #10b981;
        --cl-gold: #fbbf24;
        --cl-card-2: rgba(255,255,255,0.05);
        --cl-divider: rgba(255,255,255,0.08);
        --cl-glass-border: rgba(255,255,255,0.08);
      }
      .knockout{padding:10px 14px 14px;color:var(--cl-text);background:var(--cl-bg)}
      .bracket-round-nav{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--cl-divider);margin-bottom:12px}
      .round-nav-tab{border:none;background:none;border-bottom:2px solid transparent;cursor:pointer;padding:9px;
        min-height:36px;font:inherit;font-weight:600;font-size:12px;color:var(--cl-text-2)}
      .round-nav-tab.active{color:var(--cl-accent);border-color:currentColor}
      .round-ties{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px}
      .knockout h4{margin:8px 0 12px;color:var(--cl-accent);text-align:center}
      .round-nav-tab:focus-visible,.sched-chip:focus-visible{outline:2px solid var(--cl-accent)}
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
      .sched-comp-logo{width:18px;height:18px;vertical-align:middle;object-fit:contain;margin-right:5px}
      .sched-round-chip{margin-right:8px}
      .sched-view { background:var(--cl-bg);color:var(--cl-text);padding: 8px 16px 16px; }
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

      .tie-row .tname,.sched-name{white-space:normal;overflow-wrap:anywhere}
      .tie .leg-pill{width:auto;min-width:30px}
      .tie .team-brand,.tie{min-width:0}
      .tie-head-phase,.tie-row.loser .leg{color:var(--cl-text-2)}
    `];
  }
}

if (!customElements.get('soccer-live-rounds')) customElements.define('soccer-live-rounds',SoccerLiveRounds);
