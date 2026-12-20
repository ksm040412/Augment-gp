// Development-only input replay: an official start, all checkpoints, ten laps and the real result classifier.
// Two ordinary input providers stage the final-lap traffic; they do not set positions, clocks, health or standings.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildTrack, deltaS } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { setDriver, stepRace, raceStandings } from '../js/sim/race.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { getRaceResult } from '../js/sim/race-results.js';
import { enableSportingReview, sportingReviewOf } from '../js/sim/sporting-review.js';
import { enableDamageRecovery } from '../js/sim/damage-recovery.js';
import { enableDamage,damagedParams } from '../js/sim/damage.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { forwardSpeed } from '../js/sim/car.js';
import { CONTACT } from '../js/sim/contact.js';
import { createTestDriver } from '../tests/helpers/driver.mjs';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const rnd=x=>+x.toFixed(3);
export function finalLapTrial({style='clean',review=true,trigger=2070,trace=false,damageOptions={},recovery=false,stewards=true,defensivePolicy=null}={}) {
  const {race}=createRaceLoop(track);
  setDriver(race,'car-0',createAiDriver('car-0',track,{}));
  if(stewards)enableSportingReview(race,{finishReview:review});
  enableDamage(race,damageOptions);
  if(recovery&&!enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}))throw Error('Invalid recovery setup');
  const pilots=new Map();
  const pilot=c=>{const p=damagedParams(race,c.id,DEFAULT_CAR); if(!pilots.has(p))pilots.set(p,createTestDriver(track,p));return pilots.get(p)(c.session);};
  let pair=null,branch=null,hit=null,finishTurn=null,branchPts=null,firstPairGain=null,confounds=[];
  const speed=c=>forwardSpeed(c.session.car);
  const clamp=(n)=>Math.max(0,Math.min(1,n));
  function target(input,v,max) {return {...input,throttle:Math.min(input.throttle,clamp((max-v)*1.5)),brake:Math.max(input.brake,clamp((v-max)*.7))};}
  for(let i=0;race.finishOrder.length!==8&&i<47000;i++){
    if(!pair) {
      const cars=race.cars.filter(c=>c.session.lap===9&&c.session.s>500&&c.session.s<1450).sort((a,b)=>b.session.s-a.session.s);
      const k=cars.findIndex((c,j)=>j>0&&cars[j-1].session.s-c.session.s<90);
      if(k>0){const lead=cars[k-1],rear=cars[k];pair={lead,rear};
        for(const c of [lead,rear])setDriver(race,c.id,createHumanDriver(c.id));
        if(trace)console.error('pair',i,lead.id,rear.id,lead.session.s-rear.session.s);
      }
    }
    const before=race.contact.log.length;
    if(pair){
      const {lead,rear}=pair;
      const gap=deltaS(track,rear.session.s,lead.session.s);
      let ri=pilot(rear), li=pilot(lead);
      if(!branch&&rear.session.s>=trigger&&rear.session.lap===9) {
        branch={tick:i+1,s:rnd(rear.session.s),gap:rnd(gap),speed:[speed(rear),speed(lead)].map(rnd)};
        branchPts=raceStandings(race).map(c=>c.id);
      }
      // Form a 55 m corridor well before testing, then leave the lead at a steady 25 m/s.
      // Both versions share these controls and 9+ laps. Clean brakes for the car, not a magic slowdown.
      if(lead.session.s<trigger+150 && !lead.finished)li=target(li,speed(lead),25);
      if(!branch) ri=target(ri,speed(rear),25+(gap-55)*.45);
      else if(!hit&&gap>0&&gap<120) {
        const v=speed(rear), u=speed(lead), allowed=Math.sqrt(u*u+2*DEFAULT_CAR.brakeDecel*.80*Math.max(0,gap-CONTACT.length-2))-0.8;
        if(style==='ram') ri={steer:ri.steer,throttle:1,brake:0};
        else if(defensivePolicy){const space=gap-CONTACT.length;ri=defensivePolicy({track,rear,lead,guide:ri,
          gap:space,together:!lead.ghost&&space> -2&&space<80,fwd:v,lfwd:u,Pa:damagedParams(race,rear.id,DEFAULT_CAR)});}
        else ri=target(ri,v,allowed);
      }
            if(trace&&branch&&!hit&&i%30===0)console.error('row',i,rnd(rear.session.s),rnd(gap),rnd(speed(rear)),rnd(speed(lead)),ri.throttle,ri.brake);
      if(!rear.finished)rear.driver.setInput(ri);
      if(!lead.finished)lead.driver.setInput(li);
    }
    stepRace(race);
    if(pair&&branch){
      const {lead,rear}=pair;
      for(const e of race.contact.log.slice(before))if(hit&&e.type==='start'&&e.impulse>0&&[e.a,e.b].some(id=>id===lead.id||id===rear.id))
        confounds.push({tick:e.tick,ids:[e.a,e.b]});
      if(hit&&firstPairGain===null&&raceStandings(race).find(c=>c.id===rear.id).position<raceStandings(race).find(c=>c.id===lead.id).position)
        firstPairGain=race.tick-hit.tick;
      for(const e of race.contact.log.slice(before))if(e.type==='start'&&!e.soft&&[e.a,e.b].includes(lead.id)&&[e.a,e.b].includes(rear.id)&&!hit){
        hit={s:rnd(rear.session.s),tick:e.tick,closing:rnd(e.impulse*2/(1+CONTACT.restitution)),toFinish:rnd(track.length-rear.session.s)};
      }
      if(!finishTurn&&rear.session.s>track.length-40)finishTurn=i+1;
    }
  }
  const result=getRaceResult(race); if(!result||!branch)throw Error('Incomplete replay');
  const resultOf=c=>{const e=result.entries.find(e=>e.carId===c.id);return {id:c.id,s:rnd(e.elapsedTime),rawRank:race.finishOrder.indexOf(c.id)+1,rank:e.rank,adjusted:rnd(e.adjustedElapsedTime??e.elapsedTime),review:sportingReviewOf(race,c.id)};};
  // Offline counterfactual C: keep A's capped time rule; if the damaged victim was passed
  // within 2s and stayed behind through the finish, model giving back that place. This is
  // not a live classification: later causes cannot always be attributed to one collision.
  const attacker=resultOf(pair.rear), victim=resultOf(pair.lead);
  let returnPosition=null;
  if(hit&&attacker.review?.seconds>0&&firstPairGain!==null&&firstPairGain<=120&&attacker.rawRank<victim.rawRank&&!confounds.length){
    const rearTime=pair.rear.finishTime, frontTime=pair.lead.finishTime;
    const seconds=Math.min(6,Math.max(attacker.review.seconds,Math.ceil(1000*(frontTime-rearTime+1/60))/1000));
    const times=result.entries.map(e=>({id:e.carId,t:e.finishTime+(e.carId===attacker.id?seconds:(e.sportingReview?.seconds??0))}));
    const rank=times.sort((a,b)=>a.t-b.t).findIndex(e=>e.id===attacker.id)+1;
    returnPosition={seconds,rank};
  }
  return {style,trigger,branch,branchOrder:branchPts,hit,firstPairGainTicks:firstPairGain,subsequentContacts:confounds,finishApproachTick:finishTurn,lead:victim,rear:attacker,returnPosition,finishers:result.entries.length,laps:race.cars.map(c=>c.session.lap),points:result.pointsTotal};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  for(const style of ['clean','ram'])console.log(JSON.stringify(finalLapTrial({style,trigger:Number(process.argv[2])||2070,trace:process.argv.includes('--trace')})));
}
