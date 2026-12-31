import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRoundInfo,
  formatBracketRoundLabel,
  getBracketRoundRank,
  normalizeBracketRounds,
  alignBracketRounds,
  sortBracketRounds,
  splitBracketTracks,
  groupParallelRoundByDivision,
  shouldConnectRounds,
  classifyTieState,
  extractRawBracketRounds,
  buildRoundsFromMatches,
} from '../../src/cards/Bracket/bracket-model.js';
import { extractSeasonContext } from '../../src/cards/shared-match-result.js';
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

test('formatBracketRoundLabel uses metadata only and never guesses round names from array length', () => {
  assert.equal(
    formatBracketRoundLabel({ name: 'Chave', ties: [{ season_info: 'quarterfinals' }] }, pt),
    'Quartos de final'
  );
  // Generic/unknown round with 2 ties must NOT be mislabeled Semifinals
  assert.equal(
    formatBracketRoundLabel({ name: 'Unknown', ties: [{}, {}] }, pt),
    'Eliminatórias'
  );
  assert.equal(
    formatBracketRoundLabel({ name: '3rd Place', ties: [{}] }, pt),
    'Terceiro lugar'
  );
  assert.equal(formatBracketRoundLabel({ name: 'League Phase' }, en), 'League Phase');
  assert.equal(formatBracketRoundLabel({ name: 'Group Stage' }, pt), 'Fase de Grupos');
  assert.equal(
    formatBracketRoundLabel({ name: 'Promotionrelegation Playoffs', ties: [{}] }, pt),
    'Play-offs de subida/descida'
  );
});

