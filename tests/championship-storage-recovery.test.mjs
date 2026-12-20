import test from 'node:test';
import assert from 'node:assert/strict';
import {createChampionship as create,recordChampionshipResult as record} from '../js/sim/championship.js';
import {CHAMPIONSHIP_KEY as K,readChampionship as read,saveChampionship as save,
  chooseChampionshipCopy as pick,exportChampionshipCode as encode,importChampionshipCode as decode} from '../js/ui/championship-storage.js';
const make=n=>create({id:'copy-'+n,seed:n});
const finishRound=s=>record(s,{round:s.results.length+1,trackId:s.schedule[s.results.length],result:{pointsTotal:39,
  entries:[10,8,6,5,4,3,2,1].map((points,i)=>({carId:'car-'+i,rank:i+1,points,finishTime:410+i,elapsedTime:405+i,bestLap:36,augments:['C01','R01','L01','C07']}))}});
function harness(t){
 const makeStore=()=>{const data=new Map();return {blockRead:false,blockWrite:false,
   getItem(k){if(this.blockRead)throw new Error('blocked');return data.get(k)??null;},
   setItem(k,v){if(this.blockWrite)throw new Error('quota');data.set(k,String(v));},removeItem(k){data.delete(k);}};};
 const main=makeStore(),tab=makeStore();
 for(const [k,store] of [['localStorage',main],['sessionStorage',tab]]){
   const prior=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{configurable:true,value:store});
   t.after(()=>prior?Object.defineProperty(globalThis,k,prior):delete globalThis[k]);
 }
 return {main,tab};
}
const choose=(key,opts)=>pick(key,read().recovery.token,opts);
test('temporary B created during blocked reads remains separately selectable/exportable when A returns; promotion keeps A',async t=>{
 const {main,tab}=harness(t),a=make(1),b=make(2);
 assert.ok(save(a,{expectedState:null}).ok);const original=main.getItem(K);
 main.blockRead=true;assert.equal(save(b,{expectedState:null}).volatile,true);
 main.blockRead=false;let r=read();
 assert.deepEqual(r.state,b);assert.deepEqual(r.recovery.choices.map(c=>decode(encode(c.state))),[a,b]);
 assert.deepEqual((await choose('temporary:current')).state,b);assert.equal(main.getItem(K),original);
 const b1=finishRound(b);assert.equal(save(b1,{expectedState:b}).volatile,true);
 assert.deepEqual((await choose('durable:current')).state,a);
 assert.deepEqual((await choose('temporary:current')).state,b1);
 assert.ok((await choose('temporary:current',{promote:true})).ok);
 assert.equal(JSON.parse(tab.getItem(K)).released,true);r=read();assert.deepEqual(r.state,b1);assert.equal(r.volatile,false);
 assert.deepEqual((await choose('durable:retained-0')).state,a);
 assert.deepEqual(read().recovery.choices.find(c=>c.state.id===b.id).state,b1);
});
test('write failures, stale selectors and concurrent changes preserve both slots byte-for-byte',async t=>{
 const {main,tab}=harness(t),a=make(1),b=make(2);
 save(a);main.blockRead=true;save(b);main.blockRead=false;
 await choose('durable:current');const before=[main.getItem(K),tab.getItem(K)];main.blockWrite=true;
 assert.equal((await choose('temporary:current',{promote:true})).code,'write-failed');
 assert.equal(save(finishRound(a),{expectedState:a}).code,'write-failed','no fallback over unrelated B');
 assert.deepEqual([main.getItem(K),tab.getItem(K)],before);
 const old=read().recovery.token;main.blockWrite=false;const a1=finishRound(a);
 assert.ok(save(a1,{storage:main,expectedState:a}).ok);
 assert.equal((await pick('temporary:current',old,{promote:true})).code,'conflict');
 assert.deepEqual(read().state,a1);assert.equal(tab.getItem(K),before[1]);
 await choose('temporary:current');assert.ok(save(finishRound(a1),{storage:main,expectedState:a1}).ok);
 assert.deepEqual(read().state,b,'continuing B must not switch to A if another tab updates A');
 assert.equal((await choose('durable:current')).state.results.length,2);
});
test('completed archives from both branches survive persistent retry and a new tab',async t=>{
 const {main,tab}=harness(t),x=make(1),y=make(2);
 function archiveAndStartCompleted(start,fresh){let s=start;assert.ok(save(s).ok);for(let i=0;i<10;i++){const n=finishRound(s);assert.ok(save(n,{expectedState:s}).ok);s=n;}assert.ok(save(fresh,{overwrite:true,expectedState:s}).ok);return s;}
 const a=archiveAndStartCompleted(make(3),x);main.blockRead=true;const b=archiveAndStartCompleted(make(4),y);main.blockRead=false;
 assert.deepEqual(read().recovery.choices.filter(x=>x.key.includes('archive')).map(x=>x.state),[a,b]);
 await choose('temporary:current',{promote:true});tab.removeItem(K);
 assert.deepEqual(read().archive,[a,b]);assert.deepEqual(read().state,y);
 assert.ok(read().recovery.choices.find(c=>c.state.id===x.id));
});
test('persistent retry after temporary quota fork keeps conflicting revisions with the same season ID separately',async t=>{
 const {main}=harness(t),a=make(5);save(a);const a1=finishRound(a);main.blockWrite=true;assert.equal(save(a1,{expectedState:a}).volatile,true);
 main.blockWrite=false;const res=await choose('temporary:current',{promote:true});assert.ok(res.ok);
 assert.deepEqual(read().state,a1);assert.deepEqual(read().recovery.choices[1].state,a);
});
test('read permission returns after B race admission: B alone receives result; stale same-ID branches do not share points',async t=>{
 const {main}=harness(t), a=make(1),b=make(2);
 const {admitChampionshipRace,championshipRaceHref}=await import('../js/ui/championship-race.js');
 save(a);main.blockRead=true;save(b);
 const query=new URL(championshipRaceHref(b),'https://example.test/game/').searchParams;
 const race=admitChampionshipRace(query);assert.equal(race.kind,'race');assert.equal(race.state.id,b.id);
 main.blockRead=false;const b1=finishRound(race.state);
 assert.equal(save(b1,{expectedState:race.state}).volatile,true);assert.equal(admitChampionshipRace(query).kind,'archived');
 assert.deepEqual(read(main).state,a);
 const old=make(7), another={...old,difficulty:'hard'};
 assert.ok(save(old,{storage:main,expectedState:a,overwrite:true}).ok);
 main.blockRead=true;assert.ok(save(another,{expectedState:b1,overwrite:true}).ok);
 main.blockRead=false;await choose('durable:current');
 assert.equal(save(finishRound(another),{expectedState:another}).code,'conflict');
 assert.deepEqual(read(main).state,old);
});
test('valid temporary copy remains playable/exportable beside malformed durable data without modifying malformed bytes',async t=>{
 const {main}=harness(t);main.setItem(K,'{not-json');
 main.blockRead=true;const b=make(2);save(b);main.blockRead=false;
 assert.deepEqual(read().state,b);const c=read().recovery.choices.find(q=>q.which==='temporary');
 assert.deepEqual(decode(encode(c.state)),b);assert.deepEqual((await choose(c.key)).state,b);
 assert.equal((await choose(c.key,{promote:true})).code,'unavailable');
 assert.equal(main.getItem(K),'{not-json');
});
test('successful promotion remains authoritative even if marking the tab copy as consumed fails',async t=>{
 const {main,tab}=harness(t),a=make(1),b=make(2);
 save(a);main.blockRead=true;save(b);main.blockRead=false;tab.blockWrite=true;
 assert.ok((await choose('temporary:current',{promote:true})).ok);assert.equal(read().volatile,false);
 const b1=finishRound(b);assert.ok(save(b1,{expectedState:b}).ok);assert.deepEqual(read().state,b1);
 assert.equal(read().recovery.hasTemporary,false);
});
