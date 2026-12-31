// Shared league-standing label, row normalization, sanity checks, and sorting
// with generic head-to-head tiebreaker resolution.
import { detectMatchStatusCode, parseScoreValue, sameTeamRef, extractSeasonContext, filterItemsByContext } from './shared-match-result.js';
import {normalizeArchiveMatch} from './shared-archive-model.js';
import {matchCount} from './shared-modules.js';
import {displayCompetitionName} from './shared-competition.js';
import { isFinishedMatch, matchIdentity, matchTimestamp } from './shared-match-order.js';

// An integration entry must identify a unique competition calendar.
export function competitionSchedule(states, attrs, explicitId) {
  if (explicitId) return states[explicitId]?.attributes;
  if (!attrs.config_entry_id) return;
  let found;
  for (const id in states) {
    if (!id.startsWith('sensor.')) continue;
    const candidate = states[id]?.attributes;
    if (attrs.hub_domain && candidate?.league_slug !== attrs.league_slug) continue;
    if (candidate?.config_entry_id !== attrs.config_entry_id || candidate.sensor_type !== 'match_day'
        || !Array.isArray(candidate.matches) || !candidate.matches.length) continue;
    if (found) return;
    found = candidate;
  }
  return found;
}

export function standingsSource(states, attrs, explicitId) {
  return !explicitId && attrs.matches?.length ? attrs : competitionSchedule(states, attrs, explicitId) || attrs;
}

export function scopedStandingsMatches(attrs, source, items = source.matches) {
  const same = ['league_slug', 'season_year', 'season_id'].every(key =>
    !attrs[key] || !source[key] || String(attrs[key]) === String(source[key]));
  const matches = same ? filterItemsByContext(items || [], extractSeasonContext(attrs)) : [];
  return matches.filter(m =>
    (!attrs.league_slug || !m.league_slug || m.league_slug === attrs.league_slug) &&
    (!attrs.season_year || !m.season_year || String(attrs.season_year) === String(m.season_year)));
}

export function standingsMatches(states, attrs, explicitId) {
  return scopedStandingsMatches(attrs, standingsSource(states, attrs, explicitId));
}

// A hub schedule overlaps matches, previous_matches and upcoming_matches.
// Partition once, before choosing a featured event and slicing either side.
function partitionFixtures(row, matches, previous, upcoming) {
  const seen = new Set();
  const past = [], live = [], next = [];
  let interrupted;
  for (const match of matches) {
    if (!match) continue;
    if (row && !['home', 'away'].some(side => sameTeamRef(row, {
      id: match[side + '_id'] ?? match[side + '_team_id'], name: match[side + '_team'],
    }))) continue;
    const key = matchIdentity(match);
    if (seen.has(key)) continue;
    const status = detectMatchStatusCode(match);
    const time = matchTimestamp(match);
    if (['FT', 'AET', 'PEN'].includes(status)) past.push({match, time});
    else if (status === 'UNKNOWN' && isFinishedMatch(match)) past.push({match:{...match, state:'post'}, time});
    else if (status === 'LIVE') live.push({match, time});
    else if (status === 'PRE') next.push({match, time});
    else if (['PST','CANC','SUSP'].includes(status)) {
      // An interrupted live game remains visible, never as a result or kickoff.
      if (['in','live','suspended'].includes(match.state) || matches.length === 1) interrupted = match;
      continue;
    }
    else continue;
    seen.add(key);
  }
  const byTime = (a,b) => (a.time ?? Infinity) - (b.time ?? Infinity);
  const recent = (a,b) => (b.time ?? 0) - (a.time ?? 0);
  const fixture = row => row.match;
  return {
    ...(interrupted && {interrupted}),
    past:past.sort(recent).slice(0,previous).map(fixture),
    live:live.sort(byTime).map(fixture),
    next:next.sort(byTime).slice(0,upcoming).map(fixture),
  };
}

export function standingFixtures(row, matches) {
  return partitionFixtures(row, matches, 5, 5);
}

