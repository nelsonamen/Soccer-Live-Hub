import { parseMatchTimestamp } from '../i18n.js';
import { detectMatchStatusCode, parseScoreValue } from './shared-match-result.js';

export function isFinishedMatch(match) {
  if (!match) return false;
  const code = detectMatchStatusCode(match);
  if (['PRE', 'LIVE', 'PST', 'CANC', 'SUSP'].includes(code)) return false;
  if (['FT', 'AET', 'PEN'].includes(code)) return true;

  const hs = parseScoreValue(match.home_score);
  const as = parseScoreValue(match.away_score);
  const hasValidScore = hs !== null && as !== null;

  const t = parseMatchTimestamp(match?.date_iso) || parseMatchTimestamp(match?.date);
  const inPast = t && t < Date.now();

  return !!(hasValidScore && inPast);
}

export function matchTimestamp(match) {
  return parseMatchTimestamp(match?.date_iso) || parseMatchTimestamp(match?.date) || null;
}

export function matchIdentity(match) {
  if (match?.event_id !== null && match?.event_id !== undefined && match?.event_id !== '') {
    return `event:${match.event_id}`;
  }
  const kickoff = matchTimestamp(match) ?? String(match?.date_iso || match?.date || '');
  const home = match?.home_id ?? match?.home_team ?? '';
  const away = match?.away_id ?? match?.away_team ?? '';
  return `fixture:${kickoff}:${home}:${away}`;
}

export function sortMatchesByStateAndDate(matches) {
  const rank = state => {
    const s = String(state || '').trim().toLowerCase();
    if (s === 'in') return 0;
    if (s === 'pre' || s === 'scheduled') return 1;
    if (['post', 'finished', 'ft', 'complete', 'completed', 'ended'].includes(s)) return 2;
    return 3;
  };
  return [...(Array.isArray(matches) ? matches : [])].sort((a, b) => {
    const stateDiff = rank(a?.state) - rank(b?.state);
    if (stateDiff) return stateDiff;
    const aTime = matchTimestamp(a);
    const bTime = matchTimestamp(b);
    if (aTime === null && bTime === null) return 0;
    if (aTime === null) return 1;
    if (bTime === null) return -1;
    return isFinishedMatch(a) ? bTime - aTime : aTime - bTime;
  });
}
