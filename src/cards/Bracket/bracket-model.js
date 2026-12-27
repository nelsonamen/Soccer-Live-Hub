/**
 * Pure, competition-agnostic model helpers for Tournament / Bracket round
 * parsing, season/competition filtering, track separation (main knockout rounds
 * vs parallel promotion/relegation play-offs), progression alignment, generic
 * advancing-winner inference, and match-based cup synthesis.
 */
import { isFinishedMatch, matchTimestamp } from '../shared-match-order.js';
import {
  sameTeamRef,
  teamMatchesName,
  extractSeasonContext,
  extractSeasonKey,
  matchesSeasonAndCompetition,
  filterItemsByContext,
  resolveMatchOutcome,
  resolveTieOutcome,
} from '../shared-match-result.js';
import { repairGluedPhaseWords } from '../shared-localization.js';

const ROUND_SLUG_TABLE = {
  final: { key: 'round.final', rank: 90, track: 'main' },
  finals: { key: 'round.final', rank: 90, track: 'main' },
  semifinals: { key: 'round.semifinals', rank: 50, track: 'main' },
  'semi-finals': { key: 'round.semifinals', rank: 50, track: 'main' },
  semifinal: { key: 'round.semifinals', rank: 50, track: 'main' },
  'semi-final': { key: 'round.semifinals', rank: 50, track: 'main' },
  'meias-finais': { key: 'round.semifinals', rank: 50, track: 'main' },
  'meia-final': { key: 'round.semifinals', rank: 50, track: 'main' },
  '1-2-finals': { key: 'round.semifinals', rank: 50, track: 'main' },
  '1-2-final': { key: 'round.semifinals', rank: 50, track: 'main' },
  quarterfinals: { key: 'round.quarterfinals', rank: 40, track: 'main' },
  'quarter-finals': { key: 'round.quarterfinals', rank: 40, track: 'main' },
  quarterfinal: { key: 'round.quarterfinals', rank: 40, track: 'main' },
  'quarter-final': { key: 'round.quarterfinals', rank: 40, track: 'main' },
  'quartos-de-final': { key: 'round.quarterfinals', rank: 40, track: 'main' },
  'quarto-de-final': { key: 'round.quarterfinals', rank: 40, track: 'main' },
  'quartas-de-final': { key: 'round.quarterfinals', rank: 40, track: 'main' },
  '1-4-finals': { key: 'round.quarterfinals', rank: 40, track: 'main' },
  '1-4-final': { key: 'round.quarterfinals', rank: 40, track: 'main' },
  'round-of-16': { key: 'round.r16', rank: 30, track: 'main' },
  'oitavos-de-final': { key: 'round.r16', rank: 30, track: 'main' },
  'oitavo-de-final': { key: 'round.r16', rank: 30, track: 'main' },
  'oitavas-de-final': { key: 'round.r16', rank: 30, track: 'main' },
  '8-avos-de-final': { key: 'round.r16', rank: 30, track: 'main' },
  '8-avos-final': { key: 'round.r16', rank: 30, track: 'main' },
  '1-8-finals': { key: 'round.r16', rank: 30, track: 'main' },
  '1-8-final': { key: 'round.r16', rank: 30, track: 'main' },
  'round-of-32': { key: 'round.r32', rank: 20, track: 'main' },
  '1-16-de-final': { key: 'round.r32', rank: 20, track: 'main' },
  '1-16-finals': { key: 'round.r32', rank: 20, track: 'main' },
  '1-16-final': { key: 'round.r32', rank: 20, track: 'main' },
  '16-avos-de-final': { key: 'round.r32', rank: 20, track: 'main' },
  '16-avos-final': { key: 'round.r32', rank: 20, track: 'main' },
  'round-of-64': { key: 'round.r64', rank: 10, track: 'main' },
  '1-32-de-final': { key: 'round.r64', rank: 10, track: 'main' },
  '1-32-finals': { key: 'round.r64', rank: 10, track: 'main' },
  '1-32-final': { key: 'round.r64', rank: 10, track: 'main' },
  '32-avos-de-final': { key: 'round.r64', rank: 10, track: 'main' },
  '32-avos-final': { key: 'round.r64', rank: 10, track: 'main' },
  'round-of-128': { key: 'round.r128', rank: 8, track: 'main' },
  '1-64-de-final': { key: 'round.r128', rank: 8, track: 'main' },
  '1-64-finals': { key: 'round.r128', rank: 8, track: 'main' },
  '1-64-final': { key: 'round.r128', rank: 8, track: 'main' },
  '64-avos-de-final': { key: 'round.r128', rank: 8, track: 'main' },
  '64-avos-final': { key: 'round.r128', rank: 8, track: 'main' },
  'third-place': { key: 'round.third_place', rank: 85, track: 'placement' },
  '3rd-place': { key: 'round.third_place', rank: 85, track: 'placement' },
  '3rd-place-match': { key: 'round.third_place', rank: 85, track: 'placement' },
  'third-place-play-off': { key: 'round.third_place', rank: 85, track: 'placement' },
  '3-e-4-lugar': { key: 'round.third_place', rank: 85, track: 'placement' },
  '3-lugar': { key: 'round.third_place', rank: 85, track: 'placement' },
  'terceiro-lugar': { key: 'round.third_place', rank: 85, track: 'placement' },
  'knockout-playoffs': { key: 'round.knockout_playoffs', rank: 25, track: 'main' },
  'knockout-play-offs': { key: 'round.knockout_playoffs', rank: 25, track: 'main' },
  'knockout-round-play-offs': { key: 'round.knockout_playoffs', rank: 25, track: 'main' },
  'knockout-round-playoffs': { key: 'round.knockout_playoffs', rank: 25, track: 'main' },
  'knockout-round': { key: 'round.knockout_playoffs', rank: 25, track: 'main' },
  'play-offs': { key: 'round.knockout_playoffs', rank: 25, track: 'main' },
  playoffs: { key: 'round.knockout_playoffs', rank: 25, track: 'main' },
  'promotion-relegation': { key: 'round.promotion_relegation_playoffs', rank: 95, track: 'parallel_playoff' },
  'promotion-relegation-playoffs': { key: 'round.promotion_relegation_playoffs', rank: 95, track: 'parallel_playoff' },
  'promotion-relegation-play-offs': { key: 'round.promotion_relegation_playoffs', rank: 95, track: 'parallel_playoff' },
  'relegation-playoffs': { key: 'round.relegation_playoffs', rank: 96, track: 'parallel_playoff' },
  'relegation-play-offs': { key: 'round.relegation_playoffs', rank: 96, track: 'parallel_playoff' },
  'promotion-playoffs': { key: 'round.promotion_playoffs', rank: 94, track: 'parallel_playoff' },
  'promotion-play-offs': { key: 'round.promotion_playoffs', rank: 94, track: 'parallel_playoff' },
  'play-outs': { key: 'round.play_outs', rank: 97, track: 'parallel_playoff' },
  playouts: { key: 'round.play_outs', rank: 97, track: 'parallel_playoff' },
  preliminary: { key: 'round.preliminary', rank: 1, track: 'main' },
  'preliminary-round': { key: 'round.preliminary', rank: 1, track: 'main' },
  'ronda-preliminar': { key: 'round.preliminary', rank: 1, track: 'main' },
  'fase-preliminar': { key: 'round.preliminary', rank: 1, track: 'main' },
  'qualifying-round': { key: 'round.preliminary', rank: 1, track: 'main' },
  'league-phase': { key: 'round.league_phase', rank: 2, track: 'group' },
  'fase-de-liga': { key: 'round.league_phase', rank: 2, track: 'group' },
  'group-stage': { key: 'round.group_stage', rank: 2, track: 'group' },
  'fase-de-grupos': { key: 'round.group_stage', rank: 2, track: 'group' },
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
const DIVISION_PAIR_RE = /\b(?:league|liga|division|divis[aã]o|ligue|divisie|lega)\s+([a-d])\s*(?:\/|-|vs\.?)\s*([a-d])\b/i;

function extractDivisionLabel(raw) {
  const m = String(raw || '').match(DIVISION_PAIR_RE);
  if (!m) return null;
  return `${m[1].toUpperCase()}/${m[2].toUpperCase()}`;
}

/**
 * Resolve canonical translation key, vars, stage rank, track, and optional
 * division strictly from official round metadata (never from array size).
 */
export function resolveRoundInfo(rawName) {
  const repaired = repairGluedPhaseWords(rawName);
  const trimmed = repaired.trim();
  if (!trimmed || SENTINEL_VALUES.has(trimmed.toLowerCase())) {
    return { key: null, vars: null, rank: null, track: 'main', division: null, isGeneric: false, fallback: '' };
  }

  const division = extractDivisionLabel(trimmed);
  const slug = normalizeSlug(trimmed);
  if (slug in ROUND_SLUG_TABLE) {
    const entry = ROUND_SLUG_TABLE[slug];
    return { key: entry.key, vars: null, rank: entry.rank, track: entry.track, division, isGeneric: false, fallback: trimmed };
  }

  if (GENERIC_BRACKET_SLUGS.has(slug)) {
    return { key: 'card.bracket', vars: null, rank: null, track: 'main', division, isGeneric: true, fallback: trimmed };
  }

  // Generic pattern matching for promotion/relegation/play-out tracks (including division prefixes/suffixes).
  if (/promotion.*relegation|subida.*descida|ascenso.*descenso|promotie.*degradatie|promozione.*retrocessione|promotion.*relegation|auf.*abstieg/.test(slug)) {
    return { key: 'round.promotion_relegation_playoffs', vars: null, rank: 95, track: 'parallel_playoff', division, isGeneric: false, fallback: trimmed };
  }
  if (/relegation.*play-?off|descida.*play-?off|descenso.*play-?off|degradatie.*play-?off|retrocessione.*play-?off|relegation.*play-?out/.test(slug)) {
    return { key: 'round.relegation_playoffs', vars: null, rank: 96, track: 'parallel_playoff', division, isGeneric: false, fallback: trimmed };
  }
  if (/promotion.*play-?off|subida.*play-?off|ascenso.*play-?off|promotie.*play-?off|promozione.*play-?off/.test(slug)) {
    return { key: 'round.promotion_playoffs', vars: null, rank: 94, track: 'parallel_playoff', division, isGeneric: false, fallback: trimmed };
  }
  if (/\bplay-?outs?\b/.test(slug)) {
    return { key: 'round.play_outs', vars: null, rank: 97, track: 'parallel_playoff', division, isGeneric: false, fallback: trimmed };
  }

  const ordinalMatch = slug.match(ORDINAL_ROUND_RE) || slug.match(POST_ROUND_RE);
  if (ordinalMatch) {
    const num = Number(ordinalMatch[1]);
    if (Number.isFinite(num) && num > 0) {
      return {
        key: 'round.cup_round',
        vars: { n: num },
        rank: 2 + Math.min(num, 20),
        track: 'main',
        division,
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
        rank: 2 + Math.min(num, 20),
        track: 'main',
        division,
        isGeneric: false,
        fallback: trimmed,
      };
    }
  }

  const titleCaseFallback = trimmed.includes('-') && !trimmed.includes(' ')
    ? trimmed.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    : trimmed;

  return { key: null, vars: null, rank: null, track: 'main', division, isGeneric: false, fallback: titleCaseFallback };
}

function getTiePhase(t) {
  const candidates = [
    t?.season_info,
    t?.group,
    t?.round,
    t?.phase,
    t?.match_phase && !['finished', 'live', 'upcoming', 'scheduled'].includes(String(t.match_phase).toLowerCase()) ? t.match_phase : null,
    t?.leg1?.season_info,
    t?.leg2?.season_info,
    t?.single?.season_info,
    t?.leg1?.group,
    t?.single?.group,
  ];
  for (const val of candidates) {
    if (val && !SENTINEL_VALUES.has(String(val).trim().toLowerCase())) {
      return val;
    }
  }
  return null;
}

function getTieDivision(t) {
  const explicit = t?.division || t?.league_pair || t?.sub_round || t?.single?.division || t?.leg1?.division;
  if (explicit && !SENTINEL_VALUES.has(String(explicit).trim().toLowerCase())) {
    return extractDivisionLabel(explicit) || String(explicit).trim();
  }
  const phase = getTiePhase(t) || '';
  return extractDivisionLabel(phase) || extractDivisionLabel(t?.group || t?.leg1?.group || t?.single?.group || '');
}

/**
 * Format a localized phase label from round/tie metadata only.
 * Never guesses "Semifinals" / "Final" / "R32" from array length.
 */
export function formatBracketRoundLabel(round, translateFn) {
  const rawName = typeof round === 'string' ? round : (round?.name || '');
  const primary = resolveRoundInfo(rawName);
  const appendDiv = (label, div) => {
    if (!div) return label;
    const divPrefix = translateFn('bracket.division', { div });
    const divText = (divPrefix && divPrefix !== 'bracket.division') ? divPrefix : div;
    return `${label} · ${divText}`;
  };

  if (!primary.isGeneric && (primary.key || primary.fallback)) {
    const base = primary.key ? translateFn(primary.key, primary.vars) : primary.fallback;
    return appendDiv(base, round?.division || primary.division);
  }

  const ties = Array.isArray(round?.ties) ? round.ties : [];
  for (const t of ties) {
    const phase = getTiePhase(t);
    if (phase) {
      const meta = resolveRoundInfo(phase);
      if (!meta.isGeneric && (meta.key || meta.fallback)) {
        const base = meta.key ? translateFn(meta.key, meta.vars) : meta.fallback;
        return appendDiv(base, round?.division || meta.division);
      }
    }
  }

  return translateFn('card.bracket') || 'Eliminatórias';
}

function roundEarliestTimestamp(round) {
  let minTs = Infinity;
  for (const t of (round?.ties || [])) {
    const ts = matchTimestamp(t?.single) || matchTimestamp(t?.leg1) || matchTimestamp(t?.leg2) || matchTimestamp({ date: t?.first_leg_date });
    if (ts && ts < minTs) minTs = ts;
  }
  return minTs === Infinity ? null : minTs;
}

/** Return numeric stage ordering from official metadata or chronology (never array length). */
export function getBracketRoundRank(round) {
  if (typeof round?._rankOverride === 'number') return round._rankOverride;
  if (Number.isFinite(Number(round?.round_order))) return Number(round.round_order);
  if (Number.isFinite(Number(round?.round_number))) return 2 + Math.min(Number(round.round_number), 20);

  const info = resolveRoundInfo(round?.name);
  if (info.rank !== null) return info.rank;

  const ties = Array.isArray(round?.ties) ? round.ties : [];
  for (const t of ties) {
    const p = getTiePhase(t);
    if (p) {
      const meta = resolveRoundInfo(p);
      if (meta.rank !== null) return meta.rank;
    }
  }

  return 60;
}

function getRoundTrack(round) {
  if (round?.track) return round.track;
  const info = resolveRoundInfo(round?.name);
  if (!info.isGeneric && info.key) return info.track;
  const firstPhase = (round?.ties || []).map(getTiePhase).find(Boolean);
  if (firstPhase) return resolveRoundInfo(firstPhase).track;
  return 'main';
}

function teamRefsFor(tie) {
  const refs = [];
  if (tie?.team_a?.name || tie?.team_a?.id != null) refs.push(tie.team_a);
  if (tie?.team_b?.name || tie?.team_b?.id != null) refs.push(tie.team_b);
  if (tie?.winner_team) refs.push({ name: tie.winner_team });
  return refs;
}

function collectRoundTeamRefs(ties) {
  const refs = [];
  for (const t of ties || []) refs.push(...teamRefsFor(t));
  return refs;
}

function roundsShareTeams(tiesA, tiesB) {
  if (!tiesA?.length || !tiesB?.length) return false;
  const refsA = collectRoundTeamRefs(tiesA);
  const refsB = collectRoundTeamRefs(tiesB);
  return refsB.some(rb => refsA.some(ra => sameTeamRef(ra, rb)));
}

function findMatchingTieIndex(ties, used, targetTeamObj) {
  if (!targetTeamObj?.name && targetTeamObj?.id == null) return -1;
  // Prefer tie where targetTeam is explicitly the winner, then either participant.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < ties.length; i++) {
      if (used.has(i)) continue;
      const t = ties[i];
      if (pass === 0) {
        if (t?.winner_team && sameTeamRef(t.winner_team, targetTeamObj)) return i;
      } else {
        if (sameTeamRef(t?.team_a, targetTeamObj) || sameTeamRef(t?.team_b, targetTeamObj)) return i;
      }
    }
  }
  return -1;
}

