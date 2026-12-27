// Optional AG07 recovery trial. Authoritative race state only; no wall clock, UI or RNG.
import { damageEnabled, damageOf, repairableDamage, predictDamageReduction, reduceDamage,
  serializeDamage, restoreDamage, archivedDamage, damageRuleIdentity, DAMAGE_PARTS } from './damage.js';
import { formatOf, isSelectionLap } from './race-format.js';
import { repairBudgetOf, repairTradeReceiptsOf } from './repair-budget.js';

const states = new WeakMap();
// 긴급 수리는 경기 중 증강 선택 랩에서만 쓴다 (출발 전 제외). 랩과 처음 리롤 수는 경기 길이가 정한다
const emergencyLap = (race, lap) => lap > 1 && isSelectionLap(race.laps, lap);
const MODES = ['auto', 'emergency', 'both'];
const initial = () => ({ meters: 0, frontier: null, emergencyLaps: [], history: Object.freeze([]), lastReset: null });
const rowOf = (s, id) => s?.byId.get(id);
const isLive = (race, id) => race.byId[id] && !race.byId[id].finished;
const record = (x) => x !== null && typeof x === 'object' &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const validAmount = (n) => Number.isFinite(n) && n >= 0 && n <= 100;
const count = (n) => Number.isInteger(n) && n >= 0 && n <= 4;
const policyKeys = ['fraction', 'autoAmount', 'emergencyAmount', 'wallThreshold'];
const VERSION = 1;
const EPS = 1e-7;

export function enableDamageRecovery(race, { mode, trackLength, balance = {} } = {}) {
  if (!damageEnabled(race) || race.tick !== 0 || !MODES.includes(mode) || states.has(race) ||
    !Number.isFinite(trackLength) || trackLength <= 0) return false;
  const { fraction = 0.5, autoAmount = 5, emergencyAmount = 30, wallThreshold = null } = balance;
  if (!Number.isFinite(fraction) || fraction <= 0 || fraction > 1 ||
      !validAmount(autoAmount) || !autoAmount || !validAmount(emergencyAmount) || !emergencyAmount ||
      (wallThreshold !== null && (!Number.isFinite(wallThreshold) || wallThreshold <= 0))) return false;
  const raceKey = JSON.stringify([race.seed, race.laps, race.track.name, race.cars.map(c=>c.id), damageRuleIdentity(race)]);
  states.set(race, { mode, raceKey, trackLength, threshold: trackLength * fraction,
    policy: Object.freeze({ fraction, autoAmount, emergencyAmount, wallThreshold }),
    byId: new Map(race.cars.map(({ id }) => [id, initial()])) });
  return true;
}
export const readRepairMode = (race) => states.get(race)?.mode ?? 'off';
export function repairWallResetThreshold(race) { return states.get(race)?.policy.wallThreshold ?? null; }
export function advanceRepairFrontier(race, id, absoluteCourseMeters) {
  const s = states.get(race), row = rowOf(s, id);
  if (!row || s.archive || !Number.isFinite(absoluteCourseMeters)) return null;
  const prev = row.frontier;
  if (prev === null || absoluteCourseMeters > prev) row.frontier = absoluteCourseMeters;
  return prev;
}
export function hasRepairDamage(race, id) { return Boolean(repairableDamage(race, id)); }
function note(row, event) {
  row.history = Object.freeze([...row.history, Object.freeze(event)]);
}
export function readRepair(race, id) {
  const s = states.get(race), row = rowOf(s, id);
  if (!row) return null;
  const target = repairableDamage(race, id);
  const auto = s.mode !== 'emergency';
  return {
    target, parts: damageOf(race, id)?.parts, auto,
    meters: row.meters, remainingMeters: auto ? Math.max(0, s.threshold - row.meters) : null,
    fraction: auto ? Math.min(1, row.meters / s.threshold) : 0,
    emergencyUses: row.emergencyLaps.length, emergencyLaps: [...row.emergencyLaps],
    history: row.history, lastReset: row.lastReset,
  };
}
export function resetRepairProgress(race, id, reason) {
  const s = states.get(race), row = rowOf(s, id);
  if (!row || s.mode === 'emergency' || s.archive || !isLive(race, id) || !row.meters) return false;
  if (!['responsible-rear', 'severe-wall'].includes(reason)) return false;
  const event = { type: 'reset', tick: race.tick, reason, meters: row.meters };
  row.meters = 0;
  row.lastReset = Object.freeze(event);
  note(row, event);
  return true;
}
export function creditRepairDistance(race, id, meters) {
  const s = states.get(race), row = rowOf(s, id);
  if (!row || s.mode === 'emergency' || s.archive || !isLive(race, id) ||
    !Number.isFinite(meters) || meters <= 0 || meters > s.trackLength) return false;
  if (!hasRepairDamage(race, id)) { row.meters = 0; return false; }
  row.meters += meters;
  while (row.meters + EPS >= s.threshold) {
    const repair = reduceDamage(race, id, s.policy.autoAmount);
    if (!repair) { row.meters = 0; break; }
    row.meters = Math.max(0, row.meters - s.threshold);
    const { part, before, after } = repair;
    note(row, { type: 'auto', tick: race.tick, part, before, after });
    if (!hasRepairDamage(race, id)) { row.meters = 0; break; }
  }
  return true;
}
export function previewEmergency(race, id, lap) {
  const s = states.get(race), row = rowOf(s, id);
  if (!row || s.archive || s.mode === 'auto' || !isLive(race, id)) return null;
  const target = predictDamageReduction(race, id, s.policy.emergencyAmount);
  if (!target || target.before === target.after) return null;
  const remainingUses = 2 - row.emergencyLaps.length;
  const reason = !emergencyLap(race, lap) ? 'lap' :
    row.emergencyLaps.includes(lap) ? 'used-this-step' : !remainingUses ? 'limit' : undefined;
  return { ...target, remainingUses, progress: row.meters / s.threshold, reason };
}
// Called only by the selection transaction, after staging and validating its budget checkout.
export function commitEmergency(race, id, lap, receipt) {
  const p = previewEmergency(race, id, lap);
  if (!p || p.reason || !receipt || receipt.part !== p.part || receipt.before !== p.before ||
    receipt.after !== p.after || lap !== receipt.lap || receipt.tick !== race.tick ||
    !validOffer(receipt.offerId) || !count(receipt.remainingRerollsBefore) ||
    receipt.remainingRerollsAfter !== receipt.remainingRerollsBefore - 1 || receipt.remainingRerollsAfter < 0) return false;
  const s = states.get(race), row = rowOf(s, id);
  if (!reduceDamage(race, id, s.policy.emergencyAmount)) return false;
  row.emergencyLaps.push(lap);
  note(row, { type: 'emergency', tick: receipt.tick, part: p.part, before: p.before, after: p.after,
    lap, offerId: receipt.offerId, remainingRerollsBefore: receipt.remainingRerollsBefore,
    remainingRerollsAfter: receipt.remainingRerollsAfter });
  if (!hasRepairDamage(race, id)) row.meters = 0;
  return true;
}
const validOffer = (x) => (Number.isSafeInteger(x) && x >= 0) || (typeof x === 'string' && x.length > 0 && x.length <= 128);

