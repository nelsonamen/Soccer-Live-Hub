import { test } from 'node:test';
import assert from 'node:assert/strict';
import { standingText, sortStandingsRows, standingsMatches, standingFixtures } from '../../src/cards/shared-standing.js';

test('team sheet selects five games either side, live games separately and no other team or edition', () => {
  const team = {team_id:'1929',team_name:'Benfica'};
  const base = {home_id:1929,home_team:'SL Benfica',away_team:'Rio Ave',away_id:'2',league_slug:'por.1',season_year:2026};
  const matches = Array.from({length:15}, (_,i)=>({...base, event_id:String(i+1),
    date_iso:new Date(Date.UTC(2026, 11, i+1, 18)).toISOString(),
    state:i===7 ? 'in' : i<7 ? 'post' : 'pre'}));
  const misleading = {...matches[6],event_id:'99'};
  const source = Object.freeze([...matches].reverse().concat([
    {...misleading, league_slug:'por.taca.portugal'},
    {...misleading, season_year:2025},
    {...misleading, home_team:'Benfica',home_id:'999'},
    {...misleading,status_detail:'Postponed'},
    matches[6],
  ]));
  const attrs = {league_slug:'por.1',season_year:2026};
  const scoped = standingsMatches({}, {...attrs,matches:source});
  const {past,live,next} = standingFixtures(team, scoped);
  assert.deepEqual(past.map(m=>m.event_id), ['7','6','5','4','3']);
  assert.deepEqual(live.map(m=>m.event_id), ['8']);
  assert.deepEqual(next.map(m=>m.event_id), ['9','10','11','12','13']);
  assert.deepEqual(standingsMatches({calendar:{attributes:{league_slug:'por.2',matches}}}, attrs, 'calendar'), []);
  assert.deepEqual(standingFixtures(team, []), {live:[],past:[],next:[]});
});

test('empty standings sensor borrows only a unique same-entry calendar for head-to-head', () => {
  const attrs = { config_entry_id: 'league', matches: [], season_id: 2 };
  const match = { season_id: 2, home_team: 'Alpha', away_team: 'Beta', home_score: 3, away_score: 2, state: 'post' };
  const calendar = { attributes: { ...attrs, sensor_type: 'match_day', matches: [match, { ...match, season_id: 1 }] } };
  const states = {
    'sensor.other': { attributes: { ...calendar.attributes, config_entry_id: 'other' } },
    'sensor.games': calendar,
  };
  const groupMatches = standingsMatches(states, attrs);
  assert.deepEqual(groupMatches, [match]);
  const sorted = sortStandingsRows([
    { team_name: 'Beta', points: 9, goal_difference: 5 },
    { team_name: 'Alpha', points: 9, goal_difference: 1 },
  ], { groupMatches });
  assert.equal(sorted[0].team_name, 'Alpha');
  states['sensor.duplicate'] = calendar;
  assert.deepEqual(standingsMatches(states, attrs), []);
  assert.deepEqual(standingsMatches(states, attrs, 'sensor.games'), [match]);
});

const t = k => ({ 'team.pts': 'pts' }[k] || k);
test('match details localize rank, preserve zero points and skip missing standings',()=>{
  assert.equal(standingText({home_rank:5,home_points:27},'home',t,'pt'),'5.º · 27 pts');
  assert.equal(standingText({away_rank:'1',away_points:0},'away',t,'en'),'#1 · 0 pts');
  assert.equal(standingText({away_rank:'3',away_points:'N/A'},'away',t,'pt'),'3.º');
  for (const rank of [null,undefined,0,'N/A','']) {
    assert.equal(standingText({home_rank:rank,home_points:12},'home',t,'pt'),'');
  }
});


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

test('sortStandingsRows: rejects corrupted ranks violating points monotonicity and supports position alias + H2H mini-table', () => {
  // Nations League A3-style corrupted payload: Czechia (0 pts) ranked above Croatia (6 pts)
  const groupA3 = [
    { position: 1, team_name: 'Spain', points: 15, goalDiff: '+8' },
    { position: 2, team_name: 'England', points: 15, goalDiff: '+13' },
    { position: 3, team_name: 'Czechia', points: 0, goalDiff: '-11' },
    { position: 4, team_name: 'Croatia', points: 6, goalDiff: '-10' },
  ];
  const sortedA3 = sortStandingsRows(groupA3);
  assert.equal(sortedA3.rankIntegrityWarning, true);
  assert.deepEqual(sortedA3.map(r => [r.rank, r.team_name]), [
    [1, 'England'], [2, 'Spain'], [3, 'Croatia'], [4, 'Czechia'],
  ]);

  // Nations League A4-style corrupted payload: Norway/Denmark (9 pts) ranked above Portugal (15 pts)
  // Plus H2H match proving Norway beat Denmark head-to-head
  const groupA4 = [
    { rank: 1, team_name: 'Norway', points: 9, goal_difference: 1 },
    { rank: 2, team_name: 'Denmark', points: 9, goal_difference: 2 },
    { rank: 3, team_name: 'Portugal', points: 15, goal_difference: 3 },
    { rank: 4, team_name: 'Wales', points: 3, goal_difference: -6 },
  ];
  const h2hA4 = [
    { state: 'post', home_team: 'Norway', away_team: 'Denmark', home_score: '2', away_score: '0' },
    { state: 'post', home_team: 'Denmark', away_team: 'Norway', home_score: '1', away_score: '1' },
  ];
  const sortedA4 = sortStandingsRows(groupA4, { groupMatches: h2hA4 });
  assert.equal(sortedA4.rankIntegrityWarning, true);
  assert.deepEqual(sortedA4.map(r => [r.rank, r.team_name]), [
    [1, 'Portugal'], [2, 'Norway'], [3, 'Denmark'], [4, 'Wales'],
  ]);

  // Explicit point deduction keeps provider rank trustworthy
  const deducted = [
    { rank: 1, team_name: 'Alpha', points: 10, goal_difference: 2 },
    { rank: 2, team_name: 'Beta', points: 12, goal_difference: 4, deduction: -6 },
  ];
  const sortedDed = sortStandingsRows(deducted);
  assert.equal(sortedDed.rankIntegrityWarning, undefined);
  assert.deepEqual(sortedDed.map(r => r.team_name), ['Alpha', 'Beta']);
});
