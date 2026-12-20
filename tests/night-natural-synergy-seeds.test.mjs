import test from 'node:test';
import assert from 'node:assert/strict';
import {findSeeds,paramsFor} from '../tools/find-synergy-seeds.mjs';
import {DEMOS,MORE_DEMOS} from '../tools/verify-night-synergy-races.mjs';
for(const [id,{course,seed,picks}] of Object.entries({...DEMOS,...MORE_DEMOS})){
  test('Natural offer recipe: '+id,()=>{
    const {found,missing}=findSeeds({course,targets:[id],start:seed,max:seed});
    assert.deepEqual(missing,[]);
    assert.deepEqual(found[id].picks.map(x=>x.pick),picks);
    assert.ok(found[id].picks.every(x=>new Set(x.offer).size===3&&x.offer.includes(x.pick)));
    assert.equal(found[id].rerolls,0);
    assert.equal(found[id].url,'?'+paramsFor(course,seed).toString());
    assert.equal(found[id].completedAt,[1,3,5,7][picks.length-1]);
  });
}
test('Course restrains offer pool, blocked combinations are not offered as tests',()=>{
  const result=findSeeds({course:'aero-field',targets:['overcharge'],start:1,max:20});
  assert.deepEqual(result.missing,['overcharge']);
  assert.throws(()=>findSeeds({targets:['fireworks'],start:1,max:1}),/blocked/);
});
