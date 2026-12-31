export function matchHasDetails(match) {
  return match?.detail_loaded === true || Boolean(
    match?.key_events?.length || match?.lineup_home?.length || match?.lineup_away?.length ||
    Object.keys(match?.home_statistics || {}).length || match?.momentum?.length || match?.shotmap?.length
  );
}

export async function requestMatchDetails(hass, attrs, match) {
  const service = attrs?.detail_service;
  if (!service || !match?.event_id || matchHasDetails(match)) return false;
  const [domain, name] = String(service).split('.', 2);
  if (!domain || !name) return false;
  const serviceData = {
    ...(attrs.detail_service_data || {}),
    match_id: String(match.event_id),
  };
  // Soccer Live's response-enabled service can return details immediately over
  // HA's existing call_service WebSocket command. Third-party providers that
  // only expose a fire-and-refresh service keep using the legacy fallback.
  if (['soccer_live_hub', 'soccer_live'].includes(domain) && typeof hass?.callWS === 'function') {
    const result = await hass.callWS({
      type: 'call_service',
      domain,
      service: name,
      service_data: serviceData,
      return_response: true,
    });
    const response = result?.response ?? result?.service_response ?? result;
    const loaded = response?.match;
    if (!loaded || typeof loaded !== 'object' ||
        (loaded.event_id != null && String(loaded.event_id) !== String(match.event_id))) return false;
    Object.assign(match, loaded);
    return true;
  }
  if (typeof hass?.callService !== 'function') return false;
  await hass.callService(domain, name, serviceData);
  return true;
}

// Each open dialog owns its response. HA states are shared and may be frozen.
// pickLastMatch also creates a fresh copy on every render.
export class PopupDetails {
  clear() {
    this.current = null;
  }

  read(hass, attrs, match, refresh) {
    if (!attrs?.detail_service || !match?.event_id || match.detail_loaded ||
        (attrs.hub_domain !== 'soccer_live_hub' && matchHasDetails(match))) {
      this.clear();
      return match;
    }
    const key = JSON.stringify([attrs.config_entry_id, attrs.detail_service,
      match.league_slug, match.season_year, String(match.event_id), match.state]);
    if (this.current?.key !== key) {
      const request = {key, status: 'loading', data: {}};
      this.current = request;
      const copy = {event_id: match.event_id};
      requestMatchDetails(hass, attrs, copy).then(ok => {
        request.status = ok ? 'ready' : 'error';
        if (ok) request.data = copy;
      }).catch(() => {
        request.status = 'error';
      }).finally(() => {
        if (this.current === request) refresh();
      });
    }
    const {status, data} = this.current;
    return {...match, ...data, detail_status: status};
  }
}

export function updatedMatch(attrs, eventId) {
  if (!eventId) return null;
  if (String(attrs?.next_match?.event_id) === String(eventId)) return attrs.next_match;
  for (const list of [attrs?.matches, attrs?.previous_matches, attrs?.upcoming_matches]) {
    const match = list?.find(item => String(item.event_id) === String(eventId));
    if (match) return match;
  }
  return null;
}
