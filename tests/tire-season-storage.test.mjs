import test from 'node:test';
import assert from 'node:assert/strict';
import {createChampionship} from '../js/sim/championship.js';
import {readChampionship,saveChampionship,CHAMPIONSHIP_KEY,TIRE_CHAMPIONSHIP_KEY,
  chooseChampionshipCopy,importChampionshipCode,exportChampionshipCode} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';
import {readChampionshipCheckpoint,openChampionshipCheckpoint} from '../js/ui/championship-checkpoint.js';

const scope={tiresTrial:true};
const store=()=>{const data=new Map(),history=[];return {data,history,
  getItem(k){history.push(['read',k]);if(k===this.block)throw Error('read denied');return data.get(k)??null;},
  setItem(k,v){history.push(['write',k]);data.set(k,String(v));},removeItem(k){history.push(['remove',k]);data.delete(k);}};};
const season=n=>createChampionship({id:'cross-scope',difficulty:'hard',seed:n});
test('trial ledger routes, same season ID and transfer codes cannot cross profiles',()=>{
  const st=store(),legacy=season(31),s=season(42);
  assert.ok(saveChampionship(legacy,{storage:st}).ok);const raw=st.data.get(CHAMPIONSHIP_KEY);
  assert.equal(readChampionship(st,scope).state,null);
  assert.ok(saveChampionship(s,{storage:st,...scope}).ok);
  const trial=readChampionship(st,scope);
  const url=new URL(championshipRaceHref(s,trial.branchId,scope),'https://example.invalid/Augment-gp/');
  assert.equal(url.searchParams.get('tires'),'1');
  assert.equal(admitChampionshipRace(url.searchParams,{storage:st}).tiresTrial,true);
  url.searchParams.delete('tires');
  assert.equal(admitChampionshipRace(url.searchParams,{storage:st}).kind,'rejected');
  const old=exportChampionshipCode(legacy),fresh=exportChampionshipCode(s,scope);
  assert.throws(()=>importChampionshipCode(old,scope));assert.throws(()=>importChampionshipCode(fresh));
  assert.deepEqual(importChampionshipCode(old),legacy);assert.deepEqual(importChampionshipCode(fresh,scope),s);
  assert.equal(st.data.get(CHAMPIONSHIP_KEY),raw);
});

test('read denial, tab fallback, lock/promotion never access the official ledger',async t=>{
  const local=store(),tab=store();
  for(const [k,storage] of [['localStorage',local],['sessionStorage',tab]]){
    const prior=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{configurable:true,value:storage});
    t.after(()=>prior?Object.defineProperty(globalThis,k,prior):delete globalThis[k]);
  }
  assert.ok(saveChampionship(season(1)).ok);
  const raw=local.data.get(CHAMPIONSHIP_KEY);
  local.history.length=0;tab.history.length=0;
  local.block=TIRE_CHAMPIONSHIP_KEY;
  assert.equal(saveChampionship(season(2),scope).volatile,true);
  local.block=null;
  const cur=readChampionship(undefined,scope);
  assert.equal(cur.state.seed,2);
  assert.ok((await chooseChampionshipCopy('temporary:current',cur.recovery.token,{...scope,promote:true})).ok);
  assert.equal(readChampionship(undefined,scope).state.seed,2);
  for(const st of [local,tab])assert.ok(st.history.every(([,k])=>k===TIRE_CHAMPIONSHIP_KEY));
  assert.equal(local.data.get(CHAMPIONSHIP_KEY),raw);
});

test('identical branch identity never aliases lap checkpoints, restart tombstones or cleanup',async()=>{
  const local=store(),tab=store(),access={durable:local,temporary:tab},common={state:season(3),branchId:'same',ok:true};
  const official=openChampionshipCheckpoint(common,{access,locks:null});
  const trial=openChampionshipCheckpoint({...common,...scope},{access,locks:null});
  assert.ok((await official.save({lap:9})).ok);
  assert.equal(readChampionshipCheckpoint({...common,...scope},access).kind,'none');
  assert.ok((await trial.save({lap:1})).ok);
  const read=cfg=>readChampionshipCheckpoint(cfg,access);
  assert.equal(read(common).payload.lap,9);assert.equal(read({...common,...scope}).payload.lap,1);
  const realKey=[...local.data.keys()].find(k=>k.startsWith('augment-gp.championship.'));
  const prior=local.data.get(realKey);
  assert.ok((await trial.restart()).ok);await trial.finish();
  assert.equal(read({...common,...scope}).kind,'none');assert.equal(local.data.get(realKey),prior);
});
