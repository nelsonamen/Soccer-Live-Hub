import {test,expect} from '@playwright/test';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const harness=pathToFileURL(resolve('test/visual/harness.html')).href;
const errors=new WeakMap();
const ui=page=>page.locator('soccer-live-hub-editor');
const wrapper=page=>page.locator('hui-card-preview .soccer-live-hub-wrapper');

test.beforeEach(async({page})=>{
  const log=[];
  errors.set(page,log);
  page.on('pageerror',err=>log.push(err.message));
  page.on('console',message=>{if(message.type()==='error')log.push(message.text())});
  await page.goto(harness);
  await page.waitForFunction(()=>document.body.dataset.ready==='1');
  await page.evaluate(()=>{
    const target=document.getElementById('target');
    target.className='editor';
    target.style.setProperty('--primary-color','#1063ae');
    const crest='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="30" height="30"%3E%3Ccircle cx="15" cy="15" r="13"/%3E%3C/svg%3E';
    const league={slug:'por.1',name:'Portuguese Primeira Liga'};
    const cup={slug:'por.taca.portugal',name:'Taça de Portugal'};
    const nations={slug:'uefa.nations',name:'UEFA Nations League'};
    window.roster=[
      {team_id:'437',team_name:'FC Porto',team_color:'002299',competitions:[league,cup]},
      {team_id:'482',team_name:'Portugal',team_color:'#CC3311',competitions:[nations]},
      {team_id:'1929',team_name:'Benfica',competitions:[league]},
    ];
    window.calls=[];
    window.snapshot=(list=roster.slice(0,2),language='pt-PT')=>{
      const states={},entities={};
      const add=(id,sensor_type,attrs)=>{
        const key='sensor.'+id;
        entities[key]={platform:'soccer_live_hub'};
        states[key]={state:'ready',attributes:{...attrs,hub_domain:'soccer_live_hub',sensor_type,
          config_entry_id:'example',hub_team_ids:list.map(t=>t.team_id)}};
      };
      for(const row of list)add('t'+row.team_id,'team_matches_mixed',{matches:[],team_logo:crest,...row});
      for(const {slug,name} of [league,cup,nations]) {
        const a={league_slug:slug,league_name:name,season_year:2026};
        const group=name=>({name,standings:[{team_name:'FC Porto',team_id:'437',rank:1,points:3}]});
        if(slug!==cup.slug)add('table_'+slug,'standings',{...a,standings_groups:
          slug===nations.slug?[group('Group A'),group('Group B')]:[group('League')]});
        add('calendar_'+slug,'match_day',{...a,matches:[{league_slug:slug,event_id:'10',season_info:slug===cup.slug?'Final':'League Phase',
          date_iso:'2026-09-10T12:00Z',state:'post',home_id:'437',away_id:'1929',home_team:'FC Porto',away_team:'Benfica',home_score:'1',away_score:'0'}]});
      }
      return {...window.__previewHass,connected:true,states,entities,language,locale:{language},callWS:req=>window.calls.push(req)};
    };
    window.data=window.snapshot();
    const Hub=customElements.get('soccer-live-hub');
    window.saved=Hub.getStubConfig(data);
    window.editor=Hub.getConfigElement();
    const dialog=document.createElement('hui-dialog-edit-card');
    const panel=document.createElement('hui-card-preview');
    window.mount=(cfg,slot)=>{
      const card=new Hub();
      card.hass=data;
      card.setConfig(cfg);
      slot.replaceChildren(card);
      return card;
    };
    window.recreate=()=>window.preview=mount(saved,panel);
    window.sync=hass=>{
      window.data=hass;
      for(const el of [editor,preview,dashboard]) el.hass=hass;
    };
    editor.setConfig(saved);
    editor.hass=data;
    editor.addEventListener('config-changed',e=>{
      window.saved=structuredClone(e.detail.config);
      preview.setConfig(saved);
      editor.setConfig(saved);
    });
    const standalone=document.createElement('div');
    dialog.append(editor,panel);
    target.replaceChildren(dialog,standalone);
    window.dashboard=mount({...saved,teams:[{id:'437'}],top_line:'custom',top_line_color:'#123456'},standalone);
    recreate();
  });
});
test.afterEach(async({page})=>expect(errors.get(page)).toEqual([]));

