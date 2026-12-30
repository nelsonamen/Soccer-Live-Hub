import {HubDirectory,teamConfig,generatedModules} from '../../src/cards/shared-hub.js';
function newModules(states) {
  const hub = new HubDirectory();
  hub.update({states});
  return generatedModules(teamConfig({},hub),hub);
}
const groups = [{name:'League',standings:[{team_name:'FC Porto'}]}];
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCount, normalizeHubConfig, visibleModules } from '../../src/cards/shared-modules.js';
import { matchWindow, standingFixtures } from '../../src/cards/shared-standing.js';
import { competitionView } from '../../src/cards/shared-competition-view.js';

const base = { team: 'FC Porto', category: 'Primeira Liga', entity: 'sensor.porto' };
const league = { league_slug:'por.1', league_name:'Portuguese Primeira Liga', season_year:2026 };
const game = (day, state, extra = {}) => ({
  ...league, event_id:String(day), state, date_iso:new Date(Date.UTC(2026, 8, day)).toISOString(),
  home_team:'FC Porto', away_team:'Benfica', home_id:'437', away_id:'1929', ...extra,
});
const mixed = {
  team_name:'FC Porto', team_id:'437', sensor_type:'team_matches_mixed', competition_code:'por.1',
  competitions:[{slug:'por.1',season_year:2026},{slug:'uefa.champions',season_year:2026}],
};
const ids = results => results.map(m => m.event_id);
const state = attributes => ({attributes:{hub_domain:'soccer_live_hub', config_entry_id:'example', ...attributes}});

test('upgrade merges old tabs in scope, keeps explicit settings, is immutable and idempotent', () => {
  const modules = [
    {...base,id:'a',type:'last-match',broadcast_entity:'sensor.other_tv'}, {...base,id:'b',type:'team-form'},
    {...base,id:'c',type:'team',title:'Os azuis',show_previous_matches:false,broadcast_entity:'sensor.tv'},
    {...base,id:'d',type:'team-form',category:'Taça'},
    {...base,id:'e',type:'last-match',entity:'sensor.other'},
  ];
  const before = structuredClone(modules);
  const config = normalizeHubConfig({layout:'stack', modules});
  assert.deepEqual(modules, before);
  assert.deepEqual(normalizeHubConfig(config), config);
  assert.ok(!('layout' in config));
  assert.deepEqual(config.modules.map(m => m.id), ['c','d','e']);
  assert.deepEqual(config.modules[0], {...base,id:'c',type:'team',title:'Os azuis',previous_count:0,
    upcoming_count:5});
  assert.equal(normalizeHubConfig({card_type:'custom:soccer-live-last-match',entity:'sensor.t'}).modules[0].entity,'sensor.t');
});

test('legacy tables and cups preserve the explicit schedule, group and round sources', () => {
  const mini = {...base,type:'mini-standings',max_rows:4,default_group:'Group A'};
  const single = normalizeHubConfig({modules:[mini]}).modules[0];
  assert.equal(single.selected_group,'Group A');
  assert.equal(single.max_teams_visible,undefined);
  const full = normalizeHubConfig({modules:[mini,{...base,type:'standings'}]}).modules[0];
  assert.equal(full.max_teams_visible,undefined);
  assert.equal(full.selected_group,undefined);
  const modules = ['race','mini-standings','standings'].map(type => ({...base, type, id:type}));
  modules.push({...base, type:'bracket', entity:'sensor.rounds', groups_entity:base.entity,
    matches_entity:'sensor.calendar',style:'tree'});
  const [table,...others] = normalizeHubConfig({modules}).modules;
  assert.equal(others.length,0);
  assert.equal(table.id,'standings');
  assert.equal(table.entity,base.entity);
  assert.equal(table.matches_entity,'sensor.calendar');
  assert.equal(table.rounds_entity,'sensor.rounds');
  assert.equal(table.style,undefined);
  assert.equal(normalizeHubConfig({modules:[modules.at(-1)]}).modules[0].initial_view,'knockout');
});

