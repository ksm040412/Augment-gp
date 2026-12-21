// Ordered, reliable transport model over genuine loopback WebSocket. No external
// network or kernel packet filter. Holds later messages behind a missing segment
// until a modeled retransmission; does not claim to drop actual TCP packets.
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {connectProbe} from './probe-client.mjs';
const server=await startO0Server({manual:true});
let p;
try {
 p=await connectProbe(server.url);const records=[],jobs=[];
 const retryAfterMs=160,oneWayMs=50,intervalMs=50,lossSeqs=[5,15];
 let earliestNext=0,chain=Promise.resolve();
 for(let i=0;i<24;i++){
   const index=i,sent=performance.now(),after=p.messages.length;
   const ownArrival=sent+oneWayMs+(lossSeqs.includes(index)?retryAfterMs:0);earliestNext=Math.max(earliestNext,ownArrival);
   const target=earliestNext;
   chain=chain.then(async()=>{await sleep(Math.max(0,target-performance.now()));p.send({type:'ping',id:index});});
   jobs.push((async()=>{await p.wait(m=>m.type==='pong'&&m.id===index,{after});await sleep(oneWayMs);
     records.push({probe:index,rttMs:+(performance.now()-sent).toFixed(2)});})());
   await sleep(intervalMs);
 }
 await Promise.all(jobs);assert.deepEqual(records.map(r=>r.probe),Array.from({length:24},(_,i)=>i));
 const lat=records.map(r=>r.rttMs).sort((a,b)=>a-b);
 console.log(JSON.stringify({mode:'simulated uplink TCP head-of-line stall; no kernel loss injection',
  targetRttMs:oneWayMs*2,inputFrameIntervalMs:intervalMs,assumedRetryMs:retryAfterMs,
  modeledFirstTransmissionLossForProbe:lossSeqs,deliveredInOrder:records.length,
  p50Ms:(lat[11]+lat[12])/2,p95Ms:lat[22],maxMs:lat[23],records},null,2));
}finally{if(p)await p.close();await server.close();}
