import { test } from 'node:test';
import assert from 'node:assert/strict';
import { standingText, sortStandingsRows } from '../../src/cards/shared-standing.js';

const t = k => ({ 'team.pts': 'pts' }[k] || k);

test('standingText: structured rank + points', () => {
  assert.equal(standingText({ home_rank: 3, home_points: 45 }, 'home', t), '#3 · 45 pts');
});

test('standingText: rank present, zero points still shown', () => {
  assert.equal(standingText({ away_rank: 18, away_points: 0 }, 'away', t), '#18 · 0 pts');
});

test('standingText: rank without points shows just the rank', () => {
  assert.equal(standingText({ home_rank: 1, home_points: null }, 'home', t), '#1');
  assert.equal(standingText({ home_rank: 1 }, 'home', t), '#1');
});

test('standingText: falls back to the ESPN summary string', () => {
  assert.equal(standingText({ home_standing_summary: '2nd in Dutch Eredivisie' }, 'home', t), '2nd in Dutch Eredivisie');
});

test('structured rank takes precedence over the summary string', () => {
  const m = { home_rank: 5, home_points: 30, home_standing_summary: '2nd in Eredivisie' };
  assert.equal(standingText(m, 'home', t), '#5 · 30 pts');
});

test('standingText: N/A and empty summary -> empty string', () => {
  assert.equal(standingText({ home_standing_summary: 'N/A' }, 'home', t), '');
  assert.equal(standingText({ home_standing_summary: '' }, 'home', t), '');
  assert.equal(standingText({}, 'home', t), '');
  assert.equal(standingText(null, 'home', t), '');
});

test('standingText: uses the translated points label', () => {
  const nl = k => ({ 'team.pts': 'ptn' }[k] || k);
  assert.equal(standingText({ home_rank: 2, home_points: 65 }, 'home', nl), '#2 · 65 ptn');
});

test('sortStandingsRows: sorts out-of-order groups by rank and preserves H2H tiebreakers', () => {
  const groupA1 = [
    { rank: 3, team_name: 'Italy', points: 10, goal_difference: 2 },
    { rank: 2, team_name: 'Belgium', points: 12, goal_difference: 5 },
    { rank: 4, team_name: 'Türkiye', points: 0, goal_difference: -11 },
    { rank: 1, team_name: 'France', points: 13, goal_difference: 4 },
  ];
  const sortedA1 = sortStandingsRows(groupA1);
  assert.deepEqual(sortedA1.map(r => [r.rank, r.team_name]), [
    [1, 'France'], [2, 'Belgium'], [3, 'Italy'], [4, 'Türkiye'],
  ]);
  // Original array order untouched
  assert.equal(groupA1[0].team_name, 'Italy');

  // UEFA Nations League Group A2: 3 teams tied at 11 pts where H2H puts Greece (+0/-4) above Germany (+8)
  const groupA2 = [
    { rank: 1, team_name: 'Netherlands', points: 11, goal_difference: 4 },
    { rank: 2, team_name: 'Greece', points: 11, goal_difference: -4 },
    { rank: 3, team_name: 'Germany', points: 11, goal_difference: 8 },
    { rank: 4, team_name: 'Serbia', points: 0, goal_difference: -8 },
  ];
  const sortedA2 = sortStandingsRows(groupA2);
  assert.deepEqual(sortedA2.map(r => [r.rank, r.team_name]), [
    [1, 'Netherlands'], [2, 'Greece'], [3, 'Germany'], [4, 'Serbia'],
  ]);
});

test('sortStandingsRows: falls back to points, GD, GF when ranks are missing or tied', () => {
  const unranked = [
    { rank: 1, team_name: 'B', points: 6, goal_difference: 1, goals_for: 4 },
    { rank: 1, team_name: 'A', points: 6, goal_difference: 3, goals_for: 5 },
    { rank: 1, team_name: 'C', points: 9, goal_difference: 2, goals_for: 4 },
  ];
  const sorted = sortStandingsRows(unranked);
  assert.deepEqual(sorted.map(r => [r.rank, r.team_name]), [
    [1, 'C'], [2, 'A'], [3, 'B'],
  ]);
});
