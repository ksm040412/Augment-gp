import test from 'node:test';
import assert from 'node:assert/strict';
import {tireTrialOptions,tireTrialRequested} from '../js/ui/tire-trial-route.js';
const opts={eligible:true,seasonSeed:86161,round:3};
const q=s=>new URLSearchParams(s);
test('AG07 tire trial is an exact explicit opt-in; profiles default independently of official play',()=>{
 assert.deepEqual(tireTrialOptions(q('tires=1'),opts),{profile:'balanced',seasonSeed:86161,round:3});
 assert.deepEqual(tireTrialOptions(q('tires=1&tireProfile=draft'),opts),{profile:'draft',seasonSeed:86161,round:3});
 for(const profile of ['wear-b','wear-c'])assert.deepEqual(tireTrialOptions(q('tires=1&tireProfile='+profile),opts),{profile,seasonSeed:86161,round:3});
 for(const s of ['', 'tires=0','tires=1&tires=0','tires=1&tires=1','tires=true','tires=1&tireProfile=other','tires=1&tireProfile=draft&tireProfile=balanced'])
  assert.equal(tireTrialOptions(q(s),opts),null,s);
 assert.equal(tireTrialOptions(q('tires=1'),{...opts,eligible:false}),null);
 assert.equal(tireTrialRequested(q('tires=1')),true);
});
test('season tires are bound to explicit isolated admission and a single stable profile',()=>{
 const trial={...opts,admission:{tiresTrial:true}};
 assert.equal(tireTrialOptions(q('season=demo&seasonRound=1&tires=1'),opts),null);
 assert.equal(tireTrialOptions(q('season=demo&seasonRound=1'),trial),null);
 for(const profile of ['draft','balanced','wear-b','wear-c'])assert.equal(tireTrialOptions(q('season=demo&seasonRound=1&tires=1&tireProfile='+profile),trial),null);
 assert.equal(tireTrialOptions(q('season=demo&seasonRound=1&tires=1'),trial).profile,'balanced');
});
