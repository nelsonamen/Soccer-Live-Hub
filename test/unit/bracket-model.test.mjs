import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRoundInfo,
  formatBracketRoundLabel,
  getBracketRoundRank,
  normalizeBracketRounds,
  sortBracketRounds,
  classifyTieState,
} from '../../src/cards/Bracket/bracket-model.js';
import { t } from '../../src/i18n.js';

const pt = (k, vars) => t(k, 'pt', vars);
const en = (k, vars) => t(k, 'en', vars);

test('resolveRoundInfo handles UCL, Nations League, and Taça de Portugal stage names', () => {
  assert.deepEqual(resolveRoundInfo('Knockout round play-offs').key, 'round.knockout_playoffs');
  assert.equal(resolveRoundInfo('1/16-finals').key, 'round.r32');
  assert.equal(resolveRoundInfo('1/8-finals').key, 'round.r16');
  assert.equal(resolveRoundInfo('Quarter-finals').key, 'round.quarterfinals');
  assert.equal(resolveRoundInfo('Semi-finals').key, 'round.semifinals');
  assert.equal(resolveRoundInfo('Third Place').key, 'round.third_place');
  assert.equal(resolveRoundInfo('3rd Place').key, 'round.third_place');
  assert.equal(resolveRoundInfo('Chave').isGeneric, true);
  assert.equal(resolveRoundInfo('Quadro eliminatório').isGeneric, true);

  const r4 = resolveRoundInfo('4th Round');
  assert.equal(r4.key, 'round.cup_round');
  assert.deepEqual(r4.vars, { n: 4 });
  assert.equal(pt(r4.key, r4.vars), '4ª Eliminatória');
  assert.equal(en(r4.key, r4.vars), 'Round 4');
});

test('formatBracketRoundLabel falls back cleanly from generic names to tie metadata and count', () => {
  assert.equal(
    formatBracketRoundLabel({ name: 'Chave', ties: [{ season_info: 'quarterfinals' }] }, pt),
    'Quartos de final'
  );
  assert.equal(
    formatBracketRoundLabel({ name: 'Unknown', ties: [{}, {}] }, pt),
    'Meias-finais'
  );
  assert.equal(
    formatBracketRoundLabel({ name: '3rd Place', ties: [{}] }, pt),
    'Terceiro lugar'
  );
  assert.equal(formatBracketRoundLabel({ name: 'League Phase' }, en), 'League Phase');
  assert.equal(formatBracketRoundLabel({ name: 'Group Stage' }, pt), 'Fase de Grupos');
});

test('sortBracketRounds partitions 22/23 ties and ranks numbered cup rounds before Final', () => {
  const ties22 = Array.from({ length: 22 }, (_, i) => ({ id: i }));
  const partitioned = sortBracketRounds([
    { name: 'Final', size: 1, ties: [{ id: 'f' }] },
    { name: 'Quadro eliminatório', size: 22, ties: ties22 },
  ]);
  assert.deepEqual(
    partitioned.map(r => [r.name, r.ties.length]),
    [['Knockout Playoffs', 8], ['Round of 16', 8], ['Quarterfinals', 4], ['Semifinals', 2], ['Final', 1]]
  );

  // Numbered Taça de Portugal early round with 1 tracked match must still rank before Final
  const cup = sortBracketRounds([
    { name: 'Final', ties: [{}] },
    { name: '4th Round', ties: [{}] },
    { name: 'Quarter-finals', ties: [{}, {}, {}, {}] },
    { name: 'Semi-finals', ties: [{}, {}] },
  ]);
  assert.deepEqual(cup.map(r => r.name), ['4th Round', 'Quarter-finals', 'Semi-finals', 'Final']);
  assert.ok(getBracketRoundRank({ name: 'Third Place' }) < getBracketRoundRank({ name: 'Final' }));
});

test('normalizeBracketRounds groups ties with distinct phase metadata while preserving order', () => {
  const mixed = normalizeBracketRounds([
    {
      name: 'Quadro eliminatório',
      ties: [
        { season_info: 'Quarterfinals' },
        { season_info: 'Semifinals' },
        { season_info: 'Final' },
      ],
    },
  ]);
  assert.deepEqual(mixed.map(r => r.name), ['Quarterfinals', 'Semifinals', 'Final']);
});

test('classifyTieState avoids dashes and tied-aggregate badge on unplayed finals', () => {
  const unplayedPending = classifyTieState({ tied: true });
  assert.equal(unplayedPending.isPending, true);
  assert.equal(unplayedPending.showScoreBoxes, false);
  assert.equal(unplayedPending.showTiedAgg, false);

  const upcomingSingle = classifyTieState({ single: { state: 'pre' }, tied: true });
  assert.equal(upcomingSingle.showScoreBoxes, false);
  assert.equal(upcomingSingle.showTiedAgg, false);

  const penFinal = classifyTieState(
    { single: { state: 'post', home_score: 1, away_score: 1 }, completed: true },
    1,
    1
  );
  assert.equal(penFinal.showScoreBoxes, true);
  assert.equal(penFinal.anyPlayed, true);

  const tiedTwoLeg = classifyTieState(
    { leg1: { state: 'post' }, leg2: { state: 'in' }, tied: true },
    null,
    null,
    1,
    1
  );
  assert.equal(tiedTwoLeg.isTwoLegs, true);
  assert.equal(tiedTwoLeg.isLive, true);
  assert.equal(tiedTwoLeg.showTiedAgg, true);
});
