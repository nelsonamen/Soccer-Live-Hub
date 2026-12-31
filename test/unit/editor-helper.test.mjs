import test from 'node:test';
import assert from 'node:assert/strict';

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
