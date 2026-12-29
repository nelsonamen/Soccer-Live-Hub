// Pure, lit-free helpers for team identity matching, season/competition
// context filtering, match status detection, and unified winner/penalty/AET
// outcome resolution across every Soccer Live Hub card.
import { parseMatchDate } from '../i18n.js';

const EMPTY_SENTINELS = new Set(['', 'n/a', 'none', 'null', 'undefined', 'unknown', 'tbd', 'a def.', 'n.t.b.', '-']);
const DRAW_SENTINELS = new Set(['draw', 'empate', 'tie', 'gelijk', 'unentschieden', 'pareggio', 'match nul']);
const DAY_MS = 24 * 60 * 60 * 1000;
const SEASON_WINDOW_TOLERANCE_MS = 14 * DAY_MS;

const CLUB_FILLER_TOKENS = new Set([
  'fc', 'cf', 'sc', 'sl', 'cp', 'cd', 'ud', 'gd', 'ac', 'as', 'rc', 'afc',
  'fk', 'sk', 'bk', 'if', 'clube', 'club', 'de', 'do', 'da',
]);
const RESERVE_TOKENS = new Set([
  'b', 'ii', 'u23', 'u21', 'u19', 'u18', 'u17',
  'women', 'femenino', 'feminino', 'vrouwen', 'frauen',
]);

/** Normalise a team name: lowercase, strip accents/punctuation, collapse spaces. */
export function normalizeTeamName(s) {
  return (s || '')
    .toString()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function coreTeamTokens(normalized) {
  const tokens = normalized ? normalized.split(' ').filter(Boolean) : [];
  const filtered = tokens.filter(tok => !CLUB_FILLER_TOKENS.has(tok));
  return filtered.length ? filtered : tokens;
}

// Sensor selection needs a stricter identity than matching abbreviated fixtures.
export function sameSensorTeam(a, b) {
  const key = name => coreTeamTokens(normalizeTeamName(name)).join(' ');
  const left = key(a);
  return Boolean(left && left === key(b));
}

/**
 * Whether a team name refers to the tracked team, avoiding substring false
 * positives ("Inter" vs "Internacional") and reserve-team mismatches
 * ("FC Porto" vs "FC Porto B"), while matching common club prefixes
 * ("FC Porto" vs "Porto", "Sporting CP" vs "Sporting Clube de Portugal").
 */
export function teamMatchesName(name, tracked) {
  const a = normalizeTeamName(name);
  const b = normalizeTeamName(tracked);
  if (!a || !b) return false;
  if (a === b) return true;
  const rawA = a.split(' ');
  const rawB = b.split(' ');
  const resA = rawA.filter(tok => RESERVE_TOKENS.has(tok)).join(' ');
  const resB = rawB.filter(tok => RESERVE_TOKENS.has(tok)).join(' ');
  if (resA !== resB) return false;
  const at = coreTeamTokens(a);
  const bt = coreTeamTokens(b);
  const subset = (x, y) => x.every(t => y.includes(t));
  return subset(at, bt) || subset(bt, at);
}

/** Match two team references ({ id, team_id, name, abbrev } or string), preferring IDs. */
export function sameTeamRef(left, right) {
  const norm = (ref) => {
    if (!ref) return { id: null, name: '', abbrev: '' };
    if (typeof ref === 'string') return { id: null, name: ref, abbrev: '' };
    return {
      id: ref.id ?? ref.team_id ?? null,
      name: ref.name ?? ref.team_name ?? '',
      abbrev: ref.abbrev ?? ref.abbreviation ?? '',
    };
  };
  const a = norm(left);
  const b = norm(right);
  if (a.id !== null && a.id !== '' && b.id !== null && b.id !== '') {
    return String(a.id) === String(b.id);
  }
  if (a.name && b.name && teamMatchesName(a.name, b.name)) return true;
  if (a.abbrev && b.abbrev && a.abbrev.length >= 2 && a.abbrev.toLowerCase() === b.abbrev.toLowerCase()) {
    return !a.name || !b.name || teamMatchesName(a.name, b.name);
  }
  return false;
}

function isSentinel(v) {
  if (v === null || v === undefined) return true;
  return EMPTY_SENTINELS.has(String(v).trim().toLowerCase());
}

/** Safely unwrap scalar or ESPN { value, displayValue } score values into finite numbers. */
export function parseScoreValue(v) {
  if (v === null || v === undefined) return null;
  const raw = typeof v === 'object' ? (v.value ?? v.displayValue) : v;
  if (isSentinel(raw)) return null;
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
}

function parseScorePairString(str) {
  if (typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d+)\s*[-–:]\s*(\d+)$/);
  if (!m) return null;
  return { home: Number(m[1]), away: Number(m[2]) };
}

