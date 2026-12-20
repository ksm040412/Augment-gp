// Actual software Chromium + WebGL2 at the game's Pages subpath. No control swaps:
// the test pilot sends digital human inputs to car-0; all eight cars, choices,
// race time and results are computed by the shipping 60 Hz simulator.
// AGP_CHECKPOINT_STORAGE_EDGES_ONLY=1 checks storage/read faults and the round
// intro promotion on a real lap-3 record, without re-running the full finish.
// AGP_CHECKPOINT_RESTART_EDGE_ONLY=1 checks only the restart and intro controls
// using the actual pre-grid equip receipt as its starting record.
// AGP_CHECKPOINT_RESTORED_RETRY_ONLY=1 checks manual HUD retry after reload
// of a temporary checkpoint from an actual pre-grid selection.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE,hub=base+'season.html';
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const key='augment-gp.championship.v1',prefix='augment-gp.championship.checkpoint.v1.',errors=[];
const source=await readFile(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
const anchor="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
assert.equal(source.split(anchor).length,2);assert.equal(source.split(draw).length,2);
// Stop only rendering overhead. Keep the first actual scene, every sim tick,
// all overlay/selection/controller events and the production persistence callbacks.
const hook=`
window.__checkpointQA=(()=>{
 let policy,api,carry=[0,0,0],pumping=false,script=null,scriptStart=0,record=null;
 function stop(){if(raf)cancelAnimationFrame(raf);raf=0;}
 function state(){
   const r=drive.race,s=drive.selection.snapshot(),o=s.offer;
   return {tick:r.tick,phase:raceResults.snapshot().phase,held:drive.selection.held,
     selection:{next:s.nextLap,remaining:s.remainingRerolls,owned:s.owned,offer:o&&
       {lap:o.lap,revision:o.revision,candidates:o.candidates,tier:o.tier,locks:o.rerollLocks}},
     cars:r.cars.map(c=>({id:c.id,type:c.driver.type,session:api.session(c.session),held:c.session.held,
       times:c.session.lapTimes,aug:api.augment(r,c.id),damage:api.damage(r,c.id),
       repair:api.repair(r,c.id),synergy:api.synergy(r,c.id)}))};
 }
 function buttons(){
   const r=drive.race,t=r.tick+1,c=r.byId[drive.carId];
   if(script){const f=script[t-scriptStart-1];if(f===undefined)throw Error('input trace exhausted at '+t);return f;}
   if(t<=api.go(r.lights)+10)return 1;
   const f=policy.peek({tick:t,state:api.session(c.session),lead:api.ahead(r,c),traffic:api.traffic(r,c)});policy.commit();
   const v=[f.steer,f.throttle,f.brake].map((x,k)=>{carry[k]+=x;const d=carry[k]>=0.5?1:carry[k]<=-0.5?-1:0;carry[k]-=d;return d;});
   return (v[0]+1) | (v[1]>0?4:0) | (v[2]>0?8:0) | (f.recover?16:0);
 }
 return {get pumping(){return pumping;},async attach(){
   stop();frameStepForTest=1000/60;
   const [a,s,t,r,g,d,h,y]=await Promise.all([import('../sim/ai.js'),import('../sim/session.js'),import('../sim/contact.js'),import('../sim/race.js'),import('../sim/augment.js'),import('../sim/damage.js'),import('../sim/damage-recovery.js'),import('../sim/synergy-runtime.js')]);
   policy=a.createAiDriver(drive.carId,drive.race.track,{pace:1});
   api={session:s.sessionView,ahead:t.carAhead,traffic:t.nearbyTraffic,go:r.goTickOf,augment:g.augmentationView,damage:d.damageOf,repair:h.readRepair,synergy:y.synergyRaceView};
   stop();return state();
 },state,record(){record=[];},trace(){return record;},play(seq){script=seq;scriptStart=drive.race.tick;},clear(){script=null;},
 run(max,stopLap=null){stop();pumping=true;
   try{for(let i=0;i<max;i++){
     if(drive.selection.held||raceResults.snapshot().phase==='complete')break;
     const before=drive.race.tick;
     // Only issue new inputs in an active driving frame, never a preparation/selection.
     let bits=1;
     if(!preparing()&&!paused){
       bits=buttons();
       const throttle=(bits&4)?1:0,brake=(bits&8)?1:0,steer=(bits&3)-1;
       drive.setInput({steer,steerHeld:steer!==0,throttle,manualThrottle:!!throttle,brake});
       if(bits&16)drive.requestRecover();
     }
     loop(performance.now());stop();
     // After the human crosses the line the real results controller can settle
     // the remaining opponents in a batch; those are not player-input samples.
     if(drive.race.tick-before>1&&(record||script||!drive.race.byId[drive.carId].finished))throw Error('non-unit sampled physics advance');
     if(record&&drive.race.tick!==before)record.push(bits);
     if(stopLap!==null&&drive.session.lap>=stopLap)break;
   }}finally{pumping=false;}
   return {tick:drive.race.tick,lap:drive.session.lap,held:drive.selection.held,phase:raceResults.snapshot().phase};
 }};
})();`;
const instrumented=source
 .replace('    raf = requestAnimationFrame(loop);','    if (!window.__checkpointQA) raf = requestAnimationFrame(loop);') // first real RAF renders once, test drives subsequent frames
 .replace('      syncSelection();','      if (!window.__checkpointQA?.pumping || selectionHeld()!==wasSelectionHeld || selectionHeld()) syncSelection();')
 .replace('    proximity?.update(!paused','    if (!window.__checkpointQA?.pumping) proximity?.update(!paused')
 .replace(draw,'    if (st.firstFrameMs === null) scene.frame(dt, rearViewFrame(now));').replace('if (drive) updateDash();','if (drive && !window.__checkpointQA?.pumping) updateDash();').replace('if (minimap) minimap.update(','if (minimap && !window.__checkpointQA?.pumping) minimap.update(').replace(anchor,hook+anchor);
const view=/\/js\/ui\/view3d\.js(?:\?.*)?$/u;
async function context(storageState){
 const c=await browser.newContext({storageState,hasTouch:true,viewport:{width:844,height:390},deviceScaleFactor:1});
 await c.route(view,r=>r.fulfill({contentType:'text/javascript',body:instrumented}));
 await c.addInitScript(()=>{if(!location.pathname.endsWith('/season.html'))return;
   const orig=crypto.getRandomValues.bind(crypto);Object.defineProperty(crypto,'getRandomValues',{value(b){if(b instanceof Uint32Array&&b.length===1){b[0]=93;return b;}return orig(b);}});});
 return c;
}
const button=(p,n)=>p.getByRole('button',{name:n,exact:true});
const overlay=p=>p.locator('#race-augment-overlay');
async function pageIn(c){const p=await c.newPage();p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));return p;}
async function attach(p){await p.waitForFunction(()=>window.__checkpointQA&&window.__agp3d?.snapshot()?.firstFrameMs!=null,null,{timeout:120000});
 const s=await p.evaluate(()=>__checkpointQA.attach());assert.equal(s.cars.filter(c=>c.type==='human').length,1);return s;}
