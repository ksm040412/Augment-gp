// Development-only paired Harbor runs. Node, fixed 60 Hz, no rendering or wall-clock benchmark.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {SCENES,runScene} from './damage-compare.mjs';
import {buildTrack, deltaS} from '../js/sim/track.js';
import {DEFAULT_CAR} from '../js/sim/params.js';
import {CONTACT} from '../js/sim/contact.js';
import {forwardSpeed} from '../js/sim/car.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {damageTrialOptions,enableDamage,applyDamage,damageLog,damagedParams,archivedDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,archivedRepair} from '../js/sim/damage-recovery.js';
import {createTestDriver} from '../tests/helpers/driver.mjs';
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const config=damageTrialOptions('guard');
const r3=n=>+n.toFixed(3);
export function steadyDuel(gap,amount,style) {
  let resultTimes=null, otherTimes=null;
  const x=runScene({...SCENES['hairpin-steady'],gap},{style,damage:true,config,
    configure(r){assert.ok(enableDamageRecovery(r,{mode:'both',trackLength:r.track.length,balance:{autoAmount:amount}}));},
    sample({tRear,tLead}) {resultTimes=tRear;otherTimes=tLead;}});
  assert.ok(x.finished);
  // Read raw measurement, NOT the hundredth-of-a-second display or a rounded delta.
  return {gap,amount,style,exitTick:Math.round(resultTimes[0]*60),finishTick:Math.round(resultTimes[2]*60),
    victimFinishTick:Math.round(otherTimes[2]*60),contact:x.contact,penalty:x.penalty};
}

