import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES, VARIANTS, compareFixture, runFixture } from '../tools/rear-contact-study.mjs';

test('stock rear contact spends closing speed without braking, retains short-term advantage over clean following', () => {
  const { A,brake }=compareFixture(FIXTURES['steady-lead'],{ticks:240});
  assert.equal(A.first.kind,'avoidable-rear-candidate');
  assert.ok(A.first.rearBeforeKmh-A.first.rearAfterBaseKmh>25);
  assert.equal(A.end.brakeTicks,0);
  assert.equal(brake.end.contacts,0);
  assert.ok(brake.end.brakeTicks>0);
  assert.ok(A.samples[120].dist-brake.samples[120].dist>2);
});
test('same declared frames, first-contact time and base impulse for every perturbation; C only reduces positive accelerator, one window', () => {
  const o=FIXTURES['steady-lead'], ticks=240;
  const A=runFixture(o,{ticks});
  for(const mark of ['B','C','D','C_low','D_low','C_high','D_high']){
    const x=runFixture(o,{ticks,tape:A.commands,variant:mark});
    assert.deepEqual(x.commands,A.commands);
    for(const k of ['tick','kind','normalClosingKmh','rearAfterBaseKmh','leadAfterBaseKmh'])assert.equal(x.first[k],A.first[k]);
    assert.ok(x.end.limitedTicks <= (VARIANTS[mark].ticks??0));
    if(VARIANTS[mark].ticks)assert.equal(x.end.limitedTicks,VARIANTS[mark].ticks);
    assert.equal(x.first.extraLossKmh>0,Boolean(VARIANTS[mark].speedLoss));
  }
});
test('candidate predicate does not penalize side, sudden lead braking, chain or light touches', () => {
  for(const [name,kind] of [['side-offset','side-or-ambiguous'],['sudden-lead-brake','lead-braking'],['chain','chain'],['gentle','low-energy']]){
    const A=runFixture(FIXTURES[name]);
    assert.equal(A.first.kind,kind,name);
    assert.deepEqual(runFixture(FIXTURES[name],{variant:'D_high',tape:A.commands}),A,name);
  }
});
test('rear/lead select by motion/position, not by human/AI ID or test drive slot', () => {
  const o=FIXTURES['steady-lead'], ticks=240;
  const given=runFixture(o,{ticks}), swap=runFixture(o,{ticks,swapped:true});
  assert.deepEqual(given,swap);
});
