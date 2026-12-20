// Whole AG07 60 Hz races, natural candidates and no position/speed edits.
// Only the player's driving is replaced with an official AI driver for replay.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {aiDecide,AI_BASIC} from '../js/sim/ai.js';
import {makeInputFrame} from '../js/sim/input-frame.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {setDriver,PLAYER_ID} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {augmentationView} from '../js/sim/augment.js';
import {enableAugmentFeedback,augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {raceGridSettings,racePaces,raceStyles,parseRaceSetup,raceCardSeed} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
const source=Object.assign({},...['tracks.json','ag07-courses.json'].map(file=>JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url))).tracks));
const wanted=['R06','R02','C03'];
const observedCards=new Set([...wanted,'C04','C05']);
function setupDrive(seasonSeed,course='harbor-ring',params={}){
 const track=buildTrack(source[course]);
 const p=new URLSearchParams({launchSeed:59,seasonSeed,...params}),grid=raceGridSettings(p),setup=parseRaceSetup(p),launch=ag07LaunchPlan(p,null);
 return createRaceLoop(track,{catalog30:true,evolution:true,extendedEvolution:true,selectAugments:true,selectOpponentAugments:true,
   paces:racePaces(setup),styles:raceStyles(),order:grid.order,lights:launch.lights,
   selectionSeed:raceCardSeed(seasonSeed,setup.round,launch.seed)});
}
function run(seed,card,drive,technique=false){
 const race=drive.race,player=race.byId[PLAYER_ID],picks=[];
 let seq=0,lastP=null;const evidence={},witness=technique?(technique==='precision'?'C04':'C05'):null;
 if(witness)assert.ok(enableAugmentFeedback(race,PLAYER_ID));
 if(technique){
   assert.ok(enableDamage(race,damageTrialOptions('guard')));assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:race.track.length}));
   // Deliberate curb-seeking *input controller*, not a human and not the default AI.
   // Same physical car, opponents, checkpoints and race. No position or velocity writes.
   setDriver(race,PLAYER_ID,{carId:PLAYER_ID,type:'qa-line',commit(){seq++;},peek(v){
     const x=v.state,P=v.effectiveParams??player.session.params;
     lastP=P;
     const curb=technique!=='precision',lane=curb?poseAt(race.track,x.s+AI_BASIC.lookBase+AI_BASIC.lookPerSpeed*x.forward).halfWidth-1.30:0;
     const input=aiDecide(race.track,P,x,AI_BASIC,curb?.85:1,v.lead,lane,curb?46:Infinity,curb?0:1);
     if(!curb&&x.s>=700&&x.s<900&&(!v.lead||v.lead.space>20)){
       // A repeatable hard-braking line at the documented Harbor hairpin, entirely
       // through ordinary pedal controls. Never inject braking telemetry or a gate.
       if(x.s<780){input.throttle=1;input.brake=0;}
       else if(x.forward>33){input.brake=1;input.throttle=0;}
     }
     return makeInputFrame({carId:PLAYER_ID,tick:v.tick,seq:seq+1,...input});
   }},{log:false});
 }else setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,race.track),{log:false});
 let frame=0;
 function resetTimer(){drive.hide();drive.show();frame=0;drive.frame(0,true,true);}
 resetTimer();
 while(!player.finished&&race.tick<120000){
   if(drive.selection.held){
     const {offer}=drive.selection.snapshot();
     const pick=Array.isArray(card)?card[picks.length]:(picks.length===0?card:(wanted.find(c=>offer.candidates.includes(c))??offer.candidates[0]));
     assert.ok(drive.confirmSelection({offerId:offer.id,cardId:pick}).ok);
     picks.push(pick);resetTimer();
   }
   drive.frame(++frame*1000/60,true,true);
   if(witness&&picks.includes(witness)&&!player.finished){
     const fx=augmentFeedbackView(race,PLAYER_ID)?.states.find(x=>x.id===witness);
     const card=augmentationView(race,PLAYER_ID).cards.find(x=>x.id===witness);
     if(card?.evolution?.evolved&&race.tick>card.evolution.evolvedTick&&lastP){
       evidence.evolvedPhysicsTicks=(evidence.evolvedPhysicsTicks??0)+1;
       evidence.offTrackDragScale=lastP.offTrackDragScale;
       if(fx?.active&&fx.delta[1]>0){
         evidence.accelTicks=(evidence.accelTicks??0)+1;
         evidence.maxActualAccelBP=Math.max(evidence.maxActualAccelBP??0,fx.delta[1]);
         (evidence.pulseStartTicks??=[]);if(evidence.lastPulse!==card.progress[0].startsAt)evidence.pulseStartTicks.push(card.progress[0].startsAt);
         evidence.lastPulse=card.progress[0].startsAt;
       }
     }
   }
 }
 assert.equal(picks.length,4);
 const finish=createRaceFinish(race);
 for(let n=0;n<1000&&finish.snapshot().phase==='settling';n++)assert.ok(finish.advance(48)>0);
 const result=finish.snapshot().result;
 assert.ok(result&&race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));
 assert.equal(result.pointsTotal,39);
 const receipts=race.cars.flatMap(c=>augmentationView(race,c.id).finishedEvolutions.filter(e=>observedCards.has(e.id))
  .map(e=>({car:c.id,id:e.id,lap:e.acquiredLap,current:e.current,required:e.required,tick:e.evolvedTick})));
 return {course:race.track.name,seed,picks,field:result.entries.length,carLaps:80,points:result.pointsTotal,receipts,...(witness?{technique:witness==='C05'?'curb-targeting inputs':'hairpin service-brake inputs',evidence}:{})};
}
if(process.argv[2]==='--precision-line'){
 const d=run(10,['L09','R08','C09','C04'],setupDrive(10),'precision');
 console.log(JSON.stringify(d));process.exit(0);
}
if(process.argv[2]==='--defence-close'){
 // Compare a real close-field preset, not a changed skill/evolution threshold.
 let runs=0;
 for(let seed=1;seed<=300&&runs<5;seed++){
   const drive=setupDrive(seed,'harbor-ring',{round:3,diff:'hard'});
   if(!drive.selection.snapshot().offer.candidates.includes('R06'))continue;
   const d=run(seed,'R06',drive);runs++;
   console.log(JSON.stringify({...d,round:3,diff:'hard'}));
   if(d.receipts.some(e=>e.car===PLAYER_ID&&e.id==='R06'&&e.tick))break;
 }
 process.exit(0);
}
if(process.argv[2]==='--curb-line'){
 const ids=process.argv.slice(3);
 for(const course of ids.length?ids:Object.keys(source)){
   const harbor=course==='harbor-ring',seed=harbor?9:5,drive=setupDrive(seed,course),recipe=harbor?['L01','C16','L04','C05']:['C04','L01','C06','C05'];
   console.log(JSON.stringify(run(seed,recipe,drive,true)));
 }
 process.exit(0);
}
if(process.argv[2]==='--survey'){
 for(const course of Object.keys(source).filter(x=>x!=='harbor-ring')){
   const seed=15,drive=setupDrive(seed,course),d=run(seed,'C03',drive);
   const own=d.receipts.find(e=>e.car===PLAYER_ID&&e.id==='C03');
   if(course==='aero-field')assert.equal(own,undefined,'1 marked corner/lap cannot satisfy a first-lap C03 receipt');
   else assert.ok(own?.tick,'clean use is demonstrably possible '+course);
   console.log(JSON.stringify(d));
 }
 process.exit(0);
}
if(process.argv[2]==='--recipe'){
 const seed=Number(process.argv[3]),cards=process.argv[4].split('/');assert.equal(cards.length,4);
 console.log(JSON.stringify(run(seed,cards,setupDrive(seed,process.argv[5]))));
 process.exit(0);
}
const [lo='1',hi='250',per='1']=process.argv.slice(2);
const tried=new Map(wanted.map(id=>[id,0]));
for(let seed=+lo;seed<=+hi;seed++){
 const drive=setupDrive(seed),o=drive.selection.snapshot().offer.candidates;
 const card=wanted.find(c=>o.includes(c)&&tried.get(c)<+per);
 if(!card)continue;
 console.log(JSON.stringify(run(seed,card,drive)));tried.set(card,tried.get(card)+1);
 if([...tried.values()].every(n=>n>=+per))break;
}
