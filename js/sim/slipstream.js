// Stage 6 standalone trial; all thresholds are proposals, not production balance.
// Physical track station (metres), not Euclidean proximity or race rank.
// Using arc centre spacing minus the official contact-box length gives the
// longitudinal bumper clearance for two track-aligned cars. It is NOT L02's gap.
import { CONTACT, boxesOverlap } from './contact.js';
import { deltaS } from './track.js';

export const SLIPSTREAM = Object.freeze({
  minimumSpeed: 120 / 3.6, near: 5, plateauEnd: 12, reach: 30,
  fullLateral: 1.5, outerLateral: 3, buildTicks: 30, fadeTicks: 42,
  maxCurvature: .0025, // smooth straight or very gentle arc, min radius 400 m
  headingCos: Math.cos(Math.PI / 9), // within 20 degrees of local forward tangent
});
const permitted = new Set([.10, .15, .20]);
const protectedRaces = new WeakSet();
const unit = x => Math.min(1, Math.max(0, x));
const ease = x => { const t=unit(x); return t*t*(3-2*t); };
const clearRow = row => {
  row.level=0; row.reduction=0; row.deltaAccel=0;
  row.targetId=null; row.sourceId=null; row.gap=null;
};

// Invalid flags fail closed. No extra mutable state or simulation work on OFF.
export function enableSlipstream(race, strength) {
  if (strength === 0 && !race.slipstream) return;
  if (race.tick !== 0 || protectedRaces.has(race) || race.slipstream || !permitted.has(strength))
    throw new RangeError('Invalid or protected slipstream trial');
  const byId = Object.create(null);
  for (const c of race.cars) { byId[c.id]={}; clearRow(byId[c.id]); }
  race.slipstream = { strength, byId };
}
// Seasons must use their existing fixed-input replay rules for the whole race,
// even if a caller holds a race reference immediately after enabling checkpoints.
export function protectCheckpointRace(race) {
  if (race.slipstream) throw new Error('Slipstream trial cannot use championship lap checkpoints');
  protectedRaces.add(race);
}

function normal(track,e,frame,launch) {
  const s=e.session, a=s.car;
  if (e.finished || !s.started || s.surface!=='asphalt' || s.pushAhead>0 ||
      e.ghost || e.spin?.active || e.contact?.active.length || frame?.recover ||
      launch?.active && launch.view(e.id)?.tick===null) return false;
  const i=s.index, tx=track.tx[i], ty=track.ty[i];
  if (Math.abs(track.curvature[i])>SLIPSTREAM.maxCurvature ||
      Math.cos(a.heading)*tx+Math.sin(a.heading)*ty < SLIPSTREAM.headingCos) return false;
  const forward=a.vx*Math.cos(a.heading)+a.vy*Math.sin(a.heading);
  return forward>=SLIPSTREAM.minimumSpeed && a.vx*tx+a.vy*ty>=SLIPSTREAM.minimumSpeed;
}

function gapTo(track,f,l) {
  const a=f.session,b=l.session;
  const arc=deltaS(track,a.s,b.s);
  // Do not use lapped traffic. Across the finish line lap+1 and the wrapped
  // physical gap agree, so a real adjacent opponent keeps its wake at the seam.
  if (Math.abs((b.lap-a.lap)*track.length+b.s-a.s-arc)>.001) return null;
  return arc-CONTACT.length;
}
function corridor(track,s0,s1) {
  let i=s0.index;
  // At most ~18 short official track segments. Also test the intermediate
  // segments, so two straight samples separated by a short kink do not qualify.
  for(let n=0;n<track.count;n++) {
    if (Math.abs(track.curvature[i])>SLIPSTREAM.maxCurvature) return false;
    if (i===s1.index) return true;
    i=(i+1)%track.count;
  }
  return false;
}