export function matchWindow(attrs, config, lang) {
  const name = attrs.team_name || config.my_team || config.team;
  const team = attrs.team_id || name ? {id: attrs.team_id, name} : null;
  const slug = config.league_slug || attrs.league_slug;
  const competition = (attrs.competitions || []).find(c => c.slug === slug);
  const year = competition?.season_year ?? attrs.season_year;
  // A mixed sensor's competition_code identifies the initial selection only.
  const context = extractSeasonContext(attrs, {
    season: config.season,
    competitionCode: attrs.sensor_type === 'team_matches_mixed' ? slug || '' : undefined,
  });
  const legacy = [attrs.schedule_recent_matches, attrs.past_matches, attrs.match_archive,
    [attrs.match, attrs.last_match, attrs.home_team ? attrs : null]]
    .filter(Array.isArray).flat().filter(Boolean);
  const all = [attrs.matches, attrs.previous_matches, attrs.upcoming_matches, [attrs.next_match], legacy]
    .filter(Array.isArray).flat().filter(Boolean);
  const pool = attrs.hub_domain === 'soccer_live_hub' ? all : all.map(normalizeArchiveMatch);
  let scoped = filterItemsByContext(pool, context).filter(m => {
    if (slug && (m.league_slug || attrs.sensor_type === 'team_matches_mixed') && slug !== m.league_slug) return false;
    const edition = year ?? attrs.competitions?.find(c => c.slug === m.league_slug)?.season_year;
    return !edition || !m.season_year || String(edition) === String(m.season_year);
  });
  const explicit = config.filter_competition;
  const label = explicit || (config.all_competitions ? null : config.category);
  if (!slug && label && (explicit || attrs.sensor_type === 'team_matches_mixed')) {
    const key = text => String(displayCompetitionName(text, lang) || text || '').trim().toLowerCase();
    const filtered = scoped.filter(m => key(m.league_name || m.competition_name) === key(label));
    if (filtered.length || explicit) scoped = filtered;
  }
  const count = matchCount(config,'upcoming');
  const {past,live,next,interrupted} = partitionFixtures(team, scoped, matchCount(config,'previous'), count + 1);
  const main = live[0] || interrupted || next.shift();
  return {past, main, next: next.slice(0, count), team};
}

export function standingText(match, side, t, lang = 'en') {
  if (!match) return '';
  const rank = String(match[`${side}_rank`] ?? '').trim();
  if (/^[1-9]\d*$/.test(rank)) {
    const position = lang === 'pt' ? `${rank}.º` : `#${rank}`;
    const points = String(match[`${side}_points`] ?? '').trim();
    return /^-?\d+$/.test(points) ? `${position} · ${points} ${t('team.pts')}` : position;
  }
  const summary = match[`${side}_standing_summary`];
  return (summary && summary !== 'N/A') ? summary : '';
}

