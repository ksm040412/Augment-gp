// Actual software Chromium + WebGL2 at the game's Pages subpath. No control swaps:
// the test pilot sends digital human inputs to car-0; all eight cars, choices,
// race time and results are computed by the shipping 60 Hz simulator.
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
let p;
try{
 const a=await context();p=await pageIn(a);await p.goto(hub);
 await p.getByRole('button',{name:/새 시즌/}).click();await button(p,'시즌 생성').click();
 await button(p,'1전 경기 소개').click();await button(p,'경기 시작').click();await p.waitForURL('**/*seasonRound=1*');const raceUrl=p.url();
 await attach(p);await equip(p,1);
 if(process.env.AGP_CHECKPOINT_CORRUPT_ONLY==='1'){
   await written(p,0);await settleSave(p);await corruption(await a.storageState(),raceUrl);await a.close();assert.deepEqual(errors,[]);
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
 assert.deepEqual(errors,[]);console.log('Software Chromium only; QA-generated player inputs and virtual display time; not physical Safari or an FPS test.');
}catch(e){console.error('Checkpoint browser QA failure:',String(e).slice(0,600),await p?.evaluate(()=>({url:location.href,body:document.body.innerText.slice(-600),offer:window.__agp3d?.snapshot?.().raceSelection?.offer?.lap,tick:window.__agp3d?.snapshot?.().drive?.tick})).catch(()=>null),errors);throw e;}
finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
