import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from '../tools/app-files.mjs';
import {openSite,browserArgs} from './helpers/app-site.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const out=process.env.AGP_LOADING_OUT||'/tmp/agp-race-loading-evidence',only=process.env.AGP_ONLY;
await mkdir(out,{recursive:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const ready=p=>p.waitForFunction(()=>window.__agp3d?.snapshot()?.firstFrameMs!=null&&!document.documentElement.dataset.raceLoading,{},{timeout:120000});
// A hidden parent opacity or visibility suppresses all of its descendants;
// Playwright isVisible alone does not test painted pixels (opacity zero).
const sample=()=>{
 const gate=document.documentElement.dataset.raceLoading,loader=document.getElementById('race-loading');
 const paint=n=>{if(!n||!n.getClientRects().length)return false;for(let a=n;a;a=a.parentElement){const c=getComputedStyle(a);if(c.visibility==='hidden'||c.display==='none'||Number(c.opacity)===0)return false;}return true;};
 const olds=['#pads','#top','#view3d-bar','#view3d-drive','#view3d-dash','#view3d-lights','#view3d-info-toggle','#race-augment-overlay','#screen','#view3d-canvas'].filter(x=>paint(document.querySelector(x)));
 const s=window.__agp3d?.snapshot?.();return {gate,loader:paint(loader),olds,stage:loader?.querySelector('.rl-progress')?.getAttribute('aria-valuenow'),state:loader?.dataset.state,first:s?.firstFrameMs??null,tick:s?.drive?.tick??null,slow:loader?paint(loader.querySelector('.rl-slow')):false,mode:loader?.querySelector('[data-rl-mode]')?.textContent,css:document.getElementById('game-styles')?.media};
};
async function fresh(options={}){const c=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce',...options});return {c,p:await c.newPage()};}
const q=(track='harbor-ring',extra='')=>site.url+'?view=3d&race=1&track='+track+'&dpr=1'+extra;
const hold=async(p,pattern)=>{let release;const wait=new Promise(r=>release=r);await p.route(pattern,async r=>{await wait;await r.continue().catch(()=>{});});return release;};
const capture=async(p,name)=>{await p.screenshot({path:join(out,name+'.png'),timeout:15000,animations:'allow'});};
async function layout(){
 const {c,p}=await fresh();
 try{
   const release=await hold(p,'**/js/ui/view3d.js*');
   await p.goto(q('aero-field'),{waitUntil:'commit'});await p.locator('#race-loading').waitFor();
   await p.waitForFunction(()=>document.querySelector('#race-loading img')?.naturalWidth>0);
   const cdp=await c.newCDPSession(p);let emulated=false;
   try{await cdp.send('Emulation.setSafeAreaInsets',{insets:{top:0,left:59,bottom:21,right:59}});emulated=true;}catch{}
   // Fallback uses the exact same CSS declarations with synthetic env values,
   // not a claim about actual iOS device insets.
   if(!emulated)await p.evaluate(()=>{const src=document.querySelector('#race-loading-critical').textContent;
      const style=document.createElement('style');style.textContent=src.replace(/env\(safe-area-inset-(left|right)\)/g,'59px').replace(/env\(safe-area-inset-bottom\)/g,'21px').replace(/env\(safe-area-inset-top\)/g,'0px');document.head.append(style);});
   const rows=[];
   for(const [width,height] of [[667,320],[844,390],[932,430],[1194,834],[1536,864],[390,844]]){
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
    const data=await p.evaluate(()=>{
      const n=document.getElementById('race-loading'),r=x=>{const q=n.querySelector(x).getBoundingClientRect();return {x:q.x,y:q.y,w:q.width,h:q.height,right:q.right,bottom:q.bottom};};
      const css=getComputedStyle(n),items=Object.fromEntries(['.rl-top','.rl-info','.rl-visual','.rl-bottom','.rl-tip','.rl-foot button','.rl-map'].map(s=>[s,r(s)]));
      const ov=(a,b)=>a.x<b.right-.5&&b.x<a.right-.5&&a.y<b.bottom-.5&&b.y<a.bottom-.5;
      const safe=[parseFloat(css.paddingLeft),parseFloat(css.paddingRight),parseFloat(css.paddingBottom)];
      return {size:[innerWidth,innerHeight],safe,items,overflow:n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1,
       overlap:ov(items['.rl-info'],items['.rl-visual'])||ov(items['.rl-tip'],items['.rl-foot button'])||ov(items['.rl-top'],items['.rl-bottom']),
       photo:n.querySelector('img').naturalWidth,map:n.querySelector('.rl-map path').getAttribute('d').length};
    });
    assert.ok(data.safe[0]>=59&&data.safe[1]>=59&&data.safe[2]>=21,JSON.stringify(data));assert.equal(data.overflow,false,JSON.stringify(data));assert.equal(data.overlap,false,JSON.stringify(data));assert.ok(data.items['.rl-foot button'].h>=44&&data.photo>0&&data.map>30);
    for(const v of Object.values(data.items))assert.ok(v.x>=data.safe[0]-.6&&v.right<=width-data.safe[1]+.6&&v.y>=-.6&&v.bottom<=height-data.safe[2]+.6,JSON.stringify(data));
    const s=await p.evaluate(sample);assert.deepEqual(s.olds,[]);assert.ok(s.loader);await capture(p,'layout-'+width+'x'+height);rows.push(data);
   }
   // 8 seconds is real elapsed foreground time, not an injected completion.
   await p.locator('.rl-slow').waitFor({timeout:15000});assert.ok((await p.evaluate(sample)).slow);
   await p.locator('.rl-foot button').click();release();await p.waitForURL(/ag07.html/);
   await writeFile(join(out,'layout.json'),JSON.stringify({safeArea:emulated?'CDP':'synthetic CSS env substitution',rows},null,2));
   console.log('PASS layout 5 required + portrait/rotation, 59px simulated safe-area, 8s notice and return');
 }finally{await c.close();}
}
async function slow(){
 const {c,p}=await fresh({viewport:{width:667,height:320},reducedMotion:'no-preference'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
   await p.goto(site.url+'ag07.html',{waitUntil:'domcontentloaded'});await p.locator('#ag07-course-grid[aria-busy="false"]').waitFor({timeout:30000});
   console.log('menu ready');const go=p.locator('#ag07-go');assert.ok((await go.getAttribute('href')).includes('view=3d'));
   let source=null;
   const cdp=await c.newCDPSession(p);
   const sourceObserved= new Promise(resolve=>{
     p.on('console',message=>{if(message.text().startsWith('AGP_LOADING_SOURCE ')){source=JSON.parse(message.text().slice('AGP_LOADING_SOURCE '.length));resolve();}});
   });
   // DOM observer on the actual menu document; it is sampled before the
   // browser's navigation destroys the execution context.
   await p.evaluate(sampleSource=>{
     const inspect=Function('return ('+sampleSource+')')();
     const observer=new MutationObserver(()=>{
       const s=inspect();if(s.loader&&s.gate==='active'&&s.stage==='0'){console.log('AGP_LOADING_SOURCE '+JSON.stringify(s));observer.disconnect();}
     });observer.observe(document.body,{childList:true,subtree:true});
   },sample.toString());
   await p.route(/\/Augment-gp\/(?:index\.html)?\?view=3d/,async r=>{
     if(r.request().resourceType()==='document'){
       await delay(500);
       try{const shot=await cdp.send('Page.captureScreenshot',{format:'png'});await writeFile(join(out,'source-menu-loading.png'),Buffer.from(shot.data,'base64'));}catch{}
       await delay(1000);
     }
     await r.continue().catch(()=>{});
   });
   await p.route('**/css/main.css*',async r=>{await delay(3000);await r.continue();});
   let releaseModule;const waitModule=new Promise(r=>releaseModule=r);await p.route('**/js/ui/view3d.js*',async r=>{await waitModule;await r.continue();});
   await go.tap({noWaitAfter:true});
   await Promise.race([sourceObserved,delay(15000).then(()=>{if(!source)throw Error('No pre-navigation source cover observed');})]);
   assert.equal(source.stage,'0');assert.deepEqual(source.olds,[]);console.log('source shown',source);
   await p.waitForURL(/view=3d/,{waitUntil:'commit'});
   await p.locator('#race-loading').waitFor();const start=Date.now(),rows=[];let released=false,finished=false;
   // Screenshot attempts every 100ms; actual times are recorded, not falsely
   // labelled as 10fps if Chrome/compositor took longer. Independently sample
   // every browser RAF below via paint checks during the held network window.
   await p.evaluate(()=>{
     window.__loadingPaint=[];const f=()=>{if(document.documentElement.dataset.raceLoading){
       const a=[...document.querySelectorAll('#pads,#top,#view3d-bar,#view3d-drive,#view3d-dash,#race-augment-overlay')].filter(n=>{if(!n.getClientRects().length)return false;for(let e=n;e;e=e.parentElement){const c=getComputedStyle(e);if(c.opacity==='0'||c.visibility==='hidden'||c.display==='none')return false;}return true;});
       window.__loadingPaint.push({ms:performance.now(),old:a.length});requestAnimationFrame(f);
     }};requestAnimationFrame(f);
   });
   while(Date.now()-start<90000&&!finished){
     const t=Date.now()-start,s=await p.evaluate(sample);
     if(s.gate){assert.ok(s.loader);assert.deepEqual(s.olds,[],JSON.stringify(s));if(s.tick!==null)assert.equal(s.tick,0);}
     if(!released&&t>=8500){assert.ok(s.slow);released=true;releaseModule();await p.keyboard.down('ArrowUp');await p.keyboard.up('ArrowUp');}
     if(rows.length<240){try{await p.screenshot({path:join(out,'frame-'+String(rows.length).padStart(3,'0')+'.jpg'),type:'jpeg',quality:65,timeout:12000,animations:'allow'});}catch(e){if(!/screenshot|Timeout/.test(e.message))throw e;}}
     rows.push({ms:t,...s});finished=s.first!==null&&!s.gate;
     await delay(Math.max(0,100-(Date.now()-start-t)));
   }
   assert.ok(finished&&released);await ready(p);
   const r=await p.evaluate(()=>({raf:window.__loadingPaint,tick:__agp3d.snapshot().drive.tick,selection:__agp3d.snapshot().raceSelection?.offer?.lap,input:__agp3d.snapshot().drive.input}));
   assert.ok(r.raf.length>30&&r.raf.every(f=>f.old===0));assert.equal(r.tick,0);assert.equal(r.selection,1);assert.equal(r.input.throttle,0);
   assert.deepEqual(errors,[]);await writeFile(join(out,'slow-timeline.json'),JSON.stringify({source,rows,raf:r.raf},null,2));
   console.log('PASS slow menu→race, 100ms screenshot attempts',rows.length,'actual rAF visibility frames',r.raf.length,'tick 0, real first offer');
 }finally{await c.close();}
}
async function faults(){
 for(const [name,pattern] of [['module','**/js/ui/view3d.js*'],['style','**/css/main.css*'],['course','**/data/ag07-courses.json']]){
  const {c,p}=await fresh();try{
   await p.route(pattern,r=>r.abort());
   await p.goto(q('aero-field'),{waitUntil:'commit'});
   await p.waitForFunction(()=>document.getElementById('race-loading')?.dataset.state==='error',{},{timeout:60000});
   const e=await p.evaluate(sample);assert.deepEqual(e.olds,[]);await capture(p,'error-'+name);
   const msg=p.locator('#race-loading .rl-error');assert.ok(await msg.getByRole('button',{name:'다시 시도',exact:true}).isVisible());
   await p.unroute(pattern);await msg.getByRole('button',{name:'다시 시도',exact:true}).click();await ready(p);
   console.log('PASS failed '+name+' reason/retry');
  }finally{await c.close();}
 }
 // Real no-response watchdog. No artificial timeout shortening.
 const {c,p}=await fresh();try{
   const release=await hold(p,'**/js/ui/view3d.js*');await p.goto(q(),{waitUntil:'commit'});
   await p.locator('.rl-slow').waitFor({timeout:15000});await p.waitForFunction(()=>document.getElementById('race-loading')?.dataset.state==='error',{},{timeout:60000});assert.match(await p.locator('.rl-reason').innerText(),/응답이 없어/);
   release();await delay(3000);assert.equal((await p.evaluate(sample)).tick,null);
   await capture(p,'error-timeout');await p.locator('.rl-error [data-rl-back]').click();await p.waitForURL(/ag07.html/);console.log('PASS no response 45s watchdog, late module cannot start race, return');
 }finally{await c.close();}
}
async function routes(){
 // Real free-drive and academy, with a loading-time rotation and background.
 if(process.env.AGP_ROUTE_ONLY!=='season')for(const [name,url,mode] of [['free',site.url+'?view=3d&free=1&track=aero-field&dpr=1','자유주행'],['academy',site.url+'?view=3d&race=1&academy=2&dpr=1','아카데미 · 2강']]){
  const {c,p}=await fresh();try{
   const release=await hold(p,'**/js/ui/view3d.js*');await p.goto(url,{waitUntil:'commit'});await p.locator('.rl-meta').waitFor();assert.equal(await p.locator('[data-rl-mode]').innerText(),mode);
   await p.setViewportSize({width:390,height:844});await p.setViewportSize({width:844,height:390});
   const other=await c.newPage();await other.goto('about:blank');await other.bringToFront();
   release();await delay(500);await p.bringToFront();await other.close();await ready(p);
   const s=await p.evaluate(()=>({d:__agp3d.snapshot().drive,academy:__agp3d.snapshot().academy}));
   assert.equal(s.d.tick,0);if(name==='free')assert.ok(s.d.free.waiting);else assert.equal(s.academy.phase,0);
   console.log('PASS '+name+' route, rotate + tab return, no initial physics step');
  }finally{await c.close();}
 }
 const {c,p}=await fresh();try{
  await p.goto(site.url+'season.html',{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:/새 시즌/}).first().click();await p.getByRole('button',{name:'시즌 생성',exact:true}).click();
  await p.getByRole('button',{name:'1전 경기 소개',exact:true}).click();
  const before=await p.evaluate(()=>localStorage.getItem('augment-gp.championship.v1'));
  const release=await hold(p,'**/js/ui/view3d.js*');
  await p.getByRole('button',{name:'경기 시작',exact:true}).click({noWaitAfter:true});await p.waitForURL(/seasonRound=1/);await p.locator('#race-loading').waitFor();assert.match(await p.locator('[data-rl-mode]').innerText(),/시즌 챔피언십 · 1전/);
  release();await ready(p);const after=await p.evaluate(()=>localStorage.getItem('augment-gp.championship.v1'));assert.equal(JSON.stringify(JSON.parse(after).state),JSON.stringify(JSON.parse(before).state));
  assert.equal(await p.evaluate(()=>__agp3d.snapshot().drive.tick),0);console.log('PASS season entry + saved season state');
  const checkpoint=await p.waitForFunction(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('augment-gp.championship.checkpoint.v1.'));return k&&localStorage.getItem(k);},{},{timeout:30000});
  const saved=await checkpoint.jsonValue();assert.ok(JSON.parse(saved).payload);
  await p.close();
  const resumePage=await c.newPage();await resumePage.goto(site.url+'season.html',{waitUntil:'domcontentloaded'});
  await resumePage.getByRole('button',{name:/이어하기/}).first().click();
  await resumePage.getByRole('button',{name:'1전 경기 소개',exact:true}).click();
  const resumeButton=resumePage.getByRole('button',{name:'경기 이어하기',exact:true});await resumeButton.waitFor();
  await resumeButton.click();await resumePage.waitForURL(/seasonRound=1/);
  await ready(resumePage);
  assert.equal(await resumePage.evaluate(()=>document.querySelector('#view3d').dataset.checkpointRestored), 'true');
  assert.equal(await resumePage.evaluate(()=>__agp3d.snapshot().drive.tick),0);
  assert.equal(await resumePage.evaluate(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('augment-gp.championship.checkpoint.v1.'));return localStorage.getItem(k);}),saved);
  console.log('PASS real pre-grid checkpoint restored without another save or tick');
 }finally{await c.close();}
}
async function assets(){
 const {c,p}=await fresh();try{
  await p.route('**/art/ag07/circuits/aero-field.webp',r=>r.abort());
  await p.route('**/art/ag07/courses/aero-field.glb',r=>r.abort());
  const release=await hold(p,'**/js/ui/view3d.js*');
  await p.goto(site.url+'?view=3d&free=1&track=aero-field&dpr=1',{waitUntil:'commit'});
  await p.locator('#race-loading img[hidden]').waitFor({state:'attached'});assert.match(await p.locator('#race-loading h1').innerText(),/에어로 필드/);
  assert.ok(await p.locator('.rl-map').isVisible());release();await ready(p);
  const r=await p.evaluate(()=>__agp3d.snapshot());assert.equal(r.ag07.course,'aero-field');assert.equal(r.drive.tick,0);assert.equal(r.drive.free.waiting,true);
  console.log('PASS failed card artwork and GLB keep actual course/fallback/zero-tick entry');
 }finally{await c.close();}
}
try{for(const [key,fn] of Object.entries({layout,slow,faults,routes,assets}))if(!only||only===key)await fn();}finally{await browser.close();site.close();}
