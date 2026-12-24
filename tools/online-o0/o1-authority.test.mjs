import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startO0Server} from './server.mjs';
import {readO0Env} from './config.mjs';
import {O0Room} from './room.mjs';
import {connectProbe,readyPair} from './probe-client.mjs';

const requested=(seq,throttle,steer=0,stageSeq=1)=>({type:'input',seq,stageSeq,steer,throttle,brake:0});
async function respond(p,msg,pred){const after=p.messages.length;p.send(msg);return p.wait(pred,{after});}
const have=type=>m=>m.type===type;
const self=(snap,id)=>snap.cars.find(c=>c.id===id);

test('O1 authority: distinct live controls, latest consumed ack, fair GO, isolated on reconnect and no state grants',async t=>{
  let now=100;const srv=await startO0Server({seed:59,manual:true,now:()=>now});
  t.after(()=>srv.close());
  const host=await connectProbe(srv.url),guest=await connectProbe(srv.url);
  t.after(()=>Promise.all([host.close(),guest.close()]));
  const mode='o1';
  const a=await respond(host,{type:'create',mode},have('welcome')),room=srv.rooms.get(a.code);
  assert.equal(a.mode,mode);assert.equal(a.aiCount,0);assert.equal(a.trackId,'harbor-ring');
  assert.equal((await respond(guest,{type:'join',code:a.code},have('error'))).reason,'wrong-room-mode');
  const b=await respond(guest,{type:'join',mode,code:a.code},have('welcome'));
  assert.notEqual(a.carId,b.carId);assert.equal(room.order.length,2);
  const ready=await readyPair(host,guest);
  assert.equal(ready[0].deadline,ready[1].deadline);
  const before=room.snapshot().cars.map(c=>[c.id,c.x,c.y]);
  for(const p of [host,guest])p.send({type:'pick',seq:1,slot:0});
  await Promise.all([host,guest].map(p=>p.wait(have('applied'))));
  const step=n=>{for(let i=0;i<n;i++){now+=1000/60;room.step(now);}};
  host.send(requested(1,1));await host.barrier(1);
  assert.equal(self(room.snapshot(),a.carId).ack,-1,'receipt is not sim consumption');
  step(1);assert.equal(self(room.snapshot(),a.carId).ack,1);
  while(!room.snapshot().go)step(1);step(3);
  assert.deepEqual(room.snapshot().cars.map(c=>[c.id,c.x,c.y]),before,'held-before-GO and idle car stay put');
  assert.equal(self(room.snapshot(),a.carId).awaitRelease,true);
  assert.equal(self(room.snapshot(),a.carId).input.throttle,0);
  // Release/re-press, different users' held controls, independent car IDs.
  host.send(requested(2,0));await host.barrier(2);step(1);
  host.send({...requested(3,1,-.2),x:80000,vx:80000,lap:10,rank:1,carId:b.carId});
  guest.send(requested(8,1,.6));await Promise.all([host.barrier(3),guest.barrier(4)]);
  step(10);
  const h=self(room.snapshot(),a.carId),g=self(room.snapshot(),b.carId);
  assert.deepEqual([h.ack,g.ack,h.launched,g.launched],[3,8,true,true]);
  assert.deepEqual([h.input.steer,g.input.steer],[-.2,.6]);
  assert.ok(h.speed>0&&g.speed>0&&h.lap<=1);
  assert.ok(Math.hypot(h.x-before[0][1],h.y-before[0][2])<2);
  assert.equal((await respond(host,requested(2,0),have('error'))).reason,'invalid-input');
  assert.equal((await respond(host,requested(4,1,0,0),have('error'))).reason,'stale-stage');
  // A received yet unapplied input is discarded on loss of control, not ACKed.
  guest.send(requested(9,0));await guest.barrier(11);
  await guest.close();await host.barrier(12);
  assert.equal(room.race.byId[b.carId].driver.type,'ai');step(3);
  assert.equal(self(room.snapshot(),b.carId).ack,8);
  const re=await connectProbe(srv.url);t.after(()=>re.close());
  const welcome=await respond(re,{type:'resume',code:a.code,token:b.token,mode},have('welcome'));
  assert.equal(welcome.inputSeq,9);assert.equal(welcome.carId,b.carId);
  const rs=await re.wait(have('snapshot'));
  assert.equal(self(rs,b.carId).ack,8);assert.equal(self(rs,b.carId).input.throttle,0);
  assert.equal((await re.wait(have('selectionState'))).owned.length,1);
  re.send(requested(10,0));await re.barrier(13);step(1);
  assert.equal(self(room.snapshot(),b.carId).ack,10);
  assert.equal(room.receipts.length,2);
});

test('O0 mode retains small legacy snapshot and can never be mistaken for O1',async t=>{
  const legacy=new O0Room('O0'),room=new O0Room('O1',{mode:'o1'});
  assert.equal('ack' in legacy.snapshot().cars[0],false);
  assert.equal('ack' in room.snapshot().cars[0],true);
  assert.throws(()=>new O0Room('x',{mode:'o1',diagnostic:true}),/drive-mode/);
  const s=await startO0Server({manual:true});t.after(()=>s.close());
  const host=await connectProbe(s.url),guest=await connectProbe(s.url);
  t.after(()=>Promise.all([host.close(),guest.close()]));
  assert.equal((await respond(host,{type:'create',mode:'o1',aiCount:3},have('error'))).reason,'ai-count');
  const old=await respond(host,{type:'create',diagnostic:true},have('welcome'));
  assert.equal((await respond(guest,{type:'join',code:old.code,mode:'o1'},have('error'))).reason,'wrong-room-mode');
  assert.equal(s.rooms.get(old.code).seats.length,1);
});

test('drive HTTP entry/asset allowlist and off switch leave O0 probe and health usable',async t=>{
  const s=await startO0Server({manual:true});t.after(()=>s.close());
  const base=s.url.replace('ws:','http:');
  for(const f of ['/online-o1.html','/js/sim/params.js','/data/tracks.json','/vendor/three/three.module.js','/art/ag04/car-model.json']){
    const res=await fetch(base+f);assert.equal(res.status,200,f);assert.ok((await res.arrayBuffer()).byteLength>0);
  }
  for(const f of ['/tools/online-o0/config.mjs','/.git/config','/docs/PRD.md','/art/ag04/','/index.html']){
    const res=await fetch(base+f);assert.equal(res.status,404,f);
  }
  assert.equal(readO0Env({O1_ENABLED:'1'}).driveEnabled,true);
  assert.equal(readO0Env({O1_ENABLED:'0'}).driveEnabled,false);
  assert.throws(()=>readO0Env({O1_ENABLED:'yes'}),/O1_ENABLED/);
  const off=await startO0Server({manual:true,driveEnabled:false});t.after(()=>off.close());
  const http=off.url.replace('ws:','http:');
  for(const f of ['/online-o1.html','/js/sim/params.js'])assert.equal((await fetch(http+f)).status,404);
  for(const f of ['/healthz','/probe'])assert.equal((await fetch(http+f)).status,200);
  const p=await connectProbe(off.url);t.after(()=>p.close());
  assert.equal((await respond(p,{type:'create',mode:'o1'},have('error'))).reason,'drive-disabled');
});
