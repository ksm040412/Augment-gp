import test from 'node:test';
import assert from 'node:assert/strict';
import {createChampionship,upcomingChampionshipRace,recordChampionshipResult} from '../js/sim/championship.js';
import {careerView} from '../js/sim/career.js';
import {readCareer,resetCareer,CAREER_INITIAL_EPOCH,CAREER_KEY} from '../js/ui/career-storage.js';
import {readChampionship,saveChampionship,saveChampionshipLocked,flushCareerReceipts,CHAMPIONSHIP_KEY,exportChampionshipCode,importChampionshipCode,chooseChampionshipCopy} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';

const cards=['C01','C03','R01','R02'];
const fixture={pointsTotal:39,entries:[10,8,6,5,4,3,2,1].map((points,i)=>({carId:'car-'+i,rank:i+1,points,
  finishTime:396+i,elapsedTime:391+i,bestLap:35+i,augments:cards}))};
function slot(){
  const m=new Map();
  return {readDenied:false,writeDenied:false,denyAck:false,getItem(k){if(this.readDenied)throw Error('denied');return m.get(k)??null;},
    setItem(k,v){if(this.writeDenied||this.denyAck&&k===CHAMPIONSHIP_KEY&&!Object.hasOwn(JSON.parse(v),'careerOutbox'))throw Error('quota');m.set(k,String(v));}};
}
function make(id='unique-run-A'){
  const storage=slot(),careerStorage=slot();
  const s=createChampionship({id,seed:93,difficulty:'normal'});
  assert.ok(saveChampionship(s,{storage}).ok);return {s,storage,careerStorage};
}
function settle(s,opts={}){
  const r=upcomingChampionshipRace(s),p=recordChampionshipResult(s,{round:r.round,trackId:r.trackId,result:fixture});
  const e={runId:s.id,round:r.round,trackId:r.trackId,difficulty:s.difficulty,rank:1,points:10,elapsedMs:391000,
    bestLapMs:35000,fastestLap:true,augments:cards,overtakes:2,recordVersion:'ag07-season-21cf414-v1',
    final:r.round===10?{rank:1,points:100,wins:10,podiums:10,
      rounds:s.schedule.map(trackId=>({trackId,rank:1}))}:null};
  return {p,receipt:{epoch:opts.epoch??CAREER_INITIAL_EPOCH,event:e}};
}
const pending=store=>JSON.parse(store.getItem(CHAMPIONSHIP_KEY)).careerOutbox??[];

