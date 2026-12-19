import test from 'node:test';
import assert from 'node:assert/strict';
import { describeRepair } from '../js/ui/ag07-repair-selection.js';
test('approval sheet shows real combined-stat loss before/after, never the nominal repair as percent',()=>{
 const d=describeRepair({part:'frontWing',before:56,after:26,canUse:true,lossBefore:{grip:-7.5},lossAfter:{grip:-3}});
 assert.deepEqual(d,{label:'프론트 윙',values:'56 → 26',reason:'',gains:['코너링 그립 손실 7.5% → 3%']});
 assert.equal(describeRepair(null),null);
});
test('informative disabled state without naming a fake performance change',()=>{
 const d=describeRepair({part:'rearWing',before:5,after:0,canUse:false,reason:'reroll-budget-exhausted',lossBefore:{},lossAfter:{}});
 assert.equal(d.reason,'남은 리롤 없음');assert.deepEqual(d.gains,[]);
});

import { carryRepairTrial,repairChooserHref } from '../js/ui/ag07-repair-route.js';
test('all-course selector link retains approved switches only; no hidden damage on ordinary or invalid URLs',()=>{
 const src=new URLSearchParams('damage=1&recovery=both&damageprofile=guard&stewards=trial&damagetest=front&tyres=1');
 assert.deepEqual(Object.fromEntries(new URL(repairChooserHref('./ag07.html',src),'https://example.test').searchParams),{damage:'1',recovery:'both',damageprofile:'guard',stewards:'trial'});
 for(const k of ['','recovery=both','damage=illegal'])assert.equal(repairChooserHref('./ag07.html',new URLSearchParams(k)),'./ag07.html');
 for(let i=1;i<=10;i++){const dest=new URLSearchParams({track:String(i)});assert.ok(carryRepairTrial(src,dest));assert.equal(dest.get('track'),String(i));assert.equal(dest.get('recovery'),'both');assert.equal(dest.get('damagetest'),null);}
});

import {ag07DamagePlan} from '../js/ui/ag07-repair-route.js';
test('ordinary expanded race is guard/both, legacy and penalty-only branches unchanged, explicit OFF survives route roundtrip',()=>{
 const context={race:true,ag07Ready:true,catalog30:true};
 const plan=(query='',overrides={})=>ag07DamagePlan(new URLSearchParams(query),{...context,...overrides});
 const normal={enabled:true,profile:'guard',recovery:'both',fixture:null};
 for(const q of ['', 'evolution=0', 'catalog=30', 'damagetest=severe', 'recovery=off&damageprofile=candidate'])assert.deepEqual(plan(q),normal);
 for(const key of Object.keys(context))assert.equal(plan('',{[key]:false}).enabled,false);
 for(const q of ['damage=0&recovery=both&damagetest=severe','damage=x','stewards=trial'])assert.equal(plan(q).enabled,false);
 assert.deepEqual(plan('damage=1'),{enabled:true,profile:'control',recovery:'off',fixture:null});
 for(const mode of ['off','auto','emergency','both','clean']){
  const q=new URLSearchParams({damage:'1',recovery:mode,damageprofile:'guard',damagetest:'severe'});
  const expected=mode==='clean'?'auto':mode;
  assert.deepEqual(plan(q),{enabled:true,profile:'guard',recovery:expected,fixture:'severe'});
  assert.equal(plan(q,{catalog30:false}).recovery,'off'); assert.equal(plan(q,{ag07Ready:false}).enabled,false);
  const chooser=new URL(repairChooserHref('./ag07.html?evolution=0',q),'https://example.test').searchParams;
  const game=new URLSearchParams();carryRepairTrial(chooser,game);
  assert.deepEqual(plan(game),{enabled:true,profile:'guard',recovery:expected,fixture:null});
 }
 const back=repairChooserHref('./ag07.html?evolution=0',new URLSearchParams('damage=0&damagetest=front&recovery=both'));
 assert.equal(back,'./ag07.html?evolution=0&damage=0');
 const q=new URLSearchParams();carryRepairTrial(new URLSearchParams('damage=0&damagetest=front&recovery=both'),q);
 assert.equal(q.toString(),'damage=0');
});