test('all teams initially, add, remove, order, save and recreate in one card only',async({page})=>{
  const ed=ui(page);
  await expect(ed.locator('[aria-expanded=true]')).toHaveCount(0);
  await expect(ed.locator('.team')).toHaveCount(2);
  await expect(ed.locator('.add')).toBeDisabled();
  await expect(ed.locator('img')).toHaveCount(2);
  await expect(ed.locator('[role=status]')).toContainText('Sincronizado');
  await ed.locator('[data-team="437"] > .row [data-move=down]').click();
  await expect(ed.locator('.team').first()).toHaveAttribute('data-team','482');
  await ed.locator('[data-team="437"] .remove').click();
  await expect(ed.locator('.team')).toHaveCount(1);
  await ed.locator('.add').click();
  await expect(ed.locator('[data-add]')).toHaveCount(1);
  await ed.locator('[data-add="437"]').click();
  await ed.locator('[data-team="437"] .summary').click();
  await ed.locator('[data-tab=competitions]').click();
  await ed.locator('[data-slug="por.1"] [data-move=down]').click();
  await expect(ed.locator('.competition').first()).toHaveAttribute('data-slug','por.taca.portugal');
  await page.evaluate(()=>{recreate()});
  expect(await page.evaluate(()=>[saved.teams,preview._activeTeam,preview._getModules().length,
    dashboard._getModules().map(m=>m.team_id),saved.modules,calls])).toEqual([
    [{id:'482'},{id:'437',competitions:['por.taca.portugal','por.1']}],'FC Porto',6,['437','437','437','437'],undefined,[]]);
});

test('general settings, logos and an empty selection persist through reloads',async({page})=>{
  const ed=ui(page),card=wrapper(page);
  await ed.locator('.general').click();
  await ed.locator('[name=title]').fill('Futebol');
  await ed.locator('[name=subtitle]').fill('Jogos de hoje');
  await ed.locator('[name=appearance]').selectOption('dark');
  await expect(card).toHaveCSS('background-color','rgb(15, 23, 42)');
  await expect(card.locator('.soccer-live-hub-tab-bar img')).toHaveCount(2);
  await ed.locator('[data-key=show_tab_logos]').click();
  await page.evaluate(()=>{recreate()});
  await expect(card.locator('.soccer-live-hub-tab-bar img')).toHaveCount(0);
  await expect(card.locator('.soccer-live-card-title')).toContainText('Jogos de hoje');
  await expect(card.locator('.soccer-live-card-title')).toContainText('Futebol');
  await ed.locator('.remove').first().click();
  await ed.locator('.remove').first().click();
  await page.evaluate(()=>{sync(snapshot(roster));recreate()});
  await expect(ed.locator('.team')).toHaveCount(0);
  await expect(card.locator('.soccer-live-hub-tab-bar')).toHaveCount(0);
  await ed.locator('.add').click();
  await expect(ed.locator('[data-add]')).toHaveCount(3);
  expect(await page.evaluate(()=>[saved.teams,dashboard._activeTeam])).toEqual([[],'FC Porto']);
});

test('preview retains active team, settings and competition while HA recreates it',async({page})=>{
  const ed=ui(page);
  await ed.locator('[data-team="482"] .summary').click();
  for(const key of ['previous_count','upcoming_count']) {
    await expect(ed.locator('[data-key='+key+']')).toHaveValue('5');
    await expect(ed.locator('[data-key='+key+'] option')).toHaveCount(6);
    await ed.locator('[data-key='+key+']').selectOption(key==='previous_count'?'0':'2');
  }
  await expect(ed.locator('.panel [role=switch]')).toHaveCount(1);
  await expect(ed.locator('[data-key=hide_broadcasts]')).toHaveCount(0);
  await ed.locator('[data-tab=standings]').click();
  await expect(ed.locator('[role=switch]')).toHaveCount(3);
  await expect(ed.locator('[data-key=highlight]')).toBeChecked();
  await expect(ed.locator('[data-key=show_form]')).toBeChecked();
  await expect(ed.locator('[data-key=show_goals_for]')).not.toBeChecked();
  await ed.locator('[data-key=show_form]').click();
  await ed.locator('.panel select').selectOption('Group B');
  await page.evaluate(()=>{recreate()});
  await expect(wrapper(page).locator('soccer-live-standings')).toHaveCount(1);
  expect(await page.evaluate(()=>[preview._activeTeam,preview._getModules().at(-1).selected_group,
    saved.teams[1].previous_count,saved.teams[1].upcoming_count,saved.teams[1].hide_broadcasts,saved.teams[1].show_form,
    dashboard._activeTeam])).toEqual(['Portugal','Group B',0,2,undefined,false,'FC Porto']);
  await ed.locator('[data-tab=team]').click();
  await ed.locator('[data-key=show_matches]').click();
  await expect(ed.locator('[data-key=previous_count]')).toHaveCount(0);
  await expect(wrapper(page).locator('soccer-live-standings')).toHaveCount(1);
  await expect(ed.locator('[name=layout],[name=entity],soccer-live-standings-editor')).toHaveCount(0);
});

