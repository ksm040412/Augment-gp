import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize,stable,rollingLow,within,recommendations,stages,targetMet,heatPassed,bracketMid,limit,mapStage,mapPasses,chooseMapPass} from '../js/gpu-test/metrics.js';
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
test('limits use requested targets, only stable readings; combined and last-three-minute thermal qualification',()=>{
  const t=stages(3),rows=t.filter(x=>['tri','draw','resolution'].includes(x.kind)).map(x=>({...x,requested:x,status:'complete',fps:60,over20:0,mirrorFrames:100,actualDpr:x.dpr,resolution:[1688,780]}));
  const stage=mapStage('B',1.5);
  const combined={...stage,actualDpr:1.5,resolution:[1266,585],status:'complete',fps:60,over20:0,mirrorFrames:100,requested:stage};
  assert.equal(recommendations(rows,t,true).triBudget,null);
  rows.push(combined);assert.equal(recommendations(rows,t,false).triBudget,null);
  const r=recommendations(rows,t,true);assert.equal(r.triBudget,1000000);assert.equal(r.drawBudget,350);assert.equal(r.ceiling,true);assert.equal(r.drawCeiling,true);
  rows.find(x=>x.tris===8000000).status='cut';assert.equal(limit(rows,'tri').measured,6000000);
  assert.equal(bracketMid('tri',6000000,8000000),7000000);assert.equal(bracketMid('draw',900,1300),1100);
  const heat={...combined,conditionId:stage.id,kind:'heat',minutes:Array.from({length:10},()=>({seconds:60,fps:60,over20:2,mirrorFrames:100,tris:1000000,calls:350}))};
  assert.equal(heatPassed(heat),true);heat.minutes[0].fps=50;assert.equal(heatPassed(heat),true);
  assert.ok(recommendations(rows,t,true,heat).validated);
  assert.equal(recommendations(rows,t,true,{...heat,conditionId:'wrong'}).validated,null);
  heat.minutes[9].fps=57;assert.equal(heatPassed(heat),false);heat.minutes[9].fps=60;heat.minutes[8].calls=600;assert.equal(heatPassed(heat),false);
  assert.equal(recommendations(rows,t,true,heat).validated,null);
});
test('compute frame CPU timing and invalid resolution/target do not pass',()=>{
  const r=summarize([16,18],[{tris:1000000,calls:400}],[{tris:1000000,calls:400}],.034,[2,8]);
  assert.equal(r.computeMs,5);assert.equal(r.computeTop1Ms,8);
  assert.equal(targetMet({...r,actualDpr:1.5,resolution:[100,100]},{dpr:2}),false);
  assert.equal(targetMet({...r,requested:{tris:8000000}},{requested:{tris:8000000}}),false);
});
test('GPU lab excluded from game bundle and normal code imports',()=>{
  assert.ok(collectAppFiles().every(p=>!p.includes('gpu-test')));
});

test('fixed map tier default B x1.5, fallback strongest tier, old ratio and target misses excluded',()=>{
  const sample=(letter,dpr)=>{const t=mapStage(letter,dpr);return {...t,requested:t,status:'complete',fps:60,over20:2,mirrorFrames:400,actualDpr:dpr,resolution:[100,100]};};
  const a=sample('A',1.5),b=sample('B',1.5),e=sample('E',2),miss={...sample('D',2),targetMet:false},legacy={kind:'combined',id:'combined-3-0.7',tris:1000000,calls:400,dpr:3,actualDpr:3,fps:60,over20:0,mirrorFrames:20,resolution:[100,100],status:'complete'};
  assert.equal(mapPasses([a,b,e,miss,legacy]).length,3);assert.equal(chooseMapPass([a,b,e]).id,b.id);
  assert.equal(chooseMapPass([a,e]).id,e.id);assert.equal(chooseMapPass([a,b,e],e.id).id,e.id);
  assert.equal(chooseMapPass([miss,legacy]),null);
});
