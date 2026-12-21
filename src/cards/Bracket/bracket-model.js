/**
 * Pure model helpers for Tournament / Bracket round parsing, sorting,
 * partitioning, team-progression tree alignment, tie state classification,
 * and match-based cup synthesis.
 */
import { teamMatchesName } from '../shared-minimal-model.js';
import { isFinishedMatch, matchTimestamp } from '../shared-match-order.js';

const ROUND_SLUG_TABLE = {
  final: { key: 'round.final', rank: 90 },
  finals: { key: 'round.final', rank: 90 },
  semifinals: { key: 'round.semifinals', rank: 50 },
  'semi-finals': { key: 'round.semifinals', rank: 50 },
  semifinal: { key: 'round.semifinals', rank: 50 },
  'semi-final': { key: 'round.semifinals', rank: 50 },
  'meias-finais': { key: 'round.semifinals', rank: 50 },
  'meia-final': { key: 'round.semifinals', rank: 50 },
  '1-2-finals': { key: 'round.semifinals', rank: 50 },
  '1-2-final': { key: 'round.semifinals', rank: 50 },
  quarterfinals: { key: 'round.quarterfinals', rank: 40 },
  'quarter-finals': { key: 'round.quarterfinals', rank: 40 },
  quarterfinal: { key: 'round.quarterfinals', rank: 40 },
  'quarter-final': { key: 'round.quarterfinals', rank: 40 },
  'quartos-de-final': { key: 'round.quarterfinals', rank: 40 },
  'quarto-de-final': { key: 'round.quarterfinals', rank: 40 },
  'quartas-de-final': { key: 'round.quarterfinals', rank: 40 },
  '1-4-finals': { key: 'round.quarterfinals', rank: 40 },
  '1-4-final': { key: 'round.quarterfinals', rank: 40 },
  'round-of-16': { key: 'round.r16', rank: 30 },
  'oitavos-de-final': { key: 'round.r16', rank: 30 },
  'oitavo-de-final': { key: 'round.r16', rank: 30 },
  'oitavas-de-final': { key: 'round.r16', rank: 30 },
  '8-avos-de-final': { key: 'round.r16', rank: 30 },
  '8-avos-final': { key: 'round.r16', rank: 30 },
  '1-8-finals': { key: 'round.r16', rank: 30 },
  '1-8-final': { key: 'round.r16', rank: 30 },
  'round-of-32': { key: 'round.r32', rank: 20 },
  '1-16-de-final': { key: 'round.r32', rank: 20 },
  '1-16-finals': { key: 'round.r32', rank: 20 },
  '1-16-final': { key: 'round.r32', rank: 20 },
  '16-avos-de-final': { key: 'round.r32', rank: 20 },
  '16-avos-final': { key: 'round.r32', rank: 20 },
  'round-of-64': { key: 'round.r64', rank: 10 },
  '1-32-de-final': { key: 'round.r64', rank: 10 },
  '1-32-finals': { key: 'round.r64', rank: 10 },
  '1-32-final': { key: 'round.r64', rank: 10 },
  '32-avos-de-final': { key: 'round.r64', rank: 10 },
  '32-avos-final': { key: 'round.r64', rank: 10 },
  'round-of-128': { key: 'round.r128', rank: 8 },
  '1-64-de-final': { key: 'round.r128', rank: 8 },
  '1-64-finals': { key: 'round.r128', rank: 8 },
  '1-64-final': { key: 'round.r128', rank: 8 },
  '64-avos-de-final': { key: 'round.r128', rank: 8 },
  '64-avos-final': { key: 'round.r128', rank: 8 },
  'third-place': { key: 'round.third_place', rank: 60 },
  '3rd-place': { key: 'round.third_place', rank: 60 },
  '3rd-place-match': { key: 'round.third_place', rank: 60 },
  'third-place-play-off': { key: 'round.third_place', rank: 60 },
  '3-e-4-lugar': { key: 'round.third_place', rank: 60 },
  '3-lugar': { key: 'round.third_place', rank: 60 },
  'terceiro-lugar': { key: 'round.third_place', rank: 60 },
  'knockout-playoffs': { key: 'round.knockout_playoffs', rank: 25 },
  'knockout-round-play-offs': { key: 'round.knockout_playoffs', rank: 25 },
  'knockout-play-offs': { key: 'round.knockout_playoffs', rank: 25 },
  'knockout-round': { key: 'round.knockout_playoffs', rank: 25 },
  'relegation-playoffs': { key: 'round.knockout_playoffs', rank: 25 },
  'relegation-play-offs': { key: 'round.knockout_playoffs', rank: 25 },
  'promotion-relegation': { key: 'round.knockout_playoffs', rank: 25 },
  'promotion-relegation-play-offs': { key: 'round.knockout_playoffs', rank: 25 },
  'play-offs': { key: 'round.knockout_playoffs', rank: 25 },
  'play-outs': { key: 'round.knockout_playoffs', rank: 25 },
  playouts: { key: 'round.knockout_playoffs', rank: 25 },
  playoffs: { key: 'round.knockout_playoffs', rank: 25 },
  preliminary: { key: 'round.preliminary', rank: 1 },
  'preliminary-round': { key: 'round.preliminary', rank: 1 },
  'ronda-preliminar': { key: 'round.preliminary', rank: 1 },
  'fase-preliminar': { key: 'round.preliminary', rank: 1 },
  'qualifying-round': { key: 'round.preliminary', rank: 1 },
  'league-phase': { key: 'round.league_phase', rank: 2 },
  'fase-de-liga': { key: 'round.league_phase', rank: 2 },
  'group-stage': { key: 'round.group_stage', rank: 2 },
  'fase-de-grupos': { key: 'round.group_stage', rank: 2 },
};

