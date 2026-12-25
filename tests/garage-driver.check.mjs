// Actual isolated showroom, no renderer replacement / asset interception. Run against a pinned
// checkout with AGP_DRIVER_ROOT, then current worktree with the same Chromium and viewport.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=process.env.AGP_DRIVER_ROOT||fileURLToPath(new URL('..',import.meta.url));
const {startServer,BASE}=await import(pathToFileURL(resolve(root,'tools/serve.mjs')));
const out=process.env.AGP_DRIVER_SHOTS;
if(out)await mkdir(out,{recursive:true});
const server=await startServer(),url='http://127.0.0.1:'+server.address().port+BASE;
let browser;
const baseline=!!process.env.AGP_DRIVER_ROOT;
const report={viewport:[1366,768],camera:{},loads:[],helmets:[],layouts:[],disposed:[]};
const fields=m=>({camera:m.camera,drawCalls:m.drawCalls,triangles:m.triangles,textures:m.textures,geometries:m.geometries,driver:m.driver??null});
try {
 browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 report.browser=browser.version();
 const ctx=await browser.newContext({viewport:{width:1366,height:768},deviceScaleFactor:1});
 const p=await ctx.newPage(),errors=[];let glbRequests=0;p.on('request',r=>{if(r.url().endsWith('/garage-driver.glb'))glbRequests++;});p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
 const click=s=>p.locator(s).first().evaluate(el=>el.click());
 const snap=async()=>{await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));return p.evaluate(()=>window.garageMetrics());};
 async function load(expected=baseline?null:'garage'){
   await p.goto(url+'garage.html');await p.waitForFunction(()=>window.garageMetrics?.()?.frames>0);
   const m=await snap();report.loads.push({sceneInitMs:m.loadMs,firstDrawObservedMs:await p.evaluate(()=>Math.round(performance.now())),...fields(m)});
   assert.equal(m.driver?.detail??null,expected,'expected actual detailed body, not silent fallback');assert.equal(m.mode,'car');assert.equal(m.autoRotate,false);
 }
 const canv=p.locator('#garage-canvas');
 const pageShot=async name=>{if(out)await p.screenshot({path:join(out,name+'.png')});};
 async function shot(name){
   const m=await snap();report.camera[name]=fields(m);
   if(out)await canv.screenshot({path:join(out,name+'.png'),style:'.scene-frame > :not(canvas){visibility:hidden!important}'});
 }
 const preset=async name=>{await click('[data-preset="'+name+'"]');await p.waitForFunction(s=>window.garageMetrics()?.camera.preset===s,name);await snap();};
 // Orbit on the live canvas while driver focus remains active. No camera/source mutation.
 async function orbit(yaw,pitch){
   await preset('driver');
   const box=await canv.boundingBox(),unit=Math.PI/Math.max(220,Math.min(Math.round(box.width),Math.round(box.height)));
   const cam=(await snap()).camera;
   const dx=(cam.yaw-yaw*Math.PI/180)/(unit*1.3),dy=(pitch*Math.PI/180-cam.pitch)/(unit*.65);
   const x=box.x+box.width*.58,y=box.y+box.height*.43;
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:5});await p.mouse.up();const m=await snap();
   assert.ok(Math.abs(m.camera.yaw-yaw*Math.PI/180)<.015&&Math.abs(m.camera.pitch-pitch*Math.PI/180)<.015,'real orbit in tolerance '+JSON.stringify(m.camera));
 }
 await load();await pageShot('garage-ui');await shot('whole-car');await preset('driver');await pageShot('driver-ui');await shot('driver-zoom');
 for(const [name,yaw,pitch] of [['front',0,14],['front45',45,24],['side',90,16],['rear45',135,25],['top',90,86]]){
   await orbit(yaw,pitch);await shot(name);
 }
 report.graphics=await p.evaluate(()=>{const gl=document.querySelector('#garage-canvas').getContext('webgl2'),e=gl.getExtension('WEBGL_debug_renderer_info');return e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL);});
 console.log('CAPTURED 7 actual garage angles',JSON.stringify(report.camera['driver-zoom']));
 if(out)await writeFile(join(out,'metrics.json'),JSON.stringify(report,null,2));
 if(!process.env.AGP_DRIVER_CAPTURES_ONLY){
 // Access all real cosmetic choices by committing the three synthetic championship wins in the existing receipt
 // format to this fresh ephemeral localhost origin only. Never run against a user profile.
 const ids=await p.evaluate(async()=>{
   const {CHAMPIONSHIP_SCHEDULE}=await import('./js/sim/championship.js');
   const {mergeCareerReceipts}=await import('./js/ui/career-storage.js?v=helmet4');
   const {GARAGE_HELMETS}=await import('./js/sim/garage-helmets.js');
   const receipts=CHAMPIONSHIP_SCHEDULE.map((trackId,i)=>({epoch:'initial-v1',verified:true,event:{runId:'driver-fit',branchId:'lineage-1',round:i+1,trackId,difficulty:'hard',rank:1,points:10,elapsedMs:398000,bestLapMs:37900,fastestLap:true,augments:['C01','C03','C06','L02'],overtakes:12,recordVersion:'driver-fit-test',final:i===9?{rank:1,points:100,wins:10,podiums:10,rounds:CHAMPIONSHIP_SCHEDULE.map(trackId=>({trackId,rank:1}))}:null}}));
   const career=[1,2,3].flatMap(n=>receipts.map(r=>({...r,event:{...r.event,runId:'driver-fit-'+n,branchId:'lineage-'+n}})));
   if((await mergeCareerReceipts(career)).accepted!==30)throw Error('test profile settlement failed');
   return GARAGE_HELMETS.map(h=>h.id);
 });
 await load();await preset('driver');const stableCamera=(await snap()).camera,initialRequests=glbRequests;
 // The showroom renders on demand. A mode/helmet change updates logical state
 // immediately, but Three.js uploads textures and updates resource counts in draw().
 // Require a new completed, idle frame for each action, not just a DOM update.
 const rendered=async(action,expected)=>{
   const before=await p.evaluate(()=>window.garageMetrics().frames);
   await action();
   await p.waitForFunction(({before,expected})=>{
     const m=window.garageMetrics?.();
     return m&&m.frames>before&&m.resources.loops===0&&
       Object.entries(expected).every(([key,value])=>m[key]===value);
   },{before,expected});
   return p.evaluate(()=>window.garageMetrics());
 };
 for(const id of [...ids,ids[0]]){
   await rendered(()=>click('#garage-helmet-tab'),{mode:'helmet'});
   await rendered(()=>click('[data-helmet-id="'+id+'"]'),{mode:'helmet',helmet:id});
   if(await p.locator('#garage-equip').isEnabled())
     await rendered(()=>click('#garage-equip'),{mode:'helmet',helmet:id,seatedHelmet:id});
   await p.waitForFunction(id=>document.querySelector('#garage').dataset.equippedHelmet===id,id);
   const m=await rendered(()=>click('#garage-car-tab'),{mode:'car',seatedHelmet:id});
   assert.equal(m.seatedHelmet,id);assert.deepEqual(m.camera,stableCamera);
   if(report.helmets.length){const prev=report.helmets[0];for(const k of ['textures','geometries','triangles','drawCalls'])assert.equal(m[k],prev[k],'resource drift: '+k);}
   assert.equal(m.resources.scenes,1);assert.equal(m.resources.loops,0);report.helmets.push({id,...fields(m)});
   if(out)await canv.screenshot({path:join(out,'fitted-'+id+'.png'),style:'.scene-frame > :not(canvas){visibility:hidden!important}'});
 }
 assert.equal(glbRequests,initialRequests,'seated body fetched on helmet switch');
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
   await p.setViewportSize({width,height});await preset('driver');const m=await snap();
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   assert.ok(m.width>=200&&m.height>=100&&m.drawCalls>0);report.layouts.push({width,height,...fields(m)});
   await pageShot('layout-'+width);
 }
 }
 // Same resources before/after repeated full exit + re-entry; no duplicate listeners/RAF/scene.
 for(let n=0;n<3;n++){
   await p.evaluate(async()=>{
     const url=performance.getEntriesByType('resource').find(e=>e.name.includes('/ag07-garage-scene.js'))?.name;
     const {garageSceneResources}=await import(url);
     window.addEventListener('pagehide',()=>sessionStorage.setItem('agp-qa-driver-dispose',JSON.stringify([window.garageMetrics(),garageSceneResources()])),{once:true});
   });
   await p.goto(url+'season.html');
   const [scene,r]=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('agp-qa-driver-dispose')));
   assert.equal(scene,null);assert.deepEqual(r,{scenes:0,listeners:0,loops:0,observers:0});report.disposed.push(r);
   await load();
 }
 if(!baseline) {
   await p.route('**/garage-driver.glb',r=>r.fulfill({status:404,body:'missing'}));
   await load('legacy-fallback');const m=await snap();assert.equal(m.seatedHelmet,'helmet-original');report.fallback=fields(m);
   await click('#garage-helmet-tab');await click('[data-helmet-id="polar"]');await click('#garage-equip');
   await p.waitForFunction(()=>document.querySelector('#garage').dataset.equippedHelmet==='polar');await click('#garage-car-tab');
   assert.equal((await snap()).seatedHelmet,'polar');
   if(!process.env.AGP_DRIVER_CAPTURES_ONLY){
     // Leave the garage for the real, non-intercepted AG07 WebGL race after repeated entries.
     // Render only at a phone viewport here, not a reduced quality/test renderer.
     await p.setViewportSize({width:667,height:320});const requested=glbRequests;
     await p.goto(url+'?view=3d&race=1&art=ag07&track=harbor-ring');
     await p.waitForFunction(()=>window.__agp3d?.snapshot()?.raceSelection?.offer&&window.__agp3d.snapshot().firstFrameMs!==null);
     await click('#race-augment-overlay .card[data-card-id]');await click('#race-augment-overlay #confirm');
     await p.waitForFunction(()=>window.__agp3d.snapshot().rearMirror?.frames>0);
     const cockpit=await p.evaluate(()=>window.__agp3d.snapshot());assert.equal(cockpit.view,'cockpit');assert.equal(cockpit.car.helmetVisible,false);assert.equal(cockpit.car.playerHelmet,'polar');
     await p.keyboard.press('KeyC');await p.waitForFunction(()=>window.__agp3d.snapshot().view==='tcam');
     const tcam=await p.evaluate(()=>window.__agp3d.snapshot());assert.equal(tcam.car.helmetVisible,true);
     assert.equal(glbRequests,requested,'race requested garage-only body after exit');
     report.raceAfterGarage={art:cockpit.art,helmet:cockpit.car.playerHelmet,views:[cockpit.view,tcam.view],rearMirrorFrames:cockpit.rearMirror.frames,garageBodyRequests:glbRequests-requested};
   }
 }
 assert.deepEqual(errors,[]);console.log('PASS',report.helmets.length+' seated helmet switches; loads',report.loads.map(x=>x.sceneInitMs.toFixed(1)));
 if(out)await writeFile(join(out,'metrics.json'),JSON.stringify(report,null,2));
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
