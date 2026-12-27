const seenByCard = new WeakMap();

export function claimLiveEvent(card, data, ttl = 120000) {
  const uid = data?.event_uid;
  if (!uid) return true;
  const now = Date.now();
  const seen = seenByCard.get(card) || new Map();
  for (const [key, timestamp] of seen) {
    if (now - timestamp > ttl) seen.delete(key);
  }
  if (seen.has(uid)) return false;
  seen.set(uid, now);
  seenByCard.set(card, seen);
  return true;
}

export function liveEventToast(translate, eventType, data) {
  if (eventType === 'soccer_live_goal') return {
    message: `${translate('event.goal').toUpperCase()}! ${data.player || ''} · ${data.home_team} ${data.home_score} - ${data.away_score} ${data.away_team}`,
    variant: 'goal',
  };
  if (eventType === 'soccer_live_goal_cancelled') return {
    message: `↩ ${translate('event.goal_cancelled')} · ${data.home_team} ${data.home_score} - ${data.away_score} ${data.away_team}`,
    variant: 'red',
  };
  if (eventType === 'soccer_live_yellow_card' || eventType === 'soccer_live_red_card') {
    const red = eventType.includes('red');
    return {
      message: `${red ? '🟥' : '🟨'} ${translate(red ? 'event.red_card' : 'event.yellow_card')} · ${data.player || ''}${data.minute ? ` (${data.minute}')` : ''}`,
      variant: red ? 'red' : 'yellow',
    };
  }
  if (eventType === 'soccer_live_match_finished') return {
    message: `${translate('status.finished')}! ${data.home_team} ${data.home_score} - ${data.away_score} ${data.away_team}`,
    variant: 'finished',
  };
  if (eventType.endsWith('_changed')) return {
    message: `🗓 ${translate('event.fixture_changed')} · ${data.home_team} – ${data.away_team}`,
    variant: 'yellow',
  };
  return null;
}

// Compare consecutive Hub snapshots only. No HA bus messages or notifications.
export function hubLiveEvents(before, after) {
  if (!before?.event_id || before.event_id !== after?.event_id) return [];
  const events = [];
  const add = (name, data = {}) => events.push({ event_type: 'soccer_live_' + name, data: {
    ...after, ...data, event_uid: [after.event_id, name, data.team, data.minute, after.home_score, after.away_score].join(':')
  }});
  if (before.state === 'in' && after.state === 'in') {
    for (const side of ['home', 'away']) {
      const field = side + '_score';
      const delta = Number(after[field]) - Number(before[field]);
      if (delta && before[field] !== '' && after[field] !== '') {
        add(delta > 0 ? 'goal' : 'goal_cancelled', {team: after[side + '_team']});
      }
    }
    if (before.detail_loaded && after.detail_loaded) {
      const known = new Set((before.key_events || []).map(e => e.event_id));
      for (const e of after.key_events || []) {
        if (!e.event_id || known.has(e.event_id)) continue;
        const card = /yellow card/i.test(e.type_text) ? 'yellow_card' : /red card/i.test(e.type_text) ? 'red_card' : '';
        if (card) add(card, {team:e.team, player:e.athletes?.[0], minute:parseInt(e.clock, 10)});
      }
    }
  } else if (before.state === 'pre' && after.state === 'pre') {
    if (before.date_iso !== after.date_iso) add('kickoff_changed');
    if (before.venue && after.venue && before.venue !== after.venue) add('venue_changed');
    if (before.home_id !== after.home_id || before.away_id !== after.away_id) add('opponent_changed');
  }
  return events;
}
