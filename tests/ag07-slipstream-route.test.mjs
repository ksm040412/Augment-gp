import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveSlipstreamTrial,slipstreamTrialAuto} from '../js/ui/ag07-slipstream.js';
const full={ag07Ready:true};
const read=(query,opts=full)=>resolveSlipstreamTrial(new URLSearchParams(query),opts);

test('Stage 6 positive opt-in and invalid/duplicate flags fail closed',()=>{
  assert.equal(read('slipstream=1'),.15);
  assert.equal(read('slipstream=1&ai=competition-v3-hold'),.15);
  for(const q of ['', 'slipstream=0', 'slipstream=.15','slipstream=S2','slipstream=1&slipstream=1'])
    assert.equal(read(q),0,q);
});
test('solo, graphics fallback, practice and every season indicator cannot opt in',()=>{
  for(const options of [{},{ag07Ready:false},{...full,practice:true},{...full,seasonRoute:true}])
    assert.equal(read('slipstream=1',options),0);
  for(const key of ['season','seasonRound'])assert.equal(read('slipstream=1&'+key+'='),0);
});
test('lab automatic acceleration applies only to explicit standalone comparisons',()=>{
  for(const q of ['slipstream=0&trialAuto=1','slipstream=1&trialAuto=1'])
    assert.equal(slipstreamTrialAuto(new URLSearchParams(q),true),true);
  for(const q of ['trialAuto=1','slipstream=0&trialAuto=0','slipstream=0&trialAuto=1&trialAuto=1',
    'slipstream=1&slipstream=1&trialAuto=1','slipstream=1&trialAuto=1,1'])
    assert.equal(slipstreamTrialAuto(new URLSearchParams(q),true),false);
  assert.equal(slipstreamTrialAuto(new URLSearchParams('slipstream=1&trialAuto=1'),false),false);
});
