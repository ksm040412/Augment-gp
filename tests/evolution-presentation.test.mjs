import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvolutionNotices, evolutionLabel, evolutionDetails, progressText } from '../js/ui/ag07-evolution-view.js';
import { ag07AugmentStatus } from '../js/ui/ag07-augment-status.js';
const state={available:true,id:'C06',name:'재점화',required:3,unit:'랩',description:'장착 뒤 정상 랩 완료',reward:'재가속 보상',current:1,evolved:false,evolvedTick:null};
const card=(evolution=state)=>({id:evolution.id,tier:'common',evolution});
test('offer, held progress and blocked course preview differ',()=>{
  assert.equal(evolutionLabel(null,true),'진화 없음');assert.equal(evolutionLabel(state,true),'진화 가능 · 3랩');
  assert.equal(evolutionLabel(state),'진화 1 / 3랩');
  assert.match(evolutionDetails({...state,current:undefined}),/정상 랩 완료 3랩/);
  assert.match(evolutionDetails({...state,available:false,required:null}),/^진화 보류/);
  assert.equal(progressText({...state,unit:'초',current:5.999}),'5.9 / 3초');
});
test('only the committed evolution produces a cue, preserved across a selection freeze, without historical replay',()=>{
  const take=createEvolutionNotices(), e={...state,evolved:true,evolvedTick:20};
  assert.deepEqual(take([card()],19,true),[]);
  assert.deepEqual(take([card(e)],20,false),[]);
  assert.deepEqual(take([card(e)],20,true).map(x=>[x.name,x.sound]),[['재점화','evolution']]);
  assert.deepEqual(take([card(e)],22,true),[]);
  assert.deepEqual(createEvolutionNotices()([card(e)],100,true),[]);
  assert.deepEqual(createEvolutionNotices()([card({...e,evolved:false})],20,true),[]);
});
test('evolution presentation never overwrites the real active timer or emits the old R03 growth counter',()=>{
  const c={id:'R03',effects:[{mechanic:'clean-lap',maxSteps:2}]};
  const row={progress:[{steps:2}],evolution:{evolved:true}};
  assert.equal(ag07AugmentStatus(c,row,{committed:{passive:true}}).state,'passive');
  const timer=ag07AugmentStatus(c,row,{committed:{active:true,benefit:true,delta:[0,2500,0,0],durationTicks:300,remainingTicks:181}});
  assert.equal(timer.remainingSeconds,4);assert.equal(timer.progressKind,'timer');
});

test('an evolution crossed between two visible samples is announced once, even if the render frame was slow',()=>{
 const take=createEvolutionNotices(),e={...state,evolved:true,evolvedTick:30};
 assert.deepEqual(take([card()],24,true),[]);
 assert.equal(take([card(e)],45,true)[0].kind,'evolution');assert.deepEqual(take([card(e)],46,true),[]);
 const resumed=createEvolutionNotices();resumed([card()],24,true);resumed(null,24,false);
 assert.deepEqual(resumed([card(e)],80,true),[]);
});
