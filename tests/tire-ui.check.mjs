// Software Chromium only. Real AG07 assets, normal augment choices and tire
// transactions. The optional test-only input sampling runs production ticks.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,mkdirSync} from 'node:fs';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const sizes=[[667,320,59,21],[844,390,47,21],[1194,834,0,0],[1366,768,0,0]];
const shots=process.env.AGP_TIRE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
async function main(){
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1,reducedMotion:'reduce'});
  page.setDefaultTimeout(35000);
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Page error:',e.message);});
  const cdp=await page.context().newCDPSession(page);
  const resize=async([width,height,inset,bottom])=>{
    await page.setViewportSize({width,height});await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:inset,right:inset,top:0,bottom}});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  };
  await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>{
    const src=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
    const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
    assert.equal(src.split(at).length,2);assert.equal(src.split(draw).length,2);
    const hook=`window.__tireQA=(()=>{
      const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
      let skip=false,once=true;
      return { draw:()=>{if(skip||!once)return false;once=false;return true;}, redraw(){once=true;}, async pilot(){
        const {createAiDriver}=await import('../sim/ai.js');
        const {setDriver}=await import('../sim/race.js');
        setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});
        frameStepForTest=1000/60;
      },
      run(n){
        stop();skip=true;
        try{for(let i=0;i<n;i++){loop(performance.now());stop();if(drive.selection.held||raceResults.snapshot().phase==='complete')break;}}
        finally{skip=false;}
        loop(performance.now());
      },
      get(){return {tick:drive.race.tick,mode:scene.view,finished:raceResults.snapshot().phase,
        selection:!!drive.selection.held,remaining:tireUi?.resultLabel(drive.carId)};}
      };
    })();`;
    return route.fulfill({contentType:'text/javascript',body:src.replace(draw,'    if(!window.__tireQA||window.__tireQA.draw())scene.frame(dt,rearViewFrame(now));').replace(at,hook+at)});
  });
  const query='?view=3d&race=1&course=harbor-ring&launchSeed=59&seasonSeed=42&dpr=1';
  const aug=page.locator('#race-augment-overlay');
  const chooseCard=async()=>{await aug.locator('.card').first().tap();await aug.locator('#confirm').tap();};
  const shot=async name=>{if(shots){await page.evaluate(()=>{__tireQA.redraw();return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});await page.screenshot({path:shots+'/'+name+'.png',timeout:18000});}};
  await page.goto(base+query+'&tires=1',{waitUntil:'domcontentloaded'});
  await aug.locator('.card').first().waitFor({timeout:90000}).catch(async e=>{console.error('Initial page:', await page.evaluate(()=>({text:document.body.innerText.slice(-1300),snapshot:window.__agp3d?.snapshot?.().reason})));throw e;});
  assert.equal(await page.locator('#ag07-tire-picker[open]').count(),0);
  await page.waitForFunction(()=>window.__tireQA&&window.__agp3d?.snapshot().firstFrameMs!==null);console.log("first 3D frame");
  await chooseCard();console.log("first augment equipped");
  const dlg=page.locator('#ag07-tire-picker');
  await dlg.waitFor({state:'visible'});console.log('tire chooser visible');
  const chip=page.locator('.tire-badge'),confirm=dlg.locator('.tire-lock');
  assert.equal(await confirm.isDisabled(),true);
  for(const s of sizes){
    await resize(s);
    const fit=await dlg.evaluate(d=>{
      const rr=n=>{const x=n.getBoundingClientRect();return {x:x.x,y:x.y,w:x.width,h:x.height,r:x.right,b:x.bottom};};
      const drect=rr(d), cards=[...d.querySelectorAll('label')].map(rr),button=rr(d.querySelector('button'));
      return {drect,cards,button,vw:innerWidth,vh:innerHeight,ok:drect.x>=0&&drect.r<=innerWidth+.5&&drect.b<=innerHeight+.5&&cards.every(c=>c.w>=90&&c.y>=drect.y&&c.b<=button.y+.5)
        &&cards.slice(1).every((c,i)=>c.x>=cards[i].r)&&button.b<=drect.b+.5};
    });
    assert.ok(fit.ok,'picker layout '+s+' '+JSON.stringify(fit));assert.equal((await page.evaluate(()=>__tireQA.get())).tick,0);
  }
  await resize(sizes[1]);await dlg.getByRole('radio',{name:/미디엄/}).check();await shot('tire-selection-844');
  console.log('picker screens tested');await confirm.tap();await dlg.waitFor({state:'hidden'});await chip.waitFor();
  assert.match(await chip.getAttribute('aria-label'),/미디엄.*100%/);
  console.log('tire confirmed');await page.evaluate(()=>__tireQA.pilot());
  await page.evaluate(()=>__tireQA.run(1200));
  await page.waitForFunction(()=>__tireQA.get().tick>=1000);
  assert.ok(!/100\.0%/.test((await page.evaluate(()=>__tireQA.get())).remaining));
  const compactViews=[];
  for(const s of sizes){
    await resize(s);
    for(const mode of ['cockpit','tcam']){
      if(await page.evaluate(()=>__tireQA.get().mode)!==mode)await page.locator('#view3d-view').tap();
      await page.waitForFunction(m=>__tireQA.get().mode===m,mode);
      const fits=await chip.evaluate(b=>{
        const r=b.getBoundingClientRect(),collision=n=>{const t=n.getBoundingClientRect();return t.width>0&&t.height>0&&r.left<t.right&&r.right>t.left&&r.top<t.bottom&&r.bottom>t.top;};
        const blockers=['.ag06-laplabel','.ag06-lap-value','.ag06-current','#view3d-minimap','#view3d-rear-mirror','#pads button','.ag06-speed','.ag06-owned-dock'];
        return {visible:r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth,overlap:blockers.filter(sel=>[...document.querySelectorAll(sel)].some(collision))};
      });
      assert.ok(fits.visible,s+'/'+mode);assert.deepEqual(fits.overlap,[],s+'/'+mode);compactViews.push(s[0]+'/'+mode);
      if(s[0]===844&&mode==='cockpit')await shot('tire-driving-844');
    }
  }
  console.log('HUD layouts tested');await page.locator('#view3d-pause').tap();
  const detail=page.locator('.tire-detail');await detail.waitFor();assert.match(await detail.innerText(),/미디엄.*잔여/);assert.match(await detail.innerText(),/그립.*제동/);
  await page.locator('[data-ag06-action=resume]').click();
  console.log('pause detail tested');let choices=1;
  for(let i=0;i<130;i++){
    const state=await page.evaluate(()=>{__tireQA.run(700);return __tireQA.get();});
    if(state.finished==='complete')break;
    if(state.selection){await chooseCard();choices++;}
  }
  const rows=page.locator('#race-results .race-result-tire');
  assert.equal(await rows.count(),8);assert.equal(choices,4);
  assert.match(await rows.first().innerText(),/잔여 \d+\.\d%/);
  const finish=await page.locator('#race-results-summary').innerText();assert.match(finish,/39점/);
  await page.goto(base+query+'&tires=0',{waitUntil:'domcontentloaded'});
  await aug.locator('.card').first().waitFor();await chooseCard();
  assert.equal(await page.locator('#ag07-tire-picker,.tire-badge').count(),0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({renderer:'software Chromium',picker:sizes.map(s=>s.slice(0,2)),hud:compactViews,finish,choices,results:8,off:true,errors},null,2));
}
try{await main();}finally{await browser.close();await new Promise(r=>server.close(r));}
