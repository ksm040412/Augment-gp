// D's committed effect ledger. All speeds are unrounded physical m/s; only
// authoritative race ticks, laps, standings and the existing overtake log count.
import { speedOf, forwardSpeed, FORWARD_STOP_SPEED } from './car.js';
import { OVERTAKE_HOLD_TICKS } from './overtake.js';
import { deltaS } from './track.js';

export const legendaryRuleVersion=1; // optional capability probe, not a required ES module binding
export const catalog30NeedsRank = mechanic => mechanic==='slip-pass'||mechanic==='lead-lap'||mechanic==='phoenix';
export const catalog30NeedsSettledRank = mechanic => mechanic==='lead-lap'||mechanic==='checkmate';
const span = OVERTAKE_HOLD_TICKS+1;
const EPS=1e-9;
const sameLapProof = (rows,carId,targetId,lap) => {
  const a=rows.find(x=>x?.id===carId), b=rows.find(x=>x?.id===targetId);
  return a?.lap===lap&&b?.lap===lap ? {a,b} : null;
};

export function initCatalog30Effect(e,lap,firstTick) {
  switch(e.mechanic){
    case 'slip-pass': return {target:null,chaseTicks:0,qualified:Array(span)};
    case 'counter-pass': return {used:new Map()};
    case 'lead-lap': return {won:false};
    case 'late-growth': return {perLap:e.perLap[lap]};
    case 'checkmate': return {qualified:false,gapSeconds:null};
    case 'phoenix': return {rank:null};
    case 'turbine': return {stacks:0,chargeTicks:0};
    case 'time-loan': return {firstTick};
    default: return {};
  }
}

export function projectCatalog30Effect(e,at,car,race,tick,rank) {
  const s=car.session, st=at.special;
  switch(e.mechanic){
    case 'speed': {
      const speed=speedOf(s.car);
      return (e.belowKmh===undefined||speed<e.belowKmh/3.6)&&(e.atLeastKmh===undefined||speed>=e.atLeastKmh/3.6)
        ? {stats:e.stats}:null;
    }
    case 'slip-pass': {
      const id=rank.rows[rank.index-1]?.id, b=race.byId[id]?.session;
      const gap=b&&s.started&&b.started&&s.lap===b.lap?deltaS(race.track,s.s,b.s):null;
      const proof=gap>0&&gap<=e.range&&race.overtakes.tick===race.tick?
        sameLapProof(race.overtakes.prev,car.id,id,s.lap):null;
      const target=proof&&proof.b.progress>proof.a.progress?id:null;
      return {target,...(at.from>0&&tick>=at.from&&tick<at.until?window(e,at,tick):{})};
    }
    case 'counter-pass':
      return at.from>0&&tick>=at.from&&tick<at.until?window(e,at,tick):null;
    case 'lead-lap':
      return st.won?{stats:{grip:e.leadGrip}}:
        rank.index===1||rank.index===2?{stats:{grip:e.chasingGrip}}:null;
    case 'late-growth': {
      const bp=Math.min(e.maxBp,st.perLap*at.steps);
      return bp>0?{stats:{engineAccel:bp}}:null;
    }
    case 'checkmate':
      return st.qualified&&s.lap===e.gateLap?{stats:e.stats}:null;
    case 'phoenix': {
      // The caller never projects a locked/pre-GO grid. Once released, use
      // this very tick's authoritative standings, never slot or overtake guesses.
      const behind=rank.index;
      return {legendary:true,rank:behind+1,stats:{vmax:behind*e.vmaxPerRank,engineAccel:behind*e.accelPerRank}};
    }
    case 'turbine': {
      const speed=speedOf(s.car);
      return {legendary:true,speed,forward:forwardSpeed(s.car),stats:{vmax:speed<e.resetMps?0:st.stacks*e.perStack}};
    }
    case 'exchange':
      return {stats:e.stats};
    case 'time-loan': {
      if(tick<st.firstTick)return null;
      const elapsed=(tick-st.firstTick)%(e.boostTicks+e.penaltyTicks);
      const penalty=elapsed>=e.boostTicks;
      const durationTicks=penalty?e.penaltyTicks:e.boostTicks;
      const remainingTicks=penalty?e.boostTicks+e.penaltyTicks-elapsed-1:e.boostTicks-elapsed-1;
      return {stats:penalty?e.penalty:e.boost,phase:penalty?'penalty':'boost',durationTicks,remainingTicks};
    }
    default: return null;
  }
}
const window=(e,at,tick)=>({stats:e.stats,durationTicks:e.durationTicks,remainingTicks:at.until-tick-1});
function refresh(at,tick,e) {
  at.from=tick+1;
  at.until=at.from+e.durationTicks;
}

