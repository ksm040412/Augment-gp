// Native inputs on the real 3D route. Deterministic clock advances the existing
// rAF loop, evaluating its real 60Hz physics. Rendering is skipped between
// manual samples on software GPU; capture draws the actual AG07 scene.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),srv=await startServer(0),origin='http://127.0.0.1:'+srv.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const evidence=process.env.AGP_ACADEMY_CAPTURES;
if(evidence)await mkdir(evidence,{recursive:true});
async function check(){
 const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 page.setDefaultTimeout(90000);
 const source=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8'),site="  if (document.hidden) st.status = 'hidden';",draw="    scene.frame(dt, rearViewFrame(now));";
 assert.equal(source.split(site).length,2);assert.equal(source.split(draw).length,2);
 const instrumented=source.replace(draw,"    if(!window.__lessonQA || window.__lessonQA.paint)scene.frame(dt,rearViewFrame(now));").replace(site,`
  window.__lessonQA={paint:false,autoDriver:null,run(n,paint=false){frameStepForTest=1000/60;this.paint=paint;
    for(let i=0;i<n;i++){if(raf){cancelAnimationFrame(raf);raf=0;}if(this.autoDriver&&drive?.race)drive.setInput(this.autoDriver(track,drive.session.params,drive.view()));loop(performance.now());}
    if(raf){cancelAnimationFrame(raf);raf=0;}this.paint=false;}};
`+site);
 await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'application/javascript',body:instrumented}));
 const run=(n,draw=false)=>page.evaluate(([n,d])=>__lessonQA.run(n,d),[n,draw]);
 const capture=async(name,size=null)=>{
  if(!evidence)return;
  if(size)await page.setViewportSize(size);
  // Wait for the actual game canvas and response to resize, not a fabricated
  // snapshot. Native keyboard/touch assertions below are independent of capture.
  await page.evaluate(()=>document.fonts.ready);await run(1,true);
  await page.screenshot({path:evidence+'/'+name+'.jpg',type:'jpeg',quality:86});
 };
 const design={width:1280,height:720},mobile={width:844,height:390};
 const state=()=>page.evaluate(()=>__agp3d.snapshot());
 const enter=async n=>{await page.goto(origin+'?view=3d&race=1&academy='+n,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__lessonQA&&document.getElementById('academy-coach'));await run(2);};
 await enter(1);
 // Actual layout and inputs on the original game view, not just rendered lesson cards.
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1280,720],[1366,768]]){
  await page.setViewportSize({width,height});await run(1);
  const boxes=await page.evaluate(()=>{
   const b=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];};
   return {coach:b(document.querySelector('.ac-coach')),pedals:[...document.querySelectorAll('#pads [data-control]')].map(b),screen:[innerWidth,innerHeight]};
  });
  assert.equal(await page.locator('#view3d-minimap').isVisible(),false);
  assert.equal(await page.locator('.ac-track-brand').isVisible(),true);
  assert.equal(await page.locator('.ac-ribbon').isVisible(),true);
  assert.equal(await page.locator('#view3d-drive #ac-restart').isVisible(),true);
  for(const id of ['view3d-view','view3d-pause','ag07-sound'])assert.ok(await page.locator('#'+id).isVisible(),id);
  const [x,y,X,Y]=boxes.coach;assert.ok(x>=0&&y>=0&&X<=width+1&&Y<=height+1);
  for(const [x1,y1,x2,y2] of boxes.pedals)assert.ok(x>=x2||x1>=X||y>=y2||y1>=Y,'coach obscures pedal');
 }
 await page.setViewportSize({width:844,height:390});await run(1);
 await capture('lesson01-accelerate-1280',design);
 await page.setViewportSize(mobile);await run(1);
 const before=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('agp:academy:'))));
 const initialView=(await state()).view;
 await page.locator('#view3d-view').tap();assert.notEqual((await state()).view,initialView);
 await page.locator('#view3d-view').tap();assert.equal((await state()).view,initialView);
 await page.locator('#view3d-pause').tap();await page.getByRole('dialog').waitFor();const stopped=(await state()).drive.tick;
 await run(8);assert.equal((await state()).drive.tick,stopped);await page.getByRole('button',{name:'경기 재개'}).tap();
 await page.locator('#ag07-sound').tap();await run(1);assert.equal(typeof (await state()).ag06.settings.ag07Sound,'boolean');
 await page.locator('#ac-restart').tap();await page.waitForFunction(()=>window.__agp3d?.snapshot()?.academy?.phase===0&&window.__lessonQA);await run(2);
 const cdp=await page.context().newCDPSession(page);
 const gas=await page.locator('#pads [data-control=throttle]').boundingBox();
 const touch={x:gas.x+gas.width/2,y:gas.y+gas.height/2,id:1};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
 await run(255);assert.equal((await state()).academy.phase,1);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 // CDP can ACK before the compositor delivers pointercancel (especially on
 // software WebGL). Observe the real tracker, then test the very next physics tick.
 await page.waitForFunction(()=>__agp3d.snapshot().drive.pointers===0);
 await run(1);
 assert.equal((await state()).drive.input.throttle,0);
 await page.keyboard.down('ArrowLeft');await run(12);await page.keyboard.up('ArrowLeft');
 assert.equal((await state()).academy.phase,2);
 await page.keyboard.down('ArrowRight');await run(20);await page.keyboard.up('ArrowRight');
 assert.equal((await state()).academy.phase,3);
 await capture('lesson01-approach-1280',design);
 for(let i=0;i<80&&(await state()).academy.targetDistanceM>22;i++)await run(3);
 await capture('lesson01-brake-1280',design);await capture('academy-drive-844',mobile);
 assert.ok((await state()).academy.target.end>(await state()).academy.target.start);
 await page.setViewportSize(mobile);await run(1);
 // The paint is fixed in world metres, not attached to the car. Coast into
 // its independently observed real boundaries before braking with a native key.
 for(let i=0;i<130&&!(await state()).academy.targetInside;i++)await run(3);
 const inZone=await state();assert.equal(inZone.academy.targetInside,true,JSON.stringify(inZone.academy));
 await page.keyboard.down('ArrowDown');await run(500);await page.keyboard.up('ArrowDown');
 assert.equal((await state()).academy.done,true);await page.getByRole('heading',{name:'기본 조작 완료'}).waitFor();
 await capture('lesson01-complete-1280',design);await page.setViewportSize(mobile);
 assert.equal(await page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass1')),'1');
 // A real lesson is voluntary, neither carries over a previous run nor touches season.
 await page.locator('.ac-done a[href="./academy.html"]').tap();await page.locator('#academy-lessons .completed').waitFor();
 assert.equal(await page.locator('#academy-count').innerText(),'1 / 8');
 if(process.env.AGP_ACADEMY_DRIVE_FOCUS==='stop'){
  assert.deepEqual(errors,[]);console.log('PASS focused real stopping zone, native input, camera/pause/restart, five HUD sizes');return;
 }
 // Rotation safety uses the real game's clear-on-orientation-change path.
 await enter(1);await page.keyboard.down('ArrowUp');await run(2);
 await page.evaluate(()=>window.dispatchEvent(new Event('orientationchange')));await run(1);
 assert.equal((await state()).drive.input.throttle,0);
 await page.keyboard.up('ArrowUp');
 await enter(5);const picker=page.locator('#race-augment-overlay');await run(1);
 await picker.getByRole('button',{name:'수업 목록'}).waitFor();
 await capture('lesson05-cards-1280',design);await page.setViewportSize(mobile);
 await picker.locator('[data-roll="0"]').tap();await run(1);
 await picker.locator('[data-pick="0"]').tap();await picker.locator('#confirm').tap();await page.waitForFunction(()=>__agp3d.snapshot().raceSelection.owned.length===1);await run(2);
 const pickResult=await state();
 assert.equal(pickResult.academy.phase,2,JSON.stringify({s:pickResult.raceSelection,lesson:pickResult.academy,notice:await picker.locator('#notice').textContent()}));
 await page.keyboard.down('ArrowUp');await run(820);await page.keyboard.up('ArrowUp');
 const ontrack=await state();assert.equal(ontrack.academy.done,true,JSON.stringify({a:ontrack.academy,offer:ontrack.raceSelection,drive:ontrack.drive.input,speed:ontrack.drive.speed}));
 for(const n of [6,7]){await enter(n);await page.keyboard.down('ArrowUp');await run(900);await page.keyboard.up('ArrowUp');const s=await state();assert.ok(s.academy.done,JSON.stringify(s.academy));}
 await enter(2);await run((await state()).ag07.launch.goTick+10);await page.keyboard.down('ArrowUp');await run(18);await page.keyboard.up('ArrowUp');assert.equal((await state()).academy.done,true);
 // #146: 30초 준비 시간은 물리 0틱, 실제 가속 1틱은 여전히 미수료.
 await enter(4);await run(1800);assert.equal((await state()).drive.race.tick,0);
 await page.keyboard.down('ArrowUp');await run(2);assert.equal((await state()).drive.race.tick,1);await page.keyboard.up('ArrowUp');await run(400);
 {const s=(await state()).academy;assert.equal(s.done,false);assert.equal(s.phase,0);assert.equal(s.failed,true);}
 assert.equal(await page.locator('#academy-coach').getAttribute('data-failed'),'true');
 await page.locator('#academy-coach').getByRole('link',{name:/다시|재시작/}).waitFor();
 if(evidence){await run(1,true);await page.screenshot({path:evidence+'/academy-lesson4-retry-844.jpg',type:'jpeg',quality:77});}
 assert.equal(await page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass4')),null);
 // 정상 완료: 실제 키로 가속해 추월하고, 조향·제동 없이 가속만 놓아 보내 준다.
 await enter(4);await run(1800);assert.equal((await state()).drive.race.tick,0);await page.keyboard.down('ArrowUp');
 for(let i=0;i<40&&(await state()).academy.phase===0;i++)await run(5);
 assert.equal((await state()).academy.phase,1);await run(12);await page.keyboard.up('ArrowUp');
 for(let i=0;i<130&&(await state()).academy.done===false;i++){
  if(await page.locator('.ag07-blue-flag').isVisible()){await capture('lesson04-yield-1280',design);break;}
  await run(4);
 }
 await page.setViewportSize(mobile);await run(1100);
 {const s=(await state()).academy;assert.ok(s.done,JSON.stringify(s));}
 assert.equal(await page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass4')),'1');
 // The other three courses have deterministic engine completion tests. Also
 // verify their actual AG07 admission/coach through the shared route.
 for(const [n,control] of [[3,'brake'],[4,'throttle'],[8,'pick']]){
   await enter(n);const snapshot=await state();
   assert.equal(snapshot.academy.phase,0);assert.equal(snapshot.academy.done,false);
   if(n===3)await capture('lesson03-corner-1280',design);
   if(n===4)await capture('lesson04-pass-1280',design);
   if(n!==8)assert.equal(snapshot.academy.control,control);
   else {assert.equal(snapshot.raceSelection.offer?.candidates.length,3);assert.equal(snapshot.raceSelection.totalLaps,1);assert.equal(snapshot.raceSelection.stopTick,0);}
 }
 // Actual one-lap finish. Only the benchmark's driving input is scripted here;
 // classification, augment, reaction clock and completion stay in the real engine.
 // This is not a novice playthrough or evidence of human completion time.
 await picker.locator('[data-pick="0"]').click();await picker.locator('#confirm').click();
 await page.waitForFunction(()=>__agp3d.snapshot().raceSelection.owned.length===1);
 await run((await state()).ag07.launch.goTick+2);await page.keyboard.down('ArrowUp');await run(8);await page.keyboard.up('ArrowUp');
 await page.evaluate(async()=>{const {aiDecide,AI_BASIC}=await import('./js/sim/ai.js');__lessonQA.autoDriver=(t,p,v)=>aiDecide(t,p,v,AI_BASIC,.45,null,4,Infinity,0);});
 for(let i=0;i<50&&!((await state()).academy.done||(await state()).academy.failed);i++)await run(200);
 assert.equal((await state()).academy.done,true,JSON.stringify((await state()).academy));
 await page.getByRole('heading',{name:'교육 수료'}).waitFor();
 const passCount=await page.evaluate(()=>Object.keys(localStorage).filter(k=>/^agp:academy:v1:pass[1-8]$/.test(k)&&localStorage.getItem(k)==='1').length);
 if(passCount<8){assert.ok((await page.locator('.ac-license-remaining').innerText()).includes(passCount+' / 8'));assert.ok(!(await page.locator('.ac-complete-tag').innerText()).includes('ISSUED'));}
 await capture('lesson08-final-1280',design);
 const after=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('agp:academy:'))));
 assert.deepEqual(after,before);assert.deepEqual(errors,[]);
 console.log('PASS real AG07 Harbor: native touch throttle/cancel → keyboard steering & braking → lesson 1 pass; actual picker single reroll/confirm, driven effect → lesson 5 pass. Real C01 evolution/synergy, damage/clean repair and lights-out start passed. Final Harbor lap classified with a scripted driver; no official storage changed.');
}
try{await check();}finally{await browser.close();srv.close();}