async function equip(p,lap){
 const o=overlay(p),card=o.locator('.card[data-card-id]');assert.equal(await card.count(),3);assert.equal((await p.evaluate(()=>__agp3d.snapshot().raceSelection.offer)).lap,lap);
 await card.first().evaluate(n=>n.click());await o.locator('#confirm').evaluate(n=>n.click());
}
async function roll(p){const b=overlay(p).locator('[data-roll]:not(:disabled)').first();await b.evaluate(n=>n.click());}
async function go(p,until,stopLap=null){
 let x;for(let i=0;i<90;i++){x=await p.evaluate(n=>__checkpointQA.run(480,n),stopLap);if(until(x))return x;}
 throw Error('Did not reach requested event: '+JSON.stringify(x));
}
const state=p=>p.evaluate(()=>__checkpointQA.state());
async function written(p,min){await p.waitForFunction(({prefix,min})=>Object.entries(localStorage).some(([k,v])=>k.startsWith(prefix)&&JSON.parse(v).payload&&JSON.parse(v).sequence>min),{prefix,min},{timeout:15000});}
async function settleSave(p){await p.evaluate(async()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('augment-gp.championship.checkpoint.v1.'));if(k&&navigator.locks)await navigator.locks.request(k,()=>{});});}
async function corruption(storage,raceUrl){
 // Separate adverse case: corrupt a single serialized checkpoint COPY, not a race or scores.
 const badStorage=structuredClone(storage),item=badStorage.origins.flatMap(x=>x.localStorage).find(x=>x.name.startsWith(prefix));
 assert.ok(item);item.value='{invalid';
 const bad=await context(badStorage),oops=await pageIn(bad);await oops.goto(raceUrl);
 await oops.getByText('랩 저장을 열 수 없습니다.',{exact:true}).waitFor({timeout:90000});
 const initialScore=await oops.evaluate(k=>JSON.parse(localStorage.getItem(k)).state.results,key);
 assert.equal(initialScore.length,0);
 oops.once('dialog',d=>d.dismiss());await button(oops,'이 경기 처음부터').click();
 assert.equal(await oops.evaluate(k=>localStorage.getItem(k),item.name),item.value);
 assert.deepEqual(await oops.evaluate(k=>JSON.parse(localStorage.getItem(k)).state.results,key),initialScore);
 await bad.close();console.log('PASS damaged checkpoint fails closed, cancelling restart preserves the original and grants no score.');
}
// Storage faults only. No result/physics/UI stubs, and successful writes use
// native, real origin storage. Modes survive reload in the affected tab.
async function faultHooks(ctx) {
 await ctx.addInitScript(prefix=>{
  const read=Storage.prototype.getItem,write=Storage.prototype.setItem;
  const mode=()=>read.call(sessionStorage,'agp-checkpoint-qa-fault');
  const relevant=(that,k)=>that===localStorage&&typeof k==='string'&&k.startsWith(prefix);
  const writes=[];
  Storage.prototype.getItem=function(k){
   if(relevant(this,k)&&mode()==='read')throw new DOMException('checkpoint read blocked','SecurityError');
   return read.call(this,k);
  };
  Storage.prototype.setItem=function(k,v){
   if(relevant(this,k)){writes.push(k);if(mode()==='write')throw new DOMException('checkpoint write blocked','QuotaExceededError');}
   return write.call(this,k,v);
  };
  window.__storageFaultQA={writeAttempts:()=>writes.length,local:key=>read.call(localStorage,key),
   set:value=>write.call(sessionStorage,'agp-checkpoint-qa-fault',value)};
 },prefix);
}
const fault=(p,value)=>p.evaluate(v=>__storageFaultQA.set(v),value);
const entry=storage=>storage.origins.flatMap(x=>x.localStorage).find(x=>x.name.startsWith(prefix));
async function openIntro(p){
 await p.goto(hub);
 await p.getByRole('button',{name:/이어하기/}).first().click();
 await button(p,'1전 경기 소개').click();
}
async function storageEdges(storage,raceUrl,lap3){
 const original=entry(storage);
 assert.ok(original);assert.equal(JSON.parse(original.value).payload.lap,3);
 // P2: only getItem for the existing durable lap key is blocked; setItem
 // remains permitted. No invented session record can outrank that unread slot.
 const readCtx=await context(storage);await faultHooks(readCtx);
 const r=await pageIn(readCtx);
 await r.goto(hub);await fault(r,'read');await r.goto(raceUrl);
 await r.getByText('랩 저장을 열 수 없습니다.',{exact:true}).waitFor({timeout:90000});
 assert.equal(await r.evaluate(k=>__storageFaultQA.local(k),original.name),original.value);
 assert.equal(await r.evaluate(()=>__storageFaultQA.writeAttempts()),0);
 assert.equal(await r.evaluate(k=>sessionStorage.getItem(k),original.name),null);
 const retry=button(r,'다시 시도');await retry.waitFor();
 assert.equal(await button(r,'이 경기 처음부터').count(),0,'restart must not be offered when durable state is unknown');
 await fault(r,'');
 await Promise.all([r.waitForEvent('framenavigated',{predicate:f=>f===r.mainFrame()}),retry.click()]);
 await r.waitForSelector('[data-checkpoint-restored="true"]',{state:'attached',timeout:120000});
 assert.deepEqual(await attach(r),lap3,'retry with read permission restores the exact original lap 3');
 assert.equal(await r.evaluate(k=>__storageFaultQA.local(k),original.name),original.value);
 console.log('PASS P2: readable sessionStorage + unreadable durable checkpoint stops boot, writes nothing; visible Retry restores unchanged lap 3.');
 // A live writer with previously verified bytes can stage new progress safely
 // during read loss, then promote through the explicit in-race retry.
 await fault(r,'read');await equip(r,3);
 const liveRetry=button(r,'저장 다시 시도');await liveRetry.waitFor();
 const bufferedRaw=await r.evaluate(k=>sessionStorage.getItem(k),original.name),buffered=JSON.parse(bufferedRaw);
 assert.deepEqual(buffered.payload.rows.at(-1),['e',lap3.selection.offer.candidates[0]]);
 assert.equal(await r.evaluate(k=>__storageFaultQA.local(k),original.name),original.value);
 await fault(r,'');await liveRetry.click();
 await r.waitForFunction(({name,before,cards})=>{
   const raw=localStorage.getItem(name);
   const cp=raw&&JSON.parse(raw);
   return cp?.sequence>before&&JSON.stringify(cp.payload?.rows.at(-1))===JSON.stringify(['e',cards]);
 },{name:original.name,before:JSON.parse(original.value).sequence,cards:lap3.selection.offer.candidates[0]},{timeout:15000});
 await liveRetry.waitFor({state:'hidden'});
 await readCtx.close();
 console.log('PASS live read loss: completed lap-3 equip buffers in same tab, visible HUD retry stores it after read access returns.');
 await restartEdge(storage,raceUrl,3);
}
// Create the temporary checkpoint via real selection, reload the affected
// tab, then save through the in-race HUD (not the round-intro control).
async function restoredRetryEdge(p,raceUrl){
 const keyName=await p.evaluate(prefix=>Object.keys(localStorage).find(k=>k.startsWith(prefix)),prefix);
 assert.ok(keyName);
 const durable=await p.evaluate(k=>localStorage.getItem(k),keyName);
 assert.deepEqual(JSON.parse(durable).payload.rows,[],'initial durable checkpoint predates the equip');
 await fault(p,'write');
 await equip(p,1);
 await p.waitForFunction(k=>JSON.parse(sessionStorage.getItem(k))?.payload?.rows?.at(-1)?.[0]==='e',keyName);
 const temporary=await p.evaluate(k=>sessionStorage.getItem(k),keyName);
 const equipped=await state(p);
 assert.equal(equipped.selection.owned.length,1);
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),keyName),durable);
 await p.reload({waitUntil:'commit',timeout:120000});assert.equal(p.url(),raceUrl);
 await p.waitForSelector('[data-checkpoint-restored="true"][data-checkpoint-state="temporary"]',{state:'attached',timeout:120000});
 assert.deepEqual(await attach(p),equipped);
 assert.equal(await p.evaluate(()=>__storageFaultQA.writeAttempts()),0,'restore alone must not attempt to write');
 const retry=button(p,'저장 다시 시도');await retry.waitFor({timeout:5000});
 await fault(p,'');await retry.click();
 await p.waitForFunction(({k,raw})=>{
   const after=JSON.parse(localStorage.getItem(k)),before=JSON.parse(raw);
   return after?.sequence>before.sequence&&JSON.stringify(after.payload)===JSON.stringify(before.payload);
 },{k:keyName,raw:temporary},{timeout:15000});
 await retry.waitFor({state:'hidden'});
 assert.deepEqual(await state(p),equipped,'retry persists the boundary without advancing the race');
 const clean=await context(await p.context().storageState()),fresh=await pageIn(clean);
 await fresh.goto(raceUrl);
 await fresh.waitForSelector('[data-checkpoint-restored="true"][data-checkpoint-state="saved"]',{state:'attached',timeout:120000});
 assert.deepEqual(await attach(fresh),equipped,'a new tab restores the durable copy without sessionStorage');
 await clean.close();
 console.log('PASS restored temporary checkpoint: write denied during actual equip, reload, HUD retry saves identical payload, fresh tab restores it.');
}
async function restartEdge(storage,raceUrl,expectedLap){
 const original=entry(storage);assert.ok(original);
 // P3: create the marker with the real restart transaction on an admitted,
 // existing checkpoint. Stay in the hub to model an interruption immediately
 // after restart was saved and before the new race boot can initialize lap 1.
 const writeCtx=await context(storage);await faultHooks(writeCtx);
 const w=await pageIn(writeCtx);await w.goto(hub);
 const atRestart=await w.evaluate(k=>__storageFaultQA.local(k),original.name);
 assert.equal(JSON.parse(atRestart).payload.lap,expectedLap);
 await fault(w,'write');
 const reset=await w.evaluate(async url=>{
   const [race,checkpoints]=await Promise.all([import('./js/ui/championship-race.js'),import('./js/ui/championship-checkpoint.js')]);
   const admission=race.admitChampionshipRace(new URL(url).searchParams);
   if(admission.kind!=='race'||!race.isCurrentChampionshipAdmission(admission))throw Error('race checkpoint fixture is no longer admitted');
   const writer=checkpoints.openChampionshipCheckpoint(admission,{stillCurrent:()=>race.isCurrentChampionshipAdmission(admission)});
   if(writer.initial.kind!=='checkpoint')throw Error('missing original game checkpoint');
   return writer.restart();
 },raceUrl);
 assert.ok(reset.ok&&reset.temporary);
 const raw=await w.evaluate(k=>sessionStorage.getItem(k),original.name),restart=JSON.parse(raw);
 assert.equal(restart.payload,null);
 assert.ok(restart.sequence>JSON.parse(atRestart).sequence);
 assert.equal(await w.evaluate(k=>__storageFaultQA.local(k),original.name),atRestart);
 await openIntro(w);await button(w,'경기 시작').waitFor();
 const promote=button(w,'랩 저장 기기에 보관');await promote.waitFor();
 await promote.click();
 await w.getByText('랩 체크포인트를 저장하지 못했습니다. 이전에 저장된 지점은 변경하지 않았습니다.',{exact:true}).waitFor();
 assert.equal(await w.evaluate(k=>sessionStorage.getItem(k),original.name),raw);
 assert.equal(await w.evaluate(k=>__storageFaultQA.local(k),original.name),atRestart);
 await fault(w,'');await promote.click();
 await w.waitForFunction(({key,raw})=>localStorage.getItem(key)===raw,{key:original.name,raw},{timeout:15000});
 await w.getByText('랩 상태를 기기에 보관했습니다.',{exact:true}).waitFor();
 await promote.waitFor({state:'hidden'});
 const promoted=await writeCtx.storageState();await writeCtx.close();
 const clean=await context(promoted),fresh=await pageIn(clean);await openIntro(fresh);
 assert.equal(await fresh.evaluate(k=>sessionStorage.getItem(k),original.name),null);
 await button(fresh,'경기 시작').click();
 const lap1=await attach(fresh);assert.equal(lap1.tick,0);assert.equal(lap1.selection.offer.lap,1);assert.deepEqual(lap1.selection.owned,[]);
 const scores=await fresh.evaluate(k=>JSON.parse(localStorage.getItem(k)).state.results,key);
 assert.equal(scores.length,0);
 await clean.close();
 console.log('PASS P3: real storage restart survives denied promotion; visible intro control stores marker; fresh-tab race starts at lap 1 without reviving old progress or scoring.');
}
let p;
try{
 const a=await context();
 const restoredRetryOnly=process.env.AGP_CHECKPOINT_RESTORED_RETRY_ONLY==='1';
 if(restoredRetryOnly)await faultHooks(a);
 p=await pageIn(a);await p.goto(hub);
 await p.getByRole('button',{name:/새 시즌/}).click();await button(p,'시즌 생성').click();
 await button(p,'1전 경기 소개').click();await button(p,'경기 시작').click();await p.waitForURL('**/*seasonRound=1*');const raceUrl=p.url();
 await attach(p);
 if(restoredRetryOnly){
   await p.waitForFunction(prefix=>Object.keys(localStorage).some(k=>k.startsWith(prefix)),prefix);
   await settleSave(p);await restoredRetryEdge(p,raceUrl);await a.close();
 }else{
 await equip(p,1);
 if(process.env.AGP_CHECKPOINT_CORRUPT_ONLY==='1'){
   await written(p,0);await settleSave(p);await corruption(await a.storageState(),raceUrl);await a.close();assert.deepEqual(errors,[]);
 }else if(process.env.AGP_CHECKPOINT_RESTART_EDGE_ONLY==='1'){
   const before=await state(p);assert.equal(before.selection.owned.length,1);await settleSave(p);
   const stored=await a.storageState();await a.close();
   await restartEdge(stored,raceUrl,1);
 }else{
 if(process.env.AGP_CHECKPOINT_STORAGE_EDGES_ONLY==='1'){
   await go(p,x=>x.held);const lap3=await state(p);assert.equal(lap3.selection.offer.lap,3);
   await settleSave(p);const storage=await a.storageState();await a.close();
   await storageEdges(storage,raceUrl,lap3);
 }else{
 await go(p,x=>x.lap===1,1);const at2=await state(p);assert.ok(!at2.held);await settleSave(p);
 await written(p,0);const storageAt2=await a.storageState();
 console.log('Actual lap 2 boundary at tick '+at2.tick+'; one human and seven AI.');
 await p.evaluate(()=>__checkpointQA.record());await go(p,x=>x.held);const trace=await p.evaluate(()=>__checkpointQA.trace()),liveOffer=await state(p);
 assert.equal(liveOffer.selection.offer.lap,3);assert.equal(trace.length,liveOffer.tick-at2.tick);console.log('Original reached natural lap-3 offer; committed input samples:',trace.length);
 const b=await context(storageAt2);const restored=await pageIn(b);await restored.goto(hub);
 await restored.getByRole('button',{name:/이어하기/}).first().click();await button(restored,'1전 경기 소개').click();
 await button(restored,'경기 이어하기').click();
 await restored.waitForSelector('[data-checkpoint-restored="true"]',{state:'attached',timeout:120000});
 const res2=await attach(restored);assert.equal(res2.tick,at2.tick,'capture before the first post-restore input');assert.deepEqual(res2,at2,'physical lap-2 checkpoint, including AI and augment/damage states');console.log('PASS exact fresh-context lap-2 Continue; all eight cars and all card/damage states match at tick',res2.tick);
 await restored.evaluate(t=>__checkpointQA.play(t),trace);await go(restored,x=>x.held);await restored.evaluate(()=>__checkpointQA.clear());
 assert.deepEqual(await state(restored),liveOffer,'same human input for the next actual lap');console.log('PASS uninterrupted vs restored full lap with identical human inputs; natural lap-3 candidates match');
 await roll(p);await roll(restored);const rolled=await state(restored);assert.deepEqual(rolled,await state(p));assert.equal(rolled.selection.remaining,liveOffer.selection.remaining-1);
 assert.notDeepEqual(rolled.selection.offer.candidates,liveOffer.selection.offer.candidates);await settleSave(restored);
 const heldCtx=await context(await b.storageState()),fresh=await pageIn(heldCtx);
 await fresh.goto(raceUrl);await fresh.waitForSelector('[data-checkpoint-restored="true"]',{state:'attached',timeout:120000});
 assert.deepEqual(await attach(fresh),rolled,'fresh-context closed tab restores the rerolled offer and all eight cars');
 await roll(p);await roll(fresh);const next=await state(fresh);assert.deepEqual(next,await state(p),'next canonical reroll reproduces the same RNG outcome');
 assert.equal(next.selection.remaining,rolled.selection.remaining-1);assert.notDeepEqual(next.selection.offer.candidates,rolled.selection.offer.candidates);
 console.log('PASS fresh context + normal Continue, lap-2 resume; zero skipped ticks; same lap-3 offer, closed-tab reroll and next RNG draw.');
 p=fresh;await a.close();await b.close();
 for(const lap of [3,5,7]){await equip(p,lap);const result=await go(p,x=>lap===7?x.phase==='complete':x.held);console.log('Continued from actual lap',lap,'selection to tick',result.tick,result.phase);}
 await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).state.results.length===1,key,{timeout:30000});
 const official=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state.results,key),entries=official[0].result.entries;
 assert.equal(entries.length,8);assert.ok(entries.every(e=>e.augments.length===4));assert.equal(entries.reduce((a,e)=>a+e.points,0),39);
 await p.goto(raceUrl);await button(p,'다음 경기 소개').waitFor();assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state.results,key),official);
 console.log('PASS actual 8×10, four cards per driver, 39 points; stale completed-round link cannot credit again.');
 await corruption(storageAt2,raceUrl);
 }
 }
 }
 assert.deepEqual(errors,[]);console.log('Software Chromium only; QA-generated player inputs and virtual display time; not physical Safari or an FPS test.');
}catch(e){console.error('Checkpoint browser QA failure:',String(e).slice(0,600),await p?.evaluate(()=>({url:location.href,body:document.body.innerText.slice(-600),offer:window.__agp3d?.snapshot?.().raceSelection?.offer?.lap,tick:window.__agp3d?.snapshot?.().drive?.tick})).catch(()=>null),errors);throw e;}
finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