export function commitCatalog30Effect(e,at,car,race,tick,row,projected,ownPasses,receivedPasses,settledRank) {
  const s=car.session, st=at.special, credited=s.lap===row.lap+1&&s.lapTimes.length===s.lap&&s.recoveries===row.recoveries;
  if(projected?.stats){
    at.activeTick=tick;
    at.dPresentation={durationTicks:projected.durationTicks,remainingTicks:projected.remainingTicks,phase:projected.phase};
  }
  if(projected?.legendary){
    // These are marginal bp on this committed physics step, not the new
    // stack being earned at its end. Damage is a separate later multiplier.
    const used=row.motion?.moved&&row.recoveries===s.recoveries;
    st.nominalBp=used?projected.stats:null;
    st.actualBp=used?projected.actualBp:null;
  }
  switch(e.mechanic){
    case 'phoenix':
      st.rank=projected?.rank??null;
      break;
    case 'turbine': {
      // A brake input is only a service brake on the forward branch of
      // stepCar. Hold frames reuse session.held. This also covers grass;
      // reverse, engine drag and car/wall impulses are not brake commands.
      // Clearing on this committed input is immediate: the brake branch
      // does not use vmax to calculate acceleration in stepCar.
      const brake=!!row.motion?.moved&&s.held.brake>0&&projected?.forward>FORWARD_STOP_SPEED;
      const endSpeed=speedOf(s.car);
      if(brake||projected?.speed<e.resetMps||endSpeed<e.resetMps||row.recoveries!==s.recoveries){
        st.stacks=0;st.chargeTicks=0;
        st.actualBp=null;st.nominalBp=null;
      }else if(row.motion?.moved&&!row.motion.touched&&!row.motion.wall&&!row.ghost&&!car.ghost&&
          projected?.speed>=e.gainMps&&endSpeed>=e.gainMps&&st.stacks<e.maxStacks){
        if(++st.chargeTicks===e.ticksPerStack){st.chargeTicks=0;st.stacks++;}
      }
      break;
    }
    case 'slip-pass': {
      const target=projected?.target;
      const post=target&&race.overtakes.tick===tick?sameLapProof(race.overtakes.prev,car.id,target,row.lap):null;
      if(post&&st.target===target&&st.chaseTicks>=e.chaseTicks) {
        st.qualified[tick%span]={target,lap:row.lap+1,tick};
      }
      for(const p of ownPasses??[]){
        const q=st.qualified[p.passTick%span];
        if(q?.tick===p.passTick&&q.target===p.passedId&&q.lap===p.lap)refresh(at,tick,e);
      }
      const gap=post?post.b.progress-post.a.progress:0;
      const valid=post&&gap>0&&gap<=e.range;
      st.chaseTicks=valid?Math.min(e.chaseTicks,st.target===target?st.chaseTicks+1:1):0;
      st.target=valid?target:null;
      break;
    }
    case 'counter-pass':
      for(const p of receivedPasses??[]){
        if(st.used.get(p.passerId)===p.lap)continue;
        st.used.set(p.passerId,p.lap);
        refresh(at,tick,e);
      }
      break;
    case 'lead-lap':
      if(!st.won&&credited&&s.lap<race.laps&&settledRank().index===0)st.won=true;
      break;
    case 'late-growth':
      if(credited)at.steps=Math.min(at.steps+1,Math.ceil(e.maxBp/st.perLap));
      break;
    case 'checkmate':
      if(credited&&s.lap===e.gateLap&&race.laps===e.gateLap+1){
        const {rows,index}=settledRank(), ahead=race.byId[rows[index-1]?.id];
        if(ahead?.session.lap!==e.gateLap)return;
        const gap=s.lapStart-ahead.session.lapStart;
        st.gapSeconds=gap;
        st.qualified=gap>=-EPS&&gap<=e.seconds+EPS;
      }
      break;
  }
}

export function catalog30Progress(e,at,tick) {
  const now=at.activeTick===tick?at.dPresentation:null, st=at.special;
  return {
    active:!!now,remainingTicks:now?.remainingTicks??Math.max(0,at.until-Math.max(at.from,tick+1)),
    ...(now?.durationTicks?{durationTicks:now.durationTicks}:{}),
    ...(now?.phase?{phase:now.phase}:{}),
    ...(['phoenix','turbine'].includes(e.mechanic)?{
      nominalBp:{vmax:0,engineAccel:0,...st.nominalBp},actualBp:{vmax:0,engineAccel:0,...st.actualBp},
      active:Object.values(st.actualBp??{}).some(x=>x!==0),
    }:{}),
    ...(e.mechanic==='phoenix'?{rank:st.rank}:{}),
    ...(e.mechanic==='turbine'?{stacks:st.stacks,maxStacks:e.maxStacks,chargeTicks:st.chargeTicks,ticksPerStack:e.ticksPerStack}:{}),
    ...(e.mechanic==='late-growth'?{growthBp:Math.min(e.maxBp,st.perLap*at.steps),maxBp:e.maxBp}:{}),
    ...(e.mechanic==='slip-pass'?{chaseTicks:st.chaseTicks}:{}),
    ...(e.mechanic==='checkmate'&&st.gapSeconds!==null?{gapSeconds:st.gapSeconds,qualified:st.qualified}:{}),
  };
}
