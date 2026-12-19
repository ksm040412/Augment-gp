import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES, runFixture } from '../tools/rear-contact-study.mjs';
import { assessIncident, buildLedger, adjustedResult, compareTimeFixture, STRONG_CLOSING } from '../tools/rear-contact-time-study.mjs';

const high={tick:80,offender:'car-0',counterpart:'car-1',line:true,chain:false,leadingEmergency:false,
  normalClosing:20,warningTicks:28,room:true};
const proof={replayAvoidable:true,minimumClosing:STRONG_CLOSING};

test('a fast pedal in isolation does not count; guard demands geometry, sustained warning, safe braking opportunity, and matched alternate',()=>{
  assert.equal(assessIncident(high,proof),'eligible');
  assert.equal(assessIncident(high,{minimumClosing:18}),'needs-clean-counterfactual');
  assert.equal(assessIncident({...high,warningTicks:1,throttle:1},proof),'insufficient-warning');
  assert.equal(assessIncident({...high,room:false,throttle:1},proof),'insufficient-warning');
  assert.equal(assessIncident({...high,normalClosing:11,throttle:1},proof),'warning-only');
  assert.equal(assessIncident({...high,normalClosing:7},proof),'low-energy');
  assert.equal(assessIncident({...high,line:false},proof),'side-or-ambiguous');
  assert.equal(assessIncident({...high,leadingEmergency:true},proof),'lead-braking');
  assert.equal(assessIncident({...high,chain:true},proof),'chain');
  assert.equal(assessIncident({...high,chain:undefined},proof),'unverified');
  // A pedal field is deliberately not part of the assessment rule.
  assert.equal(assessIncident({...high,throttle:0},proof),'eligible');
});
test('physical side, sudden hard lead brake, chain and light fixtures are never time-penalized',()=>{
 for(const [name,reason] of [['side-offset','side-or-ambiguous'],['sudden-lead-brake','lead-braking'],['chain','chain'],['gentle','low-energy']]){
  const f=compareTimeFixture(name);
  assert.equal(f.ledger.decisions[0].reason,reason);
  assert.equal(f.strongLedger.counted.length,0);
  assert.equal(f.result,null);
  assert.ok(f.sensitivity.every(r=>r.penaltySeconds===0&&r.driverResult===null&&r.cleanExitDelta===null));
 }
});
test('one charge per offender within 120 ticks, separately for another offender and a later distinct episode',()=>{
 const f=(tick,x={})=>({...high,tick,...x});
 const ledger=buildLedger([f(200),f(81),f(80),f(199,{counterpart:'car-2'}),
  f(112,{offender:'car-1',counterpart:'car-0'}),f(121,{chain:true})],proof);
 assert.deepEqual(ledger.counted.map(x=>[x.tick,x.offender]),[[80,'car-0'],[112,'car-1'],[200,'car-0']]);
 assert.deepEqual(ledger.decisions.map(x=>x.reason),['eligible','same-window','eligible','chain','same-window','eligible']);
});
test('strong segment timer reverses clean exit advantage, not early progress, and gives symmetric results',()=>{
 const a=compareTimeFixture('steady-lead'),b=compareTimeFixture('steady-lead',{swapped:true});
 assert.equal(a.strongLedger.counted.length,1);
 assert.equal(b.strongLedger.counted.length,1);
 assert.equal(a.strongLedger.counted[0].offender,'car-0');assert.equal(b.strongLedger.counted[0].offender,'car-1');
 assert.deepEqual(a.sensitivity.map(x=>x.strongCleanExitDelta),[-.11,.89,1.89,2.89]);
 assert.deepEqual(a.sensitivity.map(x=>x.strongCleanExitDelta),b.sensitivity.map(x=>x.strongCleanExitDelta));
 assert.equal(compareTimeFixture('hairpin-warmup').sensitivity[1].cleanExitDelta,null);
});
test('a matched complete engine result alone can be projected; no race timing, inputs or place-eligibility changed',()=>{
 const o=FIXTURES['last-sector-result'];
 const A=runFixture(o,{sporting:true});
 const replay=runFixture(o,{sporting:true,tape:A.commands});
 assert.deepEqual(replay,A);
 const raw=structuredClone(A.officialResult);
 assert.equal(raw.entries.length,8);
 const c=compareTimeFixture('last-sector-result');
 assert.equal(c.ledger.counted.length,1);
 assert.equal(c.strongLedger.decisions[0].reason,'warning-only');
 const projected=c.sensitivity.map(x=>[x.driverResult.rank,x.driverResult.points,x.strongDriverResult.rank]);
 assert.deepEqual(projected,[[6,3,6],[8,1,6],[8,1,6],[8,1,6]]);
 assert.deepEqual(A.officialResult,raw);
 assert.equal(adjustedResult(null,c.ledger,1),null);
 assert.equal(adjustedResult({entries:raw.entries.slice(0,7)},c.ledger,1),null);
 for(const n of [0,1,2,3]){
  const after=adjustedResult(A.officialResult,c.ledger,n);
  assert.equal(after.pointsTotal,39);
  assert.equal(after.entries.find(x=>x.carId==='car-0').finishTime,raw.entries.find(x=>x.carId==='car-0').finishTime);
 }
 const swapped=compareTimeFixture('last-sector-result',{swapped:true});
 assert.equal(swapped.ledger.counted[0].offender,'car-1');
 assert.deepEqual(swapped.sensitivity.map(x=>[x.driverResult.rank,x.driverResult.points,x.strongDriverResult.rank]),projected);
});
test('time tie preserves original classification order among tied finishers',()=>{
 const entries=Array.from({length:8},(_,i)=>({carId:'car-'+i,rank:i+1,finishTime:10+i,elapsedTime:5+i}));
 const result=adjustedResult({entries},{counted:[{offender:'car-0'}]},1);
 assert.deepEqual(result.entries.slice(0,2).map(x=>x.carId),['car-0','car-1']);
});