const GENERIC_BRACKET_SLUGS = new Set([
  'chave',
  'bracket',
  'quadro',
  'quadro-eliminatorio',
  'eliminatorias',
  'knockout',
  'regular-season',
]);

const SENTINEL_VALUES = new Set(['', 'unknown', 'n/a', 'none', 'null', 'tbd', 'a def.', 'n.t.b.']);

function normalizeSlug(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const ORDINAL_WORDS = {
  first: 1, primeira: 1, primeiro: 1,
  second: 2, segunda: 2, segundo: 2,
  third: 3, terceira: 3, terceiro: 3,
  fourth: 4, quarta: 4, quarto: 4,
  fifth: 5, quinta: 5, quinto: 5,
  sixth: 6, sexta: 6, sexto: 6,
  seventh: 7, setima: 7, setimo: 7,
  eighth: 8, oitava: 8, oitavo: 8,
};
const ORDINAL_ROUND_RE = /(?:^|-)(\d+)(?:st|nd|rd|th|-[aoe]|[aoe])?-(?:round|eliminatoria|ronda|tour|turno|runde|ronde|fase)(?:-proper|-qualifying)?$/;
const POST_ROUND_RE = /(?:^|-)(?:round|eliminatoria|ronda|tour|turno|runde|ronde|fase)-(\d+)(?:-proper|-qualifying)?$/;
const WORD_ORDINAL_ROUND_RE = /(?:^|-)(first|second|third|fourth|fifth|sixth|seventh|eighth|primeira|primeiro|segunda|segundo|terceira|terceiro|quarta|quarto|quinta|quinto|sexta|sexto|setima|setimo|oitava|oitavo)-(?:round|eliminatoria|ronda|fase)(?:-proper|-qualifying)?$/;

/** Resolve canonical translation key, template vars, and stage rank from a raw round label. */
export function resolveRoundInfo(rawName) {
  const trimmed = String(rawName || '').trim();
  if (!trimmed || SENTINEL_VALUES.has(trimmed.toLowerCase())) {
    return { key: null, vars: null, rank: null, isGeneric: false, fallback: '' };
  }

  const slug = normalizeSlug(trimmed);
  if (slug in ROUND_SLUG_TABLE) {
    const entry = ROUND_SLUG_TABLE[slug];
    return { key: entry.key, vars: null, rank: entry.rank, isGeneric: false, fallback: trimmed };
  }

  if (GENERIC_BRACKET_SLUGS.has(slug)) {
    return { key: 'card.bracket', vars: null, rank: null, isGeneric: true, fallback: trimmed };
  }

  const ordinalMatch = slug.match(ORDINAL_ROUND_RE) || slug.match(POST_ROUND_RE);
  if (ordinalMatch) {
    const num = Number(ordinalMatch[1]);
    if (Number.isFinite(num) && num > 0) {
      return {
        key: 'round.cup_round',
        vars: { n: num },
        rank: 2 + Math.min(num, 7),
        isGeneric: false,
        fallback: trimmed,
      };
    }
  }

  const wordMatch = slug.match(WORD_ORDINAL_ROUND_RE);
  if (wordMatch) {
    const num = ORDINAL_WORDS[wordMatch[1]];
    if (num) {
      return {
        key: 'round.cup_round',
        vars: { n: num },
        rank: 2 + Math.min(num, 7),
        isGeneric: false,
        fallback: trimmed,
      };
    }
  }

  const titleCaseFallback = trimmed.includes('-') && !trimmed.includes(' ')
    ? trimmed.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    : trimmed;

  return { key: null, vars: null, rank: null, isGeneric: false, fallback: titleCaseFallback };
}

function getTiePhase(t) {
  const candidates = [
    t?.season_info,
    t?.match_phase,
    t?.round,
    t?.phase,
    t?.leg1?.season_info,
    t?.leg2?.season_info,
    t?.single?.season_info,
    t?.leg1?.match_phase,
    t?.single?.match_phase,
  ];
  for (const val of candidates) {
    if (val && !SENTINEL_VALUES.has(String(val).trim().toLowerCase())) {
      return val;
    }
  }
  return null;
}

/** Format a localized phase label from a round object, falling back safely to tie metadata and size. */
export function formatBracketRoundLabel(round, translateFn) {
  const rawName = typeof round === 'string' ? round : (round?.name || '');
  const primary = resolveRoundInfo(rawName);
  if (!primary.isGeneric && (primary.key || primary.fallback)) {
    return primary.key ? translateFn(primary.key, primary.vars) : primary.fallback;
  }

  const ties = Array.isArray(round?.ties) ? round.ties : [];
  for (const t of ties) {
    const phase = getTiePhase(t);
    if (phase) {
      const meta = resolveRoundInfo(phase);
      if (!meta.isGeneric && (meta.key || meta.fallback)) {
        return meta.key ? translateFn(meta.key, meta.vars) : meta.fallback;
      }
    }
  }

  const count = ties.length || round?.size || 0;
  if (count === 1) return translateFn('round.final');
  if (count === 2) return translateFn('round.semifinals');
  if (count === 4) return translateFn('round.quarterfinals');
  if (count === 8) return translateFn('round.r16');
  if (count === 16) return translateFn('round.r32');
  return translateFn('card.bracket') || 'Eliminatórias';
}

/** Return numeric stage ordering (lower appears earlier/leftmost in the bracket). */
export function getBracketRoundRank(round) {
  if (typeof round?._rankOverride === 'number') return round._rankOverride;
  const info = resolveRoundInfo(round?.name);
  if (info.rank !== null) return info.rank;

  const tiesCount = Array.isArray(round?.ties) ? round.ties.length : (round?.size || 0);
  if (tiesCount > 0) {
    if (tiesCount === 1) return 90;
    if (tiesCount === 2) return 50;
    if (tiesCount <= 4) return 40;
    if (tiesCount <= 8) return 30;
    if (tiesCount <= 16) return 20;
    return 15;
  }
  return 50;
}

function normalizeTeamKey(raw) {
  const s = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!s || SENTINEL_VALUES.has(s)) return '';
  return s;
}

