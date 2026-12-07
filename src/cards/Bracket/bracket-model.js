/**
 * Pure model helpers for Tournament / Bracket round parsing, sorting,
 * partitioning, team-progression tree alignment, and tie state classification.
 */

const ROUND_SLUG_TABLE = {
  final: { key: 'round.final', rank: 90 },
  finals: { key: 'round.final', rank: 90 },
  semifinals: { key: 'round.semifinals', rank: 50 },
  'semi-finals': { key: 'round.semifinals', rank: 50 },
  semifinal: { key: 'round.semifinals', rank: 50 },
  'meias-finais': { key: 'round.semifinals', rank: 50 },
  'meia-final': { key: 'round.semifinals', rank: 50 },
  '1-2-finals': { key: 'round.semifinals', rank: 50 },
  quarterfinals: { key: 'round.quarterfinals', rank: 40 },
  'quarter-finals': { key: 'round.quarterfinals', rank: 40 },
  'quartos-de-final': { key: 'round.quarterfinals', rank: 40 },
  'quartas-de-final': { key: 'round.quarterfinals', rank: 40 },
  '1-4-finals': { key: 'round.quarterfinals', rank: 40 },
  'round-of-16': { key: 'round.r16', rank: 30 },
  'oitavos-de-final': { key: 'round.r16', rank: 30 },
  'oitavas-de-final': { key: 'round.r16', rank: 30 },
  '1-8-finals': { key: 'round.r16', rank: 30 },
  'round-of-32': { key: 'round.r32', rank: 20 },
  '1-16-de-final': { key: 'round.r32', rank: 20 },
  '1-16-finals': { key: 'round.r32', rank: 20 },
  '16-avos-de-final': { key: 'round.r32', rank: 20 },
  'round-of-64': { key: 'round.r64', rank: 10 },
  '1-32-de-final': { key: 'round.r64', rank: 10 },
  '1-32-finals': { key: 'round.r64', rank: 10 },
  '32-avos-de-final': { key: 'round.r64', rank: 10 },
  'third-place': { key: 'round.third_place', rank: 60 },
  '3rd-place': { key: 'round.third_place', rank: 60 },
  '3rd-place-match': { key: 'round.third_place', rank: 60 },
  '3-e-4-lugar': { key: 'round.third_place', rank: 60 },
  '3-lugar': { key: 'round.third_place', rank: 60 },
  'terceiro-lugar': { key: 'round.third_place', rank: 60 },
  'knockout-playoffs': { key: 'round.knockout_playoffs', rank: 25 },
  'knockout-round-play-offs': { key: 'round.knockout_playoffs', rank: 25 },
  'knockout-play-offs': { key: 'round.knockout_playoffs', rank: 25 },
  'knockout-round': { key: 'round.knockout_playoffs', rank: 25 },
  'relegation-playoffs': { key: 'round.knockout_playoffs', rank: 25 },
  'promotion-relegation': { key: 'round.knockout_playoffs', rank: 25 },
  'play-offs': { key: 'round.knockout_playoffs', rank: 25 },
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

const ORDINAL_ROUND_RE = /^(?:(\d+)(?:st|nd|rd|th|a|e|o)?-(?:round|eliminatoria|ronda|tour|turno|runde)|round-(\d+))$/;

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

  const ordinalMatch = slug.match(ORDINAL_ROUND_RE);
  if (ordinalMatch) {
    const num = Number(ordinalMatch[1] || ordinalMatch[2]);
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
      return { ...round, name: firstMeta };
    }
    return { ...round, name: 'Knockout Playoffs' };
  });
}

/** Normalize, chronologically sort, and progression-align tournament rounds. */
export function sortBracketRounds(rawRounds) {
  const sorted = [...normalizeBracketRounds(rawRounds)].sort(
    (a, b) => getBracketRoundRank(a) - getBracketRoundRank(b)
  );
  const relabeled = relabelDisjointPlayoffRounds(sorted).sort(
    (a, b) => getBracketRoundRank(a) - getBracketRoundRank(b)
  );
  return alignBracketRounds(relabeled);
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
