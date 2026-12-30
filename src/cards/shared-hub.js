// The only source for new cards is the Hub. Never persist entity IDs or fixture
// payloads in the team list. The legacy reader handles older Lovelace YAML.
import {normalizeHubConfig, matchCount, retiredChannelOptions} from './shared-modules.js';
import {displayCompetitionName} from './shared-competition.js';
import {competitionView} from './shared-competition-view.js';
import {resolveAppearance} from '../skin-config.js';

const DOMAIN = 'soccer_live_hub';
const registries = new WeakMap();
const snapshots = new WeakMap();
const unavailable = s => !s || ['unknown','unavailable'].includes(s.state);
const leagueKey = (entry, slug) => (entry || '') + ':' + slug;

function sensorIds(hass) {
  // HA replaces the registry on additions, deletions and entity renames.
  const registry = hass.entities;
  if (registry) {
    if (!registries.has(registry)) {
      registries.set(registry, Object.keys(registry).filter(id => registry[id]?.platform === DOMAIN));
    }
    const ids = registries.get(registry);
    if (ids.length) return ids;
  }
  // Preview and blended snapshots can inherit unchanged sensors from a parent.
  const ids = [];
  for (const id in hass.states) {
    if (id.startsWith('sensor.') && hass.states[id]?.attributes?.hub_domain === DOMAIN) ids.push(id);
  }
  return ids;
}

function sensors(hass) {
  const {states, entities} = hass;
  const cached = snapshots.get(states);
  if (cached && cached.entities === entities) return cached;
  // A layered update only has to inspect its own changes. Reuse the parent
  // list when none of the overridden entries belongs to the Hub.
  const parent = !entities && snapshots.get(Object.getPrototypeOf(states));
  let rows;
  if (parent && !parent.entities) {
    const changed = Object.keys(states);
    const isHub = id => id.startsWith('sensor.') && states[id]?.attributes?.hub_domain === DOMAIN;
    rows = parent.rows;
    if (changed.some(isHub) || rows.some(([id])=>Object.hasOwn(states,id))) {
      const merged = new Map(rows);
      for (const id of changed) {
        if (isHub(id)) merged.set(id,states[id]);
        else merged.delete(id);
      }
      rows = [...merged];
    }
  } else {
    rows = sensorIds(hass).map(id => [id, states[id]]);
  }
  const snapshot = {entities, rows};
  snapshots.set(states, snapshot);
  return snapshot;
}

export function hexColor(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  return /^#?[a-f\d]{6}$/i.test(raw) ? '#' + raw.slice(-6).toUpperCase() : '';
}

function teamInfo(entity, attrs) {
  const id = String(attrs.team_id);
  const name = attrs.team_label || attrs.team_name || id;
  const competitions = new Map();
  for (const c of attrs.competitions || []) {
    if (!c?.slug || (attrs.selected_competitions?.length && !attrs.selected_competitions.includes(c.slug))) continue;
    competitions.set(c.slug, c);
  }
  let color = hexColor(attrs.team_color || attrs.team_colors?.[0]);
  if (!color && !Object.hasOwn(attrs,'team_color')) {
    for (const m of attrs.matches || []) {
      const side = ['home','away'].find(s => String(m[s + '_id']) === id);
      if (side && (color = hexColor(m[side + '_color']))) break;
    }
  }
  return {id, entity, name, original:attrs.team_name, entry:attrs.config_entry_id,
    logo:attrs.team_logo, color, competitions, origin:attrs.competition_code};
}

export function sources(hub, team, competition) {
  const feed = hub.leagues.get(leagueKey(team.entry, competition.slug));
  const result = {};
  for (const kind of ['table','calendar']) {
    const source = feed?.[kind];
    if (source && (!competition.season_year || !source.year ||
        String(source.year) === String(competition.season_year))) result[kind] = source;
  }
  return result;
}

// Per consumer, keep a small last-known directory across reloads. No polling,
// persistent state copies, or requests from the card.
export class HubDirectory {
  teams = new Map();
  leagues = new Map();
  status = 'offline';

