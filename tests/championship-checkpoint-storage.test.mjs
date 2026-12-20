import assert from 'node:assert/strict';
import test from 'node:test';
import {createChampionship,recordChampionshipResult} from '../js/sim/championship.js';
import {hasChampionshipCheckpoint,openChampionshipCheckpoint,promoteChampionshipCheckpoint,readChampionshipCheckpoint} from '../js/ui/championship-checkpoint.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {createRaceResumeCountdown} from '../js/ui/race-resume-countdown.js';

const mem=()=>{
  const map=new Map();
  return {map,blocked:false,getItem(k){return map.get(k)??null;},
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
