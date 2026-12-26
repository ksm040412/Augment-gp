// 경기 길이 10·7·4랩을 실제 8대 경기로 끝까지 달린다: 선택 랩·장수·리롤, 완주, 중간 저장 → 복구 → 같은 결과
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { validLapCheckpoint } from '../js/sim/lap-checkpoint.js';
import { RACE_FORMATS } from '../js/sim/race-format.js';
import { courseTrack } from '../tools/find-synergy-seeds.mjs';
import { enableSynergies, synergyRaceView } from '../js/sim/synergy-runtime.js';
import { enableDamage, damageTrialOptions, serializeDamage, applyDamage } from '../js/sim/damage.js';
import { enableDamageRecovery, serializeRepair, restoreRepair } from '../js/sim/damage-recovery.js';
import { augmentationView } from '../js/sim/augment.js';
import { opponentAugmentReport } from '../js/sim/opponent-augments.js';
import { createRaceFinish } from '../js/sim/race-results.js';
import { createAiDriver } from '../js/sim/ai.js';
import { carAhead, nearbyTraffic } from '../js/sim/contact.js';
import { raceView, goTickOf } from '../js/sim/race.js';
import { sessionView } from '../js/sim/session.js';
import { ag07LegendaryOverrides } from '../js/ui/ag07-race-options.js';

const track = courseTrack('harbor-ring'), RULES = ag07LegendaryOverrides(new URLSearchParams(), 'candidate', 'integrated');
function make(laps, onCheckpoint, hurt = 0) {
  const d = createRaceLoop(track, { seed: 59371, selectionSeed: 19, laps, selectAugments: true, selectOpponentAugments: true, catalog30: true, legendaryTrial: 'candidate', legendaryOverrides: RULES,
    evolution: true, extendedEvolution: true, enableSynergy: enableSynergies, startReaction: { seed: 59, difficulty: 'normal' } });
  enableDamage(d.race, damageTrialOptions('guard')); enableDamageRecovery(d.race, { mode: 'both', trackLength: track.length, balance: { autoAmount: 5 } });
  if (hurt) applyDamage(d.race, d.carId, 'frontWing', hurt);
  let at = 0; d.frame(0, true);
  return { d, saves: d.enableLapCheckpoints({ onCheckpoint, onError(e) { throw e; } }),
    step(input) { d.setInput(input); const t = d.race.tick; for (let i = 0; i < 3 && d.race.tick === t; i++) d.frame(at += 1000 / 60, true); assert.equal(d.race.tick, t + 1); } };
}
function pick(d) {
  const s = d.selection.snapshot(), o = s.offer; assert.ok(o, s.error);
  assert.ok(d.confirmSelection({ offerId: o.id, cardId: o.candidates[0], actionToken: s.actionToken }).ok);
  return o.lap;
}
const state = ({ race: r }) => JSON.parse(JSON.stringify([raceView(r), r.cars.map((c) => [c.id, augmentationView(r, c.id), synergyRaceView(r, c.id)]), r.aiRng.state,
  opponentAugmentReport(r).cars], (k, v) => (['raceId', 'offerId'].includes(k) ? undefined : v)));

for (const f of RACE_FORMATS) test(`${f.laps}랩 경기: 증강 ${f.cards}장, 완주, 중간 저장에서 이어도 끝까지 같은 결과`, async () => {
  const marks = {}, a = make(f.laps, (p, why) => { marks[p.lap + ':' + why] = p; }), { d } = a, me = d.race.byId[d.carId], ai = createAiDriver(d.carId, track, { pace: 1 }), log = [], laps = [];
  assert.equal(d.race.laps, f.laps); assert.equal(d.selection.snapshot().remainingRerolls, f.rerolls);
  while (!me.finished && d.race.tick < 40000) {
    if (d.selection.held) laps.push(pick(d));
    const r = d.race, tick = r.tick + 1, input = ai.next({ carId: me.id, tick, state: sessionView(me.session), lead: carAhead(r, me), traffic: nearbyTraffic(r, me) });
    log[tick] = tick <= goTickOf(r.lights) + 11 ? { ...input, throttle: 0 } : input; a.step(log[tick]);
  }
  assert.ok(me.finished); assert.deepEqual(laps, [...f.selectionLaps]); assert.equal(me.session.lapTimes.length, f.laps);
  // 마지막 증강을 고르기 직전 랩의 저장에서 다시 시작한다 (저장 → 글자 → 복구)
  const at = f.selectionLaps.at(-1) - 1, saved = JSON.parse(JSON.stringify(marks[at + ':lap'])); assert.ok(saved, Object.keys(marks).join());
  assert.ok(validLapCheckpoint(saved)); assert.equal(saved.laps, f.laps === 10 ? undefined : f.laps);
  const b = make(f.laps, null); assert.ok(await b.saves.restore(saved, { yieldTask: async () => {} })); assert.equal(b.d.race.tick, saved.tick);
  while (b.d.race.tick < d.race.tick) { if (b.d.selection.held) pick(b.d); b.step(log[b.d.race.tick + 1]); }
  assert.deepEqual(state(b.d), state(d));
  // 새로 고침 뒤 이어 달린 경기도 완주 뒤 30초 판정까지 같은 결과다
  const again = createRaceFinish(b.d.race); while (again.snapshot().phase === 'settling') again.advance();
  // 다른 길이의 경기로는 열리지 않는다
  const other = RACE_FORMATS.find((x) => x !== f && x.laps >= saved.lap) ?? RACE_FORMATS[0];
  if (other !== f) await assert.rejects(make(other.laps, null).saves.restore(saved, { yieldTask: async () => {} }));
  const end = createRaceFinish(d.race); for (let i = 0; i < 4000 && end.snapshot().phase === 'settling'; i++) end.advance();
  const out = end.snapshot(), report = opponentAugmentReport(d.race);
  assert.deepEqual(again.snapshot(), out); assert.equal(b.d.race.tick, d.race.tick);
  assert.equal(out.phase, 'complete'); assert.deepEqual(out.result.entries.map((e) => e.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(out.result.entries.every((e) => e.augments.length === f.cards)); assert.equal(report.errors.length, 0); assert.equal(report.receipts.length, 7 * f.cards);
});

for (const f of RACE_FORMATS) test(`${f.laps}랩 긴급 수리: 처음 리롤 ${f.rerolls}회 장부와 저장이 맞는다`, () => {
  const { d, step } = make(f.laps, null, 95), me = d.race.byId[d.carId], ai = createAiDriver(d.carId, track, { pace: 1 }); pick(d);
  while (!d.selection.held && d.race.tick < 12000) { const r = d.race, tick = r.tick + 1, input = ai.next({ carId: me.id, tick, state: sessionView(me.session), lead: carAhead(r, me), traffic: nearbyTraffic(r, me) }); step(tick <= goTickOf(r.lights) + 11 ? { ...input, throttle: 0 } : input); }
  const before = serializeDamage(d.race).cars[me.id].frontWing, s = d.selection.snapshot(); assert.equal(s.offer.lap, 3);
  assert.ok(d.selection.emergencyRepair({ offerId: s.offer.id }).ok); assert.equal(d.selection.snapshot().remainingRerolls, f.rerolls - 1);
  assert.equal(serializeDamage(d.race).cars[me.id].frontWing, Math.max(0, before - 30));
  const save = serializeRepair(d.race); assert.ok(restoreRepair(d.race, JSON.parse(JSON.stringify(save)))); assert.deepEqual(serializeRepair(d.race), save);
});
