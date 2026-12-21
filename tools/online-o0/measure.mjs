// Standalone loopback experiment. No outside transport or hosted service.
import assert from 'node:assert/strict';
import {setTimeout as delay,setImmediate as nextTurn} from 'node:timers/promises';
import os from 'node:os';
import {startO0Server} from './server.mjs';
import {connectProbe,joinPair,readyPair} from './probe-client.mjs';

const rnd=(n,d=3)=>n==null||!Number.isFinite(n)?null:Number(n.toFixed(d));
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const q=(a,p)=>a.length?[...a].sort((a,b)=>a-b)[Math.max(0,Math.ceil(a.length*p)-1)]:null;
const summary=a=>({n:a.length,mean:rnd(mean(a)),p50:rnd(q(a,.5)),p95:rnd(q(a,.95)),max:rnd(q(a,1))});
// RFC 6455 small, single-frame text estimate. No TLS/TCP/IP/ACK/header compression or billing multiplier.
const frameBytes=(n,masked)=>n+(n<126?2:n<65536?4:10)+(masked?4:0);
async function impairment(server){
  const client=await connectProbe(server.url);
  try{
    const rows=[];
    for(const {rtt,jitter,drop} of [
      {rtt:0,jitter:0,drop:0},...([30,60,100,150,250].map(rtt=>({rtt,jitter:0,drop:0}))),
      {rtt:100,jitter:18,drop:5}
    ]){
      // Timers around a real ping/reply. Datagram loss is NOT induced in TCP:
      // the last condition intentionally suppresses every fifth outgoing *application* probe.
      const samples=[],N=20,pending=[];
      for(let i=0;i<N;i++){
        if(!drop||(i+1)%drop!==0) pending.push((async()=>{
          const t=performance.now(),id=rows.length*100+i+1;
          const a=jitter?[0,-1,1,.5,-.5][i%5]*jitter:0,b=jitter?[1,0,-1,1,-.5][i%5]*jitter:0;
          if(rtt) await delay(rtt/2+a);
          const after=client.messages.length;
          client.send({type:'ping',id});await client.wait(m=>m.type==='pong'&&m.id===id,{after});
          if(rtt) await delay(rtt/2+b);
          samples.push({i,ms:performance.now()-t});
        })());
        await delay(14);
      }
      await Promise.all(pending);samples.sort((a,b)=>a.i-b.i);
      const d=samples.map(s=>s.ms),j=d.slice(1).map((n,i)=>Math.abs(d[i]-n));
      rows.push({targetRttMs:rtt,oneWayScheduledJitterMs:jitter,probes:N,applicationSuppressed:N-d.length,
        observedRttMs:summary(d),meanConsecutiveRttDifferenceMs:rnd(mean(j))});
    }
    return rows;
  }finally{await client.close();}
}

