import test from 'node:test';
import assert from 'node:assert/strict';
import {createChampionship,upcomingChampionshipRace,recordChampionshipResult} from '../js/sim/championship.js';
import {careerView} from '../js/sim/career.js';
import {readCareer,resetCareer,captureCareerAdmission,repairCareerFence,CAREER_INITIAL_EPOCH,CAREER_KEY} from '../js/ui/career-storage.js';
import {readChampionship,readHeldCareerReceipts,saveChampionship,saveChampionshipLocked,flushCareerReceipts,CHAMPIONSHIP_KEY,exportChampionshipCode,importChampionshipCode,chooseChampionshipCopy} from '../js/ui/championship-storage.js';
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
  return {p,receipt:{epoch:opts.epoch??CAREER_INITIAL_EPOCH,verified:true,event:e}};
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

const resetNow=storage=>resetCareer({storage,expectedRaw:readCareer(storage).raw,confirmed:true,confirmText:'커리어 초기화'});
const FENCE=CAREER_KEY+'.reset-fence';
for(const [atEntry,atFinish] of [[false,false],[false,true],[true,false],[true,true]])test('fresh race after reset: entry denied='+atEntry+' / finish denied='+atFinish,async()=>{
  const x=make(),store=x.careerStorage,read=store.getItem.bind(store);
  const reset=await resetNow(store);assert.ok(reset.ok);
  let blocked=atEntry;
  store.getItem=k=>{if(k===CAREER_KEY&&blocked)throw Error('denied');return read(k);};
  const opening=captureCareerAdmission(store);
  assert.deepEqual(opening,atEntry?{epoch:null,witness:reset.data.epoch}:{epoch:reset.data.epoch,verified:true});
  blocked=atFinish;
  const {p,receipt}=settle(x.s);
  const row={...opening,event:receipt.event};
  const opts={storage:x.storage,expectedState:x.s,careerReceipt:row};
  assert.ok(saveChampionship(p,opts).ok);
  assert.ok(saveChampionship(p,opts).ok);
  let f=await flushCareerReceipts(x);
  if(atFinish){
    assert.equal(f.ok,false);assert.equal(f.pending,1);assert.deepEqual(pending(x.storage),[row]);
    blocked=false;f=await flushCareerReceipts(x);
  }
  assert.equal(f.stale,0);assert.equal(f.accepted,1);assert.equal(f.pending,0);
  assert.deepEqual(readCareer(store).data.events.map(e=>e.round),[1]);assert.equal((await flushCareerReceipts(x)).pending,0);
  assert.equal(readChampionship(x.storage).state.results[0].result.pointsTotal,39);
});

test('mixed outbox: legacy ambiguous and unproven receipts neither vanish nor revive, a new verified one pays',async()=>{
  const x=make(),old=settle(x.s),next=settle(old.p),last=settle(next.p);
  const legacy={epoch:CAREER_INITIAL_EPOCH,event:old.receipt.event};
  assert.ok(saveChampionship(old.p,{storage:x.storage,expectedState:x.s,careerReceipt:legacy}).ok);
  const token=captureCareerAdmission({getItem:()=>{throw Error('denied');}});
  assert.deepEqual(token,{epoch:null,witness:null});
  const ambiguous={...token,event:next.receipt.event};
  assert.ok(saveChampionship(next.p,{storage:x.storage,expectedState:old.p,careerReceipt:ambiguous}).ok);
  const reset=await resetNow(x.careerStorage);assert.ok(reset.ok);
  const valid={...captureCareerAdmission(x.careerStorage),event:last.receipt.event};
  assert.ok(saveChampionship(last.p,{storage:x.storage,expectedState:next.p,careerReceipt:valid}).ok);
  for(const hits of [1,0]){
    const f=await flushCareerReceipts(x);
    assert.equal(f.accepted,hits);assert.equal(f.stale,0);assert.equal(f.held,2);assert.equal(f.pending,2);
    assert.deepEqual(pending(x.storage),[legacy,ambiguous]);
    assert.deepEqual(readHeldCareerReceipts(x.storage).records,[legacy,ambiguous]);
    assert.deepEqual(readCareer(x.careerStorage).data.events.map(e=>e.round),[3]);
  }
});

