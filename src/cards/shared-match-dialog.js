import { localizeTeamName } from './shared-localization.js';
import { displayCompetitionName } from './shared-competition.js';
import { resolveRoundInfo } from './Bracket/bracket-model.js';
import { matchCrests, matchRow } from './shared-match-row.js';
import { historicalH2H } from './shared-archive-model.js';
import { html, render } from 'lit';
import { t, formatMatchDate, formatDateOnly, parseMatchDate, resolveLang } from '../i18n.js';
import { scoreText, shootoutText, finalStatusText } from './shared-score.js';
import { translateMatchStatus } from './shared-event-i18n.js';
import { pitchStyles } from './shared-pitch.js';
import { PopupDetails, updatedMatch } from './shared-detail-loader.js';
import { renderPopupStats, renderGameDetails, renderTeamContext, renderPopupLineup, renderPopupSectionStyles, renderPopupTimeline } from './shared-match-sections.js';
import { resolveMatchOutcome, headToHeadResult } from './shared-match-result.js';

// One dialog per card. A second leg gets its own request only when viewed.
export class MatchDialog {
  constructor(host) {
    this.host = host;
  }

  get lang() {
    return resolveLang(this.host.hass, this.host._config || this.host.config);
  }

  _t(key, vars) {
    return t(key, this.lang, vars);
  }

