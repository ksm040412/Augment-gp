// Operator harness. Always starts an isolated loopback server; never dials a production address.
// Separate processes keep probe WebSocket parsing, client/JSON metrics and console output OUT
// of the server's CPU/RSS sample. All testing resources are terminated when done.
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {startO0Server} from './server.mjs';
import {connectProbe,readyPair} from './probe-client.mjs';
import {timing,createCadence} from '../../js/online/o1-diagnostics.js';
const file=fileURLToPath(import.meta.url),round=n=>Math.round(n*100)/100,MiB=1024*1024;
if(process.argv.includes('--worker')&&process.send){
  const server=await startO0Server({seed:73,aiCount:0}); // ignore any external environment variables
  process.on('message',op=>{
    if(op==='measure')process.send({cpu:process.cpuUsage(),rss:process.memoryUsage.rss(),at:performance.now()});
  });
  process.on('disconnect',async()=>{await server.close();process.exit(0);});
  process.send({url:server.url});
}else{
  const seconds=Number(process.argv[2]??10);assert.ok(Number.isInteger(seconds)&&seconds>=5&&seconds<=90,'5..90 seconds');
  async function measure(kind){
    const aiCount=kind==='o0-8'?6:0,mode=kind==='o1-2'?'o1':null,peers=[];
    const child=fork(file,['--worker'],{stdio:['ignore','ignore','inherit','ipc']});
    async function request(){const pending=once(child,'message',{signal:AbortSignal.timeout(4000)});child.send('measure');return (await pending)[0];}
    try{
      const [{url}]=await once(child,'message',{signal:AbortSignal.timeout(15000)});
      assert.equal(new URL(url).hostname,'127.0.0.1');
      for(let i=0;i<2;i++)peers.push(await connectProbe(url));
      const [a,b]=peers;
      a.send({type:'create',...(mode?{mode}:{}),aiCount});const w=await a.wait(m=>m.type==='welcome');
      b.send({type:'join',code:w.code,...(mode?{mode}:{})});await b.wait(m=>m.type==='welcome');
      const stages=await readyPair(a,b);for(let i=0;i<2;i++)peers[i].send({type:'pick',slot:i,seq:1,revision:stages[i].revision});
      const go=await a.wait(m=>m.type==='snapshot'&&m.go===true,{timeout:18000});
      assert.equal(go.cars.length,2+aiCount);
      for(const p of peers)p.send({type:'input',seq:1,stageSeq:1,steer:0,throttle:.65,brake:0});
      const telemetry=async()=>{const n=a.messages.length;a.send({type:'telemetry'});return a.wait(m=>m.type==='telemetry',{after:n});};
      const beforeT=await telemetry(),start=a.messages.length,samples=[await request()],rtts=[];
      for(let i=0;i<seconds;i++){const at=performance.now();await a.barrier(100+i);rtts.push(performance.now()-at);
        await sleep(Math.max(0,1000-(performance.now()-at)));samples.push(await request());}
      const endT=await telemetry(),first=samples[0],last=samples.at(-1),durationMs=last.at-first.at;
      const cpuMs=(last.cpu.user+last.cpu.system-first.cpu.user-first.cpu.system)/1000;
      const d=(k)=>endT.traffic[k]-beforeT.traffic[k],phaseMs=endT.total.raceMs-beforeT.total.raceMs,
        hz=k=>round(1000*(endT.total[k]-beforeT.total[k])/phaseMs),cadence=createCadence();
      for(const {at,msg} of a.messages.slice(start))if(msg.type==='snapshot'&&msg.phase==='RACING'&&msg.go)cadence.snapshot(at,msg);
      const c=cadence.read(performance.now());
      return {kind,activeMs:round(phaseMs),seed:73,location:'loopback',physicsHz:hz('physicsTicks'),snapshotHz:hz('snapshots'),
        roomAppBytes:{rx:d('inBytes'),tx:d('outBytes')},rttMs:timing(rtts),snapshotArrivalMs:c.arrivalIntervalsMs,
        arrivalGapsOver150ms:c.arrivalGapsOver150ms,disconnects:endT.disconnects.count-beforeT.disconnects.count,
        serverProcess:{wallMs:round(durationMs),cpuMs:round(cpuMs),cpuPercentOfOneCore:round(100*cpuMs/durationMs),
          rssStartMiB:round(first.rss/MiB),rssEndMiB:round(last.rss/MiB),rssPeakSampledMiB:round(Math.max(...samples.map(s=>s.rss))/MiB)}};
    }finally{await Promise.allSettled(peers.map(x=>x.close()));if(child.connected)child.disconnect();}
  }
  const rows=[];for(const kind of ['o0-2','o0-8','o1-2'])rows.push(await measure(kind));
  console.log(JSON.stringify({utc:new Date().toISOString(),arch:process.arch,node:process.version,
    method:'Same host, fresh Node process per row; first straight after GO, two scripted native WS clients, no GPU. O0 2 vs 8 uses identical lightweight protocol, O1 2 includes the richer driving snapshot. O1 8 not implemented. RSS = 1s sampling, not a hard maximum; CPU = server process only; bytes = server race telemetry excluding measurement/handshake, not TCP/TLS/billing. Short samples are not a whole race.',rows},null,2));
}
