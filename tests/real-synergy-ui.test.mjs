import test from 'node:test';
import assert from 'node:assert/strict';
import {choiceNotes,createComboNotices} from '../js/ui/ag07-synergy-view.js';
import {raceResultAugmentRows} from '../js/ui/race-result-augments.js';
import {ag07AugmentStatus} from '../js/ui/ag07-augment-status.js';
import {trialCard} from '../js/sim/augment-catalog.js';
const red={id:'redzone',type:'special',label:'레드존',ingredients:['L04','R05'],effect:'조건부 효과',completedLap:3,completedTick:321};
test('no fake completion: previews prioritize documented completed slots; names disclose alternative materials',()=>{
 assert.equal(choiceNotes(null),null);
 const empty=choiceNotes({completes:[],progress:[]});assert.equal(empty,null);
 const p={...red,have:1,need:2,missing:['L04/R05']};
 const partial=choiceNotes({completes:[],progress:[p]});assert.equal(partial.ready,false);
 assert.match(partial.compact,/1\/2/);assert.match(partial.rows[0].materials,/한계 돌파 또는 집중 주행/);
 const done=choiceNotes({completes:[red],progress:[]});
 assert.equal(done.ready,true);assert.match(done.compact,/레드존 완성/);assert.match(done.rows[0].materials,/한계 돌파 · 집중 주행/);
});
test('one completion cue after countdown; delayed observers silent; conditional reactivation not new combination',()=>{
 const take=createComboNotices(),v={completed:[red]};assert.deepEqual(take(v,320,true),[]);
 assert.deepEqual(take(v,321,false),[]);assert.deepEqual(take(v,321,true),[]);assert.deepEqual(take(v,332,true),[]);
 assert.equal(take(v,333,true)[0].kind,'synergy');assert.deepEqual(take({completed:[{...red,active:true}]},334,true),[]);
 assert.deepEqual(createComboNotices()(v,400,true),[]);assert.deepEqual(createComboNotices()({...v,finished:true},333,true),[]);
});
test('only verified archived rows could gain combination/actual evolution labels',()=>{
 const entries=[{carId:'car-0',rank:1,augments:['L04','R05']},{carId:'car-1',rank:2,augments:['R02']}];
 const read=id=>id==='car-0'?{combos:[red,{...red,label:'not owned',ingredients:['L05']}],evolutions:[]}:
  {combos:[],evolutions:[{id:'R02',name:'반란의 주역',evolved:true,evolvedTick:4544}]};
 const rows=raceResultAugmentRows({entries},'car-0',false,true,read);
 assert.deepEqual(rows[0].combos,[{label:'레드존',lap:3}]);assert.equal(rows[1].cards[0].evolvedName,'반란의 주역');
 const original=raceResultAugmentRows({entries},'car-0',false,true);assert.equal(original[1].cards[0].evolvedName,undefined);
});
test('L05 charge UI reads committed overcharge threshold, or original 120 km/h if not present',()=>{
 const card=trialCard('L05'),row=(override={})=>({progress:[{chargeMps:48/3.6,armed:false,...override}]});
 assert.equal(ag07AugmentStatus(card,row({requiredChargeMps:96/3.6})).progressValue,50);
 assert.match(ag07AugmentStatus(card,row({requiredChargeMps:96/3.6})).stateText,/48 \/ 96/);
 assert.match(ag07AugmentStatus(card,row()).stateText,/48 \/ 120/);
});

test('receipt observed during its grace window survives a slow display frame; a new late observer does not replay',()=>{
 const take=createComboNotices(),view={completed:[red]};
 assert.deepEqual(take(view,red.completedTick+2,true),[]);
 assert.equal(take(view,red.completedTick+42,true)[0].sequence,'combo:redzone:321');
 assert.deepEqual(take(view,red.completedTick+43,true),[]);
 assert.deepEqual(createComboNotices()(view,red.completedTick+42,true),[]);
});
