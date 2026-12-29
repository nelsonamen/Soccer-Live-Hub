// Read old dashboard YAML without changing the saved object or the editor's selection.
const aliases = {
  'last-match': 'team', 'team-form': 'team',
  'mini-standings': 'standings', race: 'standings', bracket: 'standings',
};
export function normalizeCardType(type) {
  const name = String(type || 'team').replace(/^(?:custom:)?soccer-live-/, '');
  return Object.hasOwn(aliases, name) ? aliases[name] : name;
}

export function matchCount(config, direction) {
  const value = config?.[direction + '_count'];
  if (value == null || value === '' || !Number.isInteger(Number(value))) {
    return direction === 'previous' && config?.show_previous_matches === false ? 0 : 5;
  }
  return Math.max(0, Math.min(5, Number(value)));
}

const standardTitles = /^(?:próximo jogo(?:\s*\/\s*em direto)?|next match(?:\s*\/\s*live)?|last match|último jogo|forma da equipa|team form|mini (?:classificação|standings)|classificação|standings|jogos|matches|eliminatórias(?:\s*\/\s*taça)?|chave|bracket(?:\s*\/\s*cups)?|corrida da classificação|competition race)$/i;
export function standingsOptions(config) {
  const {max_teams_visible, compact_mode, compact_top, compact_bottom, show_stats, ...options} = config;
  return options;
}

const obsolete = [
  'standings_view', 'show_previous_matches', 'show_weather', 'hide_meta',
  'show_form_trend', 'bracket_style', 'show_next_match', 'form_length',
];

function migrate(original, index, config) {
  const raw = String(original.type || 'team').replace(/^(?:custom:)?soccer-live-/, '');
  const type = normalizeCardType(raw);
  const options = type === 'standings' ? standingsOptions(original) : original;
  const mod = { ...options, type, id: original.id || 'module_' + index };
  if (standardTitles.test(mod.title?.trim?.() || '') || mod.title === raw) delete mod.title;
  if (raw === 'race' || raw === 'mini-standings') {
    if (mod.default_group) mod.selected_group ||= mod.default_group;
    delete mod.max_rows;
    delete mod.default_group;
    delete mod.hide_stats;
    delete mod.race_mode;
  }
  if (type === 'team') {
    mod.previous_count = matchCount(mod, 'previous');
    mod.upcoming_count = matchCount(mod, 'upcoming');
    if (raw === 'last-match' && !mod.entity && config.last_match_model) mod.entity = config.last_match_model;
  }
  if (raw === 'bracket') {
    if (mod.entity && mod.matches_entity && mod.entity !== mod.matches_entity) mod.rounds_entity = mod.entity;
    mod.matches_entity ||= mod.entity || config.bracket_model || '';
    delete mod.style;
    delete mod.tree_show_playoffs;
    mod.entity = mod.groups_entity || mod.matches_entity;
    mod.initial_view = 'knockout';
    delete mod.groups_entity;
  }
  for (const key of obsolete) delete mod[key];
  return { mod, raw, legacy: Object.hasOwn(aliases, raw) };
}

function compatible(a, b) {
  if (a.mod.type !== b.mod.type || !(a.legacy || b.legacy)) return false;
  const left = a.mod, right = b.mod;
  if (['team', 'category', 'league_slug', 'season', 'selected_group', 'matches_entity', 'highlight_team', 'broadcast_entity']
      .some(k => left[k] && right[k] && left[k] !== right[k])) return false;
  if ((left.team || '') !== (right.team || '') || (left.category || '') !== (right.category || '')) return false;
  if ((left.filter_competition || '') !== (right.filter_competition || '')) return false;
  if (left.entity === right.entity) return true;
  const cup = a.raw === 'bracket' ? left : b.raw === 'bracket' ? right : null;
  // Only fold a separate calendar into a table when the scope is explicit.
  return Boolean(cup && cup.entity === cup.matches_entity && (left.category ||
    (left.league_slug && left.league_slug === right.league_slug)));
}

