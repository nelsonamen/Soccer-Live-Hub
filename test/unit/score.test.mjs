import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreText, shootoutText, finalStatusText } from '../../src/cards/shared-score.js';
import { headToHeadResult } from '../../src/cards/shared-match-result.js';

test('historical results retain the official shootout winner and a zero score', () => {
  const game = {home: 'FC Porto', away: 'Paredes', home_score: 1, away_score: 1,
    home_penalty: 3, away_penalty: 0, home_winner: true};
  const home = headToHeadResult(game, 'FC Porto');
  assert.equal(home.scoreClass, 'win');
  assert.equal(headToHeadResult(game, 'Paredes').scoreClass, 'loss');
  assert.equal(shootoutText(home.outcome, 'pen.'), '3-0 pen.');
  assert.equal(finalStatusText(home.outcome, () => 'pen.'), '3-0 pen.');
  assert.equal(shootoutText({...home.outcome, penAway: null}, 'pen.'), '');
  assert.equal(headToHeadResult({...game, state: 'pre'}, 'FC Porto').result, null);
});

test('finished game sheets distinguish extra time, penalties without tallies and full time', () => {
  const key = value => value;
  assert.equal(finalStatusText({statusCode:'AET'}, key), 'status.extra_time');
  assert.equal(finalStatusText({statusCode:'PEN'}, key), 'status.pen');
  assert.equal(finalStatusText({statusCode:'FT'}, key), 'status.full_time');
});

test('scoreText: scalars pass through unchanged', () => {
  assert.equal(scoreText('2'), '2');
  assert.equal(scoreText(0), 0);
  assert.equal(scoreText('N/A'), 'N/A');
});

test('scoreText: object score is flattened to displayValue / value', () => {
  assert.equal(scoreText({ value: 2, displayValue: '2' }), '2');
  assert.equal(scoreText({ value: 3 }), '3');
});

test('scoreText: null / undefined use the fallback', () => {
  assert.equal(scoreText(null), '0');
  assert.equal(scoreText(undefined), '0');
  assert.equal(scoreText(null, '-'), '-');
  assert.equal(scoreText({}, '-'), '-');
});
