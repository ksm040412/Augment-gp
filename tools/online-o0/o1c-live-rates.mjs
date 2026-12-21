// Actual loopback WS and wall-clock rates; excludes GPU/network price claims.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {connectProbe,readyPair} from './probe-client.mjs';
const server=await startO0Server({seed:73}),peers=[];
try{
  for(let i=0;i<2;i++)peers.push(await connectProbe(server.url));
  const [host,guest]=peers;
  host.send({type:'create',mode:'o1'});const h=await host.wait(m=>m.type==='welcome');
  guest.send({type:'join',mode:'o1',code:h.code});await guest.wait(m=>m.type==='welcome');
  const stages=await readyPair(host,guest);
  for(const [i,p] of peers.entries())p.send({type:'pick',slot:i,seq:1,revision:stages[i].revision});
  await host.wait(m=>m.type==='snapshot'&&m.go,{timeout:15000});
  for(const p of peers)p.send({type:'input',seq:1,stageSeq:1,steer:0,throttle:.2,brake:0});
  await delay(6100);
  const since=host.messages.length;host.send({type:'telemetry'});
  const {recent,total,traffic,disconnects:{count}}=await host.wait(m=>m.type==='telemetry',{after:since});
  assert.equal(count,0);
  assert.ok(recent.physicsHz>0&&recent.snapshotHz>0);
  const wire=host.messages.map(r=>r.msg).filter(m=>m.type==='snapshot'&&m.go);
  const size=m=>Buffer.byteLength(JSON.stringify(m));
  const current=wire.reduce((n,m)=>n+size(m),0);
  const withoutCondition=wire.reduce((n,m)=>n+size({...m,cars:m.cars.map(({impactTick,damage,repair,...c})=>c)}),0);
  console.log(JSON.stringify({method:'actual loopback two-seat O1, real wall-clock Node 24; scripted input, no collision fixture or GPU',
    node:process.version,observations:{recent,total,traffic,disconnectCount:count},snapshotBodyBytesPerSeat:{samples:wire.length,current,estimatedWithoutAddedCarFields:withoutCondition}},null,2));
}finally{await Promise.all(peers.map(p=>p.close()));await server.close()}
