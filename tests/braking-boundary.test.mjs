import assert from 'node:assert/strict';
import test from 'node:test';
import {SCENES} from '../tools/damage-compare.mjs';
import {duel} from '../tools/braking-boundary.mjs';

for(const [u,gap] of [[40,30],[42,26],[46,30]]) test('braking control sensitivity: '+u+'m/s / '+gap+'m',()=>{
  const o={...SCENES['hairpin-steady'],u,gap};
  const old=duel(o,'clean'), alternative=duel(o,'relative'), hit=duel(o,'exploit');
  for(const control of [old,alternative]) {
    assert.equal(control.touching,0); assert.equal(control.collision,null);
    assert.deepEqual(control.grassTicks,[0,0]); assert.deepEqual(control.recoveries,[0,0]);
    assert.equal(control.penalty,0); assert.equal(control.ticks.length,3);
  }
  assert.equal(hit.positive,1); assert.equal(hit.collision.damage.length,2);
  assert.ok(hit.collision.rearAfter<hit.collision.rearBefore);
  assert.ok(hit.collision.damage.every(d=>d.kind==='rear'));
  assert.ok(hit.ticks[0]<alternative.ticks[0], 'ram retains a real local exit advantage');
  assert.ok(hit.ticks[2]>alternative.ticks[2], 'non-contact control wins over exit plus two laps, with no clock penalty');
  assert.ok(hit.leadTicks[2]>=alternative.leadTicks[2], 'victim impact is not erased from comparison');
  if(u<=42){assert.ok(hit.ticks[2]<old.ticks[2], 'reproduce the original negative comparison');assert.equal(hit.penalty,0);}
});
