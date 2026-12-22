// Real AG07/browser controls. Only this test's served copies use RAF gating,
// a one-lap checkpoint fixture, and no drawing after the native scene boots.
import { JUMP_START_TICKS } from '../js/sim/start-reaction.js';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const WK=process.env.AGP_WEBKIT==='1',before=process.env.AGP_BASELINE==='1';
const browser=await (WK?webkit.launch():chromium.launch({
  ...(process.env.AGP_CHROMIUM?{executablePath:process.env.AGP_CHROMIUM}:{}),
  args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],
}));
const server=await startServer(0),url='http://127.0.0.1:'+server.address().port+BASE+
  '?view=3d&race=1&art=ag07&track=harbor-ring&seasonSeed=9&launchSeed=59&cam=cockpit&dpr=1';
try{
 const ctx=await browser.newContext({viewport:{width:667,height:320},hasTouch:true,deviceScaleFactor:2,...(WK?{}:{isMobile:true})});
 const p=await ctx.newPage(), errors=[];
 p.on('pageerror',err=>errors.push(err.message));
 await p.addInitScript(()=>{
   const pending=new Map();let seq=0,now=10000;
   Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
   window.requestAnimationFrame=f=>{pending.set(++seq,f);return seq;};
   window.cancelAnimationFrame=id=>pending.delete(id);
   window.qaFrame=(dt,n)=>{for(let i=0;i<n;i++){
     now+=dt;for(const [id,f] of [...pending])if(pending.delete(id))f(now);
   }};
   window.qaTouch=[];
   for(const type of ['pointerdown','pointerup','pointercancel','lostpointercapture','touchstart','touchend','touchcancel'])
     window.addEventListener(type,e=>qaTouch.push({type,control:e.target?.closest?.('[data-control]')?.dataset.control,trust:e.isTrusted}),true);
 });
 await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
   const res=await route.fetch(), source=await res.text(), mark='    scene.frame(dt, rearViewFrame(now));';
   assert.equal(source.split(mark).length,2);
   await route.fulfill({response:res,body:source.replace(mark,'    if (!window.qaSkipDraw) scene.frame(dt, rearViewFrame(now));')});
 });
 await p.route(/\/js\/sim\/race-loop\.js(?:\?.*)?$/,async route=>{
   const res=await route.fetch(), source=await res.text(), mark='export function createRaceLoop(';
   assert.equal(source.split(mark).length,2);
   await route.fulfill({response:res,body:source.replace(mark,'function qaCreateRaceLoop(')+`
     import {poseAt as qaPose,project as qaProject} from './track.js';
     export function createRaceLoop(...args){
       const d=qaCreateRaceLoop(...args);
       window.qaLapCrossing=()=>{
         const p=d.session,T=d.race.track,z=T.length-.25,{x,y,heading,index}=qaPose(T,z),
            pos=qaProject(T,x,y,index),v=26,last=T.checkpoints.length-1,lap=1;
         Object.assign(p.car,{x,y,heading,vx:Math.cos(heading)*v,vy:Math.sin(heading)*v,steer:0,yaw:0});
         Object.assign(p,{index:pos.index,s:pos.s,lateral:pos.lateral,halfWidth:pos.halfWidth,surface:'asphalt',started:true,lap,
           lapTimes:[36],lastLap:36,bestLap:36,lapStart:Math.max(0,p.time-34),nextCp:0,lastCp:last,
           dist:lap*T.length+z,anchorDist:lap*T.length+T.checkpoints[last],anchorS:T.checkpoints[last],anchorBehind:last,
           wallContact:Infinity,stuck:0,pushAhead:0});
       };
       return d;
     }`});
 });
 await p.goto(url);
 await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running',null,{polling:25});
 const step=1000/60+.00001;
 const frame=(dt=step,n=1)=>p.evaluate(([dt,n])=>qaFrame(dt,n),[dt,n]);
 const snap=()=>p.evaluate(()=>{const s=__agp3d.snapshot();return {d:s.drive,offer:s.raceSelection?.offer?.lap,prep:s.raceResume,s:s.ag06?.settings,art:s.art};});
 const pane=p.locator('#race-augment-overlay'), confirm=()=>pane.locator('#confirm').tap();
 const pick=async()=>{await pane.locator('.card:not([data-card-id=L03])').first().tap();await confirm();};
 await frame(0);
 assert.equal((await snap()).art,'ag07');
 await p.evaluate(()=>{window.qaSkipDraw=true;});
 await pick();
 await frame(0);
 const pos=async(sel,id)=>{
   const b=await p.locator(sel).boundingBox();assert.ok(b);
   return {x:b.x+b.width/2,y:b.y+b.height/2,id};
 };
 const gas=await pos('#pads [data-control=throttle]',1), brake=await pos('#pads [data-control=brake]',2);
 const turn=await pos('#pads [data-control=left]',3);
 const cdp=WK?null:await ctx.newCDPSession(p);
 const dispatch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 const touch=async q=>{
   if(WK){await p.touchscreen.tap(q.x,q.y);return;}
   await dispatch('touchStart',[q]);await dispatch('touchEnd');
 };
 const input=async(v,expected)=>assert.equal((await snap()).d.frameInput[v],expected);
 const reported=[];
 async function check(name,fn){await fn();reported.push(name);}
 const go=(await snap()).d.race.lights.goTick;
 if(cdp&&!before){
   await check('initial lights: last locked tick touch held through GO, released before first driving tick, never queued',async()=>{
     await frame(step,go-1);
     const old=(await snap()).d;
     assert.equal(old.tick,go-1);assert.equal(old.locked,true);
     await dispatch('touchStart',[gas]);
     assert.equal((await snap()).d.input.throttle,1);
     await frame();
     const atGo=(await snap()).d;
     assert.equal(atGo.tick,go);assert.equal(atGo.race.lights.phase,'go');assert.equal(atGo.locked,false);
     assert.equal(atGo.input.throttle,1);assert.equal(atGo.speed,old.speed);
     await dispatch('touchEnd');
     const up=(await snap()).d;
     assert.equal(up.tick,go);assert.equal(up.input.throttle,0);
     await frame();await input('throttle',0);
     const after=(await snap()).d;
     assert.equal(after.tick,go+1);assert.equal(after.speed,old.speed);assert.equal(after.throttleTapUsed,old.throttleTapUsed);
     // A deliberate fresh hold in the first unlocked steps remains ordinary.
     await dispatch('touchStart',[gas]);await frame();await input('throttle',1);
     // 빨간불에서 이미 밟았으므로 부정 출발(a18c12c): GO 뒤 60틱은 못 나가고, 계속 누르면 그 뒤에 나간다
     assert.equal((await snap()).d.speed,after.speed);
     await frame(step,JUMP_START_TICKS);
     assert.ok((await snap()).d.speed>after.speed);
     await dispatch('touchEnd');await frame();await input('throttle',0);
     assert.equal((await snap()).d.throttleTapUsed,old.throttleTapUsed);
   });
 }else await frame(step,go+4);
 assert.equal((await snap()).d.locked,false);
 await check('single trusted gas within two fixed steps, exactly one tick after release',async()=>{
   const a=(await snap()).d;
   await touch(gas);
   const b=(await snap()).d;
   assert.equal(b.tick,a.tick);assert.equal(b.input.throttle,0);assert.equal(b.pointers,0);
   await frame();await input('throttle',before?0:1);const c=(await snap()).d;
   assert.equal(c.tick,a.tick+1);assert.ok(before?c.speed===a.speed:c.speed>a.speed);
   await frame();await input('throttle',0);
   console.log(JSON.stringify({speedBefore:a.speed,speedAfter:c.speed,frame:c.frameInput,delayed:c.throttleTapUsed??null}));
 });
 if(!before){
   await check('transient brake and keyboard gas veto a queued touch',async()=>{
     await touch(gas);await touch(brake);await frame();await input('throttle',0);
     await touch(gas);await p.keyboard.press('ArrowUp');await frame();await input('throttle',0);
   });
   await check('queued touch cannot survive pause, pagehide/pageshow or resume',async()=>{
     await touch(gas);
     await p.locator('#view3d-pause').tap();
     const old=(await snap()).d.tick;
     await frame(step,4);assert.equal((await snap()).d.tick,old);
     await p.locator('dialog [data-ag06-action=resume]').tap();await frame();await frame();
     await input('throttle',0);
     await touch(gas);
     await p.evaluate(()=>{
       dispatchEvent(new PageTransitionEvent('pagehide'));dispatchEvent(new PageTransitionEvent('pageshow'));
     });
     await frame();await frame();await input('throttle',0);
   });
   if(cdp){
     await check('held gas via CDP with independent steer; release has no extra tick',async()=>{
       await dispatch('touchStart',[gas]);await frame();await frame();await input('throttle',1);
       await dispatch('touchStart',[gas,turn]);await frame();await input('steer',-1);await input('throttle',1);
       await dispatch('touchEnd',[turn]);await frame();await input('steer',0);await input('throttle',1);
       await dispatch('touchEnd');await frame();await input('throttle',0);
     });
     await check('sampled held gas, unrelated steer down and gas release before next tick do not re-arm gas',async()=>{
       await dispatch('touchStart',[gas]);await frame();
       const applied=(await snap()).d;
       assert.equal(applied.frameInput.throttle,1);
       await dispatch('touchStart',[gas,turn]);
       await dispatch('touchEnd',[gas]);
       const released=(await snap()).d;
       assert.equal(released.tick,applied.tick);
       assert.equal(released.input.throttle,0);assert.equal(released.input.steer,-1);
       await frame();await input('throttle',0);await input('steer',-1);
       assert.equal((await snap()).d.throttleTapUsed,applied.throttleTapUsed);
       await dispatch('touchEnd');await frame();await input('steer',0);
     });
     await check('move out then return, outside release, and pointercancel do not queue gas',async()=>{
       await dispatch('touchStart',[gas]);await dispatch('touchMove',[{...gas,x:brake.x-12}]);
       await dispatch('touchMove',[gas]);await dispatch('touchEnd');await frame();await input('throttle',0);
       await dispatch('touchStart',[gas]);await dispatch('touchMove',[{...gas,x:brake.x-12}]);
       await dispatch('touchEnd');await frame();await input('throttle',0);
       await dispatch('touchStart',[gas]);await dispatch('touchCancel');await frame();await input('throttle',0);
     });
   }
   await check('native Settings auto acceleration remains continuous and does not queue a manual tap',async()=>{
     const menu=p.locator('dialog'),pause=p.locator('#view3d-pause');
     const change=async want=>{
       await pause.tap();await menu.locator('[data-ag06-action=settings]').tap();
       await menu.locator('button[data-ag06-setting=autoAccel]').tap();
       await menu.locator('.ag06-menu-back').tap();
       await menu.locator('[data-ag06-action=resume]').tap();
       await frame();await frame();
       assert.equal((await snap()).d.autoAccel,want);
     };
     await change(true);const before=(await snap()).d.throttleTapUsed;
     await touch(gas);await frame();await input('throttle',1);
     assert.equal((await snap()).d.throttleTapUsed,before);
     await change(false);await input('throttle',0);
   });
   await check('real credited lap-3 selection, during preparation released gas does not slip into GO',async()=>{
     await touch(gas); // this legitimate pulse runs on the boundary tick, not after selection
     await p.evaluate(()=>qaLapCrossing());
     await frame();
     const s=await snap();assert.equal(s.offer,3);
     await pick();const stop=(await snap()).d.tick;
     assert.equal((await snap()).prep.label,'2');
     await touch(gas);await frame(1000);assert.equal((await snap()).prep.label,'1');
     await frame(1000);assert.equal((await snap()).prep.label,'GO');
     assert.equal((await snap()).d.tick,stop);
     await frame();await input('throttle',0);
     await touch(gas);await frame();await input('throttle',1);
   });
 }
 const ev=await p.evaluate(()=>qaTouch.filter(e=>e.control==='throttle'&&e.type==='pointerdown'));
 assert.ok(ev.length>0&&ev.every(x=>x.trust));
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({browser:WK?'WebKit':'Chromium',before,trustedAcceleratorDowns:ev.length,checks:reported,errors}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
