import {createModal, closeModal, renderModal} from './cards/shared-modal.js';
import { html, render } from 'lit';
import { t, resolveLang } from './i18n.js';
import { blendHassSources } from "./cards/shared-source-blend.js";
import { discoverSoccerModels, matchesTeamSensor } from './cards/editor-helper.js';
import { applySkin } from './skins.js';
import { displayCompetitionName } from './cards/shared-competition.js';
import { sameSensorTeam } from './cards/shared-match-result.js';

// Core and Imported Card elements
import './cards/Team/soccer-live-team.js';
import './cards/Standings/soccer-live-standings.js';
import {competitionView} from './cards/shared-competition-view.js';
import {competitionSchedule} from './cards/shared-standing.js';
import {normalizeCardType, visibleModules} from './cards/shared-modules.js';
import './cards/Bracket/soccer-live-bracket.js';

import {activeEditors,previewContext,previewKey} from './hub-editor.js';
import {HubDirectory,teamConfig,generatedModules,hexColor} from './cards/shared-hub.js';

const CARD_REGISTRY = [
  {value:'team',element:'soccer-live-team'},
  {value:'standings',element:'soccer-live-standings'},
];

function moduleEntity(type, models) {
  return normalizeCardType(type) === 'standings'
    ? models.standings_model || models.bracket_model : models.match_model;
}

const TYPE_TO_ELEMENT = Object.fromEntries(CARD_REGISTRY.map(c => [c.value, c.element]));
const LEGACY_ELEMENTS = new Set(CARD_REGISTRY.map(c => c.element));
function resolveElement(cardType) {
  const norm = normalizeCardType(cardType);
  return TYPE_TO_ELEMENT[norm] || (LEGACY_ELEMENTS.has(norm) ? norm : 'soccer-live-team');
}