/**
 * Split monolithic rounds strictly when ties carry distinct official phase
 * metadata (never slicing arrays by index or guessing rounds from count).
 */
export function normalizeBracketRounds(rawRounds) {
  if (!Array.isArray(rawRounds) || rawRounds.length === 0) return [];

  const normalized = [];
  for (const round of rawRounds) {
    const ties = Array.isArray(round?.ties) ? round.ties : [];
    if (ties.length === 0) {
      normalized.push({ ...round, track: getRoundTrack(round) });
      continue;
    }

    const seenPhases = new Set();
    for (const t of ties) {
      const p = getTiePhase(t);
      if (p) seenPhases.add(normalizeSlug(p));
    }

    if (seenPhases.size > 1) {
      const byPhase = new Map();
      for (const t of ties) {
        const rawLabel = getTiePhase(t) || round.name;
        const key = normalizeSlug(rawLabel) || normalizeSlug(round.name);
        if (!byPhase.has(key)) byPhase.set(key, { name: rawLabel, ties: [] });
        byPhase.get(key).ties.push(t);
      }
      for (const { name, ties: pTies } of byPhase.values()) {
        const info = resolveRoundInfo(name);
        normalized.push({ ...round, name, size: pTies.length, ties: pTies, track: info.track, division: info.division || round.division || null });
      }
      continue;
    }

    const info = resolveRoundInfo(round?.name);
    normalized.push({ ...round, size: ties.length, track: getRoundTrack(round), division: round.division || info.division || null });
  }
  return normalized;
}

