import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveAg07AiPolicy} from '../js/ui/ag07-ai-route.js';
import {resolveSlipstreamTrial} from '../js/ui/ag07-slipstream.js';
import {CHAMPIONSHIP_SCHEDULE,createChampionship} from '../js/sim/championship.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {raceCardSeed,raceGridSettings,racePaces,raceStyles,parseRaceSetup} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
const policy='competition-v4', stock={ag07Ready:true};
test('single, exact opt-in; trial flags cannot load or alter trusted season storage',()=>{
 const p=new URLSearchParams('ai=competition-v4&slipstream=1');
 assert.equal(resolveAg07AiPolicy(p,stock),policy);
 assert.equal(resolveSlipstreamTrial(p,stock),.15);
 for(const flags of [{ag07Ready:false},{ag07Ready:true,seasonRoute:true},{...stock,practice:true}]){
   assert.equal(resolveAg07AiPolicy(p,flags),'legacy');
   assert.equal(resolveSlipstreamTrial(p,flags),0);
 }
 for(const q of ['ai=competition-v4&ai=competition-v4','ai=competition-v4%20','ai=Competition-v4','']){
   assert.equal(resolveAg07AiPolicy(new URLSearchParams(q),stock),'legacy');
 }
 const bytes=new Map();let calls=0;
 const storage={getItem(k){calls++;return bytes.get(k)??null;},setItem(k,v){calls++;bytes.set(k,String(v));},removeItem(k){calls++;bytes.delete(k);}};
 const s=createChampionship({seed:30871,difficulty:'normal',id:'trial-v4'});
 assert.equal(saveChampionship(s,{storage,expectedState:null}).ok,true);
 const original=[...bytes],before=calls;
 const q=new URL(championshipRaceHref(s),'https://fixture.invalid/').searchParams;
 for(const slip of ['0','1']){
  q.set('ai',policy);q.set('slipstream',slip);
  assert.equal(admitChampionshipRace(q,{storage}).kind,'rejected');
 }
 assert.deepEqual([...bytes],original);assert.equal(calls,before);
 assert.equal(readChampionship(storage).ok,true);
});
test('E/F: all ten courses open genuine first offer/tick, only seven trial rivals, and no checkpoint',()=>{
 const normalize=s=>s.offer.candidates;
 for(const course of CHAMPIONSHIP_SCHEDULE){
  const q=new URLSearchParams({view:'3d',race:'1',track:course,round:'3',diff:'normal',seasonSeed:'30871',launchSeed:'59'});
  const track=courseTrack(course),g=raceGridSettings(q),setup=parseRaceSetup(q),launch=ag07LaunchPlan(q,null);
  const opts={seed:1,order:g.order,paces:racePaces(setup),styles:raceStyles(),lights:launch.lights,selectAugments:true,
    selectOpponentAugments:true,catalog30:true,selectionSeed:raceCardSeed(g.seasonSeed,setup.round,launch.seed),
    startReaction:{seed:launch.seed,difficulty:setup.difficulty}};
  const expected=normalize(createRaceLoop(track,opts).selection.snapshot());
  for(const slipstream of [0,.15]){
   const d=createRaceLoop(track,{...opts,aiPolicy:policy,slipstream});
   assert.equal(d.race.cars.filter(c=>c.driver.policy===policy).length,7,course);
   assert.equal(d.race.byId[d.carId].driver.type,'human');
   assert.equal(d.race.slipstream?.strength,slipstream||undefined);
   assert.throws(()=>d.enableLapCheckpoints(),/checkpoint/i);
   const s=d.selection.snapshot();assert.deepEqual(normalize(s),expected,course);
   assert.equal(d.confirmSelection({offerId:s.offer.id,cardId:expected[0],actionToken:s.actionToken}).ok,true);
   d.frame(0,true,true);d.frame(1000/60,true,true);
   assert.equal(d.race.tick,1,course);
  }
 }
});