function teamKeysFor(teamObj) {
  const keys = [];
  const nameKey = normalizeTeamKey(teamObj?.name);
  const abbrevKey = normalizeTeamKey(teamObj?.abbrev);
  if (nameKey) keys.push(nameKey);
  if (abbrevKey && abbrevKey.length >= 2 && abbrevKey !== nameKey) keys.push(abbrevKey);
  return keys;
}

function collectRoundTeamKeys(ties) {
  const set = new Set();
  for (const t of ties || []) {
    for (const k of teamKeysFor(t?.team_a)) set.add(k);
    for (const k of teamKeysFor(t?.team_b)) set.add(k);
    const wk = normalizeTeamKey(t?.winner_team);
    if (wk) set.add(wk);
  }
  return set;
}

function roundsShareTeams(tiesA, tiesB) {
  if (!tiesA?.length || !tiesB?.length) return false;
  const setA = collectRoundTeamKeys(tiesA);
  const setB = collectRoundTeamKeys(tiesB);
  for (const k of setB) {
    if (setA.has(k)) return true;
  }
  return false;
}

function findMatchingTieIndex(ties, used, targetTeamObj) {
  const targetKeys = teamKeysFor(targetTeamObj);
  if (!targetKeys.length) return -1;

  // Prefer tie where targetTeam is explicitly the winner, then either participant.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < ties.length; i++) {
      if (used.has(i)) continue;
      const t = ties[i];
      if (pass === 0) {
        const wk = normalizeTeamKey(t?.winner_team);
        if (wk && targetKeys.includes(wk)) return i;
      } else {
        const keys = [...teamKeysFor(t?.team_a), ...teamKeysFor(t?.team_b)];
        if (keys.some(k => targetKeys.includes(k))) return i;
      }
    }
  }
  return -1;
}

const PARTITION_SCHEMES = {
  23: [
    ['Knockout Playoffs', 0, 8],
    ['Round of 16', 8, 16],
    ['Quarterfinals', 16, 20],
    ['Semifinals', 20, 22],
    ['Final', 22, 23],
  ],
  22: [
    ['Knockout Playoffs', 0, 8],
    ['Round of 16', 8, 16],
    ['Quarterfinals', 16, 20],
    ['Semifinals', 20, 22],
  ],
  15: [
    ['Round of 16', 0, 8],
    ['Quarterfinals', 8, 12],
    ['Semifinals', 12, 14],
    ['Final', 14, 15],
  ],
  14: [
    ['Round of 16', 0, 8],
    ['Quarterfinals', 8, 12],
    ['Semifinals', 12, 14],
  ],
  7: [
    ['Quarterfinals', 0, 4],
    ['Semifinals', 4, 6],
    ['Final', 6, 7],
  ],
  6: [
    ['Quarterfinals', 0, 4],
    ['Semifinals', 4, 6],
  ],
  3: [
    ['Semifinals', 0, 2],
    ['Final', 2, 3],
  ],
};

function partitionSchemeHasProgression(ties, scheme) {
  for (let i = 1; i < scheme.length; i++) {
    const prevTies = ties.slice(scheme[i - 1][1], scheme[i - 1][2]);
    const nextTies = ties.slice(scheme[i][1], scheme[i][2]);
    if (!roundsShareTeams(prevTies, nextTies)) {
      // Allow slices whose teams are still completely TBD/unpopulated
      const nextHasTeams = collectRoundTeamKeys(nextTies).size > 0;
      if (nextHasTeams) return false;
    }
  }
  return true;
}

