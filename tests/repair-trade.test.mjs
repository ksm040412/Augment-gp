import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {goTickOf} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {applyDamage,enableDamage,damageTrialOptions,damageOf} from '../js/sim/damage.js';
import {enableDamageRecovery,readRepair} from '../js/sim/damage-recovery.js';
import {repairBudgetOf} from '../js/sim/repair-budget.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {shouldEmergency} from '../js/sim/repair-trade.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const ms=1000/60;
function rig(mode='emergency'){
 const d=createRaceLoop(track,{catalog30:true,selectAugments:true,selectOpponentAugments:true,selectionSeed:1});
 const r=d.race;assert.ok(enableDamage(r,damageTrialOptions('guard')));
 if(mode)assert.ok(enableDamageRecovery(r,{mode,trackLength:track.length}));
 let now=0;
 function step(){now+=ms+.00001;d.frame(now,true);}
 const first=d.selection.snapshot();
 assert.equal(first.emergencyRepair,null);
 assert.equal(d.selection.emergencyRepair({offerId:first.offer.id}).ok,false);
 assert.ok(d.confirmSelection({offerId:first.offer.id,cardId:first.offer.candidates.find(x=>x!=='L03')}).ok);
 d.frame(0,true);while(r.tick<goTickOf(r.lights)+1)step();
 return {d,r,step};
}
// Deliberately position cars one official checkpoint-qualified crossing away.
// A bounded integration fixture, not a claim of natural traffic/stats/finish.
function crossing(r,id){
 const s=r.byId[id].session,lap=1,last=track.checkpoints.length-1,at=track.length-.22,p=poseAt(track,at);
 Object.assign(s.car,{x:p.x,y:p.y,heading:p.heading,vx:Math.cos(p.heading)*28,vy:Math.sin(p.heading)*28,yaw:0});
 Object.assign(s,{s:at,index:p.index,halfWidth:p.halfWidth,lateral:0,dist:lap*track.length+at,
  started:true,lap,lapStart:r.tick/60-40,lapTimes:[40],lastCp:last,nextCp:0,
  anchorS:track.checkpoints[last],anchorDist:lap*track.length+track.checkpoints[last]});
}
test('real player selector: cancelled preview is inert, paid repair freezes field and requires fresh equip; double touch cannot pay twice',()=>{
 const {d,r,step}=rig();
 assert.ok(applyDamage(r,'car-0','frontWing',56));assert.ok(applyDamage(r,'car-0','rearWing',4));
 crossing(r,'car-0');step();
 const v=d.selection.snapshot(),o=v.offer,t=r.tick,choice=o.candidates[0],before=repairBudgetOf(r,'car-0');
 assert.equal(o.lap,3);assert.deepEqual([v.emergencyRepair.before,v.emergencyRepair.after,v.emergencyRepair.part],[56,26,'frontWing']);
 assert.deepEqual(d.selection.snapshot().emergencyRepair,v.emergencyRepair);
 assert.equal(d.selection.emergencyRepair({offerId:'old'}).ok,false);assert.equal(damageOf(r,'car-0').parts.frontWing,56);
 assert.deepEqual(repairBudgetOf(r,'car-0'),before);
 const result=d.selection.emergencyRepair({offerId:o.id});assert.ok(result.ok);assert.equal(result.receipt.remainingRerollsAfter,before.remainingRerolls-1);
 const fresh=d.selection.snapshot();assert.deepEqual(v.offer,fresh.offer);assert.deepEqual(v.owned,fresh.owned);
 assert.equal(before.cardReplacements,repairBudgetOf(r,'car-0').cardReplacements);
 assert.deepEqual(repairBudgetOf(r,'car-0').emergencyLaps,[3]);
 assert.equal(damageOf(r,'car-0').parts.frontWing,26);assert.equal(damageOf(r,'car-0').parts.rearWing,4);
 assert.equal(readRepair(r,'car-0').history.filter(e=>e.type==='emergency').length,1);
 assert.equal(fresh.emergencyRepair.reason,'repair-stage-used');
 assert.equal(d.selection.emergencyRepair({offerId:o.id}).ok,false);assert.equal(d.confirmSelection({offerId:o.id,cardId:choice}).error,'stale-decision');
 assert.equal(d.selection.held,true);assert.equal(d.frame(900000,true),0);assert.equal(r.tick,t);
 assert.ok(d.confirmSelection({offerId:o.id,cardId:choice,actionToken:fresh.actionToken}).ok);assert.equal(d.selection.held,false);
 assert.equal(d.selection.emergencyRepair({offerId:o.id}).ok,false);
});
test('AI spends a real debit only at its own due lap with no pause or free repair; mild losses keep tokens, no-service modes unchanged',()=>{
 const check=(mode,damage)=>{
  const {d,r,step}=rig(mode);assert.ok(applyDamage(r,'car-2','frontWing',damage));
  const before=repairBudgetOf(r,'car-2'),p=repairBudgetOf(r,'car-0'),other=repairBudgetOf(r,'car-1');
  assert.equal(readRepair(r,'car-2')?.emergencyUses??0,0);
  crossing(r,'car-2');step();
  assert.equal(d.selection.held,false);assert.deepEqual(repairBudgetOf(r,'car-0'),p);assert.deepEqual(repairBudgetOf(r,'car-1'),other);
  const ai=opponentAugmentReport(r).cars['car-2'].history.at(-1),after=repairBudgetOf(r,'car-2');
  assert.equal(ai.lap,3);assert.equal(ai.remainingRerolls,before.remainingRerolls-(ai.reroll?1:0)-(ai.emergencyRepair?1:0));
  assert.equal(after.cardReplacements-before.cardReplacements,ai.reroll?1:0);
  return {used:!!ai.emergencyRepair,amount:damageOf(r,'car-2').parts.frontWing,remaining:after.remainingRerolls,
   c:ai.initialCandidates,d:ai.candidates,id:ai.cardId,trace:after.emergencyLaps,rng:r.aiRng.state};
 };
 const on=check('emergency',92),repeat=check('emergency',92),off=check(null,92),auto=check('auto',92),minor=check('emergency',13);
 assert.deepEqual(on,repeat);assert.equal(on.used,true);assert.equal(on.amount,62);assert.deepEqual(on.trace,[3]);
 assert.deepEqual(on.c,off.c);assert.equal(on.rng,off.rng);
 assert.equal(off.used,false);assert.equal(off.amount,92);assert.deepEqual(auto,off);
 assert.equal(minor.used,false);assert.equal(minor.amount,13);
});
test('AI policy considers realized loss, remaining distance, useful offers, last reroll and imminent clean repair; no RNG',()=>{
 const v={canUse:true,before:55,lossBefore:{grip:-7.5},lossAfter:{grip:-3.5},remainingRerolls:1,progress:.2};
 assert.equal(shouldEmergency(v,{lap:3,totalLaps:10,bestScore:3}),true);
 assert.equal(shouldEmergency(v,{lap:3,totalLaps:10,bestScore:0}),false);
 assert.equal(shouldEmergency({...v,progress:.95},{lap:5,totalLaps:10,bestScore:3}),false);
 assert.equal(shouldEmergency({...v,lossAfter:v.lossBefore},{lap:7,totalLaps:10,bestScore:3}),false);
});
