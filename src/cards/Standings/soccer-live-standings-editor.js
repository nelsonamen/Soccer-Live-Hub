import { LitElement, html } from 'lit';
import { t, resolveLang } from '../../i18n.js';
import { editorStyles, renderLanguageControl, soccerEntityIds } from '../editor-helper.js';
import { renderSkinControls } from '../skin-editor.js';
import { formatGroupLabel } from '../shared-localization.js';

class SoccerLiveStandingsEditor extends LitElement {
  static get properties() {
    return {
      _config: { type: Object },
      hass: { type: Object },
      entities: { type: Array },
      groups: { type: Array },
    };
  }

  constructor() {
    super();
    this.entities = [];
    this.groups = [];
  }

  static get styles() { return editorStyles; }

  setConfig(config) {
    if (!config) throw new Error('Invalid configuration');
    const {style,tree_show_playoffs,...options} = config;
    this._config = options;
  }

  _t(key) { return t(key, resolveLang(this.hass, this._config)); }


  get config() { return this._config; }

  updated(changedProperties) {
    if (changedProperties.has('hass')) {
      this._fetchEntities();
    }
    if ((changedProperties.has('_config') || changedProperties.has('hass')) && this._config && this._config.entity) {
      this._fetchGroups();
    }
  }

  _fireConfigChanged(newConfig) {
    this._config = newConfig;
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: newConfig },
      bubbles: true,
      composed: true,
    }));
    this.requestUpdate();
  }

  _entityChanged(ev) {
    if (!this._config) return;
    const value = ev.target.value;
    if (value === this._config.entity) return;
    const nextConfig = { ...this._config, entity: value };

    delete nextConfig.matches_entity;
    delete nextConfig.groups_entity;
    delete nextConfig.rounds_entity;
    delete nextConfig.selected_group;
    delete nextConfig.league_slug;
    this._fireConfigChanged(nextConfig);
  }

  _groupChanged(ev) {
    if (!this._config) return;
    const value = ev.target.value;
    if (value === this._config.selected_group) return;
    this._fireConfigChanged({ ...this._config, selected_group: value });
  }

  _switchChanged(ev) {
    if (!this._config) return;
    const target = ev.target;
    if (!target.dataset || !target.dataset.configValue) return;
    const key = target.dataset.configValue;
    const value = target.checked;
    if (this._config[key] === value) return;
    this._fireConfigChanged({ ...this._config, [key]: value });
  }

  _selectChanged(ev) {
    if (!this._config) return;
    const target = ev.target;
    if (!target.dataset || !target.dataset.configValue) return;
    const key = target.dataset.configValue;
    const value = target.value;
    if (this._config[key] === value) return;
    this._fireConfigChanged({ ...this._config, [key]: value });
  }

  _numberChanged(ev) {
    if (!this._config) return;
    const target = ev.target;
    if (!target.dataset || !target.dataset.configValue) return;
    const key = target.dataset.configValue;
    const value = parseInt(target.value, 10);
    if (isNaN(value)) return;
    if (this._config[key] === value) return;
    this._fireConfigChanged({ ...this._config, [key]: value });
  }

  _fetchEntities() {
    if (!this.hass) return;
    this.entities = soccerEntityIds(this.hass, {
      sensorTypes: ['standings','match_day','bracket','cup'],
      includes: ['standings', 'classifica', 'classificação', 'tabela', 'liga', 'league', 'todos', 'todas'],
      excludes: ['melhores_marcadores', 'scorers', 'top_scorers', 'noticias', 'news'],
    });
  }

  _fetchGroups() {
    const entityId = this._config && this._config.entity;
    if (!this.hass || !entityId) {
      this.groups = [];
      return;
    }
    const stateObj = this.hass.states[entityId];
    if (stateObj && stateObj.attributes && stateObj.attributes.standings_groups) {
      this.groups = stateObj.attributes.standings_groups.map(g => g.name);
    } else {
      this.groups = [];
    }
  }

  render() {
    if (!this._config || !this.hass) return html``;
    const currentEntity = this._config.entity || '';
    const entityInList = currentEntity && this.entities.includes(currentEntity);

    return html`
      <div class="card-config">
        <h3>${this._t("editor.sensor")}</h3>
        <div>
          <label class="field-label">${this._t('editor.entity')}</label>
          <select @change=${this._entityChanged}>
            ${!entityInList ? html`<option value="${currentEntity}" selected>${currentEntity || this._t('editor.select')}</option>` : ''}
            ${this.entities.map(e => html`
              <option value="${e}" ?selected=${e === currentEntity}>${e}</option>
            `)}
          </select>
        </div>

        <h3>${this._t("editor.settings")}</h3>
        <div>
          <label class="field-label">${this._t('editor.matches_entity')}</label>
          <select data-config-value="matches_entity" @change=${this._selectChanged}>
            <option value="" .selected=${!this._config.matches_entity}>${this._t('hub.auto')}</option>
            ${this.entities.filter(id=>this.hass.states[id]?.attributes?.sensor_type!=='standings').map(id=>
              html`<option value=${id} .selected=${id===this._config.matches_entity}>${id}</option>`)}
          </select>
        </div>
        <div class="option"><label>${this._t('hub.highlight')}</label>
          <ha-switch .checked=${this._config.highlight !== false} data-config-value="highlight" @change=${this._switchChanged}></ha-switch>
        </div>
        <div class="option"><label>${this._t('hub.form')}</label>
          <ha-switch .checked=${this._config.show_form !== false} data-config-value="show_form" @change=${this._switchChanged}></ha-switch>
        </div>
        <div ?hidden=${this.groups.length < 2}>
          <label class="field-label">${this._t('editor.standings_group')}</label>
          <select @change=${this._groupChanged}>
            <option value="" ?selected=${!this._config.selected_group}>— ${this._t('editor.all_groups')} —</option>
            ${this.groups.map(g => html`
              <option value="${g}" ?selected=${g === this._config.selected_group}>${formatGroupLabel(g, (k, vars) => this._t(k, vars), this.groups.length)}</option>
            `)}
          </select>
        </div>

        <div>
          <label class="field-label">${this._t('editor.max_teams')}</label>
          <input type="number" min="1" max="50"
            .value=${this._config.max_teams_visible || 10}
            data-config-value="max_teams_visible" @change=${this._numberChanged} />
        </div>
        <div class="option">
          <label>${this._t('editor.show_season_totals')}</label>
          <ha-switch .checked=${this._config.show_stats !== false}
            data-config-value="show_stats" @change=${this._switchChanged}></ha-switch>
        </div>
        <div class="option">
          <label>${this._t('editor.show_goals_per_team')}</label>
          <ha-switch .checked=${this._config.show_goals_for === true}
            data-config-value="show_goals_for" @change=${this._switchChanged}></ha-switch>
        </div>

        <div class="option">
          <label>${this._t('editor.compact')}</label>
          <ha-switch .checked=${this._config.compact_mode === true}
            data-config-value="compact_mode" @change=${this._switchChanged}></ha-switch>
        </div>

        ${this._config.compact_mode ? html`
          <div>
            <label class="field-label">${this._t('editor.top_n_teams')}</label>
            <input type="number" min="1" max="20"
              .value=${this._config.compact_top || 5}
              data-config-value="compact_top" @change=${this._numberChanged} />
          </div>
          <div>
            <label class="field-label">${this._t('editor.bottom_n_teams')}</label>
            <input type="number" min="1" max="10"
              .value=${this._config.compact_bottom || 3}
              data-config-value="compact_bottom" @change=${this._numberChanged} />
          </div>
        ` : ''}
        ${renderSkinControls(this, this._config, (k) => (this._t ? this._t(k) : k))}
      </div>
    `;
  }
}

if (!customElements.get('soccer-live-standings-editor')) {
  customElements.define('soccer-live-standings-editor', SoccerLiveStandingsEditor);
}
