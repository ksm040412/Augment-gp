// Single-player sporting information only. All distances are signed arc metres
// between vehicle centres. Never an official pass, penalty, impulse or score.
import {deltaS} from './track.js';
import {validProgress} from './race.js';

export const BLUE_FLAGS_VERSION = 1;
export const BLUE = Object.freeze({
  reach:50, urgent:20, releaseBehind:56, releaseAhead:9, closing:0.15,
  urgencyRelease:23, noClosingTicks:45, retreat:2.5, maxProgressMismatch:2,
});

// progress = official checkpoint-validated total. ds = actual local track separation.
// Across S/F a normal duel differs by ~ds, not by L+ds; across a hairpin the
// wrapped arc, not world-space proximity, decides whether these are neighbours.
export function lapRelation(length, progress, otherProgress, ds, closing) {
  const diff = otherProgress - progress - ds;
  const turns = Math.round(diff / length);
  if (Math.abs(diff - turns * length) > BLUE.maxProgressMismatch) return 'unverified';
  if (!turns) return 'racing';
  if (turns < 0) return 'lap-advantage';
  if (ds <= 0) return closing > BLUE.closing ? 'approach' : 'separating';
  return closing < -BLUE.closing ? 'unlapping' : 'passed';
}

function eligible(c) {
  const s = c.session;
  // A stationary (even not-yet-launched) backmarker is real traffic. Recovery,
  // reverse, off-track, being pushed through a gate, or a wrong-facing car isn't.
  return !c.finished && !c.ghost && !c.spin?.active && !s.locked &&
    s.surface === 'asphalt' && !(s.pushAhead > 0) && s.recoveries === c.seenRecoveries &&
    Math.cos(s.car.heading - s.track.heading[s.index]) > 0.55;
}

export function installBlueFlags(race) {
  if (race.blueFlags) return race.blueFlags;
  const n = race.cars.length, track = race.track, L = track.length;
  const ids = new Map(race.cars.map((c,i) => [c.id,i]));
  // Reused per tick; the HUD/driver read views only until the next physics step.
  const pairs = Array.from({length:n*n}, () => ({on:false,urgent:false,closingTick:0,closest:Infinity}));
  const views = Array.from({length:n}, () => ({id:null,phase:null,direction:'center',urgent:false,count:0,distanceBehindM:0,lateral:0,closing:0}));
  const progress = new Float64Array(n), speed = new Float64Array(n), ok = new Uint8Array(n);
  const api = Object.freeze({
    version: BLUE_FLAGS_VERSION,
    get(id) { const v = views[ids.get(id)]; return v?.id ? v : null; },
    update(){
      for (let i=0;i<n;i++) {
        const c=race.cars[i], s=c.session, car=s.car;
        speed[i]=car.vx*track.tx[s.index]+car.vy*track.ty[s.index];
        ok[i]=eligible(c) && speed[i] >= -0.15;
        progress[i]=validProgress(race,c);
      }
      for (let i=0;i<n;i++) {
        const me=race.cars[i].session, v=views[i], prior=v.id, previousSide=v.direction;
        v.id=null; v.count=0;
        let best=Infinity;
        for (let j=0;j<n;j++) {
          const p=pairs[i*n+j], car=race.cars[j], o=car.session;
          if (i===j || !ok[i] || !ok[j] || speed[j]<1 || progress[j]-progress[i]<L-BLUE.releaseBehind-BLUE.maxProgressMismatch) {
            p.on=false; p.urgent=false; continue;
          }
          const ds=deltaS(track,me.s,o.s), closing=speed[j]-speed[i];
          const relation=lapRelation(L,progress[i],progress[j],ds,closing);
          const rear=ds<=0, approach=relation==='approach';
          if (approach) p.closingTick=race.tick;
          // Once caught in traffic both cars may match speed for many seconds.
          // Tiny alternating throttle inputs don't signal the end of a pass.
          if (!p.on) p.closest=-ds;
          const withinPack=-ds<=p.closest+BLUE.retreat;
          p.closest=Math.min(p.closest,-ds);
          const active = p.on ?
            ds>=-BLUE.releaseBehind && ds<BLUE.releaseAhead &&
              (approach || relation==='separating' && (withinPack || race.tick-p.closingTick<=BLUE.noClosingTicks) ||
               relation==='passed' || relation==='unlapping' && closing>=-0.75) :
            approach && ds>=-BLUE.reach;
          p.on=active;
          if (!active) {p.urgent=false;continue;}
          p.urgent=ds>=-(p.urgent?BLUE.urgencyRelease:BLUE.urgent);
          v.count++;
          // Prioritise a closing car over a completed pass. Within the same
          // urgency band retain the target unless another arrives materially sooner.
          const cost=(rear ? 0 : 200) + (p.urgent ? 0:64) + Math.abs(ds) -
            Math.min(8,Math.max(0,closing)*1.2) - (car.id===prior?4:0);
          if(cost>=best)continue;
          best=cost; v.id=car.id; v.distanceBehindM=-ds; v.closing=closing; v.lateral=o.lateral;
          // Side as seen from this driver's seat. Track lateral is for the AI's
          // lane plan, not for a behind-left/right HUD on a sweeping bend.
          const dx=o.car.x-me.car.x,dy=o.car.y-me.car.y;
          const side=dy*Math.cos(me.car.heading)-dx*Math.sin(me.car.heading);
          const keep=car.id===prior?previousSide:'center';
          v.direction=side < (keep==='left'?-.48:-.85) ? 'left' :
            side > (keep==='right'?.48:.85) ? 'right' : 'center';
          v.urgent=p.urgent; v.phase=rear?'approach':'passing';
        }
      }
    },
  });
  race.blueFlags=api;
  return api;
}
