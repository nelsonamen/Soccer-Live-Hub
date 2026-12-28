import { html } from 'lit';
import { matchRow, matchRowStyles } from './shared-match-row.js';
import { formBadge } from './shared-fixtures.js';
import { localizeTeamName } from './shared-localization.js';
import { matchStatRows, translateStatKey } from './shared-stat-labels.js';
import { EVENT_I18N, SKIP, isGoalEvent } from './shared-event-i18n.js';
import { renderPitch } from './shared-pitch.js';

export function renderPopupSectionStyles(prefix, lineupGap = 10) {
  return html`<style>
    ${matchRowStyles.cssText}
    .slh-game-info { margin: 4px 0; font-size: 13px; text-align: center; color: var(--cl-text-2); }
    .lmp-empty-info { padding: 20px 16px; text-align: center; color: var(--secondary-text-color,#64748b); background: rgba(0,0,0,0.03); border-radius: 12px; margin: 16px 0; font-size: 13px; font-weight: 500; }
    .slh-context-team { margin-top: 12px; font-size: 13px; overflow-wrap: anywhere; }
    .slh-context-row { display:flex; align-items:baseline; gap:8px; padding:4px 0; font-size:12px; }
    .slh-context-row > span { flex:1; min-width:0; }
    .slh-context-row b { font-variant-numeric:tabular-nums; white-space:nowrap; }
    .slh-context-team .slh-match-row {padding-block:7px}
    .slh-context-team .slh-match-row + .slh-match-row {border-top:1px solid var(--cl-divider)}
    .mp-section { margin: 12px 0 0; padding: 12px 14px; border-radius: 10px; background: var(--cl-surface, rgba(127,127,127,0.06)); border-left: 3px solid var(--cl-accent, #0284c7); }
    .mp-section-title { margin: 0 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 800; color: var(--cl-text, var(--primary-text-color)); }
    .lmp-stats { display: flex; flex-direction: column; gap: 8px; }
    .lmp-stat { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; font-size: 0.85rem; }
    .lmp-stat-label { text-align: center; color: var(--cl-text-2, var(--secondary-text-color, #64748b)); }
    .lmp-stat-h, .lmp-stat-a { font-weight: 700; font-variant-numeric: tabular-nums; color: var(--cl-text, var(--primary-text-color, #0f172a)); }
    .lmp-stat-a { text-align: right; }
    .lmp-bar { display: flex; height: 5px; border-radius: 3px; overflow: hidden; background: var(--cl-divider, rgba(127,127,127,0.2)); }
    .lmp-bar-h { background: var(--cl-accent, #3b82f6); }
    .lmp-bar-a { background: var(--cl-text-2, #9aa0a6); opacity: 0.6; }
    .${prefix}-section-lineup{background:rgba(16,185,129,.08);border-left:3px solid #10b981;border-radius:10px;margin:12px 0 0;padding:12px 14px}
    .${prefix}-section-timeline{background:rgba(245,158,11,.08);border-left:3px solid #f59e0b;border-radius:10px;margin:12px 0 0;padding:12px 14px}
    .${prefix}-section-title.lineup{color:#059669;margin:0 0 10px;font-size:12px;text-transform:uppercase;letter-spacing:.08em;font-weight:800}
    .${prefix}-section-title.timeline{color:#d97706;margin:0 0 10px;font-size:12px;text-transform:uppercase;letter-spacing:.08em;font-weight:800}
    .${prefix}-lineup-team{margin-bottom:${lineupGap}px}
    .${prefix}-lineup-team:last-child{margin-bottom:0}
    .${prefix}-lineup-header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px}
    .${prefix}-lineup-header span:first-child{font-size:12px;font-weight:800;color:var(--cl-text, var(--primary-text-color, #0f172a))}
    .${prefix}-formation{font-size:10px;font-weight:700;color:var(--cl-accent,#0284c7);letter-spacing:.1em}
    .${prefix}-lineup-players{font-size:12px;color:var(--cl-text, var(--primary-text-color, #334155));line-height:1.7}
    .${prefix}-player{display:inline-block;padding:2px 8px;background:var(--cl-surface, rgba(127,127,127,.1));border-radius:6px;margin:2px;color:var(--cl-text, var(--primary-text-color, #0f172a))}
    .${prefix}-jersey{color:var(--cl-accent, #0284c7);font-weight:800}
    .${prefix}-timeline-list{margin:0;padding:0;list-style:none}
    .${prefix}-timeline-item{display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--cl-divider, rgba(127,127,127,.12));font-size:12px;color:var(--cl-text, var(--primary-text-color, #1e293b))}
    .${prefix}-timeline-item:last-child{border-bottom:0}
    .${prefix}-tl-clock{min-width:32px;text-align:right;font-size:11px;font-weight:700;color:var(--cl-text-2, var(--secondary-text-color, #64748b));font-variant-numeric:tabular-nums;padding-top:2px;flex-shrink:0}
    .${prefix}-tl-badge{display:inline-block;font-size:8px;font-weight:800;padding:1px 5px;border-radius:3px;text-transform:uppercase;letter-spacing:.04em;flex-shrink:0;line-height:15px;white-space:nowrap;margin-top:1px}
    .${prefix}-tl-badge.goal{background:rgba(var(--cl-accent-rgb, 2,132,199),.18);color:var(--cl-accent, #0284c7)}
    .${prefix}-tl-badge.yellow{background:rgba(245,158,11,.18);color:#d97706}
    .${prefix}-tl-badge.red{background:rgba(239,68,68,.18);color:#ef4444}
    .${prefix}-tl-badge.sub{background:rgba(148,163,184,.18);color:var(--cl-text-2, var(--secondary-text-color, #64748b))}
    .${prefix}-tl-badge.meta{background:transparent;color:var(--cl-text-2, var(--secondary-text-color, #64748b));font-size:14px;padding:0 4px;letter-spacing:0}
    .${prefix}-tl-text{flex:1;min-width:0;line-height:1.4}
    .${prefix}-tl-text strong{color:var(--cl-text, var(--primary-text-color, #0f172a));font-weight:700}
    .${prefix}-tl-team{color:var(--cl-text-2, var(--secondary-text-color, #64748b));font-size:11px}
  </style>`;
}