test('zero to five in either direction, featured event kept once despite overlapping sensors', () => {
  const past = Array.from({length:7},(_,i)=>game(i+1,'post'));
  const next = Array.from({length:7},(_,i)=>game(i+9,'pre'));
  const attrs = {...mixed, matches:next, next_match:next[0], upcoming_matches:next.slice(1),
    previous_matches:[...past,past[6]]};
  for(let previous_count=0;previous_count<=5;previous_count++){
    for(let upcoming_count=0;upcoming_count<=5;upcoming_count++){
      const window = matchWindow(attrs,{previous_count,upcoming_count},'pt');
      assert.deepEqual(ids(window.past),['7','6','5','4','3'].slice(0,previous_count));
      assert.equal(window.main.event_id,'9');
      assert.deepEqual(ids(window.next),['10','11','12','13','14'].slice(0,upcoming_count));
    }
  }
  assert.equal(matchCount({previous_count:-1},'previous'),0);
  assert.equal(matchCount({upcoming_count:9},'upcoming'),5);
  const live = matchWindow({...attrs,matches:[...next,game(8,'in')]},{},'en');
  assert.equal(live.main.event_id,'8');
  assert.equal(new Set(ids([...live.past,live.main,...live.next])).size,11);
  assert.equal(live.next[0].event_id,'9');
});

test('mixed schedule excludes other teams, unconfirmed leagues and different editions', () => {
  const cup = {league_slug:'uefa.champions',competition_code:'uefa.champions'};
  const matches = [game(1,'post'),game(2,'post',cup),game(3,'post',{...cup,season_year:2025}),
    game(4,'post',{...cup,home_id:'123',home_team:'Other'}),game(5,'post',{league_slug:''}),
    game(6,'post',{...cup,away_id:'437',home_id:'12',home_team:'Other',away_team:'FC Porto'})];
  const scope = matchWindow({...mixed,matches},{league_slug:cup.league_slug},'pt');
  assert.deepEqual(ids(scope.past),['6','2']);
  assert.equal(scope.main,undefined);
  assert.deepEqual(scope.next,[]);
  assert.deepEqual(ids(matchWindow({...mixed,matches},{all_competitions:true},'pt').past),['6','5','2','1']);
  assert.deepEqual(ids(standingFixtures({id:437,name:'FC Porto'},[matches[5],matches[5]]).past),['6']);
});

test('an archived result is still available, cancelled or postponed matches do not become results', () => {
  const result = {id:25,date:'01-01-2020',home:'FC Porto',away:'Benfica',score:'2-1'};
  const view = matchWindow({match_archive:[result],matches:[{...result,id:26,state:'pst'},
    {...result,id:27,state:'cancelled'}]}, {},'pt');
  assert.deepEqual(ids(view.past),[25]);
  assert.equal(view.past[0].home_score,2);
  assert.equal(view.past[0].away_score,1);
});

test('league titles and league phases do not turn a calendar into a knockout round', () => {
  const matches = ['2026-27 Portuguese Primeira Liga','League Phase','Group Stage'].map((season_info,i) =>
    game(i+1,'pre',{season_info}));
  const states = {
    'sensor.t':state({...league,sensor_type:'standings',standings_groups:[{standings:[]},{standings:[{team_name:'FC Porto'}]}]}),
    'sensor.c':state({...league,sensor_type:'match_day',matches,previous_matches:matches}),
  };
  const lookup = () => competitionView(states,{entity:'sensor.t'});
  assert.equal(lookup().groups.length,1);
  assert.equal(lookup().rounds.length,0);
  assert.equal(lookup().matches.length,3);
  states['sensor.c'].attributes.matches = [...matches,game(4,'pre',{season_info:'Quarterfinals'})];
  assert.equal(lookup().rounds.length,1);
  assert.equal(lookup().rounds[0].ties.length,1);
  states['sensor.t'].attributes.season_year = 2027;
  assert.equal(lookup().rounds.length,0);
  const cup = competitionView(states,{entity:'sensor.c'});
  assert.equal(cup.groups.length,0);
  assert.equal(cup.rounds.length,1);
});

test('new dashboards pair a tracked team with its own calendar or table in the same entry', () => {
  const states = {'sensor.club':state(mixed),
    'sensor.other':state({...league,sensor_type:'standings',config_entry_id:'elsewhere'}),
    'sensor.table':state({...league,sensor_type:'standings',standings_groups:groups}),
    'sensor.cup':state({league_slug:'uefa.champions',sensor_type:'match_day',
      matches:[game(1,'pre',{league_slug:'uefa.champions',season_info:'Final'})]})};
  assert.deepEqual(newModules(states).map(m => [m.type,m.entity,m.league_slug]),[
    ['team','sensor.club','por.1'], ['standings','sensor.table','por.1'],
    ['team','sensor.club','uefa.champions'], ['standings','sensor.cup','uefa.champions'],
  ]);
});

