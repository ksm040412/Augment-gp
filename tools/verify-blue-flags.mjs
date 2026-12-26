// Actual eight-car, 60Hz physics. Player input proxy, not human/device evidence.
// One deliberately slower TEST driver (no physics bonus) creates real lappings.
import assert from 'node:assert/strict';
import {courseTrack} from './find-synergy-seeds.mjs';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createAiDriver} from '../js/sim/ai.js';
import {setDriver,validProgress} from '../js/sim/race.js';
import {deltaS} from '../js/sim/track.js';
import {getRaceResult,createRaceFinish} from '../js/sim/race-results.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {damageTrialOptions,enableDamage} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {installBlueFlags} from '../js/sim/blue-flags.js';
import {racePaces,raceStyles,raceGridSettings,raceCardSeed} from '../js/ui/race-setup.js';
import {INTEGRATED_FACTORS} from '../js/ui/ag07-race-options.js';
function run(trackId,seed,slow,blue){
 const t=courseTrack(trackId),styles=raceStyles(),grid=raceGridSettings(new URLSearchParams('seasonSeed='+seed));
 const paces={...racePaces({difficulty:'normal',round:1})};if(slow)paces['car-7']=.72; // car-7 long-distance traffic fixture only
 const d=createRaceLoop(t,{seed:1,order:grid.order,paces,styles,selectAugments:true,selectOpponentAugments:true,
   startReaction:{seed:59,difficulty:'normal'},catalog30:true,legendaryTrial:'candidate',legendaryOverrides:INTEGRATED_FACTORS,enableSynergy:enableSynergies,
   evolution:true,extendedEvolution:true,selectionSeed:raceCardSeed(seed,1,59)});
 const r=d.race;if(blue)installBlueFlags(r);enableDamage(r,damageTrialOptions('guard'));
 enableDamageRecovery(r,{mode:'both',trackLength:t.length,balance:{autoAmount:5}});
 setDriver(r,d.carId,createAiDriver(d.carId,t),{log:false});
 const previous=new Map();let flags=0,yieldTicks=0,stoppedWhileYield=0,longest=0,seen={};
 // Independent of flag state and AI mode: every tick check physical queues behind
 // a backmarker. A pair is centre-to-centre 0..25 m on this road, within 3 m
 // laterally, with >= one racing lap difference after unwrapping the arc.
 const follow=new Uint32Array(64);let trainTicks=0,longestFollow=0;
 const inspect=()=>{
   const pg=r.cars.map(c=>validProgress(r,c));let train=false;
   for(const [i,back] of r.cars.entries()){
     let count=0;
     for(const [j,fast] of r.cars.entries()){
       const ds=deltaS(t,fast.session.s,back.session.s);
       if(i!==j && !back.finished && !back.ghost && !fast.finished && !fast.ghost &&
         ds>0 && ds<=25 && Math.abs(fast.session.lateral-back.session.lateral)<=3 &&
         pg[j]-pg[i]+ds>=t.length-2){
           count++;longestFollow=Math.max(longestFollow,++follow[i*8+j]);
       }else follow[i*8+j]=0;
     }
     if(count>=2)train=true;
   }
   if(train)trainTicks++;
 };
 let ticks=0;d.frame(0,true,true);
 while(!r.byId[d.carId].finished && ticks<90000){
   if(d.selection.held){const v=d.selection.snapshot(),o=v.offer;const c=o.candidates.find(c=>c!=='L03')||o.candidates[0];
    assert.ok(d.confirmSelection({offerId:o.id,cardId:c,actionToken:v.actionToken}).ok);}
   d.frame(++ticks*1000/60+.00001,true,true);
   inspect();for(const car of r.cars){const f=r.blueFlags?.get(car.id),last=previous.get(car.id);
     if(f && f.id!==last){flags++;
       if(process.env.FLAG_TRACE)console.error(trackId,r.tick,car.id,last||'-','->',f.id,f.phase,f.distanceBehindM.toFixed(2),f.closing.toFixed(2),f.count);
     }
     previous.set(car.id,f?.id);
     seen[car.id]=f ? (last===f.id?(seen[car.id]||0):0)+1 : 0;longest=Math.max(longest,seen[car.id]);
     if(car.driver.plan?.mode==='yield'){yieldTicks++;if(Math.hypot(car.session.car.vx,car.session.car.vy)<1)stoppedWhileYield++;}
   }
 }
 const finish=createRaceFinish(r);while(finish.snapshot().phase==='settling')finish.advance();
 const res=getRaceResult(r);assert.equal(res?.entries.length,8);assert.equal(res.pointsTotal,39);
 assert.equal(r.cars.reduce((a,c)=>a+c.session.lapTimes.length,0),80);assert.equal(stoppedWhileYield,0);
 if(slow&&blue){assert.ok(flags>0);assert.ok(yieldTicks>0);}
 return {trackId,seed,slow,blue,trainSeconds:+(trainTicks/60).toFixed(2),longestFollowSeconds:+(longestFollow/60).toFixed(2),flags,yieldTicks,stoppedWhileYield,longestFlagSeconds:+(longest/60).toFixed(2),
  contacts:r.contact.log.filter(x=>x.type==='start').length,spins:r.contact.log.filter(x=>x.type==='spin').length,
  recoveries:r.cars.reduce((a,c)=>a+c.session.recoveries,0),officialPasses:r.overtakes.log.length,finishTick:r.tick,
  order:res.entries.map(x=>x.carId),totalLaps:80,points:res.pointsTotal};
}
// 인자 없음 = 기존 두 쌍. 추가 시드: node tools/verify-blue-flags.mjs harbor-ring:73 meridian-gp:7:slow
const picks=process.argv.slice(2).map(x=>{const [course,seed,slow]=x.split(':');return [course,Number(seed),slow==='slow'];});
for(const [course,seed,slow] of picks.length?picks:[['harbor-ring',43921,false],['meridian-gp',59371,true]]){
 for(const blue of [false,true])console.log(JSON.stringify(run(course,seed,slow,blue)));
}