export function renderGameDetails(match, translate, sections) {
  const info = [
    match.venue && match.venue !== 'N/A' && match.venue,
    match.referee && translate('popup.referee', {name: match.referee}),
    match.attendance > 0 && translate('popup.attendance', {count: match.attendance}),
  ].filter(Boolean);
  const status = match.detail_status;
  const pending = status === 'loading' || status === 'error';
  return html`
    ${info.length ? html`<p class="slh-game-info">${info.join(' · ')}</p>` : ''}
    ${match.details_stale ? html`<p role="status" class="slh-game-info">${translate('profile.stale')}</p>` : ''}
    ${pending
      ? html`<p role="status" class="slh-game-info">${translate(status === 'loading' ? 'ui.loading' : 'popup.load_error')}</p>`
      : ''}
    ${pending || sections.some(Boolean) ? sections
      : html`<div class="lmp-empty-info" role="status">ℹ️ ${translate('popup.details_unavailable')}</div>`}`;
}

function recentRow(match, side, item, lang, crest) {
  const name = match[side + '_team'];
  const team = {
    name: localizeTeamName(name, lang),
    logo: crest(name, match[side + '_id'], match[side + '_logo']),
  };
  const opponent = {
    name: localizeTeamName(item.opponent, lang),
    logo: crest(item.opponent, item.opponent_id, item.opponent_logo),
  };
  // gameResult already describes the team whose history this is, even away.
  return matchRow({
    home: item.home ? team : opponent,
    away: item.home ? opponent : team,
    score: `${item.home_score ?? '–'} – ${item.away_score ?? '–'}`,
    badge: formBadge(item.result, lang),
  });
}

