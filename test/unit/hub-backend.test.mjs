import {HubDirectory} from '../../src/cards/shared-hub.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverSoccerModels } from '../../src/cards/editor-helper.js';
import { competitionSchedule } from '../../src/cards/shared-standing.js';
import { requestMatchDetails } from '../../src/cards/shared-detail-loader.js';

const state = (sensor_type, league_slug, extra = {}) => ({attributes:{
  sensor_type, league_slug, config_entry_id: 'shared', hub_domain:'soccer_live_hub', ...extra
}});
test('renamed team, shared calendars and per-card choices', () => {
  const states = {
    'sensor.other': state('standings','eng.1'),
    'sensor.en': state('match_day','eng.1',{matches:[{}]}),
    'sensor.pt': state('match_day','por.1',{matches:[{}]}),
    'sensor.table': state('standings','por.1'),
    'sensor.renamed': state('team_matches_mixed', '', {team_id:'437',team_name:'FC Porto',competitions:[{slug:'por.1'}]})
  };
  const models = discoverSoccerModels({states},{team:'FC Porto'});
  assert.equal(models.match_model, 'sensor.renamed');
  assert.equal(models.standings_model, 'sensor.table');
  assert.equal(competitionSchedule(states, states['sensor.table'].attributes), states['sensor.pt'].attributes);
  const hub = new HubDirectory();
  hub.update({states});
  assert.equal(hub.teams.size, 1);
  assert.equal(discoverSoccerModels({states},{team:'FC Porto',standings_model:'sensor.other'}).standings_model,'sensor.other');
});

test('Hub detail service requests response over HA websocket', async () => {
  const match = {event_id:'437'};
  const hass = {callWS: async command => {
    assert.equal(command.domain,'soccer_live_hub');
    assert.equal(command.return_response,true);
    return {response:{match:{formation_home:'4-3-3'}}};
  }};
  await requestMatchDetails(hass,{detail_service:'soccer_live_hub.get_match_details'},match);
  assert.equal(match.formation_home,'4-3-3');
});

import { hubLiveEvents } from '../../src/cards/shared-live-event.js';
import { formatMatchDateFull, formatMatchDate } from '../../src/i18n.js';

test('live score changes stay scoped to the same event', () => {
  const match = {event_id:'1', state:'in',home_score:'0',away_score:'0',home_team:'FC Porto'};
  assert.equal(hubLiveEvents(match,{...match,home_score:'1'})[0].event_type,'soccer_live_goal');
  assert.deepEqual(hubLiveEvents(match,{...match,event_id:'2',home_score:'1'}),[]);
});

test('ESPN kickoff timestamps are formatted in both languages', () => {
  for (const lang of ['pt','en']) {
    assert.doesNotMatch(formatMatchDateFull('2026-12-28T20:45Z',lang),/T20|Z/);
    assert.doesNotMatch(formatMatchDate('2026-12-28T20:45Z',lang),/T20|Z/);
  }
});

import { blendHassSources } from '../../src/cards/shared-source-blend.js';

test('individual modules can scope a shared team calendar without mutating it', () => {
  const league = {league_slug:'por.1',state:'pre',event_id:'1'};
  const cup = {league_slug:'uefa.champions',state:'pre',event_id:'2'};
  const hass = {states:{'sensor.team':state('team_matches_mixed','',{matches:[league,cup],previous_matches:[{...league,state:'post'}]})}};
  const scoped = blendHassSources(hass,{entity:'sensor.team',league_slug:'uefa.champions'}).states['sensor.team'].attributes;
  assert.deepEqual(scoped.matches.map(m=>m.event_id),['2']);
  assert.equal(scoped.previous_matches.length,0);
  assert.equal(hass.states['sensor.team'].attributes.matches.length,2);
});