test('a team filter hides paired modules, preserves shared tables and restores saved settings', () => {
  const states = {
    'sensor.porto':state({...mixed,selected_competitions:['uefa.champions']}),
    'sensor.benfica':state({...mixed,team_name:'Benfica',team_id:'1929'}),
    'sensor.shared':state({...league,sensor_type:'standings'}),
    'sensor.other':state({...league,sensor_type:'standings',config_entry_id:'other'}),
  };
  const modules = [
    {...base,id:'liga',type:'team',league_slug:'por.1'},
    {...base,id:'table',type:'standings',entity:'sensor.shared'},
    {...base,id:'removed',type:'standings',entity:'sensor.unknown',league_slug:'por.1'},
    {...base,id:'legacy',type:'standings',entity:'sensor.unknown'},
    {...base,id:'all',type:'team',all_competitions:true},
    {...base,id:'champions',type:'team',category:'Champions',league_slug:'uefa.champions'},
    {team:'Benfica',id:'club',type:'team',entity:'sensor.benfica',league_slug:'por.1'},
    {team:'Benfica',id:'league',type:'standings',entity:'sensor.shared'},
    {id:'independent',type:'standings',entity:'sensor.shared'},
    {...base,id:'other',type:'standings',entity:'sensor.other'},
  ];
  const original = structuredClone(modules);
  assert.deepEqual(visibleModules(modules,states).map(m => m.id),
    ['all','champions','club','league','independent','other']);
  assert.deepEqual(modules,original);
  states['sensor.porto'] = state(mixed);
  assert.equal(visibleModules(modules,states),modules);
});

test('suggestions use the active competitions even when the initial league is excluded', () => {
  const states = {
    'sensor.porto':state({...mixed,selected_competitions:['uefa.champions'],competitions:[mixed.competitions[1]]}),
    'sensor.origin':state({...league,sensor_type:'standings'}),
    'sensor.champions':state({league_slug:'uefa.champions',sensor_type:'standings',standings_groups:groups}),
  };
  assert.deepEqual(newModules(states).map(m => m.entity),['sensor.porto','sensor.champions']);
  const modules = [{type:'team',league_slug:'por.1'},{type:'standings',entity:'sensor.origin'}];
  assert.deepEqual(visibleModules(modules,states,'FC Porto',()=>'sensor.porto'),[]);
});

test('retired table limits, compact options and totals are ignored on old dashboards', () => {
  const legacy = {max_teams_visible:1,compact_mode:true,compact_top:1,compact_bottom:1,show_stats:true};
  const keep = {show_goals_for:true,highlight:false,show_form:true,selected_group:'Group A'};
  const config = normalizeHubConfig({card_type:'standings',...legacy,...keep});
  for (const [key,value] of Object.entries(keep)) assert.equal(config.modules[0][key],value);
  for (const key of Object.keys(legacy)) {
    assert.ok(!(key in config));
    assert.ok(!(key in config.modules[0]));
  }
});

test('a competition view is shared only while all linked sources and selections agree', () => {
  const states = {
    'sensor.t':state({...league, sensor_type:'standings',standings_groups:[{standings:[{team_name:'Porto'}]}]}),
    'sensor.c':state({...league, sensor_type:'match_day', matches:[game(1,'in',{clock:'51'})]}),
  };
  const config = {entity:'sensor.t',matches_entity:'sensor.c',rounds_entity:'sensor.knockout'};
  const first = competitionView(states, config);
  assert.equal(first, competitionView({...states, 'sensor.light':state({})}, {...config}));
  assert.notEqual(first, competitionView(states, {...config,season:2027}));
  states['sensor.c'] = state({...states['sensor.c'].attributes,matches:[game(1,'in',{clock:'52'})]});
  const updated = competitionView(states, config);
  assert.equal(updated.matches[0].clock, '52');
  assert.equal(first.matches[0].clock, '51');
  states['sensor.knockout'] = state({...league, rounds:[]});
  assert.notEqual(updated, competitionView(states, config));
  states['sensor.c'] = state({...states['sensor.c'].attributes,season_year:2027});
  assert.equal(competitionView(states, config).matches.length,0);
});
