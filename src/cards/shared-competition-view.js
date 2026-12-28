import {extractSeasonContext} from './shared-match-result.js';
import {scopedStandingsMatches, standingsSource} from './shared-standing.js';
import {extractRawBracketRounds, resolveRoundInfo, sortBracketRounds} from './Bracket/bracket-model.js';

function sameEdition(a, b) {
  return ['config_entry_id','league_slug','season_id','season_year'].every(k =>
    !a?.[k] || !b?.[k] || String(a[k]) === String(b[k]));
}

function tableFor(states, attrs, config) {
  if (config.groups_entity) {
    const other = states[config.groups_entity]?.attributes;
    return sameEdition(attrs,other) && other || attrs;
  }
  if (attrs.standings_groups?.length || !attrs.league_slug || !attrs.config_entry_id) return attrs;
  for (const id in states) {
    const candidate = states[id]?.attributes;
    if (candidate?.sensor_type === 'standings' && attrs.league_slug === candidate.league_slug
        && candidate.config_entry_id === attrs.config_entry_id && sameEdition(attrs,candidate)) return candidate;
  }
  return attrs;
}

// A plain league schedule can carry a season title on every event.
// Use only known knockout phases or explicit bracket data.
export function competitionView(states, config) {
  const attrs = states[config.entity]?.attributes;
  if (!attrs) return null;
  const table = tableFor(states, attrs, config);
  const calendar = standingsSource(states, attrs, config.matches_entity);
  const source = sameEdition(table, calendar) ? calendar : attrs;
  const matches = scopedStandingsMatches(table, source, source.matches?.length ? source.matches
    : [...(source.previous_matches || []), ...(source.upcoming_matches || [])]);
  const groups = (table.standings_groups || []).filter(g => g.standings?.length);
  const knockout = matches.filter(m => {
    const info = resolveRoundInfo(m.season_info || m.round || m.stage || m.stage_name || m.round_name || '');
    return info.key && info.track !== 'group' && !info.isGeneric;
  });
  const additional = states[config.rounds_entity]?.attributes;
  const explicit = [additional,attrs, source].filter(a => a && sameEdition(a,table)).find(a => a.rounds || a.bracket || a.cup_rounds || a.knockout_rounds);
  const seasonContext = extractSeasonContext(explicit || source, {season:config.season, filterCompetition:config.filter_competition});
  // extractRawBracketRounds combines all legacy schedule fields. Only pass the
  // vetted pool, otherwise a regular-season title can turn into a fake round.
  const input = {...(explicit || source),matches:knockout,previous_matches:[],upcoming_matches:[]};
  const raw = extractRawBracketRounds(input, [], {seasonContext});
  const rounds = sortBracketRounds(raw, {matches:knockout, seasonContext, competition:attrs.league_name})
    .filter(r => r.ties?.length);
  return {attrs, table, source, groups, matches, rounds};
}