export function renderTeamContext(match, translate, lang, crest) {
  const sides = ['home', 'away'];
  const sections = [];
  for (const kind of ['recent', 'leaders']) {
    const available = sides.filter(side => match[side + '_' + kind]?.length);
    if (!available.length) continue;
    sections.push(html`<div class="mp-section">
      <h5 class="mp-section-title">${translate('popup.' + kind)}</h5>
      ${available.map(side => html`<div class="slh-context-team">
        <strong>${localizeTeamName(match[side + '_team'],lang)}</strong>
        ${match[side + '_' + kind].map(item => kind === 'recent'
          ? recentRow(match, side, item, lang, crest)
          : html`<div class="slh-context-row">
              <span>${translateStatKey(item.stat, translate)}</span>
              <span>${item.name}</span><b>${item.value}</b>
            </div>`)}
      </div>`)}
    </div>`);
  }
  return sections.length ? sections : '';
}

export function renderPopupStats(match, translate) {
  let homeStats = match.home_statistics || match.statistics?.home || match.stats?.home || match.homeStats || {};
  let awayStats = match.away_statistics || match.statistics?.away || match.stats?.away || match.awayStats || {};

  if (Array.isArray(match.statistics)) {
    homeStats = {};
    awayStats = {};
    for (const item of match.statistics) {
      const k = item.name || item.type || item.key;
      if (k) {
        homeStats[k] = item.home ?? item.home_value;
        awayStats[k] = item.away ?? item.away_value;
      }
    }
  }

  const rows = matchStatRows(homeStats, awayStats);
  if (!rows.length) return "";
  // An unavailable value is not a zero. Only compare two reported numbers.
  const num = v => Number(String(v).replace(/%$/, ''));
  return html`
    <div class="mp-section">
      <h5 class="mp-section-title">${translate(match.state === 'pre' ? 'popup.season_stats' : 'tab.stats')}</h5>
      <div class="lmp-stats">
        ${rows.map(r => {
          const h = num(r.home), a = num(r.away);
          const total = h + a;
          const hp = total > 0 && h >= 0 && a >= 0 ? Math.round((h / total) * 100) : null;
          return html`
            <div class="lmp-stat">
              <span class="lmp-stat-h">${r.home ?? "-"}</span>
              <span class="lmp-stat-label">${translateStatKey(r.key, translate)}</span>
              <span class="lmp-stat-a">${r.away ?? "-"}</span>
            </div>
            ${hp == null ? '' : html`<div class="lmp-bar"><div class="lmp-bar-h" style="width:${hp}%"></div><div class="lmp-bar-a" style="width:${100 - hp}%"></div></div>`}`;
        })}
      </div>
    </div>`;
}

export function timelineEventKind(event) {
  const type = String(event?.type || '').toLowerCase();
  const text = String(event?.type_text || '').toLowerCase();
  if (isGoalEvent(event)) return 'goal';
  if (text.includes('yellow')) return 'yellow';
  if (text.includes('red card')) return 'red';
  if (type === 'substitution' || text.includes('substitut')) return 'sub';
  return 'meta';
}

export function visibleTimelineEvents(match) {
  return (match?.key_events || []).filter(event => {
    const text = String(event?.type_text || '').toLowerCase();
    return !SKIP.some(skip => text.includes(skip));
  });
}

export function timelineEventText(event, translate) {
  const athletes = (event?.athletes || []).filter(Boolean);
  const kind = timelineEventKind(event);

  // Substitution: show direction rather than two ambiguous names. Providers set
  // player=out and assist=in (athletes=[out, in]); fall back to the pair.
  if (kind === 'sub') {
    const playerIn = event?.assist || athletes[1] || '';
    const playerOut = event?.player || athletes[0] || '';
    if (playerIn && playerOut) return `▲ ${playerIn} ▼ ${playerOut}`;
  }

  let text = athletes.length
    ? athletes.join(', ')
    : (EVENT_I18N[String(event?.type_text || '').toLowerCase()]
        ? translate(EVENT_I18N[String(event?.type_text || '').toLowerCase()])
        : (event?.type_text || event?.short_text || ''));

  // Goal: append a marker for own goals and penalties so they're distinguishable.
  if (kind === 'goal') {
    const type_text = String(event?.type_text || '').toLowerCase();
    if (type_text.includes('own goal') || type_text.includes('own-goal')) {
      text += ` (${translate('event.own_goal')})`;
    } else if (type_text.includes('penalty')) {
      text += ` (${translate('event.penalty')})`;
    }
  }
  return text;
}

