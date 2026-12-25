import assert from 'node:assert/strict';
import test from 'node:test';
import { O0Room } from './room.mjs';
import { O1ContactWire } from './o1-contact-wire.mjs';
import { damageOf, damageLog, DAMAGE_PARTS, endRaceDamage } from '../../js/sim/damage.js';
import { readRepair, creditRepairDistance, endRaceRepair } from '../../js/sim/damage-recovery.js';
import { repairBudgetOf } from '../../js/sim/repair-budget.js';
import { createSession } from '../../js/sim/session.js';
import { poseAt } from '../../js/sim/track.js';

const row=(r,id)=>r.snapshot().cars.find(x=>x.id===id);
function race() {
  let wall=0;
  const r=new O0Room('O1-C',{mode:'o1',seed:73,now:()=>wall});
  const messages=[[],[]];
  const seats=messages.map(a=>r.add(m=>a.push(m)));
  const step=()=>r.step(wall+=1000/60);
  for(const s of seats)r.handle(s,{type:'ready'});
  for(const s of seats)r.handle(s,{type:'pick',seq:1,slot:0});
  while(!r.snapshot().go)step();
  for(const s of seats)r.handle(s,{type:'input',stageSeq:1,seq:1,steer:0,throttle:1,brake:0});
  step();
  return {r,seats,messages,step};
}
function place(r, id, at, speed, lateral=0, turn=0){
  const session=createSession(r.race.track,{carId:id,start:{s:at,lateral}});
  session.started=true;session.tick=r.race.tick;session.wallContact=Infinity;session.lapStart=0;
  const heading=poseAt(r.race.track,at).heading+turn;
  Object.assign(session.car,{heading,vx:Math.cos(heading)*speed,vy:Math.sin(heading)*speed});
  r.race.byId[id].session=session;
}
function hit() {
  const f=race(), {r,seats:[a,b],step}=f;
  place(r,a.carId,450,45);place(r,b.carId,457,22);
  for(let i=0;i<30&&row(r,a.carId).impactTick===0;i++)step();
  assert.ok(row(r,a.carId).impactTick>0);
  return f;
}
test('one stock contact produces one damage application per car at one authority tick, not one for each snapshot or input',()=>{
  const {r,seats:[a,b],step}=hit();
  const start=r.race.contact.log.find(e=>e.type==='start'&&e.impulse>0);
  for(const s of [a,b]){
    assert.equal(row(r,s.carId).impactTick,start.tick);
    const d=damageOf(r.race,s.carId);
    assert.deepEqual(row(r,s.carId).damage,DAMAGE_PARTS.map(k=>d.parts[k]));
    assert.equal(d.hits,1);
    assert.equal(damageLog(r.race).filter(e=>e.carId===s.carId)[0].tick,start.tick);
    assert.equal(r.handle(s,{type:'collision',impulse:20}), 'unknown-command');
  }
  assert.ok(row(r,a.carId).params.grip<r.race.byId[a.carId].session.params.grip);
  const n=damageLog(r.race).length;
  for(let i=0;i<12;i++)step();
  for(const s of [a,b])assert.ok(row(r,s.carId).impactTick>=start.tick);
  assert.equal(damageLog(r.race).length,n,'sustained contact/20 Hz snapshots do not apply damage again');
});
test('strong re-impact while the same pair is active advances the fence, weak ongoing squeeze does not; inspecting twice adds nothing',()=>{
  const c={id:'a',contact:{}},d={id:'b',contact:{}};
  const pair={a:0,b:1,start:2,total:2.5};
  const r={cars:[c,d],tick:2,contact:{pairs:new Map([['a:b',pair]])}};
  const wire=new O1ContactWire();
  wire.afterStep(r,[]);assert.equal(wire.tickByCar.get('a'),2);
  pair.total+=0.25;r.tick++;wire.afterStep(r,[pair]);assert.equal(wire.tickByCar.get('b'),2);
  pair.total+=4;r.tick++;r.contact.pairs.clear();wire.afterStep(r,[pair]);
  assert.equal(wire.tickByCar.get('a'),4);assert.equal(wire.tickByCar.get('b'),4);
  r.tick++;wire.afterStep(r,[pair]);assert.equal(wire.tickByCar.get('a'),4);
});

