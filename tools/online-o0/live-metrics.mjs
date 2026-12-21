// Reproducible local sampling of the actual room telemetry, not an external baseline.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { startO0Server } from './server.mjs';
import { joinPair, readyPair } from './probe-client.mjs';

const s=await startO0Server({seed:19,aiCount:6});
try{
  const {host,guest}=await joinPair(s,{aiCount:6});
  const stages=await readyPair(host,guest);
  host.send({type:'telemetry'});
  const before=await host.wait(m=>m.type==='telemetry'&&m.phase==='PICK');
  assert.equal(before.total.physicsHz,null);
  host.send({type:'pick',seq:stages[0].seq,revision:stages[0].revision,slot:0});
  guest.send({type:'pick',seq:stages[1].seq,revision:stages[1].revision,slot:0});
  const now=await host.wait(m=>m.type==='snapshot'&&m.go===true,{timeout:15_000});
  assert.equal(now.cars.length,8);
  for(const peer of [host,guest])peer.send({type:'input',seq:1,steer:0,throttle:0.6,brake:0});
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
  console.log(JSON.stringify({utc:new Date().toISOString(),node:process.version,method:'loopback WS, two scripted inputs and stock six AI, active-wall-time counters, no Internet link',before:safe(before),active:safe(active),afterPeerClose:safe(ended)},null,2));
  await host.close();
}finally{await s.close();}