function parseStandingInt(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = parseInt(String(val).replace('+', '').trim(), 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseOptionalInt(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = parseInt(String(val).replace('+', '').trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function readStat(row, keys) {
  for (const k of keys) {
    const val = row?.[k];
    if (val !== null && val !== undefined && val !== '') return val;
  }
  const stats = row?.stats;
  if (stats && typeof stats === 'object' && !Array.isArray(stats)) {
    for (const k of keys) {
      const val = stats[k];
      if (val !== null && val !== undefined && val !== '') return val;
    }
  }
  return null;
}

function hasExplicitDeduction(row) {
  const ded = parseStandingInt(readStat(row, ['deduction', 'point_deduction', 'penalty_points', 'deducted_points']), 0);
  if (ded !== 0) return true;
  const note = String(row?.note || row?.description || '').toLowerCase();
  return /\b(deduct|deduç|deduc|penalty|penaliz|san[cç][aã]o|straf|abzug)\b/.test(note);
}

/** Normalise a raw standings row across ESPN/API-Football/custom schemas. */
export function normalizeStandingRow(row, fallbackRank = null) {
  if (!row || typeof row !== 'object') return null;
  const rawRank = readStat(row, ['rank', 'position', 'pos', 'place']);
  const rank = parseOptionalInt(rawRank);
  const wins = parseOptionalInt(readStat(row, ['wins', 'W', 'won']));
  const draws = parseOptionalInt(readStat(row, ['draws', 'D', 'ties', 'drawn']));
  const losses = parseOptionalInt(readStat(row, ['losses', 'L', 'lost']));
  const rawPlayed = readStat(row, ['games_played', 'played', 'gamesPlayed', 'matches_played']);
  const played = rawPlayed !== null
    ? parseStandingInt(rawPlayed, 0)
    : ((wins !== null && draws !== null && losses !== null) ? (wins + draws + losses) : 0);

  const rawPoints = readStat(row, ['points', 'pts']);
  const pointsNum = rawPoints !== null ? parseStandingInt(rawPoints, 0) : null;
  const rawGd = readStat(row, ['goal_difference', 'goalDiff', 'goal_diff', 'gd', 'GD', 'pointDifferential']);
  const rawGf = readStat(row, ['goals_for', 'goalsFor', 'gf', 'GF', 'pointsFor']);
  const rawGa = readStat(row, ['goals_against', 'goalsAgainst', 'ga', 'GA', 'pointsAgainst']);

  const gf = rawGf !== null ? parseStandingInt(rawGf, 0) : null;
  const ga = rawGa !== null ? parseStandingInt(rawGa, 0) : null;
  const gd = rawGd !== null
    ? parseStandingInt(rawGd, 0)
    : ((gf !== null && ga !== null) ? (gf - ga) : null);

  return {
    ...row,
    rank: rank !== null && rank > 0 ? rank : fallbackRank,
    team_name: row.team_name || row.team || '',
    games_played: played,
    played,
    wins: wins ?? 0,
    draws: draws ?? 0,
    losses: losses ?? 0,
    points: rawPoints !== null ? rawPoints : (row.points ?? 0),
    points_num: pointsNum ?? 0,
    goal_difference: gd !== null ? gd : 0,
    goals_for: gf !== null ? gf : 0,
    goals_against: ga !== null ? ga : 0,
    _hasRank: rank !== null && rank > 0,
    _hasPoints: pointsNum !== null,
    _hasDeduction: hasExplicitDeduction(row),
  };
}

/**
 * Verify that provider-supplied ranks do not contradict basic points ordering
 * (e.g., catching corrupted payloads putting 0 pts above 6 pts or 9 pts above 15 pts
 * when no point deduction is declared). Equal-points H2H inversions are allowed.
 */
export function isRankOrderConsistentWithPoints(normalizedRows) {
  if (!Array.isArray(normalizedRows) || normalizedRows.length <= 1) return true;
  if (!normalizedRows.every(r => r._hasRank)) return false;
  const uniqueRanks = new Set(normalizedRows.map(r => r.rank));
  if (uniqueRanks.size !== normalizedRows.length) return false;

  const byRank = [...normalizedRows].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    for (let j = i + 1; j < byRank.length; j++) {
      if (!byRank[i]._hasPoints || !byRank[j]._hasPoints) continue;
      if (byRank[i].points_num < byRank[j].points_num && !byRank[i]._hasDeduction && !byRank[j]._hasDeduction) {
        return false;
      }
    }
  }
  return true;
}

function buildH2HStatsMap(tiedRows, groupMatches) {
  const stats = new Map(tiedRows.map((r, i) => [i, { pts: 0, gf: 0, ga: 0, gd: 0, games: 0 }]));
  if (!Array.isArray(groupMatches) || !groupMatches.length || tiedRows.length < 2) {
    return { stats, hasMatches: false };
  }
  const refs = tiedRows.map(r => ({ id: r.team_id ?? r.id, name: r.team_name || r.team }));
  let hasMatches = false;

  for (const m of groupMatches) {
    if (!m || !['FT', 'AET', 'PEN'].includes(detectMatchStatusCode(m))) continue;
    const hs = parseScoreValue(m.home_score);
    const as = parseScoreValue(m.away_score);
    if (hs === null || as === null) continue;
    const hRef = { id: m.home_id ?? m.home_team_id, name: m.home_team, abbrev: m.home_abbrev };
    const aRef = { id: m.away_id ?? m.away_team_id, name: m.away_team, abbrev: m.away_abbrev };
    const hIdx = refs.findIndex(ref => sameTeamRef(ref, hRef));
    const aIdx = refs.findIndex(ref => sameTeamRef(ref, aRef));
    if (hIdx === -1 || aIdx === -1 || hIdx === aIdx) continue;

    hasMatches = true;
    const sh = stats.get(hIdx);
    const sa = stats.get(aIdx);
    sh.games += 1; sa.games += 1;
    sh.gf += hs; sh.ga += as;
    sa.gf += as; sa.ga += hs;
    if (hs > as) sh.pts += 3;
    else if (as > hs) sa.pts += 3;
    else { sh.pts += 1; sa.pts += 1; }
  }

  for (const s of stats.values()) s.gd = s.gf - s.ga;
  return { stats, hasMatches };
}

function compareOverall(a, b) {
  if (b.points_num !== a.points_num) return b.points_num - a.points_num;
  if (b.goal_difference !== a.goal_difference) return b.goal_difference - a.goal_difference;
  if (b.goals_for !== a.goals_for) return b.goals_for - a.goals_for;
  if (b.wins !== a.wins) return b.wins - a.wins;
  const cmp = String(a.team_name || '').localeCompare(String(b.team_name || ''));
  return cmp !== 0 ? cmp : a._origIdx - b._origIdx;
}

/**
 * Sort standings rows non-destructively using a single shared pipeline.
 * Trusts official positive provider ranks when unique and consistent with
 * points monotonicity (preserving official H2H tiebreakers). When provider
 * ranks are missing, duplicated, or demonstrably corrupted (e.g. 0 pts ranked
 * above 6 pts), sorts by points -> optional H2H mini-table -> GD -> GF -> wins -> name.
 */
export function sortStandingsRows(standings, options = {}) {
  const rawList = (Array.isArray(standings) ? standings : []).filter(
    t => t && (t.rank != null || t.position != null || t.pos != null || t.points != null || t.pts != null || t.team_name || t.team)
  );
  if (!rawList.length) return [];

  const normalized = rawList
    .map((row, idx) => {
      const n = normalizeStandingRow(row, null);
      return n ? { ...n, _origIdx: idx } : null;
    })
    .filter(Boolean);

  const hasAllPositiveRanks = normalized.every(r => r._hasRank);
  const ranksConsistent = isRankOrderConsistentWithPoints(normalized);
  const useProviderRanks = hasAllPositiveRanks && ranksConsistent;

  let ordered;
  if (useProviderRanks) {
    ordered = [...normalized].sort((a, b) => a.rank - b.rank || a._origIdx - b._origIdx);
  } else {
    const byPoints = [...normalized].sort(compareOverall);
    const groupMatches = Array.isArray(options.groupMatches) ? options.groupMatches : null;
    if (groupMatches && groupMatches.length) {
      ordered = [];
      let i = 0;
      while (i < byPoints.length) {
        let j = i + 1;
        while (j < byPoints.length && byPoints[j].points_num === byPoints[i].points_num) j++;
        if (j - i > 1) {
          const cluster = byPoints.slice(i, j);
          const { stats, hasMatches } = buildH2HStatsMap(cluster, groupMatches);
          if (hasMatches) {
            const h2hSorted = cluster
              .map((row, k) => ({ row, st: stats.get(k) }))
              .sort((x, y) => {
                if (y.st.pts !== x.st.pts) return y.st.pts - x.st.pts;
                if (y.st.gd !== x.st.gd) return y.st.gd - x.st.gd;
                if (y.st.gf !== x.st.gf) return y.st.gf - x.st.gf;
                return compareOverall(x.row, y.row);
              })
              .map(x => x.row);
            ordered.push(...h2hSorted);
          } else {
            ordered.push(...cluster);
          }
        } else {
          ordered.push(byPoints[i]);
        }
        i = j;
      }
    } else {
      ordered = byPoints;
    }
  }

  const result = ordered.map((row, i) => {
    const { _origIdx, _hasRank, _hasPoints, _hasDeduction, points_num, ...clean } = row;
    return {
      ...clean,
      rank: useProviderRanks ? row.rank : i + 1,
    };
  });

  if (!ranksConsistent && hasAllPositiveRanks) {
    Object.defineProperty(result, 'rankIntegrityWarning', { value: true, enumerable: false });
  }
  return result;
}
