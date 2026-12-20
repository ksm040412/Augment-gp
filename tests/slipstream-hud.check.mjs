// Actual trial physics + GPU software renderer. Test-only drawing sampler and
// player-seat AI proxy; no teleports, forced wake, or fake DOM telemetry.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const out=process.env.AGP_SLIPSTREAM_SHOTS;
if(out)mkdirSync(out,{recursive:true});
try{
  const page=await browser.newPage({viewport:{width:667,height:320},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const src=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
    const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
    assert.equal(src.split(at).length,2);
    assert.equal(src.split(draw).length,2);
    const injection=`window.__wakeQa=(()=>{
      const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
      let sampled=false,firstPaint=false;
      return {draw(){if(firstPaint||sampled)return false;firstPaint=true;return true;}, async attach(){
        stop();sampled=true;frameStepForTest=1000/60;
        const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
        setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});
      }, sample(n){
        stop();
        for(let i=0;i<n;i++){
          loop(performance.now());stop();
          if(!root.querySelector('#ag07-slipstream').hidden || drive.selection?.held)break;
        }
        return !root.querySelector('#ag07-slipstream').hidden;
      }, paint(view){
        stop();scene.setView(view);labelViews();updateDash();
        scene.frame(0,rearViewFrame(performance.now()));
      }, beginCapture(){
        stop();
        const paint=now=>{scene.frame(0,rearViewFrame(now));raf=requestAnimationFrame(paint);};
        raf=requestAnimationFrame(paint);
      }, endCapture:stop};
    })();`;
    return route.fulfill({contentType:'text/javascript',body:src.replace(draw,
      '    if(!window.__wakeQa||window.__wakeQa.draw())scene.frame(dt,rearViewFrame(now));').replace(at,injection+at)});
  });
  const root='http://127.0.0.1:'+server.address().port+BASE;
  await page.goto(root+'?view=3d&race=1&track=harbor-ring&round=3&diff=normal&seasonSeed=43921&launchSeed=59&slipstream=1&dpr=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__wakeQa&&__agp3d.snapshot().firstFrameMs!==null||window.__agp3d?.snapshot?.().reason,null,{timeout:120000})
    .catch(async error=>{console.error('Boot state:',await page.evaluate(()=>({hook:!!window.__wakeQa,s:window.__agp3d?.snapshot?.(),body:document.body.innerText.slice(0,500)})),errors);throw error;});
  const boot=await page.evaluate(()=>__agp3d.snapshot());
  assert.equal(boot.reason,null,boot.detail);
  console.log('HUD: actual AG07 scene loaded, trial option admitted');
  await page.evaluate(()=>__wakeQa.attach());
  const overlay=page.locator('#race-augment-overlay');
  let active=false;
  for(let i=0;i<30&&!active;i++){
    if(await overlay.isVisible()){
      await page.keyboard.press('Digit1');
      await overlay.locator('#confirm').click();
      console.log('HUD: actual card equipped');
    }
    active=await page.evaluate(()=>__wakeQa.sample(1500));
  }
  console.log('HUD: sampled committed ticks, active:',active);
  assert.equal(active,true,'found genuine positive relief during AG07 race');
  const cdp=await page.context().newCDPSession(page);
  for(const [width,height,inset] of [[667,320,45],[844,390,35],[1194,834,0],[1366,768,0]]){
    await page.setViewportSize({width,height});
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:inset,right:inset,top:0,bottom:inset?15:0}});
    for(const view of ['cockpit','tcam']){
      const state=await page.evaluate(view=>{
        __wakeQa.paint(view);
        const hud=document.querySelector('#ag07-slipstream'),box=hud.getBoundingClientRect();
        const speed=hud.parentElement.getBoundingClientRect(),meter=hud.querySelector('meter');
        const overlap=[...document.querySelectorAll('button')].filter(e=>{
          const r=e.getBoundingClientRect();
          return r.width&&r.height&&box.left<r.right&&box.right>r.left&&box.top<r.bottom&&box.bottom>r.top;
        }).map(b=>b.id);
        return {shown:!hud.hidden,inside:box.left>=speed.left&&box.right<=speed.right&&box.top>=speed.top&&box.bottom<=speed.bottom,
          viewport:box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight,
          overlap,value:meter.value,wake:__agp3d.snapshot().drive.race.slipstream};
      },view);
      assert.equal(state.shown,true);assert.equal(state.inside,true);assert.equal(state.viewport,true);
      assert.deepEqual(state.overlap,[]);assert.ok(state.wake.deltaAccel>0);
      assert.equal(state.value,Math.round(state.wake.level*100));
      console.log('HUD viewport verified:',width,height,view,'gauge',state.value);
      if(out&&width===844){
        await page.evaluate(()=>__wakeQa.beginCapture());
        try{await page.screenshot({path:out+'/'+view+'.png',timeout:25000});}
        catch(error){console.warn('Optional screenshot was not captured:',String(error.message??error));}
        finally{await page.evaluate(()=>__wakeQa.endCapture());}
      }
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: real positive wake in software Chromium; compact telemetry in four sizes and both views.');
}finally{
  await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));
}