export function normalizeHubConfig(config = {}) {
  const { card_type, modules, ...rest } = config || {};
  const input = Array.isArray(modules) ? modules : card_type
    ? [{ ...rest, type: card_type, id: 'legacy_card', title: '' }] : [];
  const entries = [];
  for (const [index, original] of input.entries()) {
    if (!original || typeof original !== 'object') continue;
    const item = migrate(original, index, rest);
    const found = entries.find(entry => compatible(entry, item));
    if (!found) { entries.push(item); continue; }
    const primary = !item.legacy || found.raw === 'bracket' ? item : found;
    const other = primary === item ? found : item;
    const mod = { ...other.mod, ...primary.mod };
    if (primary.raw !== 'bracket') delete mod.initial_view;
    if (primary.raw === 'standings' && ['mini-standings','race'].includes(other.raw)
        && !('selected_group' in primary.mod)) delete mod.selected_group;
    Object.assign(found, primary, {mod});
  }
  for (const key of obsolete) delete rest[key];
  const options = card_type && normalizeCardType(card_type) === 'standings' ? standingsOptions(rest) : rest;
  return { ...options, modules: entries.map(entry => entry.mod) };
}


// Filter the dashboard only. Keep the saved modules (and their editor settings)
// so switching back to automatic mode restores the original card.
export function visibleModules(modules, states, defaultTeam, resolve = m => m.entity) {
  if (!states) return modules;
  const teams = new Map();
  const groups = new Map();
  let filtered = false;
  for (const mod of modules) {
    if (mod.type !== 'team') continue;
    const attrs = states[resolve(mod)]?.attributes;
    if (attrs?.hub_domain !== 'soccer_live_hub' || attrs.sensor_type !== 'team_matches_mixed') continue;
    teams.set(mod, attrs);
    if (attrs.selected_competitions?.length) filtered = true;
    const name = mod.team || defaultTeam;
    if (!name) continue;
    // A group containing different teams has no single owner for its table.
    groups.set(name, groups.has(name) && groups.get(name) !== attrs ? null : attrs);
  }
  if (!filtered) return modules;
  return modules.filter(mod => {
    const team = mod.type === 'standings' ? groups.get(mod.team || defaultTeam) : teams.get(mod);
    if (!team?.selected_competitions?.length) return true;
    const source = states[mod.entity]?.attributes;
    if (source?.config_entry_id && source.config_entry_id !== team.config_entry_id) return true;
    let slug = mod.league_slug || source?.league_slug;
    if (!slug && !source && mod.type === 'standings' && mod.category) {
      // Older editors saved only the category for some tables. When the
      // sensor disappears, use an unambiguous linked Matches module.
      const paired = new Set();
      for (const [games, owner] of teams) {
        if (owner === team && games.category === mod.category && games.league_slug) paired.add(games.league_slug);
      }
      if (paired.size === 1) [slug] = paired;
    }
    return !slug || team.selected_competitions.includes(slug);
  });
}

// Suggest a ready-to-use card once. Never regenerate saved user selections.
export function suggestedModules(states = {}) {
  const sensors = Object.entries(states).filter(([, state]) => state.attributes?.hub_domain === 'soccer_live_hub');
  const modules = [];
  for (const [entity,{attributes: team}] of sensors) {
    if (team.sensor_type !== 'team_matches_mixed') continue;
    const competitions = [...(team.competitions || [])].sort((a,b) =>
      Number(b.slug === team.competition_code) - Number(a.slug === team.competition_code));
    for (const competition of competitions) {
      const slug = competition.slug;
      const base = {team:team.team_label || team.team_name,league_slug:slug};
      const id = entity + '_' + slug;
      modules.push({...base, id, entity, type:'team'});
      const related = type => sensors.find(([, {attributes:a}]) => a.sensor_type === type && a.league_slug === slug
        && a.config_entry_id === team.config_entry_id)?.[0];
      const table = related('standings');
      const calendar = related('match_day');
      if (table || calendar) modules.push({...base, id:id+'_standings', type:'standings', entity:table || calendar});
    }
    if (!competitions.length) modules.push({type:'team',entity,team:team.team_name,id:entity});
  }
  if (!modules.length) {
    const seen = new Set();
    for (const [entity,{attributes:a}] of sensors) {
      if (!a.league_slug || seen.has(a.league_slug) || !['standings','match_day'].includes(a.sensor_type)) continue;
      seen.add(a.league_slug);
      modules.push({type:'standings',entity,id:entity,league_slug:a.league_slug});
    }
  }
  return modules;
}
