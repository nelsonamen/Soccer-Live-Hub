import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamMatchesName, sameTeamRef, isTeamResultForSide } from '../../src/cards/shared-match-result.js';

test('teamMatchesName: exact, subset, but not substring false positives', () => {
  assert.equal(teamMatchesName('Feyenoord', 'Feyenoord'), true);
  assert.equal(teamMatchesName('Feyenoord Rotterdam', 'Feyenoord'), true);   // subset
  assert.equal(teamMatchesName('Feyenoord', 'Feyenoord Rotterdam'), true);   // subset (reverse)
  assert.equal(teamMatchesName('Internacional', 'Inter'), false);            // was a substring false positive
  assert.equal(teamMatchesName('Atlético', 'Atletico'), true);              // accent-insensitive
  assert.equal(teamMatchesName('Porto', 'FC Porto'), true);                 // club prefix tolerance
  assert.equal(teamMatchesName('Sporting Clube de Portugal', 'Sporting CP'), true);
  assert.equal(teamMatchesName('FC Porto B', 'FC Porto'), false);           // reserve team mismatch
  assert.equal(teamMatchesName('', 'Inter'), false);
});

test('team IDs take precedence over coinciding names', () => {
  const team = { id: 209, name: 'Feyenoord' };
  assert.equal(sameTeamRef(team, { id: '209' }), true);
  assert.equal(sameTeamRef(team, { id: 999, name: 'Feyenoord' }), false);
});

test('head-to-head outcomes follow the tracked side and reject unrelated teams', () => {
  const game = { state: 'post', home_id: 456, away_id: 209, home_team: 'Cambuur',
    away_team: 'Feyenoord Rotterdam', home_score: 1, away_score: 4 };
  assert.equal(isTeamResultForSide(game, { id: 209 }), 'W');
  assert.equal(isTeamResultForSide(game, { id: 456 }), 'L');
  assert.equal(isTeamResultForSide(game, 'Feyenoord'), 'W');
  assert.equal(isTeamResultForSide(game, 'Ajax'), null);
  assert.equal(isTeamResultForSide({ ...game, away_score: 1 }, 'Cambuur'), 'D');
});
