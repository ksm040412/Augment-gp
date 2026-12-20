// Native Chromium/SwiftShader, physical iOS not claimed. No fixture cards, RNG changes,
// teleports, synthetic passes, skipped physics ticks or production QA hooks.
// Test-only frame sampler + original seat controller. Exercises real production screens.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const sims=[[667,320,59,21],[844,390,47,21],[1194,834,0,0],[1366,768,0,0]];
const completionRow='.ag07-augment-notice:not([hidden]) p[data-event="synergy"]';
const shots=process.env.AGP_SYNERGY_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
async function check(evolutionOnly=false,impossibleOnly=false){
 const page=await browser.newPage({viewport:{width:667,height:320},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 page.setDefaultTimeout(30000);page.setDefaultNavigationTimeout(90000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const cdp=await page.context().newCDPSession(page);
 const size=async([width,height,lr,bottom])=>{
   await page.setViewportSize({width,height});
   await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:lr,right:lr,top:0,bottom}});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 };
 const shot=async n=>{if(shots)await page.screenshot({path:shots+'/'+n+'.png'});};
 await page.addInitScript(()=>{
  const proto=(window.AudioContext??window.webkitAudioContext).prototype,create=proto.createOscillator;
  window.__synergyCues=0;
  proto.createOscillator=function(...args){const osc=create.apply(this,args),f=osc.frequency,set=f.setValueAtTime;
   f.setValueAtTime=function(v,t){if(v===698.46)__synergyCues++;return set.call(f,v,t);};return osc;};
 });
 await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>{
  const src=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
  const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
  assert.equal(src.split(at).length,2);assert.equal(src.split(draw).length,2);
  const hook=`window.__synQa=(()=>{
   const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
   let sampled=false,draw=true;
   return {async attach(){stop();sampled=true;frameStepForTest=1000/60;
    const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
    setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});},
    draw:()=>!sampled||draw,
    run(n,until){stop();for(let i=0;i<n;i++){draw=i===n-1;loop(performance.now());stop();
      if(until==='selection'&&drive.selection.held||until==='finish'&&raceResults.snapshot().phase==='complete'||
         until==='notice'&&[...root.querySelectorAll('${completionRow} .notice-title')].some(n=>n.textContent==='레드존'))break;
    }draw=false;},
   };})();`;
  return route.fulfill({contentType:'text/javascript',body:src.replace(draw,'    if(!window.__synQa||window.__synQa.draw())scene.frame(dt,rearViewFrame(now));').replace(at,hook+at)});
 });
 const q='?view=3d&race=1&art=ag07&track=harbor-ring&seasonSeed=19&launchSeed=59&synergy=1&evolution=extended&dpr=1';
 await page.goto(base+(evolutionOnly?q.replace('seasonSeed=19','seasonSeed=1'):impossibleOnly?q.replace('seasonSeed=19','seasonSeed=9'):q),{waitUntil:'domcontentloaded'});
 const o=page.locator('#race-augment-overlay'), card=id=>o.locator('.card[data-card-id='+id+']'),confirm=o.locator('#confirm');
 await card(evolutionOnly?'R02':impossibleOnly?'L01':'L04').waitFor();
 await page.waitForFunction(()=>window.__synQa&&__agp3d.snapshot().firstFrameMs!==null);
 const snapshot=()=>page.evaluate(()=>{const s=__agp3d.snapshot();return {s:s.ag07.synergy,e:s.ag07.extendedEvolution,view:s.view,menu:s.ag06?.page,
   tick:s.drive.tick,sel:s.raceSelection,prep:s.raceResume,finish:s.raceResult,audio:s.ag07.audio,settings:s.ag06.settings};});
 const run=(n,until)=>page.evaluate(([n,u])=>__synQa.run(n,u),[n,until]);
 const runUntil=async(goal,limit)=>{
  for(let i=0;i<limit;i+=1000){
   await run(Math.min(1000,limit-i),goal);
   if(await page.evaluate(g=>g==='selection'?__agp3d.snapshot().raceSelection?.offer!==null:
     __agp3d.snapshot().raceResult?.phase==='complete',goal))return;
  }throw Error('unreached '+goal+' '+(await snapshot()).tick);
 };
 await page.evaluate(()=>__synQa.attach());
 const start=await snapshot();
 assert.equal(start.view,'cockpit');assert.equal(start.settings.rearView,true);assert.equal(start.settings.ag07Sound,true);
 assert.deepEqual(start.s?.completed,[]);assert.equal(start.e,true);
 if(impossibleOnly){
   await card('L01').tap();await o.locator('#detail').tap();
   const engineDetail=await o.locator('#dialog').textContent();
   assert.match(engineDetail,/고속 영역/);
   assert.match(engineDetail,/고회전 엔진/);
   assert.match(engineDetail,/등가교환/);
   assert.doesNotMatch(engineDetail,/마지막 스퍼트/);
   await o.locator('#detail-back').tap();
   for(const [lap,id] of [[1,'L01'],[3,'C04']]){
     assert.equal((await snapshot()).sel.offer.lap,lap);
     await card(id).tap();await confirm.tap();await runUntil('selection',14000);
   }
   const lap5=await snapshot();assert.equal(lap5.sel.offer.lap,5);
   assert.doesNotMatch(await card('L04').innerText(),/하이리스크|레드존/);
   await card('L04').tap();await o.locator('#detail').tap();
   assert.doesNotMatch(await o.locator('#dialog').innerText(),/하이리스크|레드존/);
   await shot('seed9-lap5-preview');
   await o.locator('#detail-back').tap();
   assert.equal((await snapshot()).tick,lap5.tick);
   await confirm.tap();await runUntil('selection',14000);
   assert.equal((await snapshot()).sel.offer.lap,7);
   assert.equal(await o.locator('.category.combo:not([data-ready])').count(),0);
   assert.deepEqual(errors,[]);
   console.log('PASS seed 9 actual L01/C04/L04: no impossible gambling/redzone on card or detail, no unfinishable progress at lap 7.');
   await page.close();return;
 }
 if(!evolutionOnly){
 await card('L04').tap();await confirm.tap();await runUntil('selection',14000);
 const lap3=await snapshot();assert.equal(lap3.sel.offer.lap,3);assert.deepEqual(lap3.s.completed,[]);
 assert.ok(await card('R05').locator('.category[data-ready]').isVisible());
 await card('R05').tap();
 for(const dim of sims){
  await size(dim);
  const geometry=await o.evaluate((host,[w,h,lr,bottom])=>{
   const nodes=[...host.shadowRoot.querySelectorAll('.card,.roll,#detail,#confirm')];
   const boxes=nodes.map(n=>n.getBoundingClientRect());const bad=[];
   for(let i=0;i<boxes.length;i++){const a=boxes[i];
    if(a.width<43.5||a.height<43.5||a.left<lr-1||a.right>w-lr+1||a.top<-.5||a.bottom>h-bottom+1)bad.push(nodes[i].outerHTML.slice(0,48));
    for(let j=0;j<i;j++){const b=boxes[j];if(a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5)bad.push('overlap '+i+'/'+j);}
   }
   const c=host.shadowRoot.querySelector('[data-card-id=R05]'),a=c.querySelector('.category').getBoundingClientRect(),b=c.querySelector('.cardtitle').getBoundingClientRect();
   if(a.bottom>b.top+.5)bad.push('synergy overlaps title');
   return bad;
  },dim);
  assert.deepEqual(geometry,[],dim.join('x'));
  await shot('choice-'+dim[0]);await o.locator('#detail').tap();
  assert.match(await o.locator('.combo-details').innerText(),/레드존 완성 가능/);
  const actualFx=await o.locator('.combo-details .combo-effect').first().boundingBox(),body=await o.locator('.combo-detail-body').boundingBox();
  assert.ok(actualFx&&body&&actualFx.y+actualFx.height<=body.y+body.height+.5,'first effect above initial fold '+dim);
  const back=await o.locator('#detail-back').boundingBox();
  assert.ok(back&&back.y>=0&&back.y+back.height<=dim[1]-dim[3]+1,'return visible without scrolling '+dim);
  assert.match(await o.locator('.combo-details .combo-materials').first().innerText(),/집중 주행|한계 돌파/);
  await shot('detail-'+dim[0]);await o.locator('#detail-back').tap();
  assert.equal((await snapshot()).tick,lap3.tick);
 }
 if(process.env.AGP_UI_LAYOUT_ONLY==='1'){console.log('PASS 4 real lap-3 card, detail, return and effect bounds');await page.close();return;}
 await size(sims[0]);
 // Count actual new Redzone completion rows, not every frame of one visible row or a later activation.
 const track=await page.evaluateHandle(()=>{
  const deck=document.querySelector('.ag07-augment-notice'), rows=new Set();
  const observer=new MutationObserver(records=>{
   for(const record of records)for(const node of record.addedNodes)
    if(node.matches?.('p[data-event="synergy"]')&&node.querySelector('.notice-title')?.textContent==='레드존')rows.add(node);
  });
  observer.observe(deck,{childList:true});
  return {rows,observer,soundStart:window.__synergyCues};
 });
 await confirm.tap();
 const ready=await snapshot();assert.equal(ready.prep.remainingMs,2000);
 assert.equal(ready.s.completed.some(x=>x.id==='redzone'),true);
 await run(105);assert.equal((await snapshot()).tick,lap3.tick);
 // At 60 Hz this budget covers the remaining preparation, GO banner and a queued milestone ahead of us.
 await run(480,'notice');
 const notice=page.locator(completionRow).filter({has:page.locator('.notice-title',{hasText:'레드존'})});
 assert.equal(await notice.count(),1,'Redzone completion must actually appear within the sampled window');
 assert.equal(await notice.locator('.notice-title').innerText(),'레드존');
 assert.equal(await notice.locator('.notice-status').innerText(),'시너지 완성');
 assert.ok((await snapshot()).tick>lap3.tick);
 for(const dim of sims){
  await size(dim);await run(1);const n=await notice.boundingBox();assert.ok(n&&n.y+n.height<dim[1]*.5,'forward view '+dim);
  assert.equal(await page.locator('.ag07-combo-link').count(),2);await shot('on-track-'+dim[0]);
 }
 assert.equal((await snapshot()).s.completed.find(x=>x.id==='redzone').active,true,'actual authoritative redzone applied');
 // Follow the entire 2 s notice and its audio queue, not just the first displayed frame.
 await run(180);
 const cue=await track.evaluate(({rows,observer,soundStart})=>{
   observer.disconnect();return {visible:rows.size,n:window.__synergyCues-soundStart,a:__agp3d.snapshot().ag07.audio};
 });
 await track.dispose();
 assert.equal(cue.visible,1,'exactly one completion notice for the committed pair');
 assert.equal(cue.a.enabled,true,'exercise the enabled production audio bus');
 assert.equal(cue.n,1,'exactly one audible synergy cue during the completion window');
 console.log('Real lap3 commit; signals',JSON.stringify({name:'redzone',cue,route:q}));
 await size(sims[0]);await run(1);const pause=page.locator('#view3d-pause');await pause.tap();
 await page.locator('#ag06-pause-menu [data-ag06-action=owned]').tap();
 const detail=page.locator('.ag07-combo-panel');assert.match(await detail.innerText(),/레드존/);
 assert.match(await detail.innerText(),/3랩 완성/);await shot('pause');
 const frozen=(await snapshot()).tick;await run(20);assert.equal((await snapshot()).tick,frozen);
 await page.keyboard.press('Escape');await page.locator('#ag06-pause-menu [data-ag06-action=resume]').tap();
 for(const lap of [5,7]){
   await runUntil('selection',14000);const r=await snapshot();assert.equal(r.sel.offer.lap,lap);
   await o.locator('.card').first().tap();await confirm.tap();
 }
 await runUntil('finish',18000);await run(2);
 const done=await snapshot();assert.equal(done.s.finished,true);assert.equal(done.finish.result.pointsTotal,39);assert.equal(done.finish.result.entries.length,8);
 await page.locator('.race-results-switch').tap();
 assert.match(await page.locator('#race-results-augments [data-car-id=car-0] .race-results-combos').innerText(),/레드존 \(3랩\)/);
 await shot('results');
 for(const dim of [sims[0],sims[3]]){
  await size(dim);const list=page.locator('#race-results-augments [data-car-id=car-0] .race-results-combos');
  await list.scrollIntoViewIfNeeded();assert.equal(await list.isVisible(),true);await shot('results-'+dim[0]);
 }
 await page.locator('#race-results-retry').tap();await card('L04').waitFor();
 const fresh=await snapshot();assert.deepEqual(fresh.s.completed,[]);assert.equal(fresh.sel.offer.lap,1);
 // Real native card reroll, same grade, no phantom completion merely from previewing.
 const rolled=o.locator('.roll:not(:disabled)').first();await rolled.tap();
 const rr=await snapshot();assert.equal(rr.sel.remainingRerolls,3);assert.deepEqual(rr.s.completed,[]);
 assert.deepEqual(errors,[]);console.log('PASS 8×10 / 39, four sizes, actual receipt/active effect, pause, archived result, restart and native reroll.');
 await page.close();return;
 }
 // A separate fresh page avoids overlapping live audio/RAF across cases. A natural grid also verifies rank-bound evolution.
 assert.match(await card('R02').locator('.evo-choice').innerText(),/진화 가능/);
 await card('R02').tap();await confirm.tap();
 for(let i=0;i<11;i++){await run(400);const ok=await page.locator('[data-card-id=R02][data-evolution=complete]').count();if(ok)break;}
 assert.ok(await page.locator('.ag06-owned-cards [data-card-id=R02] .ag07-evo-mark').isVisible());
 await shot('evolved-R02');
 const car0=await page.evaluate(()=>__agp3d.snapshot().ag06.owned.find(c=>c.id==='R02').evolution);
 assert.equal(car0.evolved,true);assert.equal(car0.available,true);assert.ok(car0.evolvedTick>0);
 console.log('Natural R02 grid equip, actual evolved tick',car0.evolvedTick);
 // Reading the picker is never an input source. The genuine mobile buttons remain reachable.
 await size(sims[1]);
 const gas=page.locator('#pads [data-control=throttle]'),left=page.locator('#pads [data-control=left]');
 const touch=async(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 const point=async(n,id)=>{const b=await n.boundingBox();assert.ok(b);return {id,x:b.x+b.width/2,y:b.y+b.height/2};};
 const g=await point(gas,1),l=await point(left,2);
 await touch('touchStart',[g,l]);await run(1);
 const activeInput=await page.evaluate(()=>__agp3d.snapshot().drive.input);assert.equal(activeInput.throttle,1);assert.equal(activeInput.steer,-1);
 await touch('touchCancel');await run(1);
 const released=await page.evaluate(()=>__agp3d.snapshot().drive.input);assert.equal(released.throttle,0);assert.equal(released.steer,0);
 // Rotation on the same browser surface (not an actual iPad), real JS resize/media query.
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>innerHeight>innerWidth);await run(4);
 await size(sims[1]);await run(4);
 const neutral=await page.evaluate(()=>__agp3d.snapshot().drive.input);assert.equal(neutral.throttle,0);assert.equal(neutral.steer,0);
 assert.deepEqual(errors,[]);console.log('PASS natural evolved R02, actual touch/cancel and emulated viewport rotation; virtual-time AI driving, not human or iOS.');await page.close();
}
try{if(process.env.AGP_UI_PREVIEW_P2==='1')await check(false,true);else {if(process.env.AGP_UI_EVOLUTION_ONLY!=='1')await check();if(process.env.AGP_UI_LAYOUT_ONLY!=='1')await check(true);}}finally{await browser.close();server.close();}
