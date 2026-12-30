import { resolveRoundInfo } from './Bracket/bracket-model.js';
import { normalizeTeamName, sameSensorTeam } from './shared-match-result.js';

function isSoccerSensor(entityId, stateObj) {
  if (!entityId || !entityId.startsWith('sensor.')) return false;
  if (entityId.startsWith('sensor.sun_') || entityId.startsWith('sensor.time') || entityId.startsWith('sensor.date')) return false;
  if (entityId.startsWith('sensor.soccer_live_') || entityId.startsWith('sensor.soccer_')) return true;
  const st = stateObj?.attributes?.sensor_type;
  return ['team_match', 'team_matches_mixed', 'team_matches', 'standings', 'last_match', 'top_scorers', 'news', 'bracket', 'club'].includes(st);
}

/** Match a team sensor without falling back to partial club names. */
export function matchesTeamSensor(id, attrs, team) {
  const wanted = normalizeTeamName(team);
  if (!wanted) return false;
  const name = attrs?.team_name || attrs?.team;
  if (name) return sameSensorTeam(name, team);
  // Only use the ID when the provider supplies no team name.
  const slug = normalizeTeamName(id.replace(/^sensor\.(soccer_live_|soccer_)?/, ''));
  return slug === wanted || (slug.startsWith(wanted + ' ') &&
    /^(next|last|todos|proximo|ultimo|all|matches|team|jogos|partidas|\d+)( |$)/.test(slug.slice(wanted.length + 1)));
}

export function discoverSoccerModels(hass, config = {}) {
  const models = {
    match_model: config.match_model || config.entity || '',
    standings_model: config.standings_model || config.standings_entity || '',
    last_match_model: config.last_match_model || '',
    bracket_model: config.bracket_model || '',
  };

  if (!hass?.states) return models;

  const baseEntity = config.match_model || config.entity || '';
  const baseState = baseEntity ? hass.states[baseEntity] : null;
  const teamName = config.team || baseState?.attributes?.team_name || baseState?.attributes?.team || '';
  const leagueName = baseState?.attributes?.league_id || baseState?.attributes?.league || '';

  // The integration owns a single shared calendar per competition.
  const hub = [];
  for (const id in hass.states) {
    const state = hass.states[id];
    if (state?.attributes?.hub_domain === 'soccer_live_hub') hub.push([id,state]);
  }
  const selected = hub.find(([id, state]) => state.attributes.sensor_type === 'team_matches_mixed'
    && (baseEntity ? id === baseEntity : !teamName || matchesTeamSensor(id, state.attributes, teamName)));
  if (selected || (hub.length && !teamName && !baseEntity)) {
    const attrs = selected?.[1].attributes;
    const slugs = (attrs?.competitions || []).map(c => c.slug);
    if (slugs.includes(attrs?.competition_code)) slugs.unshift(attrs.competition_code);
    const phases = new Map();
    const find = type => {
      const entries = hub.filter(([, st]) => st.attributes.sensor_type === type && (type !== 'match_day' ||
        st.attributes.matches?.some(match => {
          const phase = match.season_info || '';
          if (!phases.has(phase)) phases.set(phase, resolveRoundInfo(phase));
          const info = phases.get(phase);
          return info.key && !['round.group_stage', 'round.league_phase'].includes(info.key) && !info.isGeneric;
        })));
      if (!attrs) return entries[0]?.[0] || '';
      for (const slug of slugs) {
        const entry = entries.find(([, st]) => st.attributes.league_slug === slug);
        if (entry) return entry[0];
      }
      return '';
    };
    models.match_model ||= selected?.[0] || '';
    models.last_match_model ||= models.match_model;
    models.standings_model ||= find('standings');
    models.bracket_model ||= find('match_day');
    return models;
  }

  const sensors = Object.entries(hass.states).filter(([id, state]) => isSoccerSensor(id, state));
  // Clean key for matching (e.g. 'feyenoord', 'fcporto', 'portugal', or 'ned_1')
  const cleanKey = (str) => String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const keyLeague = cleanKey(leagueName);
  const baseKey = baseEntity ? cleanKey(baseEntity.replace('sensor.', '').replace('soccer_live_', '')) : '';

  for (const [entityId, stateObj] of sensors) {
    const sensorType = stateObj?.attributes?.sensor_type || '';
    const cleanId = cleanKey(entityId);
    const teamMatch = matchesTeamSensor(entityId, stateObj.attributes, teamName);
    if (teamName && ['team_match', 'team_matches', 'team_matches_mixed', 'last_match'].includes(sensorType) && !teamMatch) continue;

    const matchesContext = (
      teamMatch ||
      (baseKey && cleanId.includes(baseKey)) ||
      (keyLeague && cleanId.includes(keyLeague)) ||
      config.auto_discover_models === true
    );

    if (!matchesContext) continue;

    if (['team_matches_mixed', 'team_matches'].includes(sensorType) || (!sensorType && teamMatch && /all_mixed|todos/.test(entityId))) {
      models.match_model = entityId;
    } else if (!models.match_model && sensorType === 'team_match') {
      models.match_model = entityId;
    } else if (!models.standings_model && sensorType === 'standings') {
      models.standings_model = entityId;
    } else if (!models.last_match_model && (!teamName || teamMatch) && (sensorType === 'last_match' || cleanId.includes('last'))) {
      models.last_match_model = entityId;
    } else if (!models.bracket_model && (sensorType === 'bracket' || cleanId.includes('bracket') || stateObj?.attributes?.rounds || stateObj?.attributes?.bracket)) {
      models.bracket_model = entityId;
    }
  }

  // Fallback scan across all soccer states if models still empty
  if (!models.match_model && !teamName) {
    for (const [entityId, stateObj] of sensors) {
      const sensorType = stateObj?.attributes?.sensor_type || '';
      const cleanId = entityId.toLowerCase();
      if (['team_matches_mixed', 'team_matches'].includes(sensorType) || (!sensorType && (cleanId.includes('all_mixed') || cleanId.includes('todos')))) {
        models.match_model = entityId;
        break;
      }
    }
    if (!models.match_model) {
      for (const [entityId, stateObj] of sensors) {
        if (stateObj?.attributes?.sensor_type === 'team_match') {
          models.match_model = entityId;
          break;
        }
      }
    }
  }

  if (!models.last_match_model && !teamName) {
    for (const [entityId, stateObj] of sensors) {
      const sensorType = stateObj?.attributes?.sensor_type || '';
      const cleanId = entityId.toLowerCase();
      if (sensorType === 'last_match' || cleanId.includes('last')) {
        models.last_match_model = entityId;
        break;
      }
    }
  }

  if (!models.standings_model) {
    for (const [entityId, stateObj] of sensors) {
      if (stateObj?.attributes?.sensor_type === 'standings') {
        models.standings_model = entityId;
        break;
      }
    }
  }

  if (!models.bracket_model) {
    for (const [entityId, stateObj] of sensors) {
      const cleanId = entityId.toLowerCase();
      if (stateObj?.attributes?.sensor_type === 'bracket' || cleanId.includes('bracket') || stateObj?.attributes?.rounds || stateObj?.attributes?.bracket) {
        models.bracket_model = entityId;
        break;
      }
    }
  }

  if (!models.last_match_model && models.match_model) {
    const attrs = hass.states[models.match_model]?.attributes;
    if (Array.isArray(attrs?.previous_matches) || Array.isArray(attrs?.matches)) {
      models.last_match_model = models.match_model;
    }
  }
  return models;
}