/**
 * Reorder feeder round ties backwards along the main knockout track so SVG
 * bracket connectors visually link actual advancing winners to their next tie.
 */
export function alignBracketRounds(rounds) {
  if (!Array.isArray(rounds) || rounds.length <= 1) return rounds || [];
  const aligned = rounds.map(r => ({ ...r, ties: Array.isArray(r?.ties) ? [...r.ties] : [] }));

  for (let r = aligned.length - 1; r >= 1; r--) {
    if (!shouldConnectRounds(aligned[r - 1], aligned[r])) continue;
    const nextTies = aligned[r].ties;
    const prevTies = aligned[r - 1].ties;
    if (!nextTies.length || !prevTies.length || !roundsShareTeams(prevTies, nextTies)) continue;

    if (prevTies.length === nextTies.length * 2) {
      const used = new Set();
      const slots = new Array(prevTies.length).fill(null);

      for (let j = 0; j < nextTies.length; j++) {
        const nt = nextTies[j];
        const idxA = findMatchingTieIndex(prevTies, used, nt?.team_a);
        if (idxA !== -1) { used.add(idxA); slots[2 * j] = prevTies[idxA]; }
        const idxB = findMatchingTieIndex(prevTies, used, nt?.team_b);
        if (idxB !== -1) { used.add(idxB); slots[2 * j + 1] = prevTies[idxB]; }
      }

      let cursor = 0;
      for (let k = 0; k < slots.length; k++) {
        if (!slots[k]) {
          while (used.has(cursor)) cursor++;
          if (cursor < prevTies.length) { used.add(cursor); slots[k] = prevTies[cursor]; }
        }
      }
      aligned[r - 1].ties = slots.filter(Boolean);
    }
  }

  return aligned;
}

