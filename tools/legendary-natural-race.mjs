// Full race-loop verification, no fixture grants. Player inputs are supplied by an AI proxy.
import assert from 'node:assert/strict';
import {courseTrack,paramsFor,raceSetup} from './find-synergy-seeds.mjs';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {setDriver,PLAYER_ID} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {augmentationView} from '../js/sim/augment.js';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {damageTrialOptions,enableDamage} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {findLegendarySeeds} from './legendary-natural-offers.mjs';
import {pathToFileURL} from 'node:url';

export function naturalRace(target){
 const w=findLegendarySeeds()[target];assert.ok(w);
 const track=courseTrack(w.course),{grid,setup,seed,launch}=raceSetup(paramsFor(w.course,w.seasonSeed)),styles=raceStyles(),paces=racePaces(setup);
 const drive=createRaceLoop(track,{order:grid.order,paces,styles,lights:launch.lights,startReaction:{seed:launch.seed,difficulty:setup.difficulty},
    catalog30:true,legendaryTrial:'candidate',evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,selectAugments:true,selectOpponentAugments:true,selectionSeed:seed});
 const race=drive.race,player=race.byId[PLAYER_ID],choices=[],evidence={},maxStack={};
 assert.equal(player.slot,8);setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track,{pace:paces[PLAYER_ID]??1,style:styles[PLAYER_ID]??null}),{log:false});
 assert.ok(enableDamage(race,damageTrialOptions('guard')));assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
 let frame=0;const clock=()=>{drive.hide();drive.show();frame=0;drive.frame(0,true,true);};clock();
 while(!player.finished&&race.tick<85000){
  if(drive.selection.held){
   const s=drive.selection.snapshot(),o=s.offer,id=choices.length?o.candidates.find(c=>c!=='L03'):target;
   assert.equal(o.lap,[1,3,5,7][choices.length]);assert.equal(o.candidates.length,3);assert.ok(o.candidates.includes(id));assert.equal(s.remainingRerolls,4);
   const tick=race.tick;assert.ok(drive.confirmSelection({offerId:o.id,cardId:id,actionToken:s.actionToken}).ok);assert.equal(race.tick,tick);
   choices.push({lap:o.lap,offer:o.candidates,pick:id,tick});clock();
  }
  drive.frame(++frame*1000/60,true,true);
  if(race.tick%60===0)for(const car of race.cars){
   const view=augmentationView(race,car.id);
   for(const card of view.cards.filter(c=>['L12','L13'].includes(c.id))){
    const p=card.progress[0],key=car.id+'/'+card.id;
    if(!evidence[key]&&Object.values(p.actualBp??{}).some(x=>x>0))evidence[key]={tick:race.tick,lap:car.session.lap+1,actualBp:p.actualBp};
    if(p.stacks!=null)maxStack[key]=Math.max(maxStack[key]??0,p.stacks);
   }
  }
 }
 const finish=createRaceFinish(race);for(let i=0;i<1200&&finish.snapshot().phase==='settling';i++)assert.ok(finish.advance(48)>0);
 const r=finish.snapshot().result,opp=opponentAugmentReport(race);assert.equal(choices.length,4);assert.equal(opp.receipts.length,28);assert.deepEqual(opp.errors,[]);
 assert.ok(race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));assert.ok(r.entries.every(c=>c.augments.length===4&&new Set(c.augments).size===4));assert.equal(r.pointsTotal,39);
 const entry=r.entries.find(c=>c.carId===PLAYER_ID);assert.ok(evidence[PLAYER_ID+'/'+target],'no observed actual bounded contribution');
 return {course:w.course,target,seasonSeed:w.seasonSeed,launchSeed:w.launchSeed,source:'natural real offers; all 8 vehicles equipped',choices,
 playerTime:+entry.elapsedTime.toFixed(3),rank:entry.rank,points:r.pointsTotal,vehicleLaps:80,aiReceipts:opp.receipts.length,rerollsUsedPlayer:0,
 decks:Object.fromEntries(r.entries.map(c=>[c.carId,c.augments])),evidence,maxStack};
}
// Separate short proof: no guarantees a player's two showcase races naturally equip either rival card.
export function rivalWitness(){
 const course='harbor-ring',track=courseTrack(course),styles=raceStyles();
 for(let seasonSeed=1;seasonSeed<=512;seasonSeed++){
  const {grid,setup,seed,launch}=raceSetup(paramsFor(course,seasonSeed)),paces=racePaces(setup);
  const drive=createRaceLoop(track,{order:grid.order,paces,styles,lights:launch.lights,startReaction:{seed:launch.seed,difficulty:setup.difficulty},
   catalog30:true,legendaryTrial:'candidate',evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,selectAugments:true,selectOpponentAugments:true,selectionSeed:seed});
  const opponents=opponentAugmentReport(drive.race).receipts;
  if(!['L12','L13'].every(id=>opponents.some(r=>r.cardId===id)))continue;
  const race=drive.race;const ids=opponents.filter(r=>['L12','L13'].includes(r.cardId)),evidence={};
  const s=drive.selection.snapshot(),p=s.offer.candidates.find(c=>c!=='L03');
  assert.ok(drive.confirmSelection({offerId:s.offer.id,cardId:p,actionToken:s.actionToken}).ok);
  setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track),{log:false});
  assert.ok(enableDamage(race,damageTrialOptions('guard')));assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  drive.frame(0,true,true);
  for(let frame=0;frame<3600&&Object.keys(evidence).length<2;frame++){
   drive.frame((frame+1)*1000/60,true,true);
   if(race.tick%6)continue;
   for(const r of ids){
    const card=augmentationView(race,r.carId).cards.find(c=>c.id===r.cardId),v=card?.progress?.[0];
    if(v&&!evidence[r.cardId]&&Object.values(v.actualBp??{}).some(x=>x>0))evidence[r.cardId]={carId:r.carId,tick:race.tick,lap:race.byId[r.carId].session.lap+1,actualBp:v.actualBp,rank:v.rank??null,stacks:v.stacks??null};
   }
  }
  if(Object.keys(evidence).length===2)return {course,seasonSeed,launchSeed:59,source:'separate short natural AI effect witness; not a completed race',aiReceipts:opponents.length,playerPick:p,evidence};
 }throw Error('No physical rival activation witness');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.argv[2]==='--rival-witness')console.log(JSON.stringify(rivalWitness()));
 else for(const id of process.argv.slice(2).length?process.argv.slice(2):['L12','L13'])console.log(JSON.stringify(naturalRace(id)));
}
