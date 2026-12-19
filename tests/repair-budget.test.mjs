import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
import {createTrialSelection,openTrialOffer,rerollTrialOffer,confirmTrialOffer,trialSelectionView,reserveServiceReroll} from '../js/sim/augment-selection.js';
import {registerRepairBudget,repairBudgetOf,repairTradeReceiptsOf} from '../js/sim/repair-budget.js';

function picker(seed=0){
 const ids=Array.from({length:8},(_,i)=>'car-'+i),id=ids[7],race={},raceId='test',context={track,initialOrder:ids,order:ids,preStart:true};
 let state=createTrialSelection({raceId,seed,carIds:ids,catalog30:true});
 registerRepairBudget(race,id,()=>state.cars[id]);
 const take=x=>{if(x.ok)state=x.state;return x;};
 const req=()=>{const o=state.cars[id].offer;return {raceId,carId:id,lap:o.lap,offerId:o.id};};
 const open=lap=>take(openTrialOffer(state,{raceId,carId:id,lap,context:lap===1?context:{...context,preStart:false}}));
 const equip=cardId=>take(confirmTrialOffer(state,{...req(),cardId:cardId??state.cars[id].offer.candidates.find(x=>x!=='L03'),
   context:{...context,preStart:req().lap===1}}));
 const service=()=>take(reserveServiceReroll(state,req(),{tick:600,part:'frontWing',before:82,after:52}));
 const roll=index=>take(rerollTrialOffer(state,{...req(),index,expectedCardId:state.cars[id].offer.candidates[index]}));
 return {id,race,get state(){return state;},req,open,equip,service,roll,view:()=>trialSelectionView(state,id),budget:()=>repairBudgetOf(race,id)};
}

test('service debit keeps offer, slot locks, RNG, discarded cards and other cars; duplicate/stale requests are nonmutating',()=>{
 const x=picker();
 assert.ok(x.open(1).ok);
 assert.equal(x.service().error,'repair-lap');assert.ok(x.equip().ok);
 assert.ok(x.open(3).ok);assert.ok(x.roll(1).ok);
 const before=x.state,old=before.cars[x.id],v=x.view(),r=x.req();
 assert.equal(reserveServiceReroll(before,{...r,offerId:r.offerId+'bad'}).state,before);
 assert.ok(x.service().ok);
 const after=x.state,car=after.cars[x.id];
 assert.equal(old.offer,car.offer);assert.equal(old.history,car.history);assert.equal(old.owned,car.owned);
 assert.equal(old.rngState,car.rngState);assert.deepEqual(v.offer,x.view().offer);assert.equal(old.remainingRerolls,3);assert.equal(car.remainingRerolls,2);
 for(const key in before.cars)if(key!==x.id)assert.equal(before.cars[key],after.cars[key]);
 assert.deepEqual(repairTradeReceiptsOf(x.race,x.id),[{kind:'emergency',raceId:'test',carId:x.id,lap:3,
  offerId:r.offerId,tick:600,part:'frontWing',before:82,after:52,remainingRerollsBefore:3,remainingRerollsAfter:2}]);
 assert.throws(()=>{repairTradeReceiptsOf(x.race,x.id)[0].part='rearWing';},TypeError);
 assert.deepEqual(x.budget(),{remainingRerolls:2,cardReplacements:1,contractSpend:0,emergencyLaps:[3]});
 assert.equal(x.service().error,'repair-stage-used');assert.equal(x.state,after);
 assert.ok(x.equip().ok);assert.ok(x.open(5).ok);assert.ok(x.service().ok);assert.ok(x.equip().ok);
 assert.ok(x.open(7).ok);assert.equal(x.service().error,'repair-limit');assert.equal(x.budget().remainingRerolls,1);
});
test('L03 exhausts actual balance, not replacement count, and forbids a later repair',()=>{
 let x;
 for(let seed=0;seed<300;seed++){x=picker(seed);x.open(1);if(x.view().offer.candidates.includes('L03'))break;}
 assert.ok(x.equip('L03').ok);assert.ok(x.open(3).ok);
 const state=x.state;
 assert.equal(x.service().error,'reroll-budget-exhausted');assert.equal(x.state,state);
 assert.deepEqual(x.budget(),{remainingRerolls:0,cardReplacements:0,contractSpend:4,emergencyLaps:[]});
});
