// Overnight P0. Native trusted Chromium input, not a physical iOS test.
// Controlled RAF advances real 60 Hz simulation. Checkpoint setup is a focused fixture, not a full race.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({
  ...(process.env.AGP_CHROMIUM?{executablePath:process.env.AGP_CHROMIUM}:{}),
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],
  ignoreDefaultArgs:['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-back-forward-cache'],
});
const server=await startServer(0),origin='http://127.0.0.1:'+server.address().port;
const ctx=await browser.newContext({viewport:{width:667,height:320},hasTouch:true,isMobile:true,deviceScaleFactor:1});
const p=await ctx.newPage();
p.setDefaultTimeout(18000);
const errors=[],results=[];
p.on('pageerror',e=>errors.push(String(e)));
const cdp=await ctx.newCDPSession(p);
const ev=()=>p.evaluate(()=>window.qaEvents);
const cut=()=>p.evaluate(()=>{window.qaEvents.length=0;});
const full=()=>p.evaluate(()=>window.__agp3d.snapshot());
const snapshot=async()=>{const x=await full(),d=x.drive;return {status:x.status,tick:d.tick,pause:d.paused,portrait:d.portrait,pointers:d.pointers,input:d.input,frame:d.frameInput,auto:d.autoAccel,diag:d.touchDiag,prep:x.raceResume,offer:x.raceSelection?.offer?.lap??null,menu:x.ag06?.menuOpen??false};};
const gate=(ms=0,count=1)=>p.evaluate(([d,n])=>window.qaFrame(d,n),[ms,count]);
const step=1000/60+0.0001;
const triple=(steer=0,throttle=0,brake=0)=>({steer,throttle,brake});
const checks=async(name,fn)=>{try{const note=await fn();results.push({name,ok:true,note});console.log(note?'LIMIT':'PASS',name,note||'');}catch(e){results.push({name,ok:false,error:String(e)});console.log('FAIL',name,String(e),JSON.stringify(await snapshot().catch(()=>null)).slice(0,1800),JSON.stringify((await ev().catch(()=>[])).slice(-14)));}finally{try{await touch('touchEnd');}catch{}}};
const neutral=async(throttle=0)=>{const s=await snapshot();assert.deepEqual(s.input,triple(0,throttle,0));assert.equal(s.pointers,0);};
const exact=async(steer,throttle,brake,count)=>{const s=await snapshot();assert.deepEqual(s.input,triple(steer,throttle,brake));assert.equal(s.pointers,count);};
const center=async(sel,id)=>{const r=await p.locator(sel).boundingBox();assert.ok(r,sel);return {x:r.x+r.width/2,y:r.y+r.height/2,id};};
const point=(n,id)=>center('#pads [data-control="'+n+'"]',id);
const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
const pause=()=>p.locator('#view3d-pause');
const resumeMenu=()=>p.locator('dialog [data-ag06-action=resume]');
const selection=p.locator('#race-augment-overlay');
const choose=async()=>{await selection.locator('.card:not([data-card-id=L03])').first().tap();await selection.locator('#confirm').tap();};
try{
  await p.addInitScript(()=>{
    const pending=new Map();let seq=0,now=10000;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
    window.requestAnimationFrame=f=>{pending.set(++seq,f);return seq;};
    window.cancelAnimationFrame=id=>pending.delete(id);
    window.qaFrame=(dt,n)=>{for(let i=0;i<n;i++){now+=dt;for(const [id,f] of [...pending])if(pending.delete(id))f(now);}};
    window.qaEvents=[];
    const describe=e=>{
      const t=e.composedPath()[0],id=t?.id||t?.dataset?.control||t?.tagName||'';
      window.qaEvents.push({type:e.type,trusted:e.isTrusted,key:e.code,repeat:e.repeat,id,pointer:e.pointerId,touch:e.pointerType,visibility:document.visibilityState,focus:document.hasFocus(),count:e.touches?.length});
    };
    for(const t of ['blur','focus','pagehide','pageshow','orientationchange','pointerdown','pointerup','pointermove','pointercancel','gotpointercapture','lostpointercapture','touchstart','touchend','touchcancel','keydown','keyup','webglcontextlost','webglcontextrestored'])window.addEventListener(t,describe,true);
    for(const t of ['visibilitychange','freeze','resume'])document.addEventListener(t,describe,true);
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(...a){const c=get.apply(this,a);if(c&&a[0]==='webgl2')window.qaGl=c;return c;};
  });
  await p.route(/\/js\/sim\/race-loop\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(),source=await response.text(),mark='export function createRaceLoop(';
    assert.equal(source.split(mark).length,2);
    const setup=d=>{
      window.qaLapCrossing=lap=>{
        const p=d.session,T=d.race.track,z=T.length-.24,{x,y,heading,index}=qaPose(T,z),
          pos=qaProject(T,x,y,index),v=27,last=T.checkpoints.length-1;
        Object.assign(p.car,{x,y,heading,vx:Math.cos(heading)*v,vy:Math.sin(heading)*v,steer:0,yaw:0});
        Object.assign(p,{index:pos.index,s:pos.s,lateral:pos.lateral,halfWidth:pos.halfWidth,surface:'asphalt',started:true,lap,
          lapTimes:Array(lap).fill(36),lastLap:36,bestLap:36,lapStart:Math.max(0,p.time-34),nextCp:0,lastCp:last,
          dist:lap*T.length+z,anchorDist:lap*T.length+T.checkpoints[last],anchorS:T.checkpoints[last],anchorBehind:last,
          wallContact:Infinity,stuck:0,pushAhead:0});
      };
    };
    const body=source.replace(mark,'function createRealRaceLoop(')
      +"\nimport {poseAt as qaPose,project as qaProject} from './track.js';\n"
      +"export function createRaceLoop(...args){const d=createRealRaceLoop(...args);("+setup.toString()+")(d);return d;}\n";
    await route.fulfill({response,body});
  });
  console.log('booting official AG07');
  await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(),source=await response.text(),line='scene.frame(dt, rearViewFrame(now));';
    assert.equal(source.split(line).length,2);
    await route.fulfill({response,body:source.replace(line,'if(st.frames<3||st.frames%120===0||window.qaDraw){'+line+'}')});
  });
  await p.goto(origin+BASE+'?view=3d&race=1&dpr=1&launchSeed=59&cam=cockpit',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running',null,{polling:25});
  await gate();
  assert.equal((await full()).art,'ag07');
  assert.equal((await snapshot()).offer,1);
  console.log('ready', (await full()).art);
  await choose();await gate();console.log('opening card committed, advancing');await gate(step,380);console.log('initial tick',(await snapshot()).tick);
  assert.ok((await snapshot()).tick>360);
  let left=await point('left',1),right=await point('right',2),gas=await point('throttle',3),brake=await point('brake',4);
  await checks('native steer+gas, one finger outside release, remaining pedal, trusted pointercancel',async()=>{
    await cut();await touch('touchStart',[left,gas]);await exact(-1,1,0,2);await gate(step);
    assert.deepEqual((await snapshot()).frame,triple(-1,1,0));
    const out={...left,x:300,y:180};
    await touch('touchMove',[out,gas]);await touch('touchEnd',[out]);await exact(0,1,0,1);
    assert.ok((await ev()).some(e=>e.type==='pointerup'&&e.id==='left'&&e.trusted));
    await touch('touchCancel');await neutral();
    assert.ok((await ev()).some(e=>e.type==='pointercancel'&&e.id==='throttle'&&e.trusted));
  });
  await checks('native steer+brake, explicit capture loss affects one finger only',async()=>{
    await cut();await touch('touchStart',[left,brake]);await exact(-1,0,1,2);await gate(step);
    assert.deepEqual((await snapshot()).frame,triple(-1,0,1));
    const startMove={...left,x:left.x+17};await touch('touchMove',[startMove,brake]);
    await p.waitForFunction(()=>qaEvents.some(e=>e.type==='gotpointercapture'&&e.id==='left'&&e.trusted),null,{polling:25,timeout:2500});
    await p.evaluate(()=>{const e=qaEvents.find(e=>e.type==='pointerdown'&&e.id==='left');const n=document.querySelector('#pads [data-control=left]');if(!n.hasPointerCapture(e.pointer))throw Error('left capture missing');n.releasePointerCapture(e.pointer);});
    await touch('touchMove',[{...left,x:left.x+31},brake]);
    await p.waitForFunction(()=>qaEvents.some(e=>e.type==='lostpointercapture'&&e.id==='left'&&e.trusted),null,{polling:25,timeout:2500});
    await exact(0,0,1,1);
    assert.ok((await ev()).some(e=>e.type==='lostpointercapture'&&e.id==='left'&&e.trusted));
    await touch('touchEnd');await neutral();
  });
  await checks('CDP frozen→active classified by logged lifecycle and actual input',async()=>{
    await cut();await touch('touchStart',[left,brake]);await exact(-1,0,1,2);await gate(step);
    const before=await snapshot();
    await cdp.send('Page.setWebLifecycleState',{state:'frozen'});
    await new Promise(r=>setTimeout(r,100));
    await cdp.send('Page.setWebLifecycleState',{state:'active'});
    const after=await snapshot(),events=(await ev()).filter(e=>['visibilitychange','freeze','resume','blur','focus','pagehide','pageshow'].includes(e.type)&&!e.id);
    console.log('CDP lifecycle',JSON.stringify({events,before:{tick:before.tick,input:before.input,pointers:before.pointers},after:{tick:after.tick,input:after.input,pointers:after.pointers}}));
    assert.equal(after.tick,before.tick);
    // Chromium may apply only a renderer lifecycle transition in a visible target.
    // Existing real safety events, not the CDP command name, determine the expected clear.
    if(events.some(e=>e.type==='visibilitychange'||e.type==='blur'||e.type==='pagehide'))await neutral();
    else await exact(-1,0,1,2);
    await touch('touchEnd');await neutral();
  });
  await checks('actual second Chromium tab, visibility and blur separated; no catch-up',async()=>{
    await cut();await p.keyboard.down('ArrowLeft');await touch('touchStart',[brake]);await exact(-1,0,1,1);await gate(step);
    const before=(await snapshot()).tick;
    const blank=await ctx.newPage();await blank.goto(origin+BASE+'ag07.html');await blank.bringToFront();
    await new Promise(r=>setTimeout(r,100));
    const hidden=await p.evaluate(()=>({hidden:document.hidden,focus:document.hasFocus()}));
    await p.bringToFront();await blank.close();await new Promise(r=>setTimeout(r,100));
    const returned=await p.evaluate(()=>({hidden:document.hidden,focus:document.hasFocus(),log:qaEvents.slice()}));
    const observed=returned.log.filter(e=>!e.id&&['visibilitychange','blur','focus','pagehide','pageshow'].includes(e.type));
    const hiddenEvt=observed.some(e=>e.type==='visibilitychange'&&e.visibility==='hidden'&&e.trusted);
    const blurEvt=observed.some(e=>e.type==='blur'&&e.trusted);
    console.log('TAB lifecycle',JSON.stringify({hidden,returned:{hidden:returned.hidden,focus:returned.focus},events:observed}));
    if(!hiddenEvt&&!blurEvt){await p.keyboard.up('ArrowLeft');await touch('touchEnd');await neutral();return 'browser did not change visibility/focus; not tested on this engine';}
    await neutral();await gate(11000);
    if(hiddenEvt)assert.equal((await snapshot()).tick,before,'hidden elapsed time must not catch up');
    await p.keyboard.down('ArrowLeft');
    if(blurEvt)await neutral();
    else console.log('VISIBILITY-only post-return ArrowLeft repeat',JSON.stringify(await snapshot()).slice(0,360));
    await p.keyboard.up('ArrowLeft');await touch('touchEnd');await neutral();
    await p.keyboard.down('ArrowLeft');await exact(-1,0,0,0);await p.keyboard.up('ArrowLeft');await neutral();
  });
  await checks('landscape→portrait→landscape with held touch and explicit resume',async()=>{
    await cut();await touch('touchStart',[left,brake]);await exact(-1,0,1,2);
    const before=(await snapshot()).tick;
    await p.setViewportSize({width:320,height:667});await p.waitForFunction(()=>__agp3d.snapshot().drive.portrait,null,{polling:25});
    assert.equal((await snapshot()).pause,true);await neutral();
    await gate(15000);assert.equal((await snapshot()).tick,before);
    await p.setViewportSize({width:667,height:320});await p.waitForFunction(()=>__agp3d.snapshot().ag06.menuOpen,null,{polling:25});
    assert.equal((await snapshot()).pause,true);
    await touch('touchEnd');await resumeMenu().tap();assert.equal((await snapshot()).pause,false);await neutral();
    left=await point('left',1);right=await point('right',2);gas=await point('throttle',3);brake=await point('brake',4);
    await touch('touchStart',[right,gas]);await exact(1,1,0,2);await touch('touchEnd');await neutral();
  });
  await checks('native pause with second finger; held native ArrowLeft repeats during menu and after resume do not steer',async()=>{
    await cut();await touch('touchStart',[gas]);await exact(0,1,0,1);
    const finger=await center('#view3d-pause',5);
    await touch('touchStart',[gas,finger]);await touch('touchEnd',[finger]);
    assert.equal((await snapshot()).menu,true);await neutral();
    const tick=(await snapshot()).tick;
    await p.keyboard.down('ArrowLeft');await p.keyboard.down('ArrowLeft');await gate(2000);
    assert.equal((await snapshot()).tick,tick);await touch('touchEnd',[gas]);await resumeMenu().tap();
    await p.keyboard.down('ArrowLeft');await neutral();
    assert.ok((await ev()).some(e=>e.type==='keydown'&&e.key==='ArrowLeft'&&e.repeat&&e.trusted));
    await p.keyboard.up('ArrowLeft');await p.keyboard.down('ArrowLeft');await exact(-1,0,0,0);
    await p.keyboard.up('ArrowLeft');await neutral();
  });
  await checks('auto throttle preference and manual brake/steer coexist',async()=>{
    const setAuto=async()=>{await pause().tap();await p.locator('dialog [data-ag06-action=settings]').tap();await p.locator('dialog [data-ag06-setting=autoAccel]').tap();await p.locator('dialog [data-ag06-action=back]').first().tap();await resumeMenu().tap();};
    await setAuto();assert.equal((await snapshot()).auto,true);await neutral(1);
    await touch('touchStart',[right,brake]);await exact(1,0,1,2);await gate(step);
    assert.deepEqual((await snapshot()).frame,triple(1,0,1)); // brake wins on the committed physics frame
    await touch('touchEnd',[brake]);await exact(1,1,0,1);
    await touch('touchEnd',[right]);await neutral(1);
    await setAuto();assert.equal((await snapshot()).auto,false);await neutral();
  });
  await checks('real WEBGL_lose_context, native events, manual redraw and no old held input',async()=>{
    await cut();await touch('touchStart',[left,gas]);await p.keyboard.down('ArrowDown');
    await p.evaluate(()=>{window.qaGLloss=window.qaGl.getExtension('WEBGL_lose_context');if(!qaGLloss)throw Error('WEBGL_lose_context unavailable');qaGLloss.loseContext();});
    await p.waitForFunction(()=>__agp3d.snapshot().status==='lost',null,{polling:25});await neutral();
    const tick=(await snapshot()).tick;await gate(9000);assert.equal((await snapshot()).tick,tick);
    await touch('touchEnd');await p.evaluate(()=>qaGLloss.restoreContext());
    await p.waitForFunction(()=>__agp3d.snapshot().restored>0,null,{polling:25});
    assert.equal((await snapshot()).pause,true);
    await p.getByRole('button',{name:'▶ 다시 그리기'}).tap();
    await p.waitForFunction(()=>__agp3d.snapshot().status==='running',null,{polling:25});
    assert.equal((await snapshot()).pause,true);await neutral();
    await resumeMenu().tap();await p.keyboard.down('ArrowDown');await neutral();
    await p.keyboard.up('ArrowDown');await p.keyboard.down('ArrowDown');await exact(0,0,1,0);await p.keyboard.up('ArrowDown');await neutral();
    assert.equal((await snapshot()).tick,tick);
    const observed=await ev();
    assert.ok(observed.some(e=>e.type==='webglcontextlost'&&e.trusted));
    assert.ok(observed.some(e=>e.type==='webglcontextrestored'&&e.trusted));
  });
  await checks('real lap3 selection with held touch/key, 2→1→GO, retain only fresh held preinput',async()=>{
    await cut();await touch('touchStart',[left,brake]);await p.keyboard.down('ArrowLeft');await exact(-1,0,1,2);
    await p.evaluate(()=>qaLapCrossing(1));await gate(step,4);
    assert.equal((await snapshot()).offer,3);await neutral();
    const tick=(await snapshot()).tick;
    await touch('touchEnd');await p.keyboard.down('ArrowLeft');await neutral();await choose();
    const s=await snapshot();assert.equal(s.prep.label,'2');assert.equal(s.prep.remainingMs,2000);assert.equal(s.tick,tick);
    await gate(999);assert.equal((await snapshot()).prep.label,'2');
    await p.keyboard.down('ArrowRight');await touch('touchStart',[gas,brake]);await exact(1,1,1,2);
    await touch('touchEnd',[gas]);await exact(1,0,1,1);
    await gate(1);assert.equal((await snapshot()).prep.label,'1');
    await gate(999);assert.equal((await snapshot()).prep.label,'1');assert.equal((await snapshot()).tick,tick);
    await p.keyboard.down('ArrowLeft');await exact(1,0,1,1);
    await gate(1);assert.equal((await snapshot()).prep.label,'GO');assert.equal((await snapshot()).tick,tick);
    await gate(step);assert.deepEqual((await snapshot()).frame,triple(1,0,1));
    await p.keyboard.up('ArrowRight');await p.keyboard.up('ArrowLeft');await touch('touchEnd');await neutral();
  });
  await checks('actual focus leaves game window to a same-origin frame',async()=>{
    await cut();await p.keyboard.down('ArrowLeft');await touch('touchStart',[brake]);await exact(-1,0,1,1);
    await p.evaluate(()=>{
      const f=document.createElement('iframe');f.id='qa-focus-frame';f.srcdoc='<button id="focus">focus target</button>';
      f.style='position:fixed;z-index:90000;top:75px;left:285px;width:110px;height:60px;background:white';
      document.querySelector('#view3d').append(f);
    });
    await p.frameLocator('#qa-focus-frame').locator('#focus').click({timeout:4500});
    const events=(await ev()).filter(e=>!e.id&&e.type==='blur');
    console.log('FRAME trusted blur',JSON.stringify(events));
    assert.ok(events.some(e=>e.trusted));await neutral();
    await p.evaluate(()=>document.querySelector('#qa-focus-frame').remove());
    await p.keyboard.down('ArrowLeft');await neutral();
    await p.keyboard.up('ArrowLeft');await touch('touchEnd');await neutral();
  });
  await checks('real same-tab navigation pagehide/visibility, old live inputs cleared',async()=>{
    await p.evaluate(()=>document.querySelector('#qa-focus-frame')?.remove());
    await p.keyboard.up('ArrowLeft');await cut();await p.keyboard.down('ArrowRight');await touch('touchStart',[gas]);await exact(1,1,0,1);
    await p.evaluate(()=>{
      const log=e=>{
        const a=JSON.parse(sessionStorage.getItem('qa-page-departure')||'[]');
        const d=__agp3d.snapshot().drive;
        a.push({type:e.type,trusted:e.isTrusted,hidden:document.hidden,persisted:e.persisted,
          keys:d.input,pointers:d.pointers,tick:d.tick});
        sessionStorage.setItem('qa-page-departure',JSON.stringify(a));
      };
      sessionStorage.removeItem('qa-page-departure');
      window.addEventListener('pagehide',log);document.addEventListener('visibilitychange',log);
    });
    await p.goto(origin+BASE+'ag07.html');
    const seen=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('qa-page-departure')||'[]'));
    console.log('NAV lifecycle',JSON.stringify(seen));
    assert.ok(seen.some(e=>e.type==='pagehide'&&e.trusted));
    assert.ok(seen.every(e=>e.pointers===0&&e.keys.steer===0&&e.keys.brake===0&&e.keys.throttle===0));
    await p.keyboard.up('ArrowRight');await touch('touchEnd');
  });
  if(errors.length)console.log('PAGE ERRORS',JSON.stringify(errors));
  assert.deepEqual(errors,[]);
  assert.equal(results.filter(r=>!r.ok).length,0,JSON.stringify(results));
  console.log('P0 verified',results.filter(r=>!r.note).length,'scenarios;',results.filter(r=>r.note).length,'browser driver limitation(s)');
}finally{await browser.close();await new Promise(r=>server.close(r));}