test('canonical automatic and emergency repair; stale revisions, duplicate operations, locked picks and reconnect never spend/reapply',()=>{
  const {r,seats:[a,b],messages,step}=hit();
  const id=a.carId;
  assert.equal(creditRepairDistance(r.race,id,r.race.track.length*.5),true);
  assert.equal(row(r,id).repair.autoCount,1);
  assert.equal(row(r,id).repair.last.type,'auto');
  // A controlled stage boundary; the stock 10-lap suite exercises normal progression.
  r.open(r.now());
  const car=r.deck.cars[id],offer=car.offer;
  const request={type:'service',seq:2,op:0,revision:offer.revision};
  assert.equal(r.handle(a,{...request,revision:1000}),'stale-offer');
  assert.equal(r.handle(a,request),undefined);
  const after=r.deck.cars[id];
  assert.deepEqual([after.offer,after.rngState],[offer,car.rngState]);
  assert.equal(after.remainingRerolls,car.remainingRerolls-1);
  assert.equal(r.handle(a,request),'stale-operation');
  assert.equal(r.handle(a,{...request,op:1}),'repair-stage-used');
  const repair=readRepair(r.race,id);
  assert.deepEqual(repair.emergencyLaps,[3]);
  assert.equal(row(r,id).repair.last.after,repair.history.at(-1).after);
  assert.equal(repairBudgetOf(r.race,id).remainingRerolls,after.remainingRerolls);
  r.detach(a);assert.equal(r.reconnect(a.token,m=>messages[0].push(m)),a);r.synchronize(a);
  const history=messages[0].findLast(m=>m.type==='serviceHistory');
  assert.equal(history.total,repair.history.length);assert.equal(history.events.at(-1).type,'emergency');
  assert.equal(messages[0].findLast(m=>m.type==='stage').rolls,after.remainingRerolls);
  assert.equal(messages[1].filter(m=>m.type==='serviceHistory'&&m.carId===id).length,0);
  r.handle(a,{type:'pick',seq:2,revision:offer.revision,slot:0});
  assert.equal(r.handle(a,{...request,op:2}),'choice-locked');
  r.handle(b,{type:'pick',seq:2,slot:0});step();
  assert.equal(r.handle(a,{...request,op:3}),'stale-stage');
  assert.equal(row(r,id).repair.emergencyUses,1);
  // Stock sim moves terminal state into its archive. Never show pristine cars
  // because the live map was cleared; restore receives the classified state.
  const damage=row(r,id).damage;
  for(const c of r.race.cars){c.finished=true;r.race.finishOrder.push(c.id)}
  assert.ok(endRaceRepair(r.race));assert.ok(endRaceDamage(r.race));
  assert.deepEqual(row(r,id).damage,damage);assert.equal(row(r,id).repair.autoCount,1);
  assert.equal(row(r,id).repair.emergencyUses,1);assert.equal(row(r,id).repair.remainingMeters,null);
  assert.deepEqual(r.contactWire.privateHistory(r.race,id),history);
});

test('O0 packets and commands stay isolated; O1 has only stock two human seats',()=>{
  const r=new O0Room('legacy'),s=r.add(()=>{});
  const x=row(r,s.carId);
  for(const key of ['impactTick','damage','repair'])assert.equal(Object.hasOwn(x,key),false);
  assert.equal(r.handle(s,{type:'service',seq:1,op:0,revision:0}),'unknown-command');
});

test('two loopback sockets observe identical post-impact state; frozen emergency repair and resume use the original seat and balance',async()=>{
  const {startO0Server}=await import('./server.mjs');
  const {connectProbe,readyPair}=await import('./probe-client.mjs');
  let wall=0;
  const srv=await startO0Server({manual:true,now:()=>wall});
  const peers=[];const connect=async()=>{const p=await connectProbe(srv.url);peers.push(p);return p;};
  try {
    const a=await connect(),b=await connect();a.send({type:'create',mode:'o1'});
    const w=await a.wait(m=>m.type==='welcome');b.send({type:'join',mode:'o1',code:w.code});
    const v=await b.wait(m=>m.type==='welcome');const r=srv.rooms.get(w.code);
    await readyPair(a,b);for(const p of [a,b])p.send({type:'pick',seq:1,slot:0});
    await a.wait(m=>m.type==='applied');const step=()=>r.step(wall+=1000/60);
    while(!r.snapshot().go)step();
    for(const p of [a,b])p.send({type:'input',seq:1,stageSeq:1,throttle:1,brake:0,steer:0});
    await Promise.all([a.barrier(1),b.barrier(2)]);step();
    place(r,w.carId,450,45);place(r,v.carId,457,22);
    for(let i=0;i<30&&!row(r,w.carId).impactTick;i++)step();
    while(r.race.tick%3!==0)step();
    const wire=r.snapshot(),received=await Promise.all([a,b].map(p=>p.wait(m=>m.type==='snapshot'&&m.tick===wire.tick)));
    assert.deepEqual(received,[wire,wire]);assert.ok(row(r,w.carId).damage[0]>0);
    r.open(wall);const stage=await a.wait(m=>m.type==='stage'&&m.seq===2);
    const service={type:'service',seq:2,op:stage.op+1,revision:stage.revision};a.send(service);a.send(service);
    const answer=await a.wait(m=>m.type==='stage'&&m.seq===2&&m.rolls===stage.rolls-1);
    assert.deepEqual(answer.offers,stage.offers);
    assert.equal((await a.wait(m=>m.type==='error')).reason,'stale-operation');
    const paid=r.snapshot();await b.wait(m=>m.type==='snapshot'&&m.cars.some(c=>c.id===w.carId&&c.repair?.emergencyUses===1));
    await a.close();await b.barrier(3);
    const back=await connect();back.send({type:'resume',mode:'o1',code:w.code,token:w.token});
    const restored=await back.wait(m=>m.type==='snapshot');assert.deepEqual(restored.cars,paid.cars);
    const history=await back.wait(m=>m.type==='serviceHistory');assert.equal(history.events.at(-1).type,'emergency');
    assert.equal((await back.wait(m=>m.type==='stage')).rolls,answer.rolls);
    assert.equal(readRepair(r.race,w.carId).emergencyUses,1);
    assert.equal(r.counters.results,0);
  }finally{await Promise.all(peers.map(p=>p.close()));await srv.close();}
});
