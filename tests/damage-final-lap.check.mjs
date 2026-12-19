// Focused but not in the fast unit glob: six real full-length ten-lap replays.
import assert from 'node:assert/strict';
import { finalLapTrial } from '../tools/damage-final-lap.mjs';
const profiles=[['control',{}],['candidate',{profile:'no-pit-10',maxLoss:.1,rearVictim:.1,victimYawScale:.35}]];
for(const [profile,damageOptions] of profiles){
  const run=(style,review)=>finalLapTrial({style,review,damageOptions});
  const clean=run('clean',true), old=run('ram',false), ruled=run('ram',true);
  for(const x of [clean,old,ruled]){
    assert.equal(x.finishers,8);assert.deepEqual(x.laps,Array(8).fill(10));assert.equal(x.points,39);
    assert.deepEqual(x.branch,clean.branch);assert.deepEqual(x.branchOrder,clean.branchOrder);
  }
  assert.equal(clean.hit,null);
  assert.equal(clean.rear.review,null);
  assert.deepEqual(old.hit,ruled.hit);assert.ok(old.hit.toFinish>0&&old.hit.toFinish<100);
  assert.equal(old.rear.s,ruled.rear.s);assert.equal(old.lead.s,ruled.lead.s);
  assert.equal(old.rear.review,null);assert.equal(ruled.rear.review.seconds,1);assert.equal(ruled.lead.review,null);
  assert.ok(ruled.rear.adjusted>=clean.rear.adjusted);
  assert.ok(ruled.rear.rank>=clean.rear.rank);
  console.log(JSON.stringify({profile,clean,old,ruled}));
}