/** Split monolithic bracket rounds by tie phase metadata or validated knockout slice counts. */
export function normalizeBracketRounds(rawRounds) {
  if (!Array.isArray(rawRounds) || rawRounds.length === 0) return [];

  const normalized = [];
  for (const round of rawRounds) {
    const ties = Array.isArray(round?.ties) ? round.ties : [];
    if (ties.length === 0) {
      normalized.push(round);
      continue;
    }

    const byPhase = new Map();
    const seenPhases = new Set();
    for (const t of ties) {
      const p = getTiePhase(t);
      if (p) seenPhases.add(p);
    }

    if (seenPhases.size > 1) {
      for (const t of ties) {
        const key = getTiePhase(t) || round.name;
        if (!byPhase.has(key)) byPhase.set(key, []);
        byPhase.get(key).push(t);
      }
      for (const [name, pTies] of byPhase.entries()) {
        normalized.push({ ...round, name, size: pTies.length, ties: pTies });
      }
      continue;
    }

    const scheme = PARTITION_SCHEMES[ties.length];
    if (scheme && partitionSchemeHasProgression(ties, scheme)) {
      for (const [name, start, end] of scheme) {
        normalized.push({ ...round, name, size: end - start, ties: ties.slice(start, end) });
      }
    } else {
      normalized.push(round);
    }
  }
  return normalized;
}

/**
 * Reorder feeder round ties backwards from Final -> Semis -> Quarters -> R16 -> Play-offs
 * so SVG bracket connectors visually link actual advancing winners to their next match.
 */
export function alignBracketRounds(rounds) {
  if (!Array.isArray(rounds) || rounds.length <= 1) return rounds || [];
  const aligned = rounds.map(r => ({ ...r, ties: Array.isArray(r?.ties) ? [...r.ties] : [] }));

  for (let r = aligned.length - 1; r >= 1; r--) {
    const nextTies = aligned[r].ties;
    const prevTies = aligned[r - 1].ties;
    if (!nextTies.length || !prevTies.length) continue;
    if (!roundsShareTeams(prevTies, nextTies)) continue;

    if (prevTies.length === nextTies.length * 2) {
      const used = new Set();
      const slots = new Array(prevTies.length).fill(null);

      for (let j = 0; j < nextTies.length; j++) {
        const nt = nextTies[j];
        const idxA = findMatchingTieIndex(prevTies, used, nt?.team_a);
        if (idxA !== -1) {
          used.add(idxA);
          slots[2 * j] = prevTies[idxA];
        }
        const idxB = findMatchingTieIndex(prevTies, used, nt?.team_b);
        if (idxB !== -1) {
          used.add(idxB);
          slots[2 * j + 1] = prevTies[idxB];
        }
      }

      let fallbackCursor = 0;
      for (let k = 0; k < slots.length; k++) {
        if (!slots[k]) {
          while (used.has(fallbackCursor)) fallbackCursor++;
          if (fallbackCursor < prevTies.length) {
            used.add(fallbackCursor);
            slots[k] = prevTies[fallbackCursor];
          }
        }
      }
      aligned[r - 1].ties = slots.filter(Boolean);
    } else if (prevTies.length === nextTies.length) {
      const used = new Set();
      const slots = new Array(prevTies.length).fill(null);

      for (let j = 0; j < nextTies.length; j++) {
        const nt = nextTies[j];
        let idx = findMatchingTieIndex(prevTies, used, nt?.team_a);
        if (idx === -1) idx = findMatchingTieIndex(prevTies, used, nt?.team_b);
        if (idx !== -1) {
          used.add(idx);
          slots[j] = prevTies[idx];
        }
      }

      let fallbackCursor = 0;
      for (let k = 0; k < slots.length; k++) {
        if (!slots[k]) {
          while (used.has(fallbackCursor)) fallbackCursor++;
          if (fallbackCursor < prevTies.length) {
            used.add(fallbackCursor);
            slots[k] = prevTies[fallbackCursor];
          }
        }
      }
      aligned[r - 1].ties = slots.filter(Boolean);
    }
  }

  return aligned;
}

/**
 * Fix false "Semifinals" labels when a disjoint 1-2 tie play-out (e.g. Nations League
 * C/D play-offs) sits alongside a large preliminary/play-off round without progression.
 */
function relabelDisjointPlayoffRounds(sortedRounds) {
  if (sortedRounds.length < 2) return sortedRounds;
  const hasFinal = sortedRounds.some(r => resolveRoundInfo(r?.name).key === 'round.final');
  return sortedRounds.map((round, idx) => {
    const info = resolveRoundInfo(round?.name);
    const ties = round?.ties || [];
    if (info.key !== 'round.semifinals' || hasFinal || idx === 0) return round;

    const prevTies = sortedRounds[idx - 1]?.ties || [];
    const prevLargeAndDisjoint = prevTies.length >= 6 && !roundsShareTeams(prevTies, ties);
    if (!prevLargeAndDisjoint) return round;

    const firstMeta = ties.map(getTiePhase).find(Boolean);
    const metaInfo = firstMeta ? resolveRoundInfo(firstMeta) : null;
    if (metaInfo && metaInfo.key && metaInfo.key !== 'round.semifinals') {
      return { ...round, name: firstMeta, _rankOverride: 95 };
    }
    return { ...round, name: 'Knockout Playoffs', _rankOverride: 95 };
  });
}