// Actual repeated contacts: the car follows the centerline with ordinary steer/brake/throttle,
// but DOES NOT consider traffic. The paired driver uses exactly the same pilot with one
// additional braking-distance guard when following another car. No teleporting, ghosting,
// collision injection or skipped ticks; no time penalties. Other seven cars are game AI.
// The third run replays the FIRST run's actual per-part damage increments at its recorded
// physics ticks with the second (defensive) driver. In this third run alone, losses are
// deliberately injected: they do NOT create impacts, impulse, spin or fault attribution.
export function trafficRun({driver='brake',amount=5,schedule=[],controlsAt=[],continuous=false}={}) {
  const attack=driver==='attack', injected=driver==='injected', player='car-0';
  assert.ok(['brake','attack','injected','window-brake'].includes(driver));assert.ok(injected||!schedule.length);
  const loop=createRaceLoop(track,{paces:racePaces({round:1,difficulty:'normal'}),styles:raceStyles(),
    selectAugments:true,selectOpponentAugments:true,catalog30:true,evolution:true});
  const race=loop.race,me=race.byId[player];
  assert.ok(enableDamage(race,config));
  assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:amount}}));
  let stamp=0, logAt=0, at=0;
  const damageEvents=[],picks=[],applied=[],pilots=new Map();let guardBrakeTicks=0;
  const pump=()=>{loop.hide();loop.show();stamp=0;loop.frame(stamp,true,true);};
  const collect=()=>{
    const log=damageLog(race);if(log.length>=logAt)damageEvents.push(...log.slice(logAt));logAt=log.length;
  };
  const inject=()=>{
    while(at<schedule.length&&schedule[at].tick===race.tick) {
      const e=schedule[at++];assert.equal(race.byId[e.carId].finished,false,'replay hit after finish');
      for(const [part,value] of Object.entries(e.added)) assert.ok(applyDamage(race,e.carId,part,value,{source:'recorded-dose'}));
      applied.push(e);
    }
  };
  pump();
  while(!me.finished&&race.tick<50000) {
    if(loop.selection.held) {
      const s=loop.selection.snapshot(),o=s.offer;
      const card=o.candidates.find(id=>id!=='L03');
      if(s.emergencyRepair?.canUse&&s.emergencyRepair.before>=35) assert.ok(loop.selection.emergencyRepair({offerId:o.id}).ok);
      assert.ok(loop.confirmSelection({offerId:o.id,cardId:card,actionToken:loop.selection.snapshot().actionToken}).ok);
      picks.push(card);pump();
    }
    inject();
    const a=me.session, p=damagedParams(race,player,DEFAULT_CAR);
    if(!pilots.has(p))pilots.set(p,createTestDriver(track,p));
    let input=pilots.get(p)(a);
    const useGuard=!attack&&(driver!=='window-brake'||(continuous
      ? race.tick>=controlsAt[0]-90&&race.tick<=controlsAt.at(-1)+30
      : controlsAt.some(t=>race.tick>=t-90&&race.tick<=t+30)));
    if(useGuard&&!me.ghost&&!a.locked) {
      const speed=forwardSpeed(a.car);
      let nearest=null;
      for(const rival of race.cars) {
        if(rival===me||rival.ghost||rival.finished)continue;
        const b=rival.session, gap=deltaS(track,a.s,b.s)-CONTACT.length;
        if(gap< -2||gap>80||Math.abs(a.lateral-b.lateral)>2.4||Math.cos(a.car.heading-b.car.heading)<0.80)continue;
        if(!nearest||nearest.gap>gap)nearest={gap,other:Math.max(0,forwardSpeed(b.car))};
      }
      if(nearest){
        const {gap,other}=nearest,limit=Math.sqrt(other**2+2*p.brakeDecel*0.9*Math.max(0,gap-2))-(gap<3?1:0);
        if(speed>limit){if(!input.brake)guardBrakeTicks++;input={steer:input.steer,brake:1,throttle:0};}
      }
    }
    loop.setInput(input);loop.frame(++stamp*1000/60,true,true); collect();
  }
  assert.ok(me.finished);
  const finish=createRaceFinish(race);
  while(finish.snapshot().phase==='settling'){inject();assert.ok(finish.advance(1)>0);collect();}
  const result=finish.snapshot().result;
  assert.equal(result.pointsTotal,39);assert.equal(result.entries.length,8);
  assert.ok(race.cars.every(c=>c.session.lapTimes.length===10));assert.equal(at,schedule.length);assert.equal(picks.length,4);
  const live=archivedRepair(race),arch=archivedDamage(race),end={...arch.cars[player].parts};
  const receipts=(live?.[player]?.history??[]).filter(e=>e.type!=='reset');
  const hitEvents=damageEvents.filter(e=>e.source==='car'&&e.carId===player);
  const counts=race.contact.log.filter(e=>e.type==='start'&&e.impulse>0&&[e.a,e.b].includes(player));
  return {driver,amount,continuous,controlsAt,guardBrakeTicks,course:'harbor-ring',cars:8,lapsPerCar:10,points:39,finishSeconds:r3(me.finishTime),
    rank:result.entries.find(x=>x.carId===player).rank,finishSecondsById:Object.fromEntries(result.entries.map(e=>[e.carId,r3(e.finishTime)])),
    positiveImpulseContacts:counts.length,physicalPlayerDamageEvents:hitEvents.map(({tick,other,kind,closing,added})=>({tick,other,kind,closing,added})),
    appliedDoseRows:applied.length,autoRecovered:r3(receipts.filter(e=>e.type==='auto').reduce((n,e)=>n+e.before-e.after,0)),
    emergencyRecovered:r3(receipts.filter(e=>e.type==='emergency').reduce((n,e)=>n+e.before-e.after,0)),residual:end,
    spins:race.cars.reduce((n,c)=>n+c.spin.count,0),recoveries:race.cars.reduce((n,c)=>n+c.session.recoveries,0),picks,
    // Same player damage increments only: no restoration of velocity or stewardship, no AI imitation.
    collisionDoses:hitEvents.map(({tick,carId,added})=>({tick,carId,added}))};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(!process.argv.includes('--traffic-only'))for(const gap of [26,28,30])for(const amount of [8,5])for(const style of ['clean','exploit'])
    console.log(JSON.stringify(steadyDuel(gap,amount,style)));
  if(!process.argv.includes('--duels-only'))for(const amount of [5,8]){
    const attack=trafficRun({amount,driver:'attack'}),brake=trafficRun({amount,driver:'brake'}),
      dose=trafficRun({amount,driver:'injected',schedule:attack.collisionDoses}),
      localBrake=trafficRun({amount,driver:'window-brake',controlsAt:attack.collisionDoses.map(e=>e.tick)}),
      episodeBrake=trafficRun({amount,driver:'window-brake',controlsAt:attack.collisionDoses.map(e=>e.tick),continuous:true});
    // Balance smoke gates: these fixtures MUST include actual repeated damage-causing vehicle
    // impacts; the dose comparator must not accidentally acquire any such impacts itself.
    assert.ok(new Set(attack.collisionDoses.map(e=>e.tick)).size>=2);
    assert.equal(attack.appliedDoseRows,0);assert.deepEqual(brake.collisionDoses,[]);
    assert.deepEqual(dose.collisionDoses,[]);assert.equal(dose.appliedDoseRows,attack.collisionDoses.length);
    assert.deepEqual(attack.picks,brake.picks);assert.deepEqual(attack.picks,dose.picks);
    [attack,brake,dose,localBrake,episodeBrake].forEach(x=>console.log(JSON.stringify(x)));
  }
}
