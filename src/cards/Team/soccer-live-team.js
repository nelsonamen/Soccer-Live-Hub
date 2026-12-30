import { LitElement, html, css } from "lit";
import { t, resolveLang, kickoffParts, nextDayDelay } from "../../i18n.js";
import { scoreText } from "../shared-score.js";
import { skinStyles, applySkin } from "../../skins.js";
import { resolveCompact } from "../../skin-config.js";
import { renderLoading, spinnerStyles } from "../loading-spinner.js";
import { renderCardError, renderInfoState, renderSyncStatusOrEmpty } from "../card-error.js";
import { OfflineCache } from "../offline-cache.js";
import { fixtureStyles, fixtureList } from '../shared-fixtures.js';
import { matchWindow } from '../shared-standing.js';
import { liveIndicator, liveStyles, interruptionLabel } from '../shared-match-status.js';
import { MatchDialog } from '../shared-match-dialog.js';
import { hubLiveEvents, claimLiveEvent, liveEventToast } from '../shared-live-event.js';
import { detectMatchStatusCode } from '../shared-match-result.js';
import { localizeTeamName } from '../shared-localization.js';

/**
 * Soccer Live Team Card
 * Shows the next or live match and opens its details on demand.
 *
 * @class SoccerLiveTeamCard
 * @extends LitElement
 *
 * @property {object} hass - Home Assistant instance
 * @property {object} _config - Card configuration (entity, skin, language, etc.)
 * @property {boolean} _isLoading - Loading state while fetching data
 * @property {Array} _eventSubscriptions - Event listener unsubscribe functions
 * @property {string} _toastMessage - Toast notification message
 * @property {boolean} _toastVisible - Toast visibility state
 *
 * @method render() - Renders the card with match info, stats, and popups
 * @method updated(changedProperties) - Handles property changes, refreshes match details
 * @method _pickFeaturedMatch(attributes) - Finds the live or next match
 */
class SoccerLiveTeamCard extends LitElement {
  static get properties() {
    return {
      /** @type {object} Home Assistant instance */
      hass: {},
      /** @type {object} Card configuration object */
      _config: {},
      /** @type {boolean} Loading state while fetching data */
      _isLoading: { type: Boolean },
      _eventSubscriptions: { type: Array },
      _toastMessage: { type: String },
      _toastVisible: { type: Boolean },
      _toastVariant: { type: String },
      showEventToasts: { type: Boolean },
      compact: { type: Boolean },
    };
  }

  setConfig(config) {
    if (!config.entity) {
      throw new Error("Entity required");
    }
    if (this._config?.entity !== config.entity || this._config?.league_slug !== config.league_slug) this._dialog.close();
    this._config = config;
    applySkin(this, config);
    const scoreSize = ['big', 'huge'].includes(config.score_size) ? config.score_size : 'normal';
    this.setAttribute('data-score', scoreSize);
    this._isLoading = !this.hass?.states?.[config.entity];
    this._loadingStarted = Date.now();
    this.compact = config.compact === true;
  }

  _t(key, vars) {
    return t(key, resolveLang(this.hass, this._config), vars);
  }

  _pickFeaturedMatch(attributes) {
    return matchWindow(attributes, this._config, resolveLang(this.hass, this._config)).main;
  }

  connectedCallback() {
    super.connectedCallback();
    this._subscribeToEvents();
    if (this.hasUpdated) this.requestUpdate();
  }

  _updateClock() {
    clearTimeout(this._clockTimer);
    const match = this._upcoming;
    if (!this.isConnected || !match) return;
    const timeLabel = this.shadowRoot.querySelector('.clock.upcoming');
    const dayLabel = this.shadowRoot.querySelector('.kickoff-day');
    if (!timeLabel || !dayLabel) return;
    const zone = this.hass.config?.time_zone;
    const now = Date.now();
    const {time, day, weekday} = kickoffParts(match, resolveLang(this.hass,this._config), zone, now);
    const text = weekday ? `${weekday} · ${day}` : day;
    if (timeLabel.textContent !== time) timeLabel.textContent = time;
    if (dayLabel.textContent !== text) dayLabel.textContent = text;
    if (!day) return;
    this._clockTimer = setTimeout(() => this._updateClock(), nextDayDelay(zone, now));
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this._clockTimer);
    clearTimeout(this._retryTimer);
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

    this._dialog.close();

