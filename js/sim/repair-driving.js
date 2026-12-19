// Clean-driving observer. No injected controls or racing time; only called from
// the fixed step, after driver frames have passed validation, before/after motion.
import { DT } from './params.js';
import { deltaS } from './track.js';
import { DAMAGE_TRIAL } from './damage.js';
import { readRepairMode, hasRepairDamage, advanceRepairFrontier, creditRepairDistance,
  resetRepairProgress, repairWallResetThreshold } from './damage-recovery.js';

function drivable(c) {
  const s = c.session, h = s.car.heading, t = s.track;
  return s.started && !c.finished && !c.ghost && !c.spin.active &&
    s.surface === 'asphalt' && !s.pushAhead && s.lastCp >= 0 &&
    s.car.vx * Math.cos(h) + s.car.vy * Math.sin(h) >= 0 &&
    Math.cos(h) * t.tx[s.index] + Math.sin(h) * t.ty[s.index] > 0;
}

export function observeRepairDriving(race, locked, officialProgress) {
  const mode = readRepairMode(race);
  if (locked || (mode !== 'auto' && mode !== 'both') || race.finishOrder.length === race.cars.length) return null;
  return {
    rows: race.cars.map(c => {
      const s = c.session;
      const progress = officialProgress(race, c);
      return { progress, damaged: hasRepairDamage(race, c.id), movable: drivable(c),
        recoveries: s.recoveries, x: s.car.x, y: s.car.y };
    }),
  };
}

// The ordinary pass observer may reject pushes. A persistent pushAhead inhibits
// credit until the official path catches up. Neither projected movement nor the
// official frontier alone is enough: the same valid forward metres must be in both.
export function settleRepairDriving(race, witness, motion, severeIds, officialProgress) {
  if (!witness) return;
  const wallLimit = repairWallResetThreshold(race);
  for (let i = 0; i < race.cars.length; i++) {
    const c = race.cars[i], s = c.session, prev = witness.rows[i];
    if (c.finished) continue;  // the finish tick cannot spend a reward after classification
    const progress = officialProgress(race, c);
    if (!Number.isFinite(progress) || progress < -race.track.length || progress > race.laps * race.track.length) continue;
    const last = advanceRepairFrontier(race, c.id, progress);
    // Always advance the watermark for excluded motion too. Recovering, entering
    // grass or reversing through a sector must never make it payable twice.
    const w = s.wallHit;
    const soloWall = Number.isFinite(wallLimit) && w?.tick === race.tick && w.vn >= wallLimit &&
      !c.ghost && !c.contact.active.length && !c.spin.active &&
      !(Number.isFinite(c.contact.last?.tick) && race.tick - c.contact.last.tick <= DAMAGE_TRIAL.chainTicks);
    if (severeIds?.has(c.id) || soloWall) {
      resetRepairProgress(race, c.id, soloWall ? 'severe-wall' : 'responsible-rear');
      continue; // responsibility wins over a potential same-tick threshold
    }
    const m = motion?.[i];
    if (!prev.movable || !prev.damaged || !drivable(c) || !m ||
        !(m.motion > 0) || s.recoveries !== prev.recoveries || s.wallHit) continue;
    const gap = deltaS(race.track, race.track.checkpoints[s.lastCp], race.track.checkpoints[s.nextCp]);
    if (s.dist - s.anchorDist >= gap) continue; // progress clamped by a missed checkpoint
    // A correction or teleport between step boundaries is not physical travel.
    const chord = Math.hypot(s.car.x - prev.x, s.car.y - prev.y);
    const velocityDist = DT * Math.hypot(s.car.vx, s.car.vy);
    if (chord <= 0 || chord > velocityDist + 0.15) continue;
    const metres = Math.min(m.motion, progress - Math.max(prev.progress, last ?? prev.progress));
    if (metres > 0) creditRepairDistance(race, c.id, metres);
  }
}
