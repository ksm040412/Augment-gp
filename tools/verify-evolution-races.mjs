// Runs the same fixed-step race loop, candidate confirmation and results used by AG07.
// The only substitution is the official AI driver in car-0 so runs are replayable.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {setDriver,PLAYER_ID} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {augmentationView} from '../js/sim/augment.js';
import {stage4RestartAudit} from '../js/sim/stage4-restart.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {raceGridSettings,racePaces,raceStyles,parseRaceSetup,raceCardSeed} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';

const read = name => JSON.parse(readFileSync(new URL('../data/'+name, import.meta.url))).tracks;
const definitions = {...read('tracks.json'), ...read('ag07-courses.json')};
const cases = [
  {course:'harbor-ring',seasonSeed:6,card:'C06'},
  {course:'harbor-ring',seasonSeed:2,card:'R03'},
  {course:'aero-field',seasonSeed:6,card:'C06'},
];

function run({course,seasonSeed,card},evolution){
  const track=buildTrack(definitions[course]);
  const p=new URLSearchParams({launchSeed:59,seasonSeed}), grid=raceGridSettings(p), setup=parseRaceSetup(p), launch=ag07LaunchPlan(p, null);
  const drive=createRaceLoop(track,{catalog30:true,evolution,selectAugments:true,selectOpponentAugments:true,
    paces:racePaces(setup),styles:raceStyles(),order:grid.order,lights:launch.lights,
    selectionSeed:raceCardSeed(seasonSeed,setup.round,launch.seed)});
  const race=drive.race, player=race.byId[PLAYER_ID], picks=[], evolved=new Map();
  setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track),{log:false});
  let frame=0,lastTick=-1;
  function observe(){
    for(const c of race.cars)for(const item of augmentationView(race,c.id).cards){
      if(!evolution)assert.equal(item.evolution,undefined);
      const e=item.evolution;
      if(!e?.evolved) continue;
      const key=c.id+':'+item.id;
      if(!evolved.has(key))evolved.set(key,{driver:c.id,id:item.id,lap:c.session.lap,tick:e.evolvedTick});
    }
  }
  function resetTimer(){drive.hide();drive.show();frame=0;drive.frame(frame,true,true);}
  resetTimer();
  while(!player.finished&&race.tick<65000){
    if(drive.selection.held){
      const {offer}=drive.selection.snapshot();
      const pick=picks.length===0?card:offer.candidates.find(c=>c!=='L03');
      assert.ok(offer.candidates.includes(pick),JSON.stringify({course,seasonSeed,offer,pick}));
      const tick=race.tick;
      assert.ok(drive.confirmSelection({offerId:offer.id,cardId:pick}).ok);
      assert.equal(race.tick,tick);
      picks.push(pick);
      resetTimer();
    }
    drive.frame(++frame*1000/60,true,true);
    if(race.tick!==lastTick&&race.tick%30===0){observe();lastTick=race.tick;}
  }
  assert.equal(picks.length,4);
  const finish=createRaceFinish(race);
  for(let i=0;i<1000&&finish.snapshot().phase==='settling';i++)assert.ok(finish.advance(48)>0);
  const result=finish.snapshot().result;
  assert.ok(result&&race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));
  assert.equal(result.pointsTotal,39);
  assert.ok(result.entries.every(c=>new Set(c.augments).size===4));
  assert.ok(race.cars.every(c=>augmentationView(race,c.id).cards.length===0));
  if(evolution){
    const first=evolved.get(PLAYER_ID+':'+card);
    assert.equal(first?.lap,3,JSON.stringify({course,card,evolved:[...evolved]}));
    assert.ok([...evolved.values()].some(e=>e.driver!==PLAYER_ID),'AI must reach a real evolution');
  }
  const c06={base:0,evolved:0};
  for(const car of race.cars)for(const a of stage4RestartAudit(race,car.id)?.activations??[]){
    const duration=a.until-a.from;
    assert.ok(duration===240||(evolution&&duration===300));
    c06[duration===300?'evolved':'base']++;
  }
  return {course,seasonSeed,enabled:evolution,startedWith:card,points:result.pointsTotal,finishers:result.entries.length,playerTicks:player.finishTick,evolved:[...evolved.values()],c06};
}
for(const c of cases){
  if(process.argv.length>2&&!process.argv.slice(2).includes(c.course))continue;
  console.log(JSON.stringify(run(c,true)));
  console.log(JSON.stringify(run(c,false)));
}