  update(hass) {
    if (!hass?.states || hass.connected === false || hass.connection?.connected === false) {
      this.last = null;
      const changed = this.status !== 'offline';
      this.status = 'offline';
      return changed;
    }
    const {rows} = sensors(hass);
    if (this.last === rows || this.last?.length === rows.length &&
        rows.every(([id,s],i) => this.last[i][0] === id && this.last[i][1] === s)) return false;
    this.last = rows;
    const teams = new Map(), leagues = new Map(), missing = new Set();
    let roster, partial = false, available = false;
    for (const [entity, state] of rows) {
      const a = state?.attributes;
      if (unavailable(state) || a?.hub_domain !== DOMAIN) {
        missing.add(entity);
        continue;
      }
      available = true;
      if (Array.isArray(a.hub_team_ids)) {
        const ids = a.hub_team_ids.map(String);
        if (!roster) roster = new Set(ids);
        else if (roster.size!==ids.length || ids.some(id=>!roster.has(id))) {
          // HA can deliver the old and new states together during a reload.
          partial = true;
          for (const id of ids) roster.add(id);
        }
      }
      partial ||= !!(a.hub_degraded || state.state==='stale' || a.stale || a.sync_status === 'provider_unavailable' || a.table_error);
      if (a.sensor_type === 'team_matches_mixed' && a.team_id != null) {
        const team = teamInfo(entity,a);
        const old = this.teams.get(team.id);
        if (a.stale && old) {
          team.competitions = new Map([...old.competitions].filter(([slug])=>
            !a.selected_competitions?.length || a.selected_competitions.includes(slug)));
        }
        teams.set(team.id,team);
      } else if (a.league_slug && ['match_day','standings'].includes(a.sensor_type)) {
        const key = leagueKey(a.config_entry_id,a.league_slug);
        const feed = leagues.get(key) || {slug:a.league_slug,name:a.league_name,followed:a.followed};
        feed[a.sensor_type === 'standings' ? 'table' : 'calendar'] = {
          entity, year:a.season_year, logo:a.league_logo, state,
          groups:(a.standings_groups || []).map(g=>g.name).filter(Boolean),
          hasGames:!!(a.matches?.length || a.rounds?.length)
        };
        leagues.set(key,feed);
      }
    }
    this.status = !available ? 'offline' : partial || missing.size ? 'partial' : 'ready';
    if (!available && (missing.size || !hass.entities)) return true;
    if (roster) {
      for (const id of teams.keys()) if (!roster.has(id)) teams.delete(id);
      for (const id of roster) if (!teams.has(id)) this.status = 'partial';
    }
    for (const [id,team] of this.teams) {
      if (!teams.has(id) && (roster ? roster.has(id) : missing.has(team.entity))) teams.set(id,team);
    }
    for (const [key,feed] of this.leagues) {
      for (const kind of ['calendar','table']) {
        if (feed[kind] && missing.has(feed[kind].entity)) {
          if (!leagues.has(key)) leagues.set(key,{slug:feed.slug,name:feed.name,followed:feed.followed});
          leagues.get(key)[kind] ??= feed[kind];
        }
      }
    }
    for (const feed of leagues.values()) {
      const {table,calendar} = feed;
      const primary = table || calendar;
      // Use the very same phase rules and cached view as the dashboard.
      const states = {[primary.entity]:primary.state};
      if (calendar) states[calendar.entity] = calendar.state;
      const view = competitionView(states,{entity:primary.entity,matches_entity:calendar?.entity,hub_bound:true});
      primary.hasContent = !!(view?.groups.length || view?.rounds.length);
      if (table && calendar && table.year !== calendar.year) {
        calendar.hasContent = !!competitionView(states,{entity:calendar.entity,hub_bound:true})?.rounds.length;
      }
    }
    this.teams = teams;
    this.leagues = leagues;
    this.roster = roster;
    return true;
  }
}

export function orderedCompetitions(team, preference) {
  const order = new Set([...(preference?.competitions || []),team.origin,...team.competitions.keys()]);
  return [...order].map(slug => team.competitions.get(slug)).filter(Boolean);
}

