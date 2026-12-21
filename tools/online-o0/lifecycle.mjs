// Real Harbor ten-lap lifecycle; two sockets make all picks. For finite unattended
// driving only, replace the two human physics drivers with the stock AI driver.
// Not two human drivers, selected card modifiers, a WAN test, or a season settlement.
import assert from 'node:assert/strict';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {setDriver,raceView} from '../../js/sim/race.js';
import {createAiDriver} from '../../js/sim/ai.js';
import {startO0Server} from './server.mjs';
import {joinPair,readyPair} from './probe-client.mjs';

const stages=['START_PICK','LAP_3_PICK','LAP_5_PICK','LAP_7_PICK'];
async function run(aiCount) {
  let now=30000,proof=[],peers=[];
  const server=await startO0Server({aiCount,seed:73,manual:true,now:()=>now});
  try{
    const {host,guest,w1,w2,room}=await joinPair(server,{aiCount});peers=[host,guest];
    await readyPair(host,guest);
    const driven=[w1.carId,w2.carId];
    for(const id of driven)setDriver(room.race,id,createAiDriver(id,room.race.track),{log:false});
    let stageCount=0,overrun=0;
    const lastSeqs=new Set();
    while(room.phase!=='FINISHED'){
      if(room.phase==='PICK'){
        assert.ok(stageCount<4,'unexpected extra pick');
        const expected=stages[stageCount];
        const pair=await Promise.all(peers.map(p=>p.wait(m=>m.type==='stage'&&m.stage===expected)));
        assert.equal(pair[0].seq,pair[1].seq);assert.ok(!lastSeqs.has(pair[0].seq));lastSeqs.add(pair[0].seq);
        const tick=room.race.tick,laps=room.race.cars.map(c=>c.session.lap);
        if(stageCount)assert.ok(Math.max(...driven.map(id=>room.race.byId[id].session.lap))>=stageCount*2);
        const before=JSON.stringify(raceView(room.race));
        for(let j=0;j<600;j++){now+=1000/60;room.step(now);}
        assert.equal(room.race.tick,tick);assert.equal(JSON.stringify(raceView(room.race)),before);
        peers.forEach((p,i)=>{p.send({type:'pick',seq:pair[i].seq,slot:i});p.send({type:'pick',seq:pair[i].seq,slot:i});});
        await Promise.all(peers.map((p,i)=>p.barrier(900+stageCount*2+i)));
        if(stageCount){
          assert.equal(room.phase,'RESUME');
          const release=now+3000;
          now=release-1;room.step(now);
          assert.equal(room.phase,'RESUME');assert.equal(JSON.stringify(raceView(room.race)),before);
          now=release;room.step(now);assert.equal(room.phase,'RACING');
        }else assert.equal(room.phase,'RACING');
        proof.push({name:expected,tick,laps});stageCount++;continue;
      }
      assert.equal(room.phase,'RACING');
      for(let j=0;j<60&&room.phase==='RACING';j++){now+=1000/60;room.step(now);}
      if(++overrun>2400)throw new Error('10-lap watchdog exceeded: '+JSON.stringify(room.snapshot()));
      await nextTurn();
    }
    assert.equal(stageCount,4);assert.equal(room.counters.results,1);assert.equal(room.receipts.length,(aiCount+2)*4);
    assert.equal(room.race.finishOrder.length,aiCount+2);assert.ok(room.race.cars.every(c=>c.finished&&c.session.lap===10));
    const [resA,resB]=await Promise.all(peers.map(p=>p.wait(m=>m.type==='result')));
    assert.deepEqual(resA,resB);assert.equal(resA.pointsTotal,aiCount===6?39:null);
    for(let i=0;i<120;i++){now+=1000/60;room.step(now);}
    peers.forEach(p=>p.send({type:'pick',seq:proof.length,slot:0}));
    await Promise.all(peers.map((p,i)=>p.barrier(950+i)));
    peers.forEach(p=>assert.equal(p.messages.filter(r=>r.msg.type==='result').length,1));
    const bytes=peers.map(p=>p.messages.filter(r=>r.msg.type==='snapshot').reduce((n,r)=>n+r.bytes,0));
    const payload=peers.map(p=>p.messages.reduce((n,r)=>n+r.bytes,0));
    const wsBytes=peers.map(p=>p.messages.reduce((n,r)=>n+r.bytes+(r.bytes<126?2:r.bytes<65536?4:10),0));
    return {aiCount,humanSeatsDrivenByStockAi:2,physicsHz:60,track:'Harbor Ring',seed:73,
      grants:proof,finished:room.race.finishOrder,raceTicks:room.race.tick,simulationSeconds:room.race.tick/60,
      finalFinishTimeSeconds:Math.max(...room.race.cars.map(c=>c.finishTime)),singleResultFramesPerPeer:[1,1],
      resultPointsTotal:resA.pointsTotal,receiptCount:room.receipts.length,
      snapshotPayloadBytesReceivedPerPeer:bytes,totalReceivedJsonBytesPerPeer:payload,totalEstimatedWsEgressBytesPerPeer:wsBytes};
  }finally{await Promise.all(peers.map(p=>p.close()));await server.close();}
}
const runs=[];for(const ai of [0,6])runs.push(await run(ai));
console.log(JSON.stringify({method:'Accelerated official stepRace at 1/60; stock AI substitutes for two human driving inputs. Socket picks + duplicate retries + monotonic fake wall.',runs},null,2));
