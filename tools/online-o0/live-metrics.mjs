// Reproducible local sampling of the actual room telemetry, not an external baseline.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { startO0Server } from './server.mjs';
import { connectProbe, joinPair, readyPair } from './probe-client.mjs';

const diagnostic=process.argv.includes('--diagnostic');
const s=await startO0Server({seed:diagnostic?73:19,aiCount:6});
async function diagnosticPair(){
  const host=await connectProbe(s.url),guest=await connectProbe(s.url);
  host.send({type:'create',diagnostic:true,aiCount:6});
  const run=await host.wait(m=>m.type==='welcome');
  guest.send({type:'join',code:run.code,diagnostic:true});
  await guest.wait(m=>m.type==='welcome');
  return {host,guest,run};
}
try{
  const {host,guest,run}=diagnostic?await diagnosticPair():await joinPair(s,{aiCount:6});
  const stages=await readyPair(host,guest);
  host.send({type:'telemetry'});
  const before=await host.wait(m=>m.type==='telemetry'&&m.phase==='PICK');
  assert.equal(before.total.physicsHz,null);
  host.send({type:'pick',seq:stages[0].seq,revision:stages[0].revision,slot:0});
  guest.send({type:'pick',seq:stages[1].seq,revision:stages[1].revision,slot:0});
  const now=await host.wait(m=>m.type==='snapshot'&&m.go===true,{timeout:15_000});
  assert.equal(now.cars.length,8);
  if(!diagnostic)for(const peer of [host,guest])peer.send({type:'input',seq:1,steer:0,throttle:0.6,brake:0});
  await delay(6100);
  const at=host.messages.length;
  host.send({type:'telemetry'});
  const active=await host.wait(m=>m.type==='telemetry',{after:at});
  assert.equal(active.phase,'RACING');
  assert.ok(active.recent.physicsHz>0&&active.recent.snapshotHz>0&&active.traffic.outBytes>0);
  await guest.close();
  const ended=await host.wait(m=>m.type==='telemetry'&&m.disconnects.count>=1,{timeout:5000});
  const safe=m=>({phase:m.phase,targets:m.targets,observedAtMs:m.observedAtMs,recent:m.recent,
    total:m.total,traffic:m.traffic,disconnects:m.disconnects});
  console.log(JSON.stringify({utc:new Date().toISOString(),node:process.version,method:diagnostic?'loopback WS, two diagnostic seats plus six AI, stock AI drives both seats, active-wall-time counters, no Internet link':'loopback WS, two scripted inputs and stock six AI, active-wall-time counters, no Internet link',before:safe(before),active:safe(active),afterPeerClose:safe(ended)},null,2));
  if(diagnostic){
    host.send({type:'endDiagnostic',runId:run.runId});
    await host.wait(m=>m.type==='diagnosticEnded');
    assert.equal(s.rooms.size,0);
  }
  await host.close();
}finally{await s.close();}