async function live(aiCount){
  const server=await startO0Server({aiCount,seed:73});
  let peers=[];
  try{
    const {host,guest,room}=await joinPair(server,{aiCount});peers=[host,guest];
    const stage=await readyPair(host,guest);
    peers.forEach((p,i)=>p.send({type:'pick',seq:stage[i].seq,slot:0}));
    await Promise.all(peers.map((p,i)=>p.barrier(300+i)));
    let seq=0;
    // Observe active driving, not just red lights; new throttle edge after GO.
    const go=room.race.lights?room.race.lights.firstTick+(room.race.lights.count-1)*room.race.lights.gapTicks+room.race.lights.holdTicks:0;
    const waitAt=performance.now();
    while(room.race.tick<=go+2){
      if(performance.now()-waitAt>17000)throw Error('real-time race did not start');
      await delay(30);
    }
    const start=performance.now(),firstTick=room.race.tick;
    const sockStart=peers.map(p=>[p.messages.length,p.outbound.length]);
    const cpu=process.cpuUsage();
    const timer=setInterval(()=>peers.forEach((p,i)=>p.send({type:'input',seq:++seq,throttle:i?.75:.9,brake:0,steer:i?.04:-.04})),50);
    try{await delay(5000);}finally{clearInterval(timer);}
    const duration=(performance.now()-start)/1000,ticks=room.race.tick-firstTick,cp=process.cpuUsage(cpu);
    const perPeer=peers.map((p,i)=>{
      const incoming=p.messages.slice(sockStart[i][0]).filter(x=>x.msg.type==='snapshot');
      const outgoing=p.outbound.slice(sockStart[i][1]).filter(x=>x.type==='input');
      assert.ok(incoming.length>0&&outgoing.length>0);
      const gaps=incoming.slice(1).map((row,j)=>row.at-incoming[j].at);
      const bytes=incoming.reduce((n,r)=>n+r.bytes,0),up=outgoing.reduce((n,r)=>n+r.bytes,0);
      return {snapshots:incoming.length,hz:rnd(incoming.length/duration),gapMs:summary(gaps),
        meanSnapshotPayloadBytes:rnd(bytes/incoming.length),egressBps:rnd(bytes/duration),
        estimatedWsEgressBps:rnd(incoming.reduce((n,r)=>n+frameBytes(r.bytes,false),0)/duration),
        inputMessages:outgoing.length,upBps:rnd(up/duration),estimatedWsIngressBps:rnd(outgoing.reduce((n,r)=>n+frameBytes(r.bytes,true),0)/duration),
        carsSnapshot:incoming.at(-1).msg.cars.length};
    });
    assert.ok(perPeer.every(p=>p.carsSnapshot===aiCount+2));
    return {aiCount,humanSockets:2,timeSeconds:rnd(duration),ticks,physicsHz:rnd(ticks/duration),
      combinedProcessCpuMs:rnd((cp.user+cp.system)/1000),perPeer};
  }finally{await Promise.all(peers.map(p=>p.close()));await server.close();}
}
async function fixed(aiCount){
  let now=20_000;
  const server=await startO0Server({aiCount,seed:73,manual:true,now:()=>now});
  let peers=[];
  try{
    const {host,guest,room}=await joinPair(server,{aiCount});peers=[host,guest];
    const stage=await readyPair(host,guest);
    peers.forEach((p,i)=>p.send({type:'pick',seq:stage[i].seq,slot:0}));
    await Promise.all(peers.map((p,i)=>p.barrier(502+i)));
    function step(){now+=1000/60;room.step(now);}
    for(let i=0;i<720;i++)step();
    peers.forEach((p,i)=>p.send({type:'input',seq:1,throttle:.9,brake:0,steer:i?.01:-.01}));
    await Promise.all(peers.map((p,i)=>p.barrier(505+i)));
    const values=[],cpu=process.cpuUsage(),start=room.race.tick;
    // Chunked yields permit WS buffers to drain. Timings bracket only synchronous room.step.
    for(let block=0;block<60;block++){
      for(let i=0;i<60;i++){const t=performance.now();step();values.push(performance.now()-t);}
      await nextTurn();
    }
    const cp=process.cpuUsage(cpu);assert.equal(room.race.tick-start,3600);
    return {aiCount,actualCars:room.race.cars.length,steps:values.length,synchronousStepMs:summary(values),
      totalProcessCpuMsPerStep:rnd((cp.user+cp.system)/1000/values.length),
      humanSeatControllers:'two bounded scripted network inputs held, not two racing AI'};
  }finally{await Promise.all(peers.map(p=>p.close()));await server.close();}
}
const liveOnly=process.argv.includes('--live-only');
let net=null;
if(!liveOnly){const server=await startO0Server({manual:true});try{net=await impairment(server);}finally{await server.close();}}
const runs=[];for(const aiCount of [0,6])runs.push({fixed:liveOnly?null:await fixed(aiCount),live:await live(aiCount)});
const raceSeconds=Number(process.env.O0_PROJECTION_SECONDS||600);
if(!Number.isFinite(raceSeconds)||raceSeconds<=0)throw Error('Invalid O0_PROJECTION_SECONDS');
const projections=runs.map(({live})=>{
  const down=live.perPeer.reduce((n,p)=>n+p.estimatedWsEgressBps,0);
  const up=live.perPeer.reduce((n,p)=>n+p.estimatedWsIngressBps,0);
  return {aiCount:live.aiCount,raceSecondsAssumed:raceSeconds,roomWsEgressMB:rnd(down*raceSeconds/1e6),
    roomWsIngressMB:rnd(up*raceSeconds/1e6),tenRaceRoomWsEgressMB:rnd(10*down*raceSeconds/1e6),
    tenRaceRoomWsIngressMB:rnd(10*up*raceSeconds/1e6)};
});
console.log(JSON.stringify({runUtc:new Date().toISOString(),node:process.version,platform:process.platform,
  cpu:os.cpus()[0]?.model,stage:'O0 / local WS only / built-in Harbor physics',net,runs,projections},null,2));
