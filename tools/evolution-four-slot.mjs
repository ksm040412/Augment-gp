// One optional end-to-end checkpoint: four genuine legal choices, four real evolutions.
// No teleport, injected lap/pass, parameter edit, forced card, or accelerated physical step.
// Substitute the normal AI driver for the player controls so the trace is reproducible.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
import {raceCardSeed,raceGridSettings,racePaces,raceStyles,parseRaceSetup} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {PLAYER_ID,setDriver} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {augmentationView} from '../js/sim/augment.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {createRaceFinish} from '../js/sim/race-results.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const seed=2022,p=new URLSearchParams({launchSeed:59,seasonSeed:seed});
const launch=ag07LaunchPlan(p,null),grid=raceGridSettings(p),setup=parseRaceSetup(p);
const drive=createRaceLoop(track,{catalog30:true,evolution:true,selectAugments:true,selectOpponentAugments:true,
 paces:racePaces(setup),styles:raceStyles(),order:grid.order,lights:launch.lights,selectionSeed:raceCardSeed(seed,setup.round,launch.seed)});
const race=drive.race, picks=['C07','C01','C06','R03'], laps=[1,3,5,7];
setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track),{log:false});
let slot=0,frame=0;const restartClock=()=>{drive.hide();drive.show();frame=0;drive.frame(0,true,true);};
restartClock();
while(!race.byId[PLAYER_ID].finished&&race.tick<60000){
 if(drive.selection.held){
   const snap=drive.selection.snapshot(),{offer}=snap;
   assert.equal(snap.error,null);assert.equal(offer.lap,laps[slot]);assert.ok(offer.candidates.includes(picks[slot]));
   const chosen=picks[slot++],tick=race.tick;
   assert.ok(drive.confirmSelection({offerId:offer.id,cardId:chosen}).ok);assert.equal(race.tick,tick);restartClock();
 }
 drive.frame(++frame*1000/60,true,true);
}
assert.equal(slot,4);
const finish=createRaceFinish(race);
for(let i=0;i<1000&&finish.snapshot().phase==='settling';i++)assert.ok(finish.advance(48)>0);
const result=finish.snapshot().result;
assert.ok(race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));assert.equal(result.pointsTotal,39);
const ai=opponentAugmentReport(race);assert.deepEqual(ai.errors,[]);assert.equal(ai.receipts.length,28);
const after=augmentationView(race,PLAYER_ID);
assert.deepEqual(after.cards,[]);assert.deepEqual(after.finishedIds,picks);
assert.deepEqual(after.finishedEvolutions.map(e=>e.id),picks);
assert.ok(after.finishedEvolutions.every((e,i)=>e.evolved&&e.current===e.required&&e.acquiredLap===laps[i]));
console.log(JSON.stringify({course:'harbor-ring',seasonSeed:seed,launchSeed:59,actualAiReceipts:ai.receipts.length,
 cars:result.entries.length,vehicleLaps:race.cars.reduce((n,c)=>n+c.session.lap,0),points:result.pointsTotal,
 player:after.finishedEvolutions.map(({id,acquiredLap,required,evolvedTick})=>({id,acquiredLap,required,evolvedTick}))}));
