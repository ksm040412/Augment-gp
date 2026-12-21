// Optional race-local 60 Hz experiment, not an augmentation, repair or pit system.
// No wall-clock time, RNG draws from the race, filesystem or DOM access here.
import { createRng, nextFloat, streamSeed } from './rng.js';
import { teamOf } from './teams.js';

export const TIRE_VERSION = 1;
export const TIRE_COMPOUNDS = Object.freeze(['soft', 'medium', 'hard']);
export const isCompound = value => TIRE_COMPOUNDS.includes(value);
const spec = (freshGrip, freshBrake, wornGrip, wornBrake, wearPerLap) =>
  Object.freeze({ freshGrip, freshBrake, wornGrip, wornBrake, wearPerLap });
const soft = spec(8, 4, -6, -3, 12);
const medium = spec(3, 2, -2, -1, 10);
const hard = spec(0, 0, -0.7, -0.4, 7);
const balancedMedium = spec(3, 2, -3.5, -2, 10);
const withWear = (s, wearPerLap) => Object.freeze({...s, wearPerLap});
export const TIRE_PROFILES = Object.freeze({
  draft: Object.freeze({ soft, medium, hard: spec(-2, -1, -2.7, -1.4, 7) }),
  // Hard trades launch speed in corners for late consistency; no hidden engine bonus.
  // Profiles are immutable keys in replay setup. Never retune an existing key.
  balanced: Object.freeze({ soft, medium: balancedMedium, hard }),
  'wear-b': Object.freeze({ soft: withWear(soft, 11), medium: withWear(balancedMedium, 8.5), hard }),
  'wear-c': Object.freeze({ soft: withWear(soft, 11.5), medium: withWear(balancedMedium, 9), hard }),
});
export const hasTireProfile = profile => typeof profile==='string'&&Object.hasOwn(TIRE_PROFILES,profile);
export function tireSpec(compound, profile = 'balanced') {
  if (!hasTireProfile(profile) || !isCompound(compound))
    throw new RangeError('Unknown tire compound/profile');
  return TIRE_PROFILES[profile][compound];
}
const clamp01 = x => Math.max(0, Math.min(1, x));
const states = new WeakMap();
export const tireState = race => states.get(race);
const rowOf = (race, id) => states.get(race)?.byId[id];

// Curvature is 1/m. Length weighting makes this insensitive to track sample count.
// Independently mixed per vehicle; NO player information, finishing order or card RNG.
function courseLoad(track) {
  let turns = 0;
  for (let i = 0; i < track.count; ++i)
    turns += Math.min(0.06, Math.abs(track.curvature[i])) * (track.cum[i+1] - track.cum[i]);
  return clamp01(turns / track.length / 0.018);
}
function chooseAi(race, id, seed, round, load) {
  const team = teamOf(id), rng = createRng(streamSeed(seed, 'ag07-tires-v1:' + race.seed + ':' + round + ':' + race.track.name + ':' + id));
  const softWeight = 1 + (team?.style === 'attack' ? .50 : 0) + (team?.tier === 'low' ? .15 : 0) + .20 * (1-load);
  const mediumWeight = 1 + (team?.style === 'balanced' ? .35 : 0);
  const hardWeight = .75 + .65 * load + (team?.style === 'reserved' ? .55 : 0);
  const u = nextFloat(rng) * (softWeight + mediumWeight + hardWeight);
  return u < softWeight ? 'soft' : u < softWeight + mediumWeight ? 'medium' : 'hard';
}
export function enableTires(race, { playerCompound, compound, profile = 'balanced', seasonSeed = race.seed, round = 1 } = {}) {
  const chosen = playerCompound ?? compound;
  if (!isCompound(chosen) || (compound!==undefined && compound!==chosen) || !hasTireProfile(profile) ||
      !Number.isInteger(seasonSeed) || seasonSeed<0 || seasonSeed>0xffffffff || !Number.isInteger(round) || round<1 || round>10 ||
      race.tick!==0 || states.has(race)) throw new RangeError('Tires require one valid pre-start selection');
  const load = courseLoad(race.track), byId = Object.create(null);
  for (const car of race.cars) {
    const tire = car.isPlayer ? chosen : chooseAi(race,car.id,seasonSeed,round,load);
    const s = tireSpec(tire,profile);
    byId[car.id] = { compound:tire, spec:s, wear:0, distanceM:0, loadDistanceM:0, lateralDistanceM:0, brakeDistanceM:0, lapLength:race.track.length,
      gripBp:s.freshGrip*100, brakeBp:s.freshBrake*100, params:null, paramsBase:null, lastGrip:null, lastBrake:null };
  }
  states.set(race, {profile, byId});
}

// motion is committed by the integrator, before wall depenetration, any other
// cars' impulses, checkpoint snaps and recovery. Only driven FORWARD motion on
// the local course tangent counts. Spin, grass and real ghosted driving don't
// get a free distance exemption. No separate wear surcharge for a collision.
export function recordTireTravel(row, metres, lateralAccel, brakeAccel, base) {
  if (!(metres > 0)) return;
  const lat = clamp01((lateralAccel/base.grip-.55)/.45);
  const brake = clamp01((brakeAccel/base.brakeDecel-.65)/.35);
  row.distanceM += metres;
  row.loadDistanceM += metres * (.35*lat*lat + .18*brake*brake);
  row.lateralDistanceM += metres * (.35*lat*lat);
  row.brakeDistanceM += metres * (.18*brake*brake);
  row.wear = Math.min(100, row.spec.wearPerLap * (row.distanceM+row.loadDistanceM)/row.lapLength);
  const w = row.wear/100, t = w*w*(3-2*w); // continuous endpoints; std. stat resolution 1 bp = .01%
  row.gripBp = Math.round(100*(row.spec.freshGrip + (row.spec.wornGrip-row.spec.freshGrip)*t));
  row.brakeBp = Math.round(100*(row.spec.freshBrake + (row.spec.wornBrake-row.spec.freshBrake)*t));
}

// Only for a car with NO augment row. When augmented, insert both contributions
// into the existing basis-point totals BEFORE the single canonical clamp.
export function unaugmentedTireParams(row, base) {
  if (!row || (!row.gripBp && !row.brakeBp)) return base;
  if (row.paramsBase === base && row.lastGrip === row.gripBp && row.lastBrake === row.brakeBp) return row.params;
  row.paramsBase = base; row.lastGrip = row.gripBp; row.lastBrake = row.brakeBp;
  return row.params = Object.freeze({...base, grip:base.grip*(1+row.gripBp/1e4), brakeDecel:base.brakeDecel*(1+row.brakeBp/1e4)});
}
export function tireView(race, carId) {
  const row = rowOf(race,carId);
  if (!row) return null;
  return {compound:row.compound,profile:states.get(race).profile,remaining:100-row.wear,wear:row.wear,
    gripPct:row.gripBp/100,brakePct:row.brakeBp/100,distanceM:row.distanceM,loadDistanceM:row.loadDistanceM,
    lateralDistanceM:row.lateralDistanceM,brakeDistanceM:row.brakeDistanceM};
}
// Replay digest / archive, not a mutable way to replace tires during a race.
export function tireSnapshot(race) {
  const st=states.get(race);
  if (!st) return null;
  const byId={};
  for (const id of Object.keys(st.byId).sort()) {
    const {compound,wear,distanceM,loadDistanceM}=st.byId[id];
    byId[id]={compound,wear,distanceM,loadDistanceM};
  }
  return {version:TIRE_VERSION,profile:st.profile,byId};
}