/**
 * Reclassify rounds that are structurally impossible as main-track knockout
 * stages — e.g. a disjoint 1-2 tie round labeled "Semifinals" that takes place
 * BEFORE populated "Quarterfinals" (such as previous-edition C/D play-offs) or
 * a disjoint "play-offs" round that does not feed any main-track round.
 */
function separateDisjointTracks(rounds) {
  if (!Array.isArray(rounds) || rounds.length < 2) return rounds || [];

  const mainWithTeams = rounds.filter(r => getRoundTrack(r) === 'main' && (r.ties || []).length > 0 && collectRoundTeamRefs(r.ties).length > 0);
  const qf = mainWithTeams.find(r => resolveRoundInfo(r?.name).key === 'round.quarterfinals');
  const qfTs = qf ? roundEarliestTimestamp(qf) : null;
  const hasFinal = rounds.some(r => resolveRoundInfo(r?.name).key === 'round.final');

  return rounds.map(round => {
    const info = resolveRoundInfo(round?.name);
    const track = getRoundTrack(round);
    const ties = round?.ties || [];
    if (track === 'parallel_playoff' || track === 'placement') {
      return { ...round, track };
    }

    // Disjoint "Semifinals" with no shared teams against populated earlier main rounds
    // (e.g. C/D play-offs or previous-edition fixtures finished before Quarterfinals).
    if (info.key === 'round.semifinals' && ties.length > 0 && !ties.some(t => t.pendingParticipants)) {
      const earlierMain = mainWithTeams.filter(r => r !== round && getBracketRoundRank(r) < 50);
      const disjointFromEarlier = earlierMain.length > 0 && !earlierMain.some(r => roundsShareTeams(r.ties, ties));
      const roundTs = roundEarliestTimestamp(round);
      const chronologicallyBeforeQF = qfTs !== null && roundTs !== null && roundTs < qfTs;
      if (disjointFromEarlier && (chronologicallyBeforeQF || !hasFinal)) {
        return { ...round, name: 'Play-outs', track: 'parallel_playoff', _rankOverride: 97 };
      }
    }

    // Disjoint "Play-offs" round that does not feed into any subsequent main-track round.
    if (info.key === 'round.knockout_playoffs' && ties.length > 0) {
      const laterMain = rounds.filter(r => {
        if (r === round) return false;
        const rTrack = getRoundTrack(r);
        if (rTrack !== 'main') return false;
        const rRank = getBracketRoundRank(r);
        return rRank > info.rank && collectRoundTeamRefs(r.ties || []).length > 0;
      });
      if (laterMain.length > 0 && !laterMain.some(r => roundsShareTeams(ties, r.ties || []))) {
        return { ...round, name: 'Promotion/Relegation Playoffs', track: 'parallel_playoff', _rankOverride: 95 };
      }
    }

    return { ...round, track };
  });
}

