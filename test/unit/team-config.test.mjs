import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generatedModules,hexColor,HubDirectory,orderedCompetitions,setPreference,teamConfig,
} from '../../src/cards/shared-hub.js';

const competitions = [{slug:'liga',name:'League',season_year:2026},{slug:'cup',name:'Cup'}];
const state = (sensor_type,data,ids=['1','2']) => ({state:'ready',attributes:{
  sensor_type,hub_team_ids:ids,config_entry_id:'example',hub_domain:'soccer_live_hub',...data,
}});
const team = (id,data={},ids) => state('team_matches_mixed',{team_id:id,team_name:'Club '+id,competitions,...data},ids);
const table = (league_slug,data={})=>state('standings',{league_slug,
  standings_groups:[{name:'G',standings:[{team_id:1,rank:1}]}],...data});
function snapshot() {
  return {'sensor.one':team('1'),'sensor.two':team('2'),'sensor.shared':table('liga'),'sensor.cup':table('cup')};
}
function directory(states=snapshot()) {
  const hub = new HubDirectory();
  hub.update({states});
  return hub;
}

test('migrating mixed preferences twice retains order, counts, defaults and per-league groups',()=>{
  const hub=directory();
  const raw={layout:'stack',appearance:'dark',title:'Title',subtitle:'Subtitle',show_tab_logos:false,modules:[
    {type:'team',entity:'sensor.two',league_slug:'cup',previous_count:2,hide_broadcasts:true},
    {type:'standings',team:'Club 2',entity:'sensor.cup',selected_group:'G',highlight:false,show_goals_for:true},
    {type:'last-match',entity:'sensor.one',league_slug:'liga'},
    {type:'team',entity:'sensor.two',league_slug:'liga',upcoming_count:0},
    {type:'standings',team:'Club 2',entity:'sensor.shared'},
    {type:'team-form',entity:'sensor.one',league_slug:'liga'},
  ]};
  const before=structuredClone(raw);
  const c=teamConfig(raw,hub);
  assert.deepEqual(raw,before);
  assert.deepEqual(teamConfig(c,hub),c);
  assert.ok(!('layout' in c) && !('modules' in c));
  assert.deepEqual([c.title,c.subtitle,c.appearance,c.show_tab_logos],['Title','Subtitle','dark',false]);
  assert.deepEqual(c.teams.map(t=>t.id),['2','1']);
  const list=generatedModules(c,hub);
  assert.equal(list.length,8);
  assert.equal(new Set(list.map(m=>m.id)).size,8);
  const [cup,ct,liga,lt]=list;
  assert.deepEqual([cup.league_slug,cup.previous_count,ct.highlight,ct.selected_group],['cup',2,false,'G']);
  assert.deepEqual([liga.previous_count,liga.upcoming_count,lt.highlight,lt.show_goals_for,lt.selected_group],[5,0,true,false,undefined]);
  assert.ok(list.every(m=>!('hide_broadcasts' in m)));
  const next=setPreference(c.teams[0],'previous_count',1);
  assert.equal(next.overrides.liga.upcoming_count,0);
  assert.ok(!('previous_count' in next.overrides.liga));
  assert.equal(generatedModules({teams:[next]},hub)[2].previous_count,1);
});

test('drop retired TV options without mutating saved teams or other competition settings',()=>{
  const hub=directory();
  const old={broadcast:'Channel A',broadcast_entity:'sensor.tv',hide_broadcasts:false};
  const raw={...old,teams:[
    {id:'1',...old,previous_count:0,overrides:{liga:old,cup:{...old,upcoming_count:2,highlight:false}}},
    {id:'2',overrides:{cup:{hide_broadcasts:true}}},
  ]};
  const before=structuredClone(raw);
  const clean=teamConfig(raw,hub);
  assert.deepEqual(raw,before);
  assert.deepEqual(clean.teams,[
    {id:'1',previous_count:0,overrides:{cup:{upcoming_count:2,highlight:false}}},
    {id:'2'},
  ]);
  assert.deepEqual(teamConfig(clean,hub),clean);
  for (const item of [clean,...generatedModules(clean,hub)]) {
    for (const key of Object.keys(old)) assert.ok(!(key in item));
  }
});

test('IDs survive renaming and a new qualification, new teams stay unselected, removed ones lose all bindings',()=>{
  const states=snapshot();
  const hub=directory(states);
  const config=teamConfig({teams:[1,'1',{id:'2',competitions:['cup','liga']}]},hub);
  assert.equal(config.teams.length,2);
  assert.equal(hub.update({states:{...states,'sensor.unrelated':{state:0}}}),false);
  const ids=['1','2','3'];
  const renamed=team('1',{team_label:'A',team_logo:'a.png',team_color:'AB0099',competitions:[...competitions,{slug:'extra'}]},ids);
  hub.update({states:{'sensor.renamed':renamed,'sensor.three':team('3',{},ids),'sensor.two':team('2',{},ids)}});
  assert.equal(hub.teams.size,3);
  assert.equal(hub.teams.get('1').color,'#AB0099');
  assert.deepEqual(generatedModules(config,hub).map(m=>[m.team,m.league_slug]),[
    ['A','liga'],['A','cup'],['A','extra'],['Club 2','cup'],['Club 2','liga']]);
  hub.update({states:{'sensor.two':team('2',{competitions:[competitions[0]]},['2'])}});
  assert.deepEqual(generatedModules(config,hub).map(m=>m.entity),['sensor.two']);
  assert.deepEqual(orderedCompetitions(hub.teams.get('2'),config.teams[1]),[competitions[0]]);
  hub.update({states:{},entities:{}});
  assert.deepEqual(generatedModules(config,hub),[]);
});

