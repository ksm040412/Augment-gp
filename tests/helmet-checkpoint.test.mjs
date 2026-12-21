import test from 'node:test';
import assert from 'node:assert/strict';
import {createChampionship} from '../js/sim/championship.js';
import {openChampionshipCheckpoint, readChampionshipCheckpoint} from '../js/ui/championship-checkpoint.js?v=helmet4';
const store=()=>{const v=new Map();return {v,getItem:k=>v.get(k)??null,setItem:(k,x)=>v.set(k,x),removeItem:k=>v.delete(k)};};
const ready=()=>({state:createChampionship({id:'checkpoint-helmet',seed:12,difficulty:'normal'}),branchId:'branch-helmet',ok:true});
test('helmet is pinned outside physics payload and is independent of livery',async()=>{
  const a={durable:store(),temporary:store()},snapshot=ready();
  const checkpoint=openChampionshipCheckpoint(snapshot,{access:a,liveryId:'world-champion',helmetId:'supernova'});
  const payload={version:1,tick:780,input:[1,2,3]};
  assert.ok((await checkpoint.save(payload)).ok);
  const json=JSON.parse([...a.durable.v.values()][0]);
  assert.deepEqual(json.payload,payload);
  assert.equal(json.helmetId,'supernova');
  const reloaded=openChampionshipCheckpoint(snapshot,{access:a,liveryId:'ghost',helmetId:'redline'});
  assert.equal(reloaded.initial.helmetId,'supernova');
  assert.ok((await reloaded.save({...payload,tick:900})).ok);
  assert.equal(readChampionshipCheckpoint(snapshot,a).liveryId,'world-champion');
  assert.equal(readChampionshipCheckpoint(snapshot,a).helmetId,'supernova');
});
test('legacy and corrupt cosmetic metadata fall back without dropping legitimate checkpoint',async()=>{
  const a={durable:store(),temporary:store()},snapshot=ready();
  assert.ok((await openChampionshipCheckpoint(snapshot,{access:a}).save({tick:120})).ok);
  const first=openChampionshipCheckpoint(snapshot,{access:a,helmetId:'ghost'});
  assert.equal(first.initial.helmetId,undefined);
  assert.ok((await first.save({tick:300})).ok);
  const [[key,raw]]=[...a.durable.v];
  for(const invalid of ['not-a-helmet',99,{id:'redline'}]){
    a.durable.setItem(key,JSON.stringify({...JSON.parse(raw),helmetId:invalid}));
    assert.equal(readChampionshipCheckpoint(snapshot,a).helmetId,'helmet-original');
    assert.deepEqual(readChampionshipCheckpoint(snapshot,a).payload,{tick:300});
  }
});
