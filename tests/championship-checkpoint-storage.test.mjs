import assert from 'node:assert/strict';
import test from 'node:test';
import {createChampionship,recordChampionshipResult} from '../js/sim/championship.js';
import {hasChampionshipCheckpoint,openChampionshipCheckpoint,promoteChampionshipCheckpoint,readChampionshipCheckpoint} from '../js/ui/championship-checkpoint.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {createRaceResumeCountdown} from '../js/ui/race-resume-countdown.js';

const mem=()=>{
  const map=new Map();
  return {map,blocked:false,readBlocked:false,getItem(k){if(this.readBlocked)throw Error('denied read');return map.get(k)??null;},
    setItem(k,v){if(this.blocked)throw Error('quota');map.set(k,String(v));},removeItem:k=>map.delete(k)};
};
const season=createChampionship({id:'same-id',seed:93,difficulty:'hard'});
const snap=(branchId,opts={})=>({ok:true,state:season,branchId,volatile:false,...opts});
const payload=n=>({from:'test payload',sequence:n});

test('branch and current unscored round bind the checkpoint independently of dates and URL ids',async()=>{
  const access={durable:mem(),temporary:mem()};
  const a=snap('same-id-a'),b=snap('same-id-b');
  const writer=openChampionshipCheckpoint(a,{access});
  assert.equal((await writer.save(payload(1))).ok,true);
  assert.equal(readChampionshipCheckpoint(b,access).kind,'none');
  assert.deepEqual(readChampionshipCheckpoint(a,access).payload,payload(1));
  const next=recordChampionshipResult(season,{round:1,trackId:'harbor-ring',result:{pointsTotal:39,
    entries:[10,8,6,5,4,3,2,1].map((points,i)=>({carId:'car-'+i,rank:i+1,points,finishTime:400+i,
      elapsedTime:395+i,bestLap:34,augments:['C01','C03','R01','R02']}))}});
  assert.equal(readChampionshipCheckpoint(snap('same-id-a',{state:next}),access).kind,'none');
  assert.equal(readChampionshipCheckpoint(snap('same-id-a',{state:{...season,seed:94}}),access).code,'invalid');
});

test('stale tabs and switched branch do not overwrite existing live progress',async()=>{
  const access={durable:mem(),temporary:mem()}, a=snap('slot');
  const tab1=openChampionshipCheckpoint(a,{access}),tab2=openChampionshipCheckpoint(a,{access});
  assert.equal((await tab1.save(payload(1))).ok,true);
  assert.equal((await tab2.save(payload(2))).code,'stale');
  const switched=openChampionshipCheckpoint(a,{access,stillCurrent:()=>false});
  assert.equal((await switched.save(payload(3))).code,'stale');
  assert.deepEqual(readChampionshipCheckpoint(a,access).payload,payload(1));
});

test('temporary progress survives quota failure and can be copied to a new tab after promotion',async()=>{
  const access={durable:mem(),temporary:mem()}, a=snap('promotion');
  const writer=openChampionshipCheckpoint(a,{access});
  assert.equal((await writer.save(payload(1))).temporary,false);
  access.durable.blocked=true;
  assert.equal((await writer.save(payload(2))).temporary,true);
  assert.equal((await promoteChampionshipCheckpoint(a,{access})).ok,false);
  access.durable.blocked=false;
  assert.deepEqual(await promoteChampionshipCheckpoint(a,{access}),{ok:true,kind:'checkpoint'});
  const fresh={durable:access.durable,temporary:mem()};
  assert.deepEqual(readChampionshipCheckpoint(a,fresh).payload,payload(2));
  assert.deepEqual(readChampionshipCheckpoint(a,access).payload,payload(2));
});