  open(matches, source) {
    this.close();
    this.source = source;
    this.games = matches.map(match => ({ match, details: new PopupDetails() }));
    this.index = matches.length > 1 && (matches[1].state === 'in' || matches[0].state === 'post') ? 1 : 0;
    const dialog = this.dialog = document.createElement('dialog');
    dialog.className = 'soccer-live-popup-portal';
    dialog.setAttribute('aria-label', this._t('popup.match_details'));
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.close();
    });
    document.body.appendChild(dialog);
    this._copyPopupThemeVars(dialog);
    this._render();
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  update(source) {
    if (!this.dialog || this.source === source) return;
    if (!source || ['config_entry_id', 'league_slug', 'season_year'].some(key =>
      source[key] != null && this.source?.[key] != null && source[key] !== this.source[key])) {
      this.close();
      return;
    }
    this.source = source;
    for (const game of this.games) {
      game.match = updatedMatch(source, game.match.event_id) || game.match;
    }
    this._render();
  }

  close() {
    if (!this.dialog) return;
    for (const game of this.games) game.details.clear();
    this.games = null;
    this.source = null;
    this.dialog.close?.();
    this.dialog.remove();
    this.dialog = null;
  }

  _render() {
    if (!this.dialog) return;
    const game = this.games[this.index];
    const match = game.details.read(this.host.hass, this.source, game.match, () => {
      if (this.games?.[this.index] === game) this._render();
    });
    render(html`${this._renderPopupPortalStyles()}${renderPopupSectionStyles('popup', 8)}${this._renderPopup(match)}`, this.dialog);
  }

  _renderLegs() {
    if (this.games.length < 2) return '';
    return html`<div class="popup-legs">
      ${this.games.map((_, index) => html`<button type="button" aria-pressed=${index === this.index}
        @click=${() => { this.index = index; this._render(); }}>
        ${this._t(index === 0 ? 'bracket.first_leg' : 'bracket.second_leg')}
      </button>`)}
    </div>`;
  }

  _copyPopupThemeVars(target) {
    const styles = getComputedStyle(this.host);
    [
      '--cl-bg',
      '--cl-text',
      '--cl-text-2',
      '--cl-divider',
      '--cl-accent',
      '--cl-accent-2',
      '--cl-accent-rgb',
      '--cl-win',
      '--cl-loss',
    ].forEach(name => {
      const value = styles.getPropertyValue(name);
      if (value) target.style.setProperty(name, value);
    });
  }

  separateEvents(details) {
    const goals = [], yellowCards = [], redCards = [];

    details.forEach(event => {
      const raw = String(event || '');

      if ((raw.includes('Goal') && !raw.includes('Disallowed')) || raw.includes('Penalty - Scored')) {
        goals.push(this.formatMatchEvent(raw));
      } else if (raw.includes('Yellow Card')) {
        yellowCards.push(this.formatMatchEvent(raw));
      } else if (raw.includes('Red Card')) {
        redCards.push(this.formatMatchEvent(raw));
      }
    });

    return { goals, yellowCards, redCards };
  }

  formatMatchEvent(event) {
    const tx = (key) => this._t(key);
    let text = String(event || '').trim();

    text = text
      .replace(/^Goal\s*-\s*/i, '')
      .replace(/^Yellow Card\s*-\s*/i, '')
      .replace(/^Red Card\s*-\s*/i, '')
      .replace(/^Penalty - Scored\s*-\s*/i, `${tx('event.penalty')} - `)
      .replace(/^Header\s*-\s*/i, `${tx('event.header')} - `)
      .replace(/^Shot\s*-\s*/i, `${tx('event.shot')} - `)
      .replace(/^Free-kick\s*-\s*/i, `${tx('event.free_kick')} - `)
      .replace(/^Penalty\s*-\s*/i, `${tx('event.penalty')} - `);

    text = text.replace(/^([^:]+):\s*/, '$1 ');

    const eventTypes = [
      tx('event.header'),
      tx('event.shot'),
      tx('event.penalty'),
      tx('event.free_kick'),
    ].map(type => type.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    text = text.replace(
      new RegExp(`^(${eventTypes.join('|')})\\s*-\\s*(.+)$`, 'i'),
      (_, eventType, rest) => `${rest} (${eventType.toLowerCase()})`
    );

    text = text.replace(/\bN\/A\b/g, tx('generic.unknown'));

    return text;
  }

  _renderPopup(m) {
    const translate = (key, vars) => this._t(key, vars);
    const isPre  = m.state === 'pre';
    const isLive = m.state === 'in';
    const isFt   = m.state === 'post';
    const date = (m.time_tbd ? formatDateOnly : formatMatchDate)(m.date_iso || m.date, this.lang);
    const logo = url => url && url !== 'N/A' ? html`
      <img class="popup-logo" src=${url} alt="" @error=${e => { e.target.style.display = 'none'; }}
           @load=${e => { e.target.style.display = ''; }}>` : '';
    const competition = displayCompetitionName(m.league_name || this.source?.league_name || '', this.lang);
    const phase = resolveRoundInfo(m.season_info || m.round || '');
    const subtitle = [competition, phase.key ? translate(phase.key, phase.vars) : ''].filter(Boolean).join(' · ');
    const timeline = renderPopupTimeline(m, { translate, prefix: 'popup' });
    const crest = matchCrests(m, this.source, this.host.hass?.states);
    const details = renderGameDetails(m, translate, [
      renderPopupStats(m, translate),
      timeline ? '' : this._renderPopupEventGroups(m),
      this._renderRatings(m),
      renderPopupLineup(m, { translate, prefix: 'popup' }),
      timeline,
      this._renderPopupH2H(m, crest),
      renderTeamContext(m, translate, this.lang, crest),
    ]);
    const clock = isLive
      ? ((m.clock && m.clock !== 'N/A') ? m.clock : translateMatchStatus(m.status, key => this._t(key)) || this._t('status.live'))
      : isFt
        ? finalStatusText(resolveMatchOutcome(m), translate)
        : isPre ? date : '';
    return html`
      <div
        class="popup-overlay"
        @click="${e => { if (e.target === e.currentTarget) this.close(); }}"
      >
        <div class="popup-box" @click="${e => e.stopPropagation()}">
          <h3 class="popup-title" tabindex="-1" autofocus>${this._t('popup.match_details')}
            <button type="button" class="popup-dismiss" aria-label=${translate('generic.close')} @click=${() => this.close()}>×</button>
          </h3>
          ${subtitle ? html`<div class="slh-game-info">${subtitle}</div>` : ''}
          ${this._renderLegs()}
          <div class="popup-score-row">
            <div class="popup-team-col">
              ${logo(m.home_logo)}
              <div class="popup-team-name">${localizeTeamName(m.home_team,this.lang)}</div>
            </div>
            <div class="popup-score-center">
              <div class="popup-score">${isPre ? this._t('match.vs') : html`${scoreText(m.home_score, '-')}<span class="popup-score-sep"> - </span>${scoreText(m.away_score, '-')}`}</div>
              ${clock ? html`<div class="popup-clock">${clock}</div>` : ''}
            </div>
            <div class="popup-team-col">
              ${logo(m.away_logo)}
              <div class="popup-team-name">${localizeTeamName(m.away_team,this.lang)}</div>
            </div>
          </div>
          ${isFt && date ? html`<div class="slh-game-info">${date}</div>` : ''}
          ${details}
          <button class="popup-close-btn" @click="${() => this.close()}">${this._t('generic.close')}</button>
        </div>
      </div>
    `;
  }

  _renderPopupPortalStyles() {
    return html`
      <style>
        ${pitchStyles.cssText}
        .soccer-live-popup-portal {
          border: 0;
          padding: 0;
          margin: auto;
          max-width: none;
          max-height: none;
          width: 100vw;
          height: 100vh;
          background: transparent;
          color: inherit;
          overflow: hidden;
        }
        .soccer-live-popup-portal::backdrop {
          background: rgba(0,0,0,0.72);
          backdrop-filter: blur(8px);
        }
        .popup-overlay {
          position: fixed;
          inset: 0;
          pointer-events: auto;
          display: flex;
          justify-content: center;
          align-items: center;
          overflow: auto;
          padding: 16px;
          box-sizing: border-box;
          font-family: var(--primary-font-family, sans-serif);
        }
        .popup-box {
          background: var(--cl-bg, #1a1f2e);
          border: 1px solid var(--cl-divider, rgba(255,255,255,0.08));
          border-radius: 20px;
          box-shadow: 0 24px 64px rgba(0,0,0,0.6);
          color: var(--cl-text, #f8fafc);
          max-height: 85vh;
          max-width: 560px;
          width: 100%;
          overflow-y: auto;
          padding: 24px;
          margin: auto;
          box-sizing: border-box;
        }
        .popup-dismiss{margin-left:auto;background:none;color:var(--cl-text);font-size:24px;min-width:36px;height:36px;border-radius:50%;border:0;cursor:pointer}
        .popup-dismiss:hover{background:var(--cl-divider)}
        .lmp-potm,.lmp-rated-row{display:flex;align-items:center;gap:8px;padding:5px 0}
        .lmp-rating{margin-left:auto;color:white;padding:2px 6px;border-radius:6px}
        .lmp-potm-label{color:var(--cl-accent)}
        .popup-title {
          position:sticky;top:0;z-index:3;display:flex;align-items:center;
          background:var(--cl-bg);box-shadow:0 -24px var(--cl-bg);margin:0 0 10px;font-size:17px;font-weight:750;
        }
        .popup-legs { display: flex; justify-content: center; gap: 8px; margin-bottom: 14px; }
        .popup-legs button { font: inherit; font-size: 13px; padding: 8px 14px; border-radius: 12px; background: transparent; color: inherit; border: 1px solid var(--cl-divider); cursor: pointer; }
        .popup-legs button[aria-pressed="true"] { border-color: var(--cl-accent); font-weight: 700; }
        .popup-score-row { display: flex; justify-content: center; align-items: flex-start; gap: 14px; margin-bottom: 24px; }
        .popup-team-col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 8px; }
        .popup-team-name { font-size: 12px; font-weight: 700; text-align: center; color: var(--cl-text, #f8fafc); line-height: 1.25; word-break: break-word; }
        .popup-logo { width: 72px; height: 72px; object-fit: contain; filter: drop-shadow(0 4px 12px rgba(0,0,0,0.4)); }
        .popup-score-center { flex: 0 0 auto; text-align: center; padding-top: 14px; }
        .popup-score { font-size: 42px; font-weight: 900; letter-spacing: -0.04em; line-height: 1; }
        .popup-score-sep { opacity: 0.4; }
        .popup-clock { font-size: 12px; color: var(--cl-text-2, #94a3b8); margin-top: 8px; font-weight: 600; }
        .popup-event-group { margin-bottom: 14px; padding: 14px; border-radius: 10px; border-left: 3px solid; }
        .popup-event-group.goal { background: rgba(var(--cl-accent-rgb, 2,132,199),0.1); border-color: var(--cl-accent, #0284c7); }
        .popup-event-group.yellow { background: rgba(245,158,11,0.1); border-color: #f59e0b; }
        .popup-event-group.red { background: rgba(239,68,68,0.1); border-color: #ef4444; }
        .popup-event-title { margin: 0 0 8px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 800; }
        .popup-event-group.goal .popup-event-title { color: var(--cl-accent, #0284c7); }
        .popup-event-group.yellow .popup-event-title { color: #d97706; }
        .popup-event-group.red .popup-event-title { color: #ef4444; }
        .popup-event-list { margin: 0; padding-left: 18px; font-size: 13px; color: var(--cl-text, #cbd5e1); }
        .popup-event-list li { margin: 4px 0; }
        .popup-section { margin-bottom: 14px; padding: 14px; border-radius: 10px; border-left: 3px solid; }
        .popup-section-h2h { background: rgba(var(--cl-accent-rgb, 2,132,199),0.08); border-color: var(--cl-accent, #0284c7); }
        .popup-section-title { margin: 0 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 800; }
        .popup-section-title.h2h { color: var(--cl-accent, #0284c7); }
        .popup-h2h-summary { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 12px; color: var(--cl-text-2, #cbd5e1); }
        .popup-h2h-num { color: var(--cl-text, #fff); font-size: 18px; font-weight: 800; }
        .popup-h2h-draw { color: var(--cl-text-2, #94a3b8); }
        .popup-h2h-bar { display: flex; gap: 2px; height: 6px; border-radius: 3px; overflow: hidden; margin-bottom: 12px; }
        .popup-h2h-seg.home { background: var(--cl-accent, #0284c7); border-radius: 3px 0 0 3px; }
        .popup-h2h-seg.draw { background: var(--cl-text-2, #94a3b8); }
        .popup-h2h-seg.away { background: var(--cl-accent-2, #0f172a); border-radius: 0 3px 3px 0; }
        .popup-h2h-list { margin: 0; padding: 0; list-style: none; }
        .popup-h2h-row {padding:6px 0 2px}
        .popup-h2h-summary > span {min-width:0;overflow-wrap:anywhere}
        .popup-h2h-summary > span:last-child {text-align:right}
        .popup-h2h-summary .popup-h2h-draw {flex:none;margin-inline:6px}
        .popup-h2h-date { text-align: center; padding: 2px 0; font-size: 10px; color: var(--cl-text-2, #64748b); border-bottom: 1px solid var(--cl-divider, rgba(255,255,255,0.06)); list-style: none; }
        .popup-close-btn {
          background: linear-gradient(135deg, var(--cl-accent, #0284c7), var(--cl-accent-2, #0f172a));
          color: white;
          padding: 12px 20px;
          border: none;
          border-radius: 12px;
          cursor: pointer;
          margin-top: 20px;
          font-weight: 800;
          width: 100%;
          font-size: 14px;
        }
        @media (max-width: 600px) {
          .popup-box { padding: 16px; }
          .popup-logo { width: 52px; height: 52px; }
          .popup-score { font-size: 32px; }
          .popup-score-center { padding-top: 10px; }
        }
        @media (max-width: 420px) {
          .popup-overlay {padding-inline:8px}
          .popup-box {padding-inline:10px}
          .popup-box .mp-section, .popup-box .popup-section {padding-inline:8px}
        }
      </style>
    `;
  }

  _renderPopupEventGroups(m) {
    const { goals, yellowCards, redCards } = this.separateEvents(m.match_details || []);
    if (!goals.length && !yellowCards.length && !redCards.length) return '';
    const group = (title, items, cls) => items.length ? html`
      <div class="popup-event-group ${cls}">
        <h5 class="popup-event-title">${title}</h5>
        <ul class="popup-event-list">${items.map(i => html`<li>${i}</li>`)}</ul>
      </div>` : '';
    return html`
      ${group(this._t('event.goal'), goals, 'goal')}
      ${group(this._t('event.yellow_card'), yellowCards, 'yellow')}
      ${group(this._t('event.red_card'), redCards, 'red')}
    `;
  }

  _ratingChip(rating) {
    const n = parseFloat(rating);
    if (!Number.isFinite(n)) return "";
    const bg = n >= 8 ? "#1f9d55" : n >= 7 ? "#4a9e2f" : n >= 6 ? "#c98a00" : "#c0392b";
    return html`<span class="lmp-rating" style="background:${bg}">${n.toFixed(1)}</span>`;
  }

  _renderRatings(match) {
    const potm = match.player_of_the_match;
    const rated = Array.isArray(match.top_rated_players) ? match.top_rated_players : [];
    if (!potm && !rated.length) return "";
    return html`
      <div class="mp-section">
        <h5 class="mp-section-title">${this._t("popup.ratings")}</h5>
        ${potm && (potm.name || potm.player) ? html`
          <div class="lmp-potm">
            <span class="lmp-potm-label">⭐ ${this._t("popup.player_of_match")}</span>
            <span class="lmp-potm-name">${potm.name || potm.player}</span>
            ${this._ratingChip(potm.rating)}
          </div>` : ""}
        ${rated.length ? html`
          <div class="lmp-ratings">
            ${rated.slice(0, 6).map(p => html`
              <div class="lmp-rated">
                ${p.photo ? html`<img src="${p.photo}" alt="" loading="lazy" @error=${e => e.target.style.display = "none"}>` : ""}
                <span class="lmp-rated-name">${p.short_name || p.name}</span>
                ${p.position ? html`<small class="lmp-rated-pos">${p.position}</small>` : ""}
                ${this._ratingChip(p.rating)}
              </div>`)}
          </div>` : ""}
      </div>`;
  }

  _renderPopupH2H(m, crest) {
    const source = this.source || {};
    const previous = m.head_to_head?.length ? m.head_to_head : historicalH2H(
      [...(source.matches || []), ...(source.previous_matches || []), ...(source.match_archive || [])]
        .filter(g => g.state === 'post'), m.home_team, m.away_team);
    const kickoff = parseMatchDate(m.date_iso || m.date);
    const seen = new Set();
    const h2h = previous.filter(g => {
      if (!g || (g.event_id != null && String(g.event_id) === String(m.event_id))) return false;
      const date = parseMatchDate(g.date_iso || g.date);
      if (date && kickoff && date >= kickoff) return false;
      const key = g.event_id || g.date_iso || g.date;
      if (key && seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 8);
    if (!h2h.length) return '';
    const records = h2h.map(g => headToHeadResult(g, {id:m.home_id, name:m.home_team}));
    const hw = records.filter(r => r.result === 'W').length;
    const dr = records.filter(r => r.result === 'D').length;
    const aw = records.filter(r => r.result === 'L').length;
    const tot = hw + dr + aw;
    const hPct = tot ? Math.round(hw / tot * 100) : 33;
    const dPct = tot ? Math.round(dr / tot * 100) : 34;
    const aPct = 100 - hPct - dPct;
    const lang = this.lang;
    return html`
      <div class="popup-section popup-section-h2h">
        <h5 class="popup-section-title h2h">${this._t('popup.h2h')} (${h2h.length})</h5>
        <div class="popup-h2h-summary">
          <span><strong class="popup-h2h-num">${hw}</strong> ${localizeTeamName(m.home_team,lang)}</span>
          <span class="popup-h2h-draw">${dr} ${this._t('match.draw') || 'D'}</span>
          <span>${localizeTeamName(m.away_team,lang)} <strong class="popup-h2h-num">${aw}</strong></span>
        </div>
        <div class="popup-h2h-bar">
          <div class="popup-h2h-seg home" style="width:${hPct}%"></div>
          <div class="popup-h2h-seg draw" style="width:${dPct}%"></div>
          <div class="popup-h2h-seg away" style="width:${aPct}%"></div>
        </div>
        <ul class="popup-h2h-list">
          ${h2h.slice(0, 8).map((g, index) => {
            const {outcome} = records[index];
            const pens = shootoutText(outcome, this._t('status.pen_short'));
            const parsedDate = parseMatchDate(g.date || g.date_iso);
            const dt = parsedDate ? parsedDate.toLocaleDateString(lang) : '';
            return html`
              <li class="popup-h2h-row">
                ${matchRow({
                  h2h:true,
                  home:{name:localizeTeamName(g.home_team,lang), winner:outcome.winnerSide === 'home',
                    logo:crest(g.home_team, g.home_id, g.home_logo)},
                  away:{name:localizeTeamName(g.away_team,lang), winner:outcome.winnerSide === 'away',
                    logo:crest(g.away_team, g.away_id, g.away_logo)},
                  score:`${scoreText(g.home_score, '-')} - ${scoreText(g.away_score, '-')}`,
                  extra:pens,
                })}
              </li>
              <li class="popup-h2h-date">${dt}</li>`;
          })}
        </ul>
      </div>`;
  }
}