// All sources/recipients are sampled before ANY car moves. This pass changes
// wake rows only and never reads another row as a source of extra strength.
export function prepareSlipstream(race,frames,locked) {
  const state=race.slipstream, track=race.track, cars=race.cars;
  const eligible=cars.map((e,i)=>!locked && normal(track,e,frames[i],race.launchReaction));
  // A new or externally placed overlap can exist before the contact logger has
  // recorded it. Use both bodies' pre-tick footprints; suppress the whole
  // recipient (no alternate source) and the overlapping source this tick.
  const span2=CONTACT.length**2+CONTACT.width**2;
  for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){
    const c=cars[i],d=cars[j],a=c.session.car,b=d.session.car;
    if(c.finished||d.finished||c.ghost||d.ghost)continue; // non-solid entries don't occlude
    if((a.x-b.x)**2+(a.y-b.y)**2<=span2 && boxesOverlap(a,b))eligible[i]=eligible[j]=false;
  }
  for (let k=0;k<cars.length;k++) {
    const f=cars[k], s=f.session, row=state.byId[f.id];
    if (!eligible[k]) { clearRow(row); continue; }
    let target=null, gain=0, targetGap=null, priorSafe=false, nearLimit=1;
    for (let j=0;j<cars.length;j++) {
      if (j===k) continue;
      const l=cars[j], ls=l.session, lateral=Math.abs(ls.lateral-s.lateral);
      // A third car must not supply full wake through a close obstacle, even
      // if that obstacle is slower than the wake threshold or a lap down.
      // Full protection across the overlapping contact widths; blend out to 3m.
      const physicalGap=deltaS(track,s.s,ls.s)-CONTACT.length;
      if (!l.finished && !l.ghost && physicalGap > -CONTACT.length && physicalGap < SLIPSTREAM.near && lateral < SLIPSTREAM.outerLateral) {
        const close=ease(physicalGap/SLIPSTREAM.near);
        const covered=ease((SLIPSTREAM.outerLateral-lateral)/(SLIPSTREAM.outerLateral-CONTACT.width));
        nearLimit=Math.min(nearLimit, 1-covered*(1-close));
      }
      if (!eligible[j]) continue;
      const gap=gapTo(track,f,l);
      if (gap===null || gap<=0) continue;
      const along=(ls.car.x-s.car.x)*track.tx[s.index]+(ls.car.y-s.car.y)*track.ty[s.index];
      if (along<=CONTACT.length || Math.cos(s.car.heading-ls.car.heading)<SLIPSTREAM.headingCos) continue;
      // Geometric wake loss (lateral withdrawal or leaving range) fades; a
      // finished/ghost/reversed/passed/spun source never powers the follower.
      if (row.sourceId===l.id && gap>=SLIPSTREAM.reach) priorSafe=true;
      if (gap>=SLIPSTREAM.reach) continue;
      if (!corridor(track,s,ls)) continue;
      if (row.sourceId===l.id) priorSafe=true;
      if (lateral>=SLIPSTREAM.outerLateral) continue;
      const close=ease(gap/SLIPSTREAM.near);
      const score=close*ease((SLIPSTREAM.reach-gap)/(SLIPSTREAM.reach-SLIPSTREAM.plateauEnd))*
        ease((SLIPSTREAM.outerLateral-lateral)/(SLIPSTREAM.outerLateral-SLIPSTREAM.fullLateral));
      if (score>gain || score===gain && score>0 && (gap<targetGap || gap===targetGap && l.id<target)) {
        gain=score; target=l.id; targetGap=gap;
      }
    }
    if (!priorSafe) row.level=0; // cannot transfer a vanished source's residual to a new target
    const diff=gain-row.level;
    row.level=Math.min(nearLimit,Math.abs(diff)<1e-10?gain:
      diff>=0 ? Math.min(gain,row.level+1/SLIPSTREAM.buildTicks) :
                Math.max(gain,row.level-1/SLIPSTREAM.fadeTicks));
    if (row.level<1e-10) row.level=0;
    row.reduction=row.level*state.strength;
    row.targetId=target; row.sourceId=row.level>0?(target??row.sourceId):null;
    row.gap=targetGap; row.deltaAccel=0;
  }
}
