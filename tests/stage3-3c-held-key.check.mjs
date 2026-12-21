// P3 regression: real browser ArrowLeft down while paused during preparation,
// native KeyboardEvent.repeat after GO. Only the test response gets a lap fixture.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';

const { chromium }=createRequire(import.meta.url)('playwright');
const exe=process.env.AGP_CHROMIUM;
const browser=await chromium.launch(exe?{executablePath:exe,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:undefined);
const server=await startServer(0);
const url=`http://127.0.0.1:${server.address().port}${BASE}?view=3d&race=1&art=classic&dpr=1`;
const step=1000/60+0.00001;
try{
  const p=await browser.newPage({viewport:{width:667,height:320},hasTouch:true,isMobile:true});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    const pending=new Map();
    let seq=0,now=5000;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
    window.requestAnimationFrame=f=>{pending.set(++seq,f);return seq;};
    window.cancelAnimationFrame=id=>pending.delete(id);
    window.qaFrame=(dt,n)=>{
      for(let i=0;i<n;i++){
        now+=dt;
        for(const [id,f] of [...pending])if(pending.delete(id))f(now);
      }
    };
    window.qaKeys=[];
    window.addEventListener('keydown',e=>qaKeys.push([e.code,e.repeat,e.isTrusted]),true);
  });
  await p.route(/race-loop\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(), source=await response.text(), mark='export function createRaceLoop(';
    assert.equal(source.split(mark).length,2);
    const body=source.replace(mark,'function createRealRaceLoop(')+`
      import {poseAt as qaPose,project as qaProject} from './track.js';
      export function createRaceLoop(...args){
        const d=createRealRaceLoop(...args);
        window.qaLapCrossing=lap=>{
          const p=d.session,T=d.race.track,z=T.length-.32,{x,y,heading,index}=qaPose(T,z),
            pos=qaProject(T,x,y,index),v=29,last=T.checkpoints.length-1;
          Object.assign(p.car,{x,y,heading,vx:Math.cos(heading)*v,vy:Math.sin(heading)*v,steer:0,yaw:0});
          Object.assign(p,{index:pos.index,s:pos.s,lateral:pos.lateral,halfWidth:pos.halfWidth,surface:'asphalt',started:true,lap,
            lapTimes:Array(lap).fill(36),lastLap:36,bestLap:36,lapStart:Math.max(0,p.time-34),nextCp:0,lastCp:last,
            dist:lap*T.length+z,anchorDist:lap*T.length+T.checkpoints[last],anchorS:T.checkpoints[last],anchorBehind:last,
            wallContact:Infinity,stuck:0,pushAhead:0});
        };
        return d;
      }`;
    await route.fulfill({response,body});
  });
  if(exe)await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(),source=await response.text(),draw='    scene.frame(dt, rearViewFrame(now));';
    assert.equal(source.split(draw).length,2);
    await route.fulfill({response,body:source.replace(draw,'    if(!window.__qaCountdownDrawn){window.__qaCountdownDrawn=true;scene.frame(dt,rearViewFrame(now));}')});
  });
  await p.goto(url);
  await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running',null,{polling:25});
  const tick=async(dt=0,n=1)=>p.evaluate(([dt,n])=>qaFrame(dt,n),[dt,n]);
  const snap=()=>p.evaluate(()=>__agp3d.snapshot());
  const pane=p.locator('#race-augment-overlay');
  const pause=p.locator('#view3d-pause');
  const pedal=name=>p.locator(`#pads [data-control="${name}"]`);
  const pick=async()=>{
    const card=pane.locator('.card:not([data-card-id="L03"])').first();
    await card.waitFor({state:'visible'});await card.tap({force:true});
    const commit=pane.locator('#confirm:not(:disabled)');
    await commit.waitFor({state:'visible'});await commit.tap({force:true});
  };
  const assertPhase=async phase=>assert.equal((await snap()).raceResume.label,phase);
  const cross=async previous=>{
    const old=(await snap()).drive.tick;
    await p.evaluate(lap=>qaLapCrossing(lap),previous);
    await tick(step);
    assert.equal((await snap()).drive.tick,old+1);
    assert.equal((await snap()).raceSelection.offer.lap,previous+2);
    await pick();
    assert.equal(await pane.isVisible(),false);
    await assertPhase('2');
  };
  await tick();
  await pick();
  await tick();
  await tick(step,400);
  await assertPhase(null);
  await p.locator('#view3d-auto').tap();
  assert.equal((await snap()).drive.autoAccel,true);

  await cross(1);
  const stop=(await snap()).drive.tick;
  await pause.tap();
  assert.equal((await snap()).drive.paused,true);
  await p.keyboard.down('ArrowLeft'); // initial down really happens during the pause
  await pause.tap();
  assert.equal((await snap()).drive.paused,false);
  await tick();
  await assertPhase('2');
  await tick(1000);
  await assertPhase('1');
  await p.keyboard.down('ArrowLeft'); // repeat during prep
  assert.equal((await snap()).drive.input.steer,0);
  await tick(1000);
  await assertPhase('GO');
  assert.equal((await snap()).drive.tick,stop);
  await p.keyboard.down('ArrowLeft'); // repeat after prep has ended
  assert.deepEqual(await p.evaluate(()=>qaKeys.filter(x=>x[0]==='ArrowLeft')),[
    ['ArrowLeft',false,true],['ArrowLeft',true,true],['ArrowLeft',true,true],
  ]);
  await tick(step);
  const first=(await snap()).drive.frameInput;
  console.log('pause-held ArrowLeft, native repeat after GO:',first);
  assert.equal(first.steer,0,'P3: key held through resume leaked on native repeat after GO');
  assert.equal(first.throttle,1,'auto throttle setting remains active');
  await p.keyboard.up('ArrowLeft');
  await p.keyboard.down('ArrowLeft');
  await tick(step);
  assert.equal((await snap()).drive.frameInput.steer,-1,'genuine key release then re-press must work');
  await p.keyboard.up('ArrowLeft');

  await cross(3);
  await pause.tap();
  await p.keyboard.down('ArrowLeft');
  await pause.tap();
  await tick();
  await p.keyboard.down('ArrowLeft');
  await p.keyboard.down('ArrowRight'); // distinct genuinely fresh preinput
  const cdp=await p.context().newCDPSession(p);
  const b=await pedal('brake').boundingBox(), gas=await pedal('throttle').boundingBox();
  assert.ok(b&&gas);
  const pts=[[b,1],[gas,2]].map(([r,id])=>({x:r.x+r.width/2,y:r.y+r.height/2,id}));
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pts});
  assert.equal((await snap()).drive.pointers,2);
  assert.deepEqual((await snap()).drive.input,{steer:1,throttle:1,brake:1});
  await tick(2000);
  await assertPhase('GO');
  await p.keyboard.down('ArrowLeft');
  await tick(step);
  assert.deepEqual((await snap()).drive.frameInput,{steer:1,throttle:1,brake:1});
  // Let the already-consumed fresh steering go before releasing the pedals.
  // This regression does not redefine the existing cross-control short-tap latch.
  await p.keyboard.up('ArrowRight');
  await p.keyboard.up('ArrowLeft');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.deepEqual((await snap()).drive.input,{steer:0,throttle:1,brake:0});
  await tick(step);
  assert.deepEqual((await snap()).drive.frameInput,{steer:0,throttle:1,brake:0});
  assert.equal((await snap()).drive.pointers,0);
  assert.deepEqual(errors,[]);
  console.log('fresh pre-input, simultaneous native pedal touch, release and auto throttle all pass');
}finally{await browser.close();server.close();}