test('temporary disconnection, unavailable sensors and provider errors never erase selections',()=>{
  const states=snapshot();
  const hub=directory(states);
  const input={teams:[{id:'1',previous_count:0},{id:'2',show_matches:false}]};
  const config=teamConfig(input,hub);
  const before=generatedModules(config,hub);
  for (const [hass,status] of [
    [{connected:false,states:{}},'offline'],
    [{states:{...states,'sensor.one':{state:'unavailable',attributes:{}}}},'partial'],
    [{states:{...states,'sensor.one':team('1',{stale:true,competitions:[]})}},'partial'],
    [{states},'ready'],
  ]) {
    hub.update(hass);
    assert.equal(hub.status,status);
    assert.deepEqual(generatedModules(teamConfig(input,hub),hub),before);
  }
  assert.equal(before.filter(m=>m.team_id==='2' && m.type==='team').length,0);
  assert.deepEqual(teamConfig(input,directory(states)),config);
});

test('a calendar alone stays accessible without a blank table and separate seasons never mix',()=>{
  const hub=directory({...snapshot(),'sensor.shared':table('liga',{season_year:2025}),
    'sensor.cup':state('match_day',{league_slug:'cup',matches:[{season_info:'League Phase'}]})});
  const list=generatedModules({teams:[{id:'1'}]},hub);
  assert.deepEqual(list.map(m=>m.type),['team','team']);
  assert.equal(list[1].matches_entity,'sensor.cup');
});

test('HEX accepts exactly six digits, with or without one hash',()=>{
  for(const value of ['#000000','f0af02','#33AAee'])assert.equal(hexColor(value),'#'+value.slice(-6).toUpperCase());
  for(const value of [null,42,'','#ABC','#12345g','##ABCDEF','#11223344','red;','var(--color)'])assert.equal(hexColor(value),'');
});

test('only explicit league subscriptions remain on a standalone card after adding a team',()=>{
  const hub=directory({
    'sensor.shared':table('liga',{followed:true}),
    'sensor.other':table('cup',{followed:false}),
    'sensor.one':team('1'),
    'sensor.two':team('2'),
  });
  assert.deepEqual(generatedModules({teams:[],standalone:true},hub).map(m=>m.league_slug),['liga']);
  const withTeam=generatedModules({teams:[{id:'1'}],standalone:true},hub);
  assert.deepEqual(withTeam.map(m=>m.type),['team','standings','team','standings']);
});

test('a reload with conflicting roster snapshots stays partial and preserves the previous team',()=>{
  const hub=directory();
  hub.update({states:{'sensor.two':team('2',{},['2']),'sensor.one':team('1')}});
  assert.equal(hub.status,'partial');
  assert.deepEqual(teamConfig({teams:[1,2]},hub).teams.map(t=>t.id),['1','2']);
  hub.update({states:{'sensor.two':team('2',{},['2'])}});
  assert.equal(hub.status,'ready');
  assert.deepEqual(teamConfig({teams:[1,2]},hub).teams.map(t=>t.id),['2']);
});

test('a live update on a layered HA snapshot retains inherited teams and tables',()=>{
  const states=snapshot();
  const hub=directory(states);
  const live=Object.create(states);
  live['sensor.one']=team('1',{team_color:'002299'});
  hub.update({states:live});
  assert.equal(hub.status,'ready');
  assert.equal(hub.teams.get('1').color,'#002299');
  assert.equal(hub.teams.size,2);
  assert.equal(generatedModules(teamConfig({},hub),hub).length,8);
});

test('same names, renamed sensors, legacy category labels and shared league data stay unambiguous',()=>{
  const hub=directory({...snapshot(),'sensor.two':team('2',{team_name:'Club 1'})});
  const c=teamConfig({modules:[
    {type:'team',team_id:'1',team:'A',entity:'sensor.two',category:'custom',league_slug:'cup'},
    {type:'standings',team:'A',category:'custom',selected_group:'G'},
    {type:'team',team_id:'2',team:'B',entity:'sensor.one'},
  ]},hub);
  assert.deepEqual(c.teams.map(t=>t.id),['1','2']);
  assert.equal(c.teams[0].overrides.cup.selected_group,'G');
  const list=generatedModules(c,hub);
  assert.equal(list[0].entity,'sensor.one');
  assert.equal(new Set(list.map(m=>m.team)).size,2);
  assert.equal(list.filter(m=>m.entity==='sensor.shared').length,2);
});
