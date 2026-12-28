import { LitElement, html, css, render } from 'lit';
import { t, resolveLang } from './i18n.js';
import { blendHassSources } from "./cards/shared-source-blend.js";
import { discoverSoccerModels, discoverSoccerTeams, matchesTeamSensor, renderAppearanceControl } from './cards/editor-helper.js';
import { applySkin } from './skins.js';
import { displayCompetitionName } from './cards/shared-competition.js';
import { sameSensorTeam } from './cards/shared-match-result.js';

console.info(
  `%c SOCCER-LIVE-HUB %c v${__HUB_VERSION__} Loaded successfully `,
  'background: #0284c7; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
  'color: #0284c7; font-weight: bold;'
);

window.customCards = window.customCards || [];
if (!window.customCards.some(c => c.type === 'soccer-live-hub')) {
  window.customCards.push({
    type: 'soccer-live-hub',
    name: 'Soccer Live Hub',
    description: t('hub.description', resolveLang(null, {})),
    preview: true,
    documentationURL: 'https://github.com/nelsonamen/Soccer-Live-Hub',
  });
}

// Core and Imported Card elements
import './cards/Team/soccer-live-team.js';
import './cards/Standings/soccer-live-standings.js';
import {competitionView} from './cards/shared-competition-view.js';
import {competitionSchedule} from './cards/shared-standing.js';
import {normalizeCardType, normalizeHubConfig, suggestedModules} from './cards/shared-modules.js';
import './cards/Bracket/soccer-live-bracket.js';

// ─── Card type registry (All Modules) ─────────────────────────────────────────

const CARD_MODULES = {
  team: { editor: () => import('./cards/Team/soccer-live-team-editor.js') },
  standings: { editor: () => import('./cards/Standings/soccer-live-standings-editor.js') },
};

const MODULE_PROMISES = new Map();
function loadCardModule(type, kind) {
  const norm = normalizeCardType(type);
  const loader = CARD_MODULES[norm]?.[kind];
  if (!loader) return Promise.resolve();
  const key = `${norm}:${kind}`;
  if (!MODULE_PROMISES.has(key)) MODULE_PROMISES.set(key, loader());
  return MODULE_PROMISES.get(key);
}

const CARD_REGISTRY = [
  { value: 'team',              element: 'soccer-live-team',              editor: 'soccer-live-team-editor',              label: 'Jogos' },
  { value: 'standings',         element: 'soccer-live-standings',         editor: 'soccer-live-standings-editor',         label: 'Classificação' },
 ];

function moduleEntity(type, models) {
  return normalizeCardType(type) === 'standings'
    ? models.standings_model || models.bracket_model : models.match_model;
}

const TYPE_TO_ELEMENT = Object.fromEntries(CARD_REGISTRY.map(c => [c.value, c.element]));
const LEGACY_ELEMENTS = new Set(CARD_REGISTRY.map(c => c.element));
const CARD_EDITORS    = Object.fromEntries(CARD_REGISTRY.filter(c => c.editor).map(c => [c.value, c.editor]));

function resolveElement(cardType) {
  const norm = normalizeCardType(cardType);
  return TYPE_TO_ELEMENT[norm] || (LEGACY_ELEMENTS.has(norm) ? norm : 'soccer-live-team');
}

const WRAPPER_TYPE = 'custom:soccer-live-hub';

// ─── Modular Visual Editor ─────────────────────────────────────────────────────