const games = ['previous_count','upcoming_count',
  'score_size','compact','hide_header','show_event_toasts','supplementary_entities','enrichment_entity','auto_enrichment'];
const tables = ['highlight','show_form','show_goals_for','selected_group','zone_config','zone_preset','initial_view'];
const pick = (obj,keys) => Object.fromEntries(keys.filter(k=>obj[k] != null).map(k=>[k,obj[k]]));

function legacyTeam(hub, mod, fallback) {
  if (mod.team_id != null) return hub.teams.get(String(mod.team_id));
  const list = [...hub.teams.values()];
  const linked = list.find(t=>t.entity === mod.entity);
  if (linked) return linked;
  const name = mod.team || mod.my_team || mod.team_name || fallback;
  if (!name) return;
  const matches = list.filter(t=>[t.name,t.original].includes(name));
  return matches.length === 1 ? matches[0] : undefined;
}

function legacySlug(hub, team, mod) {
  if (mod.league_slug) return mod.league_slug;
  const label = mod.filter_competition || mod.category;
  const ids = [mod.entity,mod.matches_entity,mod.groups_entity].filter(Boolean);
  for (const c of team.competitions.values()) {
    const {calendar,table} = sources(hub,team,c);
    if ((ids.includes(table?.entity) || ids.includes(calendar?.entity)) ||
        (label && [c.name,displayCompetitionName(c.name,'pt'),displayCompetitionName(c.name,'en')].includes(label))) return c.slug;
  }
}

// Explicit old per-competition differences take precedence until that particular
// preference is changed for the whole team. No other override is discarded.
export function teamConfig(input, hub) {
  const {layout, modules, teams, card_type, ...config} = input || {};
  config.appearance = resolveAppearance(config);
  for (const key of retiredChannelOptions) delete config[key];
  for (const key of Object.keys(config)) if (key.startsWith('_preview')) delete config[key];
  const chosen = new Map();
  for (const raw of Array.isArray(teams) ? teams : []) {
    const item = typeof raw === 'object' ? raw : {id:raw};
    if (item?.id == null) continue;
    const id = String(item.id);
    if (chosen.has(id)) continue;
    const pref = {...item,id};
    for (const key of retiredChannelOptions) delete pref[key];
    clearOverrides(pref,retiredChannelOptions);
    for (const dir of ['previous','upcoming']) {
      if (pref[dir+'_count'] != null) pref[dir+'_count'] = matchCount(pref,dir);
    }
    chosen.set(id,pref);
  }
  const legacy = modules || card_type ? normalizeHubConfig(input).modules : [];
  const unresolved = [];
  const previous = new Set(chosen.keys());
  const owners = new Map();
  const categories = new Map();
  const linkedTeams = new Set();
  for (const mod of legacy) {
    if (mod.type==='team' && mod.team) linkedTeams.add(mod.team);
    const linked = legacyTeam(hub,mod,config.team);
    if (linked && mod.team) owners.set(mod.team,linked);
    if (linked && mod.category && mod.league_slug) {
      const key = linked.id+':'+mod.category;
      const last = categories.get(key);
      categories.set(key,last===undefined || last===mod.league_slug ? mod.league_slug : null);
    }
  }
  for (const mod of legacy) {
    const team = legacyTeam(hub, mod, config.team) || owners.get(mod.team);
    if (!team) {
      // Preserve standalone competitions and older dashboards while HA starts.
      if (hub.status==='ready' && hub.roster && (linkedTeams.has(mod.team) || mod.team_id != null && !hub.roster.has(String(mod.team_id))
          || (mod.team || mod.entity?.startsWith('sensor.soccer_live_hub_')) &&
            !hub.last?.some(([id])=>id===mod.entity))) continue;
      unresolved.push(mod);
      continue;
    }
    const pref = chosen.get(team.id) || {id:team.id,competitions:[],show_matches:false};
    if (mod.type==='team' && !previous.has(team.id)) pref.show_matches=true;
    chosen.set(team.id,pref);
    const slug = legacySlug(hub,team,mod) || categories.get(team.id+':'+mod.category);
    if (slug && !pref.competitions?.includes(slug)) pref.competitions = [...(pref.competitions || []),slug];
    const fields = pick(mod,mod.type === 'team' ? games : tables);
    if (mod.type === 'team') {
      fields.previous_count = matchCount(mod,'previous');
      fields.upcoming_count = matchCount(mod,'upcoming');
    } else {
      fields.highlight ??= true;
      fields.show_form ??= true;
      fields.show_goals_for ??= false;
    }
    for (const [key,value] of Object.entries(fields)) {
      if (slug && ['selected_group','zone_config','zone_preset','initial_view'].includes(key)) {
        pref.overrides = {...pref.overrides,[slug]:{...pref.overrides?.[slug],[key]:value}};
      } else if (pref[key] === undefined) pref[key] = value;
      else if (slug && JSON.stringify(pref[key]) !== JSON.stringify(value)) {
        pref.overrides = {...pref.overrides,[slug]:{...pref.overrides?.[slug],[key]:value}};
      }
    }
  }
  if (!Array.isArray(teams) && !modules && !card_type) {
    for (const id of hub.roster || hub.teams.keys()) chosen.set(id,{id});
  }
  if (unresolved.length) config.modules = unresolved;
  else if (legacy.length) {
    for (const key of ['entity','team','team_name','matches_entity','match_model','standings_model','bracket_model','last_match_model','auto_discover_models']) delete config[key];
  }
  if (hub.status==='ready' && hub.roster) {
    for (const id of chosen.keys()) if (!hub.roster.has(id)) chosen.delete(id);
  }
  return {...config,teams:[...chosen.values()]};
}