for(const blockedSlot of ['durable','temporary']){
  test('cold start cannot mistake unreadable '+blockedSlot+' for an empty slot',async()=>{
    const access={durable:mem(),temporary:mem()},a=snap('read-'+blockedSlot);
    await openChampionshipCheckpoint(a,{access}).save(payload(3));
    const key=[...access.durable.map.keys()][0];
    access.temporary.setItem(key,access.durable.getItem(key));
    const before=[...Object.values(access)].map(store=>[...store.map]);
    access[blockedSlot].readBlocked=true; // setItem remains writable
    const cold=openChampionshipCheckpoint(a,{access});
    assert.equal(cold.initial.code,'read-failed');
    assert.equal((await cold.save(payload(1))).code,'read-failed');
    assert.equal((await cold.restart()).code,'read-failed');
    assert.equal((await promoteChampionshipCheckpoint(a,{access})).code,'read-failed');
    assert.deepEqual(Object.values(access).map(store=>[...store.map]),before);
    access[blockedSlot].readBlocked=false;
    assert.deepEqual(openChampionshipCheckpoint(a,{access}).initial.payload,payload(3));
  });
}
test('verified session saves to the readable temporary slot and retries after durable reads recover',async()=>{
  const access={durable:mem(),temporary:mem()},a=snap('live-read');
  const writer=openChampionshipCheckpoint(a,{access});
  await writer.save(payload(3));
  const before=[...access.durable.map];
  access.durable.readBlocked=true;
  assert.deepEqual(await writer.save(payload(5)),{ok:true,temporary:true,readFailed:true});
  assert.deepEqual([...access.durable.map],before);
  assert.equal((await promoteChampionshipCheckpoint(a,{access})).code,'read-failed');
  access.durable.readBlocked=false;
  assert.deepEqual(readChampionshipCheckpoint(a,access).payload,payload(5));
  assert.equal((await writer.save(payload(5))).temporary,false);
  assert.deepEqual(readChampionshipCheckpoint(a,{...access,temporary:mem()}).payload,payload(5));
});
test('a temporary unreadable or unwritable slot never erases the last known checkpoint',async()=>{
  const access={durable:mem(),temporary:mem()},a=snap('temp-denied');
  const writer=openChampionshipCheckpoint(a,{access});
  await writer.save(payload(3));
  access.temporary.readBlocked=true;
  assert.equal((await writer.save(payload(5))).code,'read-failed');
  access.temporary.readBlocked=false;
  access.temporary.blocked=true;
  assert.equal((await writer.save(payload(5))).temporary,false,'durable is still writable');
  access.durable.blocked=true;
  assert.equal((await writer.save(payload(7))).code,'unavailable');
  assert.deepEqual(readChampionshipCheckpoint(a,access).payload,payload(5));
});
test('recovered storage is rechecked against another tab, including a newer provisional revision',async()=>{
  const access={durable:mem(),temporary:mem()},a=snap('read-race');
  const writer=openChampionshipCheckpoint(a,{access});
  await writer.save(payload(3));
  const key=[...access.durable.map.keys()][0];
  const original=JSON.parse(access.durable.getItem(key));
  access.durable.readBlocked=true;
  await writer.save(payload(5));
  await writer.save(payload(7));
  access.durable.setItem(key,JSON.stringify({...original,sequence:2,payload:payload(99)}));
  access.durable.readBlocked=false;
  assert.equal(readChampionshipCheckpoint(a,access).code,'conflict');
  assert.equal((await writer.save(payload(8))).code,'conflict');
  assert.equal((await promoteChampionshipCheckpoint(a,{access})).code,'conflict');
  assert.deepEqual(JSON.parse(access.durable.getItem(key)).payload,payload(99));
  assert.deepEqual(JSON.parse(access.temporary.getItem(key)).payload,payload(7));
});
test('explicit promotion copies a newer restart marker and cannot resurrect a lap in a fresh tab',async()=>{
  const access={durable:mem(),temporary:mem()},a=snap('restart');
  const writer=openChampionshipCheckpoint(a,{access});
  await writer.save(payload(3));
  const key=[...access.durable.map.keys()][0],before=access.durable.getItem(key);
  access.durable.blocked=true;
  assert.equal((await writer.restart()).temporary,true);
  assert.deepEqual(readChampionshipCheckpoint(a,access),{ok:true,kind:'none',temporary:true});
  assert.equal((await promoteChampionshipCheckpoint(a,{access})).ok,false);
  assert.equal(access.durable.getItem(key),before);
  access.durable.blocked=false;
  assert.deepEqual(await promoteChampionshipCheckpoint(a,{access}),{ok:true,kind:'none'});
  assert.equal(access.durable.getItem(key),access.temporary.getItem(key));
  assert.equal(JSON.parse(access.durable.getItem(key)).payload,null);
  assert.deepEqual(readChampionshipCheckpoint(a,{...access,temporary:mem()}),{ok:true,kind:'none',temporary:false});
});

