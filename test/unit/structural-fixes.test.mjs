import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveMatchOutcome,
  resolveTieOutcome,
  isTeamResultForSide,
  extractSeasonContext,
  matchesSeasonAndCompetition,
} from '../../src/cards/shared-match-result.js';
import {
  formatGroupLabel,
  localizeTeamName,
  repairGluedPhaseWords,
} from '../../src/cards/shared-localization.js';
import {
  extractRawBracketRounds,
  sortBracketRounds,
  splitBracketTracks,
} from '../../src/cards/Bracket/bracket-model.js';
import { blendAttributes } from '../../src/cards/shared-source-blend.js';
import { t } from '../../src/i18n.js';

const pt = (k, vars) => t(k, 'pt', vars);

test('real ESPN Taça de Portugal FT-Pens & AET payload resolves status and prevents false elimination', () => {
  const ftPensMatch = {
    event_id: '401906002',
    date_iso: '2026-08-30T10:00Z',
    season_info: '1st-round',
    group: '1st Round',
    league_name: 'Taca de Portugal',
    home_team: 'Machico',
    away_team: 'Camacha',
    home_score: '2',
    away_score: '2',
    state: 'post',
    status: 'Final Score - After Penalties',
    status_detail: 'FT-Pens',
    period: 5,
    match_summary: { outcome: 'draw', score: '2-2' },
    post_match_analysis: { score: '2-2', winner: 'draw' },
  };
  const penOutcome = resolveMatchOutcome(ftPensMatch);
  assert.equal(penOutcome.completed, true);
  assert.equal(penOutcome.statusCode, 'PEN');
  assert.equal(penOutcome.hasPenalties, true);
  assert.equal(penOutcome.winnerName, null);
  assert.equal(penOutcome.winnerSide, null);

  const aetMatch = {
    event_id: '401906012',
    date_iso: '2026-08-29T16:00Z',
    season_info: '1st-round',
    group: '1st Round',
    league_name: 'Taca de Portugal',
    home_team: 'Malveira',
    away_team: 'Mafra',
    home_score: '2',
    away_score: '3',
    state: 'post',
    status: 'Final Score - After Extra Time',
    status_detail: 'AET',
    period: 4,
    match_summary: { outcome: 'loss', score: '2-3' },
    post_match_analysis: { score: '2-3', winner: 'away' },
  };
  const aetOutcome = resolveMatchOutcome(aetMatch);
  assert.equal(aetOutcome.completed, true);
  assert.equal(aetOutcome.statusCode, 'AET');
  assert.equal(aetOutcome.winnerName, 'Mafra');
  assert.equal(isTeamResultForSide(aetMatch, 'Mafra'), 'W');
  assert.equal(isTeamResultForSide(aetMatch, 'Malveira'), 'L');
});

test('generic cross-round inference resolves FT-Pens winner when advancing team appears in next round', () => {
  const attrs = {
    league_name: 'Taca de Portugal',
    league_info: [{ name: 'Taca de Portugal', startDate: '01-06-2026', endDate: '01-07-2027' }],
    matches: [
      {
        event_id: 'r4-fcp',
        date_iso: '2026-11-20T20:45:00Z',
        season_info: '4th-round',
        group: '4th Round',
        home_team: 'FC Porto',
        away_team: 'Paredes',
        home_score: '1',
        away_score: '1',
        state: 'post',
        status: 'Final Score - After Penalties',
        status_detail: 'FT-Pens',
        period: 5,
        post_match_analysis: { winner: 'draw' },
      },
      {
        event_id: 'r4-mar',
        date_iso: '2026-11-21T16:00:00Z',
        season_info: '4th-round',
        group: '4th Round',
        home_team: 'Marítimo',
        away_team: 'GD Chaves',
        home_score: '0',
        away_score: '0',
        state: 'post',
        status: 'Final Score - After Penalties',
        status_detail: 'FT-Pens',
        period: 5,
        post_match_analysis: { winner: 'draw' },
      },
      {
        event_id: 'r5-fcp',
        date_iso: '2026-12-17T20:45:00Z',
        season_info: '5th-round',
        group: '5th Round',
        home_team: 'União Leiria',
        away_team: 'Porto',
        home_score: '0',
        away_score: '2',
        state: 'post',
        status: 'Full Time',
        status_detail: 'FT',
      },
      {
        event_id: 'r5-mar',
        date_iso: '2026-12-16T18:00:00Z',
        season_info: '5th-round',
        group: '5th Round',
        home_team: 'Marítimo',
        away_team: 'Lusitânia',
        home_score: '2',
        away_score: '1',
        state: 'post',
        status: 'Full Time',
        status_detail: 'FT',
      },
    ],
  };

  const seasonContext = extractSeasonContext(attrs);
  const raw = extractRawBracketRounds(attrs, attrs.matches, { seasonContext });
  const sorted = sortBracketRounds(raw, { seasonContext, matches: attrs.matches });
  const { mainRounds } = splitBracketTracks(sorted);
  assert.equal(mainRounds.length, 2);

  const fcpTie = mainRounds[0].ties.find(tie => tie.team_a.name === 'FC Porto');
  const marTie = mainRounds[0].ties.find(tie => tie.team_a.name === 'Marítimo');
  assert.equal(fcpTie.winner_team, 'FC Porto');
  assert.equal(fcpTie.winner_inferred, true);
  assert.equal(marTie.winner_team, 'Marítimo');
  assert.equal(marTie.winner_inferred, true);
  assert.equal(resolveTieOutcome(fcpTie).statusCode, 'PEN');
});

