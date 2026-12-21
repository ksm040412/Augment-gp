// End-to-end diagnostic entry point. Real loopback WS, original 60 Hz stepRace, accelerated
// manual clock. No manual replacements of drivers, card receipts, positions or lap counters.
import assert from 'node:assert/strict';
import {setImmediate as turn} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {connectProbe} from './probe-client.mjs';

let wall=123000;
const server=await startO0Server({manual:true,seed:73,now:()=>wall});
const opened=[];
async function peer(){const p=await connectProbe(server.url);opened.push(p);return p;}
const stages=[];
try{
  const host=await peer();let guest=await peer();
  host.send({type:'create',diagnostic:true,aiCount:6});
  const a=await host.wait(m=>m.type==='welcome');guest.send({type:'join',code:a.code});
  const b=await guest.wait(m=>m.type==='welcome');const room=server.rooms.get(a.code);
  for(const p of [host,guest])p.send({type:'ready'});
  await host.wait(m=>m.type==='stage'&&m.seq===1);
  const expected=['START_PICK','LAP_3_PICK','LAP_5_PICK','LAP_7_PICK'];
  while(room.phase!=='FINISHED'){
    assert.ok(room.race.tick<60*20*60,'20 simulated minute watchdog');
    if(room.phase==='PICK'){
      const seq=stages.length+1;
      const [h,g]=await Promise.all([host,guest].map(p=>p.wait(m=>m.type==='stage'&&m.seq===seq)));
      assert.equal(h.stage,expected[seq-1]);assert.equal(h.deadline,g.deadline);assert.equal(g.deadline-wall,20000);
      const tick=room.race.tick;
      for(let j=0;j<30;j++){wall+=1000/60;room.step(wall);}
      assert.equal(room.race.tick,tick);
      guest.send({type:'pick',seq,revision:g.revision,slot:1});
      await guest.wait(m=>m.type==='selectionState'&&m.active?.seq===seq&&m.active.lockedCard===g.offers[1]);
      if(seq===2){await guest.close();await host.wait(m=>m.type==='diagnosticStatus'&&m.seats[1]?.connected===false);}
      host.send({type:'pick',seq,revision:h.revision,slot:0});
      await host.wait(m=>m.type==='applied'&&m.seq===seq);
      if(seq===2){
        guest=await peer();guest.send({type:'resume',code:b.code,token:b.token});
        const w=await guest.wait(m=>m.type==='welcome');assert.equal(w.participantId,b.participantId);
      }
      const state=await guest.wait(m=>m.type==='selectionState'&&!m.active&&m.committed.length===seq);
      assert.deepEqual(state.owned.at(-1),g.offers[1]);
      assert.equal(state.rolls,room.deck.cars[b.carId].remainingRerolls);
      guest.send({type:'pick',seq,revision:g.revision,slot:1});await guest.barrier(1000+seq);
      assert.equal(room.receipts.length,seq*8);
      stages.push({stage:h.stage,lap:[1,3,5,7][seq-1],tick});
      continue;
    }
    if(room.phase==='RESUME'){
      wall=room.deadline;room.step(wall);assert.equal(room.phase,'RACING');continue;
    }
    assert.equal(room.phase,'RACING');
    for(let i=0;i<45&&room.phase==='RACING';i++){wall+=1000/60;room.step(wall);}
    await turn();
  }
  const [ra,rb]=await Promise.all([host,guest].map(p=>p.wait(m=>m.type==='result')));
  assert.deepEqual(ra,rb);assert.equal(room.counters.results,1);assert.equal(ra.pointsTotal,39);
  assert.equal(stages.length,4);assert.equal(room.race.finishOrder.length,8);
  assert.ok(room.race.cars.every(c=>c.finished&&c.session.lap===10));
  host.send({type:'endDiagnostic',runId:a.runId});
  await Promise.all([host,guest].map(p=>p.wait(m=>m.type==='diagnosticEnded')));
  assert.equal(server.rooms.size,0);
  console.log(JSON.stringify({method:'loopback diagnostic room; AI drives all 8-car seats; accelerated fixed 60Hz, not wall-rate or WAN',
    circuit:'Harbor Ring',seed:73,stages,guestResumedAfterCommitOnLap:3,receiptCount:room.receipts.length,
    finishedCars:room.race.finishOrder.length,completedLaps:80,totalPoints:ra.pointsTotal,results:room.counters.results,
    raceTicks:room.race.tick,explicitlyReleased:true}));
} finally {await Promise.all(opened.map(p=>p.close()));await server.close();}
