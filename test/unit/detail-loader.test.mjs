import test from 'node:test';
import assert from 'node:assert/strict';
import { matchHasDetails, requestMatchDetails, updatedMatch, PopupDetails } from '../../src/cards/shared-detail-loader.js';

test('dialog keeps only its own response and discards late replies from other matches or phases', async () => {
  const popup = new PopupDetails();
  const pending = [];
  const hass = {callWS: () => new Promise(resolve => pending.push(resolve))};
  const attrs = {detail_service: 'soccer_live_hub.get_match_details', hub_domain: 'soccer_live_hub'};
  const match = Object.freeze({event_id:'41', state:'pre', league_slug:'por.1'});
  let updates = 0;
  const read = m => popup.read(hass, attrs, m, () => { updates++; });
  assert.equal(read(match).detail_status, 'loading');
  read({...match});
  assert.equal(pending.length, 1);
  const current = {...match, event_id:'42'};
  read(current);
  pending[1]({response: {match: {venue: 'New'}}});
  pending[0]({response: {match: {venue: 'Late'}}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(updates, 1);
  assert.equal(read(current).venue, 'New');
  assert.equal(current.venue, undefined);
  assert.equal(read({...current, state:'post'}).venue, undefined);
  popup.clear();
  pending[2]({response: {match: {venue: 'Closed'}}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(updates, 1);
});

test('matchHasDetails remains false for a standalone base fixture', () => {
  assert.equal(matchHasDetails({ event_id: '1', key_events: [], home_statistics: {} }), false);
  assert.equal(matchHasDetails({ event_id: '1', detail_loaded: true }), true);
});

test('requestMatchDetails is a no-op without an optional service', async () => {
  let calls = 0;
  const hass = { callService: async () => { calls += 1; } };
  assert.equal(await requestMatchDetails(hass, {}, { event_id: '1' }), false);
  assert.equal(calls, 0);
});

test('requestMatchDetails forwards generic service data', async () => {
  let call;
  const hass = { callService: async (...args) => { call = args; } };
  const requested = await requestMatchDetails(hass, {
    detail_service: 'custom_provider.load_details',
    detail_service_data: { team_id: 10 },
  }, { event_id: 99 });
  assert.equal(requested, true);
  assert.deepEqual(call, ['custom_provider', 'load_details', { team_id: 10, match_id: '99' }]);
});

test('requestMatchDetails consumes Soccer Live response data immediately', async () => {
  let command;
  const match = { event_id: 99 };
  const hass = {
    callWS: async payload => {
      command = payload;
      return { response: { match: { event_id: '99', detail_loaded: true, key_events: [{ type: 'goal' }] } } };
    },
  };
  const loaded = await requestMatchDetails(hass, {
    detail_service: 'soccer_live.get_match_details',
    detail_service_data: { config_entry_id: 'entry-1' },
  }, match);
  assert.equal(loaded, true);
  assert.equal(match.detail_loaded, true);
  assert.equal(match.key_events.length, 1);
  assert.deepEqual(command, {
    type: 'call_service',
    domain: 'soccer_live',
    service: 'get_match_details',
    service_data: { config_entry_id: 'entry-1', match_id: '99' },
    return_response: true,
  });
});

test('updatedMatch finds refreshed data without provider assumptions', () => {
  const fresh = { event_id: '2', detail_loaded: true };
  assert.equal(updatedMatch({ matches: [{ event_id: '1' }, fresh] }, 2), fresh);
  assert.equal(updatedMatch({ upcoming_matches: [fresh] }, 2), fresh);
  assert.equal(updatedMatch({ previous_matches: [fresh] }, 3), null);
});
