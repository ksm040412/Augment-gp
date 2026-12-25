// Two independent Chromium processes and two real WebSockets. A test-only rear-impact approach
// is positioned ONCE on the server, after both drivers launch via trusted browser controls.
// No browser prediction hooks, injected collision/health values, AI or network frames.
import {createFrameReader} from './o1-frames.mjs';
import {createSnapshotDecoder,createSnapshotEncoder} from '../../js/online/o1-wire.js';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {createSession} from '../../js/sim/session.js';
import {damageLog} from '../../js/sim/damage.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const poll=async(fn,why,ms=45000)=>{const end=performance.now()+ms;while(performance.now()<end){const r=await fn();if(r)return r;await sleep(30);}throw Error('Timed out: '+why);};
const shot=p=>p.evaluate(()=>window.__agpO1?.snapshot());
const server=await startO0Server({manual:true,seed:73}), browsers=[],pages=[],errors=[],wires=[];
const url=server.url.replace('ws:','http:')+'/online-o1.html?lab=1&check=1&quality=fixed';
// 화면이 실제로 쓰는 새 콕핏(js/render/3d/ag07-cockpit.js가 읽는 파일)의 삼각형 수와 비교한다.
const cockpitBuild=JSON.parse(await readFile(new URL('../../art/ag07/race-cockpit.json',import.meta.url),'utf8'));
assert.equal(cockpitBuild.stats.visibleTriangles,18818);
const step=room=>room.step(performance.now());
let room,unblock;const marks={};
try{
  for(const size of [{width:844,height:390},{width:667,height:320}]){
    const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    browsers.push(b);
    const p=await b.newPage({viewport:size,deviceScaleFactor:1});p.setDefaultTimeout(45000);pages.push(p);
    const wire={welcomes:0,closes:0,lastTick:null,inputs:[]};wires.push(wire);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('websocket',ws=>{ws.on('close',()=>wire.closes++);const read=createFrameReader();ws.on('framereceived',f=>{const msg=read(f.payload);
      if(msg.type==='welcome')wire.welcomes++;if(msg.type==='snapshot')wire.lastTick=msg.tick;});
      ws.on('framesent',f=>{const msg=JSON.parse(f.payload);if(msg.type==='input')wire.inputs.push(msg);});
    });
    await p.addInitScript(()=>{window.__trustedO1c=[];addEventListener('keydown',e=>{if(e.isTrusted)window.__trustedO1c.push(e.code)},true);});
  }
  const [a,b]=pages;
  let blockedAt=null;const gate=new Promise(r=>unblock=r);
  // Hold an actual course asset after seat assignment, not socket frames and not the JS event loop.
  await b.route('**/data/tracks.json',async route=>{blockedAt=performance.now();await gate;await route.continue();});
  await Promise.all(pages.map(p=>p.goto(url)));
  await a.locator('#o1-create').click();
  const code=await poll(()=>a.locator('#o1-room-code').innerText().then(x=>x.match(/[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}/)?.[0].replace('-','')),'host room');
  room=server.rooms.get(code);
  await b.locator('#o1-code').fill(code);await b.locator('#o1-join').click();
  await poll(()=>blockedAt!==null&&room.seats.length===2&&wires[1].welcomes===1,'admitted guest awaiting course asset');
  await sleep(10500);assert.equal(room.phase,'LOBBY');assert.ok(room.seats.every(s=>s.send));assert.equal(wires[1].closes,0);
  assert.ok(await b.locator('#o1-ready').isDisabled());marks.lobbyAssetHoldMs=Math.round(performance.now()-blockedAt);
  unblock();console.log('O1-c: authenticated lobby remained connected while 3D setup awaited its course');
  await Promise.all(pages.map(p=>p.locator('#o1-ready').click()));
  await Promise.all(pages.map((p,i)=>p.locator('#o1-select [data-slot="'+i+'"]').click()));
  await poll(()=>room.phase==='RACING','picks accepted');
  // Control advancement only to observe the exact published ticks. This test does not measure Hz.
  while(!room.snapshot().go||room.race.tick%3!==0){step(room);if(room.race.tick%12===0)await sleep(1);}
  await poll(async()=>(await Promise.all(pages.map(shot))).every(s=>s.authority?.go&&s.view?.rendered),'both real AG07 scenes at GO');
  await b.locator('#o1-camera').click();
  await Promise.all(pages.map(p=>p.keyboard.down('ArrowUp')));
  await poll(()=>wires.every(w=>w.inputs.some(i=>i.throttle===1))&&room.seats.every(s=>s.nextSeq!==null),'distinct browser throttles reach server');
  step(room);
  assert.ok(room.snapshot().cars.every(c=>c.launched&&c.ack>=0));
  const [rear,lead]=room.seats.map(s=>room.race.byId[s.carId]);
  for(const [i,e] of [rear,lead].entries()){
    const track=e.session.track,v=i?23:45,s=createSession(track,{carId:e.id,carParams:e.session.baseParams,start:{s:i?478:450}});
    s.tick=room.race.tick;s.started=true;s.wallContact=Infinity;s.held={...e.session.held};s.car.vx=v*Math.cos(s.car.heading);s.car.vy=v*Math.sin(s.car.heading);e.session=s;
  }
  await b.keyboard.up('ArrowUp');await b.keyboard.down('ArrowDown');
  await poll(()=>wires[1].inputs.at(-1)?.brake===1&&room.seats[1].nextSeq!==null,'lead driver brakes');
  while(room.race.tick%3!==0)step(room);
  const start=room.race.tick;
  await poll(async()=>(await Promise.all(pages.map(shot))).every(s=>s.authority?.tick===start&&s.view?.rendered),'both pre-impact snapshots');
  const pulses=()=>room.race.contact.log.filter(e=>e.type==='start'&&e.impulse>0&&!e.soft);
  // Real fixed steps, paced for this short visual approach rather than fast-forwarding the hit.
  for(let n=0;n<150&&!pulses().length;n++){step(room);await sleep(1000/60);}
  assert.equal(pulses().length,1,'physical rear impact, not a HUD-only fixture');const first=pulses()[0];
  while(room.race.tick%3!==0)step(room);
  const published=room.snapshot();
  // 화면은 이 차로 보낸 이진 스냅샷과 같아야 하고, 그 값은 서버 원래 값과 위치 1cm·속도 1cm/s 안이어야 한다.
  // 파손·충돌 시각·순위처럼 반올림하지 않는 값은 완전히 같아야 한다.
  const sentTo=id=>createSnapshotDecoder()(createSnapshotEncoder(id)(published)).cars;
  const faithful=(got,label)=>{assert.deepEqual(got.map(c=>c.id),published.cars.map(c=>c.id),label);
    for(const c of published.cars){const q=got.find(x=>x.id===c.id);
      assert.ok(Math.hypot(q.x-c.x,q.y-c.y)<.01&&Math.hypot(q.vx-c.vx,q.vy-c.vy)<.01&&Math.abs(q.yaw-c.yaw)<.001,label+' '+c.id);
      for(const k of ['damage','impactTick','lap','rank','spinning','launched','contacts'])assert.deepEqual(q[k],c[k],label+' '+k);}};
  // The stock solver can produce a fresh substantial impulse while the same pair remains
  // in contact between two 20 Hz samples. Both peers must use the LAST authority fence,
  // not replay the initial impact or mint another damage event.
  const fence=published.cars[0].impactTick;
  assert.ok(fence>=first.tick&&fence<=published.tick);
  assert.ok(published.cars.every(c=>c.impactTick===fence&&c.damage.some(n=>n>0)));
  assert.ok(published.cars.find(c=>c.id===rear.id).input.throttle>0);assert.ok(published.cars.find(c=>c.id===lead.id).input.brake>0);
  const observed=await Promise.all(pages.map(async(p,i)=>{
    await poll(async()=>{const s=await shot(p);return s.authority?.tick===published.tick&&s.view?.self?.impactTick===fence&&s.view?.others[0]?.impactTick===fence;},'own post-impact state rendered by AG07 driver '+i);
    const s=await shot(p);assert.deepEqual(s.authority.cars,sentTo(room.seats[i].carId));faithful(s.authority.cars,'화면 '+i);
    assert.equal(s.view.self.id,room.seats[i].carId);assert.equal(s.view.others[0].id,room.seats[1-i].carId);
    assert.ok(s.view.rendered&&s.view.frames>1);
    assert.deepEqual(s.view.visualBuild,{pack:'ag07',body:'AG04-Blender',mounted:2,
      cockpitTriangles:cockpitBuild.stats.visibleTriangles,boards:3,halo:.25,helmet:'helmet-original',livery:'original'});
    for(const selector of ['.ag06-rank','.ag06-speed','#view3d-minimap [data-start-finish]','#view3d-rear-mirror']){
      assert.ok(await p.locator(selector).isVisible(),selector);
    }
    assert.equal(await p.locator('#view3d-minimap .race-minimap__player').getAttribute('data-car-id'),s.carId);
    const authoritative=s.authority.cars.find(c=>c.id===s.carId);
    const hud=await p.locator('#o1-condition').evaluate(el=>({visible:!el.hidden,worst:Number(el.dataset.worst),summary:el.querySelector('summary').textContent}));
    assert.ok(hud.visible);assert.equal(hud.worst,Math.max(...authoritative.damage));
    return {car:s.carId,camera:s.view.view,frameCount:s.view.frames,impactTick:fence,damage:authoritative.damage,hud:hud.summary};
  }));
  assert.equal(observed[0].camera,'cockpit');assert.equal(observed[1].camera,'tcam');
  if(process.env.AGP_O1C_CAPTURES){
    const dir=process.env.AGP_O1C_CAPTURES;await mkdir(dir,{recursive:true});
    await Promise.all(pages.map((p,i)=>p.screenshot({path:join(dir,'impact-'+observed[i].camera+'.png'),timeout:30000})));
  }
  await Promise.all([a.keyboard.up('ArrowUp'),b.keyboard.up('ArrowDown')]);
  // One actual browser transport teardown and normal resume control. No mutation of reconnect
  // token or car state. The authoritative test clock is deliberately parked at the captured tick.
  await b.locator('#o1-quality').click();await b.locator('#o1-disconnect').click();await poll(()=>!room.seats[1].send,'guest detached');
  const awayAt=performance.now();await b.locator('#o1-reconnect').click();
  await poll(async()=>{const s=await shot(b);return wires[1].welcomes===2&&s.connected&&s.authority?.tick===published.tick&&s.frame?.self?.id===lead.id;},'same seat resumed');
  const recovered=await shot(b);faithful(recovered.authority.cars,'재접속');
  {const own=recovered.authority.cars.find(c=>c.id===lead.id).repair,real=published.cars.find(c=>c.id===lead.id).repair;
    assert.ok(own.remainingMeters===real.remainingMeters||Math.abs(own.remainingMeters-real.remainingMeters)<=.5);
    assert.deepEqual({...own,remainingMeters:0},{...real,remainingMeters:0});}
  assert.equal(damageLog(room.race).filter(e=>e.kind==='rear').length,2,'one damaged body entry per car');
  assert.equal(room.receipts.length,2,'no replayed pick');assert.equal(wires[0].welcomes,1);
  for(const p of pages)assert.ok((await p.evaluate(()=>window.__trustedO1c)).includes('ArrowUp'));
  assert.ok((await b.evaluate(()=>window.__trustedO1c)).includes('ArrowDown'));assert.deepEqual(errors,[]);
  console.log(JSON.stringify({...marks,kind:'two automated Chromium processes; controlled server approach; local real WS',startTick:start,
    snapshotTick:published.tick,firstHitTick:first.tick,impulse:first.impulse,observed,resumeWallMs:Math.round(performance.now()-awayAt),newDamageEventsAfterResume:damageLog(room.race).length-2}));
} catch(e){console.error(e.stack,JSON.stringify({phase:room?.phase,tick:room?.race.tick,wire:wires.map(w=>({...w,inputs:w.inputs.slice(-3)})),errors}));throw e;}
finally{unblock?.();await Promise.allSettled(pages.map(p=>p.close({runBeforeUnload:false})));await Promise.allSettled(browsers.map(b=>b.close()));await server.close();}
