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
try{
 const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 page.setDefaultTimeout(90000);
 const source=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8'),site="  if (document.hidden) st.status = 'hidden';",draw="    scene.frame(dt, rearViewFrame(now));";
 assert.equal(source.split(site).length,2);assert.equal(source.split(draw).length,2);
 const instrumented=source.replace(draw,"    if(!window.__lessonQA || window.__lessonQA.paint)scene.frame(dt,rearViewFrame(now));").replace(site,`
  window.__lessonQA={paint:false,run(n,paint=false){frameStepForTest=1000/60;this.paint=paint;
    for(let i=0;i<n;i++){if(raf){cancelAnimationFrame(raf);raf=0;}loop(performance.now());}
    if(raf){cancelAnimationFrame(raf);raf=0;}this.paint=false;}};
`+site);
 await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'application/javascript',body:instrumented}));
 const run=(n,draw=false)=>page.evaluate(([n,d])=>__lessonQA.run(n,d),[n,draw]);
 const state=()=>page.evaluate(()=>__agp3d.snapshot());
 const enter=async n=>{await page.goto(origin+'?view=3d&race=1&academy='+n,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__lessonQA&&document.getElementById('academy-coach'));await run(2);};
 await enter(1);
 // Actual layout and inputs on the original game view, not just rendered lesson cards.
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
  await page.setViewportSize({width,height});await run(1);
  const boxes=await page.evaluate(()=>{
   const b=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];};
   return {coach:b(document.querySelector('.ac-coach')),pedals:[...document.querySelectorAll('#pads [data-control]')].map(b),screen:[innerWidth,innerHeight]};
  });
  const [x,y,X,Y]=boxes.coach;assert.ok(x>=0&&y>=0&&X<=width+1&&Y<=height+1);
  for(const [x1,y1,x2,y2] of boxes.pedals)assert.ok(x>=x2||x1>=X||y>=y2||y1>=Y,'coach obscures pedal');
 }
 await page.setViewportSize({width:844,height:390});await run(1);
 const before=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('agp:academy:'))));
 const cdp=await page.context().newCDPSession(page);
 const gas=await page.locator('#pads [data-control=throttle]').boundingBox();
 const touch={x:gas.x+gas.width/2,y:gas.y+gas.height/2,id:1};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
 await run(255);assert.equal((await state()).academy.phase,1);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await run(1);
 assert.equal((await state()).drive.input.throttle,0);
 await page.keyboard.down('ArrowLeft');await run(12);await page.keyboard.up('ArrowLeft');
 assert.equal((await state()).academy.phase,2);
 await page.keyboard.down('ArrowRight');await run(20);await page.keyboard.up('ArrowRight');
 assert.equal((await state()).academy.phase,3);
 if(evidence){await run(1,true);await page.screenshot({path:evidence+'/academy-drive-844.jpg',type:'jpeg',quality:77});}
 await page.keyboard.down('ArrowDown');await run(500);await page.keyboard.up('ArrowDown');
 assert.equal((await state()).academy.done,true);await page.getByRole('heading',{name:'기본 조작 완료'}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass1')),'1');
 // A real lesson is voluntary, neither carries over a previous run nor touches season.
 await page.locator('.ac-done a[href="./academy.html"]').tap();await page.locator('#academy-lessons .completed').waitFor();
 assert.equal(await page.locator('#academy-count').innerText(),'1 / 8');
 // Rotation safety uses the real game's clear-on-orientation-change path.
 await enter(1);await page.keyboard.down('ArrowUp');await run(2);
 await page.evaluate(()=>window.dispatchEvent(new Event('orientationchange')));await run(1);
 assert.equal((await state()).drive.input.throttle,0);
 await page.keyboard.up('ArrowUp');
 await enter(5);const picker=page.locator('#race-augment-overlay');await run(1);
 await picker.getByRole('button',{name:'수업 목록'}).waitFor();
 await picker.locator('[data-roll="0"]').tap();await run(1);
 await picker.locator('[data-pick="0"]').tap();await picker.locator('#confirm').tap();await page.waitForFunction(()=>__agp3d.snapshot().raceSelection.owned.length===1);await run(2);
 const pickResult=await state();
 assert.equal(pickResult.academy.phase,2,JSON.stringify({s:pickResult.raceSelection,lesson:pickResult.academy,notice:await picker.locator('#notice').textContent()}));
 await page.keyboard.down('ArrowUp');await run(820);await page.keyboard.up('ArrowUp');
 const ontrack=await state();assert.equal(ontrack.academy.done,true,JSON.stringify({a:ontrack.academy,offer:ontrack.raceSelection,drive:ontrack.drive.input,speed:ontrack.drive.speed}));
 for(const n of [6,7]){await enter(n);await page.keyboard.down('ArrowUp');await run(900);await page.keyboard.up('ArrowUp');const s=await state();assert.ok(s.academy.done,JSON.stringify(s.academy));}
 await enter(2);await run((await state()).ag07.launch.goTick+10);await page.keyboard.down('ArrowUp');await run(18);await page.keyboard.up('ArrowUp');assert.equal((await state()).academy.done,true);
 // #145 독립 검수 P2: 무입력 120틱 + 가속 1틱은 수료가 아니라 재도전 안내로 끝난다.
 await enter(4);await run(118);await page.keyboard.down('ArrowUp');await run(1);await page.keyboard.up('ArrowUp');await run(400);
 {const s=(await state()).academy;assert.equal(s.done,false);assert.equal(s.phase,0);assert.equal(s.failed,true);}
 assert.equal(await page.locator('#academy-coach').getAttribute('data-failed'),'true');
 await page.locator('#academy-coach').getByRole('link',{name:/다시|재시작/}).waitFor();
 if(evidence){await run(1,true);await page.screenshot({path:evidence+'/academy-lesson4-retry-844.jpg',type:'jpeg',quality:77});}
 assert.equal(await page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass4')),null);
 // 정상 완료: 실제 키로 가속해 추월하고, 조향·제동 없이 가속만 놓아 보내 준다.
 await enter(4);await page.keyboard.down('ArrowUp');
 for(let i=0;i<40&&(await state()).academy.phase===0;i++)await run(5);
 assert.equal((await state()).academy.phase,1);await run(12);await page.keyboard.up('ArrowUp');await run(1100);
 {const s=(await state()).academy;assert.ok(s.done,JSON.stringify(s));}
 assert.equal(await page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass4')),'1');
 // The other three courses have deterministic engine completion tests. Also
 // verify their actual AG07 admission/coach through the shared route.
 for(const [n,control] of [[3,'brake'],[4,'steer'],[8,'pick']]){
   await enter(n);const snapshot=await state();
   assert.equal(snapshot.academy.phase,0);assert.equal(snapshot.academy.done,false);
   if(n!==8)assert.equal(snapshot.academy.control,control);
   else {assert.equal(snapshot.raceSelection.offer?.candidates.length,3);assert.equal(snapshot.raceSelection.totalLaps,1);assert.equal(snapshot.raceSelection.stopTick,0);}
 }
 const after=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('agp:academy:'))));
 assert.deepEqual(after,before);assert.deepEqual(errors,[]);
 console.log('PASS real AG07 Harbor: native touch throttle/cancel → keyboard steering & braking → lesson 1 pass; actual picker single reroll/confirm, driven effect → lesson 5 pass. Real C01 evolution/synergy, damage/clean repair and lights-out start passed. No official storage changed.');
}finally{await browser.close();srv.close();}
