import { LitElement, html } from 'lit';
import { editorStyles, renderLanguageControl, soccerEntityIds } from '../editor-helper.js';
import { t, resolveLang } from '../../i18n.js';
import { renderSkinControls } from '../skin-editor.js';

class SoccerLiveBracketEditor extends LitElement {
  static get properties() {
    return {
      _config: { type: Object },
      hass: { type: Object },
      entities: { type: Array },
      standingsEntities: { type: Array },
      matchesEntities: { type: Array },
    };
  }

  constructor() {
    super();
    this.entities = [];
    this.standingsEntities = [];
    this.matchesEntities = [];
  }

  static get styles() { return editorStyles; }

  setConfig(config) {
    if (!config) throw new Error('Invalid configuration');
    this._config = { ...config };
  }

  _t(key) { return t(key, resolveLang(this.hass, this._config)); }

  get config() { return this._config; }

  updated(changedProperties) {
    if (changedProperties.has('hass')) this._fetchEntities();
  }

  _fireConfigChanged(newConfig) {
    this._config = newConfig;
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: newConfig }, bubbles: true, composed: true,
    }));
    this.requestUpdate();
  }

  _entityChanged(ev) {
    if (!this._config) return;
    const value = ev.target.value;
    if (value === this._config.entity) return;
    this._fireConfigChanged({ ...this._config, entity: value });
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
    if (value === '') {
      const cfg = { ...this._config };
      delete cfg[key];
      this._fireConfigChanged(cfg);
    } else {
      this._fireConfigChanged({ ...this._config, [key]: value });
    }
  }

  _textChanged(ev) {
    if (!this._config) return;
    const target = ev.target;
    const key = target.dataset.configValue;
    const value = target.value;
    if (this._config[key] === value) return;
    if (value === '') {
      const cfg = { ...this._config };
      delete cfg[key];
      this._fireConfigChanged(cfg);
    } else {
      this._fireConfigChanged({ ...this._config, [key]: value });
    }
  }

  _fetchEntities() {
    if (!this.hass) return;
    // Match by sensor_type too (language-independent), so localized entity_ids
    // still appear in the dropdowns (#28), and allow competition/cup fixture
    // sensors (e.g. Taça de Portugal) to be selected directly in Bracket.
    this.entities = soccerEntityIds(this.hass, {
      sensorTypes: ['bracket', 'match_day', 'team_matches', 'team_matches_mixed', 'all_matches_today', 'cup', 'knockout', 'competition_matches', 'league_matches'],
      includes: [
        'soccerlive_bracket', 'soccer_live_bracket', 'quadro_eliminatorio',
        'soccerlive_all', 'soccer_live_all', 'todos_os_jogos',
        'taca', 'taça', 'cup', 'copa', 'coppa', 'pokal', 'beker', 'coupe',
      ],
      excludes: ['standings', 'classificacao', 'classificação', 'melhores_marcadores', 'scorers', 'top_scorers', 'noticias', 'news'],
    });
    this.standingsEntities = soccerEntityIds(this.hass, {
      sensorTypes: ['standings'], includes: ['soccerlive_standings', 'soccer_live_standings'],
    });
    this.matchesEntities = soccerEntityIds(this.hass, {
      sensorTypes: ['match_day', 'team_matches', 'team_matches_mixed', 'all_matches_today', 'cup', 'knockout', 'competition_matches', 'league_matches'],
      includes: ['soccerlive_all', 'soccer_live_all', 'todos_os_jogos'],
    });
  }

  render() {
    if (!this._config || !this.hass) return html``;
    const cur = this._config.entity || '';
    const inList = cur && this.entities.includes(cur);
    const curAttrs = cur ? this.hass?.states?.[cur]?.attributes : null;
    const curMatches = Array.isArray(curAttrs?.matches) ? curAttrs.matches : [];
    const curComps = [...new Set(curMatches.map(m => m?.league_name || m?.competition_name).filter(v => v && v !== 'N/A'))].sort();
    const showCompFilter = Boolean(curAttrs?.sensor_type === 'team_matches_mixed' || curComps.length > 1 || this._config.filter_competition);
    return html`
      <div class="card-config">
        <h3>${this._t("editor.sensor")}</h3>
        <div>
          <label class="field-label">${this._t('editor.entity')}</label>
          <select @change=${this._entityChanged}>
            ${!inList ? html`<option value="${cur}" selected>${cur || this._t('editor.select')}</option>` : ''}
            ${this.entities.map(e => html`<option value="${e}" ?selected=${e === cur}>${e}</option>`)}
          </select>
          <div class="hint" style="margin-top: 4px;">${this._t('editor.hint_bracket_competitions')}</div>
        </div>
        ${showCompFilter ? html`
          <div>
            <label class="field-label">${this._t('editor.competition_filter')}</label>
            <select data-config-value="filter_competition" @change=${this._selectChanged}>
              <option value="" ?selected=${!this._config.filter_competition}>${this._t('filter.all')}</option>
              ${curComps.map(c => html`<option value="${c}" ?selected=${this._config.filter_competition === c}>${c}</option>`)}
            </select>
          </div>
        ` : ''}

        <h3>${this._t("editor.settings")}</h3>
        <div>
          <label class="field-label">${this._t('editor.style')}</label>
          <select data-config-value="style" @change=${this._selectChanged}>
            <option value="list" ?selected=${this._config.style !== 'tree'}>${this._t('editor.style_list')}</option>
            <option value="tree" ?selected=${this._config.style === 'tree'}>${this._t('editor.style_tree')}</option>
          </select>
        </div>
        <div class="option">
          <label>${this._t('editor.bracket_show_next_match')}</label>
          <ha-switch
            .checked=${this._config.show_next_match !== false}
            data-config-value="show_next_match"
            @change=${this._switchChanged}
          ></ha-switch>
        </div>
        ${this._config.style !== 'tree' ? html`
          <div class="option">
            <label>${this._t('editor.bracket_compact')}</label>
            <ha-switch
              .checked=${this._config.compact === true}
              data-config-value="compact"
              @change=${this._switchChanged}
            ></ha-switch>
          </div>
        ` : ''}
        ${this._config.style === 'tree' ? html`
          <div class="option">
            <label>${this._t('editor.tree_playoffs')}</label>
            <ha-switch
              .checked=${this._config.tree_show_playoffs === true}
              data-config-value="tree_show_playoffs"
              @change=${this._switchChanged}
            ></ha-switch>
          </div>
        ` : ''}
        <div>
          <label class="field-label">${this._t('editor.my_team')}</label>
          <input type="text"
            data-config-value="my_team"
            .value=${this._config.my_team || ''}
            placeholder="${this._config.team || this._t('editor.my_team_hint')}"
            @change=${this._textChanged}
          >
        </div>
        <div>
          <label class="field-label">${this._t('editor.groups_entity')}</label>
          <select data-config-value="groups_entity" @change=${this._selectChanged}>
            <option value="" ?selected=${!this._config.groups_entity}>— ${this._t('generic.none') || 'Nenhum'} —</option>
            ${this.standingsEntities.map(e => html`<option value="${e}" ?selected=${e === this._config.groups_entity}>${e}</option>`)}
          </select>
          <div class="hint" style="margin-top:4px">${this._t('editor.hint_groups_entity')}</div>
        </div>
        <div>
          <label class="field-label">${this._t('editor.matches_entity')}</label>
          <select data-config-value="matches_entity" @change=${this._selectChanged}>
            <option value="" ?selected=${!this._config.matches_entity}>— ${this._t('generic.none') || 'Nenhum'} —</option>
            ${this.matchesEntities.map(e => html`<option value="${e}" ?selected=${e === this._config.matches_entity}>${e}</option>`)}
          </select>
          <div class="hint" style="margin-top:4px">${this._t('editor.hint_matches_entity')}</div>
        </div>

        ${renderSkinControls(this, this._config, (k) => (this._t ? this._t(k) : k))}
      </div>
    `;
  }
}

if (!customElements.get('soccer-live-bracket-editor')) {
  customElements.define('soccer-live-bracket-editor', SoccerLiveBracketEditor);
}
