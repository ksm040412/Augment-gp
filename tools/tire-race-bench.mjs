// Offline ONLY. All eight cars obey the actual GO gate/60Hz physics/track/finish.
// node tools/tire-race-bench.mjs harbor-ring off|soft|medium|hard none|natural balanced|draft [seed]
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {courseTrack,paramsFor,raceSetup} from './find-synergy-seeds.mjs';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createAiDriver} from '../js/sim/ai.js';
import {PLAYER_ID as P,setDriver,goTickOf,stepRace} from '../js/sim/race.js';
import {deltaS} from '../js/sim/track.js';
import {getRaceResult} from '../js/sim/race-results.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions,archivedDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,archivedRepair} from '../js/sim/damage-recovery.js';
import {raceStyles,racePaces} from '../js/ui/race-setup.js';
import {ag07LegendaryOverrides} from '../js/ui/ag07-race-options.js';
const dec=n=>Math.round(1000*n)/1000;
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;

function trafficObserver(race){
  // Definitions preserved from official tools/traffic-measure.mjs. Includes car-0 AI proxy.
  const cars=race.cars,fronts=new Int8Array(cars.length);
  const history=cars.map(()=>({front:-1,ticks:0,moving:false,off:false,offTicks:0,offEntries:0}));
  let train=0,longest=0,stops=0;
  return {observe(){
    for(let i=0;i<cars.length;i++){
      const a=cars[i],s=a.session,h=history[i];fronts[i]=-1;
      if(a.finished)continue;
      const speed=Math.hypot(s.car.vx,s.car.vy);
      if(speed>5)h.moving=true;
      if(speed<1&&h.moving){stops++;h.moving=false;}
      const off=s.surface==='grass';
      if(off){h.offTicks++;if(!h.off)h.offEntries++;}
      h.off=off;
      let distance=Math.min(40,speed);
      for(let j=0;j<cars.length;j++){
        const b=cars[j];if(i===j||b.finished||Math.abs(s.lateral-b.session.lateral)>=2.4)continue;
        const gap=deltaS(race.track,s.s,b.session.s);
        if(gap>=5&&gap<=distance){distance=gap;fronts[i]=j;}
      }
      h.ticks=fronts[i]<0?0:(fronts[i]===h.front?h.ticks+1:1);
      h.front=fronts[i];if(h.ticks>longest)longest=h.ticks;
    }
    for(const i of fronts)if(i>=0&&fronts[i]>=0){train++;break;}
  },report(){
    const pairs=new Map();let quick=0;
    for(const e of race.overtakes.log){
      const k=[e.passerId,e.passedId].sort().join(':');const last=pairs.get(k);
      if(last&&e.passerId===last.passedId&&e.tick-last.tick<=300)quick++;
      pairs.set(k,e);
    }
    const contacts=race.contact.log.filter(e=>e.type==='start');
    const repair=Object.values(archivedRepair(race)??{}).flatMap(r=>r.history);
    return {confirmed:race.overtakes.log.length,quickRecross:quick,uniquePairs:pairs.size,
      playerConfirmed:race.overtakes.log.filter(e=>e.passerId===P).length,
      trainSec:dec(train/60),longestFollowSec:dec(longest/60),contacts:contacts.length,
      maxContactImpulse:dec(contacts.reduce((m,e)=>Math.max(m,Math.abs(e.impulse??0)),0)),
      spins:cars.reduce((s,c)=>s+c.spin.count,0),stops,
      grassEntries:history.reduce((s,h)=>s+h.offEntries,0),grassCarSec:dec(history.reduce((s,h)=>s+h.offTicks,0)/60),
      aiGrassEntries:history.reduce((s,h,i)=>s+(cars[i].id===P?0:h.offEntries),0),
      recoveries:cars.reduce((s,c)=>s+c.session.recoveries,0),damageHits:archivedDamage(race)?.hits??0,
      cleanRepairs:repair.filter(r=>r.type==='auto').length, emergencyRepairs:repair.filter(r=>r.type==='emergency').length};
  }};
}