test('shared-localization repairs glued phases, translates groups A1-D2 and international countries in PT', () => {
  assert.equal(repairGluedPhaseWords('Promotionrelegation Playoffs'), 'Promotion/Relegation Playoffs');
  assert.equal(formatGroupLabel('Group A1', pt, 4), 'Grupo A1');
  assert.equal(formatGroupLabel('GROUP D2', pt, 4), 'Grupo D2');
  assert.equal(formatGroupLabel('League Phase', pt, 1), 'Fase de Liga');

  assert.equal(localizeTeamName('Netherlands', 'pt'), 'Países Baixos');
  assert.equal(localizeTeamName('Germany', 'pt'), 'Alemanha');
  assert.equal(localizeTeamName('England', 'pt'), 'Inglaterra');
  assert.equal(localizeTeamName('Wales', 'pt'), 'País de Gales');
  assert.equal(localizeTeamName('Czechia', 'pt'), 'Chéquia');
  assert.equal(localizeTeamName('Croatia', 'pt'), 'Croácia');
  assert.equal(localizeTeamName('Türkiye', 'pt'), 'Turquia');
  assert.equal(localizeTeamName('Norway', 'pt'), 'Noruega');
  assert.equal(localizeTeamName('Denmark', 'pt'), 'Dinamarca');
  assert.equal(localizeTeamName('FC Porto', 'pt'), 'FC Porto');
});

test('season context and source blending prevent mixing different seasons', () => {
  const ctx = extractSeasonContext({
    season: '2026-27',
    league_info: [{ name: 'UEFA Nations League', startDate: '01-06-2026', endDate: '01-07-2027' }],
  });
  assert.equal(matchesSeasonAndCompetition({ date_iso: '2026-03-31T17:00:00Z' }, ctx), false);
  assert.equal(matchesSeasonAndCompetition({ date_iso: '2027-03-27T19:45:00Z' }, ctx), true);

  const blended = blendAttributes(
    { provider: 'primary', season: '2026-27', matches: [] },
    { provider: 'secondary', season: '2024-25', rounds: [{ name: 'Semifinals', ties: [{}] }], matches: [] }
  );
  assert.equal(blended.rounds, undefined);
});

test('fixture phases split a misleading Round of 32 and exclude the previous edition', () => {
  const seasonContext = extractSeasonContext({ league_info: [
    { name: 'League', startDate: '01-06-2026', endDate: '01-04-2028' }
  ] });
  const fixtures = [
    ['Cyprus', 'North Macedonia', 'promotionrelegation-playoffs'],
    ['Alpha', 'Beta', 'quarterfinals'],
  ].map(([home_team, away_team, season_info]) => ({
    home_team, away_team, season_info, date_iso: '2027-03-25T17:00Z',
  }));
  const ties = fixtures.map(m => ({
    team_a: { name: m.home_team }, team_b: { name: m.away_team },
    leg1: { home_team: m.home_team, away_team: m.away_team, date: m.date_iso, state: 'pre' },
  }));
  const raw = [{ name: 'Semifinals', ties: [{ single: { date: '2026-03-26T17:00Z' } }] },
    { name: 'Round of 32', ties }];
  const tracks = splitBracketTracks(sortBracketRounds(raw, { matches: fixtures, seasonContext }));
  assert.deepEqual(tracks.mainRounds.map(r => r.name), ['quarterfinals']);
  assert.deepEqual(tracks.parallelRounds.map(r => r.name), ['promotionrelegation-playoffs']);
  const distant = fixtures.map(m => ({ ...m, date_iso: '2026-09-10T17:00Z' }));
  assert.equal(sortBracketRounds(raw, { matches: distant, seasonContext })[0].name, 'Round of 32');
});

test('calendar-year competition pairs June and July legs only in the same tie', () => {
  const league_info = [{ name: 'Cup', startDate: '01-01-2026', endDate: '31-12-2026' }];
  const matches = [
    { home_team: 'Alpha', away_team: 'Beta', date_iso: '2026-06-29T19:00Z' },
    { home_team: 'Beta', away_team: 'Alpha', date_iso: '2026-07-06T19:00Z' },
  ].map(m => ({ ...m, state: 'pre', season_info: 'quarterfinals', tie_id: 1 }));
  const ties = () => extractRawBracketRounds({ league_info, matches }, matches)[0].ties;
  assert.equal(ties().length, 1);
  assert.ok(ties()[0].leg2);
  matches[1].tie_id = 2;
  assert.equal(ties().length, 2);
});

test('shootout pair, extra time and scheduled games respect the official outcome', () => {
  const m = { home_team: 'Alpha', away_team: 'Beta', home_score: 1, away_score: 1,
    state: 'post', status_detail: 'FT-Pens', penalties: '3-4' };
  const out = resolveMatchOutcome(m);
  assert.deepEqual([out.penHome, out.penAway, out.winnerName], [3, 4, 'Beta']);
  assert.equal(resolveMatchOutcome({ ...m, winner: { name: 'Alpha' } }).winnerName, 'Alpha');
  assert.equal(resolveMatchOutcome({ ...m, state: 'pre' }).winnerName, null);
  const aet = resolveMatchOutcome({ ...m, status_detail: 'AET', home_score: 2, penalties: null });
  assert.deepEqual([aet.statusCode, aet.winnerName], ['AET', 'Alpha']);
});
