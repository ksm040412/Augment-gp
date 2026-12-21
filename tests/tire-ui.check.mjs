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
      let skip=false,once=true,inspect=()=>null,digest=()=>null;const seen={};const chip=()=>document.querySelector('.tire-badge');
      const observe=()=>{const b=chip();if(!b||b.hidden)return false;
        const small=b.textContent.includes('<1%'),worn=b.dataset.condition==='최대 마모';
        if(small&&!seen.small){seen.small={left:inspect(),hud:b.textContent,tick:drive.race.tick};}
        if(worn&&!seen.worn){seen.worn={left:inspect(),hud:b.textContent,tick:drive.race.tick};return true;}
        return false;};
      return { draw:()=>{if(skip||!once)return false;once=false;return true;}, redraw(){once=true;}, async pilot(){
        const {createAiDriver}=await import('../sim/ai.js');
        const {setDriver}=await import('../sim/race.js');
        const {tireView,tireSnapshot}=await import('../sim/tires.js');inspect=()=>tireView(drive.race,drive.carId)?.remaining;
        digest=()=>JSON.stringify([drive.race.tick,tireSnapshot(drive.race)]);
        setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});
        frameStepForTest=1000/60;
      },
      freezeProbe(kind){
        stop();skip=true;
        const prior=digest(),labels=[],startMs=preparation?.snapshot().remainingMs;
        let frames=0,same=true;
        try{while(frames<(kind==='prep'?150:130)){
          if(kind==='prep'&&!preparation.holding)break;
          if(kind==='choice'&&!drive.selection.held||kind==='pause'&&!paused)throw Error('Expected a frozen input stage');
          if(kind==='prep'&&!labels.includes(preparation.label))labels.push(preparation.label);
          loop(performance.now());stop();frames++;
          if(prior!==digest())same=false;
        }}
        finally{skip=false;loop(performance.now());}
        return {prior,frames,same,labels,startMs,afterLabel:preparation?.label};
      },
      run(n){
        stop();skip=true;
        try{for(let i=0;i<n;i++){loop(performance.now());stop();if(observe()||drive.selection.held||raceResults.snapshot().phase==='complete')break;}}
        finally{skip=false;}
        loop(performance.now());
      },
      get(){return {seen,tick:drive.race.tick,mode:scene.view,finished:raceResults.snapshot().phase,
        selection:!!drive.selection.held,remaining:tireUi?.resultLabel(drive.carId)};}
      };
    })();`;
    return route.fulfill({contentType:'text/javascript',body:src.replace(draw,'    if(!window.__tireQA||window.__tireQA.draw())scene.frame(dt,rearViewFrame(now));').replace(at,hook+at)});
  });
  const query='?view=3d&race=1&course=harbor-ring&launchSeed=59&seasonSeed=42&dpr=1';
  const aug=page.locator('#race-augment-overlay');
  // Verify that the control, not a covering layer, is under this touch. Do not wait for
  // compositor stability: a software WebGL draw can occupy many real-time frame budgets.
  const hitTap=async target=>{
    await target.waitFor({state:'visible'});
    const point=await target.evaluate(b=>{
      if(b.disabled)throw Error('Expected an enabled control: '+b.id);
      const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      const root=b.getRootNode(),hit=root.elementFromPoint(x,y),outer=document.elementFromPoint(x,y);
      if(!(b===hit||b.contains(hit))||(root.host&&outer!==root.host))throw Error('Touch target was covered: '+b.id+' at '+x+','+y);
      return {x,y};});
    await page.touchscreen.tap(point.x,point.y);
  };
  const chooseCard=async()=>{await hitTap(aug.locator('.card').first());await hitTap(aug.locator('#confirm:not(:disabled)'));};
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
  assert.match(await dlg.locator('[data-compound=soft] .tire-stats').innerText(),/\+8% → −6%/);
  assert.match(await dlg.locator('[data-compound=medium] .tire-stats').innerText(),/\+2% → −2%/);
  await resize(sizes[1]);await dlg.getByRole('radio',{name:/소프트/}).check();await shot('tire-selection-844');
  console.log('picker screens tested');await confirm.tap();await dlg.waitFor({state:'hidden'});await chip.waitFor();
  assert.match(await chip.getAttribute('aria-label'),/소프트.*100%/);
  console.log('tire confirmed');await page.evaluate(()=>__tireQA.pilot());
  await page.evaluate(()=>__tireQA.run(1200));
  await page.waitForFunction(()=>__tireQA.get().tick>=1000);
  assert.ok(!/100\.0%/.test((await page.evaluate(()=>__tireQA.get())).remaining));
  const compactViews=[];
  const checkHud=async(stage)=>{
  for(const s of sizes){
    await resize(s);
    for(const mode of ['cockpit','tcam']){
      if(await page.evaluate(()=>__tireQA.get().mode)!==mode)await page.locator('#view3d-view').tap();
      await page.waitForFunction(m=>__tireQA.get().mode===m,mode);
      const fits=await chip.evaluate(b=>{
        const r=b.getBoundingClientRect(),collision=n=>{const t=n.getBoundingClientRect();return t.width>0&&t.height>0&&r.left<t.right&&r.right>t.left&&r.top<t.bottom&&r.bottom>t.top;};
        const blockers=['.ag06-laplabel','.ag06-lap-value','.ag06-current','#view3d-minimap','#view3d-rear-mirror','#pads button','.ag06-speed','.ag06-owned-dock','.ag07-combo-strip','#view3d-bar button'];
        return {visible:r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth,overlap:blockers.filter(sel=>[...document.querySelectorAll(sel)].some(collision))};
      });
      assert.ok(fits.visible,s+'/'+mode);assert.deepEqual(fits.overlap,[],s+'/'+mode);compactViews.push(stage+'/'+s[0]+'/'+mode);
      if(s[0]===844&&mode==='cockpit')await shot('tire-'+stage+'-844');
    }
  }
  };
  await checkHud('driving');
  console.log('HUD layouts tested');await page.locator('#view3d-pause').tap();
  const detail=page.locator('.tire-detail');await detail.waitFor();assert.match(await detail.innerText(),/소프트.*잔여/);assert.match(await detail.innerText(),/그립.*제동/);
  const pausedWear=await page.evaluate(()=>__tireQA.freezeProbe('pause'));assert.ok(pausedWear.same&&pausedWear.frames===130);
  await page.locator('[data-ag06-action=resume]').click();
  assert.match(await detail.textContent(),/계속 주행할 수 있고.*추가 성능 하락은 없습니다/);
  console.log('pause detail tested');let choices=1,checkedMax=false,lastState;const countdowns=[];
  for(let i=0;i<130;i++){
    const state=await page.evaluate(()=>{__tireQA.run(700);return __tireQA.get();});
    lastState=state;
    if(state.seen.worn&&!checkedMax){
      checkedMax=true;assert.ok(state.seen.small.left>0&&state.seen.small.left<.5,JSON.stringify(state.seen));
      assert.equal(state.seen.worn.left,0);assert.ok(state.seen.worn.tick>state.seen.small.tick);
      assert.match(await chip.innerText(),/최대 마모/);await checkHud('max-wear');
      await resize(sizes[1]);await page.locator('#view3d-pause').tap();await detail.waitFor();
      assert.match(await detail.innerText(),/잔여 0\.0% · 최대 마모/);await shot('tire-max-pause-844');
      await page.locator('[data-ag06-action=resume]').click();
    }
    if(state.finished==='complete')break;
    if(state.selection){
      const pick=await page.evaluate(()=>__tireQA.freezeProbe('choice'));assert.ok(pick.same&&pick.frames===130);
      await chooseCard();choices++;
      const prep=await page.evaluate(()=>__tireQA.freezeProbe('prep'));
      assert.ok(prep.startMs>0&&prep.startMs<=2000&&prep.same&&prep.prior===pick.prior&&prep.afterLabel==='GO',JSON.stringify(prep));
      assert.ok(prep.labels.includes('1')&&Math.abs(prep.frames*1000/60-prep.startMs)<=17,JSON.stringify(prep));
      countdowns.push({frames:prep.frames,fromMs:prep.startMs,labels:prep.labels});
    }
  }
  assert.ok(checkedMax,'Reached true max wear through normal vehicle integration');
  const rows=page.locator('#race-results .race-result-tire');
  assert.equal(await rows.count(),8);assert.equal(choices,4);
  assert.match(await rows.first().innerText(),/잔여 \d+\.\d%/);
  const finish=await page.locator('#race-results-summary').innerText();assert.match(finish,/39점/);
  await page.goto(base+query+'&tires=0',{waitUntil:'domcontentloaded'});
  await aug.locator('.card').first().waitFor();await chooseCard();
  assert.equal(await page.locator('#ag07-tire-picker,.tire-badge').count(),0);
  // Real lab navigation: the chosen rate profile, not a client-rendered copy, reaches the race.
  for(const [profile,softRate,mediumRate] of [['wear-b','11','8.5'],['wear-c','11.5','9']]){
    await page.goto(base+'tire-lab.html');await page.selectOption('[name=tireProfile]',profile);
    await page.locator('button[name=tires][value="1"]').tap();
    await aug.locator('.card').first().waitFor();await chooseCard();await dlg.waitFor();
    assert.ok((await dlg.locator('[data-compound=soft] .tire-stats').innerText()).includes(softRate+'%p/랩'));
    assert.ok((await dlg.locator('[data-compound=medium] .tire-stats').innerText()).includes(mediumRate+'%p/랩'));
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({renderer:'software Chromium',picker:sizes.map(s=>s.slice(0,2)),hud:compactViews,finish,choices,countdowns,results:8,wearBoundary:lastState.seen,profiles:['wear-b','wear-c'],off:true,errors},null,2));
}
try{await main();}finally{await browser.close();await new Promise(r=>server.close(r));}
