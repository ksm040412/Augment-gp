// Browser regression for Academy lesson 04 / PR #146. Run in local Chromium with
// NODE_PATH pointing to Playwright; AGP_CHROMIUM may point to its executable.
// Real DOM inputs, race physics and blue flag; only the game clock/paint are driven
// by the fixture. No state injection, direct setInput, rewind or synthetic reward.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),origin='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(45000);
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const source=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
  const hook="  if (document.hidden) st.status = 'hidden';",paint='    scene.frame(dt, rearViewFrame(now));',raf='requestAnimationFrame(loop)';
  assert.equal(source.split(hook).length,2);assert.equal(source.split(paint).length,2);assert.equal(source.split(raf).length,3);
  const instrumented=source.replaceAll(raf,'0 /* test-owned frame clock */').replace(paint,'    if (st.frames===0) scene.frame(dt,rearViewFrame(now));').replace(hook,`
    frameStepForTest=1000/60;
    let qaFrames=0,qaSawFlag=false;
    window.__l4={
      run(n){for(let i=0;i<n;i++){loop(++qaFrames*1000/60);qaSawFlag ||= drive.race.blueFlags?.get(drive.carId)?.id==='car-2';}},
      read(){return {frames:qaFrames,tick:drive.race.tick,phase:academy.snapshot().phase,done:academy.snapshot().done,failed:academy.snapshot().failed,
        waiting:academy.snapshot().waitingForManual,pointers:touch.count(),steps:stepsTotal,autoSetting:ag06State.autoAccel,throttle:drive.lastFrame?.throttle??0,
        flag:qaSawFlag,passes:drive.race.overtakes.log.map(({passerId,passedId})=>[passerId,passedId]),
        shown:[{id:drive.carId,...drive.poses()},...drive.others()].map(({id,prev,cur})=>[id,[prev.x,prev.y,prev.heading],[cur.x,cur.y,cur.heading]]),
        cars:drive.race.cars.map(({id,contact,session:s})=>[id,s.car.x,s.car.y,s.car.heading,s.car.vx,s.car.vy,s.dist,s.tick,contact.count])};}}
  `+hook);
  await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'application/javascript',body:instrumented}));
  await page.goto(origin+'academy.html');
  const prefs='augment-gp.ag07-controls.v1',saved=JSON.stringify({camera:'cockpit',ag07Sound:false,ag07Volume:'quiet',rearView:true});
  await page.evaluate(([key,bytes])=>{localStorage.setItem(key,bytes);localStorage.setItem('agp:academy:v1:pass1','1');},[prefs,saved]);
  const official=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('agp:academy:'))));
  const previous=await official(),getPass=()=>page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass4'));
  const waitReady=()=>page.waitForFunction(()=>window.__l4&&document.querySelector('#academy-coach'));
  const visit=async()=>{await page.goto(origin+'?view=3d&race=1&academy=4');await waitReady();};
  const run=n=>page.evaluate(n=>__l4.run(n),n),read=()=>page.evaluate(()=>__l4.read());
  const restart=async()=>{await Promise.all([page.waitForNavigation(),page.locator('#ac-restart').tap()]);await waitReady();};
  const btn=name=>page.getByRole('button',{name,exact:true});
  async function requestAuto(){
    await page.locator('#view3d-pause').tap();await btn('설정').tap();
    const toggle=page.locator('[data-ag06-setting="autoAccel"]');
    await toggle.scrollIntoViewIfNeeded();
    const box=await toggle.boundingBox();assert.ok(box);
    // Native tap, including on disabled controls. No programmatic setting/event.
    await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
    const selected=await toggle.getAttribute('aria-checked');
    assert.equal(selected,'false');assert.ok(await toggle.isDisabled(),'disabled only for this manual drill');
    assert.match(await toggle.getAttribute('title'),/수동|직접/);
    assert.equal(selected,String((await read()).autoSetting),'UI must not falsely report preference');
    await btn('일시정지 메뉴로 돌아가기').tap();await btn('경기 재개').tap();
    return selected;
  }
  async function unchanged(s,n){
    await run(n);const after=await read();
    assert.equal(after.frames,s.frames+n);assert.equal(after.tick,s.tick,'race advanced before first deliberate throttle');
    assert.deepEqual(after.cars,s.cars,'player/AI position, velocity, rotation, distance, tick or contact changed while reading');
    assert.equal(after.waiting,true);assert.deepEqual(after.shown,s.shown);
    for(const [id,p,q] of after.shown){const physical=after.cars.find(c=>c[0]===id).slice(1,4);assert.deepEqual(p,physical);assert.deepEqual(q,physical);}
    assert.equal(after.steps,s.steps);assert.deepEqual(after.passes,s.passes);assert.equal(after.flag,false);
    assert.equal(after.phase,0);assert.equal(after.failed,false);assert.equal(after.done,false);
  }
  await visit();const before=await read();
  // Reviewer's exact ON → 140 frames → OFF → 655 frames sequence. On this
  // drill both real taps are blocked; neither advances or fails the staged race.
  const preStartSetting=await requestAuto();await unchanged(before,140);
  const at140=await read();await requestAuto();await unchanged(at140,655);
  assert.equal(await getPass(),null);console.log('PASS auto ON tap → 140 frames → OFF tap → 655: 0 ticks, no pass/flag.');
  const afterSequence=await read();
  const releaseGas=await page.locator('#pads [data-control=throttle]').boundingBox();
  await page.touchscreen.tap(releaseGas.x+releaseGas.width/2,releaseGas.y+releaseGas.height/2); // up before any physics frame
  await unchanged(afterSequence,1800); // 30 seconds @ 60Hz. Includes paused menu/resume then zero-input driving frames.
  await page.keyboard.down('ArrowLeft');await page.keyboard.down('ArrowDown');await unchanged(await read(),12);
  await page.keyboard.up('ArrowLeft');await page.keyboard.up('ArrowDown');
  assert.equal(await getPass(),null);assert.deepEqual(await official(),previous);
  // Begin with a trusted keyboard press; only one real physics tick may have
  // positive throttle from this press. Do not allow auto/coasting to pay for it.
  const startTick=(await read()).tick;await page.keyboard.down('ArrowUp');
  for(let i=0;i<4&&(await read()).tick===startTick;i++)await run(1);
  assert.equal((await read()).tick,startTick+1);assert.equal((await read()).waiting,false);await page.keyboard.up('ArrowUp');
  const postStartSetting=await requestAuto();
  await run(650);const negative=await read();
  assert.equal(negative.done,false);assert.equal(negative.phase,0);
  assert.equal(negative.failed,true,'inertia/automatic input must not credit the official pass');
  assert.equal(await getPass(),null);assert.deepEqual(await official(),previous);
  console.log('PASS 30s ready freeze + wrong inputs; native 1-tick press + auto ON requests rejected. Menu before/after:',preStartSetting,postStartSetting);
  // Real native touch after a fresh restart. Observe the official pass and flag
  // independently; a highlighted button or disappearance of the HUD is not proof.
  await restart();const fresh=await read();assert.equal(fresh.done,false);assert.equal(fresh.failed,false);assert.equal(fresh.phase,0);
  assert.deepEqual(fresh.cars,before.cars);assert.deepEqual(fresh.passes,[]);await unchanged(fresh,1800);
  const cdp=await page.context().newCDPSession(page),pedal=await page.locator('#pads [data-control=throttle]').boundingBox();
  assert.ok(pedal);const pt={id:9,x:pedal.x+pedal.width/2,y:pedal.y+pedal.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});
  await page.waitForFunction(()=>__l4.read().pointers===1);
  for(let i=0;i<45&&(await read()).phase===0;i++)await run(3);
  const pass=await read();assert.equal(pass.phase,1);assert.ok(pass.passes.some(([a,b])=>a==='car-0'&&b==='car-1'),'no official overtake');
  await run(15);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForFunction(()=>__l4.read().pointers===0);
  await run(1000);const yieldState=await read();assert.equal(yieldState.cars[0].at(-1),0);assert.equal(yieldState.flag,true);assert.equal(yieldState.done,true);assert.equal(yieldState.failed,false);
  await page.getByRole('heading',{name:'추월과 경기 매너 완료'}).waitFor();
  assert.equal(await getPass(),'1');
  assert.equal(await page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass1')),'1');
  assert.deepEqual(await official(),previous);
  console.log('PASS native touch after second 30s wait: official overtake, observed blue flag, no contact, completion stored only in academy.');
  // Guard against accidentally changing the shared settings control. Neither
  // lesson 01 nor the ordinary (non-Academy) AG07 practice uses the lesson-04
  // gate. These are the same browser controls, not a second fake menu.
  for(const [label,query] of [['another Academy lesson','?view=3d&race=1&academy=1'],['ordinary AG07 practice','?view=3d&race=1&track=aero-field&catalog=20&launchSeed=59']]){
    await page.goto(origin+query);await page.waitForFunction(()=>window.__l4&&window.__agp3d?.snapshot().ag06);await run(2);
    const route=await page.evaluate(()=>__agp3d.snapshot());
    if(label==='ordinary AG07 practice'){assert.equal(route.academy,undefined);assert.equal(route.ag07.practice,true);}
    await page.locator('#view3d-pause').tap();await btn('설정').tap();
    const other=page.locator('[data-ag06-setting="autoAccel"]');
    assert.ok(await other.isEnabled());await other.tap();assert.equal(await other.getAttribute('aria-checked'),'true');
    await btn('일시정지 메뉴로 돌아가기').tap();await btn('경기 재개').tap();await run(380);
    const driven=await page.evaluate(()=>__agp3d.snapshot().drive);
    assert.equal(driven.input.throttle,1,label+' feeds auto throttle');
    assert.equal(driven.frameInput.throttle,1,label+' physics sees the active frame');
    assert.equal(await getPass(),'1');assert.deepEqual(await official(),previous);
    console.log('PASS '+label+': automatic acceleration still selectable and effective.');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
