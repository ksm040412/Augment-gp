// Real ten-lap Harbor physics on an accelerated clock. Native loopback WS
// controls picks/reconnect; stock AI substitutes for human steering only.
import assert from 'node:assert/strict';
import {setImmediate as turn} from 'node:timers/promises';
import {test} from 'node:test';
import {setDriver} from '../../js/sim/race.js';
import {createAiDriver} from '../../js/sim/ai.js';
import {startO0Server} from './server.mjs';
import {connectProbe,readyPair} from './probe-client.mjs';
const stages=['START_PICK','LAP_3_PICK','LAP_5_PICK','LAP_7_PICK'];

async function verify(seed,mode,aiCount=0,defaultPace=false) {
  let wall=30000;
  const server=await startO0Server({manual:true,seed,now:()=>wall});
  const peers=[];
  const connect=async()=>{const p=await connectProbe(server.url);peers.push(p);return p;};
  try{
    const host=await connect(),guest=await connect();
    const modeField=mode==='o1'?{mode}:{};
    host.send({type:'create',aiCount,...modeField});
    const first=await host.wait(m=>m.type==='welcome');
    guest.send({type:'join',code:first.code,...modeField});
    const second=await guest.wait(m=>m.type==='welcome');
    const room=server.rooms.get(first.code);
    await readyPair(host,guest);
    for(const w of [first,second])setDriver(room.race,w.carId,defaultPace?createAiDriver(w.carId,room.race.track):room.ais.get(w.carId),{log:false});
    let phaseCount=0;
    while(room.phase!=='FINISHED'){
      assert.ok(room.race.tick<40000,'finish watchdog');
      if(room.phase==='PICK'){
        assert.ok(phaseCount<4);
        const [a,b]=await Promise.all([host,guest].map(p=>p.wait(m=>m.type==='stage'&&m.stage===stages[phaseCount])));
        for(const [i,p,g] of [[0,host,a],[1,guest,b]])p.send({type:'pick',seq:g.seq,revision:g.revision,slot:i});
        await host.wait(m=>m.type==='applied'&&m.seq===a.seq);
        phaseCount++;
      }else if(room.phase==='RESUME'){
        wall=room.deadline;room.step(wall);
      }else{
        assert.equal(room.phase,'RACING');
        for(let j=0;j<50&&room.phase==='RACING';j++){wall+=1000/60;room.step(wall);}
        await turn();
      }
    }
    const [a,b]=await Promise.all([host,guest].map(p=>p.wait(m=>m.type==='result')));
    assert.deepEqual(a,b);
    assert.equal(phaseCount,4);
    const assertFinal=p=>{
      const messages=p.messages.map(r=>r.msg);
      const sameTick=messages.filter(m=>m.type==='snapshot'&&m.tick===a.tick);
      const latest=messages.findLast(m=>m.type==='snapshot');
      assert.equal(sameTick.length,1,'result tick '+a.tick+', last snapshot '+latest?.tick
        +', unfinished '+latest?.cars.filter(c=>!c.done).length+'; expected exactly one on the result tick');
      const final=sameTick[0];
      assert.equal(final.phase,'FINISHED');
      assert.equal(final.tick,room.race.tick);
      assert.equal(final.cars.length,2+aiCount);
      assert.ok(final.cars.every(c=>c.done&&c.lap===10));
      assert.deepEqual(final.cars.map(c=>[c.id,c.rank]),
        a.entries.map(e=>[e.carId,e.rank]));
      assert.ok(messages.indexOf(final)<messages.findIndex(m=>m.type==='result'),'final snapshot precedes result');
      assert.equal(messages.filter(m=>m.type==='result').length,1);
      return final;
    };
    const final=assertFinal(host);
    assert.deepEqual(assertFinal(guest),final);
    assert.equal(a.pointsTotal,aiCount===6?39:null);
    const granted=room.receipts.length,total=room.counters.snapshots;
    assert.equal(granted,(2+aiCount)*4);
    await guest.close();
    await host.barrier(800);
    wall+=200;
    const back=await connect();
    back.send({type:'resume',code:first.code,token:second.token,...modeField});
    const welcome=await back.wait(m=>m.type==='welcome');
    assert.equal(welcome.carId,second.carId);
    assert.deepEqual(await back.wait(m=>m.type==='result'),a);
    assert.deepEqual(assertFinal(back),final,'the final frame is identical on resume');
    assert.equal((await back.wait(m=>m.type==='selectionState')).committed.length,4);
    for(let i=0;i<12;i++){wall+=1000/60;room.step(wall);}
    for(const p of [host,back])p.send({type:'pick',seq:4,slot:0,revision:0});
    await Promise.all([host.barrier(901),back.barrier(902)]);
    assert.equal(room.receipts.length,granted);
    assert.equal(room.counters.results,1);
    assert.equal(room.counters.snapshots,total);
    assertFinal(host);assertFinal(back);
    return final.tick;
  }finally{await Promise.all(peers.map(p=>p.close()));await server.close();}
}

for(const seed of [73,59,1])test('O1 ten-lap final snapshot/reconnect, seed '+seed,async t=>{
  const tick=await verify(seed,'o1');
  t.diagnostic('final snapshot = result tick '+tick+'; cadence remainder '+tick%3);
});
test('final tick on the ordinary 20Hz cadence sends a single snapshot before result',async t=>{
  const tick=await verify(59,'o1',0,true);
  assert.equal(tick%3,0);
  t.diagnostic('cadence-aligned final tick '+tick);
});
test('legacy O0 eight cars keep the 39-point result with identical final replay',async t=>{
  const tick=await verify(73,'o0',6);t.diagnostic('O0 final tick '+tick);
});
