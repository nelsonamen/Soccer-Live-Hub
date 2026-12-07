import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRoundInfo,
  formatBracketRoundLabel,
  getBracketRoundRank,
  normalizeBracketRounds,
  alignBracketRounds,
  sortBracketRounds,
  shouldConnectRounds,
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

  // Two-leg unplayed pre-match payload with backend-zeroed scores and tied: true
  const preZeroTwoLeg = classifyTieState(
    {
      leg1: { state: 'pre', home_score: 0, away_score: 0 },
      leg2: { state: 'pre', home_score: 0, away_score: 0 },
      tied: true,
    },
    null,
    null,
    null,
    null
  );
  assert.equal(preZeroTwoLeg.anyPlayed, false);
  assert.equal(preZeroTwoLeg.showTiedAgg, false);

  // Single-leg tie with tied: true must never show "tied on aggregate"
  const singleTied = classifyTieState(
    { single: { state: 'post', home_score: 1, away_score: 1 }, tied: true },
    1,
    1
  );
  assert.equal(singleTied.isTwoLegs, false);
  assert.equal(singleTied.showTiedAgg, false);
});

test('alignBracketRounds orders previous rounds backwards to match next round slots', () => {
  const mkTie = (home, away, winner = '') => ({
    team_a: { name: home, abbrev: home },
    team_b: { name: away, abbrev: away },
    winner_team: winner,
    leg1: { state: 'post', home_team: home, away_team: away },
  });

  // Deliberately scrambled chronological R16 order relative to QF & SF
  const rounds = [
    {
      name: 'Round of 16',
      ties: [
        mkTie('GAL', 'LIV', 'LIV'),
        mkTie('ATA', 'MUN', 'MUN'),
        mkTie('ATM', 'TOT', 'ATM'),
        mkTie('NEW', 'BAR', 'BAR'),
        mkTie('B04', 'ARS', 'ARS'),
        mkTie('BODO', 'SCP', 'SCP'),
        mkTie('PSG', 'CHE', 'PSG'),
        mkTie('RMA', 'MCI', 'RMA'),
      ],
    },
    {
      name: 'Quarterfinals',
      ties: [
        mkTie('RMA', 'MUN', 'MUN'),
        mkTie('SCP', 'ARS', 'ARS'),
        mkTie('BAR', 'ATM', 'ATM'),
        mkTie('PSG', 'LIV', 'PSG'),
      ],
    },
    {
      name: 'Semifinals',
      ties: [
        mkTie('PSG', 'MUN', 'PSG'),
        mkTie('ATM', 'ARS', 'ARS'),
      ],
    },
    {
      name: 'Final',
      ties: [mkTie('PSG', 'ARS')],
    },
  ];

  const aligned = alignBracketRounds(rounds);
  assert.deepEqual(
    aligned[2].ties.map(t => `${t.team_a.name}-${t.team_b.name}`),
    ['PSG-MUN', 'ATM-ARS']
  );
  assert.deepEqual(
    aligned[1].ties.map(t => `${t.team_a.name}-${t.team_b.name}`),
    ['PSG-LIV', 'RMA-MUN', 'BAR-ATM', 'SCP-ARS']
  );
  assert.deepEqual(
    aligned[0].ties.map(t => `${t.team_a.name}-${t.team_b.name}`),
    ['PSG-CHE', 'GAL-LIV', 'RMA-MCI', 'ATA-MUN', 'NEW-BAR', 'ATM-TOT', 'BODO-SCP', 'B04-ARS']
  );
  assert.equal(shouldConnectRounds(aligned[0], aligned[1]), true);
  assert.equal(shouldConnectRounds(aligned[1], aligned[2]), true);
});

test('Nations League disjoint C/D play-outs are not mislabeled Semifinals and do not draw connectors', () => {
  const nlTies16 = Array.from({ length: 16 }, (_, i) => ({
    team_a: { name: `T${i * 2}`, abbrev: `T${i * 2}` },
    team_b: { name: `T${i * 2 + 1}`, abbrev: `T${i * 2 + 1}` },
    season_info: '1/16-finals',
  }));
  const playoutTies = [
    {
      team_a: { name: 'GIB', abbrev: 'GIB' },
      team_b: { name: 'LVA', abbrev: 'LVA' },
      leg1: { state: 'pre', season_info: 'Semifinals' },
    },
    {
      team_a: { name: 'MLT', abbrev: 'MLT' },
      team_b: { name: 'LUX', abbrev: 'LUX' },
      leg1: { state: 'pre', season_info: 'Semifinals' },
    },
  ];

  const sorted = sortBracketRounds([
    { name: '1/16-finals', ties: nlTies16 },
    { name: 'Semifinals', ties: playoutTies },
  ]);

  assert.equal(sorted.length, 2);
  assert.ok(sorted.every(r => formatBracketRoundLabel(r, pt) !== 'Meias-finais'));
  assert.ok(sorted.every(r => formatBracketRoundLabel(r, en) !== 'Semifinals'));
  assert.equal(shouldConnectRounds(sorted[0], sorted[1]), false);
});