/**
 * Infer advancing winners for completed ties whose winner is absent (e.g.
 * ESPN FT-Pens matches without shootout scores) strictly when EXACTLY ONE of
 * the two teams appears in a later round on the same track.
 */
export function inferAdvancingWinnersFromNextRounds(rounds) {
  if (!Array.isArray(rounds) || rounds.length <= 1) return rounds || [];
  return rounds.map((round, idx) => {
    const track = getRoundTrack(round);
    if (track === 'parallel_playoff' || track === 'placement') return round;
    const laterRefs = [];
    for (let j = idx + 1; j < rounds.length; j++) {
      if (getRoundTrack(rounds[j]) !== track) continue;
      laterRefs.push(...collectRoundTeamRefs(rounds[j].ties || []));
    }
    if (!laterRefs.length) return round;

    let changed = false;
    const nextTies = (round.ties || []).map(tie => {
      const outcome = resolveTieOutcome(tie);
      if (!outcome.completed || outcome.winnerName) return tie;
      const a = tie?.team_a || {};
      const b = tie?.team_b || {};
      if ((!a.name && a.id == null) || (!b.name && b.id == null)) return tie;
      const aNext = laterRefs.some(ref => sameTeamRef(ref, a));
      const bNext = laterRefs.some(ref => sameTeamRef(ref, b));
      if (aNext === bNext) return tie;
      changed = true;
      return {
        ...tie,
        winner_team: aNext ? (a.name || '') : (b.name || ''),
        winner_inferred: true,
      };
    });

    return changed ? { ...round, ties: nextTies } : round;
  });
}

function cleanPhaseValue(val) {
  const s = String(val || '').trim();
  if (!s || SENTINEL_VALUES.has(s.toLowerCase())) return '';
  if (normalizeSlug(s) === 'regular-season') return '';
  return s;
}

