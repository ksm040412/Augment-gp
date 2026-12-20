// Actual game picker/physics/AG07 renderer. Test-only driver and render sampling;
// no state injections, grants, lap skips or invented progression. Not a device benchmark.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer(0),
      url='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const p=await browser.newPage({viewport:{width:667,height:320},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    const proto=(window.AudioContext??window.webkitAudioContext).prototype,orig=proto.createOscillator;
    window.__evoNotes=[];
    proto.createOscillator=function(...args){
      const osc=orig.apply(this,args),param=osc.frequency,set=param.setValueAtTime;
      param.setValueAtTime=function(value,time){if(value===1046.5)window.__evoNotes.push(value);return set.call(this,value,time);};return osc;
    };
  });
  await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch();let body=await response.text();
    const render='    scene.frame(dt, rearViewFrame(now));',install='  if (document.hidden) st.status';
    assert.equal(body.split(render).length,2);assert.equal(body.split(install).length,2);
    body=body.replace(render,'    if(!window.__evoQA || window.__evoDraw)scene.frame(dt, rearViewFrame(now));')
      .replace(install,`
    window.__attachEvoQA=async()=>{
      const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
      setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track),{log:false});
      const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};stop();frameStepForTest=1000/60;
      window.__evoQA={step(draw=false){stop();window.__evoDraw=draw;loop(performance.now());stop();},held:()=>drive.selection.held,
        tick:()=>drive.race.tick};
    };\n`+install);
    await route.fulfill({response,body});
  });
  await p.goto(url+'?view=3d&race=1&track=harbor-ring&seasonSeed=6&launchSeed=59&cam=cockpit');
  const overlay=p.locator('#race-augment-overlay'),card=overlay.locator('.card[data-card-id=C06]'),badge=p.locator('.ag06-owned-cards [data-card-id=C06]');
  await card.waitFor({timeout:60000});await p.evaluate(()=>window.__attachEvoQA());
  assert.equal(await card.locator('.evo-choice').innerText(),'진화 가능 · 3랩');
  await card.tap();await overlay.locator('#detail').tap();
  assert.match(await overlay.locator('#dialog').innerText(),/정상 랩 완료 3랩/);
  await overlay.locator('#detail-back').tap();await overlay.locator('#confirm').tap();
  const tick=()=>p.evaluate(()=>__evoQA.tick());
  const step=n=>p.evaluate(n=>{for(let i=0;i<n;i++)__evoQA.step(i===n-1);},n);
  await step(4);assert.equal(await badge.getAttribute('data-evolution'),'tracking');
  const steps=[];
  for(let n=0;n<60;n++){
    const s=await p.evaluate(()=>{
      for(let i=0;i<360;i++){
        if(__evoQA.held()&&!document.querySelector('#race-augment-overlay').hidden)return {type:'offer',tick:__evoQA.tick()};
        const boost=document.querySelector('.ag07-augment-notice:not([hidden]) [data-effect=evolution]');
        if(boost)return {type:'evolved',tick:__evoQA.tick(),notice:boost.textContent};
        __evoQA.step(false);
      }
      return {type:'drive',tick:__evoQA.tick()};
    });
    if(s.type==='offer'){
      const next=overlay.locator('.card').first();
      await next.tap();await overlay.locator('#confirm').tap();await step(125);
    }
    if(s.type==='evolved'){steps.push(s);break;}
  }
  assert.equal(steps.length,1,'normal race reaches a real C06 evolution');assert.match(steps[0].notice,/진화 완료재점화/);
  await step(1);
  assert.equal(await badge.getAttribute('data-evolution'),'complete');
  assert.match(await badge.getAttribute('aria-label'),/재점화.*진화 완료/);assert.ok(await badge.locator('.ag07-evo-mark').isVisible());
  const notes=await p.evaluate(()=>__evoNotes.length);assert.equal(notes,1,'one distinct evolution tone reached the active Web Audio oscillator');
  const intersects=await p.evaluate(()=>{
    const a=document.querySelector('.ag06-owned-cards').getBoundingClientRect(), b=document.querySelector('[data-control=brake]').getBoundingClientRect();
    return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;});
  assert.equal(intersects,false);
  await p.locator('#view3d-pause').tap();
  await p.locator('#ag06-pause-menu [data-ag06-action=owned]:visible').tap();
  const detail=p.locator('.ag06-owned-full-card[data-card-id=C06]');
  assert.match(await detail.innerText(),/재점화/);assert.match(await detail.innerText(),/5초간 가속 \+25%/);
  const t=await tick();await step(25);assert.equal(await tick(),t);assert.equal(await p.evaluate(()=>__evoNotes.length),notes);
  if(process.env.AGP_EVO_UI_SHOT)await p.screenshot({path:process.env.AGP_EVO_UI_SHOT+'-pause.png'});
  assert.deepEqual(errors,[]);console.log(JSON.stringify({entry:'Harbor / cockpit',viewport:'667x320',picker:'3랩',...steps[0],toneCount:notes,pauseTick:t,brakeOverlap:false,pageErrors:errors}));
}finally{await browser.close();server.close();}