    clearTimeout(this._toastTimer);
    this._toastTimer = null;

    this._animationTimers.forEach(timer => clearTimeout(timer));
    this._animationTimers.clear();
  }

  _animationTimers = new Set();

  _afterAnimation(fn, delay) {
    const timer = setTimeout(() => {
      this._animationTimers.delete(timer);
      fn();
    }, delay);
    this._animationTimers.add(timer);
  }

  _subscribeToEvents() {
    if (!this.showEventToasts || !this.hass?.connection) return;
    if (this.hass.states?.[this._config?.entity]?.attributes?.hub_domain === 'soccer_live_hub') return;
    if (this._eventSubscriptionPromise || this._eventSubscriptions?.length) return;

    const generation = this._eventSubscriptionGeneration || 0;
    const handler = this._handleSoccerLiveEvent.bind(this);
    const subscriptionPromise = Promise.allSettled(
      ['soccer_live_goal', 'soccer_live_goal_cancelled', 'soccer_live_yellow_card', 'soccer_live_red_card', 'soccer_live_kickoff_changed', 'soccer_live_venue_changed', 'soccer_live_opponent_changed'].map(evt =>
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
        failed.forEach(r => console.warn('Soccer Live Team subscription failed:', r.reason));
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
    const stateObj = this.hass.states[this._config.entity];
    if (!stateObj) return false;
    const m = this._pickFeaturedMatch(stateObj.attributes);
    if (!m) return false;
    return m.home_team === eventData.home_team && m.away_team === eventData.away_team;
  }

  _handleSoccerLiveEvent(event) {
    const eventType = event.event_type;
    const eventData = event.data;
    if (!this._eventBelongsToThisCard(eventData)) return;
    if (!claimLiveEvent(this, eventData)) return;
    if (!this.showEventToasts) return;

    if (eventType === 'soccer_live_goal') {
      const scoringSide = eventData.team === eventData.home_team ? 'home' : 'away';
      requestAnimationFrame(() => this._triggerGoalCelebration(scoringSide, eventData));
    } else {
      this._showEventToast(eventType, eventData);
    }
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

  _triggerGoalCelebration(scoringSide, eventData) {
    const card = this.shadowRoot && this.shadowRoot.querySelector('ha-card');
    if (!this.isConnected || !card) return;

    card.querySelectorAll('.confetti, .goal-banner, .goal-flash-overlay').forEach(e => e.remove());
    card.classList.remove('goal-flash');
    void card.offsetWidth;
    card.classList.add('goal-flash');
    this._afterAnimation(() => card.classList.remove('goal-flash'), 1700);

    const flash = document.createElement('div');
    flash.className = 'goal-flash-overlay';
    card.appendChild(flash);
    this._afterAnimation(() => flash.remove(), 1000);

    const banner = document.createElement('div');
    banner.className = 'goal-banner';
    const bannerText = document.createElement('div');
    bannerText.className = 'goal-banner-text';
    bannerText.textContent = (this._t('event.goal') || 'GOAL') + '!';
    banner.appendChild(bannerText);
    card.appendChild(banner);
    this._afterAnimation(() => banner.remove(), 1700);

    const scoreEl = card.querySelector('.score-numbers');
    if (scoreEl) {
      scoreEl.classList.remove('goal-scored');
      void scoreEl.offsetWidth;
      scoreEl.classList.add('goal-scored');
      this._afterAnimation(() => scoreEl.classList.remove('goal-scored'), 1300);
    }

    const sides = card.querySelectorAll('.team-side .team-logo-big');
    const scorerLogo = scoringSide === 'away' ? sides[1] : sides[0];
    if (scorerLogo) {
      scorerLogo.classList.remove('scorer-bounce');
      void scorerLogo.offsetWidth;
      scorerLogo.classList.add('scorer-bounce');
      this._afterAnimation(() => scorerLogo.classList.remove('scorer-bounce'), 1300);
    }

    if (navigator.vibrate) navigator.vibrate([180, 80, 180, 80, 280]);

    this._afterAnimation(() => this._showEventToast('soccer_live_goal', eventData), 600);

    const colors = ['#0f172a', '#0284c7', '#06b6d4', '#fbbf24', '#10b981', '#ef4444'];
    const emojis = ['⚽', '🎉', '✨', '🔥', '⭐'];
    const pieces = [];
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 36; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      const useEmoji = Math.random() > 0.55;
      if (useEmoji) {
        c.textContent = emojis[Math.floor(Math.random() * emojis.length)];
        c.style.fontSize = (14 + Math.random() * 10) + 'px';
        c.style.background = 'transparent';
      } else {
        c.style.background = colors[Math.floor(Math.random() * colors.length)];
        c.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
      }
      const dx = (Math.random() - 0.5) * 380 + 'px';
      const dy = (Math.random() * 240 + 100) + 'px';
      c.style.setProperty('--dx', dx);
      c.style.setProperty('--dy', dy);
      c.style.animationDelay = (Math.random() * 0.3) + 's';
      fragment.appendChild(c);
      pieces.push(c);
    }
    card.appendChild(fragment);
    this._afterAnimation(() => pieces.forEach(c => c.remove()), 2000);
  }

  getCardSize() { return 4; }

  _dialog = new MatchDialog(this);

  showDetails(match) {
    this._dialog.open([match], this.hass?.states?.[this._config.entity]?.attributes);
  }

  render() {
    this._upcoming = null;
    this._retryAfter = 0;
    applySkin(this, this._config);
    if (!this.hass || !this._config) return renderLoading(this._t('ui.loading'));
    const entityId = this._config.entity;
    const stateObj = this.hass.states[entityId];
    // Resolve compact here (needs hass): the card's own setting wins; otherwise
    // fall back to the sensor's shared card_defaults.compact.
    this.compact = resolveCompact(this._config, stateObj?.attributes?.card_defaults);
    let attributes = stateObj?.attributes;
    if (!stateObj || stateObj.state === 'unavailable') {
      const cached = OfflineCache.get(entityId, attributes, this._config);
      attributes = cached?.data;
      if (cached) this._retryAfter = cached.remaining;
      if (!attributes?.matches && !stateObj) {
        return renderCardError('⚠️', this._t('ui.entity_not_found'), `${this._t('ui.entity_not_found')}: ${entityId}`, this._t('ui.check_entity_config'));
      }
      if (!attributes?.matches) {
        return renderCardError('📡', this._t('ui.sensor_unavailable'), this._t('ui.sensor_unavailable_hint'), this._t('ui.restart_ha'));
      }
    }
    if (attributes?.stale && attributes?.matches?.some(m => m.state === 'in')) {
      return renderSyncStatusOrEmpty(attributes, k => this._t(k), () => '');
    }
    if (stateObj && stateObj.state !== 'unavailable' && this._isLoading) {
      this._retryAfter = 10000 - (Date.now() - this._loadingStarted);
      if (this._retryAfter <= 0)
        return renderCardError('⏱', this._t('ui.loading_timeout'), `${this._t('ui.entity_not_responding')}: ${this._config.entity}`, this._t('ui.check_integration'));
      return renderLoading(this._t('ui.loading'));
    }
    const lang = resolveLang(this.hass, this._config);
    const {past, main, next, team} = matchWindow(attributes || {}, this._config, lang);
    const list = (key, items) => fixtureList(this._t(key), items, team, lang,
      m => this.showDetails(m), this.hass.config?.time_zone);
    if (!main && !past.length && !attributes?.previous_matches?.length && !attributes?.matches?.length) {
      // First fetch in progress / provider or auth problem → show concrete text
      // instead of "off season", so an empty card isn't mistaken for a misconfig.
      return renderSyncStatusOrEmpty(attributes, (k) => this._t(k), () => {
        // Distinguish: wrong entity type vs off-season
        const entityId = this._config.entity || '';
        const st = attributes?.sensor_type || '';
        const isMatchEntity = entityId.includes('soccerlive_next') || entityId.includes('soccerlive_all') ||
          entityId.includes('soccer_live_next') || entityId.includes('soccer_live_all') ||
          ['team_match', 'team_matches', 'team_matches_mixed', 'match_day', 'all_matches_today', 'cup', 'competition_matches', 'league_matches'].includes(st);
        if (!isMatchEntity)
          return renderCardError('⚠️', this._t('ui.wrong_entity_type'), entityId, this._t('ui.wrong_entity_type_hint'));
        return renderInfoState('📅', this._t('ui.off_season'), this._t('team.off_season'));
      });
    }

    return html`<ha-card class="fixtures-card">
      ${list('team.previous_matches', past)}
      ${main ? this._renderMain(main, lang)
        : html`<p class="no-next">${this._t('hub.no_next')}</p>`}
      ${list('team.upcoming_matches', next)}
    </ha-card>`;
  }

  _renderMain(match, lang) {
    const status = detectMatchStatusCode(match);
    const isLive = status === 'LIVE';
    const score = isLive ? `${scoreText(match.home_score,'–')} – ${scoreText(match.away_score,'–')}` : '';
    const stopped = interruptionLabel(status, lang);
    const team = side => {
      const name = localizeTeamName(match[side + '_team'],lang);
      const logo = match[side + '_logo'];
      const initials = match[side + '_abbrev'] || name?.slice(0, 3).toUpperCase() || '–';
      return html`<span class="team-side ${side}">
        <span class="team-logo-wrap" aria-hidden="true">
          ${logo && logo !== 'N/A' ? html`<img class="team-logo-big" src=${logo} alt=""
            @error=${e => e.target.hidden = true} @load=${e => e.target.hidden = false}>` : ''}
          <span class="team-logo-fallback">${initials}</span>
        </span>
        <span class="team-name-big">${name}</span>
      </span>`;
    };

    if (!isLive && !stopped) this._upcoming = match;
    return html`
      <h4 class="main-title">${stopped || this._t(isLive ? 'status.live' : 'hub.next')}</h4>
      <button type="button" class="featured scoreboard ${isLive ? 'live' : ''} ${this.compact ? 'compact' : ''}"
          aria-haspopup="dialog" title=${this._t('popup.match_details')} @click=${() => this.showDetails(match)}>
        ${this.showEventToasts && this._toastVisible ? html`
          <span class="event-toast variant-${this._toastVariant}" .textContent=${this._toastMessage}></span>
        ` : ''}
        ${team('home')}
        <span class="score-center">
          ${isLive ? html`
            <span class="score-numbers ${/\d{2}/.test(score) ? 'wide' : ''}">${score}</span>
            ${liveIndicator(match,lang,'clock')}
          ` : stopped ? html`<span class="stopped">${this._t('match.vs')}</span>` : html`
            <span class="clock upcoming"></span>
            <span class="kickoff-day"></span>
          `}
        </span>
        ${team('away')}
        <span class="open-details" aria-hidden="true">›</span>
      </button>
    `;
  }

  updated(changedProperties) {
    this._updateClock();
    clearTimeout(this._retryTimer);
    if (this.isConnected && this._retryAfter > 0) {
      this._retryTimer = setTimeout(() => this.requestUpdate(), this._retryAfter);
    }
    // Subscribe to HA events on first hass (connectedCallback fires before hass is set)
    if (changedProperties.has('hass') && this.hass && !this._eventSubscriptions?.length) {
      this._subscribeToEvents();
    }
    if (changedProperties.has('hass') && this.hass && this._config) {
      const stateObj = this.hass.states[this._config.entity];
      if (this.showEventToasts && stateObj?.attributes?.hub_domain === 'soccer_live_hub') {
        const previous = changedProperties.get('hass')?.states?.[this._config.entity]?.attributes;
        if (previous && !previous.stale && !stateObj.attributes.stale) {
          const events = hubLiveEvents(this._pickFeaturedMatch(previous), this._pickFeaturedMatch(stateObj.attributes));
          events.forEach(event => this._handleSoccerLiveEvent(event));
        }
      }
      this._dialog.update(stateObj?.attributes);
      if (stateObj && stateObj.state !== 'unavailable') {
        this._isLoading = false;
        OfflineCache.set(this._config.entity, stateObj.attributes, this._config);
      }
    }
  }

  static get styles() {
    return [skinStyles, spinnerStyles, liveStyles, fixtureStyles, css`
      :host([data-hub-module]) ha-card.fixtures-card { padding: 1px 14px !important; }
      ha-card.fixtures-card {
        position: relative;
        display: block;
        overflow: hidden;
        container-type: inline-size;
        padding: 1px 14px;
        border: none;
        box-shadow: none;
        background: var(--cl-bg);
        color: var(--cl-text);
      }
      .main-title {
        margin: 14px 0 8px;
        color: var(--cl-text-2);
        font-size: 12px;
        letter-spacing: .04em;
        text-transform: uppercase;
      }
      .no-next { color: var(--cl-text-2); font-size: 12px; text-align: center; padding: 10px; }

      .featured {
        --crest: clamp(42px, 14cqi, 54px);
        position: relative;
        display: grid;
        grid-template-columns: minmax(0, 1fr) clamp(82px, 31%, 142px) minmax(0, 1fr);
        align-items: start;
        gap: 5px;
        box-sizing: border-box;
        width: 100%;
        padding: 15px 19px;
        margin: 0 0 14px;
        border: 1px solid var(--cl-divider);
        border-radius: 14px;
        background: transparent;
        font: inherit;
        text-align: center;
        color: var(--cl-text);
        cursor: pointer;
      }
      .featured:hover { background: color-mix(in srgb,var(--cl-accent) 6%,transparent); }
      .featured:focus-visible { outline: 2px solid var(--cl-accent); outline-offset: -2px; }
      .featured.compact { --crest: 34px; padding-block: 9px; }
      .open-details {
        position: absolute;
        inset-inline-end: 9px;
        top: 50%;
        transform: translateY(-50%);
        color: var(--cl-text-2);
        font: 600 21px/1 sans-serif;
      }
      .team-side, .score-center {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .team-logo-wrap, .team-logo-big, .team-logo-fallback {
        width: var(--crest);
        height: var(--crest);
        max-width: 100%;
        object-fit: contain;
      }
      .team-logo-big:not([hidden]) + .team-logo-fallback { display: none; }
      .team-logo-fallback {
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: var(--cl-chip-bg);
        color: var(--cl-text-2);
        font-size: 11px;
        font-weight: 700;
        overflow-wrap: anywhere;
      }
      .team-name-big {
        max-width: 100%;
        font-size: clamp(13px, 4.3cqi, 16px);
        font-weight: 700;
        line-height: 1.2;
        overflow-wrap: anywhere;
        text-wrap: balance;
      }
      .compact .team-name-big { font-size: 12px; }
      .score-center { align-self: center; font-variant-numeric: tabular-nums; }
      .score-numbers, .clock.upcoming, .stopped {
        font-size: clamp(22px, 8.5cqi, 36px);
        font-weight: 800;
        line-height: 1.05;
        letter-spacing: -.025em;
        white-space: nowrap;
      }
      .clock.upcoming { color: var(--cl-accent); }
      .stopped { color: var(--cl-text-2); }
      .kickoff-day {
        font-size: clamp(11px, 3.8cqi, 14px);
        font-weight: 500;
        line-height: 1.25;
        color: var(--cl-text-2);
      }
      .kickoff-day:empty { display: none; }
      .clock.slh-live { max-width: 100%; box-sizing: border-box; font-size: 12px; }
      .clock.slh-live.verbose { font-size: 11px; }
      :host([data-score="big"]) .score-numbers:not(.wide) { font-size: clamp(24px, 9.5cqi, 40px); }
      :host([data-score="huge"]) .score-numbers:not(.wide) { font-size: clamp(26px, 10.5cqi, 46px); }
      .score-numbers.wide { font-size: clamp(20px, 7.5cqi, 36px); }
      @container(max-width:300px) {
        .featured { padding-inline: 14px; gap: 2px; }
        .open-details { inset-inline-end: 5px; font-size: 17px; }
        .clock.slh-live.verbose { font-size: 10px; }
      }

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
        box-shadow:
          0 0 0 2px var(--cl-gold),
          0 0 0 4px rgba(251, 191, 36, 0.3),
          0 12px 40px rgba(0, 0, 0, 0.7),
          0 0 60px rgba(251, 191, 36, 0.4);
      }
      .event-toast.variant-yellow {
        box-shadow:
          0 0 0 2px #f59e0b,
          0 0 0 4px rgba(245, 158, 11, 0.3),
          0 12px 40px rgba(0, 0, 0, 0.7);
      }
      .event-toast.variant-red {
        box-shadow:
          0 0 0 2px var(--cl-live),
          0 0 0 4px rgba(239, 68, 68, 0.3),
          0 12px 40px rgba(0, 0, 0, 0.7);
      }
      @keyframes toast-bounce {
        0%   { opacity: 0; transform: translate(-50%, -20px) scale(0.7); }
        8%   { opacity: 1; transform: translate(-50%, 0) scale(1.08); }
        14%  { transform: translate(-50%, 0) scale(1); }
        90%  { opacity: 1; transform: translate(-50%, 0) scale(1); }
        100% { opacity: 0; transform: translate(-50%, -10px) scale(0.95); }
      }

      /* Goal celebration */
      ha-card.goal-flash {
        animation: card-goal-flash 1.6s cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes card-goal-flash {
        0%   { box-shadow: 0 4px 24px rgba(0,0,0,0.15); }
        20%  { box-shadow: 0 0 0 4px var(--cl-accent), 0 0 60px 20px var(--cl-accent), 0 4px 24px rgba(0,0,0,0.15); }
        50%  { box-shadow: 0 0 0 2px var(--cl-accent-2), 0 0 40px 10px var(--cl-accent-2), 0 4px 24px rgba(0,0,0,0.15); }
        100% { box-shadow: 0 4px 24px rgba(0,0,0,0.15); }
      }
      .score-numbers.goal-scored {
        animation: score-goal-pop 1.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      @keyframes score-goal-pop {
        0%   { transform: scale(1); }
        20%  { transform: scale(1.4); filter: drop-shadow(0 0 30px var(--cl-accent)); }
        40%  { transform: scale(0.95); }
        60%  { transform: scale(1.15); }
        100% { transform: scale(1); }
      }
      .team-logo-big.scorer-bounce {
        animation: scorer-bounce 1.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      @keyframes scorer-bounce {
        0%   { transform: scale(1) rotate(0deg); }
        25%  { transform: scale(1.3) rotate(-15deg); }
        50%  { transform: scale(1.1) rotate(10deg); }
        75%  { transform: scale(1.2) rotate(-5deg); }
        100% { transform: scale(1) rotate(0deg); }
      }
      .goal-banner {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
        z-index: 50;
        overflow: hidden;
      }
      .goal-banner::before {
        content: '';
        position: absolute;
        inset: 0;
        background: radial-gradient(ellipse at center, var(--cl-overlay-strong) 0%, var(--cl-overlay-soft) 40%, transparent 70%);
        animation: banner-backdrop 1.6s ease-out forwards;
      }
      @keyframes banner-backdrop {
        0%   { opacity: 0; }
        20%  { opacity: 1; }
        80%  { opacity: 1; }
        100% { opacity: 0; }
      }
      .goal-banner-text {
        position: relative;
        font-size: 84px;
        font-weight: 900;
        letter-spacing: -0.06em;
        color: var(--cl-gold-text);
        -webkit-text-stroke: 2px #1a0f00;
        text-shadow:
          0 0 24px rgba(251, 191, 36, 1),
          0 0 48px rgba(251, 191, 36, 0.7),
          0 6px 0 #b45309,
          0 8px 24px rgba(0, 0, 0, 0.6);
        animation: goal-text-blast 1.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        transform-origin: center;
      }
      @keyframes goal-text-blast {
        0%   { opacity: 0; transform: scale(0.3) rotate(-8deg); }
        20%  { opacity: 1; transform: scale(1.15) rotate(-3deg); }
        40%  { transform: scale(0.95) rotate(2deg); }
        60%  { transform: scale(1.05) rotate(0deg); }
        80%  { opacity: 1; transform: scale(1) rotate(0deg); }
        100% { opacity: 0; transform: scale(1.3) rotate(0deg); }
      }
      .goal-flash-overlay {
        position: absolute;
        inset: 0;
        background: radial-gradient(circle at center, rgba(251,191,36,0.25), transparent 70%);
        pointer-events: none;
        z-index: 49;
        animation: flash-overlay 1s ease-out forwards;
      }
      @keyframes flash-overlay {
        0%   { opacity: 0; }
        20%  { opacity: 1; }
        100% { opacity: 0; }
      }
      .confetti {
        position: absolute;
        top: 20px; left: 50%;
        width: 8px; height: 8px;
        pointer-events: none;
        z-index: 99;
        animation: confetti-fly 1.8s ease-out forwards;
      }
      @keyframes confetti-fly {
        0% {
          transform: translate(-50%, 0) rotate(0deg);
          opacity: 1;
        }
        100% {
          transform: translate(calc(-50% + var(--dx)), var(--dy)) rotate(720deg);
          opacity: 0;
        }
      }

    `];
  }
}

if (!customElements.get("soccer-live-team")) {
  customElements.define("soccer-live-team", SoccerLiveTeamCard);
}

// Keep direct Lovelace references working without registering more cards.
for (const name of ['soccer-live-last-match', 'soccer-live-team-form']) {
  if (!customElements.get(name)) customElements.define(name, class extends SoccerLiveTeamCard {});
}
