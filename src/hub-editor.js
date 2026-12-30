import {LitElement, html, css, nothing} from 'lit';
import {repeat} from 'lit/directives/repeat.js';
import {t,resolveLang} from './i18n.js';
import {displayCompetitionName} from './cards/shared-competition.js';
import {formatGroupLabel} from './cards/shared-localization.js';
import {HubDirectory, hexColor, orderedCompetitions, setPreference, sources, teamConfig} from './cards/shared-hub.js';

export const activeEditors = new Set();
export function previewContext(node) {
  let preview = node.preview === true;
  for (let el=node; el; el=el.parentElement || el.getRootNode()?.host) {
    if (el.localName === 'hui-dialog-edit-card') return el;
    if (el.localName === 'hui-card-preview' || el.classList?.contains('element-preview')) preview = true;
  }
  return preview || activeEditors.has(node) ? document : null;
}

export function previewKey(config = {}) {
  return config.card_id || JSON.stringify([config.title,config.teams?.map(t=>t.id)]);
}

const paths = {
  expand:'M6 9l6 6 6-6', up:'M5 11l7-7 7 7M12 4v16', down:'M5 13l7 7 7-7M12 4v16',
  remove:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  settings:'M3 6h4m4 0h10M3 18h10m4 0h4M7 3h4v6H7zM13 15h4v6h-4z',
  add:'M12 5v14M5 12h14', teams:'M15 20v-1a6 6 0 00-12 0v1M9 3a4 4 0 100 8 4 4 0 100-8M16 4a3 3 0 010 6m2 4a5 5 0 013 5',
};
const icon = name => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${paths[name]} /></svg>`;
const badge = logo => logo ? html`<img src=${logo} alt="" @error=${e=>e.target.hidden=true} @load=${e=>e.target.hidden=false}>` : icon('teams');
function moved(list,index,delta) {
  const next = list.slice();
  next.splice(index+delta,0,next.splice(index,1)[0]);
  return next;
}

export class SoccerLiveCardEditor extends LitElement {
  static properties = {general:{state:true},active:{state:true},tab:{state:true},adding:{state:true},invalid:{state:true}};
  constructor() {
    super();
    this.directory = new HubDirectory();
    this._input = {};
    this.tab = 'team';
  }

  connectedCallback() { super.connectedCallback(); activeEditors.add(this); }
  disconnectedCallback() { activeEditors.delete(this); super.disconnectedCallback(); }

  set hass(value) {
    const lang = this.lang;
    this._hass = value;
    if (this.directory.update(value) || lang !== this.lang) this.refresh();
  }
  get hass() { return this._hass; }
  get lang() { return resolveLang(this._hass,this._input); }
  _t(key,vars) { return t(key,this.lang,vars); }

  setConfig(config) {
    this._input = config || {};
    this.refresh();
  }

  refresh() {
    this._config = teamConfig(this._input,this.directory);
    if (!this._config.modules && this._config.teams.length && !this._input.teams) {
      this._input = this._config;
    }
    if (!this.directory.teams.has(this.active) || !this._config.teams.some(p=>p.id===this.active)) this.active = null;
    this.requestUpdate();
  }

  emit(patch) {
    const config = {...this._config,...patch};
    const type = config.type || 'custom:soccer-live-hub';
    config.type = type.startsWith('custom:') ? type : 'custom:'+type;
    // Only prune confirmed removals when the user explicitly saves an edit.
    if (this.directory.status === 'ready' && this.directory.roster) {
      config.teams = config.teams.filter(p=>this.directory.roster.has(p.id)).map(pref=>{
        const team = this.directory.teams.get(pref.id);
        if (!team) return pref;
        const updated = {...pref};
        if (pref.competitions) updated.competitions = pref.competitions.filter(slug=>team.competitions.has(slug));
        if (pref.overrides) {
          updated.overrides = Object.fromEntries(Object.entries(pref.overrides).filter(([slug])=>team.competitions.has(slug)));
          if (!Object.keys(updated.overrides).length) delete updated.overrides;
        }
        return updated;
      });
    }
    this._input = this._config = config;
    this.requestUpdate();
    this.dispatchEvent(new CustomEvent('config-changed',{detail:{config},bubbles:true,composed:true}));
  }

  focusPreview(slug) {
    this.previewSlug = slug;
    window.dispatchEvent(new CustomEvent('soccer-live-hub-preview',{detail:{editor:this}}));
  }

  previewModule(modules) {
    const list = modules.filter(m=>m.team_id === this.active);
    const type = this.tab === 'competitions' ? 'team' : this.tab;
    return list.find(m=>m.league_slug === this.previewSlug && m.type === type)
      || list.find(m=>m.league_slug === this.previewSlug) || list.find(m=>m.type === type) || list[0];
  }

  change(pref, key, value) {
    this.replace(setPreference(pref,key,value));
  }

  replace(next) {
    this.emit({teams:this._config.teams.map(t=>t.id===next.id ? next : t)});
  }

  toggle(key,label,checked,change) {
    return html`<label class="line"><span>${this._t(label)}</span>
      <input type="checkbox" role="switch" data-key=${key} .checked=${checked} @change=${e=>change(e.target.checked)}>
    </label>`;
  }

  generalPanel() {
    const c=this._config;
    const mode=c.top_line || 'theme';
    const color=hexColor(c.top_line_color);
    const updateColor = e=>{
      const value=hexColor(e.target.value);
      this.invalid=!value;
      if (value) this.emit({top_line_color:value});
    };
    return html`<div class="fields">
      <label>${this._t('editor.card_title')}<input type="text" name="title" .value=${c.title || ''}
        @input=${e=>this.emit({title:e.target.value})}></label>
      <label>${this._t('editor.card_subtitle')}<input type="text" name="subtitle" .value=${c.subtitle || ''}
        @input=${e=>this.emit({subtitle:e.target.value})}></label>
      <label>${this._t('skin.appearance')}<select name="appearance" @change=${e=>this.emit({appearance:e.target.value})}>
        ${['ha','light','dark'].map(v=>html`<option value=${v} .selected=${c.appearance===v}>${this._t('skin.appearance_'+v)}</option>`)}
      </select></label>
      <label>${this._t('editor.top_line')}<select name="top_line" @change=${e=>{
        this.invalid=false;
        const mode=e.target.value;
        this.emit(mode==='custom' && !color ? {top_line:mode,top_line_color:'#0284C7'} : {top_line:mode});
      }}>
        ${['theme','team','custom','none'].map(v=>html`<option value=${v} .selected=${mode===v}>${this._t('editor.line_'+v)}</option>`)}
      </select></label>
      ${mode==='custom' ? html`<div class="wide">
        <div class="color"><input type="color" aria-label=${this._t('editor.line_custom')} .value=${color || '#0284C7'} @input=${updateColor}>
        <input type="text" name="hex" aria-label="HEX" placeholder="#0284C7" maxlength="7" spellcheck="false"
          aria-invalid=${String(!!this.invalid)} .value=${color} @input=${updateColor}></div>
        ${this.invalid ? html`<small role="alert">${this._t('editor.invalid_color')}</small>` : nothing}
      </div>` : nothing}
      <div class="wide">${this.toggle('show_tab_logos','editor.tab_logos',c.show_tab_logos!==false,v=>this.emit({show_tab_logos:v}))}</div>
    </div>`;
  }

  arrows(items,index,name,change) {
    return [-1,1].map(delta=>{
      const direction=delta<0?'up':'down';
      const text=this._t('editor.'+direction,{name});
      return html`<button type="button" class="action" data-move=${direction} aria-label=${text} title=${text}
        ?disabled=${!items[index+delta]} @click=${()=>change(moved(items,index,delta))}>${icon(direction)}</button>`;
    });
  }

  teamRow(pref, index, list) {
    const team=this.directory.teams.get(pref.id);
    const open=this.active===pref.id;
    const count=team.competitions.size;
    const remove=this._t('editor.remove_team',{name:team.name});
    return html`<section class="team" data-team=${team.id} ?data-open=${open}>
      <div class="row">
        <button type="button" class="summary" aria-expanded=${String(open)} @click=${()=>{
          this.active=open ? null : team.id;
          this.tab='team';
          if(!open)this.focusPreview();
        }}>
          ${badge(team.logo)}<span>${team.name}<small>${this._t(count===1?'editor.one_competition':'editor.competition_count',{count})}</small></span>
          ${icon('expand')}
        </button>
        <div class="actions">
          ${this.arrows(list,index,team.name,teams=>{
            const queue=teams.slice();
            this.emit({teams:this._config.teams.map(p=>list.includes(p)?queue.shift():p)});
          })}
          <button type="button" class="action remove" title=${remove} aria-label=${remove} @click=${()=>{
            if(open)this.active=null;
            this.emit({teams:this._config.teams.filter(t=>t.id!==team.id)});
          }}>${icon('remove')}</button>
        </div>
      </div>
      ${open?this.panel(pref,team):nothing}
    </section>`;
  }

  panel(pref,team) {
    const toggle=(key,label,initial=true)=>this.toggle(key,label,pref[key]??initial,v=>this.change(pref,key,v));
    const competitions=orderedCompetitions(team,pref);
    const title=c=>displayCompetitionName(c.name || c.slug,this.lang);
    const tabs=[['team','card.team'],['standings','card.standings'],['competitions','editor.competitions']];
    return html`<div class="panel">
      <div class="tabs">${tabs.map(([key,label])=>html`<button type="button" data-tab=${key}
        aria-pressed=${String(this.tab===key)} @click=${()=>{this.tab=key;this.focusPreview()}}>${this._t(label)}</button>`)}</div>
      ${this.tab==='team'?html`
        ${toggle('show_matches','editor.show_matches')}
        ${pref.show_matches===false ? nothing : html`
          ${['previous','upcoming'].map(dir=>html`<label class="line">${this._t('team.'+dir+'_matches')}
            <select data-key=${dir+'_count'} @change=${e=>this.change(pref,dir+'_count',Number(e.target.value))}>
              ${[0,1,2,3,4,5].map(n=>html`<option .selected=${(pref[dir+'_count']??5)===n} value=${n}>${n}</option>`)}
            </select></label>`)}
          ${toggle('hide_broadcasts','editor.hide_broadcasts',false)}`}
      `:this.tab==='standings'?html`
        ${toggle('highlight','hub.highlight')}
        ${toggle('show_form','hub.form')}
        ${toggle('show_goals_for','editor.show_goals_per_team',false)}
        ${competitions.map(c=>{
          const groups=sources(this.directory,team,c).table?.groups || [];
          if(groups.length<2)return nothing;
          const selected=pref.overrides?.[c.slug]?.selected_group ?? pref.selected_group;
          const value=groups.includes(selected) ? selected : '';
          return html`<label class="line">${title(c)} · ${this._t('editor.standings_group')}
            <select .value=${value} @change=${e=>{
              this.replace({...pref,overrides:{...pref.overrides,[c.slug]:{...pref.overrides?.[c.slug],selected_group:e.target.value}}});
              this.focusPreview(c.slug);
            }}>
              <option value="" ?selected=${!value}>${this._t('editor.all_groups')}</option>
              ${groups.map(g=>html`<option value=${g} .selected=${g===value}>${formatGroupLabel(g,(k,v)=>this._t(k,v),groups.length)}</option>`)}
            </select></label>`;
        })}
      `:html`
        ${!competitions.length?html`<small>${this._t('editor.no_competitions')}</small>`:nothing}
        ${repeat(competitions,c=>c.slug,(c,i)=>{
          const {calendar,table}=sources(this.directory,team,c);
          return html`<div class="row competition" data-slug=${c.slug}>
            <button type="button" class="summary" @click=${()=>this.focusPreview(c.slug)}>
              ${badge(calendar?.logo || table?.logo)}<span>${title(c)}</span></button>
            <div class="actions">${this.arrows(competitions,i,title(c),order=>{
              this.replace({...pref,competitions:order.map(item=>item.slug)});
              this.focusPreview(c.slug);
            })}</div>
          </div>`;
        })}
      `}
      ${Object.values(pref.overrides || {}).some(opts=>Object.keys(opts).some(k=>['previous_count','upcoming_count','hide_broadcasts','highlight','show_form','show_goals_for'].includes(k)))?
        html`<small class="note">${this._t('editor.overrides')}</small>`:nothing}
    </div>`;
  }

  render() {
    if (!this._config) return nothing;
    const dir=this.directory;
    const list=this._config.teams.filter(p=>dir.teams.has(p.id));
    const choices=[...dir.teams.values()].filter(team=>!list.some(t=>t.id===team.id));
    return html`
      <section>
        <button type="button" class="summary general" aria-expanded=${String(!!this.general)} @click=${()=>this.general=!this.general}>
          ${icon('settings')}<span>${this._t('editor.general')}</span>${icon('expand')}
        </button>
        ${this.general?this.generalPanel():nothing}
      </section>
      <h3>${icon('teams')} ${this._t('editor.teams')}</h3>
      <small role="status" data-status=${dir.status}>${this._t('editor.sync_'+dir.status)}</small>
      ${repeat(list,p=>p.id,(p,i)=>this.teamRow(p,i,list))}
      ${!list.length && dir.status==='ready'?html`<p>${this._t(dir.teams.size?'editor.pick_team':'editor.no_teams')}</p>`:nothing}
      <button type="button" class="add" ?disabled=${!choices.length || dir.status==='offline'} aria-expanded=${String(!!this.adding)}
        @click=${()=>this.adding=!this.adding}>${icon('add')}${this._t('editor.add_team')}</button>
      ${this.adding && choices.length && dir.status!=='offline'?html`<section class="choices">
        ${choices.map(team=>html`<button type="button" data-add=${team.id} @click=${()=>{
          this.adding=false;
          if (!this._config.teams.some(p=>p.id===team.id)) this.emit({teams:[...this._config.teams,{id:team.id}]});
        }}>${badge(team.logo)}${team.name}</button>`)}
      </section>`:nothing}
    `;
  }

  static styles = css`
    :host{display:block;color:var(--primary-text-color,#202124);--accent:var(--primary-color,#007fac);--edge:var(--divider-color,#80808047);font-size:14px;line-height:1.4}
    *{box-sizing:border-box;min-width:0}
    section{margin:8px 0;border-radius:13px;border:1px solid var(--edge);background:var(--card-background-color,transparent);container-type:inline-size}
    section[data-open]{border-color:var(--accent)}
    button,input,select{font:inherit;color:inherit}
    button{cursor:pointer;display:flex;align-items:center;justify-content:center;min-height:38px;gap:8px;background:transparent;border:none;border-radius:8px;padding:6px;overflow-wrap:anywhere}
    button:disabled{opacity:.35;cursor:default}
    button:enabled:hover{background:color-mix(in srgb,var(--accent) 10%,transparent)}
    :focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
    svg{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    img{width:26px;height:26px;object-fit:contain;flex:none}
    .row,.actions,.line,.color,h3{display:flex;align-items:center;gap:6px}
    .row{padding:4px 8px;gap:0}
    .summary{flex:1;justify-content:flex-start;text-align:left;font-weight:600;gap:10px;padding:8px}
    .summary span{flex:1}
    .summary[aria-expanded=true] svg:last-child{transform:rotate(180deg)}
    .general{width:100%;padding:14px 16px}
    .action{width:36px}
    .actions{gap:0}
    .remove{color:var(--error-color,#c84347)}
    h3{margin:20px 2px 3px;font-size:15px;gap:10px}
    small{color:var(--secondary-text-color,#72777e);display:block;font-weight:400;font-size:12px}
    small[role=status]{margin:0 2px 12px;display:flex;align-items:center;gap:7px}
    [role=status]::before{content:'';width:7px;height:7px;background:var(--warning-color,#ce891a);border-radius:50%}
    [data-status=ready]::before{background:var(--success-color,#168447)}
    small[role=alert]{color:var(--error-color,#c84347)}
    .fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:0 16px 10px}
    .wide{grid-column:1/-1}
    label{display:block;font-size:13px;overflow-wrap:anywhere}
    input:not([type=checkbox]),select{display:block;min-height:38px;width:100%;margin-top:5px;border-radius:8px;border:1px solid var(--edge);padding:7px 8px;background:var(--card-background-color,var(--primary-background-color,white))}
    input[type=color]{width:48px;flex:none;padding:3px;cursor:pointer}
    .line{justify-content:space-between;min-height:44px;gap:12px}
    .line select{width:auto;min-width:64px;max-width:52%;margin:2px 0}
    input[role=switch]{appearance:none;cursor:pointer;flex:none;width:38px;height:22px;border-radius:12px;background:var(--secondary-text-color,#757575);margin:0}
    input[role=switch]:checked{background:var(--accent)}
    input[role=switch]::before{content:'';display:block;margin:3px;background:white;border-radius:100%;width:16px;height:16px}
    input[role=switch]:checked::before{transform:translateX(16px)}
    .panel{border-top:1px solid var(--edge);padding:0 14px 9px}
    .tabs{display:flex;flex-wrap:wrap;border-bottom:1px solid var(--edge);margin-bottom:5px}
    .tabs button{flex:1 1 auto;padding:9px 5px;font-size:13px;border-radius:0;border-bottom:2px solid transparent}
    .tabs button[aria-pressed=true]{border-bottom-color:var(--accent);font-weight:700}
    .competition{padding:1px 0}
    .competition .summary{font-weight:400}
    .competition img{width:21px;height:21px}
    .add{margin:12px 0 0;border:1px dashed var(--edge);width:100%;font-weight:600}
    .add:disabled{opacity:1;color:var(--secondary-text-color,#656b71)}
    .choices button{justify-content:flex-start;padding:10px 14px;width:100%}
    .note{padding:6px 0}
    @container(max-width:370px){.fields{grid-template-columns:1fr}.row{padding:4px}.summary{gap:6px;padding:6px}.action{width:33px}.panel{padding:0 8px 8px}.tabs button{font-size:12px}.summary img{width:22px;height:22px}}
    @container(max-width:275px){.row{flex-wrap:wrap}.row .summary{flex-basis:100%}.actions{margin-left:auto}}
  `;
}
customElements.get('soccer-live-hub-editor') || customElements.define('soccer-live-hub-editor',SoccerLiveCardEditor);
customElements.get('soccer-live-card-editor') || customElements.define('soccer-live-card-editor',class extends SoccerLiveCardEditor {});
