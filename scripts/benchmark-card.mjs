// Run with Node 24, after npm run build. Optional arguments are bundles to
// compare, interleaved in the same Chromium process. No network or HA access.
import {chromium} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

const paths = process.argv.slice(2);
if (!paths.length) paths.push('dist/soccer-live-hub.bundle.js');
const bundles = paths.map(path => ({path, js:readFileSync(path,'utf8'), samples:[]}));
const browser = await chromium.launch();
const median = values => values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const runs = Number(process.env.RUNS || 9);
assert.ok(Number.isInteger(runs) && runs > 0 && runs % 2, 'Use an odd, positive RUNS count');

async function sample(js) {
  const page = await browser.newPage({viewport:{width:440,height:880},timezoneId:'Europe/Lisbon'});
  const cdp = await page.context().newCDPSession(page);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.fulfill({contentType:'text/html', body:
    '<!doctype html><style>body{font:14px Arial}ha-card,soccer-live-hub{display:block}</style><main></main>'}));
  await page.goto('http://localhost/');
  await page.evaluate(() => {
    const states = {};
    for(let i=0;i<2000;i++) states['sensor.other_'+i]={state:'0',attributes:{}};
    const logo = 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle fill="green" cx="10" cy="10" r="8"/></svg>');
    const team = n => ({team_name:'Team '+n,team_id:String(n),team_logo:logo,rank:n,points:54-2*n,
      games_played:18,wins:8,draws:4,losses:6,goals_for:26,goals_against:22});
    const rows = Array.from({length:18},(_,i)=>team(i+1));
    const base = {hub_domain:'soccer_live_hub',config_entry_id:'example'};
    const matches = [];
    for(let round=1;round<=17;round++) for(let i=1;i<=18;i++){
      const j = (i+round-1)%18+1;
      matches.push({event_id:String(matches.length+1),home_team:team(i).team_name,home_id:String(i),
        away_team:team(j).team_name,away_id:String(j),home_logo:logo,away_logo:logo,state:'post',
        home_score:i%4,away_score:j%3,date_iso:new Date(Date.now()-(320-matches.length)*86400000).toISOString(),
        league_slug:'test.1',season_info:'Regular Season'});
    }
    const last = matches.findLast(m=>m.home_id==='1'||m.away_id==='1');
    last.detail_loaded=true;
    last.home_recent = last.away_recent = rows.slice(2,7).map(r=>({
      home:true,result:'W',opponent:r.team_name,home_score:2,away_score:1}));
    last.head_to_head=matches.filter(m=>m.home_id===last.away_id&&m.away_id==='1');
    const common = {...base,league_slug:'test.1',league_name:'Sample'};
    const modules=[];
    for(const n of [1,2]){
      const entity='sensor.team_'+n;
      const previous_matches=matches.filter(m=>[m.home_id,m.away_id].includes(String(n))).reverse();
      const live={...previous_matches[0],state:'in',event_id:String(400+n),date_iso:new Date().toISOString()};
      states[entity]={state:'in',attributes:{...base,...team(n),sensor_type:'team_matches_mixed',previous_matches,
        matches:[live],competitions:[{slug:'test.1',name:'Sample'}]}};
      const cfg = {team:team(n).team_name,league_slug:'test.1',category:'Sample'};
      modules.push({...cfg,id:'games'+n,entity,type:'team'},
        {...cfg,id:'table'+n,type:'standings',entity:'sensor.table',matches_entity:'sensor.calendar'});
    }
    // A second competition lets us exercise the category switch separately.
    const extra = states['sensor.team_2'].attributes;
    extra.competitions.push({slug:'test.cup',name:'Sample Cup'});
    extra.previous_matches.push({...extra.previous_matches[0],event_id:'501',league_slug:'test.cup'});
    modules.push({id:'cup',type:'team',team:'Team 2',entity:'sensor.team_2',category:'Sample Cup',league_slug:'test.cup'});
    states['sensor.calendar']={state:'post',attributes:{...common,sensor_type:'match_day',matches}};
    states['sensor.table']={state:'ready',attributes:{...common,sensor_type:'standings',standings_groups:[{standings:rows}]}};
    window.hass={language:'en',locale:{language:'en'},themes:{},config:{time_zone:'Europe/Lisbon'},states};
    window.config={modules,language:'en',appearance:'light'};
  });
  await cdp.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  await cdp.send('HeapProfiler.collectGarbage');
  const start = await metrics();
  const result = await page.evaluate(async script=>{
    const t0 = performance.now();
    const tag = document.createElement('script');
    tag.textContent = script;
    document.head.appendChild(tag);
    const hub = document.createElement('soccer-live-hub');
    hub.hass=window.hass;
    hub.setConfig(window.config);
    document.querySelector('main').appendChild(hub);
    const settle = async ()=>{
      // Flush the Lit updates and force style/layout. Excludes GPU paint and network.
      for(let i=0;i<5;i++) await Promise.resolve();
      void document.body.offsetHeight;
    };
    await settle();
    const out={loadMs:performance.now()-t0};
    const measure=async (key,fn)=>{
      const start=performance.now();
      await fn();
      await settle();
      out[key]=performance.now()-start;
    };
    const tab=name=>[...hub.querySelectorAll('button')].find(e=>e.innerText.toLowerCase()===name).click();
    const first=()=>hub.querySelector('soccer-live-team').shadowRoot.querySelector('.fixture');
    const update=()=>{hub.hass={...window.hass}};
    await measure('detailsMs',()=>first().click());
    if(!document.querySelector('.slh-context-team'))throw Error('Missing match history');
    document.querySelector('.popup-dismiss').click();
    await measure('live10Ms',async()=>{
      const states=window.hass.states;
      const sensor=states['sensor.team_1'];
      for(let i=0;i<10;i++){
        window.hass={...window.hass,states:Object.create(states)};
        window.hass.states['sensor.team_1']={state:'in',attributes:{...sensor.attributes,matches:[{...sensor.attributes.matches[0],clock:String(50+i)}]}};
        update();await settle();
      }
    });
    if(!hub.querySelector('soccer-live-team').shadowRoot.querySelector('.clock')?.textContent.includes('59'))throw Error('Stale live clock');
    await measure('switchTeamMs',()=>tab('team 2'));
    await measure('switchCompetitionMs',()=>tab('sample cup'));
    if(first()?.dataset.event!=='501')throw Error('Incorrect competition');
    tab('sample');
    await settle();
    await measure('standingsMs',()=>tab('standings'));
    const table=hub.querySelector('soccer-live-standings').shadowRoot;
    if(table.querySelectorAll('.team-link').length!==18)throw Error('Missing teams');
    await measure('profileMs',()=>table.querySelector('.team-link').click());
    document.querySelector('dialog.slh-standing').close();
    await measure('calendarMs',()=>hub.querySelector('.schedule-button').click());
    const rounds=hub.querySelector('soccer-live-rounds');
    if(rounds.shadowRoot.querySelectorAll('.sched-match').length!==306)throw Error('Missing fixtures');
    let renders=0;
    const render=rounds.render.bind(rounds);
    rounds.render=(...args)=>{renders++;return render(...args)};
    await measure('unrelated10Ms',async()=>{
      for(let i=1;i<=10;i++){
        const states=Object.create(window.hass.states);
        states['sensor.other_0']={state:String(i),attributes:{}};
        hub.hass={...window.hass,states};
        await settle();
      }
    });
    out.calendarRenders=renders;
    return out;
  },js);
  const end=await metrics();
  await cdp.send('HeapProfiler.collectGarbage');
  const heap=await metrics();
  result.taskMs=1000*(end.TaskDuration-start.TaskDuration);
  result.scriptMs=1000*(end.ScriptDuration-start.ScriptDuration);
  result.heapMiB=(heap.JSHeapUsedSize-start.JSHeapUsedSize)/1048576;
  await page.close();
  assert.deepEqual(errors,[]);
  return result;
}

try {
  for(let i=0;i<=runs;i++){
    for (const bundle of i%2?[...bundles].reverse():bundles) {
      const row=await sample(bundle.js);
      if(i)bundle.samples.push(row); // discard warm-up
    }
  }
  for(const {path,js,samples} of bundles) {
    const medians=Object.fromEntries(Object.keys(samples[0]).map(k=>[k,+median(samples.map(r=>r[k])).toFixed(3)]));
    console.log(JSON.stringify({path,chromium:browser.version(),bytes:Buffer.byteLength(js),gzip:gzipSync(js,{level:9}).length,runs,medians}));
  }
} finally { await browser.close(); }
