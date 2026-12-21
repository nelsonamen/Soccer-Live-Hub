// Shared league-standing label. Prefers the structured rank/points that
// API-Football provides (so the "pts" label is localizable), and falls back to
// the provider's ready-made summary string (ESPN's "2nd in Dutch Eredivisie").
// `t` is a translate function; returns '' when there is no standing.
export function standingText(match, side, t) {
  if (!match) return '';
  const rank = match[`${side}_rank`];
  if (rank !== undefined && rank !== null) {
    const points = match[`${side}_points`];
    const pts = (points !== undefined && points !== null) ? ` · ${points} ${t('team.pts')}` : '';
    return `#${rank}${pts}`;
  }
  const summary = match[`${side}_standing_summary`];
  return (summary && summary !== 'N/A') ? summary : '';
}

function parseStandingInt(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = parseInt(String(val).replace('+', ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Sort standings rows non-destructively.
 * Trusts positive provider ranks when present and differentiated (preserving
 * official H2H tiebreakers such as UEFA Nations League), and falls back to
 * points -> goal difference -> goals for -> wins -> team name when ranks are
 * missing or unpopulated.
 */
export function sortStandingsRows(standings) {
  const list = (Array.isArray(standings) ? standings : []).filter(
    t => t && (t.rank != null || t.points != null || t.pts != null || t.team_name || t.team)
  );
  if (!list.length) return [];

  const parsedRanks = list.map(t => parseStandingInt(t.rank, 0));
  const positiveRanks = new Set(parsedRanks.filter(r => r > 0));
  const useProviderRanks = parsedRanks.every(r => r > 0) && (list.length === 1 || positiveRanks.size > 1);

  const sorted = list.map((row, idx) => ({ row, idx })).sort((a, b) => {
    if (useProviderRanks) {
      const rankDiff = parseStandingInt(a.row.rank, 0) - parseStandingInt(b.row.rank, 0);
      if (rankDiff !== 0) return rankDiff;
    }

    const ptsA = parseStandingInt(a.row.points ?? a.row.pts, 0);
    const ptsB = parseStandingInt(b.row.points ?? b.row.pts, 0);
    if (ptsB !== ptsA) return ptsB - ptsA;

    const gdA = parseStandingInt(a.row.goal_difference ?? a.row.gd ?? a.row.GD, 0);
    const gdB = parseStandingInt(b.row.goal_difference ?? b.row.gd ?? b.row.GD, 0);
    if (gdB !== gdA) return gdB - gdA;

    const gfA = parseStandingInt(a.row.goals_for ?? a.row.gf ?? a.row.GF, 0);
    const gfB = parseStandingInt(b.row.goals_for ?? b.row.gf ?? b.row.GF, 0);
    if (gfB !== gfA) return gfB - gfA;

    const wA = parseStandingInt(a.row.wins ?? a.row.W, 0);
    const wB = parseStandingInt(b.row.wins ?? b.row.W, 0);
    if (wB !== wA) return wB - wA;

    const nameA = String(a.row.team_name || a.row.team || '');
    const nameB = String(b.row.team_name || b.row.team || '');
    const cmp = nameA.localeCompare(nameB);
    return cmp !== 0 ? cmp : a.idx - b.idx;
  });

  return sorted.map(({ row }, i) => ({
    ...row,
    rank: useProviderRanks ? parseStandingInt(row.rank, i + 1) : i + 1,
  }));
}