test('sortBracketRounds never slices arrays by length and ranks numbered cup rounds before Final', () => {
  const ties22 = Array.from({ length: 22 }, (_, i) => ({ id: i }));
  const keptWhole = sortBracketRounds([
    { name: 'Final', size: 1, ties: [{ id: 'f' }] },
    { name: 'Quadro eliminatório', size: 22, ties: ties22 },
  ]);
  // Without per-tie phase metadata, ties must NOT be sliced by array count
  assert.equal(keptWhole.length, 2);
  assert.ok(keptWhole.some(r => r.ties.length === 22));
  assert.ok(keptWhole.some(r => r.name === 'Final' && r.ties.length === 1));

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

test('season window filters out previous-edition C/D play-offs and separates parallel promotion/relegation play-offs', () => {
  const seasonContext = extractSeasonContext({
    league_info: [{ name: 'UEFA Nations League', startDate: '01-06-2026', endDate: '01-07-2027' }],
  });
  const raw = extractRawBracketRounds(
    {
      competition_name: 'UEFA Nations League',
      league_info: [{ name: 'UEFA Nations League', startDate: '01-06-2026', endDate: '01-07-2027' }],
      rounds: [
        {
          name: 'Promotionrelegation Playoffs',
          ties: [
            { team_a: { name: 'Cyprus' }, team_b: { name: 'North Macedonia' }, division: 'B/C', leg1: { state: 'pre', date_iso: '2027-03-25T19:45:00Z' }, leg2: { state: 'pre', date_iso: '2027-03-28T19:45:00Z' } },
            { team_a: { name: 'Hungary' }, team_b: { name: 'Serbia' }, division: 'A/B', leg1: { state: 'pre', date_iso: '2027-03-25T19:45:00Z' }, leg2: { state: 'pre', date_iso: '2027-03-28T19:45:00Z' } },
          ],
        },
        {
          name: 'Quarterfinals',
          ties: [
            { team_a: { name: 'Netherlands' }, team_b: { name: 'Portugal' }, leg1: { state: 'pre', date_iso: '2027-03-25T19:45:00Z' }, leg2: { state: 'pre', date_iso: '2027-03-28T19:45:00Z' } },
          ],
        },
        {
          name: 'Semifinals',
          ties: [
            // Previous 2024-25 edition C/D play-offs played in March 2026 -> must be excluded by seasonWindow
            { team_a: { name: 'Gibraltar' }, team_b: { name: 'Latvia' }, leg1: { state: 'post', date_iso: '2026-03-26T17:00:00Z', home_score: 0, away_score: 1 }, leg2: { state: 'post', date_iso: '2026-03-31T17:00:00Z', home_score: 1, away_score: 0 } },
            { team_a: { name: 'Malta' }, team_b: { name: 'Luxembourg' }, leg1: { state: 'post', date_iso: '2026-03-26T17:00:00Z', home_score: 0, away_score: 2 }, leg2: { state: 'post', date_iso: '2026-03-31T17:00:00Z', home_score: 3, away_score: 0 } },
          ],
        },
      ],
    },
    [],
    { seasonContext }
  );

  const sorted = sortBracketRounds(raw, { seasonContext });
  const { mainRounds, parallelRounds } = splitBracketTracks(sorted);
  assert.equal(mainRounds.length, 1);
  assert.equal(formatBracketRoundLabel(mainRounds[0], pt), 'Quartos de final');
  assert.equal(parallelRounds.length, 1);
  assert.equal(formatBracketRoundLabel(parallelRounds[0], pt), 'Play-offs de subida/descida');
  assert.equal(shouldConnectRounds(parallelRounds[0], mainRounds[0]), false);
  assert.deepEqual(
    groupParallelRoundByDivision(parallelRounds[0]).map(g => g.division),
    ['A/B', 'B/C']
  );
});

test('disjoint Semifinals played before Quarterfinals are reclassified off the main track even without seasonWindow', () => {
  const sorted = sortBracketRounds([
    {
      name: 'Quarterfinals',
      ties: [
        { team_a: { name: 'Netherlands' }, team_b: { name: 'Portugal' }, leg1: { state: 'pre', date_iso: '2027-03-25T19:45:00Z' } },
      ],
    },
    {
      name: 'Semifinals',
      ties: [
        { team_a: { name: 'Gibraltar' }, team_b: { name: 'Latvia' }, leg1: { state: 'post', date_iso: '2026-03-31T17:00:00Z', home_score: 0, away_score: 1 } },
      ],
    },
  ]);
  const { mainRounds, parallelRounds } = splitBracketTracks(sorted);
  assert.equal(mainRounds.length, 1);
  assert.equal(formatBracketRoundLabel(mainRounds[0], pt), 'Quartos de final');
  assert.equal(parallelRounds.length, 1);
  assert.notEqual(formatBracketRoundLabel(parallelRounds[0], pt), 'Meias-finais');
  assert.equal(shouldConnectRounds(mainRounds[0], parallelRounds[0]), false);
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

test('unresolved slots preserve distinct fixtures without scores, logos or inferred winners', () => {
  const match = { season_info: 'semifinals', state: 'pre', home_team: 'TBD', away_team: null,
    home_score: 0, away_score: 0, home_logo: 'placeholder.png', home_abbrev: 'TBD' };
  const matches = [match, { ...match }, { season_info: 'final', event_id: 3, state: 'pre' }];
  const raw = extractRawBracketRounds({ matches }, matches);
  assert.deepEqual(raw.map(r => r.ties.length), [2, 1]);
  for (const tie of raw.flatMap(r => r.ties)) {
    assert.equal(tie.pendingParticipants, true);
    assert.equal(tie.team_a.logo, undefined);
    assert.equal(tie.winner_team, null);
    assert.equal(classifyTieState(tie).isPending, true);
    assert.equal(classifyTieState(tie).showScoreBoxes, false);
  }
  assert.equal(match.home_team, 'TBD');
  assert.equal(extractRawBracketRounds({ matches: [] }).length, 0);
});

test('draw alternatives are not teams or evidence of progression and remain on the main path', () => {
  const rounds = [
    { name: 'Quarterfinals', ties: [{ team_a: { name: 'Alpha' }, team_b: { name: 'Beta' },
      single: { home_team: 'Alpha', away_team: 'Beta', state: 'post', status: 'FT-Pens', home_score: 1, away_score: 1 } }] },
    { name: 'Semifinals', ties: [{ team_a: { name: 'Winner of Alpha vs Beta' }, team_b: { name: 'Gamma / Delta' } }] },
  ];
  const sorted = sortBracketRounds(extractRawBracketRounds({ rounds }));
  assert.equal(splitBracketTracks(sorted).mainRounds.length, 2);
  assert.ok(!sorted[0].ties[0].winner_team);
  assert.equal(sorted[1].ties[0].team_a.drawLabel, 'Alpha vs Beta');
  assert.equal(sorted[1].ties[0].team_b.name, '');
});

test('a confirmed participant replaces the placeholder on the next sensor update', () => {
  const fixture = { event_id: 44, home_team: 'Alpha', away_team: 'To be determined', season_info: 'final', state: 'pre' };
  const first = buildRoundsFromMatches([fixture])[0].ties[0];
  assert.equal(first.team_a.name, 'Alpha');
  assert.equal(first.team_b.drawLabel, '');
  const second = buildRoundsFromMatches([{ ...fixture, away_team: 'Beta', state: 'post', home_score: 1, away_score: 2 }])[0].ties[0];
  assert.equal(second.winner_team, 'Beta');
  assert.equal(second.team_b.name, 'Beta');
  assert.equal(first.team_b.name, '');
});

test('league and group stages stay out of knockout rounds, including explicit brackets', () => {
  const game = {home_team:'FC Porto', away_team:'Slavia Prague', event_id:'1', season_info:'league-phase'};
  const quarter = {...game, event_id:'2', season_info:'quarterfinals'};
  assert.deepEqual(buildRoundsFromMatches([game]), []);
  assert.deepEqual(buildRoundsFromMatches([game, quarter]).map(r=>r.name), ['quarterfinals']);
  assert.deepEqual(sortBracketRounds([{name:'Fase de Liga', ties:[{single:game}]},
    {name:'Group Stage', ties:[]}, {name:'Final', ties:[]}]).map(r=>r.name), ['Final']);
});