test('official result and outbox share one write; a close before XP then recovery pays exactly once',async()=>{
  const x=make(),{p,receipt}=settle(x.s);
  const options={storage:x.storage,expectedState:x.s,careerReceipt:receipt};
  assert.ok(saveChampionship(p,options).ok);
  assert.equal(readCareer(x.careerStorage).data.events.length,0);
  assert.deepEqual(pending(x.storage),[receipt]);
  x.careerStorage.writeDenied=true;
  assert.equal((await flushCareerReceipts(x)).ok,false);
  assert.equal(readChampionship(x.storage).state.results.length,1);
  assert.deepEqual(pending(x.storage),[receipt]);
  x.careerStorage.writeDenied=false;x.storage.denyAck=true;
  const first=await flushCareerReceipts(x);assert.equal(first.accepted,1);
  assert.equal(first.pending,1,'simulate close between award and acknowledgement');
  x.storage.denyAck=false;
  const again=await flushCareerReceipts(x);assert.equal(again.accepted,0);assert.equal(again.duplicates,1);
  assert.deepEqual(pending(x.storage),[]);
  assert.equal(careerView(readCareer(x.careerStorage).data.events).progress.totalXp,253);
  assert.equal(saveChampionship(p,options).ok,true);
  assert.equal((await flushCareerReceipts(x)).ok,true);
  assert.equal(readCareer(x.careerStorage).data.events.length,1);
  const location=new URL(championshipRaceHref(x.s),'https://game.invalid/Augment-gp/');
  assert.equal(admitChampionshipRace(location.searchParams,{storage:x.storage}).kind,'archived');
});
test('replacement preserves pending receipts, same seed new run remains distinct, season-only codes never award old rounds',async()=>{
  const x=make(),{p,receipt}=settle(x.s);
  assert.ok(saveChampionship(p,{storage:x.storage,expectedState:x.s,careerReceipt:receipt}).ok);
  const encoded=exportChampionshipCode(p);assert.match(encoded,/^AGP5-1\./);assert.deepEqual(importChampionshipCode(encoded),p);
  const fresh=slot(), career=slot();
  assert.ok(saveChampionship(importChampionshipCode(encoded), {storage:fresh,expectedState:null,overwrite:true,importCheckpoint:true}).ok);
  assert.ok((await flushCareerReceipts({storage:fresh,careerStorage:career})).ok);
  assert.equal(readCareer(career).data.events.length,0);
  const next=createChampionship({seed:x.s.seed,id:'unique-run-B',difficulty:x.s.difficulty});
  assert.ok(saveChampionship(next,{storage:x.storage,expectedState:p,overwrite:true}).ok);
  const {p:nextRound,receipt:newReceipt}=settle(next);
  assert.ok(saveChampionship(nextRound,{storage:x.storage,expectedState:next,careerReceipt:newReceipt}).ok);
  assert.equal((await flushCareerReceipts(x)).accepted,2);
  assert.deepEqual(readCareer(x.careerStorage).data.events.map(e=>[e.runId,e.round]),[[x.s.id,1],[next.id,1]]);
});
test('reset generation drops pre-reset pending receipts without changing official season points',async()=>{
  const x=make(),{p,receipt}=settle(x.s);
  assert.ok(saveChampionship(p,{storage:x.storage,expectedState:x.s,careerReceipt:receipt}).ok);
  const before=readCareer(x.careerStorage);
  const reset=await resetCareer({storage:x.careerStorage,expectedRaw:before.raw,confirmText:'커리어 초기화',confirmed:true});
  assert.ok(reset.ok);assert.notEqual(reset.data.epoch,receipt.epoch);
  assert.equal((await flushCareerReceipts(x)).stale,1);
  assert.equal(readCareer(x.careerStorage).data.events.length,0);
  assert.equal(readChampionship(x.storage).state.results.length,1);
});
test('invalid receipt and malformed queue never overwrites existing records',async()=>{
  const x=make(),{p,receipt}=settle(x.s);
  const raw=x.storage.getItem(CHAMPIONSHIP_KEY);
  const forged={...receipt,event:{...receipt.event,elapsedMs:100000}};
  assert.equal(saveChampionship(p,{storage:x.storage,expectedState:x.s,careerReceipt:forged}).ok,false);
  assert.equal(x.storage.getItem(CHAMPIONSHIP_KEY),raw);
  const corrupt=JSON.stringify({...JSON.parse(raw),careerOutbox:[{}]});
  x.storage.setItem(CHAMPIONSHIP_KEY,corrupt);
  assert.equal((await flushCareerReceipts(x)).ok,false);
  assert.equal(x.storage.getItem(CHAMPIONSHIP_KEY),corrupt);
  assert.equal(x.careerStorage.getItem(CAREER_KEY),null);
});
test('tab fallback is not paid before explicit promotion; outbox survives the transfer',async()=>{
  const x=make(),{p,receipt}=settle(x.s);
  const tab=slot();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:x.storage});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:tab});
  try{
    x.storage.writeDenied=true;
    const saved=await saveChampionshipLocked(p,{expectedState:x.s,careerReceipt:receipt});
    assert.equal(saved.ok,true);assert.equal(saved.volatile,true);assert.deepEqual(pending(tab),[receipt]);
    assert.equal((await flushCareerReceipts({careerStorage:x.careerStorage})).pending,0);
    assert.equal(readCareer(x.careerStorage).data.events.length,0);
    x.storage.writeDenied=false;
    const recovery=readChampionship().recovery, candidate=recovery.choices.find(v=>v.which==='temporary');
    assert.ok((await chooseChampionshipCopy(candidate.key,recovery.token,{promote:true})).ok);
    assert.equal((await flushCareerReceipts({careerStorage:x.careerStorage})).accepted,1);
    assert.equal(readCareer(x.careerStorage).data.events.length,1);
    assert.deepEqual(pending(x.storage),[]);
  }finally{delete globalThis.localStorage;delete globalThis.sessionStorage;}
});

// Both paths begin with a device result awaiting XP, then a newer result saved
// to the tab while device writes fail. Only a career-only change is transparent.
for(const diverges of [false,true])test('tab fork after XP acknowledgement: '+(diverges?'real durable divergence stays detectable':'newer temporary round stays active without paying early'),async()=>{
  const x=make(),first=settle(x.s),second=settle(first.p),tab=slot();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:x.storage});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:tab});
  try{
    const opts={expectedState:x.s,careerReceipt:first.receipt};
    assert.ok((await saveChampionshipLocked(first.p,opts)).ok);
    x.storage.writeDenied=true;
    const later=await saveChampionshipLocked(second.p,{expectedState:first.p,careerReceipt:second.receipt});
    assert.equal(later.volatile,true);assert.equal(readChampionship().state.results.length,2);
    x.storage.writeDenied=false;
    if(diverges){
      const other=createChampionship({id:'new-durable-run',seed:14,difficulty:'easy'});
      assert.ok(saveChampionship(other,{storage:x.storage,expectedState:first.p,overwrite:true}).ok);
    }
    const flushed=await flushCareerReceipts({careerStorage:x.careerStorage});
    assert.equal(flushed.accepted,1);assert.equal(flushed.pending,0);
    const active=readChampionship(),recovery=active.recovery;
    assert.equal(active.volatile,!diverges);
    assert.equal(active.state.results.length,diverges?0:2);
    assert.deepEqual(readCareer(x.careerStorage).data.events.map(e=>e.round),[1]);
    assert.deepEqual(pending(tab),[first.receipt,second.receipt]);
    if(diverges)return;
    const candidate=recovery.choices.find(v=>v.which==='temporary'&&v.active);
    assert.ok(candidate);
    assert.ok((await chooseChampionshipCopy(candidate.key,recovery.token,{promote:true})).ok);
    assert.equal(readChampionship().state.results.length,2);
    assert.equal(readChampionship().volatile,false);
    assert.equal((await flushCareerReceipts({careerStorage:x.careerStorage})).accepted,1);
    assert.equal((await flushCareerReceipts({careerStorage:x.careerStorage})).pending,0);
    assert.deepEqual(readCareer(x.careerStorage).data.events.map(e=>e.round),[1,2]);
  }finally{delete globalThis.localStorage;delete globalThis.sessionStorage;}
});
