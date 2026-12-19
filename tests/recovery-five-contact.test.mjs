import {test} from 'node:test';
import assert from 'node:assert/strict';
import {steadyDuel} from '../tools/recovery-five-contact.mjs';

for(const gap of [26,28,30])test(`steady Harbor hairpin corner plus two laps: reduced recovery removes unpenalized collision advantage at ${gap} m`,()=>{
  const oldClean=steadyDuel(gap,8,'clean'),clean=steadyDuel(gap,5,'clean');
  const oldHit=steadyDuel(gap,8,'exploit'),hit=steadyDuel(gap,5,'exploit');
  assert.equal(clean.contact,null);
  assert.deepEqual({...clean,amount:8},oldClean,'unharmed control physics');
  assert.ok(hit.contact?.closing>0);
  assert.deepEqual(hit.contact,oldHit.contact,'impact must not change with post-impact recovery');
  assert.equal(hit.penalty,0);assert.equal(oldHit.penalty,0);
  assert.ok(oldHit.finishTick<oldClean.finishTick,'old eight-point control must reproduce the exploit');
  assert.ok(hit.finishTick>clean.finishTick,'five-point candidate must leave braking strictly faster in physical ticks');
});
