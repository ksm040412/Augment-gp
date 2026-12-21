// Offline, repeatable input experiment. No driver, rule or UI change in normal games.
// Reproduce all three actual-input styles: node tools/tire-style-v2.mjs harbor-ring medium wear-b none 43921
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {matchedTireRace} from './tire-race-bench.mjs';
import {AI_BASIC,aiDecide} from '../js/sim/ai.js';
import {tireState,tireView,tireSpec} from '../js/sim/tires.js';
const P='car-0';
const round=x=>Math.round(x*10000)/10000;
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const styleParams=Object.freeze({
  attack:{...AI_BASIC,lookBase:7.5,lookPerSpeed:.31,cornerMargin:.89,racingBrakeMargin:.97},
  manage:{...AI_BASIC,lookBase:8.5,lookPerSpeed:.42,cornerMargin:.79,racingBrakeMargin:.72},
});
function testPilot(base,track,session,style){
  assert.ok(['normal','attack','manage'].includes(style));
  const cfg=styleParams[style];
  let pendingSteer=0,previousSteer=0,enabled=false,activeTicks=0;
  return {type:'ai',carId:P,get plan(){return base.plan;}, get activeTicks(){return activeTicks;},
    peek(view){
      const f=base.peek(view),v=view.state;
      enabled=Boolean(cfg && v.forward>=15 && !v.yaw && session.surface==='asphalt'
        && base.plan.mode==='line' && !base.plan.wait && !base.plan.tuck
        && Math.abs(v.lateral)<track.hw[session.index]-1.1
        && !(view.traffic??[]).some(c=>c.ds>=-15&&c.ds<=65)
        && (!view.lead||view.lead.space>60));
      pendingSteer=f.steer;
      if(!enabled)return f;
      // Free corner entry only: anticipate a different steering target, earlier or
      // later braking onset and physically apply the resulting pedals. The held
      // planner, all traffic decisions, reaction gate and straight target stay stock.
      const alt=aiDecide(track,view.effectiveParams??session.params,v,cfg,1,null,0,Infinity,1);
      const maxDelta=style==='manage'?.075:1;
      pendingSteer=Math.max(previousSteer-maxDelta,Math.min(previousSteer+maxDelta,alt.steer));
      const brake=style==='manage'?Math.min(.75,alt.brake):Math.min(1,alt.brake*1.10);
      return {...f,steer:pendingSteer,throttle:alt.throttle,brake};
    },
    commit(){base.commit();previousSteer=pendingSteer;if(enabled)activeTicks++;},release(){base.release();}
  };
}
export async function styleRace({course='harbor-ring',compound='medium',profile='balanced',
    augmentation='none',seasonSeed=43921,style='normal',difficulty='normal'}={}){
  const opts={course,compound,profile,augmentation,seasonSeed,difficulty,proxyPace:1};
  let playerDriver,trackLength,telemetry,maxWear=null,lastSteer=0,previousLapCount=0,done=false,
    n=0,brakeTicks=0,hardBrakeTicks=0,brakeIntegral=0,steerIntegral=0,steerChanges=0,lifts=0,inCorner=false;
  const entrySpeeds=[];
  const row=await matchedTireRace({...opts,decorateDriver:(base,{track,player})=>{
    trackLength=track.length;playerDriver=testPilot(base,track,player.session,style);return playerDriver;
  },onTick:({race,track,player,go})=>{
    if(done||race.tick<=go)return;
    const s=player.session,f=s.held;n++;
    if(f.brake>.01)brakeTicks++;
    if(f.brake>=.8)hardBrakeTicks++;
    if(f.throttle<=.01&&f.brake<=.01)lifts++;
    brakeIntegral+=f.brake;steerIntegral+=Math.abs(f.steer);
    steerChanges+=Math.abs(f.steer-lastSteer);lastSteer=f.steer;
    const k=Math.abs(track.curvature[s.index]);
    if(!inCorner&&k>=.008){entrySpeeds.push(3.6*Math.hypot(s.car.vx,s.car.vy));inCorner=true;}
    if(inCorner&&k<=.004)inCorner=false;
    if(!maxWear&&tireState(race).byId[P].wear>=100)
      maxWear={lap:previousLapCount+1,atSec:round((race.tick-go)/60),courseM:round(s.s)};
    previousLapCount=s.lapTimes.length;
    if(player.finished){done=true;telemetry=tireView(race,P);}
  }});
  assert.ok(done&&telemetry&&Number.isFinite(telemetry.lateralDistanceM)&&Number.isFinite(telemetry.brakeDistanceM));
  assert.ok(Math.abs(telemetry.loadDistanceM-telemetry.lateralDistanceM-telemetry.brakeDistanceM)<1e-6);
  const basePerM=tireSpec(compound,profile).wearPerLap/trackLength,c=row.cars[P];
  const wearPp=[telemetry.distanceM,telemetry.lateralDistanceM,telemetry.brakeDistanceM].map(x=>round(x*basePerM));
  assert.ok(Math.abs(100-Math.min(100,wearPp.reduce((a,b)=>a+b,0))-c.remaining[9])<.001);
  if(style!=='normal')assert.ok(playerDriver.activeTicks>0,'no eligible free-corner approach');
  return {course,seasonSeed,launchSeed:row.launchSeed,raceSeed:row.raceSeed,round:row.round,difficulty,pace:1,augmentation,profile,compound,style,
    gridAndTires:row.grid.map(id=>[id,row.cars[id].compound]),picks:row.picks,elapsed:c.elapsed,rank:c.rank,lapTimes:c.lapTimes,lapGroups:c.split,
    remaining:c.remaining,maxWear,drivenM:round(telemetry.distanceM),wearPp,
    controls:{ticks:n,styleTicks:playerDriver.activeTicks,brakeTicks,hardBrakeTicks,liftTicks:lifts,meanBrake:round(brakeIntegral/n),
      meanAbsSteer:round(steerIntegral/n),steerMovementPerSec:round(60*steerChanges/n),entrySamples:entrySpeeds.length,
      meanEntryKph:entrySpeeds.length?round(mean(entrySpeeds)):null},traffic:row.traffic,finishers:row.finishers,points:row.points};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [course='harbor-ring',compound='medium',profile='balanced',augmentation='none',seed='43921',which='all',difficulty='normal']=process.argv.slice(2);
  for(const style of which==='all'?['attack','normal','manage']:[which])console.log(JSON.stringify(await styleRace({course,compound,profile,augmentation,seasonSeed:Number(seed),style,difficulty})));
}
