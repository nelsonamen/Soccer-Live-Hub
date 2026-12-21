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
  extractRawBracketRounds,
  buildRoundsFromMatches,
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

test('Nations League 16 avos-de-final bucket resolves to Quartos de final and keeps Play-offs second', () => {
  const nlTies16 = Array.from({ length: 16 }, (_, i) => ({
    team_a: { name: i === 0 ? 'Netherlands' : `TeamA${i}`, abbrev: i === 0 ? 'NED' : `A${i}` },
    team_b: { name: i === 0 ? 'Portugal' : `TeamB${i}`, abbrev: i === 0 ? 'POR' : `B${i}` },
  }));
  const playoutTies = [
    {
      team_a: { name: 'Gibraltar', abbrev: 'GIB' },
      team_b: { name: 'Latvia', abbrev: 'LVA' },
      leg1: { state: 'post', home_team: 'Gibraltar', away_team: 'Latvia', home_score: 0, away_score: 1 },
      leg2: { state: 'post', home_team: 'Latvia', away_team: 'Gibraltar', home_score: 1, away_score: 0 },
      completed: true,
      winner_team: 'Latvia',
    },
  ];
  const scheduleMatches = [
    {
      home_team: 'Netherlands',
      away_team: 'Portugal',
      state: 'pre',
      season_info: 'Quarterfinals',
      date_iso: '2027-03-27T19:45:00Z',
    },
  ];

  const sorted = sortBracketRounds(
    [
      { name: '16 avos-de-final', ties: nlTies16 },
      { name: 'Semifinals', ties: playoutTies },
    ],
    { matches: scheduleMatches, competition: 'UEFA Nations League' }
  );

  assert.equal(sorted.length, 2);
  assert.equal(formatBracketRoundLabel(sorted[0], pt), 'Quartos de final');
  assert.equal(formatBracketRoundLabel(sorted[1], pt), 'Play-offs');
  assert.ok(sorted.every(r => formatBracketRoundLabel(r, pt) !== '16 avos-de-final'));
});

test('Nations League splits 16-tie bucket cleanly when full schedule provides distinct phases', () => {
  const ties = [
    { team_a: { name: 'Netherlands' }, team_b: { name: 'Portugal' } },
    { team_a: { name: 'Belgium' }, team_b: { name: 'Germany' } },
    { team_a: { name: 'Cyprus' }, team_b: { name: 'North Macedonia' } },
    { team_a: { name: 'Belarus' }, team_b: { name: 'Israel' } },
  ];
  const matches = [
    { home_team: 'Netherlands', away_team: 'Portugal', season_info: 'Quarterfinals' },
    { home_team: 'Belgium', away_team: 'Germany', season_info: 'Quarterfinals' },
    { home_team: 'Cyprus', away_team: 'North Macedonia', season_info: 'Knockout Playoffs' },
    { home_team: 'Belarus', away_team: 'Israel', season_info: 'Knockout Playoffs' },
  ];

  const sorted = sortBracketRounds(
    [{ name: '16 avos-de-final', ties }],
    { matches, competition: 'UEFA Nations League' }
  );

  assert.equal(sorted.length, 2);
  assert.equal(formatBracketRoundLabel(sorted[0], pt), 'Quartos de final');
  assert.equal(sorted[0].ties.length, 2);
  assert.equal(formatBracketRoundLabel(sorted[1], pt), 'Play-offs');
  assert.equal(sorted[1].ties.length, 2);
});

test('Taça de Portugal cup round labels and match-based bracket synthesis work across formats', () => {
  assert.equal(pt(resolveRoundInfo('Ronda 4').key, resolveRoundInfo('Ronda 4').vars), '4ª Eliminatória');
  assert.equal(pt(resolveRoundInfo('4.ª Eliminatória').key, resolveRoundInfo('4.ª Eliminatória').vars), '4ª Eliminatória');
  assert.equal(pt(resolveRoundInfo('Fourth Round').key, resolveRoundInfo('Fourth Round').vars), '4ª Eliminatória');
  assert.equal(pt(resolveRoundInfo('4th Round Proper').key, resolveRoundInfo('4th Round Proper').vars), '4ª Eliminatória');
  assert.equal(resolveRoundInfo('1/8 final').key, 'round.r16');
  assert.equal(resolveRoundInfo('64 avos-de-final').key, 'round.r128');

  const raw = extractRawBracketRounds({
    sensor_type: 'match_day',
    league_name: 'Taça de Portugal',
    matches: [
      {
        event_id: 'tp-1',
        home_team: 'Lusitânia Lourosa',
        away_team: 'FC Porto',
        state: 'pre',
        season_info: '4th Round',
        date_iso: '2026-11-22T20:45:00Z',
      },
      {
        event_id: 'tp-2',
        home_team: 'Benfica',
        away_team: 'Estrela',
        state: 'post',
        home_score: 1,
        away_score: 1,
        home_penalty: 5,
        away_penalty: 4,
        season_info: '4th Round',
        date_iso: '2026-11-21T20:45:00Z',
      },
      {
        event_id: 'tp-sf-1',
        home_team: 'FC Porto',
        away_team: 'Sporting CP',
        state: 'post',
        home_score: 2,
        away_score: 1,
        season_info: 'Semi-finals',
        date_iso: '2027-02-04T20:00:00Z',
      },
      {
        event_id: 'tp-sf-2',
        home_team: 'Sporting CP',
        away_team: 'FC Porto',
        state: 'pre',
        season_info: 'Semi-finals',
        date_iso: '2027-04-08T20:00:00Z',
      },
    ],
  });

  const sorted = sortBracketRounds(raw, { competition: 'Taça de Portugal' });
  assert.equal(sorted.length, 2);
  assert.equal(formatBracketRoundLabel(sorted[0], pt), '4ª Eliminatória');
  assert.equal(sorted[0].ties.length, 2);
  assert.equal(sorted[0].ties[1].winner_team, 'Benfica');
  assert.equal(formatBracketRoundLabel(sorted[1], pt), 'Meias-finais');
  assert.equal(sorted[1].ties.length, 1);
  assert.ok(sorted[1].ties[0].leg1 && sorted[1].ties[0].leg2);

  // Also test mixed-sensor competition filtering in buildRoundsFromMatches
  const mixedRounds = buildRoundsFromMatches(
    [
      { home_team: 'FC Porto', away_team: 'Benfica', league_name: 'Primeira Liga', season_info: 'Regular Season' },
      { home_team: 'FC Porto', away_team: 'Braga', league_name: 'Taça de Portugal', season_info: 'Ronda 4' },
    ],
    { competition: 'Taça de Portugal', sensorType: 'team_matches_mixed' }
  );
  assert.equal(mixedRounds.length, 1);
  assert.equal(mixedRounds[0].ties[0].team_b.name, 'Braga');
});
