/**
 * Pure model helpers for Tournament / Bracket round parsing, sorting,
 * partitioning, and tie state classification.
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
]);

const SENTINEL_VALUES = new Set(['', 'unknown', 'n/a', 'none', 'null']);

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

/** Format a localized phase label from a round object, falling back safely to tie metadata and size. */
export function formatBracketRoundLabel(round, translateFn) {
  const rawName = typeof round === 'string' ? round : (round?.name || '');
  const primary = resolveRoundInfo(rawName);
  if (!primary.isGeneric && (primary.key || primary.fallback)) {
    return primary.key ? translateFn(primary.key, primary.vars) : primary.fallback;
  }

  const ties = Array.isArray(round?.ties) ? round.ties : [];
  const firstWithInfo = ties.find(t => (
    (t?.season_info && !SENTINEL_VALUES.has(String(t.season_info).toLowerCase())) ||
    (t?.match_phase && !SENTINEL_VALUES.has(String(t.match_phase).toLowerCase()))
  ));
  if (firstWithInfo) {
    const meta = resolveRoundInfo(firstWithInfo.season_info || firstWithInfo.match_phase);
    if (!meta.isGeneric && (meta.key || meta.fallback)) {
      return meta.key ? translateFn(meta.key, meta.vars) : meta.fallback;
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

/** Split monolithic bracket rounds by tie phase metadata or standard knockout slice counts. */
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
    let distinctCount = 0;
    const seen = new Set();
    for (const t of ties) {
      const p = t.season_info || t.match_phase || t.round || t.phase;
      if (p && !SENTINEL_VALUES.has(String(p).trim().toLowerCase()) && !seen.has(p)) {
        seen.add(p);
        distinctCount++;
      }
    }

    if (distinctCount > 1) {
      for (const t of ties) {
        const key = t.season_info || t.match_phase || t.round || t.phase || round.name;
        if (!byPhase.has(key)) byPhase.set(key, []);
        byPhase.get(key).push(t);
      }
      for (const [name, pTies] of byPhase.entries()) {
        normalized.push({ ...round, name, size: pTies.length, ties: pTies });
      }
      continue;
    }

    const scheme = PARTITION_SCHEMES[ties.length];
    if (scheme) {
      for (const [name, start, end] of scheme) {
        normalized.push({ ...round, name, size: end - start, ties: ties.slice(start, end) });
      }
    } else {
      normalized.push(round);
    }
  }
  return normalized;
}

/** Normalize and chronologically sort tournament rounds from earliest stage to Final. */
export function sortBracketRounds(rawRounds) {
  return [...normalizeBracketRounds(rawRounds)].sort(
    (a, b) => getBracketRoundRank(a) - getBracketRoundRank(b)
  );
}

/** Classify play/display state for a tie card so pending fixtures stay clutter-free. */
export function classifyTieState(tie, aSingle = null, bSingle = null, aL1 = null, aL2 = null) {
  const leg1 = tie?.leg1;
  const leg2 = tie?.leg2;
  const single = tie?.single;

  const isLive = Boolean(leg1?.state === 'in' || leg2?.state === 'in' || single?.state === 'in');
  const isPending = !leg1 && !leg2 && !single;
  const hasMatchStarted = (m) => Boolean(m && m.state && m.state !== 'pre');
  const anyPlayed = Boolean(
    hasMatchStarted(leg1) ||
    hasMatchStarted(leg2) ||
    hasMatchStarted(single) ||
    aSingle !== null || bSingle !== null || aL1 !== null || aL2 !== null || tie?.completed
  );
  const isTwoLegs = Boolean(!single && (leg1 || leg2 || (aL1 !== null && aL2 !== null)));
  const showScoreBoxes = isTwoLegs || Boolean(
    single && (anyPlayed || isLive || aSingle !== null || bSingle !== null)
  );
  const showTiedAgg = Boolean(!tie?.aggregate && tie?.tied && !isPending && anyPlayed);

  return { isLive, isPending, isTwoLegs, anyPlayed, showScoreBoxes, showTiedAgg };
}