function isNationsLeagueCompetition(competition) {
  const slug = normalizeSlug(competition);
  return Boolean(slug && (slug.includes('nations-league') || slug.includes('liga-das-nacoes') || slug.includes('uefa-nations')));
}

function isBucketR32OrR64(roundName) {
  const key = resolveRoundInfo(roundName).key;
  return key === 'round.r32' || key === 'round.r64';
}

function cleanPhaseValue(val) {
  const s = String(val || '').trim();
  if (!s || SENTINEL_VALUES.has(s.toLowerCase())) return '';
  if (normalizeSlug(s) === 'regular-season') return '';
  return s;
}

function findMatchingSchedulePhase(tie, matches) {
  if (!Array.isArray(matches) || !matches.length) return '';
  const ids = [
    tie?.event_id,
    tie?.leg1?.event_id,
    tie?.leg2?.event_id,
    tie?.single?.event_id,
  ].filter(v => v !== null && v !== undefined && v !== '').map(String);

  for (const m of matches) {
    if (!m) continue;
    if (m.event_id != null && ids.includes(String(m.event_id))) {
      const p = cleanPhaseValue(m.season_info || m.match_phase || m.round || m.stage);
      if (p) return p;
    }
  }

  const nameA = tie?.team_a?.name || tie?.leg1?.home_team || tie?.single?.home_team || '';
  const nameB = tie?.team_b?.name || tie?.leg1?.away_team || tie?.single?.away_team || '';
  if (!nameA || !nameB) return '';

  const tieTs = matchTimestamp(tie?.leg1) || matchTimestamp(tie?.single) || matchTimestamp(tie?.leg2);
  let best = '';
  let bestDist = Infinity;

  for (const m of matches) {
    if (!m?.home_team || !m?.away_team) continue;
    const samePair = (
      (teamMatchesName(m.home_team, nameA) && teamMatchesName(m.away_team, nameB)) ||
      (teamMatchesName(m.home_team, nameB) && teamMatchesName(m.away_team, nameA))
    );
    if (!samePair) continue;
    const p = cleanPhaseValue(m.season_info || m.match_phase || m.round || m.stage);
    if (!p) continue;
    const info = resolveRoundInfo(p);
    // Avoid pulling Group Stage onto a knockout tie when both legs and group games exist.
    if (info.key === 'round.group_stage' || info.key === 'round.league_phase') continue;
    const mTs = matchTimestamp(m);
    const dist = (tieTs && mTs) ? Math.abs(tieTs - mTs) : 0;
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  return best;
}

function enrichRoundsFromMatches(rawRounds, matches, isNationsLeague) {
  if (!Array.isArray(rawRounds) || !rawRounds.length || !Array.isArray(matches) || !matches.length) {
    return rawRounds;
  }
  return rawRounds.map(round => {
    const ties = Array.isArray(round?.ties) ? round.ties : [];
    const roundIsGenericOrBucket = resolveRoundInfo(round?.name).isGeneric || (isNationsLeague && isBucketR32OrR64(round?.name));
    if (!ties.length) return round;
    let changed = false;
    const nextTies = ties.map(tie => {
      const existingPhase = getTiePhase(tie);
      const existingGeneric = !existingPhase || resolveRoundInfo(existingPhase).isGeneric || (isNationsLeague && isBucketR32OrR64(existingPhase));
      if (!existingGeneric && !roundIsGenericOrBucket) return tie;
      const matchedPhase = findMatchingSchedulePhase(tie, matches);
      if (!matchedPhase || matchedPhase === existingPhase) return tie;
      changed = true;
      return { ...tie, season_info: matchedPhase };
    });
    return changed ? { ...round, ties: nextTies } : round;
  });
}

function resolveNationsLeagueBuckets(rounds, matches) {
  if (!Array.isArray(rounds) || !rounds.length) return rounds;

  const hasExplicitQF = rounds.some(r => resolveRoundInfo(r?.name).key === 'round.quarterfinals');
  const schedulePhases = (Array.isArray(matches) ? matches : [])
    .map(m => cleanPhaseValue(m?.season_info || m?.match_phase || m?.round || m?.stage))
    .map(p => ({ raw: p, info: resolveRoundInfo(p) }))
    .filter(x => x.info.key && x.info.key !== 'round.group_stage' && x.info.key !== 'round.league_phase' && !isBucketR32OrR64(x.raw));

  const out = [];
  for (const round of rounds) {
    if (!isBucketR32OrR64(round?.name)) {
      out.push(round);
      continue;
    }
    const ties = Array.isArray(round?.ties) ? round.ties : [];
    const enrichedPhases = new Map();
    for (const t of ties) {
      const p = cleanPhaseValue(getTiePhase(t));
      const info = resolveRoundInfo(p);
      if (p && info.key && !isBucketR32OrR64(p)) {
        if (!enrichedPhases.has(info.key)) enrichedPhases.set(info.key, { name: p, ties: [] });
        enrichedPhases.get(info.key).ties.push(t);
      }
    }

    // Only split a 16-tie bucket when multiple distinct real phases (or multiple ties in
    // distinct phases) were positively identified; partial single-match sensors must not
    // isolate 1 team into Quarterfinals while mislabeling the other 3 Quarterfinals as Play-offs.
    const distinctKeys = [...enrichedPhases.keys()];
    if (distinctKeys.length >= 2) {
      const assigned = new Set();
      for (const { name, ties: pTies } of enrichedPhases.values()) {
        pTies.forEach(t => assigned.add(t));
        out.push({ ...round, name, size: pTies.length, ties: pTies });
      }
      const leftover = ties.filter(t => !assigned.has(t));
      if (leftover.length) {
        out.push({ ...round, name: 'Knockout Playoffs', size: leftover.length, ties: leftover, _rankOverride: 95 });
      }
      continue;
    }

    const qfFromSchedule = schedulePhases.find(x => x.info.key === 'round.quarterfinals');
    const firstValidSchedule = schedulePhases[0];
    const qfFromTies = enrichedPhases.get('round.quarterfinals');
    let targetName = 'Knockout Playoffs';
    if (!hasExplicitQF && (qfFromTies || qfFromSchedule || ties.length >= 4)) {
      targetName = qfFromTies?.name || qfFromSchedule?.raw || firstValidSchedule?.raw || 'Quarterfinals';
    } else if (firstValidSchedule && distinctKeys.length === 1) {
      targetName = enrichedPhases.get(distinctKeys[0]).name;
    }
    out.push({ ...round, name: targetName });
  }
  return out;
}

function normalizeTieItem(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.team_a || item.team_b || item.leg1 || item.leg2 || item.single) return item;
  if (!item.home_team && !item.away_team) return null;
  return matchToTie(item);
}

