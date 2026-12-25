// Only explicitly installed candidate-catalog data is allowed into these handlers.
import { deltaS } from './track.js';
import { DT } from './params.js';

const timed = (at,tick) => at.from <= tick && tick < at.until;
const physical = (row,s) => row.motion?.moved && !row.motion.touched && !row.motion.wall
  && row.recoveries === s.recoveries;

export function initTrialState(effect, session, openingTick, zones, lap=session.lap+1) {
  switch(effect.mechanic) {
    case 'launch': return {openingTick};
    case 'all-in': return {penalty:effect.penalties[lap]};
    case 'clean-lap': return {covered:!session.started || session.time-session.lapStart <= DT+1e-8, dirty:session.surface==='grass'};
    case 'perfectionist': return {dirty:session.surface==='grass'};
    case 'power-bank': return {zones, chargeMps:0, armed:false, episode:null, used:new Map()};
    case 'chase': return {endedTarget:null};
    default: return {};
  }
}

function adjacent(race,car,rank,direction,range) {
  const targetId=rank.rows[rank.index+direction]?.id;
  const target=race.byId[targetId];
  const a=car.session, b=target?.session;
  if (!b || !a.started || !b.started || car.ghost || target.ghost || target.finished || a.lap!==b.lap) return null;
  const gap=deltaS(race.track,a.s,b.s)*-direction;
  return gap>0 && gap<=range ? target.id : null;
}

export const needsTrialRank = mechanic => ['underdog','rear-pressure','chase','grid-hold'].includes(mechanic);
export const needsTrialMotion = mechanic => ['grass-kit','clean-lap','power-bank','perfectionist'].includes(mechanic);

export function projectTrialEffect(effect,at,car,race,tick,rank) {
  const {mechanic}=effect, st=at.special, lap=car.session.lap+1;
  switch(mechanic) {
    case 'launch': return {stat:lap===1 && tick>=st.openingTick && tick<st.openingTick+effect.durationTicks
      ? {engineAccel:effect.engineAccel} : null};
    case 'lap-window': return {stat:timed(at,tick)?effect.stats:null};
    case 'grass-kit': return {drag:effect.offTrackDragScale,stat:timed(at,tick)?{engineAccel:effect.engineAccel}:null};
    case 'underdog': return {stat:{vmax:Math.min(effect.maxBp,rank.index*effect.perPlace)}};
    case 'grid-hold': return {stat:car.session.started&&rank.index<effect.holdPlace?effect.stats:null};
    case 'clean-lap': return {stat:{vmax:at.steps*effect.perLap}};
    case 'lap-table': return {stat:effect.table[lap]};
    case 'rear-pressure': return {stat:adjacent(race,car,rank,1,effect.range)?{brakeDecel:effect.brakeDecel,grip:effect.grip}:null};
    case 'chase': {
      const target=adjacent(race,car,rank,-1,effect.range);
      return {target,stat:target && target!==st.endedTarget ? {engineAccel:effect.engineAccel,vmax:effect.vmax}:null};
    }
    case 'power-bank': return {stat:timed(at,tick)?{engineAccel:effect.engineAccel,vmax:effect.vmax}:null};
    case 'all-in': return {stat:lap<=effect.throughLap ? {engineAccel:st.penalty} : effect.rewards[lap]};
    case 'perfectionist': return {stat:st.dirty ? effect.failed : effect.active};
    default: return {};
  }
}

function refresh(at,tick,duration) {
  at.from=tick+1;
  at.until=at.from+duration;
}

function chargePower(effect,at,row,car,race,tick) {
  const st=at.special,s=car.session, motion=row.motion;
  if (timed(at,tick)) return;
  const target=effect.chargeMps*(row.synergy?.overcharge?0.8:1);
  // A new recipe can lower the target below existing charge; no charge is lost.
  if(row.synergy?.overcharge&&st.chargeMps>=target-1e-9)st.armed=true;
  const normal=physical(row,s) && row.started && row.surface==='asphalt' && motion.surface==='asphalt'
    && s.surface==='asphalt' && !row.ghost && !car.ghost && !row.spinning && !car.spin.active
    && s.lap===row.lap && deltaS(race.track,row.s,motion.s)>0;
  const zone=normal && st.zones.find(z=>row.s>=z.brakeStart && row.s<z.brakeEnd);
  if (!st.armed && zone && motion.serviceBrake>0) {
    const same=st.episode?.id===zone.id && st.episode?.lap===row.lap;
    if (same || st.used.get(zone.id)!==row.lap) {
      st.used.set(zone.id,row.lap);
      st.episode={id:zone.id,lap:row.lap};
      st.chargeMps+=motion.serviceBrake;
      if (st.chargeMps>=target-1e-9) st.armed=true;
    } else {
      st.episode=null;
    }
  } else {
    st.episode=null;
  }
  if (!normal || !st.armed) return;
  // Corrected/teleported position is not an exit. Require a forward physical crossing of the designated line.
  const moved=deltaS(race.track,row.s,motion.s);
  if (st.zones.some(z=>{const gap=deltaS(race.track,row.s,z.exitS);return gap>0&&gap<=moved;})) {
    refresh(at,tick,effect.durationTicks);
    st.chargeMps=0;
    st.armed=false;
    st.episode=null;
  }
}

export function commitTrialEffect(effect,at,car,race,tick,row,ownPasses) {
  const s=car.session, st=at.special, motion=row.motion;
  const crossed=s.lap!==row.lap || (!row.started && s.started);
  const grass=row.surface==='grass' || motion?.surface==='grass' || s.surface==='grass';
  switch(effect.mechanic) {
    case 'lap-window':
      // First S/F credit is on logical lap 1 and must not restart the GO window.
      if(s.lap===row.lap+1&&s.lapTimes.length===s.lap&&s.recoveries===row.recoveries)refresh(at,tick,effect.durationTicks);
      break;
    case 'launch':
      if (s.lap>0) at.until=Math.min(at.until,tick+1);
      break;
    case 'grass-kit':
      if(row.surface==='grass' && motion?.surface==='asphalt' && s.surface==='asphalt' && physical(row,s)
          && !row.ghost && !car.ghost) refresh(at,tick,effect.durationTicks);
      break;
    case 'clean-lap':
      if (s.lap>row.lap && st.covered && !st.dirty && !grass) at.steps=Math.min(effect.maxSteps,at.steps+1);
      if(crossed) {st.dirty=s.surface==='grass';st.covered=true;}
      else if(grass) st.dirty=true;
      break;
    case 'chase':
      if (st.endedTarget!==row.chaseTarget) st.endedTarget=null;
      if(ownPasses?.length) st.endedTarget=ownPasses.at(-1).passedId;
      break;
    case 'power-bank': chargePower(effect,at,row,car,race,tick); break;
    case 'perfectionist':
      if(crossed) st.dirty=s.surface==='grass';
      else if(grass || motion?.wall) st.dirty=true;
      break;
  }
}