test('opening a card leaves old YAML untouched and a visual edit discards only TV settings',async({page})=>{
  const ed=ui(page);
  await page.evaluate(()=>{
    const old={broadcast:'Channel A',broadcast_entity:'sensor.tv',hide_broadcasts:false};
    window.saved={...saved,...old,teams:[{id:'437',...old,overrides:{
      'por.1':{hide_broadcasts:true},'por.taca.portugal':{selected_group:'Group A',...old},
    }}]};
    editor.setConfig(saved);
  });
  await ed.locator('[data-team="437"] .summary').click();
  await expect(ed.locator('.panel .note,[data-key=hide_broadcasts]')).toHaveCount(0);
  expect(await page.evaluate(()=>saved.teams[0].overrides['por.1'].hide_broadcasts)).toBe(true);
  await ed.locator('[data-key=previous_count]').selectOption('3');
  await page.evaluate(()=>{recreate()});
  expect(await page.evaluate(()=>saved.teams)).toEqual([
    {id:'437',previous_count:3,overrides:{'por.taca.portugal':{selected_group:'Group A'}}},
  ]);
  expect(await page.evaluate(()=>JSON.stringify(saved))).not.toContain('broadcast');
});

test('line only changes the wrapper, with team, theme, HEX, invalid input and no line',async({page})=>{
  const ed=ui(page),card=wrapper(page);
  const mode=ed.locator('[name=top_line]');
  await ed.locator('.general').click();
  await expect(mode.locator('option')).toHaveCount(4);
  await expect(card).toHaveCSS('border-top-color','rgb(16, 99, 174)');
  await expect(ed.locator('[name=hex]')).toHaveCount(0);
  await page.evaluate(()=>{
    window.child=preview.querySelector('soccer-live-team');
    window.button=preview.querySelector('.soccer-live-hub-tab-bar button');
    window.previousColor=getComputedStyle(button).color;
  });
  await mode.selectOption('team');
  await expect(card).toHaveCSS('border-top-color','rgb(0, 34, 153)');
  await mode.selectOption('custom');
  await ed.locator('[name=hex]').fill('xyz');
  await expect(ed.locator('[role=alert]')).toBeVisible();
  await ed.locator('[name=hex]').fill('#00AB11');
  await expect(card).toHaveCSS('border-top-color','rgb(0, 171, 17)');
  await mode.selectOption('none');
  await expect(card).toHaveCSS('border-top-width','0px');
  expect(await page.evaluate(()=>[preview.contains(child),preview.contains(button),getComputedStyle(button).color===previousColor])).toEqual([true,true,true]);
  await mode.selectOption('team');
  await card.getByRole('button',{name:'Portugal',exact:true}).click();
  await expect(card).toHaveCSS('border-top-color','rgb(204, 51, 17)');
  await page.evaluate(()=>sync(snapshot([roster[0],{...roster[1],team_color:'invalid'}])));
  await expect(card).toHaveCSS('border-top-color','rgb(16, 99, 174)');
  await page.evaluate(()=>sync(snapshot([roster[0],{...roster[1],team_color:'ABCDEF'}])));
  await expect(card).toHaveCSS('border-top-color','rgb(171, 205, 239)');
  expect(await page.evaluate(()=>[getComputedStyle(dashboard.firstElementChild).borderTopColor,calls])).toEqual(['rgb(18, 52, 86)',[]]);
});