test('corruption is not auto-overwritten; restart only discards the selected round',async()=>{
  const access={durable:mem(),temporary:mem()}, a=snap('malformed'),b=snap('sibling');
  await openChampionshipCheckpoint(a,{access}).save(payload(1));
  const key=[...access.durable.map.keys()][0];
  access.durable.setItem(key,'{bad json');
  await openChampionshipCheckpoint(b,{access}).save(payload(2));
  const broken=openChampionshipCheckpoint(a,{access});
  assert.equal(broken.initial.code,'invalid');
  assert.equal((await broken.save(payload(3))).ok,false);
  assert.equal(access.durable.getItem(key),'{bad json');
  assert.equal((await broken.restart()).ok,true);
  assert.equal(readChampionshipCheckpoint(a,access).kind,'none');
  assert.deepEqual(readChampionshipCheckpoint(b,access).payload,payload(2));
});

test('explicit race address requires the selected record and leaves legacy unique URLs playable',()=>{
  const storage=mem();
  assert.equal(saveChampionship(season,{storage}).ok,true);
  const chosen=readChampionship(storage);
  const base='https://example.invalid/Augment-gp/';
  const q=new URL(championshipRaceHref(season,chosen.branchId),base).searchParams;
  assert.equal(admitChampionshipRace(q,{storage}).kind,'race');
  q.set('branch','wrong-branch');
  assert.equal(admitChampionshipRace(q,{storage}).kind,'rejected');
  q.delete('branch');assert.equal(admitChampionshipRace(q,{storage}).kind,'race');
});

test('finish clears only the scored binding; failed/oversized writes preserve an earlier checkpoint',async()=>{
  const access={durable:mem(),temporary:mem()},a=snap('completed'),b=snap('independent');
  const writer=openChampionshipCheckpoint(a,{access});
  const valid=await writer.save(payload(1));assert.equal(valid.ok,true);
  assert.equal((await writer.save({bad:'x'.repeat(1_400_000)})).code,'size');
  assert.equal(hasChampionshipCheckpoint(a),false,'no server-side browser storage');
  assert.deepEqual(readChampionshipCheckpoint(a,access).payload,payload(1));
  await openChampionshipCheckpoint(b,{access}).save(payload(2));
  await writer.finish();
  assert.equal(readChampionshipCheckpoint(a,access).kind,'none');
  assert.deepEqual(readChampionshipCheckpoint(b,access).payload,payload(2));
});


test('a restored ordinary lap uses a fresh countdown after WebGL has loaded; normal off-lap rules stay the same',()=>{
  const countdown=createRaceResumeCountdown();
  assert.equal(countdown.start(2,0),false);
  assert.equal(countdown.restore(2,0),true);
  countdown.interrupt();
  assert.equal(countdown.advance(5000,true),false);
  assert.equal(countdown.snapshot().remainingMs,2000);
  assert.equal(countdown.advance(6999,true),false);
  assert.equal(countdown.advance(7000,true),true);
});
