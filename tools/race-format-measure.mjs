// 경기 길이별 측정·비교 도구 (개발용, 게임은 부르지 않는다).
//   node tools/race-format-measure.mjs --laps=10 --seeds=11,22,33 --courses=harbor-ring,... --out=파일.json
//   node tools/race-format-measure.mjs --compare=이전.json,지금.json
//   --rules=2 는 v0.2.94까지의 카드·시너지 규칙으로 달린다(옛 저장이 쓰는 경로가 그대로인지 이전 main과 비교할 때)
// 실제 8대 경기(증강·진화·시너지·파손·출발 반응)를 화면 없이 끝까지 달린다. 플레이어 자리도 기존 AI 가 운전하고
// 후보 중 첫 장을 고른다. trace 는 매 계산의 8대 자세·속도·랩과 AI 난수 상태를 모두 넣은 sha256 이다
// → 두 결과의 trace 가 같으면 난수 순서까지 같은 경기다.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { courseTrack } from './find-synergy-seeds.mjs';
import { parseRaceSetup, raceGridSettings, raceCardSeed, racePaces, raceStyles } from '../js/ui/race-setup.js';
import { ag07LaunchPlan } from '../js/ui/ag07-launch.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRaceFinish } from '../js/sim/race-results.js';
import { setDriver } from '../js/sim/race.js';
import { createAiDriver } from '../js/sim/ai.js';
import { enableSynergies, synergyRaceView } from '../js/sim/synergy-runtime.js';
import { enableDamage, damageTrialOptions } from '../js/sim/damage.js';
import { enableDamageRecovery } from '../js/sim/damage-recovery.js';
import { opponentAugmentReport } from '../js/sim/opponent-augments.js';
import { INTEGRATED_FACTORS, AG07_RULES2_LEGENDARY } from '../js/ui/ag07-race-options.js';
import { isStage4Harbor } from '../js/sim/track.js';
import { CHAMPIONSHIP_SCHEDULE } from '../js/sim/championship.js';

const P = 'car-0';
export function runRace(course, seed, laps = 10, rules = INTEGRATED_FACTORS) {
  const track = courseTrack(course);
  const q = new URLSearchParams({ view: '3d', race: '1', art: 'ag07', track: course, seasonSeed: String(seed), launchSeed: String(seed * 7 + 5), round: String(CHAMPIONSHIP_SCHEDULE.indexOf(course) + 1) });
  const grid = raceGridSettings(q), setup = parseRaceSetup(q), launch = ag07LaunchPlan(q, null);
  const drive = createRaceLoop(track, { carId: P, seed, order: grid.order, paces: racePaces(setup), styles: raceStyles(), lights: launch.lights,
    selectAugments: true, selectOpponentAugments: true, catalog30: true, selectionSeed: raceCardSeed(seed, setup.round, launch.seed),
    legendaryTrial: 'candidate', legendaryOverrides: rules, evolution: true, extendedEvolution: true,
    enableSynergy: enableSynergies, startReaction: { seed: launch.seed, difficulty: setup.difficulty }, ...(laps === 10 ? {} : { laps }) });
  const { race } = drive;
  if (race.laps !== laps) throw new Error('경기 길이가 적용되지 않았습니다: ' + race.laps);
  enableDamage(race, damageTrialOptions('guard'));
  enableDamageRecovery(race, { mode: 'both', trackLength: track.length, balance: { autoAmount: 5 } });
  setDriver(race, P, createAiDriver(P, track, { pace: 1 }), { log: false });
  const hash = createHash('sha256'), row = new Float64Array(race.cars.length * 6 + 1), picks = [];
  let now = 0, startRerolls = drive.selection.snapshot().remainingRerolls;
  const synergies = {};
  const reset = () => { drive.hide(); drive.show(); now = 0; drive.frame(0, true, true); };
  const record = () => {
    let i = 0;
    for (const c of race.cars) { const s = c.session, k = s.car; row[i++] = k.x; row[i++] = k.y; row[i++] = k.heading; row[i++] = k.vx; row[i++] = k.vy; row[i++] = s.lap; }
    row[i] = race.aiRng.state;
    hash.update(new Uint8Array(row.buffer));
  };
  reset();
  while (!race.byId[P].finished && race.tick < 70000) {
    if (drive.selection.held) {
      const s = drive.selection.snapshot(), o = s.offer;
      if (!o || s.error) throw new Error(course + ' 선택 오류 ' + JSON.stringify(s));
      picks.push([o.lap, o.tier, o.candidates.join(',')]);
      hash.update(JSON.stringify(picks.at(-1)));
      if (!drive.confirmSelection({ offerId: o.id, cardId: o.candidates[0], actionToken: s.actionToken }).ok) throw new Error('장착 실패');
      reset();
    }
    const tick = race.tick;
    drive.frame(++now * 1000 / 60, true, true);
    if (race.tick !== tick) record();
  }
  for (const c of race.cars) synergies[c.id] = synergyRaceView(race, c.id)?.completed.map((x) => x.id) ?? [];
  const end = createRaceFinish(race);
  for (let j = 0; j < 4000 && end.snapshot().phase === 'settling'; j++) end.advance();
  const out = end.snapshot(), ai = opponentAugmentReport(race);
  if (out.phase !== 'complete') throw new Error(`${course} seed ${seed}: 완주 정산 실패 (${out.phase})`);
  record();
  const entries = out.result.entries.map((e) => ({ carId: e.carId, rank: e.rank, points: e.points, elapsed: e.elapsedTime, best: e.bestLap, augments: e.augments }));
  hash.update(JSON.stringify([entries, ai.receipts.map((r) => [r.carId, r.lap, r.cardId, r.tick, r.spentRerolls])]));
  return { course, seed, laps, l05: isStage4Harbor(track), trace: hash.digest('hex'), ticks: race.tick, startRerolls, tiers: ai.tierOrder, picks, entries, synergies,
    aiPicks: ai.receipts.length, errors: ai.errors.length, lapsDone: race.cars.every((c) => race.retired?.includes(c.id) || c.session.lapTimes.length === laps),
    order: grid.order };
}

if (import.meta.url === new URL(process.argv[1] ?? '', 'file://').href) {
  const arg = Object.fromEntries(process.argv.slice(2).map((s) => s.replace(/^--/, '').split('=')));
  if (arg.compare) {
    const [a, b] = arg.compare.split(',').map((f) => JSON.parse(readFileSync(f, 'utf8')));
    const key = (r) => r.course + ':' + r.seed + ':' + r.laps, now = new Map(b.map((r) => [key(r), r]));
    const bad = a.filter((r) => now.get(key(r))?.trace !== r.trace).map(key);
    console.log(`비교 ${a.length}경기 · 같음 ${a.length - bad.length} · 다름 ${bad.length}`, bad.join(' '));
    process.exitCode = bad.length ? 1 : 0;
  } else {
    const rows = [];
    for (const course of (arg.courses ?? CHAMPIONSHIP_SCHEDULE.join(',')).split(',')) for (const seed of (arg.seeds ?? '11,22,33').split(',').map(Number)) {
      const t = Date.now(); rows.push(runRace(course, seed, Number(arg.laps ?? 10), arg.rules === '2' ? AG07_RULES2_LEGENDARY : INTEGRATED_FACTORS));
      console.log(course, seed, rows.at(-1).ticks, rows.at(-1).trace.slice(0, 12), Date.now() - t + 'ms');
      if (arg.out) writeFileSync(arg.out, JSON.stringify(rows)); // 중간에 멈춰도 끝난 경기는 남는다
    }
  }
}
