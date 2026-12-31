import {css, html, nothing} from 'lit';
import {normalizeTeamName} from './shared-match-result.js';

const usable = logo => typeof logo === 'string' && logo && logo !== 'N/A';

// ESPN's lastFiveGames names opponents but does not always include their badge.
// Keep the lookup local to a match dialog and its integration entry.
export function matchCrests(match, source, states) {
  const ids = new Map(), names = new Map();
  function add(name, id, logo) {
    if (!usable(logo)) return;
    if (id) ids.set(String(id), logo);
    const key = normalizeTeamName(name);
    if (!key) return;
    const known = names.get(key);
    if (known === null || (known?.id && id && String(known.id) !== String(id))) {
      names.set(key, null); // Ambiguous name, require a team ID.
    } else if (!known || id) names.set(key, {id, logo});
  }
  function game(m) {
    if (!m) return;
    add(m.home_team, m.home_id, m.home_logo);
    add(m.away_team, m.away_id, m.away_logo);
  }
  function collect(attrs) {
    for (const list of [attrs?.matches, attrs?.previous_matches, attrs?.upcoming_matches]) {
      if (Array.isArray(list)) list.forEach(game);
    }
    for (const group of attrs?.standings_groups || []) {
      for (const row of group.standings || []) add(row.team_name, row.team_id, row.team_logo);
    }
  }
  let loaded = false;
  function index() {
    loaded = true;
    collect(source);
    for (const g of match.head_to_head || []) game(g);
    game(match);
    const recent = [...(match.home_recent || []), ...(match.away_recent || [])];
    if (!source?.config_entry_id || recent.every(r =>
        usable(r.opponent_logo) || names.has(normalizeTeamName(r.opponent)))) return;
    for (const key in states) {
      if (!key.startsWith('sensor.')) continue;
      const attrs = states[key]?.attributes;
      if (attrs !== source && attrs?.config_entry_id === source.config_entry_id &&
          ['standings','match_day','team_matches_mixed'].includes(attrs.sensor_type)) collect(attrs);
    }
  }
  return (name, id, logo) => {
    if (usable(logo)) return logo;
    if (!loaded) index();
    if (id && ids.has(String(id))) return ids.get(String(id));
    const known = names.get(normalizeTeamName(name));
    if (id && known?.id && String(known.id) !== String(id)) return;
    return known?.logo;
  };
}

function crest({name, logo, slot}) {
  const initials = slot ? '?' : String(name || '').trim().split(/\s+/).slice(0, 2)
    .map(word => word[0]).join('').toUpperCase();
  return html`<span class="slh-crest" aria-hidden="true">
    ${usable(logo) && !slot ? html`<img src=${logo} alt="" loading="lazy"
      @error=${e => e.target.hidden = true} @load=${e => e.target.hidden = false}>` : nothing}
    <span>${initials || '·'}</span>
  </span>`;
}

// Equal outer columns keep the score at the same x coordinate for every row.
// The result indicator sits inside the home column without moving the score.
export function matchRow({home, away, score, extra, badge, schedule = false, h2h = false}) {
  const label = team => html`<span class="slh-name ${schedule ? 'sched-name' : ''} ${team.winner ? 'winner' : ''}"
    data-slot=${team.slot ? '' : nothing}>${team.name}</span>`;
  return html`<div class="slh-match-row ${badge ? 'with-badge' : ''}">
    ${badge || nothing}
    <div class="slh-side home">${label(home)}${crest(home)}</div>
    <div class="slh-score ${schedule ? 'sched-score' : h2h ? 'popup-h2h-score' : ''}">
      <span>${score}</span>${extra ? html`<small>${extra}</small>` : nothing}
    </div>
    <div class="slh-side away">${crest(away)}${label(away)}</div>
  </div>`;
}

export const matchRowStyles = css`
  .slh-match-row {
    position:relative;display:grid;align-items:center;min-width:0;
    grid-template-columns:minmax(0,1fr) 54px minmax(0,1fr);
    color:var(--cl-text, var(--primary-text-color));font-size:12px;line-height:1.3;
  }
  .slh-match-row.with-badge .home {padding-left:24px}
  .slh-match-row .slh-side {display:flex;align-items:center;gap:5px;min-width:0}
  .slh-match-row .home {justify-content:flex-end;text-align:right}
  .slh-match-row .away {justify-content:flex-start;text-align:left}
  .slh-match-row .slh-name {min-width:0;white-space:normal;overflow-wrap:anywhere;font-weight:600}
  .slh-match-row .slh-name.winner {font-weight:800}
  .slh-match-row .slh-crest {width:20px;height:20px;flex:none;display:grid;place-items:center;grid-template:100% / 100%}
  .slh-match-row .slh-crest img {width:100%;height:100%;object-fit:contain}
  .slh-match-row .slh-crest img:not([hidden]) + span,.slh-match-row .slh-crest img[hidden] {display:none}
  .slh-match-row .slh-crest span {
    display:grid;place-items:center;width:100%;height:100%;border-radius:50%;
    font-size:9px;font-weight:700;color:var(--cl-text-2);background:var(--cl-divider);
  }
  .slh-match-row .slh-score {
    color:inherit;text-align:center;display:grid;align-content:center;
    font-weight:800;font-size:13px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;
  }
  .slh-match-row .slh-score small {font-size:10px;font-weight:600}
  .slh-match-row .form-badge {
    position:absolute;left:0;display:grid;place-items:center;width:20px;height:20px;
    color:var(--tone);background:color-mix(in srgb,var(--tone) 12%,transparent);
    font-size:11px;font-weight:800;border-radius:6px;--tone:var(--cl-text-2,#64748b);
  }
  .slh-match-row .form-badge.W {--tone:color-mix(in srgb,#08ab6a 68%,var(--cl-text))}
  .slh-match-row .form-badge.L {--tone:color-mix(in srgb,#ed405c 73%,var(--cl-text))}
  @media(max-width:420px) {
    .slh-match-row {grid-template-columns:minmax(0,1fr) 48px minmax(0,1fr)}
    .slh-match-row .slh-side {gap:4px}
    .slh-match-row .slh-name {font-size:11.5px}
  }
`;
