// O0 tests own no production storage, spend nothing and never need an outside server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startO0Server } from './server.mjs';
import { connectProbe,joinPair,readyPair } from './probe-client.mjs';
import { raceView } from '../../js/sim/race.js';

import { serializeDamage } from '../../js/sim/damage.js';
import { serializeRepair } from '../../js/sim/damage-recovery.js';
const digest = room => JSON.stringify([raceView(room.race),room.race.aiRng.state,
  serializeDamage(room.race),serializeRepair(room.race),room.counters.steps]);
function stageMsg(m,stage) {return m.type==='stage'&&m.stage===stage;}
const after = client=>({after:client.messages.length});

test('two network seats: private offers, same deadline, frozen race, idempotent reroll, timeout and reconnect',async t=>{
  let now=100_000;
  const server=await startO0Server({manual:true,now:()=>now,seed:41,aiCount:6});
  t.after(()=>server.close());
  const {host,guest,w1,w2,room}=await joinPair(server,{aiCount:6});
  t.after(()=>Promise.all([host.close(),guest.close()]));
  assert.equal(w1.code,w2.code);
  assert.notEqual(w1.carId,w2.carId);
  assert.notEqual(w1.token,w2.token);
  assert.equal(room.race.cars.length,8);

  const [one,two]=await readyPair(host,guest);
  assert.equal(room.phase,'PICK');
  assert.equal(one.deadline,two.deadline);
  assert.equal(one.deadline-now,20_000);
  assert.equal(one.seq,two.seq);
  assert.equal(one.offers.length,3); assert.equal(two.offers.length,3);
  const frozen=digest(room);
  assert.equal(room.receipts.length,0);
  const beforeReroll=after(host);
  for(let i=0;i<2;i++) host.send({type:'reroll',seq:one.seq,slot:1,op:1});
  const rerolled=await host.wait(m=>m.type==='stage'&&m.rolls===one.rolls-1,beforeReroll);
  assert.equal(rerolled.deadline,one.deadline);
  assert.equal(rerolled.offers[0],one.offers[0]);assert.equal(rerolled.offers[2],one.offers[2]);
  await host.barrier(77);
  assert.ok(host.messages.filter(r=>r.msg.type==='stage').every(r=>r.msg.rolls>=one.rolls-1));
  assert.ok(guest.messages.filter(r=>r.msg.type==='stage').every(r=>JSON.stringify(r.msg.offers)===JSON.stringify(two.offers)));
  host.send({type:'pick',seq:one.seq,slot:1,revision:one.revision}); // delayed pre-reroll view
  await host.barrier(771);
  assert.ok(!room.decisions.has(w1.carId));
  for(let i=0;i<2;i++) host.send({type:'pick',seq:one.seq,slot:1,revision:rerolled.revision});
  await host.barrier(78);
  assert.deepEqual(room.decisions.get(w1.carId),rerolled.offers[1]);
  assert.equal(room.receipts.length,0);
  assert.ok(guest.messages.filter(r=>r.msg.type==='selected').every(r=>!('card' in r.msg)&&!('offers' in r.msg)));
  assert.equal(room.phase,'PICK'); // one peer cannot finish a two-person stage
  // Wait almost the entire wall-clock choice window. No game time or cars may advance.
  for(let i=0;i<100;i++) {now+=190;room.step(now);}
  assert.equal(digest(room),frozen);
  await guest.close();
  const resumed=await connectProbe(server.url);t.after(()=>resumed.close());
  const bad=await connectProbe(server.url);t.after(()=>bad.close());
  bad.send({type:'resume',code:w2.code,token:'wrong'});
  await bad.wait(m=>m.type==='error');
  assert.equal(bad.messages.some(r=>r.msg.type==='welcome'),false);
  resumed.send({type:'resume',code:w2.code,token:w2.token});
  const welcome=await resumed.wait(m=>m.type==='welcome');
  assert.equal(welcome.carId,w2.carId);assert.equal(welcome.participantId,w2.participantId);
  const outstanding=await resumed.wait(m=>stageMsg(m,'START_PICK'));
  assert.equal(outstanding.seq,two.seq);assert.equal(outstanding.deadline,two.deadline);
  assert.deepEqual(outstanding.offers,two.offers);
  now=one.deadline-1;room.step(now);assert.equal(digest(room),frozen);
  now=one.deadline;room.step(now);assert.equal(room.phase,'RACING');
  const paid=await resumed.wait(m=>m.type==='applied'&&m.seq===two.seq);
  assert.equal(paid.cards.find(r=>r.carId===w2.carId).card,two.offers[0]);
  assert.equal(paid.cards.find(r=>r.carId===w1.carId).card,rerolled.offers[1]);
  assert.equal(room.receipts.length,8);assert.equal(new Set(room.receipts.map(r=>r.carId)).size,8);
  const prev=room.race.tick;
  for(let i=0;i<12;i++){now+=1000/60;room.step(now);}
  assert.equal(room.race.tick,prev+12);
  resumed.send({type:'pick',seq:two.seq,slot:2}); // closed stage cannot be reopened on retry
  await resumed.barrier(79);assert.equal(room.phase,'RACING');
  assert.equal(room.race.tick,prev+12);assert.equal(room.receipts.length,8);
});