test('partial reset never publishes a new generation early; manual retry only repairs future admissions',async()=>{
  const store=slot(),set=store.setItem.bind(store);
  let denyLedger=true,denyConfirm=false;
  store.setItem=(key,value)=>{
    if(key===CAREER_KEY&&denyLedger||key===FENCE&&denyConfirm&&value.startsWith('confirmed:'))throw Error('quota');
    set(key,value);
  };
  assert.equal((await resetNow(store)).ok,false);
  assert.equal(readCareer(store).data.epoch,CAREER_INITIAL_EPOCH);
  denyLedger=false;denyConfirm=true;
  const reset=await resetNow(store);assert.ok(reset.ok);assert.equal(reset.fenceWarning,true);
  const opaque={getItem:k=>{if(k===CAREER_KEY)throw Error('denied');return store.getItem(k);}};
  assert.deepEqual(captureCareerAdmission(opaque),{epoch:null,witness:null});
  denyConfirm=false;
  assert.ok((await repairCareerFence({storage:store})).ok);
  assert.deepEqual(captureCareerAdmission(opaque),{epoch:null,witness:reset.data.epoch});
});

test('lap checkpoint preserves admission proof through reload and another tab reset',async()=>{
  const {openChampionshipCheckpoint}=await import('../js/ui/championship-checkpoint.js?v=career2');
  const x=make(),durable=slot(),temporary=slot(),access={durable,temporary};
  const snap=readChampionship(x.storage);
  const origin=captureCareerAdmission(x.careerStorage),shared={access,careerAdmission:origin};
  assert.ok((await openChampionshipCheckpoint(snap,shared).save({tick:120})).ok);
  const reset=await resetNow(x.careerStorage);assert.ok(reset.ok);
  const resumed=openChampionshipCheckpoint(snap,{access,careerAdmission:captureCareerAdmission(x.careerStorage)});
  assert.equal(resumed.initial.kind,'checkpoint');assert.deepEqual(resumed.initial.careerAdmission,origin);
  assert.ok((await resumed.save({tick:240})).ok);
  const reloaded=openChampionshipCheckpoint(snap,{access,careerAdmission:captureCareerAdmission(x.careerStorage)});
  assert.deepEqual(reloaded.initial.careerAdmission,origin);
  const {p,receipt}=settle(x.s);
  assert.ok(saveChampionship(p,{storage:x.storage,expectedState:x.s,careerReceipt:{...reloaded.initial.careerAdmission,event:receipt.event}}).ok);
  assert.equal((await flushCareerReceipts(x)).stale,1);
  assert.equal(readCareer(x.careerStorage).data.events.length,0);
  assert.equal(readChampionship(x.storage).state.results.length,1);
});

test('a legacy lap checkpoint cannot bind itself to the current generation on refresh',async()=>{
  const {openChampionshipCheckpoint}=await import('../js/ui/championship-checkpoint.js?v=career2');
  const x=make(),access={durable:slot(),temporary:slot()},snap=readChampionship(x.storage);
  assert.ok((await openChampionshipCheckpoint(snap,{access}).save({tick:120})).ok);
  const latest={access,careerAdmission:captureCareerAdmission(x.careerStorage)};
  const resumed=openChampionshipCheckpoint(snap,latest);
  assert.equal(resumed.initial.careerAdmission,undefined);
  assert.ok((await resumed.save({tick:240})).ok);
  assert.deepEqual(openChampionshipCheckpoint(snap,latest).initial.careerAdmission,{epoch:null,witness:null});
});

test('partial acknowledgement keeps the newest tab result selected, while held rows remain',async()=>{
  const x=make(),first=settle(x.s),second=settle(first.p),third=settle(second.p),tab=slot();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:x.storage});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:tab});
  try{
    const unknown={epoch:null,witness:null,event:first.receipt.event};
    assert.ok((await saveChampionshipLocked(first.p,{expectedState:x.s,careerReceipt:unknown})).ok);
    assert.ok((await saveChampionshipLocked(second.p,{expectedState:first.p,careerReceipt:second.receipt})).ok);
    x.storage.writeDenied=true;
    assert.equal((await saveChampionshipLocked(third.p,{expectedState:second.p,careerReceipt:third.receipt})).volatile,true);
    x.storage.writeDenied=false;
    const r=await flushCareerReceipts({careerStorage:x.careerStorage});
    assert.equal(r.accepted,1);assert.equal(r.held,1);
    assert.deepEqual(pending(x.storage),[unknown]);
    assert.equal(readChampionship().volatile,true);assert.equal(readChampionship().state.results.length,3);
    assert.deepEqual(readCareer(x.careerStorage).data.events.map(e=>e.round),[2]);
  }finally{delete globalThis.localStorage;delete globalThis.sessionStorage;}
});