function parseDateMs(val) {
  if (!val || isSentinel(val)) return null;
  const d = parseMatchDate(val);
  return d ? d.getTime() : null;
}

/** Extract canonical season key ("2026-27" or "2026") from a season label or date string. */
export function extractSeasonKey(raw) {
  const s = String(raw || '').trim();
  if (!s || isSentinel(s)) return '';

  // ISO date (YYYY-MM-DD...) -> derive football season (Jul-Jun cycle).
  const isoDate = s.match(/^((?:19|20)\d{2})-(\d{2})-(\d{2})(?:\D|$)/);
  if (isoDate) {
    const year = Number(isoDate[1]);
    const month = Number(isoDate[2]);
    const startYear = month >= 7 ? year : year - 1;
    return `${startYear}-${String(startYear + 1).slice(-2)}`;
  }

  // Localized DD-MM-YYYY date -> derive football season (Jul-Jun cycle).
  const dmyDate = s.match(/^(\d{2})[-/](\d{2})[-/]((?:19|20)\d{2})(?:\D|$)/);
  if (dmyDate) {
    const year = Number(dmyDate[3]);
    const month = Number(dmyDate[2]);
    const startYear = month >= 7 ? year : year - 1;
    return `${startYear}-${String(startYear + 1).slice(-2)}`;
  }

  // Explicit season span (e.g. "2026-27", "2026/2027", "2024-25 UEFA Nations League").
  const span = s.match(/\b((?:19|20)\d{2})\s*[-/]\s*((?:19|20)\d{2}|\d{2})\b/);
  if (span) {
    const startYear = Number(span[1]);
    const endRaw = span[2];
    const endNum = endRaw.length === 4 ? Number(endRaw) : (Math.floor(startYear / 100) * 100 + Number(endRaw));
    if (endNum === startYear || endNum === startYear + 1 || endNum === startYear + 2) {
      return `${startYear}-${String(endNum).slice(-2)}`;
    }
  }

  const single = s.match(/\b((?:19|20)\d{2})\b/);
  return single ? single[1] : '';
}

