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
 assert.equal(repairChooserHref('./ag07.html',src),'./ag07.html?damage=1&recovery=both&damageprofile=guard&stewards=trial');
 for(const k of ['','damage=1','recovery=both','damage=1&recovery=nonsense'])assert.equal(repairChooserHref('./ag07.html',new URLSearchParams(k)),'./ag07.html');
 for(let i=1;i<=10;i++){const dest=new URLSearchParams({track:String(i)});assert.ok(carryRepairTrial(src,dest));assert.equal(dest.get('track'),String(i));assert.equal(dest.get('recovery'),'both');assert.equal(dest.get('damagetest'),null);}
});
