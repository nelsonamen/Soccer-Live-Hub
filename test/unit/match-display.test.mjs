import test from 'node:test';
import assert from 'node:assert/strict';
import {formatKickoff, kickoffParts, formatMatchDateFull, nextDayDelay, formatDateOnly} from '../../src/i18n.js';
import {resolveMatchOutcome,resolveTieOutcome} from '../../src/cards/shared-match-result.js';
import {matchWindow} from '../../src/cards/shared-standing.js';
import {livePhase} from '../../src/cards/shared-event-i18n.js';
import {interruptionLabel} from '../../src/cards/shared-match-status.js';

const zone = 'Europe/Lisbon';
test('featured match separates local time, relative day and short weekday without guessing unknown times',()=>{
  const now=Date.parse('2026-12-30T12:00Z');
  const game={date_iso:'2027-01-10T20:30Z'};
  assert.deepEqual(kickoffParts(game,'pt',zone,now),{time:'20:30',day:'10/01',weekday:'Dom.'});
  assert.deepEqual(kickoffParts({...game,time_tbd:true},'en',zone,now),{time:'TBD',day:'10/01',weekday:'Sun'});
  assert.deepEqual(kickoffParts({},'pt',zone,now),{time:'A def.',day:'',weekday:''});
  assert.deepEqual(kickoffParts({date_iso:'2027-07-11T23:30Z'},'pt',zone,now),
    {time:'00:30',day:'12/07',weekday:'Seg.'});
  assert.deepEqual(kickoffParts(game,'pt',zone,Date.parse('2027-01-09T23:58Z')),
    {time:'20:30',day:'Amanhã',weekday:''});
});

const kickoff = (date_iso,now,lang='pt') => formatKickoff({date_iso}, lang, zone, Date.parse(now));
test('kickoff uses the local date in winter, summer and across the year boundary', () => {
  const match = '2027-01-10T20:30Z';
  assert.equal(kickoff(match,'2027-01-10T10:00Z'),'Hoje · 20:30');
  assert.equal(kickoff(match,'2027-01-09T23:59Z'),'Amanhã · 20:30');
  assert.equal(kickoff(match,'2027-01-08T23:59Z'),'10/01 · 20:30');
  assert.equal(kickoff('2026-07-12T23:30Z','2026-07-12T22:59Z','en'),'Tomorrow · 00:30');
  assert.equal(kickoff('2026-07-12T23:30Z','2026-07-12T23:01Z','en'),'Today · 00:30');
  assert.equal(kickoff('2027-01-01T10:00Z','2026-12-31T23:59Z'),'Amanhã · 10:00');
  assert.equal(formatDateOnly('2026-07-12T23:30Z','en',zone),'13 Jul');
  assert.match(formatMatchDateFull('2026-07-12T23:30Z','pt',zone),/13\/07\/2026 00:30/);
  assert.equal(formatKickoff({date_iso:match,time_tbd:true},'en',zone,Date.parse(match)),'Today · TBD');
  assert.equal(formatKickoff({date_iso:'not a date'},'pt',zone),'A def.');
});

test('both Lisbon clock changes use calendar days and the offset at kickoff', () => {
  assert.equal(kickoff('2026-03-29T01:30Z','2026-03-28T23:30Z'),'Amanhã · 02:30');
  assert.equal(kickoff('2026-03-29T23:00Z','2026-03-29T00:01Z'),'Amanhã · 00:00');
  assert.equal(kickoff('2026-10-25T23:30Z','2026-10-24T23:01Z'),'Hoje · 23:30');
  assert.equal(nextDayDelay(zone,Date.parse('2026-03-29T00:00Z')),23*3600000);
  assert.equal(nextDayDelay(zone,Date.parse('2026-10-24T23:00Z')),25*3600000);
  assert.equal(nextDayDelay('Asia/Kathmandu',Date.parse('2026-10-24T18:14:45Z')),15000);
});

test('ESPN phases override stale clocks and avoid guessing the interval', () => {
  const match = {state:'in',clock:"45'+1'",status_detail:'Halftime'};
  for (const [status,key] of Object.entries({
    STATUS_HALFTIME:'halftime',STATUS_FIRST_HALF:'first_half',STATUS_IN_PROGRESS:'live',
    STATUS_SECOND_HALF:'second_half',STATUS_EXTRA_TIME:'extra_time',
    STATUS_EXTRA_TIME_HALFTIME:'extra_time_halftime',STATUS_SHOOTOUT:'shootout',
  })) {
    assert.equal(livePhase({...match,status}),'status.'+key);
    assert.equal(resolveMatchOutcome({...match,status}).isLive,true);
  }
  assert.equal(resolveMatchOutcome({status:'STATUS_HALFTIME'}).isLive,true);
  assert.equal(livePhase({state:'in',clock:"45'+1'"}),'status.live');
});

test('interrupted games cannot be mistaken for live or completed results', () => {
  for (const [status, code, pt, en] of [
    ['STATUS_POSTPONED','PST','Adiado','Postponed'],
    ['STATUS_SUSPENDED','SUSP','Suspenso','Suspended'],
    ['STATUS_CANCELED','CANC','Cancelado','Cancelled'],
    ['STATUS_CANCELLED','CANC','Cancelado','Cancelled'],
  ]) {
    const game = {status,state:'in',home_score:'2',away_score:'0'};
    const outcome = resolveMatchOutcome(game);
    assert.equal(outcome.statusCode,code);
    assert.ok(!outcome.isLive && !outcome.completed && outcome.homeScore === null);
    assert.equal(interruptionLabel(code,'pt'),pt);
    assert.equal(interruptionLabel(code,'en'),en);
    const tie = resolveTieOutcome({leg1:{state:'post'},leg2:game});
    assert.equal(tie.statusCode,code);
    assert.ok(!tie.completed && !tie.isLive);
  }
  for(const [status,code] of [['STATUS_FINAL_PEN','PEN'],['STATUS_FINAL_AET','AET'],['STATUS_FULL_TIME','FT']]) {
    const outcome = resolveMatchOutcome({status,state:'post'});
    assert.equal(outcome.statusCode,code);
    assert.equal(outcome.completed,true);
  }
});

test('an interrupted live match stays separate from results and future fixtures', () => {
  const match = {event_id:'1', state:'in', status:'STATUS_SUSPENDED'};
  const upcoming = {event_id:'2', state:'pre', status:'STATUS_SCHEDULED'};
  const attrs = {hub_domain:'soccer_live_hub', matches:[match,upcoming]};
  const {past,main,next} = matchWindow(attrs,{},'pt');
  assert.equal(main,match);
  assert.deepEqual(past,[]);
  assert.deepEqual(next,[upcoming]);
  attrs.matches = [{...match,state:'post',status:'STATUS_CANCELED'}, upcoming];
  assert.equal(matchWindow(attrs,{},'pt').main,upcoming);
});

test('a live return leg supplies the phase independently of the first leg result', () => {
  const leg1 = {state:'post',status:'STATUS_FULL_TIME',clock:"90'"};
  const leg2 = {state:'in',status:'STATUS_HALFTIME',clock:"45'+1'"};
  const tie = resolveTieOutcome({leg1,leg2});
  assert.equal(tie.liveMatch,leg2);
  assert.equal(tie.completed,false);
  assert.equal(livePhase(tie.liveMatch),'status.halftime');
});
