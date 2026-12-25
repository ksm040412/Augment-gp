// 실제 시간으로 10랩을 완주시키며 틱 속도, 스냅샷 간격, 메모리, 전송량을 잰다. 로컬 workerd 결과이고 실제 배포 결과가 아니다.
// 사용: node test/bench.mjs 0|6   (AI 수)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { dial, door, startOnline, wire } from './helpers.mjs';
import { FREE } from '../src/limits.mjs';
const ai=Number(process.argv[2]??0);assert.ok([0,6].includes(ai));
const mf=await startOnline({entry:'bench-worker.mjs',inspectorPort:0});
const pid=execFileSync('ps',['-eo','pid=,ppid=,comm='],{encoding:'utf8'}).split('\n').map(l=>l.trim().split(/\s+/)).find(r=>Number(r[1])===process.pid&&r[2]?.startsWith('workerd'))?.[0];
const rss=()=>Number(/VmRSS:\s+(\d+)/.exec(readFileSync('/proc/'+pid+'/status','utf8'))[1])/1024;
const inspector=await mf.getInspectorURL();
const list=await (await fetch('http://'+inspector.host+'/json/list')).json(),ws=new WebSocket(list[0].webSocketDebuggerUrl);await new Promise(r=>{ws.onopen=r;});
let call=0;const heap=()=>new Promise(ok=>{const id=++call,f=e=>{const m=JSON.parse(e.data);if(m.id===id){ws.removeEventListener('message',f);ok(m.result);}};ws.addEventListener('message',f);ws.send(JSON.stringify({id,method:'Runtime.getHeapUsage'}));});
const mode={mode:'o1',wire},a=await door(mf,{action:'create'}),host=await dial(mf,a.path);
host.send({type:'create',aiCount:ai,...mode});const w=await host.wait(m=>m.type==='welcome');
const guest=await dial(mf,(await door(mf,{action:'join',code:a.code})).path);guest.send({type:'join',code:w.code,...mode});await guest.wait(m=>m.type==='welcome');
const peers=[host,guest],arrivals=[],out={bytes:0,messages:0},sent={bytes:0,messages:0},seen=new Set();let stage=0,racing=false,last=null,id=0,seq=0;
const say=(p,m)=>{const t=JSON.stringify(m);sent.bytes+=t.length;sent.messages++;try{p.send(t);}catch{}};
const snaps={bytes:0,n:0};
for(const [i,p] of peers.entries()){
 p.ws.addEventListener('message',e=>{
  const binary=typeof e.data!=='string',size=binary?e.data.byteLength:Buffer.byteLength(e.data),m=binary?p.messages.at(-1):JSON.parse(e.data);
  out.bytes+=size;out.messages++;if(binary){snaps.bytes+=size;snaps.n++;}p.messages.length=0;
  if(ai&&m?.type==='snapshot'&&m.phase==='RACING'){racing=true;stage=1;}
  if(m.type==='stage'&&!m.locked){stage=m.seq;racing=false;if(i===0)last=null;say(p,{type:'pick',seq:m.seq,slot:i,revision:m.revision});}
  if(m.type==='go'||(m.type==='applied'&&m.phase==='RACING'))racing=true;
  if(m.type==='result')seen.add(i),p.result=m;
  if(i===0&&m.type==='snapshot'&&m.phase==='RACING'){const t=performance.now();if(last!==null)arrivals.push(t-last);last=t;}
 });
}
const pings=setInterval(()=>peers.forEach(p=>say(p,{type:'ping',id:++id})),1500);
const inputs=setInterval(()=>{if(racing){seq++;peers.forEach((p,i)=>say(p,{type:'input',seq,stageSeq:stage,steer:[-1,0,1,0][(seq+i)%4],throttle:1,brake:0}));}},50);
const roomStats=async()=>{const ns=await mf.getDurableObjectNamespace('ROOMS');return ns.get(ns.idFromName(a.code)).stats();};
peers.forEach(p=>say(p,{type:'ready'}));
const started=performance.now(),mem=[],heaps=[];let stats=null;const cpu=()=>{const f=readFileSync('/proc/'+pid+'/stat','utf8').split(') ')[1].split(' ');return (Number(f[11])+Number(f[12]))/100;};const cpu0=cpu();
while(seen.size<2){
  if(performance.now()-started>15*60_000)throw Error('15분 안에 끝나지 않음');
  await sleep(5000);mem.push(rss());heaps.push((await heap()).usedSize/1048576);stats=await roomStats()??stats;
}
peers.forEach(p=>assert.equal(p.result?.type,'result'));
const total=(performance.now()-started)/1000,cpuUsed=cpu()-cpu0;clearInterval(pings);clearInterval(inputs);
arrivals.sort((x,y)=>x-y);const q=v=>Math.round(arrivals[Math.min(arrivals.length-1,Math.floor(arrivals.length*v))]*10)/10,r=v=>Math.round(v*100)/100;
const final=await roomStats(),result=host.result;assert.deepEqual(result,guest.result);assert.equal(result.entries.length,2+ai);
const raceSeconds=arrivals.reduce((s,v)=>s+v,0)/1000,seconds=total+60; // 결과 화면 60초까지 방이 살아 있다
const requests=sent.messages/FREE.messagesPerRequest+2,gb=seconds*FREE.gbPerObject;
console.log(JSON.stringify({kind:'로컬 workerd, 실제 시간, 두 차는 기본 AI가 운전, 입력은 사람당 초당 20번',cars:2+ai,finishTick:result.tick,wallSeconds:r(total),
  physicsHz:r(result.tick/raceSeconds),droppedMs:r(final.droppedMs),maxBatch:final.maxBatch,snapshotMs:{median:q(.5),p95:q(.95),p99:q(.99),max:q(1)},
  heapMB:{max:r(Math.max(...heaps)),last:r(heaps.at(-1))},processRssMB:{first:r(mem[0]),max:r(Math.max(...mem))},cpuSeconds:r(cpuUsed),
  toPlayers:{MB:r(out.bytes/1e6),messages:out.messages,kBpsEach:r(out.bytes/2/total/1000),snapshotAvgBytes:r(snaps.bytes/snaps.n)},cpuMsPerSecond:r(cpuUsed/total*1000),fromPlayers:{MB:r(sent.bytes/1e6),messages:sent.messages},
  freeEstimate:{gbSeconds:r(gb),requests:Math.ceil(requests),racesPerDayByDuration:Math.floor(FREE.gbSecondsPerDay/gb),racesPerDayByRequests:Math.floor(FREE.requestsPerDay/requests)},
  order:result.entries.slice(0,3).map(e=>e.carId)}));
ws.close();await mf.dispose();