function normCompSlug(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Build a season & competition filtering context from sensor attributes and card options. */
export function extractSeasonContext(attrs = {}, options = {}) {
  const a = attrs || {};
  const leagueList = Array.isArray(a.league_info) ? a.league_info : [];
  const targetName = String(options.competition || a.competition_name || a.league_name || '').trim().toLowerCase();
  const matchedLeague = (targetName
    ? leagueList.find(l => l && String(l.name || '').trim().toLowerCase() === targetName)
    : null) || (leagueList.length === 1 ? leagueList[0] : null);

  const startTs = parseDateMs(options.seasonStart || matchedLeague?.startDate || matchedLeague?.start_date || a.season_start);
  const endTs = parseDateMs(options.seasonEnd || matchedLeague?.endDate || matchedLeague?.end_date || a.season_end);
  const seasonWindow = (startTs && endTs && endTs >= startTs) ? { startTs, endTs } : null;

  const seasonKey = extractSeasonKey(options.season || a.season || matchedLeague?.season || '');
  const seasonId = options.seasonId ?? a.season_id ?? matchedLeague?.season_id ?? null;
  const competitionId = options.competitionId ?? a.competition_id ?? a.league_id ?? matchedLeague?.id ?? null;
  const competitionCode = options.competitionCode ?? a.competition_code ?? matchedLeague?.code ?? null;
  const filterCompetition = !isSentinel(options.filterCompetition) ? String(options.filterCompetition).trim() : '';

  return {
    seasonWindow,
    seasonKey,
    seasonId: !isSentinel(seasonId) ? String(seasonId) : null,
    competitionId: !isSentinel(competitionId) ? String(competitionId) : null,
    competitionCode: !isSentinel(competitionCode) ? String(competitionCode).toLowerCase() : null,
    filterCompetition,
    competitionName: !isSentinel(targetName) ? targetName : '',
  };
}

function itemTimestamp(item) {
  if (!item || typeof item !== 'object') return null;
  const candidates = [
    item.date_iso,
    item.date,
    item.first_leg_date,
    item.single?.date_iso,
    item.single?.date,
    item.leg1?.date_iso,
    item.leg1?.date,
    item.leg2?.date_iso,
    item.leg2?.date,
  ];
  for (const c of candidates) {
    const ts = parseDateMs(c);
    if (ts !== null) return ts;
  }
  return null;
}

/** Check whether a match or tie conflicts with the active season/competition context. */
export function matchesSeasonAndCompetition(item, context) {
  if (!item || typeof item !== 'object') return false;
  if (!context) return true;

  // Competition / league ID check (only rejects when BOTH sides declare an ID and they differ).
  const itemCompId = item.competition_id ?? item.league_id ?? item.single?.competition_id ?? item.single?.league_id ?? item.leg1?.competition_id ?? item.leg1?.league_id;
  if (context.competitionId && !isSentinel(itemCompId) && String(itemCompId) !== context.competitionId) {
    return false;
  }

  const itemCompCode = item.competition_code ?? item.single?.competition_code ?? item.leg1?.competition_code;
  if (context.competitionCode && !isSentinel(itemCompCode) && String(itemCompCode).toLowerCase() !== context.competitionCode) {
    return false;
  }

  // Explicit filter_competition check (for mixed sensors).
  if (context.filterCompetition) {
    const rawComp = item.league_name || item.competition_name || item.single?.league_name || item.single?.competition_name || '';
    const itemSlug = normCompSlug(rawComp);
    const targetSlug = normCompSlug(context.filterCompetition);
    if (itemSlug && targetSlug && !(itemSlug === targetSlug || itemSlug.includes(targetSlug) || targetSlug.includes(itemSlug))) {
      return false;
    }
  }

  // Explicit season_id check.
  const itemSeasonId = item.season_id ?? item.single?.season_id ?? item.leg1?.season_id;
  if (context.seasonId && !isSentinel(itemSeasonId) && String(itemSeasonId) !== context.seasonId) {
    return false;
  }

  // Explicit season label year-span check (e.g. "2024-25" vs "2026-27").
  const itemSeasonKey = extractSeasonKey(item.season ?? item.single?.season ?? item.leg1?.season ?? '');
  if (context.seasonKey && itemSeasonKey && itemSeasonKey !== context.seasonKey) {
    return false;
  }

  // Date window check from active league_info startDate/endDate (±14 days tolerance).
  if (context.seasonWindow) {
    const ts = itemTimestamp(item);
    if (ts !== null) {
      if (ts < context.seasonWindow.startTs - SEASON_WINDOW_TOLERANCE_MS
          || ts > context.seasonWindow.endTs + SEASON_WINDOW_TOLERANCE_MS) {
        return false;
      }
    }
  }

  return true;
}

/** Filter an array of matches or ties by season/competition context without mutating input. */
export function filterItemsByContext(items, context) {
  const list = Array.isArray(items) ? items : [];
  if (!context) return list;
  return list.filter(item => matchesSeasonAndCompetition(item, context));
}

/**
 * Normalise match status across ESPN, API-Football, and localised strings.
 * Returns: 'PST' | 'CANC' | 'SUSP' | 'PEN' | 'AET' | 'FT' | 'LIVE' | 'PRE' | 'UNKNOWN'.
 */
export function detectMatchStatusCode(match) {
  if (!match || typeof match !== 'object') return 'UNKNOWN';
  const state = String(match.state || '').trim().toLowerCase();
  const detail = String(match.status_detail || '').trim().toLowerCase();
  const status = String(match.status || '').trim().toLowerCase();
  const phase = String(match.match_phase || '').trim().toLowerCase();
  // ESPN supplies machine names (STATUS_FINAL_AET, STATUS_SUSPENDED, ...).
  // Underscores otherwise prevent the word-boundary checks from matching.
  const combined = `${detail} ${status.replaceAll('_', ' ')}`.trim();
  const period = Number(match.period);

  // Interrupted / unplayed overrides come first so postponed games never look finished.
  if (/\b(postponed|pst|ppd|adiado|verlegt|uitgesteld|rinviato|reporte|aplazado)\b/.test(combined) || state === 'pst' || state === 'postponed') {
    return 'PST';
  }
  if (/\b(cancelled|canceled|canc|anulado|cancelado|geannuleerd|annullato|annule|abgesagt|abandoned|abd)\b/.test(combined) || ['canc','cancelled','canceled','abandoned'].includes(state)) {
    return 'CANC';
  }
  if (/\b(suspended|susp|suspenso|interrompido|onderbroken|sospeso)\b/.test(combined) || state === 'susp' || state === 'suspended') {
    return 'SUSP';
  }

  const isLiveState = state === 'in' || state === 'live' || phase === 'live';
  if (isLiveState) return 'LIVE';

  // Explicit provider-neutral pre/upcoming state overrides stale/mismatched status text.
  if (['pre', 'scheduled', 'upcoming', 'ns', 'tbd'].includes(state) || phase === 'upcoming' || phase === 'scheduled') {
    return 'PRE';
  }

  const isFinishedState = ['post', 'finished', 'ft', 'complete', 'completed', 'ended', 'aet', 'pen', 'ft_pen', 'ft-pens', 'ap'].includes(state)
    || phase === 'finished';

  if (!isFinishedState && /^status_(?:halftime|first_half|second_half|in_progress|extra_time(?:_.*)?|shootout|penalty_shootout)$/.test(status)) return 'LIVE';
  if (status === 'status_final_pen' || status === 'status_final_pens') return 'PEN';
  if (status === 'status_final_aet') return 'AET';
  const hasPenStatus = /\b(ft[-_\s]?pens?|penalties|after penalties|shootout|pen\.?|ap)\b/.test(combined)
    || (isFinishedState && period === 5)
    || ['pen', 'ft_pen', 'ft-pens', 'ap'].includes(state);
  if (hasPenStatus) return 'PEN';

  const hasAetStatus = /\b(aet|after extra time|extra time|prorroga[cç][aã]o|prolongamento|verlenging|n\.v\.|a\.p\.|t\.s\.)\b/.test(combined)
    || (isFinishedState && period === 4)
    || state === 'aet';
  if (hasAetStatus) return 'AET';

  const pens = readPenaltyScores(match);
  if (isFinishedState && pens.home !== null && pens.away !== null) return 'PEN';

  if (isFinishedState || ['full time', 'finished', 'final', 'ft', 'einde wedstrijd', 'encerrado', 'terminado'].some(term => combined.includes(term))) {
    return 'FT';
  }

  if (/\b(scheduled|upcoming|tbd|not started)\b/.test(combined)) {
    return 'PRE';
  }

  return 'UNKNOWN';
}

/** Read penalty shootout scores from flat or nested provider fields. */
export function readPenaltyScores(match) {
  if (!match || typeof match !== 'object') return { home: null, away: null };
  const flatHomeKeys = [
    'home_penalty', 'home_penalties', 'home_penalty_score', 'home_pens',
    'home_shootout', 'home_shootout_score', 'shootout_home', 'penalties_home', 'penalty_home',
  ];
  const flatAwayKeys = [
    'away_penalty', 'away_penalties', 'away_penalty_score', 'away_pens',
    'away_shootout', 'away_shootout_score', 'shootout_away', 'penalties_away', 'penalty_away',
  ];

  let home = null;
  let away = null;
  for (const k of flatHomeKeys) {
    const val = parseScoreValue(match[k]);
    if (val !== null) { home = val; break; }
  }
  for (const k of flatAwayKeys) {
    const val = parseScoreValue(match[k]);
    if (val !== null) { away = val; break; }
  }

  const nestedCandidates = [
    match.penalties,
    match.penalty,
    match.shootout,
    match.score?.penalty,
    match.score?.penalties,
    match.score?.shootout,
    match.details?.penalties,
  ];
  for (const obj of nestedCandidates) {
    const pair = parseScorePairString(obj);
    if (pair) {
      home ??= pair.home;
      away ??= pair.away;
      break;
    }
    if (!obj || typeof obj !== 'object') continue;
    if (home === null) home = parseScoreValue(obj.home ?? obj.home_score ?? obj.team_a);
    if (away === null) away = parseScoreValue(obj.away ?? obj.away_score ?? obj.team_b);
    if (home !== null && away !== null) break;
  }

  return { home, away };
}

/** Read official winner info (side and/or team name) across provider schemas. */
export function readExplicitWinner(match) {
  if (!match || typeof match !== 'object') return { side: null, name: null };

  const resolveText = (val) => {
    const s = String(typeof val === 'object' ? (val?.name ?? val?.team_name ?? '') : (val || '')).trim();
    if (!s) return null;
    const low = s.toLowerCase();
    if (isSentinel(low) || DRAW_SENTINELS.has(low)) return null;
    if (low === 'home') return { side: 'home', name: match.home_team || null };
    if (low === 'away') return { side: 'away', name: match.away_team || null };
    return { side: null, name: s };
  };

  for (const candidate of [match.winner_team, match.winner, match.winner_name, match.winner_side]) {
    const parsed = resolveText(candidate);
    if (parsed) return parsed;
  }

  const pmaWinner = resolveText(match.post_match_analysis?.winner);
  if (pmaWinner) return pmaWinner;

  const code = match.winnerCode ?? match.winner_code;
  if (code !== undefined && code !== null && code !== '') {
    const cs = String(code).trim().toLowerCase();
    if (cs === '1' || cs === 'home') return { side: 'home', name: match.home_team || null };
    if (cs === '2' || cs === 'away') return { side: 'away', name: match.away_team || null };
  }

  if (match.home_winner === true || match.teams?.home?.winner === true) {
    return { side: 'home', name: match.home_team || null };
  }
  if (match.away_winner === true || match.teams?.away?.winner === true) {
    return { side: 'away', name: match.away_team || null };
  }

  // Real ESPN HA integration summary outcome is from the home team perspective.
  const outcome = String(match.match_summary?.outcome || '').trim().toLowerCase();
  if (outcome === 'win') return { side: 'home', name: match.home_team || null };
  if (outcome === 'loss') return { side: 'away', name: match.away_team || null };

  return { side: null, name: null };
}

function readMatchScores(match) {
  let home = parseScoreValue(match?.home_score ?? match?.score?.fulltime?.home ?? match?.score?.current?.home);
  let away = parseScoreValue(match?.away_score ?? match?.score?.fulltime?.away ?? match?.score?.current?.away);
  if (home === null || away === null) {
    const parsed = parseScorePairString(match?.match_summary?.score)
      || parseScorePairString(match?.post_match_analysis?.score)
      || (typeof match?.score === 'string' ? parseScorePairString(match.score) : null);
    if (parsed) {
      if (home === null) home = parsed.home;
      if (away === null) away = parsed.away;
    }
  }
  return { home, away };
}

/**
 * Resolve a single match's status, scores, penalties, and official winner.
 * Never fabricates a winner from a tie or from unplayed scores.
 */
export function resolveMatchOutcome(match, teamA = null, teamB = null) {
  if (!match || typeof match !== 'object') {
    return {
      completed: false,
      isLive: false,
      isPending: true,
      isPostponed: false,
      statusCode: 'UNKNOWN',
      homeScore: null,
      awayScore: null,
      scoreA: null,
      scoreB: null,
      penHome: null,
      penAway: null,
      penA: null,
      penB: null,
      hasPenalties: false,
      winnerSide: null,
      winnerName: null,
      isDraw: false,
    };
  }

  const statusCode = detectMatchStatusCode(match);
  const isPostponed = statusCode === 'PST' || statusCode === 'CANC' || statusCode === 'SUSP';
  const isLive = statusCode === 'LIVE';
  const completed = statusCode === 'FT' || statusCode === 'AET' || statusCode === 'PEN';

  const rawScores = readMatchScores(match);
  const rawPens = readPenaltyScores(match);
  const unplayed = statusCode === 'PRE' || isPostponed;
  const homeScore = unplayed ? null : rawScores.home;
  const awayScore = unplayed ? null : rawScores.away;
  const penHome = unplayed ? null : rawPens.home;
  const penAway = unplayed ? null : rawPens.away;
  const hasPenalties = (penHome !== null && penAway !== null) || statusCode === 'PEN';

  let homeSide = 'home';
  let awaySide = 'away';
  if (teamA || teamB) {
    const homeRef = { id: match.home_id ?? match.home_team_id, name: match.home_team, abbrev: match.home_abbrev };
    const awayRef = { id: match.away_id ?? match.away_team_id, name: match.away_team, abbrev: match.away_abbrev };
    if (teamA && sameTeamRef(homeRef, teamA)) {
      homeSide = 'a'; awaySide = 'b';
    } else if (teamA && sameTeamRef(awayRef, teamA)) {
      homeSide = 'b'; awaySide = 'a';
    } else if (teamB && sameTeamRef(homeRef, teamB)) {
      homeSide = 'b'; awaySide = 'a';
    } else if (teamB && sameTeamRef(awayRef, teamB)) {
      homeSide = 'a'; awaySide = 'b';
    } else {
      homeSide = 'a'; awaySide = 'b';
    }
  }

  const scoreA = homeSide === 'b' ? awayScore : homeScore;
  const scoreB = homeSide === 'b' ? homeScore : awayScore;
  const penA = homeSide === 'b' ? penAway : penHome;
  const penB = homeSide === 'b' ? penHome : penAway;

  // Determine official winner: explicit -> penalties -> goals (when completed).
  let rawWinnerSide = null;
  let winnerName = null;
  if (completed) {
    const explicit = readExplicitWinner(match);
    if (explicit.side) {
      rawWinnerSide = explicit.side;
      winnerName = explicit.name || (explicit.side === 'home' ? match.home_team : match.away_team) || null;
    } else if (explicit.name) {
      winnerName = explicit.name;
      if (match.home_team && sameTeamRef(explicit.name, { id: match.home_id, name: match.home_team })) rawWinnerSide = 'home';
      else if (match.away_team && sameTeamRef(explicit.name, { id: match.away_id, name: match.away_team })) rawWinnerSide = 'away';
    }

    if (!rawWinnerSide && !winnerName) {
      if (penHome !== null && penAway !== null && penHome !== penAway) {
        rawWinnerSide = penHome > penAway ? 'home' : 'away';
        winnerName = rawWinnerSide === 'home' ? (match.home_team || null) : (match.away_team || null);
      } else if (homeScore !== null && awayScore !== null && homeScore !== awayScore) {
        rawWinnerSide = homeScore > awayScore ? 'home' : 'away';
        winnerName = rawWinnerSide === 'home' ? (match.home_team || null) : (match.away_team || null);
      }
    }
  }

  let winnerSide = null;
  if (rawWinnerSide) {
    winnerSide = rawWinnerSide === 'home' ? homeSide : awaySide;
  } else if (winnerName && (teamA || teamB)) {
    if (teamA && sameTeamRef(winnerName, teamA)) winnerSide = 'a';
    else if (teamB && sameTeamRef(winnerName, teamB)) winnerSide = 'b';
  }

  const isDraw = completed && winnerSide === null && winnerName === null;

  return {
    completed,
    isLive,
    isPending: !completed && !isLive && !isPostponed && statusCode === 'PRE',
    isPostponed,
    statusCode,
    homeScore,
    awayScore,
    scoreA,
    scoreB,
    penHome,
    penAway,
    penA,
    penB,
    hasPenalties,
    winnerSide,
    winnerName,
    isDraw,
  };
}

function hasLegData(leg) {
  return Boolean(leg && typeof leg === 'object' && (leg.home_team || leg.away_team || leg.state || leg.date_iso || leg.date || leg.home_score != null || leg.away_score != null));
}

/**
 * Resolve a bracket tie (1-leg or 2-leg) consistently across list cards,
 * and winner/badge logic.
 */
export function resolveTieOutcome(tie) {
  if (tie?.pendingParticipants) {
    return {
      isTwoLegs: Boolean(tie.leg2 || Number(tie.legs) === 2),
      isLive: false, isPending: true, isPostponed: false, completed: false,
      anyPlayed: false, statusCode: 'PRE', aSingle: null, bSingle: null,
      aL1: null, aL2: null, bL1: null, bL2: null, aPen: null, bPen: null,
      hasPenScores: false, hasPenalties: false, aggregate: null, showScoreBoxes: false,
      showTiedAgg: false, winnerSide: null, winnerName: null,
    };
  }
  const a = tie?.team_a || {};
  const b = tie?.team_b || {};
  const leg1 = hasLegData(tie?.leg1) ? tie.leg1 : null;
  const leg2 = hasLegData(tie?.leg2) ? tie.leg2 : null;
  const single = hasLegData(tie?.single) ? tie.single : null;

  // Honour explicit leg count metadata when supplied by the source.
  const explicitLegs = Number(tie?.legs ?? tie?.leg_count ?? tie?.format_legs);
  const isTwoLegs = Number.isFinite(explicitLegs) && explicitLegs > 0
    ? explicitLegs >= 2 && !single
    : Boolean(!single && leg1 && leg2);

  const l1 = leg1 ? resolveMatchOutcome(leg1, a, b) : null;
  const l2 = leg2 ? resolveMatchOutcome(leg2, a, b) : null;
  const s = single ? resolveMatchOutcome(single, a, b) : null;

  // If tie carries direct scores without a populated `single` object, fall back cleanly.
  const flatPair = typeof tie?.score === 'string' ? parseScorePairString(tie.score) : null;
  const flatA = parseScoreValue(tie?.team_a_score ?? tie?.home_score ?? tie?.score?.fulltime?.home ?? flatPair?.home);
  const flatB = parseScoreValue(tie?.team_b_score ?? tie?.away_score ?? tie?.score?.fulltime?.away ?? flatPair?.away);
  const flatPenA = parseScoreValue(tie?.team_a_penalties ?? tie?.penalties_a ?? tie?.penalties?.home);
  const flatPenB = parseScoreValue(tie?.team_b_penalties ?? tie?.penalties_b ?? tie?.penalties?.away);

  const liveMatch = s?.isLive ? single : l2?.isLive ? leg2 : l1?.isLive ? leg1 : null;
  const isLive = Boolean(liveMatch);
  const current = isTwoLegs ? (l1?.completed ? l2 : l1) : s || l1;
  const currentCode = current?.statusCode || detectMatchStatusCode(tie);
  const isPostponed = !isLive && ['PST','CANC','SUSP'].includes(currentCode);
  const isPending = !single && !leg1 && !leg2 && flatA === null && flatB === null && !tie?.completed;

  const completed = !isPostponed && !isLive && Boolean(
    tie?.completed
    || (!isTwoLegs && (s || l1)?.completed)
    || (isTwoLegs && l1?.completed && l2?.completed)
  );

  // One-leg match stored in leg1 (without leg2) uses leg1 as single display score.
  const singleLike = !isTwoLegs ? (s || l1) : null;
  const aSingle = singleLike?.scoreA ?? (!isTwoLegs && (completed || isLive) ? flatA : null);
  const bSingle = singleLike?.scoreB ?? (!isTwoLegs && (completed || isLive) ? flatB : null);
  const aL1 = isTwoLegs ? (l1?.scoreA ?? null) : null;
  const bL1 = isTwoLegs ? (l1?.scoreB ?? null) : null;
  const aL2 = isTwoLegs ? (l2?.scoreA ?? null) : null;
  const bL2 = isTwoLegs ? (l2?.scoreB ?? null) : null;

  const aPen = (!isTwoLegs ? singleLike?.penA : l2?.penA) ?? flatPenA ?? null;
  const bPen = (!isTwoLegs ? singleLike?.penB : l2?.penB) ?? flatPenB ?? null;
  const hasPenScores = aPen !== null && bPen !== null;
  const statusCode = isPostponed
    ? currentCode
    : isLive
      ? 'LIVE'
      : (hasPenScores || s?.statusCode === 'PEN' || l2?.statusCode === 'PEN' || l1?.statusCode === 'PEN' && !isTwoLegs)
        ? 'PEN'
        : (s?.statusCode === 'AET' || l2?.statusCode === 'AET' || (!isTwoLegs && l1?.statusCode === 'AET'))
          ? 'AET'
          : completed
            ? 'FT'
            : (s?.statusCode || l1?.statusCode || 'PRE');
  const hasPenalties = hasPenScores || statusCode === 'PEN';

  let aggA = null;
  let aggB = null;
  let aggregate = tie?.aggregate || null;
  if (isTwoLegs && (l1?.completed || l2?.completed || aL1 !== null || aL2 !== null)) {
    const valsA = [aL1, aL2].filter(v => v !== null);
    const valsB = [bL1, bL2].filter(v => v !== null);
    if (valsA.length && valsB.length) {
      aggA = valsA.reduce((acc, n) => acc + n, 0);
      aggB = valsB.reduce((acc, n) => acc + n, 0);
      if (!aggregate && l1?.completed && l2?.completed) {
        aggregate = `${aggA} - ${aggB}`;
      }
    }
  }

  const anyPlayed = Boolean(
    completed
    || isLive
    || l1?.completed || l2?.completed || s?.completed
    || aSingle !== null || bSingle !== null
    || aL1 !== null || aL2 !== null
  );

  // Resolve winner across explicit tie fields -> single outcome -> 2-leg agg/penalties.
  let winnerSide = null;
  let winnerName = null;

  const tieExplicit = readExplicitWinner(tie);
  if (tieExplicit.name) {
    winnerName = tieExplicit.name;
    if (sameTeamRef(tieExplicit.name, a)) winnerSide = 'a';
    else if (sameTeamRef(tieExplicit.name, b)) winnerSide = 'b';
  } else if (tie?.team_a_winner === true) {
    winnerSide = 'a'; winnerName = a.name || null;
  } else if (tie?.team_b_winner === true) {
    winnerSide = 'b'; winnerName = b.name || null;
  }

  if (!winnerName && !isTwoLegs && singleLike?.winnerName) {
    winnerSide = singleLike.winnerSide;
    winnerName = singleLike.winnerName;
  }

  if (!winnerName && isTwoLegs && completed) {
    if (l2?.winnerName && (l2.statusCode === 'PEN' || l2.winnerSide !== null && aggA === aggB)) {
      winnerSide = l2.winnerSide;
      winnerName = l2.winnerName;
    } else if (aggA !== null && aggB !== null && aggA !== aggB) {
      winnerSide = aggA > aggB ? 'a' : 'b';
      winnerName = winnerSide === 'a' ? (a.name || null) : (b.name || null);
    } else if (hasPenScores && aPen !== bPen) {
      winnerSide = aPen > bPen ? 'a' : 'b';
      winnerName = winnerSide === 'a' ? (a.name || null) : (b.name || null);
    }
  }

  const showScoreBoxes = isTwoLegs
    ? true
    : Boolean(anyPlayed || isLive || aSingle !== null || bSingle !== null);
  const showTiedAgg = Boolean(isTwoLegs && !aggregate && tie?.tied && !isPending && anyPlayed);

  return {
    liveMatch,
    isTwoLegs,
    isLive,
    isPending,
    isPostponed,
    completed,
    anyPlayed,
    statusCode,
    aSingle,
    bSingle,
    aL1,
    bL1,
    aL2,
    bL2,
    aPen,
    bPen,
    hasPenScores,
    hasPenalties,
    aggregate,
    showScoreBoxes,
    showTiedAgg,
    winnerSide,
    winnerName,
  };
}

/**
 * Resolve W/D/L result for a tracked team on a finished match, honoring
 * official winners, extra time, and penalty shootouts rather than 90m goals alone.
 */
export function isTeamResultForSide(match, trackedTeam) {
  if (!match || !trackedTeam) return null;
  const tracked = (typeof trackedTeam === 'object') ? trackedTeam : { name: trackedTeam, id: null };
  if (!tracked.name && tracked.id == null) return null;

  const homeRef = { id: match.home_id ?? match.home_team_id, name: match.home_team, abbrev: match.home_abbrev };
  const awayRef = { id: match.away_id ?? match.away_team_id, name: match.away_team, abbrev: match.away_abbrev };
  const isHome = sameTeamRef(homeRef, tracked);
  const isAway = sameTeamRef(awayRef, tracked);
  if (!isHome && !isAway) return null;

  const outcome = resolveMatchOutcome(match, homeRef, awayRef);
  if (!outcome.completed) return null;
  if (outcome.homeScore === null && outcome.awayScore === null && !outcome.winnerSide) return null;

  const mySide = isHome ? 'a' : 'b';
  if (outcome.winnerSide) return outcome.winnerSide === mySide ? 'W' : 'L';
  return 'D';
}

// Historical rows can omit state and use the short home/away field names.
export function headToHeadResult(game, trackedTeam) {
  const match = {
    ...game, state: game.state || 'post',
    home_team: game.home_team || game.home || '',
    away_team: game.away_team || game.away || '',
  };
  const outcome = resolveMatchOutcome(match);
  const result = isTeamResultForSide(match, trackedTeam);
  return { outcome, result, scoreClass: ({W:'win', L:'loss', D:'draw'})[result] || '' };
}
