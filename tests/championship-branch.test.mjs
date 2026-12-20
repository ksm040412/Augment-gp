import test from 'node:test';
import assert from 'node:assert/strict';
import {createChampionship,recordChampionshipResult} from '../js/sim/championship.js';
import {CHAMPIONSHIP_KEY as key,readChampionship as read,saveChampionship as save,chooseChampionshipCopy as pick,
  exportChampionshipCode,importChampionshipCode} from '../js/ui/championship-storage.js';

const start=()=>createChampionship({seed:59371,id:'same-season-id'});
const round=s=>recordChampionshipResult(s,{round:s.results.length+1,trackId:s.schedule[s.results.length],
  result:{pointsTotal:39,entries:[10,8,6,5,4,3,2,1].map((points,i)=>({carId:'car-'+i,rank:i+1,points,finishTime:400+i,elapsedTime:390+i,bestLap:36,augments:['C01','R05','L04','R02']}))}});
const store=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem(k,v){if(this.blocked)throw Error('quota');values.set(k,v);}};};
const world=t=>{const a=store(),b=store();for(const [name,st] of [['localStorage',a],['sessionStorage',b]]){
  const desc=Object.getOwnPropertyDescriptor(globalThis,name);Object.defineProperty(globalThis,name,{configurable:true,value:st});
  t.after(()=>desc?Object.defineProperty(globalThis,name,desc):delete globalThis[name]);}return {a,b};};
test('legacy slots have distinct identities; reads are non-mutating; labels survive scoring and save-code round trips still work',t=>{
  const {a}=world(t),active=start();let done=active;for(let i=0;i<10;i++)done=round(done);
  const raw=JSON.stringify({version:2,state:active,retained:[done],archive:[]});a.setItem(key,raw);
  const r=read(),[live,end]=r.records;assert.notEqual(live.branchId,end.branchId);assert.equal(a.getItem(key),raw);
  assert.deepEqual(importChampionshipCode(exportChampionshipCode(end.state)),done);
  const scored=save(round(active),{expectedState:active,expectedBranchId:live.branchId});
  assert.ok(scored.ok);assert.equal(scored.branchId,live.branchId);
  assert.deepEqual(read().records.map(v=>v.branchId),[live.branchId,end.branchId]);
  assert.equal(save(round(active),{expectedState:active,expectedBranchId:end.branchId}).code,'conflict');
});
test('a temporary quota fork cannot claim the original branch even when both ledgers are equal; promotion preserves identities',async t=>{
  const {a}=world(t),s=start(),n=round(s),original=save(s).branchId;
  a.blocked=true;const fork=save(n,{expectedState:s,expectedBranchId:original});assert.ok(fork.ok&&fork.volatile);assert.notEqual(fork.branchId,original);
  a.blocked=false;assert.ok(save(n,{storage:a,expectedState:s,expectedBranchId:original}).ok);
  let r=read();assert.equal(r.recovery.choices.length,2);assert.deepEqual(r.recovery.choices[0].state,r.recovery.choices[1].state);
  assert.ok((await pick('temporary:current',r.recovery.token,{promote:true})).ok);
  r=read();assert.equal(r.branchId,fork.branchId);assert.deepEqual(new Set(r.records.map(x=>x.branchId)),new Set([original,fork.branchId]));
  const before=a.getItem(key);assert.equal(save(round(n),{expectedState:n,expectedBranchId:original}).code,'conflict');assert.equal(a.getItem(key),before);
  assert.ok((await pick('durable:retained-0',r.recovery.token)).ok);
  assert.equal(read().branchId,original);
});
test('malformed branch metadata is rejected without overwriting it',t=>{
  const {a}=world(t);const raw=JSON.stringify({version:2,state:start(),archive:[],retained:[round(start())],branches:{state:'a',archive:[],retained:['a']}});a.setItem(key,raw);
  assert.equal(read().code,'corrupt');assert.equal(save(start()).code,'corrupt');assert.equal(a.getItem(key),raw);
});
