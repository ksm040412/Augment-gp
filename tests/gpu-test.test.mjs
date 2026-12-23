import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize,stable,rollingLow,within,recommendations,stages,targetMet} from '../js/gpu-test/metrics.js';
import {collectAppFiles} from '../tools/app-files.mjs';
test('real RAF interval statistics and complete mirror frame counters',()=>{
  const frames=[...Array(99).fill(1000/60),50],r=summarize(frames,[{tris:500000,calls:180},{tris:510000,calls:182}],[{tris:350000,calls:140}],1.7);
  assert.ok(r.fps<60);assert.equal(r.low1,20);assert.equal(r.over20,1);assert.equal(r.over34,1);
  assert.equal(r.tris,505000);assert.equal(r.calls,181);assert.equal(r.allTris,350000);assert.equal(r.mirrorFrames,2);
});
test('threshold uses unrounded FPS and actual measured load; invalid or cut never stable',()=>{
  const target={kind:'tri',tris:500000},r={status:'complete',fps:58,over20:5,tris:500000,mirrorFrames:50};
  assert.equal(stable(r,target),true);assert.equal(stable({...r,fps:57.99},target),false);assert.equal(stable({...r,over20:5.01},target),false);
  assert.equal(stable({...r,status:'cut'},target),false);assert.equal(stable({...r,status:'invalid'},target),false);
  assert.equal(stable({...r,tris:474999},target),false);assert.equal(stable({...r,mirrorFrames:0},target),false);
  assert.equal(within(525000,500000),true);assert.equal(targetMet({tris:700000,calls:260},{kind:'draw',tris:700000,calls:250}),true);
});
test('5 second rolling low FPS cutoff excludes insufficient observation',()=>{
  assert.equal(rollingLow([0,1000,2000,3000,4000],4000),false);
  assert.equal(rollingLow(Array.from({length:126},(_,i)=>i*40),5000),true);
  assert.equal(rollingLow(Array.from({length:301},(_,i)=>i*1000/60),5000),false);
});
test('recommendations only from valid test on eligible device, actual 70%, ceiling label',()=>{
  const t=stages(700000),rows=t.filter(x=>x.kind==='tri'||x.kind==='draw').map(x=>({...x,status:'complete',fps:60,over20:0,mirrorFrames:100}));
  assert.equal(recommendations(rows,t,false).triBudget,null);
  const r=recommendations(rows,t,true);assert.equal(r.triBudget,1050000);assert.equal(r.drawBudget,280);assert.equal(r.ceiling,true);
  rows.find(x=>x.tris===1500000).status='cut';assert.equal(recommendations(rows,t,true).triBudget,700000);
});
test('GPU lab excluded from game bundle and normal code imports',()=>{
  assert.ok(collectAppFiles().every(p=>!p.includes('gpu-test')));
});