test('temporary race outage: only missing seat transfers to AI; returning client receives current tick; expired room never gives a result',async t=>{
  let now=0;
  const server=await startO0Server({manual:true,now:()=>now,seed:124});
  t.after(()=>server.close());
  const {host,guest,w1,w2,room}=await joinPair(server);t.after(()=>Promise.all([host.close(),guest.close()]));
  const stage=await readyPair(host,guest);
  host.send({type:'pick',seq:stage[0].seq,slot:0});
  guest.send({type:'pick',seq:stage[1].seq,slot:1});
  await host.wait(m=>m.type==='applied');
  const before=room.race.tick;
  await guest.close();
  await host.barrier(30);
  assert.equal(room.race.byId[w2.carId].driver.type,'ai');
  assert.equal(room.race.byId[w1.carId].driver.type,'human');
  const resumed=await connectProbe(server.url);t.after(()=>resumed.close());
  for(let i=0;i<90;i++){now+=1000/60;room.step(now);}
  resumed.send({type:'resume',code:w2.code,token:w2.token});
  assert.equal((await resumed.wait(m=>m.type==='welcome')).carId,w2.carId);
  assert.equal((await resumed.wait(m=>m.type==='snapshot')).tick,before+90);
  assert.equal(room.race.byId[w2.carId].driver.type,'human');
  assert.equal(room.receipts.length,2);
  await resumed.close();await host.barrier(31);
  now+=15001;room.step(now);
  assert.equal(room.phase,'ABANDONED');assert.equal(room.counters.results,0);
  const late=await connectProbe(server.url);t.after(()=>late.close());
  late.send({type:'resume',code:w2.code,token:w2.token});
  await late.wait(m=>m.type==='error');assert.equal(room.counters.results,0);
});

test('disconnect at start of a choice does not shorten the shared 20s deadline',async t=>{
  let now=60_000;
  const server=await startO0Server({manual:true,now:()=>now});t.after(()=>server.close());
  const {host,guest,w2,room}=await joinPair(server);t.after(()=>Promise.all([host.close(),guest.close()]));
  const [a,b]=await readyPair(host,guest);
  host.send({type:'pick',seq:a.seq,slot:1});await host.barrier(179);
  await guest.close();await host.barrier(180);
  const tick=room.race.tick;
  now+=15001;room.step(now);
  assert.equal(room.phase,'PICK');assert.equal(room.deadline,a.deadline);assert.equal(room.receipts.length,0);
  now=b.deadline;room.step(now);
  const paid=await host.wait(m=>m.type==='applied'&&m.seq===a.seq);
  assert.equal(paid.cards.find(c=>c.carId===w2.carId).card,b.offers[0]);
  assert.equal(room.race.tick,tick);assert.equal(room.receipts.length,2);
  assert.equal(room.phase,'ABANDONED');assert.equal(room.counters.results,0);
});