function getModuleCategory(mod, hass, config = {}) {
  if (!mod) return 'Geral';
  if (mod.league_name) return displayCompetitionName(mod.league_name,resolveLang(hass, config));
  if (mod.category && mod.category.trim()) return mod.category.trim();

  const clean = v => {
    const s = String(v || '').trim();
    return s && !['n/a', 'unknown', 'none', 'null'].includes(s.toLowerCase()) ? s : null;
  };
  if (mod.all_competitions || (!mod.league_slug && !mod.filter_competition &&
      hass?.states?.[mod.entity]?.attributes?.sensor_type === 'team_matches_mixed')) return t('hub.all_competitions', resolveLang(hass, config));
  const entityId = mod.entity;
  const competition = mod.league_slug && hass?.states?.[entityId]?.attributes?.competitions?.find(c => c.slug === mod.league_slug);
  if (competition) return displayCompetitionName(competition.name, resolveLang(hass, config));
  if (entityId && hass?.states?.[entityId]) {
    const attrs = hass.states[entityId].attributes || {};
    const leagueName = clean(attrs.league_name)
      || clean(attrs.competition_name)
      || clean(attrs.competition)
      || clean(attrs.league)
      || clean(attrs.matches?.[0]?.league_name)
      || clean(attrs.matches?.[0]?.competition_name)
      || clean(attrs.league_info?.[0]?.name)
      || null;
    const compDisplay = leagueName
      ? displayCompetitionName(leagueName, resolveLang(hass, config))
      : clean(attrs.league_abbreviation);
    if (compDisplay) return compDisplay;
  }
  return 'Geral';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─── Wrapper card (Modular Main Card) ─────────────────────────────────────────

class SoccerLiveCard extends HTMLElement {
  constructor() {
    super();
    this._hass = null;
    this._config = {};
    this._directory = new HubDirectory();
    this._visibleModules = [];
    this._activeModuleId = null;
    this._activeTeam = null;
    this._activeCategory = null;
    this._tabBar = null;
    this._contentContainer = null;
    this._childElements = new Map();
    this._teamModels = new Map();
    this._logoSensors = new Map();
    this._pendingRender = false;
    this._onPreviewEvent = null;
  }

  _t(key, vars) {
    return t(key, resolveLang(this._hass, this._config), vars);
  }

  connectedCallback() {
    if (!this._onPreviewEvent) {
      this._onPreviewEvent = (e) => {
        const editor = e.detail?.editor;
        if (!editor || !this._isPreviewCard() || previewContext(editor) !== previewContext(this)
            || previewKey(editor._config) !== previewKey(this._config)) return;
        const mod = editor.previewModule(this._getModules());
        if (mod) this._setPreviewModule(mod.id,mod.team,this._categoryKey(mod));
      };
      window.addEventListener('soccer-live-hub-preview', this._onPreviewEvent);
    }
    if (this._pendingRender) this._applyConfig();
  }

  disconnectedCallback() {
    this._closeCalendar();
    if (this._onPreviewEvent) {
      window.removeEventListener('soccer-live-hub-preview', this._onPreviewEvent);
      this._onPreviewEvent = null;
    }
  }

  _isPreviewCard() {
    return Boolean(previewContext(this));
  }

  _setPreviewModule(moduleId, team, category) {
    if (!this._isPreviewCard()) return;
    const myModules = this._getModules();
    const targetMod = myModules.find(m => m.id === moduleId);
    if (!targetMod) return;
    if (this._activeModuleId === moduleId && this._activeTeam === (team || targetMod.team || this._config.team || 'Geral')
        && this._activeCategory === category) return;

    if (team && team !== 'Geral') {
      this._activeTeam = team;
    } else if (targetMod.team && targetMod.team !== 'Geral') {
      this._activeTeam = targetMod.team;
    } else {
      this._activeTeam = this._config?.team || 'Geral';
    }

    const effectiveCategory = (category && category !== 'Geral')
      ? category
      : (targetMod.category || this._getModuleCategory(targetMod));
    this._activeCategory = effectiveCategory;
    this._activeModuleId = moduleId;
    this._renderCard();
  }

  _getStorageKey(subKey) {
    const rawId = previewKey(this._config);
    const cleanId = String(rawId).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    return `soccer_live_hub_${cleanId}_${subKey}`;
  }

  _loadSavedState() {
    try {
      if (!this._activeTeam) {
        const savedTeam = sessionStorage.getItem(this._getStorageKey('team'));
        if (savedTeam) this._activeTeam = savedTeam;
      }
      if (!this._activeCategory) {
        const savedCat = sessionStorage.getItem(this._getStorageKey('cat'));
        if (savedCat) this._activeCategory = savedCat;
      }
      // Clear any persisted active module so the card always starts with the first module.
      this._activeModuleId = null;
      // Also remove stale entry from sessionStorage to avoid future reads.
      try { sessionStorage.removeItem(this._getStorageKey('mod')); } catch (_) {}

    } catch (_) {}
  }

  _saveActiveState() {
    if (this._isPreviewCard()) return;
    try {
      if (this._activeTeam) sessionStorage.setItem(this._getStorageKey('team'), this._activeTeam);
      if (this._activeCategory) sessionStorage.setItem(this._getStorageKey('cat'), this._activeCategory);
      else sessionStorage.removeItem(this._getStorageKey('cat'));
      // Do NOT persist the active module — the card always starts with module 1 on refresh.
    } catch (_) {}
  }

  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    const updated = this._directory.update(hass);
    if (!this._input || !hass?.states) return;
    if (this._input.modules || this._input.card_type) this._teamModels.clear();
    const changed = (updated || this._config.modules) && this._syncModules();
    if (this._pendingRender) return;
    if (changed) {
      if (this._isPreviewCard()) this._applyConfig();
      else this._renderCard();
      return;
    }
    const modules = this._getModules();
    if (!modules.length && (updated || previous?.language !== hass.language)) {
      this._renderCard();
      return;
    }
    if (!updated && previous && !this._config.modules && !this._calendar?.open &&
        previous.language===hass.language && previous.locale===hass.locale &&
        previous.themes===hass.themes && previous.config===hass.config &&
        !this._usesExtraSources) return;
    const wrapper = this.querySelector('.soccer-live-hub-wrapper');
    if (wrapper) {
      this._updateHeader(wrapper);
    }
    for (const mod of modules) {
      const child = this._childElements.get(mod.id);
      // Inactive tabs receive the latest state when mounted again.
      if (child && this.contains(child)) {
        const resolvedEntity = this._resolveModuleEntity(mod);
        // Avoid re-blending mixed schedules and resetting the dialog for an unrelated HA update.
        if (mod.type === 'team' && child._hubEntity === resolvedEntity && previous &&
            !mod.auto_enrichment && previous.themes === hass.themes && previous.locale === hass.locale &&
            previous.language === hass.language && previous.config === hass.config &&
            [resolvedEntity, mod.enrichment_entity, ...(mod.supplementary_entities || [])]
              .every(id => !id || previous.states?.[id] === hass.states?.[id])) continue;
        const modConfig = this._moduleConfig(mod, resolvedEntity);
        // HA may deliver the first state snapshot after setConfig, or rename a sensor.
        if (!mod.entity && child._hubEntity !== resolvedEntity) {
          if (resolvedEntity) {
            child.setConfig(modConfig);
          } else {
            // Discard the previous binding when a tracked team disappears.
            this._childElements.delete(mod.id);
            child.replaceWith(this._createModuleElement(mod));
            continue;
          }
          child._hubEntity = resolvedEntity;
        }
        child.hass = blendHassSources(hass, modConfig);
        child._isLoading = false;
      }
    }

    if (this._tabBar) {
      const sig = resolveLang(hass,this._config) + modules.map(m => {
        const ent = this._resolveModuleEntity(m);
        const st = ent && hass?.states?.[ent];
        const attrs = st?.attributes;
        return [ent,attrs?.league_name,attrs?.league_logo,attrs?.team_logo,attrs?.league_abbreviation,attrs?.season_year,attrs?.matches?.length,attrs?.standings_groups?.length].join(':');
      }).join('|');

      if (sig !== this._lastTabBarSig) {
        this._lastTabBarSig = sig;
        const activeId = this._activeModuleId;
        this._updateTabBar(modules);
        if (activeId !== this._activeModuleId) this._renderCard();
      }
    }
    if (this._calendar?.open) this._drawCalendar();
  }

  _syncModules() {
    const config = teamConfig(this._input,this._directory);
    // Keep an implicit initial selection stable during this card's lifetime.
    if (!config.modules && config.teams.length && (!this._input.teams || this._input.modules)) {
      this._input = config;
    }
    this._config = config;
    const generated = generatedModules(config,this._directory);
    const modules = config.modules
      ? visibleModules(generated,this._hass?.states,config.team,m=>this._resolveModuleEntity(m))
      : generated;
    const signature = JSON.stringify(modules);
    if (signature === this._bindings) return false;
    this._bindings = signature;
    this._visibleModules = modules;
    this._usesExtraSources = modules.some(m=>m.auto_enrichment || m.enrichment_entity || m.supplementary_entities?.length);
    const ids = new Set(modules.map(m=>m.id));
    if (this._calendarModule) {
      const current = modules.find(m=>m.id===this._calendarModule.id);
      if (!current || current.entity !== this._calendarModule.entity) this._closeCalendar();
      else {
        this._calendarModule = current;
        this._calendar._config = null;
      }
    }
    for (const id of this._childElements.keys()) {
      if (!ids.has(id)) this._childElements.delete(id);
    }
    const active = modules.find(m=>m.id===this._activeModuleId);
    if (active?.team_id) {
      this._activeTeam = active.team;
      this._activeCategory = this._categoryKey(active);
    }
    if (!modules.length) this._activeTeam = this._activeModuleId = this._activeCategory = null;
    this._lastTabBarSig = null;
    return true;
  }

  _getModules() {
    return this._visibleModules;
  }

  _getGroupedModules(moduleList) {
    const modules = Array.isArray(moduleList) ? moduleList : this._getModules();
    const groups = new Map();
    for (const mod of modules) {
      if (!mod) continue;
      const teamName = mod.team || this._config?.team || 'Geral';
      if (!groups.has(teamName)) groups.set(teamName, []);
      groups.get(teamName).push(mod);
    }
    return groups;
  }

  _getModuleCategory(mod) {
    if (!mod) return 'Geral';
    if (mod.category && mod.category.trim()) return mod.category.trim();
    const entity = this._resolveModuleEntity(mod);
    const modWithEntity = (entity && !mod.entity) ? { ...mod, entity } : mod;
    return getModuleCategory(modWithEntity, this._hass, this._config);
  }

  _categoryKey(mod) {
    return mod?.hub_bound && mod.league_slug || this._getModuleCategory(mod);
  }

  _getCategoryGroupedModules(teamModules) {
    const categoriesMap = new Map();
    for (const mod of (teamModules || [])) {
      if (!mod) continue;
      const cat = this._categoryKey(mod);
      if (!categoriesMap.has(cat)) categoriesMap.set(cat, []);
      categoriesMap.get(cat).push(mod);
    }
    return categoriesMap;
  }

  _getCategoryLogo(catName, catModules) {
    if (!catModules || !Array.isArray(catModules)) return null;
    for (const mod of catModules) {
      const entityId = this._resolveModuleEntity(mod);
      if (mod.hub_bound && mod.matches_entity) {
        const logo = this._hass?.states?.[mod.matches_entity]?.attributes?.league_logo;
        if (logo) return logo;
      }
      if (entityId && this._hass?.states?.[entityId]) {
        const attrs = this._hass.states[entityId].attributes || {};
        if (attrs.league_logo && attrs.league_logo !== 'N/A') return attrs.league_logo;
        if (attrs.competition_logo && attrs.competition_logo !== 'N/A') return attrs.competition_logo;
        if (attrs.matches?.[0]?.league_logo && attrs.matches[0].league_logo !== 'N/A') return attrs.matches[0].league_logo;
        if (attrs.league_info?.[0]?.logo_href && attrs.league_info[0].logo_href !== 'N/A') return attrs.league_info[0].logo_href;
      }
    }
    return null;
  }

  _getModuleDisplayTitle(mod) {
    if (!mod) return '';
    const rawTitle = (mod.title || '').trim();
    if (rawTitle) return rawTitle;
    const key = 'card.' + String(mod.type || '').replaceAll('-', '_');
    const translated = this._t(key);
    return translated !== key ? translated : mod.type;
  }

  _resolveModuleEntity(mod) {
    if (mod.entity) return mod.entity;
    const teamName = mod.team || this._config?.team || '';
    const type = normalizeCardType(mod.type || 'team');
    if (!this._teamModels.has(teamName)) {
      this._teamModels.set(teamName, discoverSoccerModels(this._hass, { ...this._config, team: teamName }) || {});
    }
    const models = this._teamModels.get(teamName);

    const preferred = moduleEntity(type, models);
    if (this._hass?.states?.[preferred]?.attributes?.hub_domain === 'soccer_live_hub') return preferred;
    if (type === 'team') {
      if (teamName) {
        for (const [id, st] of Object.entries(this._hass?.states || {})) {
          if (!id.startsWith('sensor.')) continue;
          const stType = st?.attributes?.sensor_type;
          const cleanId = id.toLowerCase();
          if (['team_matches_mixed', 'team_matches', 'team_match'].includes(stType) || cleanId.includes('next')) {
            if (matchesTeamSensor(id, st.attributes, teamName)) return id;
          }
        }
      }
      return models.match_model || '';
    }

    return moduleEntity(type, models) || (!TYPE_TO_ELEMENT[type] && models.match_model) || '';
  }

  setConfig(config) {
    const {top_line,top_line_color,...rest} = config || {};
    const signature = JSON.stringify(rest);
    const lineOnly = this._configSignature === signature;
    this._configSignature = signature;
    if (lineOnly) {
      this._input = {...this._input,top_line,top_line_color};
      this._config = {...this._config,top_line,top_line_color};
      this._updateLine(this.querySelector('.soccer-live-hub-wrapper'));
      return;
    }
    this._input = {...rest,top_line,top_line_color};
    this._closeCalendar();
    this._teamModels.clear();
    this._logoSensors.clear();
    this._syncModules();

    // Detached cards do not yet know whether they belong to the dashboard
    // or to hui-card-preview. Never restore session state until connected.
    this._pendingRender = true;
    if (this.isConnected) this._applyConfig();
  }

  _applyConfig() {
    this._pendingRender = false;
    const context = previewContext(this);
    if (context) {
      const modules = this._getModules();
      const editor = [...activeEditors].find(e => previewContext(e) === context
        && previewKey(e._config) === previewKey(this._config));
      const selected = editor?.previewModule(modules)
        || modules.find(m=>m.id===this._activeModuleId) || modules[0];
      this._activeModuleId = selected?.id;
      this._activeTeam = selected?.team || this._config.team || 'Geral';
      this._activeCategory = this._categoryKey(selected);
    } else {
      // Restore only the team and competition on the dashboard.
      this._activeModuleId = null;
      this._loadSavedState(); // restores team/category only
    }

    this._renderCard();
  }

  _applyWrapperTheme(wrapper) {
    if (!wrapper) return;
    for (const key of ['--primary-text-color','--card-background-color','--secondary-text-color','--divider-color']) {
      wrapper.style.removeProperty(key);
    }
    const appearance = this._config.appearance || 'ha';
    if (appearance === 'dark') {
      wrapper.style.background = '#0f172a';
      wrapper.style.color = '#ffffff';
      wrapper.style.setProperty('--primary-text-color', '#ffffff');
      wrapper.style.setProperty('--card-background-color', '#1e293b');
      wrapper.style.setProperty('--secondary-text-color', '#94a3b8');
      wrapper.style.setProperty('--divider-color', 'rgba(255,255,255,0.10)');
    } else if (appearance === 'light') {
      wrapper.style.background = '#ffffff';
      wrapper.style.color = '#0f172a';
      wrapper.style.setProperty('--primary-text-color', '#0f172a');
      wrapper.style.setProperty('--card-background-color', '#f8fafc');
      wrapper.style.setProperty('--secondary-text-color', '#64748b');
      wrapper.style.setProperty('--divider-color', '#e2e8f0');
    } else { // 'ha'
      wrapper.style.background = 'var(--ha-card-background, var(--card-background-color, #ffffff))';
      wrapper.style.color = 'var(--primary-text-color, #0f172a)';
    }
  }

  _teamInfo(name) {
    const id = this._visibleModules.find(mod=>mod.team === name)?.team_id;
    return this._directory.teams.get(id);
  }

  _updateLine(wrapper) {
    if (!wrapper) return;
    const {appearance,top_line,top_line_color} = this._config;
    const theme = 'var(--primary-color, #03a9f4)';
    const fallback = appearance==='light' ? '#0284c7' : appearance==='dark' ? '#38bdf8' : theme;
    const color = top_line==='team' ? this._teamInfo(this._activeTeam)?.color
      : top_line==='custom' ? hexColor(top_line_color) : top_line ? theme : fallback;
    const value = top_line==='none' ? 'none' : '4px solid '+(color || theme);
    if (wrapper.style.getPropertyValue('--slh-top-line') !== value) {
      wrapper.style.setProperty('--slh-top-line',value);
      wrapper.style.borderTop = 'var(--slh-top-line)';
    }
  }

  _getActiveTeamLogo(teamName) {
    const team = this._teamInfo(teamName);
    if (team) return team.logo;
    if (!teamName || teamName === 'Geral') return null;

    const states = this._hass?.states || {};
    const cachedId = this._logoSensors.get(teamName);
    const cached = states[cachedId]?.attributes;
    if (cached?.team_logo && cached.team_logo !== 'N/A' && matchesTeamSensor(cachedId, cached, teamName)) {
      return cached.team_logo;
    }
    for (const id in states) {
      if (!id.startsWith('sensor.')) continue;
      const attrs = states[id]?.attributes || {};
      if (matchesTeamSensor(id, attrs, teamName)) {
        if (attrs.team_logo && attrs.team_logo !== 'N/A') {
          this._logoSensors.set(teamName, id);
          return attrs.team_logo;
        }

        const matchPool = [...(attrs.matches || []), ...(attrs.upcoming_matches || []), ...(attrs.previous_matches || [])];
        for (const m of matchPool) {
          if (!m || typeof m !== 'object') continue;
          if (sameSensorTeam(m.home_team, teamName) && m.home_logo) {
            return m.home_logo;
          }
          if (sameSensorTeam(m.away_team, teamName) && m.away_logo) {
            return m.away_logo;
          }
        }
      }
    }
    return null;
  }

  _updateHeader(wrapper) {
    if (!wrapper) return;
    this._updateLine(wrapper);
    let header = wrapper.querySelector('.soccer-live-card-title');
    if (!header) {
      header = document.createElement('div');
      header.className = 'soccer-live-card-title';
      header.style.cssText = 'position:relative;padding:16px 18px 8px;overflow:hidden;';
      wrapper.insertBefore(header, wrapper.firstChild);
    }

    const teamLogo = this._getActiveTeamLogo(this._activeTeam);
    const titleText = this._config.title || this._t('hub.sports').toUpperCase();
    const subtitleText = this._config.subtitle || (this._activeTeam && this._activeTeam !== 'Geral' ? this._activeTeam : this._t('hub.football'));

    const signature = JSON.stringify([teamLogo, titleText, subtitleText]);
    if (header._hubSignature === signature) return;
    header._hubSignature = signature;
    header.innerHTML = `
      <div style="position:relative;z-index:2;">
        <div style="font-size: 18px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: var(--primary-text-color);">${escapeHtml(titleText)}</div>
        <div style="font-size: 12px; color: var(--secondary-text-color); margin-top: 2px; font-weight: 500;">${escapeHtml(subtitleText)}</div>
      </div>
      <div style="position:absolute;right:-10px;top:-10px;width:110px;height:110px;pointer-events:none;z-index:1;overflow:hidden;">
        ${teamLogo
          ? `<img src="${escapeHtml(teamLogo)}" alt="" style="width:100%;height:100%;object-fit:contain;opacity:0.22;transform:rotate(12deg);filter:grayscale(10%);" />`
          : `<div style="font-size:90px;opacity:0.12;transform:rotate(15deg);line-height:1;text-align:center;">⚽</div>`}
      </div>
    `;
  }

  _renderCard() {
    const modules = this._getModules();
    applySkin(this, this._config);
    if (!modules.length) {
      this._tabBar = null;
      this._contentContainer = null;
      this._lastTabBarSig = null;
    }

    if (!modules.length) {
      this.innerHTML = '';
      const wrapper = document.createElement('ha-card');
      wrapper.className = 'soccer-live-hub-wrapper';
      wrapper.style.cssText = 'border-radius: 20px; overflow: clip; padding: 0;';
      this._applyWrapperTheme(wrapper);

      this._updateHeader(wrapper);

      const placeholderWrap = document.createElement('div');
      placeholderWrap.style.cssText = 'padding: 0 16px 16px;';
      placeholderWrap.appendChild(this._placeholder());

      wrapper.appendChild(placeholderWrap);
      this.appendChild(wrapper);
      return;
    }

    if (!this._tabBar) {
      this.innerHTML = '';
      const wrapper = document.createElement('ha-card');
      wrapper.className = 'soccer-live-hub-wrapper';
      wrapper.style.cssText = 'border-radius: 20px; overflow: clip; padding: 0; border-top: 4px solid #0284c7;';
      this._applyWrapperTheme(wrapper);

      this._tabBar = document.createElement('div');
      this._tabBar.className = 'soccer-live-hub-tab-bar';
      this._tabBar.style.cssText = 'display:flex;flex-direction:column;border-bottom:1px solid var(--divider-color,rgba(0,0,0,0.08));';

      this._contentContainer = document.createElement('div');
      this._contentContainer.className = 'soccer-live-hub-content';

      wrapper.appendChild(this._tabBar);
      wrapper.appendChild(this._contentContainer);
      this.appendChild(wrapper);
    } else {
      const wrapper = this.querySelector('.soccer-live-hub-wrapper');
      if (wrapper) {
        this._applyWrapperTheme(wrapper);
      }
    }

    const groups = this._getGroupedModules(modules);
    const teams = [...groups.keys()];
    if (!this._activeTeam || !groups.has(this._activeTeam)) {
      this._activeTeam = teams[0];
    }
    const teamModules = groups.get(this._activeTeam) || [];
    this._updateHeader(this._tabBar.parentElement);
    this._updateTabBar(modules);

    // Choose active module from the filtered team list
    let activeMod = teamModules.find(m => m.id === this._activeModuleId);
    if (!activeMod) {
      activeMod = teamModules[0];
      this._activeModuleId = activeMod?.id;
    }
    this._contentContainer.innerHTML = '';
    const activeEl = activeMod ? this._createModuleElement(activeMod) : null;
    if (activeEl) this._contentContainer.appendChild(activeEl);
  }

  _updateTabBar(modules) {
    if (!this._tabBar) return;
    this._tabBar.innerHTML = '';

    const appearance = this._config.appearance || 'ha';
    const isDark = appearance === 'dark';
    const isLight = appearance === 'light';

    const borderInactive = isDark ? 'rgba(255,255,255,0.15)' : (isLight ? 'rgba(0,0,0,0.15)' : 'var(--divider-color, rgba(0,0,0,0.15))');

    const borderActive = isDark ? '#ffffff' : (isLight ? '#0f172a' : 'var(--primary-text-color, #000000)');

    const groups = this._getGroupedModules(modules);
    const teams = [...groups.keys()];

    if (!this._activeTeam || !groups.has(this._activeTeam)) {
      this._activeTeam = teams[0];
    }

    const teamModules = groups.get(this._activeTeam) || [];
    let activeMod = teamModules.find(m => m.id === this._activeModuleId);
    if (!activeMod) {
      activeMod = teamModules[0];
      this._activeModuleId = activeMod?.id;
    }

    // ─── TIER 1: Teams Selector (F1 Style Top Row) ───────────────────────────
    if (teams.length > 1) {
      const teamsRow = document.createElement('div');
      teamsRow.style.cssText = `display:flex;gap:10px;padding:12px 16px;background:${isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)'};border-bottom:1px solid ${borderInactive};flex-wrap:wrap;align-items:center;`;
      for (const team of teams) {
        const isTeamActive = team === this._activeTeam;
        const teamLogo = this._config.show_tab_logos !== false ? this._getActiveTeamLogo(team) : null;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(isTeamActive));
        btn.style.cssText = `
          background: var(--card-background-color, #ffffff);
          color: var(--primary-text-color);
          border: ${isTeamActive ? `2px solid ${borderActive}` : `1px solid ${borderInactive}`};
          padding: ${isTeamActive ? '6px 14px' : '7px 15px'};
          font-size: 13px;
          font-weight: ${isTeamActive ? '700' : '500'};
          letter-spacing: 0.05em;
          text-transform: uppercase;
          cursor: pointer;
          border-radius: 10px;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          box-shadow: ${isTeamActive ? '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)' : 'none'};
          transition: all 0.2s ease;
          white-space: normal;overflow-wrap:anywhere;max-width:100%;
        `;
        if (teamLogo) {
          const img = document.createElement('img');
          img.src = teamLogo;
          img.style.cssText = 'width:16px;height:16px;object-fit:contain;flex-shrink:0;';
          img.onerror = () => { img.style.display = 'none'; };
          btn.appendChild(img);
        }
        const textSpan = document.createElement('span');
        textSpan.textContent = team;
        btn.appendChild(textSpan);

        btn.addEventListener('click', () => {
          this._activeTeam = team;
          this._activeCategory = null;
          const firstModOfTeam = groups.get(team)?.[0];
          this._activeModuleId = firstModOfTeam?.id;
          this._saveActiveState();
          this._renderCard();
        });
        teamsRow.appendChild(btn);
      }
      this._tabBar.appendChild(teamsRow);
    }

    // ─── TIER 2: Category / Competition Selector ─────────────────────────────────
    const categoriesMap = this._getCategoryGroupedModules(teamModules);
    const categories = [...categoriesMap.keys()];
    const hasMultipleCategories = categories.length > 1 || (categories.length === 1 && categories[0] !== 'Geral');

    if (hasMultipleCategories) {
      if (!this._activeCategory || !categoriesMap.has(this._activeCategory) || this._isPreviewCard()) {
        const curMod = teamModules.find(m => m.id === this._activeModuleId);
        if (curMod) {
          this._activeCategory = this._categoryKey(curMod);
        } else if (!this._activeCategory || !categoriesMap.has(this._activeCategory)) {
          this._activeCategory = categories[0];
        }
      }

      const categoriesRow = document.createElement('div');
      categoriesRow.style.cssText = `display:flex;gap:8px;padding:10px 16px;background:${isDark ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.02)'};border-bottom:1px solid ${borderInactive};flex-wrap:wrap;align-items:center;`;

      for (const cat of categories) {
        const isCatActive = cat === this._activeCategory;
        const catLogo = this._config.show_tab_logos !== false ? this._getCategoryLogo(cat, categoriesMap.get(cat)) : null;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(isCatActive));
        btn.style.cssText = `
          background: ${isCatActive ? 'var(--primary-color, #0284c7)' : 'var(--card-background-color, #ffffff)'};
          color: ${isCatActive ? '#ffffff' : 'var(--primary-text-color)'};
          border: 1px solid ${isCatActive ? 'var(--primary-color, #0284c7)' : borderInactive};
          padding: 6px 14px;
          font-size: 12px;
          font-weight: 700;
          text-transform: uppercase;
          cursor: pointer;
          border-radius: 999px;
          white-space: normal;overflow-wrap:anywhere;max-width:100%;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          box-shadow: ${isCatActive ? '0 2px 4px rgba(0,0,0,0.12)' : 'none'};
          transition: all 0.2s ease;
        `;
        if (catLogo) {
          const img = document.createElement('img');
          img.src = catLogo;
          img.style.cssText = 'width:15px;height:15px;object-fit:contain;flex-shrink:0;';
          img.onerror = () => { img.style.display = 'none'; };
          btn.appendChild(img);
        }
        const textSpan = document.createElement('span');
        textSpan.textContent = this._getModuleCategory(categoriesMap.get(cat)[0]);
        btn.appendChild(textSpan);

        btn.addEventListener('click', () => {
          this._activeCategory = cat;
          const firstOfCat = categoriesMap.get(cat)?.[0];
          this._activeModuleId = firstOfCat?.id;
          this._saveActiveState();
          this._renderCard();
        });
        categoriesRow.appendChild(btn);
      }
      this._tabBar.appendChild(categoriesRow);
    }

    // ─── TIER 3: Modules Selector for Active Category ────────────────────────
    const configured = (hasMultipleCategories && this._activeCategory && categoriesMap.has(this._activeCategory))
      ? categoriesMap.get(this._activeCategory)
      : teamModules;

    const competition = configured.find(m => m.type === 'standings');
    const calendarMod = competition || configured[0];
    const calendar = this._schedule(calendarMod);
    // Keep access to the schedule even when only fixtures have been published.
    const categoryModules = configured.some(m => m.type === 'team')
      ? configured.filter(m => {
          if (m.type !== 'standings') return true;
          const view = m === competition ? calendar : this._schedule(m);
          return !view || view.groups.length || view.rounds.length;
        })
      : configured;
    activeMod = categoryModules.find(m => m.id === this._activeModuleId);
    if (!activeMod) {
      activeMod = categoryModules[0];
      this._activeModuleId = activeMod?.id;
    }

    if (categoryModules.length > 1 || calendar?.matches.length) {
      const modulesRow = document.createElement('div');
      modulesRow.style.cssText = `display:flex;flex-wrap:wrap;gap:8px;padding:10px 16px;background:${isDark ? 'rgba(255,255,255,0.01)' : 'rgba(0,0,0,0.01)'};align-items:center;`;
      for (const mod of categoryModules) {
        const isModActive = mod.id === this._activeModuleId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(isModActive));
        btn.style.cssText = `
          background: var(--card-background-color, #ffffff);
          color: var(--primary-text-color);
          border: ${isModActive ? `2px solid ${borderActive}` : `1px solid ${borderInactive}`};
          border-radius: 10px;
          padding: ${isModActive ? '6px 12px' : '7px 13px'};
          font-size: 11px;
          font-weight: ${isModActive ? '700' : '500'};
          text-transform: uppercase;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          box-shadow: ${isModActive ? '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)' : 'none'};
          transition: all 0.2s ease;
        `;
        btn.style.maxWidth = '100%';
        btn.style.overflowWrap = 'anywhere';
        btn.textContent = this._getModuleDisplayTitle(mod);
        btn.addEventListener('click', () => {
          if (this._activeModuleId === mod.id) return;
          this._activeModuleId = mod.id;
          this._saveActiveState();
          this._renderCard();
        });
        modulesRow.appendChild(btn);
      }
      if (calendar?.matches.length) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'schedule-button';
        button.setAttribute('aria-haspopup','dialog');
        button.title = this._t('hub.calendar');
        button.setAttribute('aria-label', button.title);
        button.style.cssText = 'background:transparent;color:var(--secondary-text-color);border:0;cursor:pointer;margin-left:auto;display:flex;align-items:center;gap:6px;min-height:34px';
        const start = calendar.source.season_year;
        const end = Number(calendar.source.season_end?.slice(0,4));
        const season = start && end === Number(start)+1 ? start + '/' + String(end).slice(2) : start;
        render(html`<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M3 5h18v16H3zM3 10h18M7 3v4m10-4v4M8 14h1m3 0h1m3 0h1"/></svg>${season || button.title}`,button);
        button.onclick = () => this._openCalendar(calendarMod);
        modulesRow.appendChild(button);
      }
      this._tabBar.appendChild(modulesRow);
    }
  }

  _schedule(mod) {
    const states = this._hass?.states;
    if (!states || !mod) return;
    const entity = this._resolveModuleEntity(mod);
    if (mod.type === 'standings') return competitionView(states,{...mod,entity});
    const attrs = states[entity]?.attributes;
    if (!attrs) return;
    if (mod.hub_bound && !mod.matches_entity) return;
    const slug = mod.league_slug || attrs.league_slug;
    const source = attrs.sensor_type === 'match_day' ? attrs :
      competitionSchedule(states,{...attrs,league_slug:slug},mod.matches_entity);
    if (source?.matches?.length && (!slug || !source.league_slug || slug === source.league_slug)) {
      return {source, matches:source.matches};
    }
  }

  _closeCalendar() {
    closeModal(this._calendar);
    this._calendar = this._calendarModule = null;
  }

  _openCalendar(mod) {
    this._closeCalendar();
    this._calendar = createModal('slh-calendar', () => this._closeCalendar(), this);
    this._calendarModule = mod;
    this._drawCalendar();
  }

  _drawCalendar() {
    const dialog = this._calendar;
    const mod = this._calendarModule;
    const view = this._schedule(mod);
    if (!view?.matches.length) return this._closeCalendar();
    const config = dialog._config ??= {...this._config,...mod,my_team:mod.my_team || mod.team || this._config.team};
    // The schedule may come from an inactive tab without computed theme colours.
    renderModal(dialog, this._contentContainer?.firstElementChild || this, {
      title:`${this._t('hub.calendar')} · ${this._getModuleCategory(mod)}`, lang:resolveLang(this._hass, this._config),
      content:html`<soccer-live-rounds .schedule=${true} .config=${config}
        .hass=${this._hass} .view=${view}></soccer-live-rounds>`,
    });
  }

  _moduleConfig(mod, resolvedEntity) {
    const effectiveTeam = (mod.team && mod.team !== 'Geral') ? mod.team : ((this._config.team && this._config.team !== 'Geral') ? this._config.team : '');
    const effectiveCategory = mod.category || this._getModuleCategory(mod);
    return {
      ...mod,
      team: effectiveTeam || mod.team,
      team_name: mod.team_name || effectiveTeam,
      my_team: mod.team_name || effectiveTeam || mod.my_team,
      highlight_team: mod.highlight_team || effectiveTeam,
      category: effectiveCategory,
      competition: effectiveCategory,
      skin: this._config.skin,
      appearance: this._config.appearance || 'ha',
      palette: this._config.palette || 'blue',
      language: this._config.language,
      entity: resolvedEntity,
      card_type: mod.type || 'team',
    };
  }

  _createModuleElement(mod) {
    const type = mod.type || 'team';
    const lang = resolveLang(this._hass, this._config);
    if (!Object.hasOwn(TYPE_TO_ELEMENT,type)) {
      const err = document.createElement('div');
      err.textContent = `${t('ui.invalid_module', lang)}: ${type}`;
      err.style.cssText = 'padding:16px;color:#ef4444;font-weight:700;text-align:center;background:rgba(239,68,68,0.1);border-radius:12px;';
      return err;
    }
    const elementName = resolveElement(type);
    if (!elementName || !customElements.get(elementName)) {
      return this._errorCard(`${t('ui.unknown_module', lang)}: ${type}`);
    }

    let el = this._childElements.get(mod.id);
    if (!el || el.tagName.toLowerCase() !== elementName) {
      el = document.createElement(elementName);
      el.setAttribute('data-hub-module', '');
      this._childElements.set(mod.id, el);
    }

    const resolvedEntity = this._resolveModuleEntity(mod);

    const modConfig = this._moduleConfig(mod, resolvedEntity);
    try {
      el.setConfig(modConfig);
      el._hubEntity = resolvedEntity;
    } catch (e) {
      if (modConfig.entity) console.warn(`SoccerLiveCard: setConfig failed for module ${mod.id}:`, e);
    }
    if (this._hass) {
      el.hass = blendHassSources(this._hass, modConfig);
      el._isLoading = false;
    }

    return el;
  }

  _placeholder() {
    const el = document.createElement('div');
    el.style.cssText = `
      border: 2px dashed var(--divider-color, rgba(127,127,127,0.35));
      border-radius: 16px;
      padding: 36px 24px;
      text-align: center;
      color: var(--secondary-text-color, #64748b);
      font-size: 14px;
      font-weight: 500;
      margin: 16px;
      background: rgba(0, 0, 0, 0.01);
    `;
    const configured = this._config.teams?.filter(t=>this._directory.teams.has(t.id)) || [];
    const key = this._directory.status === 'offline' && !this._config.modules ? 'editor.sync_offline'
      : configured.length && configured.every(t=>t.show_matches===false) ? 'ui.no_standings_data'
      : this._config.modules?.length ? 'ui.competitions_hidden' : 'ui.open_editor_to_configure';
    el.textContent = this._t(key);
    return el;
  }

  _errorCard(message) {
    const el = document.createElement('ha-card');
    el.style.cssText = 'padding:24px;text-align:center;color:#ef4444;font-size:13px;border:1px solid rgba(239,68,68,0.3);';
    el.textContent = message;
    return el;
  }

  getCardSize() { return 8; }

  static getConfigElement() {
    return document.createElement('soccer-live-hub-editor');
  }

  static getStubConfig(hass) {
    const hub = new HubDirectory();
    hub.update(hass);
    const config = {
      type:'custom:soccer-live-hub',
      card_id:globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2),
      title:t('hub.sports',resolveLang(hass,{})),
      subtitle:'Soccer Live Hub',
      appearance:'ha', top_line:'theme',
    };
    if (hub.teams.size || hub.roster?.size) {
      config.teams = [...(hub.roster || hub.teams.keys())].map(id=>({id}));
    } else if (hub.leagues.size) {
      config.standalone = true;
      config.teams = [];
    }
    return config;
  }
}

if (!customElements.get('soccer-live-hub')) {
  customElements.define('soccer-live-hub', SoccerLiveCard);
}
if (!customElements.get('soccer-live-card')) {
  customElements.define('soccer-live-card', class extends SoccerLiveCard {});
}

// The picker holds this array by reference. Advertise only after the card and
// editor are defined, even when a manual resource also loads the bundle.
window.customCards ||= [];
if (!window.customCards.some(c => c?.type === 'soccer-live-hub')) {
  window.customCards.push({
    type: 'soccer-live-hub',
    name: 'Soccer Live Hub',
    description: t('hub.description', resolveLang(null, {})),
    preview: true,
    documentationURL: 'https://github.com/nelsonamen/Soccer-Live-Hub',
  });
  console.info(
    `%c SOCCER-LIVE-HUB %c v${__HUB_VERSION__} Loaded successfully `,
    'background: #0284c7; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
    'color: #0284c7; font-weight: bold;'
  );
}