function getModuleCategory(mod, hass, config = {}) {
  if (!mod) return 'Geral';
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

// HA may replace the preview on any config change. The connected editor owns
// the selection, independently of dashboard navigation and persistent YAML.
const activeEditors = new Set();
function previewContext(node) {
  let preview = node.preview === true;
  for (let el = node; el; el = el.parentElement || el.getRootNode()?.host) {
    if (el.localName === 'hui-dialog-edit-card') return el;
    if (el.localName === 'hui-card-preview' || el.classList?.contains('element-preview')) preview = true;
  }
  return preview || activeEditors.has(node) ? document : null;
}

function previewKey(config) {
  return config?.card_id || config?.title || 'hub';
}

class SoccerLiveCardEditor extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      _config: { type: Object },
      _selectedModuleIndex: { type: Number },
    };
  }

  constructor() {
    super();
    this._config = {};
    this._selectedModuleIndex = 0;
    this._subEditor = null;
    this._subEditorType = null;
    this._subEditorIndex = null;
  }

  connectedCallback() {
    super.connectedCallback();
    activeEditors.add(this);
    this._notifyPreview();
  }

  disconnectedCallback() {
    activeEditors.delete(this);
    super.disconnectedCallback();
  }

  setConfig(config) {
    const selectedId = this._config.modules?.[this._selectedModuleIndex]?.id;
    this._config = normalizeHubConfig(config);
    this._config.modules = this._config.modules.map(mod => {
      if (mod?.entity && (mod.entity.startsWith('sensor.sun_') || mod.entity.startsWith('sensor.time') || mod.entity.startsWith('sensor.date'))) {
        const nextMod = { ...mod };
        delete nextMod.entity;
        return nextMod;
      }
      return mod;
    });

    const index = this._config.modules.findIndex(mod => mod?.id === selectedId);
    this._selectedModuleIndex = Math.max(0, index);
    this._notifyPreview();
    this.requestUpdate();
  }

  _notifyPreview() {
    const mod = this._config.modules?.[this._selectedModuleIndex];
    if (this.isConnected && mod) {
      this._firePreviewEvent(mod.id, mod.team || this._config.team, getModuleCategory(mod, this.hass, this._config));
    }
  }

  _firePreviewEvent(moduleId, team, category) {
    window.dispatchEvent(new CustomEvent('soccer-live-hub-preview', {
      detail: { editor: this, cardId: previewKey(this._config), moduleId, team, category }
    }));
  }

  _t(key, vars) {
    return t(key, resolveLang(this.hass, this._config), vars);
  }

  _dispatch(config) {
    const rawType = this._config?.type || WRAPPER_TYPE;
    const type = rawType.startsWith('custom:') ? rawType : `custom:${rawType}`;
    const nextConfig = normalizeHubConfig({ ...config, type });
    delete nextConfig._previewModuleId;
    delete nextConfig._previewTeam;
    delete nextConfig._previewCategory;
    delete nextConfig._previewIndex;
    this._config = nextConfig;
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: nextConfig },
      bubbles: true,
      composed: true,
    }));
    this._notifyPreview();
  }

  _moveModule(index, direction) {
    const modules = [...(this._config.modules || [])];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= modules.length) return;
    const temp = modules[index];
    modules[index] = modules[targetIdx];
    modules[targetIdx] = temp;
    this._selectedModuleIndex = targetIdx;
    this._subEditorIndex = null;
    this._dispatch({ ...this._config, modules });
  }

  _getCardLabel(item) {
    if (!item) return '';
    const keyMap = {
      team: 'card.team',
      standings: 'card.standings',
    };
    const key = keyMap[item.value];
    const trans = key ? this._t(key) : null;
    return (trans && trans !== key) ? trans : item.label;
  }

  _addModule(type) {
    if (!type) return;
    const item = CARD_REGISTRY.find(c => c.value === type);
    const title = '';
    const models = discoverSoccerModels(this.hass, this._config) || {};

    const defaultEntity = moduleEntity(type, models) || '';

    const newMod = {
      id: `mod_${Date.now()}`,
      type,
      title,
      entity: defaultEntity || '',
    };
    const modules = [...(this._config.modules || []), newMod];
    this._selectedModuleIndex = modules.length - 1;
    this._subEditorIndex = null;
    this._dispatch({ ...this._config, modules });
  }

  _changeModuleType(index, newType) {
    if (!newType) return;
    const modules = [...(this._config.modules || [])];
    const mod = modules[index];
    if (!mod) return;
    const oldType = mod.type;
    const meta = CARD_REGISTRY.find(c => c.value === newType);
    const newTitle = '';

    const models = discoverSoccerModels(this.hass, { ...this._config, team: mod.team || this._config.team }) || {};
    const defaultEntity = moduleEntity(newType, models) || mod.entity || '';

    const oldMeta = CARD_REGISTRY.find(c => c.value === oldType);
    const oldLabel = oldMeta ? this._getCardLabel(oldMeta) : oldType;
    const shouldUpdateTitle = !mod.title || mod.title === oldLabel || mod.title === oldMeta?.label || mod.title === oldType;

    modules[index] = {
      id: mod.id,
      type: newType,
      title: shouldUpdateTitle ? newTitle : mod.title,
      team: mod.team,
      category: mod.category,
      entity: defaultEntity,
    };
    this._subEditor = null;
    this._subEditorType = null;
    this._subEditorIndex = null;
    this._dispatch({ ...this._config, modules });
  }

  _selectModule(index) {
    this._selectedModuleIndex = index;
    const modules = this._config.modules || [];
    const mod = modules[index];
    if (mod) {
      const team = mod.team || this._config.team || 'Geral';
      const cat = getModuleCategory(mod, this.hass, this._config);
      // Fire window event for preview — does NOT go into saved YAML
      this._firePreviewEvent(mod.id, team, cat);
      this.requestUpdate();
    } else {
      this.requestUpdate();
    }
  }

  _duplicateModule(index) {
    const modules = [...(this._config.modules || [])];
    const source = modules[index];
    if (!source) return;
    const cloned = { ...source, id: `mod_${Date.now()}`, title: `${source.title} (Cópia)` };
    modules.splice(index + 1, 0, cloned);
    this._selectedModuleIndex = index + 1;
    this._subEditorIndex = null;
    this._dispatch({ ...this._config, modules });
  }

  _removeModule(index) {
    const modules = [...(this._config.modules || [])];
    modules.splice(index, 1);
    this._selectedModuleIndex = Math.max(0, index - 1);
    this._subEditor = null;
    this._subEditorType = null;
    this._subEditorIndex = null;
    this._dispatch({ ...this._config, modules });
  }

  _updateSelectedModule(key, value) {
    const modules = (this._config.modules || []).map((mod, idx) => {
      if (idx !== this._selectedModuleIndex) return mod;
      const nextMod = { ...mod };
      if (value === '' || value === null || value === undefined) {
        delete nextMod[key];
      } else {
        nextMod[key] = value;
      }
      return nextMod;
    });
    this._dispatch({ ...this._config, modules });
  }

  _moduleTeamChanged(teamName) {
    const modules = (this._config.modules || []).map((mod, idx) => {
      if (idx !== this._selectedModuleIndex) return mod;
      const nextMod = { ...mod, team: teamName };
      if (!teamName) delete nextMod.team;
      const models = discoverSoccerModels(this.hass, { ...this._config, team: teamName || this._config.team });
      nextMod.entity = moduleEntity(mod.type, models) || mod.entity;
      return nextMod;
    });
    this._dispatch({ ...this._config, modules });
  }

  updated(changedProps) {
    super.updated(changedProps);
    if (changedProps.has('hass') && this._subEditor) {
      this._subEditor.hass = this.hass;
    }
    this._syncSubEditor();
  }

  _syncSubEditor() {
    const container = this.shadowRoot?.getElementById('module-sub-editor-container');
    if (!container) return;

    const modules = this._config.modules || [];
    const selectedIdx = Math.min(this._selectedModuleIndex, Math.max(0, modules.length - 1));
    const selectedMod = modules[selectedIdx];

    if (!selectedMod) {
      container.innerHTML = '';
      this._subEditor = null;
      this._subEditorType = null;
      this._subEditorIndex = null;
      return;
    }

    const rawType = selectedMod.type || 'team';
    const type = normalizeCardType(rawType);
    const editorName = CARD_EDITORS[type];

    if (!editorName) {
      container.innerHTML = `<div style="font-size: 12px; color: var(--secondary-text-color); padding: 8px 0;">${this._t('editor.no_additional_options')}</div>`;
      this._subEditor = null;
      this._subEditorType = null;
      this._subEditorIndex = null;
      return;
    }

    if (!customElements.get(editorName)) {
      container.innerHTML = `<div style="font-size: 12px; color: var(--secondary-text-color); padding: 8px 0;">${this._t('ui.loading')}</div>`;
      loadCardModule(type, 'editor').then(() => {
        this._syncSubEditor();
      }).catch(err => {
        const message = document.createElement('div');
        message.style.cssText = 'font-size:12px;color:#ef4444;padding:8px 0';
        message.textContent = `${this._t('editor.error_loading_editor')}: ${err}`;
        container.replaceChildren(message);
      });
      return;
    }

    const modConfig = {
      ...selectedMod,
      card_type: type,
      _hide_skin_controls: true,
    };

    if (this._subEditor && this._subEditorType === type && this._subEditorIndex === selectedIdx
        && this._subEditorModuleId === selectedMod.id) {
      this._subEditor.hass = this.hass;
      try {
        this._subEditor.setConfig(modConfig);
      } catch (e) {}
      return;
    }

    container.innerHTML = '';
    const sub = document.createElement(editorName);
    sub.dataset.moduleEditor = 'true';
    sub.hass = this.hass;

    sub.addEventListener('config-changed', (e) => {
      e.stopPropagation();
      e.stopImmediatePropagation();
      const detail = e.detail?.config || {};
      const curModules = [...(this._config.modules || [])];
      const curMod = curModules[this._selectedModuleIndex];
      if (!curMod || this._subEditor !== sub || curMod.id !== selectedMod.id) return;

      const merged = { ...detail };
      merged.id = curMod.id;
      merged.type = curMod.type;
      const isGenericTitle = !curMod.title || [
        'classificação', 'standings', 'stand', 'classifica', 'classement', 'clasificación', 'tabelle'
      ].includes(curMod.title.trim().toLowerCase());
      if (detail.title && isGenericTitle) {
        merged.title = detail.title;
      } else if (curMod.title) {
        merged.title = curMod.title;
      }
      if (curMod.team) merged.team = curMod.team;
      if (curMod.category) merged.category = curMod.category;
      delete merged._hide_skin_controls;
      delete merged.card_type;

      curModules[this._selectedModuleIndex] = merged;
      this._dispatch({ ...this._config, modules: curModules });
    });

    try {
      sub.setConfig(modConfig);
    } catch (e) {}

    container.appendChild(sub);
    this._subEditor = sub;
    this._subEditorModuleId = selectedMod.id;
    this._subEditorType = type;
    this._subEditorIndex = selectedIdx;
  }

  render() {
    const modules = this._config.modules || [];
    const selectedIdx = Math.min(this._selectedModuleIndex, Math.max(0, modules.length - 1));
    const selectedMod = modules[selectedIdx] || null;
    const selectedMeta = selectedMod ? CARD_REGISTRY.find(c => c.value === selectedMod.type) : null;
    const availableTeams = discoverSoccerTeams(this.hass);

    return html`
      <div class="editor-box card-box">
        <div class="box-header">
          <span class="badge badge-card">CARD</span>
          <div class="box-title-group">
            <span class="box-title">${this._t('editor.whole_card')}</span>
            <span class="box-subtitle">${this._t('editor.whole_card_desc')}</span>
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">${this._t('editor.card_title')}</label>
          <input
            type="text"
            .value=${this._config.title || ''}
            placeholder="${this._t('editor.title_example')}"
            @change=${e => this._dispatch({ ...this._config, title: e.target.value })}
          >
        </div>

        <div class="field-group">
          <label class="field-label">${this._t('editor.card_subtitle')}</label>
          <input
            type="text"
            .value=${this._config.subtitle || ''}
            placeholder="${this._t('editor.card_subtitle_placeholder')}"
            @change=${e => this._dispatch({ ...this._config, subtitle: e.target.value })}
          >
        </div>

        <div class="field-group">
          <label class="field-label">${this._t('editor.layout_mode')}</label>
          <select
            .value=${this._config.layout || 'tabs'}
            @change=${e => this._dispatch({ ...this._config, layout: e.target.value })}
          >
            <option value="tabs" ?selected=${(this._config.layout || 'tabs') === 'tabs'}>${this._t('editor.layout_tabs')}</option>
            <option value="stack" ?selected=${this._config.layout === 'stack'}>${this._t('editor.layout_stack')}</option>
          </select>
        </div>

        <div class="field-group" style="margin-top: 16px; border-top: 1px solid var(--divider-color, rgba(0,0,0,0.1)); padding-top: 12px;">
          ${renderAppearanceControl(this, this._config, k => this._t(k))}
          <div class="option" style="margin-top: 12px; display: flex; align-items: center; justify-content: space-between;">
            <label class="field-label" style="margin:0;">${this._t('editor.tab_logos')}</label>
            <ha-switch
              .checked=${this._config.show_tab_logos !== false}
              @change=${e => this._dispatch({ ...this._config, show_tab_logos: e.target.checked })}
            ></ha-switch>
          </div>
        </div>
      </div>

      <div class="editor-box module-box">
        <div class="box-header">
          <span class="badge badge-module">MODULE</span>
          <div class="box-title-group">
            <span class="box-title">${this._t('editor.selected_content')}</span>
            <span class="box-subtitle">${this._t('editor.selected_content_desc')}</span>
          </div>
        </div>

        <div class="modules-list">
          ${modules.map((mod, index) => {
            const isSelected = index === selectedIdx;
            const numStr = String(index + 1).padStart(2, '0');
            const modMeta = CARD_REGISTRY.find(c => c.value === mod.type);
            const rawTitle = mod.title || '';
            const titleStr = rawTitle || this._getCardLabel(modMeta) || mod.type;
            const teamName = mod.team || this._config?.team || '';
            const catName = getModuleCategory(mod, this.hass, this._config);
            const tagParts = [teamName, catName && catName !== 'Geral' ? catName : ''].filter(Boolean);
            const tagStr = tagParts.join(' · ');

            return html`
              <div
                class="module-item ${isSelected ? 'selected' : ''}"
                @click=${() => this._selectModule(index)}
              >
                <span class="module-num">${numStr}</span>
                <div class="module-title-wrap" style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;overflow:hidden;">
                  <span class="module-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${titleStr}</span>
                  ${tagStr ? html`<span class="module-tag" style="font-size:10px;font-weight:600;color:#0284c7;background:rgba(2,132,199,0.08);padding:2px 7px;border-radius:6px;white-space:nowrap;flex-shrink:0;">${tagStr}</span>` : ''}
                </div>
                <div class="module-arrows" @click=${e => e.stopPropagation()}>
                  <button
                    class="arrow-btn"
                    ?disabled=${index === 0}
                    @click=${() => this._moveModule(index, -1)}
                  >↑</button>
                  <button
                    class="arrow-btn"
                    ?disabled=${index === modules.length - 1}
                    @click=${() => this._moveModule(index, 1)}
                  >↓</button>
                </div>
              </div>
            `;
          })}
        </div>

        <div class="add-module-wrap">
          <label class="field-label">${this._t('editor.add_module')}</label>
          <select @change=${e => { this._addModule(e.target.value); e.target.value = ''; }}>
            <option value="">${this._t('editor.choose_content')}</option>
            ${CARD_REGISTRY.map(c => html`<option value=${c.value}>${this._getCardLabel(c)}</option>`)}
          </select>
        </div>
      </div>

      ${selectedMod ? html`
        <div class="editor-box editing-box">
          <div class="box-header">
            <span class="badge badge-editing">${selectedIdx + 1}</span>
            <div class="box-title-group">
              <span class="box-title">${this._t('editor.editing_module', { current: selectedIdx + 1, total: modules.length })}</span>
              <span class="box-subtitle">${this._t('editor.editing_module_desc')}</span>
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">${this._t('editor.module_team')}</label>
            <select
              .value=${selectedMod.team || this._config.team || ''}
              @change=${e => this._moduleTeamChanged(e.target.value)}
            >
              <option value="">— ${this._t('editor.inherit_card_team', { team: this._config.team || this._t('hub.general') })} —</option>
              ${availableTeams.map(t => html`
                <option value=${t.name} ?selected=${(selectedMod.team || this._config.team) === t.name}>${t.name}</option>
              `)}
            </select>
          </div>

          <div class="field-group">
            <label class="field-label">${this._t('editor.module_title')}</label>
            <input
              type="text"
              .value=${selectedMod.title || ''}
              @change=${e => this._updateSelectedModule('title', e.target.value)}
            >
          </div>

          <div class="field-group">
            <label class="field-label">${this._t('editor.module_category')}</label>
            <input
              type="text"
              placeholder="${this._t('editor.module_category_hint')}"
              .value=${selectedMod.category || ''}
              @change=${e => this._updateSelectedModule('category', e.target.value)}
            >
          </div>

          ${normalizeCardType(selectedMod.type) === 'team' ? html`
            <div class="field-group">
              <label class="field-label">${this._t('editor.broadcast_sensor')}</label>
              <ha-entity-picker
                .key=${selectedMod.broadcast_entity || ''}
                .hass=${this.hass}
                .value=${selectedMod.broadcast_entity || ''}
                .includeDomains=${['sensor']}
                allow-custom-entity
                @value-changed=${e => this._updateSelectedModule('broadcast_entity', e.detail?.value || '')}
              ></ha-entity-picker>
            </div>
          ` : ''}

          <div class="module-options-section">
            <div class="module-options-title">
              <span>⚙️ ${this._t('editor.module_options')}</span>
              <span style="font-size: 11px; font-weight: 500; color: var(--secondary-text-color); text-transform: none;">— ${this._getCardLabel(selectedMeta) || selectedMod.type}</span>
            </div>
            <div id="module-sub-editor-container"></div>
          </div>

          <div class="module-actions">
            <button class="btn btn-secondary" @click=${() => this._duplicateModule(selectedIdx)}>${this._t('editor.duplicate_module')}</button>
            <button class="btn btn-danger" @click=${() => this._removeModule(selectedIdx)}>${this._t('editor.remove_module')}</button>
          </div>
        </div>
      ` : ''}
    `;
  }

  static get styles() {
    return css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .editor-box {
        border-radius: 12px;
        padding: 16px;
        background: var(--card-background-color, #ffffff);
        border: 1px solid var(--divider-color, rgba(0,0,0,0.12));
      }
      .card-box {
        border: 2px solid #0284c7;
        background: rgba(2, 132, 199, 0.03);
      }
      .module-box, .editing-box {
        border: 2px solid #0284c7;
        background: rgba(2, 132, 199, 0.03);
      }
      .box-header {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        margin-bottom: 14px;
      }
      .badge {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.05em;
        padding: 3px 8px;
        border-radius: 6px;
        text-transform: uppercase;
        display: inline-block;
      }
      .badge-card {
        border: 1.5px solid #0284c7;
        color: #0284c7;
      }
      .badge-module {
        border: 1.5px solid #0284c7;
        color: #0284c7;
      }
      .badge-editing {
        border: 1.5px solid #0284c7;
        color: #0284c7;
        padding: 2px 8px;
      }
      .box-title-group {
        display: flex;
        flex-direction: column;
      }
      .box-title {
        font-size: 14px;
        font-weight: 700;
        color: var(--primary-text-color);
      }
      .box-subtitle {
        font-size: 12px;
        color: var(--secondary-text-color);
        margin-top: 2px;
      }
      .field-group {
        margin-bottom: 12px;
      }
      .field-label {
        display: block;
        font-size: 12px;
        font-weight: 600;
        margin-bottom: 4px;
        color: var(--secondary-text-color);
      }
      input[type="text"], select {
        box-sizing: border-box;
        width: 100%;
        padding: 10px 12px;
        font-size: 14px;
        border-radius: 8px;
        border: 1px solid var(--divider-color, rgba(0,0,0,0.15));
        background: var(--card-background-color, #ffffff);
        color: var(--primary-text-color);
      }
      ha-entity-picker {
        display: block;
        width: 100%;
      }
      .modules-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-bottom: 14px;
      }
      .module-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 14px;
        border-radius: 10px;
        border: 1px solid var(--divider-color, rgba(0,0,0,0.12));
        background: var(--card-background-color, #ffffff);
        cursor: pointer;
        transition: all 0.2s ease;
      }
      .module-item.selected {
        border: 2px solid #0284c7;
        box-shadow: 0 2px 8px rgba(2, 132, 199, 0.15);
      }
      .module-num {
        font-size: 12px;
        font-weight: 700;
        color: var(--secondary-text-color);
      }
      .module-title {
        flex: 1;
        font-size: 14px;
        font-weight: 600;
        color: var(--primary-text-color);
      }
      .module-arrows {
        display: flex;
        gap: 4px;
      }
      .arrow-btn {
        width: 30px;
        height: 30px;
        border-radius: 6px;
        border: 1px solid var(--divider-color, rgba(0,0,0,0.15));
        background: var(--card-background-color, #f8fafc);
        color: var(--primary-text-color);
        font-size: 13px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .arrow-btn:disabled {
        opacity: 0.3;
        cursor: not-allowed;
      }
      .add-module-wrap {
        margin-top: 10px;
      }
      .module-actions {
        display: flex;
        gap: 8px;
        margin-top: 16px;
      }
      .btn {
        padding: 8px 16px;
        font-size: 12px;
        font-weight: 600;
        border-radius: 8px;
        cursor: pointer;
        border: 1px solid transparent;
      }
      .btn-secondary {
        background: var(--card-background-color, #f1f5f9);
        color: var(--primary-text-color);
        border-color: var(--divider-color, #cbd5e1);
      }
      .btn-danger {
        background: rgba(220, 38, 38, 0.1);
        color: #dc2626;
        border-color: rgba(220, 38, 38, 0.3);
      }
      .module-options-section {
        margin-top: 16px;
        padding-top: 14px;
        border-top: 1px solid var(--divider-color, rgba(0,0,0,0.1));
      }
      .module-options-title {
        font-size: 12px;
        font-weight: 700;
        color: #0284c7;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        margin-bottom: 12px;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      #module-sub-editor-container {
        display: block;
      }
    `;
  }
}

if (!customElements.get('soccer-live-hub-editor')) {
  customElements.define('soccer-live-hub-editor', SoccerLiveCardEditor);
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
        const { editor, cardId, moduleId, team, category } = e.detail || {};
        if (cardId !== previewKey(this._config) || !this._isPreviewCard()
            || (editor && previewContext(editor) !== previewContext(this))) return;
        if (moduleId) {
          this._setPreviewModule(moduleId, team, category);
        }
      };
      window.addEventListener('soccer-live-hub-preview', this._onPreviewEvent);
    }
    if (this._pendingRender) this._applyConfig();
  }

  disconnectedCallback() {
    this._calendar?.close();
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
    const rawId = this._config?.card_id || this._config?.title || 'hub';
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
      // Do NOT persist the active module — the card always starts with module 1 on refresh.
    } catch (_) {}
  }

  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    if (this._calendar?.open) this._drawCalendar();
    this._teamModels.clear();
    if (!this._config || this._pendingRender) return;
    const wrapper = this.querySelector('.soccer-live-hub-wrapper');
    if (wrapper) {
      this._updateHeader(wrapper);
    }
    const modules = this._getModules();
    for (const mod of modules) {
      const child = this._childElements.get(mod.id);
      // Inactive tabs receive the latest state when mounted again.
      if (child && this.contains(child)) {
        const resolvedEntity = this._resolveModuleEntity(mod);
        // Avoid re-blending mixed schedules and resetting the dialog for an unrelated HA update.
        if (mod.type === 'team' && child._hubEntity === resolvedEntity && previous &&
            !mod.auto_enrichment && previous.themes === hass.themes && previous.locale === hass.locale &&
            previous.language === hass.language && previous.config === hass.config &&
            [resolvedEntity, mod.broadcast_entity, mod.enrichment_entity, ...(mod.supplementary_entities || [])]
              .every(id => !id || previous.states?.[id] === hass.states?.[id])) continue;
        const effectiveTeam = (mod.team && mod.team !== 'Geral') ? mod.team : ((this._config.team && this._config.team !== 'Geral') ? this._config.team : '');
        const effectiveCategory = mod.category || this._getModuleCategory(mod);
        const modConfig = {
          ...mod,
          team: effectiveTeam || mod.team,
          team_name: effectiveTeam || mod.team_name,
          my_team: effectiveTeam || mod.my_team,
          highlight_team: mod.highlight_team || effectiveTeam,
          category: effectiveCategory,
          competition: effectiveCategory,
          skin: this._config.skin,
          appearance: this._config.appearance || 'ha',
          palette: this._config.palette || 'blue',
          language: this._config.language,
          entity: resolvedEntity,
          card_type: mod.type,
        };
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
        return [ent,attrs?.league_name,attrs?.league_abbreviation,attrs?.season_year,attrs?.matches?.length,attrs?.standings_groups?.length].join(':');
      }).join('|');

      if (sig !== this._lastTabBarSig) {
        this._lastTabBarSig = sig;
        const activeId = this._activeModuleId;
        this._updateTabBar(modules);
        if (activeId !== this._activeModuleId) this._renderCard();
      }
    }
  }

  _getModules() {
    if (Array.isArray(this._config?.modules)) {
      return this._config.modules.filter(Boolean);
    }
    return [];
  }

  _getGroupedModules(moduleList) {
    const modules = Array.isArray(moduleList) ? moduleList : this._getModules();
    const groups = new Map();
    if (!Array.isArray(modules)) {
      groups.set('Geral', [{ id: 'mod_default', type: 'team', title: this._t('card.team'), entity: '' }]);
      return groups;
    }
    for (const mod of modules) {
      if (!mod) continue;
      const teamName = mod.team || this._config?.team || 'Geral';
      if (!groups.has(teamName)) groups.set(teamName, []);
      const list = groups.get(teamName);
      if (list) list.push(mod);
    }
    if (groups.size === 0) {
      groups.set('Geral', [{ id: 'mod_default', type: 'team', title: this._t('card.team'), entity: '' }]);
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

  _getCategoryGroupedModules(teamModules) {
    const categoriesMap = new Map();
    for (const mod of (teamModules || [])) {
      if (!mod) continue;
      const cat = this._getModuleCategory(mod);
      if (!categoriesMap.has(cat)) categoriesMap.set(cat, []);
      categoriesMap.get(cat).push(mod);
    }
    return categoriesMap;
  }

  _getCategoryLogo(catName, catModules) {
    if (!catModules || !Array.isArray(catModules)) return null;
    for (const mod of catModules) {
      const entityId = this._resolveModuleEntity(mod);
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
    const meta = CARD_REGISTRY.find(c => c.value === mod.type);
    const key = 'card.' + String(mod.type || '').replaceAll('-', '_');
    const translated = this._t(key);
    return translated !== key ? translated : meta?.label || mod.type || 'Module';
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

    return moduleEntity(type, models) || (!CARD_MODULES[type] && models.match_model) || '';
  }

  setConfig(config) {
    // Always strip _preview* fields — they must never be persisted in YAML.
    const cleanConfig = normalizeHubConfig(config);
    delete cleanConfig._previewModuleId;
    delete cleanConfig._previewTeam;
    delete cleanConfig._previewCategory;
    delete cleanConfig._previewIndex;

    this._calendar?.close();
    this._config = cleanConfig;
    this._teamModels.clear();
    this._logoSensors.clear();
    const configuredIds = new Set(this._getModules().map(mod => mod.id));
    for (const id of this._childElements.keys()) {
      if (!configuredIds.has(id)) this._childElements.delete(id);
    }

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
        && previewKey(e._config) === previewKey(this._config)
        && modules.some(m => m.id === e._config.modules?.[e._selectedModuleIndex]?.id));
      const id = editor?._config.modules[editor._selectedModuleIndex]?.id ?? this._activeModuleId;
      const selected = modules.find(m => m.id === id) || modules[0];
      this._activeModuleId = selected?.id;
      this._activeTeam = selected?.team || this._config.team || 'Geral';
      this._activeCategory = this._getModuleCategory(selected);
    } else {
      // On dashboard: ALWAYS start at first module on fresh load!
      this._activeModuleId = null;
      this._loadSavedState(); // restores team/category only
    }

    this._renderCard();
  }

  _applyWrapperTheme(wrapper) {
    if (!wrapper) return;
    const appearance = this._config.appearance || 'ha';
    if (appearance === 'dark') {
      wrapper.style.background = '#0f172a';
      wrapper.style.color = '#ffffff';
      wrapper.style.setProperty('--primary-text-color', '#ffffff');
      wrapper.style.setProperty('--card-background-color', '#1e293b');
      wrapper.style.setProperty('--secondary-text-color', '#94a3b8');
      wrapper.style.setProperty('--divider-color', 'rgba(255,255,255,0.10)');
      wrapper.style.borderTop = '4px solid #38bdf8';
    } else if (appearance === 'light') {
      wrapper.style.background = '#ffffff';
      wrapper.style.color = '#0f172a';
      wrapper.style.setProperty('--primary-text-color', '#0f172a');
      wrapper.style.setProperty('--card-background-color', '#f8fafc');
      wrapper.style.setProperty('--secondary-text-color', '#64748b');
      wrapper.style.setProperty('--divider-color', '#e2e8f0');
      wrapper.style.borderTop = '4px solid #0284c7';
    } else { // 'ha'
      wrapper.style.background = 'var(--ha-card-background, var(--card-background-color, #ffffff))';
      wrapper.style.color = 'var(--primary-text-color, #0f172a)';
      wrapper.style.borderTop = '4px solid var(--primary-color, #03a9f4)';
    }
  }

  _getActiveTeamLogo(teamName) {
    if (!teamName || teamName === 'Geral') return null;

    const states = this._hass?.states || {};
    const cachedId = this._logoSensors.get(teamName);
    const cached = states[cachedId]?.attributes;
    if (cached?.team_logo && cached.team_logo !== 'N/A' && matchesTeamSensor(cachedId, cached, teamName)) {
      return cached.team_logo;
    }
    for (const [id, st] of Object.entries(states)) {
      if (!id.startsWith('sensor.')) continue;
      const attrs = st?.attributes || {};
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
    const layout = this._config.layout || 'tabs';
    applySkin(this, this._config);
    if (!modules.length || layout === 'stack') {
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

    if (layout === 'stack') {
      this.innerHTML = '';
      const stackWrapper = document.createElement('div');
      stackWrapper.className = 'soccer-live-stack-wrapper';
      stackWrapper.style.cssText = 'display:flex;flex-direction:column;gap:12px;';

      for (const mod of modules) {
        const modCard = this._createModuleElement(mod);
        if (modCard) stackWrapper.appendChild(modCard);
      }
      this.appendChild(stackWrapper);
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

// Remove any stray "Competições da Equipa" module
    const cleanModules = modules.filter(m => m.title !== 'Competições da Equipa');

    const groups = this._getGroupedModules(cleanModules);
    const teams = [...groups.keys()];
    if (!this._activeTeam || !groups.has(this._activeTeam)) {
      this._activeTeam = teams[0];
    }
    const teamModules = groups.get(this._activeTeam) || [];
    this._updateHeader(this._tabBar.parentElement);
    this._updateTabBar(cleanModules);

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

    const bgInactive = isDark ? '#1e293b' : (isLight ? '#ffffff' : 'var(--card-background-color, #ffffff)');
    const textInactive = isDark ? '#f8fafc' : (isLight ? '#0f172a' : 'var(--primary-text-color, #000000)');
    const borderInactive = isDark ? 'rgba(255,255,255,0.15)' : (isLight ? 'rgba(0,0,0,0.15)' : 'var(--divider-color, rgba(0,0,0,0.15))');

    const bgActive = isDark ? '#ffffff' : (isLight ? '#0f172a' : 'var(--primary-text-color, #000000)');
    const textActive = isDark ? '#0f172a' : (isLight ? '#ffffff' : 'var(--card-background-color, #ffffff)');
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
          this._activeCategory = this._getModuleCategory(curMod);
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
        textSpan.textContent = cat;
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
    const calendarMod = competition || activeMod;
    const calendar = this._schedule(calendarMod);
    // Keep access to the schedule even when only fixtures have been published.
    const categoryModules = configured.some(m => m.type === 'team') && !this._isPreviewCard()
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
    const slug = mod.league_slug || attrs.league_slug;
    const source = attrs.sensor_type === 'match_day' ? attrs :
      competitionSchedule(states,{...attrs,league_slug:slug},mod.matches_entity);
    if (source?.matches?.length && (!slug || !source.league_slug || slug === source.league_slug)) {
      return {source, matches:source.matches};
    }
  }

  _openCalendar(mod) {
    this._calendar?.close();
    const dialog = this._calendar = document.createElement('dialog');
    this._calendarModule = mod;
    dialog.setAttribute('aria-label',this._t('hub.calendar'));
    dialog.style.cssText = 'width:min(580px,94vw);max-height:90dvh;overflow-y:auto;border-radius:16px;border:1px solid var(--divider-color);padding:0;background:var(--card-background-color);color:var(--primary-text-color);overscroll-behavior:contain';
    dialog.onclose = () => {
      dialog.remove();
      if (this._calendar === dialog) this._calendar = this._calendarModule = null;
    };
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    this.appendChild(dialog);
    this._drawCalendar();
    dialog.showModal();
  }

  _drawCalendar() {
    const dialog = this._calendar;
    const mod = this._calendarModule;
    const view = this._schedule(mod);
    if (!view?.matches.length) return dialog.close();
    const config = {...this._config,...mod,my_team:mod.my_team || mod.team || this._config.team};
    render(html`<section><header style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;position:sticky;top:0;z-index:2;background:var(--card-background-color)">
      <strong>${this._t('hub.calendar')} · ${this._getModuleCategory(mod)}</strong>
      <button style="cursor:pointer;color:inherit;background:none;border:0;font-size:23px;width:36px;height:36px"
        type="button" aria-label=${this._t('generic.close')} @click=${()=>dialog.close()}>×</button></header>
      <soccer-live-rounds .schedule=${true} .config=${config} .hass=${this._hass} .view=${view}></soccer-live-rounds>
    </section>`,dialog);
  }

  _createModuleElement(mod) {
    const type = mod.type || 'team';
    const allowed = new Set(CARD_REGISTRY.map(c => c.value));
    const lang = resolveLang(this._hass, this._config);
    if (!allowed.has(type)) {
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

    const effectiveTeam = (mod.team && mod.team !== 'Geral') ? mod.team : ((this._config.team && this._config.team !== 'Geral') ? this._config.team : '');
    const effectiveCategory = mod.category || this._getModuleCategory(mod);
    const modConfig = {
      ...mod,
      team: effectiveTeam || mod.team,
      team_name: effectiveTeam || mod.team_name,
      my_team: effectiveTeam || mod.my_team,
      highlight_team: mod.highlight_team || effectiveTeam,
      category: effectiveCategory,
      competition: effectiveCategory,
      skin: this._config.skin,
      appearance: this._config.appearance || 'ha',
      palette: this._config.palette || 'blue',
      language: this._config.language,
      entity: resolvedEntity,
      card_type: type,
    };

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
    const lang = resolveLang(this._hass, this._config);
    el.textContent = t('ui.open_editor_to_configure', lang);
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
    const lang = resolveLang(hass, {});
    const defaultTitle = lang === 'pt' ? 'Desporto' : 'Sports';
    return {
      type: 'custom:soccer-live-hub',
      title: defaultTitle,
      subtitle: 'Soccer Live Hub',
      layout: 'tabs',
      appearance: 'ha',
      modules: suggestedModules(hass?.states)
    };
  }
}

if (!customElements.get('soccer-live-hub')) {
  customElements.define('soccer-live-hub', SoccerLiveCard);
}
if (!customElements.get('soccer-live-card')) {
  customElements.define('soccer-live-card', class extends SoccerLiveCard {});
}
if (!customElements.get('soccer-live-card-editor')) {
  customElements.define('soccer-live-card-editor', class extends SoccerLiveCardEditor {});
}