export async function matchedTireRace({course,compound,augmentation,profile='balanced',seasonSeed=86161,proxyPace=1,difficulty='normal',tireScope='all',decorateDriver=null,onTick=null}){
  assert.ok(['off','soft','medium','hard'].includes(compound));
  assert.ok(['none','natural'].includes(augmentation));
  assert.ok(['balanced','draft','wear-b','wear-c'].includes(profile));
  assert.ok(['easy','normal','hard'].includes(difficulty));
  assert.ok(['all','player-only','rivals-only'].includes(tireScope));
  assert.ok(tireScope==='all'||compound!=='off');
  const params=paramsFor(course,seasonSeed);params.set('round','3');params.set('diff',difficulty);
  const {grid,seed,launch,setup}=raceSetup(params),track=courseTrack(course),natural=augmentation==='natural';
  const options={seed:1,order:grid.order,paces:racePaces(setup),styles:raceStyles(),
    lights:launch.lights,startReaction:{seed:launch.seed,difficulty:setup.difficulty},
    ...(natural&&compound!=='off'?{tireTrial:{profile,seasonSeed,round:setup.round}}:{}),
    ...(natural?{selectAugments:true,selectOpponentAugments:true,selectionSeed:seed,catalog30:true,
    legendaryTrial:'candidate',legendaryOverrides:ag07LegendaryOverrides(params,'candidate','integrated'),
    evolution:true,extendedEvolution:true,enableSynergy:enableSynergies}:{})};
  const drive=createRaceLoop(track,options),race=drive.race,player=race.byId[P],go=goTickOf(race.lights);
  assert.equal(player.slot,8);
  assert.ok(enableDamage(race,damageTrialOptions('guard')));
  assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  assert.ok([.96,1,1.03].includes(proxyPace));
  const pilot=createAiDriver(P,track,{pace:proxyPace});
  setDriver(race,P,decorateDriver ? decorateDriver(pilot,{race,track,player,go}) : pilot,{log:false});
  const picks=[];
  function pick(){
    const s=drive.selection.snapshot(),offer=s.offer,cardId=offer.candidates.find(id=>id!=='L03');
    assert.ok(cardId);assert.ok(drive.confirmSelection({offerId:offer.id,cardId,actionToken:s.actionToken}).ok);
    picks.push({lap:offer.lap,cardId});
  }
  if(natural)pick();
  let tireView=null;
  if(compound!=='off'){
    const api=await import('../js/sim/tires.js');
    if(natural)assert.ok(drive.confirmTires(compound),'ordinary trial admission');
    else api.enableTires(race,{playerCompound:compound,profile,seasonSeed,round:setup.round});
    // Isolated offline causal probes: leave an unchanged production OFF path for
    // the omitted cars. Never exposed through race options, runtime or actual saves.
    if(tireScope!=='all')for(const car of race.cars){
      if((tireScope==='player-only')!==(car.id===P)) delete api.tireState(race).byId[car.id];
    }
    tireView=api.tireView;
  }
  const state=c=>tireView?.(race,c.id)??null;
  const compounds=Object.fromEntries(race.cars.map(c=>[c.id,state(c)?.compound??'off']));
  assert.equal(compounds[P],tireScope==='rivals-only'?'off':compound);
  const allWear=Object.fromEntries(race.cars.map(c=>[c.id,[]])),traffic=trafficObserver(race);
  while(race.finishOrder.length<8&&race.tick<90000){
    const lap=player.session.lap;
    stepRace(race);
    if(onTick)onTick({race,track,player,go,prevLap:lap});
    if(natural&&player.session.lap!==lap){
      if(!drive.selection.afterRaceStep(lap))pick();
    }
    if(race.tick<=go)continue;
    traffic.observe();
    if(tireView)for(const c of race.cars){
      const laps=c.session.lapTimes.length,arr=allWear[c.id];
      if(compounds[c.id]!=='off'&&laps>arr.length){const v=state(c);assert.ok(v&&laps===arr.length+1);
        arr.push(dec(v.remaining));}
    }
  }
  const rr=getRaceResult(race);
  assert.ok(rr&&race.cars.every(c=>c.finished&&c.session.lapTimes.length===10),course+': incomplete');
  assert.equal(rr.pointsTotal,39);if(natural){assert.deepEqual(picks.map(p=>p.lap),[1,3,5,7]);
    const ai=opponentAugmentReport(race);assert.equal(ai.receipts.length,28);assert.deepEqual(ai.errors,[]);}
  const cars=Object.fromEntries(rr.entries.map(e=>{
    const c=race.byId[e.carId],laps=c.session.lapTimes;
    assert.ok(laps.every(n=>Number.isFinite(n)&&n>0));assert.equal(allWear[c.id].length,compounds[c.id]!=='off'?10:0);
    const v=state(c);
    if(v){assert.ok(v.distanceM>track.length*8);assert.ok(allWear[c.id].at(-1)<allWear[c.id][0]);}
    return [c.id,{rank:e.rank,points:e.points,elapsed:dec(e.elapsedTime),lapTimes:laps.map(dec),
      split:[laps.slice(0,3),laps.slice(3,7),laps.slice(7)].map(x=>dec(mean(x))),compound:compounds[c.id],
      remaining:allWear[c.id],...(v?{distanceM:dec(v.distanceM),loadDistanceM:dec(v.loadDistanceM)}:{}),
      ...(e.augments?{deck:e.augments}:{})}];
  }));
  return {schema:1,course,seasonSeed,raceSeed:1,launchSeed:launch.seed,round:setup.round,difficulty:setup.difficulty,
    player:P,...(tireScope!=='all'?{tireScope}:{}),...(proxyPace!==1?{proxyPace}:{}),grid:[...grid.order,P],compound,profile,augmentation,picks,finishers:8,laps:80,points:rr.pointsTotal,
    cars,traffic:traffic.report()};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [course='harbor-ring',compound='off',augmentation='none',profile='balanced',seed='86161',pace='1']=process.argv.slice(2);
 console.log(JSON.stringify(await matchedTireRace({course,compound,augmentation,profile,seasonSeed:+seed,proxyPace:+pace})));
}