function eventBadge(kind, translate, prefix) {
  const labels = {
    goal: 'event.goal',
    yellow: 'event.yellow_card',
    red: 'event.red_card',
    sub: 'event.substitution',
  };
  return labels[kind]
    ? html`<span class="${prefix}-tl-badge ${kind}">${translate(labels[kind])}</span>`
    : html`<span class="${prefix}-tl-badge meta">·</span>`;
}

export function renderPopupTimeline(match, { translate, prefix = 'mp' }) {
  const events = visibleTimelineEvents(match);
  if (!events.length) return '';
  return html`
    <div class="${prefix}-section ${prefix}-section-timeline">
      <h5 class="${prefix}-section-title timeline">${translate('popup.timeline')}</h5>
      <ul class="${prefix}-timeline-list">
        ${events.map(event => {
          const kind = timelineEventKind(event);
          return html`
            <li class="${prefix}-timeline-item">
              <span class="${prefix}-tl-clock">${event.clock || event.minute || ''}</span>
              ${eventBadge(kind, translate, prefix)}
              <span class="${prefix}-tl-text">
                <strong>${timelineEventText(event, translate)}</strong>
                ${event.team ? html`<br><span class="${prefix}-tl-team">${event.team}</span>` : ''}
              </span>
            </li>`;
        })}
      </ul>
    </div>`;
}

// The expected/predicted lineup is only meaningful before kickoff; once a match
// is live or finished the actual lineup supersedes it, yet some providers keep
// the predicted fields populated. Unknown/empty state counts as pre-match so a
// genuine pre-match preview is never hidden.
export function isPrematchState(state) {
  return !state || state === 'pre';
}

export function splitLineup(players, startersOnly = false) {
  const list = Array.isArray(players) ? players : [];
  const hasFlags = list.some(player => player.starter === true || player.starter === false);
  const starters = hasFlags ? list.filter(player => player.starter === true) : list;
  return {
    starters,
    substitutes: startersOnly || !hasFlags ? [] : list.filter(player => player.starter === false),
  };
}

export function renderPopupLineup(match, {
  translate,
  prefix = 'mp',
  startersOnly = false,
}) {
  const home = match?.lineup_home || [];
  const away = match?.lineup_away || [];
  if (!home.length && !away.length) return '';
  const pitch = renderPitch(match, { t: translate });
  if (pitch) return html`
    <div class="${prefix}-section ${prefix}-section-lineup">
      <h5 class="${prefix}-section-title lineup">${translate('popup.lineups')}</h5>
      ${pitch}
    </div>`;

  const team = (players, formation, label) => {
    const { starters, substitutes } = splitLineup(players, startersOnly);
    if (!starters.length) return '';
    const player = item => html`<span class="${prefix}-player">${item.jersey
      ? html`<strong class="${prefix}-jersey">${item.jersey}</strong> `
      : ''}${item.short_name || item.name || ''}</span>`;
    return html`
      <div class="${prefix}-lineup-team">
        <div class="${prefix}-lineup-header">
          <span>${label || ''}</span>
          ${formation ? html`<span class="${prefix}-formation">${formation}</span>` : ''}
        </div>
        <div class="${prefix}-lineup-players">${starters.map(player)}</div>
        ${substitutes.length ? html`
          <div class="${prefix}-lineup-header"><span>${translate('popup.substitutes')}</span></div>
          <div class="${prefix}-lineup-players">${substitutes.map(player)}</div>
        ` : ''}
      </div>`;
  };

  return html`
    <div class="${prefix}-section ${prefix}-section-lineup">
      <h5 class="${prefix}-section-title lineup">${translate('popup.lineups')}</h5>
      ${team(home, match.formation_home, match.home_team)}
      ${team(away, match.formation_away, match.away_team)}
    </div>`;
}