test('roster and leagues update live, tolerate outages and recover after reload',async({page})=>{
  const ed=ui(page);
  await page.evaluate(()=>sync({...data,connected:false}));
  await expect(ed.locator('[data-status=offline]')).toBeVisible();
  await expect(ed.locator('.team')).toHaveCount(2);
  await page.evaluate(()=>{
    const unavailable=snapshot();
    unavailable.states['sensor.t437']={state:'unavailable',attributes:{}};
    sync(unavailable);
  });
  await expect(ed.locator('[data-status=partial]')).toBeVisible();
  await expect(ed.locator('.team')).toHaveCount(2);
  await page.evaluate(()=>sync(snapshot(roster)));
  await expect(ed.locator('[data-status=ready]')).toBeVisible();
  await expect(ed.locator('.team')).toHaveCount(2);
  await ed.locator('.add').click();
  await expect(ed.locator('[data-add]')).toHaveCount(1);
  await page.evaluate(()=>sync(snapshot([{...roster[0],team_label:'My team',competitions:roster[0].competitions.slice(0,1)},roster[2]])));
  await expect(ed.locator('.team')).toHaveCount(1);
  await expect(ed.locator('.team')).toContainText('My team');
  expect(await page.evaluate(()=>[preview._getModules().length,dashboard._getModules().length,preview._childElements.size])).toEqual([2,2,1]);
  await page.evaluate(()=>{sync(snapshot([roster[0],roster[2]]));recreate()});
  expect(await page.evaluate(()=>preview._getModules().map(m=>m.type))).toEqual(['team','standings','team','standings']);
  await page.evaluate(()=>sync(snapshot([roster[2]])));
  expect(await page.evaluate(()=>[preview._getModules().length,dashboard._getModules().length,preview._childElements.size])).toEqual([0,0,0]);
});

test('legacy stack and bracket migrate automatically, retain conflicts and old dark border',async({page})=>{
  await page.evaluate(()=>{
    window.saved={layout:'stack',appearance:'dark',modules:[
      {entity:'sensor.t437',type:'team',league_slug:'por.1',previous_count:3},
      {entity:'sensor.t437',type:'team',league_slug:'por.taca.portugal',previous_count:1},
      {type:'bracket',team:'FC Porto',entity:'sensor.calendar_por.taca.portugal',style:'tree',tree_show_playoffs:true},
    ]};
    editor.setConfig(saved);
    preview.setConfig(saved);
  });
  const ed=ui(page),card=wrapper(page);
  await expect(card).toHaveCSS('border-top-color','rgb(56, 189, 248)');
  await expect(ed.locator('.team')).toHaveCount(1);
  await ed.locator('.team .summary').click();
  await expect(ed.locator('.note')).toBeVisible();
  await ed.locator('[data-key=previous_count]').selectOption('2');
  await expect(ed.locator('.note')).toHaveCount(0);
  expect(await page.evaluate(()=>[saved.layout,saved.modules,preview._getModules().filter(m=>m.type==='team').map(m=>m.previous_count)])).toEqual([undefined,undefined,[2,2]]);
  await card.getByRole('button',{name:'Taça de Portugal'}).click();
  await card.getByRole('button',{name:'Classificação'}).click();
  await expect(card.locator('.tie')).toHaveCount(1);
});

for (const [width,language] of [[320,'pt-PT'],[768,'en'],[1080,'en']]) {
  test('responsive team editor at '+width+'px in '+language,async({page})=>{
    await page.setViewportSize({width,height:950});
    await page.evaluate(lang=>{
      sync(snapshot([{...roster[0],team_name:'Clube Desportivo com um Nome Muito Longo'},roster[1]],lang));
      if(lang==='en')document.getElementById('target').style.cssText='--primary-text-color:white;--card-background-color:#202328;--primary-color:#5ac8ff';
    },language);
    const ed=ui(page);
    await ed.locator('.general').click();
    await expect(ed.locator('.general')).toContainText(language==='en'?'General settings':'Configurações gerais');
    await ed.locator('.team .summary').first().click();
    for(const tab of ['team','competitions','standings']) {
      await ed.locator('[data-tab='+tab+']').click();
      expect(await ed.evaluate(el=>[...el.shadowRoot.querySelectorAll('section,button,.row,.line,.tabs')].every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true);
    }
    await expect(ed.locator('.add')).toBeVisible();
  });
}
