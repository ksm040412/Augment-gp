import test from 'node:test';
import assert from 'node:assert/strict';
import {conditionOf,mountO1Condition,serviceOf} from '../../js/online/o1-condition.js';
const snap=(damage,repair=null,spinning=false)=>({damage,repair,spinning});
test('an older server or unavailable authority is not reported as a healthy car',()=>{
  for(const row of [null,{},snap([1,2,3]),snap([0,-1,0,0]),snap([0,NaN,0,0])])assert.equal(conditionOf(row),null);
  const pristine=conditionOf(snap([0,0,0,0]));
  assert.equal(pristine.summary,'차체 정상');assert.equal(pristine.remaining,'');assert.equal(pristine.repairs,'');
});
test('HUD uses official worst part, residual damage, spin, clean-distance and last confirmed repair',()=>{
  const repair={remainingMeters:410.3,autoCount:1,emergencyUses:1,last:{type:'emergency',tick:60,part:'rearWing',before:33,after:3}};
  let c=conditionOf(snap([0,3,0,0],repair));
  assert.equal(c.summary,'리어 윙 흔적 3');assert.equal(c.remaining,'클린 수리까지 411 m');assert.equal(c.repairs,'자동 1회 · 긴급 1회');
  assert.equal(c.last,'긴급 수리 · 리어 윙 33 → 3');
  c=conditionOf(snap([0,0,72.1,3.2],{...repair,last:{type:'auto',tick:250,part:'sidepod',before:77.1,after:72.1}},true));
  assert.equal(c.summary,'스핀 · 사이드포드 심각 72.1');assert.equal(c.severity,'severe');assert.match(c.detail,/서스펜션 3.2/);
  assert.equal(c.last,'자동 수리 · 사이드포드 77.1 → 72.1');
  assert.equal(conditionOf(snap([0,0,0,0],repair)).remaining,'');
  assert.match(conditionOf(snap([1,1,1,1],{...repair,last:{type:'reset',reason:'responsible-rear'}})).last,/추돌/);
});
test('emergency confirmation previews only the authoritative quote and cost, never a predicted repair',()=>{
  const ok={part:'suspension',before:12.3,after:0,cost:1,canUse:true};
  assert.deepEqual(serviceOf(ok),{preview:'서스펜션 12.3 → 0',available:true,caption:'긴급 수리 · 리롤 1회 사용'});
  assert.equal(serviceOf({...ok,canUse:false,reason:'limit'}).available,false);
  for(const s of [null,{...ok,part:'unknown'},{...ok,cost:0},{...ok,before:0},{...ok,canUse:1}])assert.equal(serviceOf(s),null);
});
test('mount clears stale HUD on disconnect and accepts the restored authoritative presentation without an event replay',()=>{
  const nodes=new Map(),root={dataset:{},open:true,querySelector(id){if(!nodes.has(id))nodes.set(id,{textContent:''});return nodes.get(id);}};
  const hud=mountO1Condition(root),row=snap([20,0,0,0]);
  hud(row);assert.equal(root.hidden,false);assert.equal(root.dataset.severity,'minor');
  assert.equal(nodes.get('#o1-damage-summary').textContent,'프론트 윙 경미 20');
  hud(null);assert.equal(root.hidden,true);assert.equal(root.open,false);
  hud(row);assert.equal(root.hidden,false);assert.equal(root.open,false);assert.equal(nodes.get('#o1-repair-history').textContent,'');
});