function readPenScore(match, side) {
  if (!match) return null;
  const keys = side === 'home'
    ? ['home_penalty', 'home_penalties', 'home_penalty_score', 'home_shootout', 'home_shootout_score', 'shootout_home', 'penalties_home']
    : ['away_penalty', 'away_penalties', 'away_penalty_score', 'away_shootout', 'away_shootout_score', 'shootout_away', 'penalties_away'];
  for (const k of keys) {
    if (match[k] !== null && match[k] !== undefined && match[k] !== '' && match[k] !== 'N/A') {
      const n = Number(match[k]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function computeSingleMatchWinner(m) {
  const explicit = m?.winner_team || m?.winner;
  if (explicit && !SENTINEL_VALUES.has(String(explicit).trim().toLowerCase())) return explicit;
  if (!isFinishedMatch(m)) return null;
  const hs = Number(m?.home_score);
  const as = Number(m?.away_score);
  if (Number.isFinite(hs) && Number.isFinite(as)) {
    if (hs > as) return m.home_team || null;
    if (as > hs) return m.away_team || null;
    const hp = readPenScore(m, 'home');
    const ap = readPenScore(m, 'away');
    if (hp !== null && ap !== null && hp !== ap) {
      return hp > ap ? (m.home_team || null) : (m.away_team || null);
    }
  }
  return null;
}

function matchToTie(m) {
  const completed = isFinishedMatch(m);
  const cleanLogo = (l) => (l && l !== 'N/A' ? l : '');
  const cleanAbbr = (a) => (a && a !== 'N/A' ? a : '');
  return {
    team_a: { name: m.home_team || '', abbrev: cleanAbbr(m.home_abbrev), logo: cleanLogo(m.home_logo) },
    team_b: { name: m.away_team || '', abbrev: cleanAbbr(m.away_abbrev), logo: cleanLogo(m.away_logo) },
    single: m,
    season_info: cleanPhaseValue(m.season_info || m.match_phase || m.round || m.stage) || undefined,
    winner_team: computeSingleMatchWinner(m),
    completed,
  };
}

function twoLegsToTie(m1, m2) {
  const [leg1, leg2] = [m1, m2].sort((a, b) => (matchTimestamp(a) || 0) - (matchTimestamp(b) || 0));
  const cleanLogo = (l) => (l && l !== 'N/A' ? l : '');
  const cleanAbbr = (a) => (a && a !== 'N/A' ? a : '');
  const teamAName = leg1.home_team || '';
  const teamBName = leg1.away_team || '';
  const done1 = isFinishedMatch(leg1);
  const done2 = isFinishedMatch(leg2);
  const completed = done1 && done2;

  let winner = leg2.winner_team || leg1.winner_team || null;
  let aggregate = null;
  if (done1 || done2) {
    const scoreFor = (leg, name) => {
      if (!leg || !isFinishedMatch(leg)) return 0;
      if (teamMatchesName(leg.home_team, name)) return Number(leg.home_score) || 0;
      if (teamMatchesName(leg.away_team, name)) return Number(leg.away_score) || 0;
      return 0;
    };
    const aggA = scoreFor(leg1, teamAName) + scoreFor(leg2, teamAName);
    const aggB = scoreFor(leg1, teamBName) + scoreFor(leg2, teamBName);
    if (completed) {
      aggregate = `${aggA} - ${aggB}`;
      if (!winner) {
        if (aggA > aggB) winner = teamAName;
        else if (aggB > aggA) winner = teamBName;
        else {
          const leg2AIsHome = teamMatchesName(leg2.home_team, teamAName);
          const pA = readPenScore(leg2, leg2AIsHome ? 'home' : 'away');
          const pB = readPenScore(leg2, leg2AIsHome ? 'away' : 'home');
          if (pA !== null && pB !== null && pA !== pB) winner = pA > pB ? teamAName : teamBName;
        }
      }
    }
  }

  return {
    team_a: { name: teamAName, abbrev: cleanAbbr(leg1.home_abbrev), logo: cleanLogo(leg1.home_logo) },
    team_b: { name: teamBName, abbrev: cleanAbbr(leg1.away_abbrev), logo: cleanLogo(leg1.away_logo) },
    leg1,
    leg2,
    aggregate,
    tied: completed && !winner,
    winner_team: winner,
    season_info: cleanPhaseValue(leg1.season_info || leg2.season_info || leg1.round) || undefined,
    completed,
  };
}

/** Synthesize knockout rounds from flat match lists (e.g., Taça de Portugal match_day / team_matches sensors). */
export function buildRoundsFromMatches(matches, options = {}) {
  const list = Array.isArray(matches) ? matches.filter(m => m && (m.home_team || m.away_team)) : [];
  if (!list.length) return [];

  const seenIds = new Set();
  const deduped = [];
  for (const m of list) {
    const key = m.event_id != null && m.event_id !== ''
      ? `id:${m.event_id}`
      : `${m.date_iso || m.date || ''}:${normalizeTeamKey(m.home_team)}:${normalizeTeamKey(m.away_team)}`;
    if (seenIds.has(key)) continue;
    seenIds.add(key);
    deduped.push(m);
  }

  let filtered = deduped;
  const targetComp = cleanPhaseValue(options.filterCompetition || options.competition);
  if (targetComp) {
    const compSlug = normalizeSlug(targetComp);
    const distinctComps = new Set(
      deduped.map(m => normalizeSlug(m.league_name || m.competition_name)).filter(Boolean)
    );
    const shouldFilter = Boolean(options.filterCompetition) || (options.sensorType === 'team_matches_mixed' && distinctComps.size > 1);
    if (shouldFilter) {
      const matched = deduped.filter(m => {
        const ms = normalizeSlug(m.league_name || m.competition_name);
        return ms && (ms === compSlug || ms.includes(compSlug) || compSlug.includes(ms));
      });
      if (matched.length) filtered = matched;
    }
  }

  const getMatchRoundLabel = (m) => {
    const raw = m.season_info || m.round || m.match_phase || m.stage || m.stage_name || m.round_name || '';
    const cleaned = cleanPhaseValue(raw);
    if (cleaned) return cleaned;
    const wk = Number(m.week_number);
    if (Number.isFinite(wk) && wk > 0) return `Round ${wk}`;
    return cleanPhaseValue(options.fallbackRoundName) || 'Eliminatórias';
  };

  const groups = new Map();
  for (const m of filtered) {
    const label = getMatchRoundLabel(m);
    const slug = normalizeSlug(label) || 'knockout';
    if (!groups.has(slug)) groups.set(slug, { name: label, matches: [] });
    groups.get(slug).matches.push(m);
  }

  const rounds = [];
  for (const { name, matches: rMatches } of groups.values()) {
    const sortedMatches = [...rMatches].sort((a, b) => (matchTimestamp(a) || 0) - (matchTimestamp(b) || 0));
    const pairBuckets = new Map();
    for (const m of sortedMatches) {
      const pairKey = [normalizeTeamKey(m.home_team), normalizeTeamKey(m.away_team)].sort().join('::');
      if (!pairBuckets.has(pairKey)) pairBuckets.set(pairKey, []);
      pairBuckets.get(pairKey).push(m);
    }
    const ties = [];
    for (const bucket of pairBuckets.values()) {
      if (bucket.length === 2 && !teamMatchesName(bucket[0].home_team, bucket[1].home_team)) {
        ties.push(twoLegsToTie(bucket[0], bucket[1]));
      } else {
        for (const m of bucket) ties.push(matchToTie(m));
      }
    }
    rounds.push({ name, size: ties.length, ties });
  }
  return rounds;
}

/** Extract and normalize raw bracket rounds from rounds/bracket/cup_rounds or fallback matches. */
export function extractRawBracketRounds(attrs, matchesFallback = [], options = {}) {
  const a = attrs || {};
  const candidates = [a.rounds, a.bracket, a.cup_rounds, a.knockout_rounds];
  let rawList = [];

  for (const cand of candidates) {
    if (!cand) continue;
    if (Array.isArray(cand) && cand.length) {
      const first = cand[0];
      if (first && (Array.isArray(first.ties) || Array.isArray(first.matches) || Array.isArray(first.fixtures))) {
        rawList = cand.map(r => ({
          ...r,
          ties: (r.ties || r.matches || r.fixtures || []).map(normalizeTieItem).filter(Boolean),
        }));
      } else {
        const ties = cand.map(normalizeTieItem).filter(Boolean);
        if (ties.length) rawList = [{ name: a.current_round || a.season_info || 'Eliminatórias', size: ties.length, ties }];
      }
      if (rawList.some(r => r.ties?.length)) break;
    } else if (cand && typeof cand === 'object' && !Array.isArray(cand)) {
      if (Array.isArray(cand.rounds) && cand.rounds.length) {
        rawList = cand.rounds.map(r => ({
          ...r,
          ties: (r.ties || r.matches || r.fixtures || []).map(normalizeTieItem).filter(Boolean),
        }));
      } else if (Array.isArray(cand.ties) && cand.ties.length) {
        const ties = cand.ties.map(normalizeTieItem).filter(Boolean);
        rawList = [{ name: cand.name || a.current_round || 'Eliminatórias', size: ties.length, ties }];
      } else if (Array.isArray(cand.matches) && cand.matches.length) {
        rawList = buildRoundsFromMatches(cand.matches, options);
      } else {
        const dictRounds = Object.entries(cand)
          .filter(([, val]) => Array.isArray(val) && val.length)
          .map(([name, val]) => {
            const ties = val.map(normalizeTieItem).filter(Boolean);
            return { name, size: ties.length, ties };
          })
          .filter(r => r.ties.length);
        if (dictRounds.length) rawList = dictRounds;
      }
      if (rawList.some(r => r.ties?.length)) break;
    }
  }

  if (rawList.some(r => r.ties?.length)) return rawList;

  const pool = [
    ...(Array.isArray(matchesFallback) ? matchesFallback : []),
    ...(Array.isArray(a.matches) ? a.matches : []),
    ...(Array.isArray(a.upcoming_matches) ? a.upcoming_matches : []),
    ...(Array.isArray(a.previous_matches) ? a.previous_matches : []),
  ];
  return buildRoundsFromMatches(pool, {
    ...options,
    sensorType: a.sensor_type || options.sensorType,
    fallbackRoundName: a.current_round || a.round || a.season_info || options.fallbackRoundName,
  });
}

/** Normalize, chronologically sort, and progression-align tournament rounds. */
export function sortBracketRounds(rawRounds, options = {}) {
  const isNationsLeague = isNationsLeagueCompetition(options.competition);
  const enriched = enrichRoundsFromMatches(rawRounds, options.matches, isNationsLeague);
  const normalized = normalizeBracketRounds(enriched);
  const nlResolved = isNationsLeague
    ? resolveNationsLeagueBuckets(normalized, options.matches)
    : normalized;
  const sorted = [...nlResolved].sort(
    (a, b) => getBracketRoundRank(a) - getBracketRoundRank(b)
  );
  const relabeled = relabelDisjointPlayoffRounds(sorted);
  const withDisjointOrder = isNationsLeague
    ? relabeled.map(round => {
        if (resolveRoundInfo(round?.name).key !== 'round.knockout_playoffs') return round;
        const qf = relabeled.find(r => resolveRoundInfo(r?.name).key === 'round.quarterfinals');
        const sf = relabeled.find(r => resolveRoundInfo(r?.name).key === 'round.semifinals');
        const feedsMain = (qf && roundsShareTeams(round.ties, qf.ties)) || (sf && roundsShareTeams(round.ties, sf.ties));
        return feedsMain ? round : { ...round, _rankOverride: 95 };
      })
    : relabeled;
  const finalSorted = [...withDisjointOrder].sort(
    (a, b) => getBracketRoundRank(a) - getBracketRoundRank(b)
  );
  return alignBracketRounds(finalSorted);
}

/** Determine if two rounds actually form a 2-to-1 tournament bracket progression step. */
export function shouldConnectRounds(currRound, nextRound) {
  if (!currRound || !nextRound) return false;
  const currTies = currRound.ties || [];
  const nextTies = nextRound.ties || [];
  if (currTies.length !== nextTies.length * 2 || nextTies.length <= 0) return false;

  const nextHasTeams = collectRoundTeamKeys(nextTies).size > 0;
  if (!nextHasTeams) return true;
  return roundsShareTeams(currTies, nextTies);
}

/** Classify play/display state for a tie card so unplayed fixtures never render fake 0-0 / tied badges. */
export function classifyTieState(tie, aSingle = null, bSingle = null, aL1 = null, aL2 = null) {
  const leg1 = tie?.leg1;
  const leg2 = tie?.leg2;
  const single = tie?.single;

  const isLive = Boolean(leg1?.state === 'in' || leg2?.state === 'in' || single?.state === 'in');
  const isPending = !leg1 && !leg2 && !single;
  const hasMatchStarted = (m) => Boolean(m && m.state && m.state !== 'pre');
  const legPlayedScore = (leg, s) => s !== null && leg?.state !== 'pre';

  const anyPlayed = Boolean(
    hasMatchStarted(leg1) ||
    hasMatchStarted(leg2) ||
    hasMatchStarted(single) ||
    legPlayedScore(single, aSingle) ||
    legPlayedScore(single, bSingle) ||
    legPlayedScore(leg1, aL1) ||
    legPlayedScore(leg2, aL2) ||
    tie?.completed
  );
  const isTwoLegs = Boolean(!single && (leg1 || leg2 || (aL1 !== null && aL2 !== null)));
  const showScoreBoxes = isTwoLegs || Boolean(
    single && (anyPlayed || isLive || aSingle !== null || bSingle !== null)
  );
  const showTiedAgg = Boolean(isTwoLegs && !tie?.aggregate && tie?.tied && !isPending && anyPlayed);

  return { isLive, isPending, isTwoLegs, anyPlayed, showScoreBoxes, showTiedAgg };
}