export function archivedRepair(race) { return states.get(race)?.archive ?? null; }
export function endRaceRepair(race) {
  const s = states.get(race);
  if (!s || s.archive || race.finishOrder.length + (race.retired?.length ?? 0) !== s.byId.size ||
    !race.cars.every(x => x.finished || race.retired?.includes(x.id))) return false;
  s.archive = Object.freeze(Object.fromEntries([...s.byId].map(([id, row]) => [
    id, Object.freeze({ meters: row.meters, emergencyUses: row.emergencyLaps.length,
      history: row.history, lastReset: row.lastReset }),
  ])));
  for (const id of s.byId.keys()) s.byId.set(id, initial());
  return true;
}

export function serializeRepair(race) {
  const s = states.get(race);
  if (!s || s.archive || archivedDamage(race)) return null;
  return { v: VERSION, mode: s.mode, raceKey: s.raceKey, trackLength: s.trackLength, policy: { ...s.policy }, tick: race.tick,
    damage: serializeDamage(race), cars: Object.fromEntries([...s.byId].map(([id, row]) => [
      id, { meters: row.meters, frontier: row.frontier, history: row.history.map(x => ({ ...x })),
        budget: repairBudgetOf(race, id) },
    ])) };
}
const jsonData = (value, depth = 0) => {
  if (depth > 12) return false;
  if (value === null || ['number','string','boolean'].includes(typeof value)) return true;
  if (!Array.isArray(value) && !record(value)) return false;
  for (const k of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (typeof k !== 'string' || !('value' in d) || !jsonData(d.value, depth + 1)) return false;
  }
  return true;
};
function validBudget(stored, live, laps, total) {
  if (!stored || !live) return stored === null && live === null && !laps.length;
  return record(stored) && ['remainingRerolls', 'cardReplacements', 'contractSpend'].every(
    k => count(stored[k]) && stored[k] === live[k]) &&
    live.remainingRerolls + live.cardReplacements + live.contractSpend + laps.length === total &&
    Array.isArray(stored.emergencyLaps) && Array.isArray(live.emergencyLaps) &&
    stored.emergencyLaps.length === laps.length && live.emergencyLaps.length === laps.length &&
    laps.every((n, i) => n === stored.emergencyLaps[i] && n === live.emergencyLaps[i]);
}
// Race/offer clock and selector must already be at the matching checkpoint. Do not
// rewind history while leaving the budget spent or re-open a consumed offer.
export function restoreRepair(race, data) {
  const s = states.get(race);
  if (!s || s.archive || archivedDamage(race) || !record(data) || !jsonData(data) ||
      data.v !== VERSION || data.tick !== race.tick || data.mode !== s.mode ||
      data.raceKey !== s.raceKey || data.trackLength !== s.trackLength || !record(data.policy) ||
      policyKeys.some(k => data.policy[k] !== s.policy[k]) || !record(data.cars) ||
      Object.keys(data.cars).length !== s.byId.size || !record(data.damage?.cars)) return false;
  const staged = new Map();
  for (const id of s.byId.keys()) {
    const src = Object.hasOwn(data.cars, id) && data.cars[id], parts = data.damage.cars[id];
    if (!record(src) || !record(parts) || !Number.isFinite(src.meters) || src.meters < 0 ||
        src.meters >= s.threshold ||
        (src.frontier !== null && (!Number.isFinite(src.frontier) ||
          src.frontier < -s.trackLength || src.frontier > (race.laps + 1) * s.trackLength)) || !Array.isArray(src.history) || src.history.length > 4096 ||
        (src.meters > 0 && (s.mode === 'emergency' || !DAMAGE_PARTS.some(p => parts[p] > 0)))) return false;
    const row = initial(), history = [], offers = new Set();
    const proof = repairTradeReceiptsOf(race, id) ?? [];
    let prevTick = -1, balanceAfter = formatOf(race.laps).rerolls;
    for (const e of src.history) {
      if (!record(e) || !Number.isSafeInteger(e.tick) || e.tick < 0 || e.tick < prevTick || e.tick > data.tick) return false;
      prevTick = e.tick;
      if (e.type === 'reset') {
        if (s.mode === 'emergency' || !['responsible-rear','severe-wall'].includes(e.reason) ||
          !Number.isFinite(e.meters) || e.meters <= 0 || e.meters >= s.threshold) return false;
        row.lastReset = Object.freeze({ type: e.type, tick: e.tick, reason: e.reason, meters: e.meters });
        history.push(row.lastReset);
        continue;
      }
      if (!DAMAGE_PARTS.includes(e.part) || !validAmount(e.before) || !validAmount(e.after) || e.before <= e.after) return false;
      const entry = { type: e.type, tick: e.tick, part: e.part, before: e.before, after: e.after };
      if (e.type === 'auto') {
        if (s.mode === 'emergency' || Math.abs(e.after - Math.min(e.before, Math.round(Math.max(0,e.before - s.policy.autoAmount)*10)/10)) > EPS) return false;
      } else if (e.type === 'emergency') {
        if (s.mode === 'auto' || !emergencyLap(race, e.lap) || row.emergencyLaps.length >= 2 ||
          e.lap <= (row.emergencyLaps.at(-1) ?? 0) || !validOffer(e.offerId) || offers.has(e.offerId) ||
          !count(e.remainingRerollsBefore) || e.remainingRerollsBefore > balanceAfter ||
          e.remainingRerollsAfter !== e.remainingRerollsBefore - 1 || e.remainingRerollsAfter < 0 ||
          Math.abs(e.after - Math.min(e.before, Math.round(Math.max(0,e.before - s.policy.emergencyAmount)*10)/10)) > EPS) return false;
        const verified = proof[row.emergencyLaps.length];
        if (!verified || verified.carId !== id ||
          ['lap','offerId','tick','part','before','after','remainingRerollsBefore','remainingRerollsAfter']
            .some(k => e[k] !== verified[k])) return false;
        row.emergencyLaps.push(e.lap); offers.add(e.offerId); balanceAfter = e.remainingRerollsAfter;
        Object.assign(entry, { lap: e.lap, offerId: e.offerId, remainingRerollsBefore: e.remainingRerollsBefore,
          remainingRerollsAfter: e.remainingRerollsAfter });
      } else return false;
      history.push(Object.freeze(entry));
    }
    if (proof.length !== row.emergencyLaps.length ||
      (src.budget && src.budget.remainingRerolls > balanceAfter) ||
      !validBudget(src.budget, repairBudgetOf(race, id), row.emergencyLaps, formatOf(race.laps).rerolls)) return false;
    row.meters = src.meters;
    row.frontier = src.frontier;
    row.history = Object.freeze(history);
    staged.set(id, row);
  }
  if (!restoreDamage(race, data.damage)) return false;
  s.byId = staged;
  return true;
}
