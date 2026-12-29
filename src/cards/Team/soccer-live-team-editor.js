import { LitElement, html, css } from 'lit';
import { editorStyles, soccerEntityIds } from '../editor-helper.js';
import { t, resolveLang } from '../../i18n.js';
import { matchCount } from '../shared-modules.js';
import { displayCompetitionName } from '../shared-competition.js';
import { nextRadioIndex } from '../../skin-config.js';

class SoccerLiveTeamCardEditor extends LitElement {
  static get properties() {
    return {
      _config: { type: Object },
      hass: { type: Object },
      entities: { type: Array },
    };
  }

  constructor() {
    super();
    this.entities = [];
  }

  static get styles() {
    return [editorStyles, css`
      .tri {
        display: inline-flex; border: 1px solid var(--divider-color, rgba(127,127,127,0.3));
        border-radius: 8px; overflow: hidden; flex-shrink: 0;
      }
      .tri button {
        border: 0; border-right: 1px solid var(--divider-color, rgba(127,127,127,0.3));
        padding: 6px 10px; font-size: 12px; cursor: pointer;
        background: transparent; color: var(--primary-text-color);
      }
      .quantity {display:grid;gap:6px;margin:12px 0}.tri button{flex:1;min-height:34px}.tri button:last-child { border-right: 0; }
      .tri button.sel { background: var(--primary-color, #3b82f6); color: #fff; }
    `];
  }

  setConfig(config) {
    if (!config) throw new Error('Invalid configuration');
    const cleaned = { ...config };
    if (cleaned.entity && (cleaned.entity.startsWith('sensor.sun_') || cleaned.entity.startsWith('sensor.time') || cleaned.entity.startsWith('sensor.date'))) {
      delete cleaned.entity;
    }
    this._config = cleaned;
  }

  get config() { return this._config; }

  updated(changedProperties) {
    if (changedProperties.has('hass')) this._fetchEntities();
  }

  _t(key) { return t(key, resolveLang(this.hass, this._config)); }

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
    const {league_slug, ...config} = this._config;
    this._fireConfigChanged({ ...config, entity: value });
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

  _quantity(key, label) {
    const value = matchCount(this._config, key);
    return html`<div class="quantity">
      <label>${this._t(label)}</label>
      <div class="tri" role="radiogroup" aria-label=${this._t(label)} @keydown=${this._triKeydown}>
        ${[0,1,2,3,4,5].map(n => html`<button type="button" class=${value === n ? 'sel' : ''}
          role="radio" aria-checked=${value === n} tabindex=${value === n ? 0 : -1}
          @click=${() => this._fireConfigChanged({...this._config, [key + '_count']: n})}>${n}</button>`)}
      </div>
    </div>`;
  }

  _selectChanged(ev) {
    if (!this._config) return;
    const target = ev.target;
    if (!target.dataset || !target.dataset.configValue) return;
    const key = target.dataset.configValue;
    const value = target.value;
    if (this._config[key] === value) return;
    this._fireConfigChanged({...this._config, [key]:value, all_competitions: !value});
  }

  _triKeydown(ev) {
    const btns = [...ev.currentTarget.querySelectorAll('button')];
    const cur = btns.indexOf(ev.target);
    const idx = nextRadioIndex(cur, btns.length, ev.key);
    if (idx === cur) return;
    ev.preventDefault();
    btns[idx].focus();
    btns[idx].click();
  }

  _fetchEntities() {
    if (!this.hass) return;
    this.entities = soccerEntityIds(this.hass, {
      sensorTypes: ['team_match', 'team_matches_mixed', 'team_matches', 'match_day', 'all_matches_today', 'cup', 'competition_matches', 'league_matches'],
      includes: ['soccerlive_next', 'soccer_live_next', 'soccerlive_all', 'soccer_live_all', 'proximo', 'todos'],
      excludes: ['standings', 'classificacao', 'classificação', 'melhores_marcadores', 'scorers', 'top_scorers', 'quadro_eliminatorio', 'bracket', 'noticias', 'news', 'last', 'ultimo', 'último'],
    });
  }

  render() {
    if (!this._config || !this.hass) return html``;
    const currentEntity = this._config.entity || '';
    const entityInList = currentEntity && this.entities.includes(currentEntity);
    const attrs = this.hass.states?.[currentEntity]?.attributes;
    const competitions = attrs?.competitions || [];
    const slug = this._config.league_slug;
    const disabled = slug && attrs?.selected_competitions?.length && !attrs.selected_competitions.includes(slug);
    const lang = resolveLang(this.hass, this._config);
    return html`
      <div class="card-config">
        <h3>${this._t('editor.sensor')}</h3>
        <div>
          <label class="field-label">${this._t('editor.entity')}</label>
          <select @change=${this._entityChanged}>
            ${!entityInList ? html`<option value="${currentEntity}" selected>${currentEntity || this._t('editor.select')}</option>` : ''}
            ${this.entities.map(e => html`
              <option value="${e}" ?selected=${e === currentEntity}>${e}</option>
            `)}
          </select>
        </div>

        ${competitions.length || disabled ? html`<label class="field-label">${this._t('editor.module_category')}
          <select data-config-value="league_slug" @change=${this._selectChanged}>
            ${disabled ? html`<option value=${slug} disabled selected>${this._config.category || slug} · ${this._t('editor.competition_disabled')}</option>` : ''}
            <option value="" .selected=${!this._config.league_slug}>${this._t('hub.all_competitions')}</option>
            ${competitions.map(c => html`<option value=${c.slug} .selected=${c.slug === this._config.league_slug}>${displayCompetitionName(c.name, lang)}</option>`)}
          </select></label>` : ''}
        ${this._quantity('previous', 'team.previous_matches')}
        ${this._quantity('upcoming', 'team.upcoming_matches')}
        <h3>${this._t('editor.section_display')}</h3>
        <div class="option">
          <label>${this._t('editor.hide_broadcasts')}</label>
          <ha-switch .checked=${this._config.hide_broadcasts === true} data-config-value="hide_broadcasts" @change=${this._switchChanged}></ha-switch>
        </div>
      </div>
    `;
  }
}

if (!customElements.get('soccer-live-team-editor')) {
  customElements.define('soccer-live-team-editor', SoccerLiveTeamCardEditor);
}