function findMatchingSchedulePhase(tie, matches) {
  if (!Array.isArray(matches) || !matches.length) return '';
  const ids = [tie?.event_id, tie?.leg1?.event_id, tie?.leg2?.event_id, tie?.single?.event_id]
    .filter(v => v !== null && v !== undefined && v !== '').map(String);

  for (const m of matches) {
    if (!m) continue;
    if (m.event_id != null && ids.includes(String(m.event_id))) {
      const p = cleanPhaseValue(m.season_info || m.group || m.round || m.stage);
      if (p) return p;
    }
  }

  const a = tie?.team_a || { name: tie?.leg1?.home_team || tie?.single?.home_team || '' };
  const b = tie?.team_b || { name: tie?.leg1?.away_team || tie?.single?.away_team || '' };
  if (!a.name && !b.name) return '';

  const tieTs = matchTimestamp(tie?.leg1) || matchTimestamp(tie?.single) || matchTimestamp(tie?.leg2);
  let best = '';
  let bestDist = Infinity;

  for (const m of matches) {
    if (!m?.home_team || !m?.away_team) continue;
    const samePair = (
      (sameTeamRef(m.home_team, a) && sameTeamRef(m.away_team, b)) ||
      (sameTeamRef(m.home_team, b) && sameTeamRef(m.away_team, a))
    );
    if (!samePair) continue;
    const p = cleanPhaseValue(m.season_info || m.group || m.round || m.stage);
    if (!p) continue;
    const info = resolveRoundInfo(p);
    if (info.key === 'round.group_stage' || info.key === 'round.league_phase') continue;
    const mTs = matchTimestamp(m);
    if (!tieTs || !mTs) continue;
    const dist = Math.abs(tieTs - mTs);
    if (dist > 36 * 3600000) continue;
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  return best;
}

function enrichRoundsFromMatches(rawRounds, matches) {
  if (!Array.isArray(rawRounds) || !rawRounds.length || !Array.isArray(matches) || !matches.length) {
    return rawRounds;
  }
  return rawRounds.map(round => {
    const ties = Array.isArray(round?.ties) ? round.ties : [];
    if (!ties.length) return round;
    let changed = false;
    const nextTies = ties.map(tie => {
      const existing = getTiePhase(tie);
      if (existing && !resolveRoundInfo(existing).isGeneric) return tie;
      const matched = findMatchingSchedulePhase(tie, matches);
      if (!matched || matched === existing) return tie;
      changed = true;
      return { ...tie, season_info: matched };
    });
    if (!changed) return round;
    // A provider can label several distinct paths as one knockout round.
    // Only replace a known label with complete, recognised fixture metadata.
    const phases = nextTies.map(getTiePhase);
    if (resolveRoundInfo(round.name).key && !resolveRoundInfo(round.name).isGeneric &&
        !phases.every(p => p && resolveRoundInfo(p).key && !resolveRoundInfo(p).isGeneric)) return round;
    const uniform = phases.every(p => p && normalizeSlug(p) === normalizeSlug(phases[0]));
    return { ...round, ...(uniform ? { name: phases[0], track: resolveRoundInfo(phases[0]).track } : {}), ties: nextTies };
  });
}

function cleanAsset(v) {
  return (v && v !== 'N/A' && v !== 'Unknown') ? v : '';
}

// Draw slots are labels, never team identities or evidence of qualification.
export function drawSlot(value) {
  const raw = String(value ?? '').trim();
  if (SENTINEL_VALUES.has(raw.toLowerCase()) ||
      /^(?:[-–—?]+|t\.?b\.?[adc]\.?|to be (?:decided|determined|confirmed|announced)|a definir|por definir|a determinar|indefinido|desconhecido|n\.n\.|tbd\s*\d+)$/i.test(raw)) return '';
  const winner = raw.match(/^(?:winner(?: of)?|vencedor(?: d[eo])?)\s*[: ]\s*(.+)$/i);
  if (winner) return winner[1];
  // An unspaced slash can be part of a club's official name.
  if (/\s(?:\/|or|ou|vs\.?)\s/i.test(raw)) return raw;
  return null;
}

function normalizeDrawTie(tie) {
  const game = tie.single || tie.leg1 || tie;
  const participant = (team, side) => {
    const ref = typeof team === 'string' ? { name: team } : team || {};
    const name = ref.name || game[side + '_team'] || '';
    const slot = drawSlot(name);
    if (slot === null) return { ...ref, name };
    if (!name && ref.abbrev && drawSlot(ref.abbrev) === null) return ref;
    return { name: '', drawLabel: slot };
  };
  const team_a = participant(tie.team_a, 'home');
  const team_b = participant(tie.team_b, 'away');
  if (team_a.drawLabel == null && team_b.drawLabel == null) return { ...tie, team_a, team_b };
  return { ...tie, team_a, team_b, pendingParticipants: true, completed: false, winner_team: null };
}

function normalizeTieItem(item) {
  if (!item || typeof item !== 'object') return null;
  if ('team_a' in item || 'team_b' in item || item.leg1 || item.leg2 || item.single) return normalizeDrawTie(item);
  if (!item.home_team && !item.away_team && !item.event_id && !item.is_tbd && !item.date_iso && !item.date) return null;
  return matchToTie(item);
}

function matchToTie(m) {
  const outcome = resolveMatchOutcome(m);
  return normalizeDrawTie({
    team_a: { id: m.home_id ?? m.home_team_id, name: m.home_team || '', abbrev: cleanAsset(m.home_abbrev), logo: cleanAsset(m.home_logo) },
    team_b: { id: m.away_id ?? m.away_team_id, name: m.away_team || '', abbrev: cleanAsset(m.away_abbrev), logo: cleanAsset(m.away_logo) },
    single: m,
    legs: 1,
    season_info: cleanPhaseValue(m.season_info || m.group || m.round || m.stage) || undefined,
    division: extractDivisionLabel(m.group || m.season_info || m.division || '') || undefined,
    winner_team: outcome.winnerName || null,
    completed: outcome.completed || isFinishedMatch(m),
  });
}

function twoLegsToTie(m1, m2) {
  const [leg1, leg2] = [m1, m2].sort((a, b) => (matchTimestamp(a) || 0) - (matchTimestamp(b) || 0));
  const teamA = { id: leg1.home_id ?? leg1.home_team_id, name: leg1.home_team || '', abbrev: cleanAsset(leg1.home_abbrev), logo: cleanAsset(leg1.home_logo) };
  const teamB = { id: leg1.away_id ?? leg1.away_team_id, name: leg1.away_team || '', abbrev: cleanAsset(leg1.away_abbrev), logo: cleanAsset(leg1.away_logo) };
  const draft = {
    team_a: teamA,
    team_b: teamB,
    leg1,
    leg2,
    legs: 2,
    season_info: cleanPhaseValue(leg1.season_info || leg2.season_info || leg1.group || leg1.round) || undefined,
    division: extractDivisionLabel(leg1.group || leg1.season_info || leg2.group || '') || undefined,
  };
  const outcome = resolveTieOutcome(draft);
  return {
    ...draft,
    aggregate: outcome.aggregate,
    tied: outcome.completed && !outcome.winnerName,
    winner_team: outcome.winnerName || null,
    completed: outcome.completed,
  };
}

// ESPN calendars cover the entire competition, including non-knockout phases.
export function isGroupPhaseMatch(m) {
  const phase = m?.season_info || m?.group || m?.round || m?.stage || m?.stage_name || m?.round_name;
  return resolveRoundInfo(phase).track === 'group';
}

/** Synthesize knockout rounds from flat match lists (e.g., Taça de Portugal match_day / team_matches sensors). */
export function buildRoundsFromMatches(matches, options = {}) {
  const seasonCtx = options.seasonContext || null;
  const scoped = seasonCtx ? filterItemsByContext(matches, seasonCtx) : (Array.isArray(matches) ? matches : []);
  const list = scoped.filter(m => m && !isGroupPhaseMatch(m) && (m.home_team || m.away_team ||
    ((m.event_id || m.date_iso || m.date || m.is_tbd) && (m.season_info || m.group || m.round || m.stage))));
  if (!list.length) return [];

  const seenIds = new Set();
  const deduped = [];
  for (const m of list) {
    const key = m.event_id != null && m.event_id !== ''
      ? `id:${m.event_id}`
      : drawSlot(m.home_team) !== null || drawSlot(m.away_team) !== null
        ? m
        : `${m.date_iso || m.date || ''}:${normalizeSlug(m.home_team)}:${normalizeSlug(m.away_team)}`;
    if (seenIds.has(key)) continue;
    seenIds.add(key);
    deduped.push(m);
  }

  let filtered = deduped;
  const targetComp = cleanPhaseValue(options.filterCompetition || options.competition);
  if (targetComp) {
    const compSlug = normalizeSlug(targetComp);
    const distinctComps = new Set(deduped.map(m => normalizeSlug(m.league_name || m.competition_name)).filter(Boolean));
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
    const raw = m.season_info || m.group || m.round || m.stage || m.stage_name || m.round_name || '';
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
      if (drawSlot(m.home_team) !== null || drawSlot(m.away_team) !== null) {
        pairBuckets.set(m, [m]);
        continue;
      }
      const seasonPart = m.season_id || seasonCtx?.seasonId || seasonCtx?.seasonKey ||
        (seasonCtx?.seasonWindow ? seasonCtx.seasonWindow.startTs : extractSeasonKey(m.season || m.date_iso || m.date || ''));
      const competition = m.competition_id ?? m.league_id ?? m.competition_code ?? normalizeSlug(m.league_name);
      const pairKey = `${competition}::${seasonPart}::${m.tie_id ?? ''}::${[normalizeSlug(m.home_team), normalizeSlug(m.away_team)].sort().join('::')}`;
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
    const info = resolveRoundInfo(name);
    rounds.push({ name, size: ties.length, ties, track: info.track, division: info.division || null });
  }
  return rounds;
}

function filterRoundTiesByContext(round, seasonCtx) {
  const ties = Array.isArray(round?.ties) ? round.ties : [];
  if (!ties.length || !seasonCtx) return round;
  const filteredTies = [];
  for (const tie of ties) {
    if (!tie) continue;
    // Filter legs individually if a stale leg from another edition leaked into the tie.
    if (tie.leg1 && tie.leg2 && !tie.single) {
      const ok1 = matchesSeasonAndCompetition(tie.leg1, seasonCtx);
      const ok2 = matchesSeasonAndCompetition(tie.leg2, seasonCtx);
      if (!ok1 && !ok2) continue;
      if (!ok1 || !ok2) {
        filteredTies.push({
          ...tie,
          leg1: ok1 ? tie.leg1 : null,
          leg2: ok2 ? tie.leg2 : null,
          legs: 1,
        });
        continue;
      }
    }
    if (!matchesSeasonAndCompetition(tie, seasonCtx)) continue;
    filteredTies.push(tie);
  }
  return { ...round, size: filteredTies.length, ties: filteredTies };
}

/** Extract, season-filter, and normalize raw bracket rounds from sensor attributes. */
export function extractRawBracketRounds(attrs, matchesFallback = [], options = {}) {
  const a = attrs || {};
  const seasonCtx = options.seasonContext || extractSeasonContext(a, options);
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
        rawList = buildRoundsFromMatches(cand.matches, { ...options, seasonContext: seasonCtx });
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

  if (rawList.some(r => r.ties?.length)) {
    return rawList
      .map(r => {
        const hadTies = Array.isArray(r.ties) && r.ties.length > 0;
        const filtered = filterRoundTiesByContext(r, seasonCtx);
        return { ...filtered, _hadTies: hadTies };
      })
      .filter(r => r.ties.length > 0 || !r._hadTies || r.is_tbd === true)
      .map(({ _hadTies, ...rest }) => rest);
  }

  const pool = [
    ...(Array.isArray(matchesFallback) ? matchesFallback : []),
    ...(Array.isArray(a.matches) ? a.matches : []),
    ...(Array.isArray(a.upcoming_matches) ? a.upcoming_matches : []),
    ...(Array.isArray(a.previous_matches) ? a.previous_matches : []),
  ];
  return buildRoundsFromMatches(pool, {
    ...options,
    seasonContext: seasonCtx,
    sensorType: a.sensor_type || options.sensorType,
    fallbackRoundName: a.current_round || a.round || a.season_info || options.fallbackRoundName,
  });
}

/**
 * Group ties inside a parallel playoff round by division/league pair when
 * metadata provides distinct divisions (e.g. A/B vs B/C vs C/D).
 */
export function groupParallelRoundByDivision(round) {
  const ties = Array.isArray(round?.ties) ? round.ties : [];
  if (!ties.length) return [];
  const buckets = new Map();
  for (const tie of ties) {
    const div = round.division || getTieDivision(tie) || '';
    if (!buckets.has(div)) buckets.set(div, []);
    buckets.get(div).push(tie);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([division, divTies]) => ({
      division: division || null,
      ties: divTies,
    }));
}

/** Separate sorted rounds into main knockout rounds, parallel promotion/relegation play-offs, and placement games. */
export function splitBracketTracks(rounds) {
  const mainRounds = [];
  const parallelRounds = [];
  const placementRounds = [];
  for (const round of (Array.isArray(rounds) ? rounds : [])) {
    const track = getRoundTrack(round);
    if (track === 'parallel_playoff') parallelRounds.push(round);
    else if (track === 'placement') placementRounds.push(round);
    else mainRounds.push(round);
  }
  return { mainRounds, parallelRounds, placementRounds };
}

/** Normalize, filter, track-separate, sort, infer advancing winners, and progression-align tournament rounds. */
export function sortBracketRounds(rawRounds, options = {}) {
  const seasonCtx = options.seasonContext || null;
  const scopedMatches = seasonCtx ? filterItemsByContext(options.matches, seasonCtx) : options.matches;
  const scopedRounds = seasonCtx
    ? (Array.isArray(rawRounds) ? rawRounds.map(r => filterRoundTiesByContext(r, seasonCtx)).filter(r => r.ties.length > 0 || r.is_tbd === true) : [])
    : (Array.isArray(rawRounds) ? rawRounds : []);

  const enriched = enrichRoundsFromMatches(scopedRounds, scopedMatches);
  const normalized = normalizeBracketRounds(enriched).filter(round =>
    getRoundTrack(round) !== 'group' && resolveRoundInfo(round.name).track !== 'group');
  const separated = separateDisjointTracks(normalized);

  const trackWeight = (r) => {
    const tr = getRoundTrack(r);
    if (tr === 'parallel_playoff') return 2;
    return 0;
  };

  const sorted = [...separated].sort((a, b) => {
    const tw = trackWeight(a) - trackWeight(b);
    if (tw !== 0) return tw;
    const rankDiff = getBracketRoundRank(a) - getBracketRoundRank(b);
    if (rankDiff !== 0) return rankDiff;
    const tsA = roundEarliestTimestamp(a) ?? Infinity;
    const tsB = roundEarliestTimestamp(b) ?? Infinity;
    return tsA - tsB;
  });

  const withInferred = inferAdvancingWinnersFromNextRounds(sorted);
  return alignBracketRounds(withInferred);
}

/** Determine if two rounds actually form a 2-to-1 main-track tournament progression step. */
export function shouldConnectRounds(currRound, nextRound) {
  if (!currRound || !nextRound) return false;
  const currTrack = getRoundTrack(currRound);
  const nextTrack = getRoundTrack(nextRound);
  if (currTrack !== 'main' || nextTrack !== 'main') return false;

  const currTies = currRound.ties || [];
  const nextTies = nextRound.ties || [];
  if (currTies.length !== nextTies.length * 2 || nextTies.length <= 0) return false;

  const nextHasTeams = collectRoundTeamRefs(nextTies).length > 0;
  if (!nextHasTeams) {
    const currTs = roundEarliestTimestamp(currRound);
    const nextTs = roundEarliestTimestamp(nextRound);
    if (currTs !== null && nextTs !== null && currTs > nextTs) return false;
    return true;
  }
  return roundsShareTeams(currTies, nextTies);
}

/** Classify play/display state for a tie card via the shared tie outcome resolver. */
export function classifyTieState(tie) {
  const outcome = resolveTieOutcome(tie);
  return {
    isLive: outcome.isLive,
    isPending: outcome.isPending,
    isTwoLegs: outcome.isTwoLegs,
    anyPlayed: outcome.anyPlayed,
    showScoreBoxes: outcome.showScoreBoxes,
    showTiedAgg: outcome.showTiedAgg,
  };
}
