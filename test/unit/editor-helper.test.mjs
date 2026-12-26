import test from 'node:test';
import assert from 'node:assert/strict';
import { soccerEntityIds } from '../../src/cards/editor-helper.js';

test('soccerEntityIds matches by sensor_type regardless of localized entity_id (#28)', () => {
  const hass = {
    states: {
      // German entity_id that does NOT contain "soccer_live_all" as a substring.
      'sensor.soccer_live_uefa_nations_alle_spiele': { attributes: { sensor_type: 'match_day' } },
      // English entity_id matched by the name pattern.
      'sensor.soccer_live_ned_1_soccerlive_all_ned_1': { attributes: { sensor_type: 'match_day' } },
      // A different Soccer Live sensor type that shouldn't be offered here.
      'sensor.soccer_live_ned_1_standings': { attributes: { sensor_type: 'standings' } },
      // Not a Soccer Live sensor at all.
      'sensor.living_room_temperature': { attributes: {} },
      // Not a sensor domain.
      'light.kitchen': { attributes: { sensor_type: 'match_day' } },
    },
  };
  const result = soccerEntityIds(hass, {
    sensorTypes: ['team_matches', 'team_matches_mixed', 'all_matches_today', 'match_day'],
    includes: ['soccerlive_all', 'soccer_live_all'],
  });
  assert.ok(result.includes('sensor.soccer_live_uefa_nations_alle_spiele'));
  assert.ok(result.includes('sensor.soccer_live_ned_1_soccerlive_all_ned_1'));
  assert.ok(!result.includes('sensor.soccer_live_ned_1_standings'));
  assert.ok(!result.includes('sensor.living_room_temperature'));
  assert.ok(!result.includes('light.kitchen'));
});

test('soccerEntityIds discovers Taça de Portugal cup/match sensors for Bracket editor', () => {
  const hass = {
    states: {
      'sensor.soccer_live_por_taca_portugal': { attributes: { sensor_type: 'match_day' } },
      'sensor.taca_de_portugal': { attributes: { sensor_type: 'team_matches' } },
      'sensor.soccer_live_quadro_eliminatorio_ucl': { attributes: {} },
      'sensor.soccer_live_por_1_standings': { attributes: { sensor_type: 'standings' } },
    },
  };
  const result = soccerEntityIds(hass, {
    sensorTypes: ['bracket', 'match_day', 'team_matches', 'team_matches_mixed', 'all_matches_today', 'cup'],
    includes: ['soccerlive_bracket', 'soccer_live_bracket', 'quadro_eliminatorio', 'taca', 'cup'],
    excludes: ['standings'],
  });
  assert.ok(result.includes('sensor.soccer_live_por_taca_portugal'));
  assert.ok(result.includes('sensor.taca_de_portugal'));
  assert.ok(result.includes('sensor.soccer_live_quadro_eliminatorio_ucl'));
  assert.ok(!result.includes('sensor.soccer_live_por_1_standings'));
});

test('sensor lookup distinguishes names, reserves and competition calendars', async () => {
  const { matchesTeamSensor, discoverSoccerModels } = await import('../../src/cards/editor-helper.js');
  const id = 'sensor.soccer_live_inter_todos_os_jogos';
  assert.equal(matchesTeamSensor(id, {}, 'Inter'), true);
  assert.equal(matchesTeamSensor(id, { team_name: 'Internacional' }, 'Inter'), false);
  assert.equal(matchesTeamSensor(id, { team_name: 'Inter Miami' }, 'Inter'), false);
  assert.equal(matchesTeamSensor(id, { team_name: 'Sporting Clube de Portugal' }, 'Portugal'), false);
  assert.equal(matchesTeamSensor(id, { team_name: 'FC Porto B' }, 'FC Porto'), false);
  assert.equal(matchesTeamSensor(id, { team_name: 'Atlético FC' }, 'Atletico'), true);
  const states = {
    [id]: { attributes: { sensor_type: 'team_matches', team_name: 'Inter' } },
    'sensor.soccer_live_inter_todos': { attributes: { sensor_type: 'match_day' } },
    'sensor.other': { attributes: { sensor_type: 'team_matches', team_name: 'Inter B' } },
  };
  assert.equal(discoverSoccerModels({ states }, { team: 'Inter', auto_discover_models: true }).match_model, id);
  const missing = discoverSoccerModels({ states }, { team: 'Internacional' });
  assert.equal(missing.match_model, '');
  assert.equal(missing.last_match_model, '');
});
