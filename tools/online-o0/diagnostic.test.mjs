// Dispose is an explicit protocol transaction, never inferred from a closed socket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startO0Server } from './server.mjs';
import { connectProbe, readyPair } from './probe-client.mjs';

async function setup(t) {
  let clock=123_000;
  const server=await startO0Server({manual:true,now:()=>clock});
  const peers=[];
  t.after(async()=>{await Promise.all(peers.map(p=>p.close()));await server.close();});
  async function socket(){const peer=await connectProbe(server.url);peers.push(peer);return peer;}
  async function pair(diagnostic){
    const host=await socket(),guest=await socket();
    host.send({type:'create',diagnostic,aiCount:6});
    const a=await host.wait(m=>m.type==='welcome');
    guest.send({type:'join',code:a.code});
    const b=await guest.wait(m=>m.type==='welcome');
    return {host,guest,a,b,room:server.rooms.get(a.code)};
  }
  return {server,pair,socket,advance:ms=>clock+=ms,now:()=>clock};
}

test('only attached diagnostic host explicitly ends this run; immediate clean reuse without advancing time',async t=>{
  const {server,pair,socket,now}=await setup(t);
  let last,first=now();
  // More than even the loopback room quota, same wall instant, stale resumes after each.
  for(let i=0;i<5;i++){
    const {host,guest,a,b,room}=await pair(true);
    assert.equal(a.host,true);assert.equal(b.host,false);
    assert.equal(a.diagnostic,true);assert.equal(b.diagnostic,true);
    assert.notEqual(a.runId,last);assert.equal(server.rooms.size,1);
    const firstTelemetry=await host.wait(m=>m.type==='telemetry');
    assert.equal(firstTelemetry.runId,a.runId);
    assert.deepEqual([firstTelemetry.total.physicsTicks,firstTelemetry.total.snapshots,firstTelemetry.disconnects.count],[0,0,0]);
    assert.equal(firstTelemetry.traffic.inBytes,0);
    const both=await host.wait(m=>m.type==='diagnosticStatus'&&m.seats.length===2);
    assert.ok(both.seats.every(s=>s.network===null&&s.connected&&!s.ready));
    const network={samples:3,mean:18,median:18,p95:20,max:20,jitter:2,disconnects:0};
    guest.send({type:'diagnosticNetwork',network:{...network,unsupported:'not a wire field'}});
    await guest.barrier(80);
    const cut=host.messages.length;
    guest.send({type:'ready'});
    const ready=await host.wait(m=>m.type==='diagnosticStatus'&&m.seats[1]?.ready,{after:cut});
    assert.deepEqual(ready.seats[1].network,network);
    assert.equal(ready.seats[0].network,null);
    assert.deepEqual(Object.keys(ready.seats[0]).sort(),['carId','connected','network','ready','selected']);
    guest.send({type:'endDiagnostic',runId:a.runId});
    await guest.wait(m=>m.reason==='cannot-end-diagnostic');
    host.send({type:'endDiagnostic',runId:last??'stale-run'});
    await host.wait(m=>m.reason==='cannot-end-diagnostic');
    assert.equal(room.phase,'LOBBY');

    host.send({type:'endDiagnostic',runId:a.runId});
    await Promise.all([host,guest].map(p=>p.wait(m=>m.type==='diagnosticEnded'&&m.runId===a.runId)));
    assert.equal(server.rooms.size,0);assert.equal(room.terminalAt,first);
    assert.ok(room.seats.every(s=>!s.send));
    const stale=await socket();
    stale.send({type:'resume',code:a.code,token:a.token});await stale.wait(m=>m.reason==='invalid-room');await stale.close();
    last=a.runId;
  }
  assert.equal(now(),first);
});

test('transport loss in diagnostic room preserves own seat/receipt and never implies end; diagnostic auto-drivers stay the same',async t=>{
  const {pair,socket,server,advance}=await setup(t);
  const {host,guest,room,a,b}=await pair(true);
  const [offer,other]=await readyPair(host,guest);
  assert.equal(offer.deadline,other.deadline);
  host.send({type:'pick',seq:1,revision:offer.revision,slot:1});
  await host.wait(m=>m.type==='selectionState'&&m.active?.lockedCard===offer.offers[1]);
  const driver=room.race.byId[a.carId].driver;
  assert.strictEqual(driver,room.ais.get(a.carId));
  await host.close();
  await guest.wait(m=>m.type==='diagnosticStatus'&&m.seats[0].connected===false);
  assert.equal(server.rooms.get(a.code),room);
  guest.send({type:'pick',seq:1,revision:other.revision,slot:0});await guest.wait(m=>m.type==='applied');
  advance(14_999);
  const back=await socket();
  back.send({type:'resume',code:a.code,token:a.token});
  const welcome=await back.wait(m=>m.type==='welcome');
  assert.equal(welcome.host,true);assert.equal(welcome.runId,a.runId);
  const state=await back.wait(m=>m.type==='selectionState');
  assert.deepEqual(state.owned,[offer.offers[1]]);
  assert.strictEqual(room.race.byId[a.carId].driver,driver);
  assert.strictEqual(room.race.byId[b.carId].driver,room.ais.get(b.carId));
  assert.equal(room.receipts.length,8);
  back.send({type:'input',seq:1,throttle:1,steer:0,brake:0});
  await back.wait(m=>m.reason==='diagnostic-autodrive');
  back.send({type:'endDiagnostic',runId:a.runId});await guest.wait(m=>m.type==='diagnosticEnded');
});

test('real O0 rooms cannot be explicitly ended or receive synthetic diagnostics, and retain the 15 s recovery rule',async t=>{
  const {pair,socket,server,advance,now}=await setup(t);
  const {host,guest,room,a}=await pair(false);
  host.send({type:'endDiagnostic',runId:a.runId});await host.wait(m=>m.reason==='cannot-end-diagnostic');
  host.send({type:'diagnosticNetwork',network:{}});await host.wait(m=>m.reason==='not-diagnostic');
  assert.equal(room.race.byId[a.carId].driver.type,'human');
  await host.close();await guest.close();
  const checker=await socket();await checker.barrier(97);
  assert.equal(server.rooms.get(a.code),room);assert.equal(room.phase,'LOBBY');
  advance(14_999);room.timers(now());assert.equal(room.phase,'LOBBY');
  advance(1);room.timers(now());assert.equal(room.phase,'ABANDONED');
  checker.send({type:'resume',code:a.code,token:a.token});await checker.wait(m=>m.reason==='invalid-seat');
});


test('diagnostic-only join cannot occupy an ordinary lobby seat',async t=>{
  const {server,socket}=await setup(t);
  const host=await socket(),visitor=await socket();
  host.send({type:'create',aiCount:0});
  const w=await host.wait(m=>m.type==='welcome');
  visitor.send({type:'join',code:w.code,diagnostic:true});
  await visitor.wait(m=>m.reason==='not-diagnostic');
  assert.equal(server.rooms.get(w.code).seats.length,1);
  visitor.send({type:'join',code:w.code});
  await visitor.wait(m=>m.type==='welcome');
  assert.equal(server.rooms.get(w.code).seats.length,2);
});
