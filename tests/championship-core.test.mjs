import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAMPIONSHIP_SCHEDULE as official, createChampionship, upcomingChampionshipRace as next,
  recordChampionshipResult as record, validateChampionship, restoreChampionship, championshipStandings as standings } from '../js/sim/championship.js';
import { CHAMPIONSHIP_KEY, readChampionship as read, saveChampionship as save, saveChampionshipLocked,
  exportChampionshipCode, importChampionshipCode, createChampionshipMemoryStorage as memory } from '../js/ui/championship-storage.js';
import { createSeasonGrid } from '../js/sim/season-grid.js';
import { streamSeed } from '../js/sim/rng.js';

const ids=Array.from({length:8},(_,i)=>'car-'+i), points=[10,8,6,5,4,3,2,1];
const season=(seed=91)=>createChampionship({id:'test-'+seed,seed,difficulty:'hard'});
const race=(s,order=ids)=>({round:s.results.length+1,trackId:official[s.results.length],
  result:{pointsTotal:39,entries:order.map((carId,i)=>({carId,rank:i+1,points:points[i],
    finishTime:400+i,elapsedTime:390+i,bestLap:36+i/10,augments:['C01','R02','L13','C05']}))}});
const clone=x=>JSON.parse(JSON.stringify(x));

test('100 seeded ten-round model ledgers: fixed calendar/grid and independent race RNG, 390 points, 100 individual maximum',()=>{
  for(let seed=0;seed<100;seed++){
    let s=season(seed);const original=clone(s), rounds=[],launches=[],physics=[];
    for(let i=0;i<10;i++){
      const d=next(s);assert.equal(d.round,i+1);assert.equal(d.difficulty,'hard');rounds.push(d.trackId);
      assert.deepEqual(createSeasonGrid(d.seasonSeed),createSeasonGrid(seed));launches.push(d.launchSeed);physics.push(d.raceSeed);
      const order=[...ids].sort((a,b)=>streamSeed(d.raceSeed,a)-streamSeed(d.raceSeed,b));
      const r=race(s,order);s=record(s,r);assert.equal(record(s,clone(r)),s);
      assert.equal(standings(s).reduce((n,c)=>n+c.points,0),39*(i+1));
    }
    assert.equal(next(s),null);assert.deepEqual(rounds,official);assert.equal(new Set(rounds).size,10);
    assert.equal(new Set([...launches,...physics]).size,20); assert.deepEqual(season(seed),original);
    assert.ok(validateChampionship(s));assert.deepEqual(restoreChampionship(clone(s)),s);
    assert.ok(standings(s).every(c=>c.points<=100 && c.finishes.reduce((a,b)=>a+b)===10));
  }
  let s=season();for(let i=0;i<10;i++)s=record(s,race(s)); assert.equal(standings(s)[0].points,100);
});
test('lexicographic countback and exact final-race tiebreak; interim display order does not use last result',()=>{
  let s=season();assert.equal(standings(s)[0].averageRank,null);
  const swapped=[ids[1],ids[0],...ids.slice(2)];
  for(let i=0;i<10;i++){
    s=record(s,race(s,i%2?swapped:ids));
    if(i===1){assert.equal(standings(s)[0].carId,'car-0');assert.equal(standings(s)[0].provisionalTie,true);}
  }
  const [a,b]=standings(s);assert.equal(a.points,b.points);assert.deepEqual(a.finishes,b.finishes);
  assert.deepEqual([a.carId,a.wins,a.podiums,a.averageRank,a.provisionalTie],['car-1',5,10,1.5,false]);
  s=season();s=record(s,race(s));s=record(s,race(s,[ids[2],ids[3],ids[1],ids[4],ids[0],...ids.slice(5)]));
  const counts=standings(s), x=counts.find(c=>c.carId===ids[0]),y=counts.find(c=>c.carId===ids[1]);
  assert.equal(x.points,y.points);assert.ok(x.rank<y.rank);
});
test('fixed order, canonical official data only; source mutation/duplicates/gaps/disagreeing replay cannot change ledger',()=>{
  const s=season(),r=race(s),after=record(s,r);r.result.entries[0].augments.length=0;
  assert.equal(after.results[0].result.entries[0].augments.length,4);assert.equal(s.results.length,0);
  assert.throws(()=>record(after,r));
  for(const mutate of [x=>x.round=0,x=>x.round=2,x=>x.trackId='glass-gate',x=>x.result.pointsTotal=38,
    x=>x.result.entries.pop(),x=>x.result.entries[2].carId='car-0',x=>x.result.entries[1].rank=3,
    x=>x.result.entries[4].points=100,x=>x.result.entries[1].elapsedTime=Infinity,
    x=>delete x.result.entries[0].augments,x=>x.result.entries[0].augments.length=3,
    x=>x.result.entries[0].augments=['C01','R01','L13','C01'],x=>x.result.entries[0].augments=['C01','R01','L13','L99'],
    x=>x.result.entries[0].bestLap=-1,x=>delete x.result.entries[1]]){
    const bad=race(s);mutate(bad);assert.throws(()=>record(s,bad));
  }
  const off=race(after);off.result.entries[0].augments[2]='L05';assert.throws(()=>record(after,off));
  const clean=race(s);clean.result.entries[0].sportingReview={seconds:2,decisions:[]};
  clean.result.entries[0].adjustedElapsedTime=392;
  assert.equal(record(s,clean).results[0].result.entries[0].penaltySeconds,2);
});
test('wrong versions, schedule, field shapes and identity rejected; no in-place partial restores',()=>{
  const original=record(season(),race(season()));
  for(const mutate of [x=>x.results[0].round='1',x=>x.version++,x=>x.rulesVersion='old-8-laps',
    x=>x.schedule.reverse(),x=>x.schedule[3]=x.schedule[2],x=>x.seed='1',x=>x.seed=-1,x=>x.seed=2**32,
    x=>x.id='unsafe/route',x=>x.difficulty='constructor',x=>x.participants[2].style='unknown',x=>x.results=[null],
    x=>x.results=new Array(10)]){
    const bad=clone(original);mutate(bad);assert.equal(validateChampionship(bad),false);assert.throws(()=>restoreChampionship(bad));
  }
  assert.ok(validateChampionship(original));
});
test('round-boundary journal, CAS stale tab, duplicate touch, replay, archive after 10 and next-season overwrite',async()=>{
  const st=memory();let s=season();assert.deepEqual(read(st).state,null);
  assert.ok((await saveChampionshipLocked(s,{storage:st,expectedState:null})).ok);
  const stale=s;
  for(let i=0;i<10;i++){
    const prev=s;s=record(s,race(s));assert.ok(save(s,{storage:st,expectedState:prev}).ok);
    assert.ok(save(s,{storage:st,expectedState:prev}).ok);assert.deepEqual(read(st).state,s);
    assert.equal(read(st).archive.length,i===9?1:0);
  }
  const fresh=season(42), final=read(st).state;
  assert.equal(save(fresh,{storage:st,expectedState:stale,overwrite:true}).code,'conflict');
  assert.equal(save(fresh,{storage:st,expectedState:s}).code,'conflict');
  assert.ok(save(fresh,{storage:st,expectedState:s,overwrite:true}).ok);
  assert.deepEqual(read(st).archive,[final]);assert.equal(save(stale,{storage:st,expectedState:fresh,overwrite:true}).code,'conflict');
});
test('corrupt/incompatible/blocked storage does not destroy active record; explicit reset only',()=>{
  const st=memory(), s=season(), bad='{"version":0}';st.setItem(CHAMPIONSHIP_KEY,bad);
  assert.equal(read(st).code,'corrupt');assert.equal(save(s,{storage:st}).code,'corrupt');assert.equal(st.getItem(CHAMPIONSHIP_KEY),bad);
  assert.ok(save(s,{storage:st,overwriteCorrupt:true,overwrite:true,expectedState:null}).ok);
  const nextState=record(s,race(s)),full={getItem:k=>st.getItem(k),setItem(){throw Error('quota');}};
  assert.equal(save(nextState,{storage:full,expectedState:s}).code,'write-failed');assert.deepEqual(read(st).state,s);
  assert.equal(read({getItem(){throw Error('blocked');}}).code,'unavailable');
  assert.equal(save(season(-0),{storage:{getItem(){throw Error('blocked');}}}).code,'unavailable');
});
test('portable versioned code, preview without write, and confirmed between-round resume',()=>{
  const st=memory(),a=season(48),b=record(a,race(a)),code=exportChampionshipCode(b);
  assert.deepEqual(importChampionshipCode(code),b);assert.equal(read(st).state,null);
  for(const bad of [code.slice(0,-10),'invalid', 'AGP5-1.'+btoa('{"version":1}')])assert.throws(()=>importChampionshipCode(bad));
  assert.equal(save(b,{storage:st,expectedState:null}).code,'conflict');
  assert.ok(save(b,{storage:st,expectedState:null,overwrite:true,importCheckpoint:true}).ok);assert.equal(next(read(st).state).round,2);
});
test('tab-only fallback survives navigation when durable writes fail; subsequently newer durable data never shadowed',()=>{
  const durable=memory(),tab=memory();let quota=true;
  const a=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),b=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  const set=(k,t)=>Object.defineProperty(globalThis,k,{configurable:true,value:t});
  try{
    set('localStorage',{getItem:k=>durable.getItem(k),setItem:(k,v)=>{if(quota)throw Error();durable.setItem(k,v);}});set('sessionStorage',tab);
    let s=season();assert.equal(save(s,{expectedState:null}).volatile,true);assert.equal(read().volatile,true);
    let nextState=record(s,race(s));assert.equal(save(nextState,{expectedState:s}).volatile,true);assert.deepEqual(read().state,nextState);
    quota=false;const other=season(5);assert.ok(save(other,{storage:durable,expectedState:null}).ok);
    assert.equal(read().volatile,false);assert.deepEqual(read().state,other);
  }finally{
    for(const [k,v] of [['localStorage',a],['sessionStorage',b]]){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}
  }
});