function clearOverrides(pref, keys) {
  if (!pref.overrides) return;
  const overrides = {};
  for (const [slug,options] of Object.entries(pref.overrides)) {
    const rest = {...options};
    for (const key of keys) delete rest[key];
    if (Object.keys(rest).length) overrides[slug] = rest;
  }
  if (Object.keys(overrides).length) pref.overrides = overrides;
  else delete pref.overrides;
}

export function setPreference(pref, key, value) {
  const updated = {...pref,[key]:value};
  clearOverrides(updated,[key]);
  return updated;
}

export function generatedModules(config, hub) {
  const modules = [];
  const names = new Set(), duplicates = new Set();
  for (const {id} of config.teams) {
    const name = hub.teams.get(id)?.name;
    if (names.has(name)) duplicates.add(name);
    names.add(name);
  }
  for (const pref of config.teams) {
    const team = hub.teams.get(pref.id);
    if (!team) continue;
    const duplicate = duplicates.has(team.name);
    const base = {team:duplicate ? team.name+' ('+team.id+')' : team.name,
      team_name:team.original || team.name, team_id:team.id,team_entity:team.entity,hub_bound:true};
    const competitions = orderedCompetitions(team,pref);
    if (!competitions.length && pref.show_matches !== false) {
      modules.push({...base,...pick(pref,games),type:'team',id:team.id+'-all',entity:team.entity,all_competitions:true});
    }
    for (const c of competitions) {
      const {calendar,table} = sources(hub,team,c);
      const options = {...pref,...pref.overrides?.[c.slug]};
      const common = {...base,league_slug:c.slug,league_name:c.name || c.slug,matches_entity:calendar?.entity};
      const id = team.id + '-' + c.slug;
      if (pref.show_matches !== false) {
        modules.push({...common,...pick(options,games),type:'team',entity:team.entity,id:id+'-team'});
      }
      if ((table || calendar)?.hasContent) {
        modules.push({...common,...pick(options,tables),type:'standings',entity:(table || calendar).entity,id:id+'-standings'});
      }
    }
  }
  if (config.standalone) {
    for (const {slug,calendar,table,followed} of hub.leagues.values()) {
      if (followed===false || modules.some(m=>m.league_slug===slug)) continue;
      if ((table || calendar)?.hasContent || calendar?.hasGames) modules.push({hub_bound:true,type:'standings',league_slug:slug,entity:(table || calendar).entity,
        matches_entity:calendar?.entity,id:'league-'+slug});
    }
  }
  return modules.concat(config.modules || []);
}
