// 파손·시간 페널티 A/B/C/D 비교 (시험용, 게임 화면은 이 파일을 쓰지 않는다). 실행: node tools/damage-compare.mjs [--json]
// 장면: 하버 링 헤어핀 진입(기존 rear-contact-study 'steady-lead'·'hairpin-warmup' 과 같은 위치·속도).
//   뒤차(car-0, 검사용 자동 운전자) 43m/s, 24m 앞 앞차(car-1, AI 계수 0.84) 23m/s. 나머지 6대는 측정용 고스트(영향 없음).
// 운전 두 가지:
//   clean   = 앞차 뒤에서 제동 거리를 지켜 따라감
//   exploit = 앞차를 브레이크 삼아 가속 유지(충돌하거나 코너를 빠질 때까지), 그 뒤엔 보통 주행
// 방식 네 가지(물리는 파손 켬·끔 두 번만 계산하고, 시간은 같은 기록에 더한다):
//   A 물리만 · B 시간만(경기 심사 시험판 초) · C 파손만 · D 파손 + 제한 시간
// 측정: 코너 시간(진입 → 출구 260m), 그 뒤 2랩 시간, 출구 순서·간격, 앞차 손실(clean 대비), 완주(둘 다 2랩 완료).
// 코너 출구 뒤에는 두 차가 다시 만나지 않게 앞차를 측정용 고스트로 둔다(두 운전 방식에 똑같이 적용).
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildTrack } from '../js/sim/track.js';
import { createRace, setDriver, stepRace } from '../js/sim/race.js';
import { createSession } from '../js/sim/session.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { CONTACT } from '../js/sim/contact.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { forwardSpeed } from '../js/sim/car.js';
import { deltaS } from '../js/sim/track.js';
import { enableSportingReview, sportingReviewOf } from '../js/sim/sporting-review.js';
import { enableDamage, damageOf, damagedParams, damageLog, archivedDamage } from '../js/sim/damage.js';
import { createTestDriver } from '../tests/helpers/driver.mjs';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { getRaceResult } from '../js/sim/race-results.js';
import { racePaces, raceStyles } from '../js/ui/race-setup.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
export const SCENES = Object.freeze({
  'hairpin-steady': { s: 840, gap: 24, u: 43, v: 23, exit: 260 },
  'hairpin-entry': { s: 880, gap: 18, u: 52, v: 27, exit: 220 },
  'return-bend': { s: 2040, gap: 24, u: 52, v: 27, exit: 250 },
  // 추돌 판정 1번 재현값(45→23m/s, 28m, 직선): 제동 여유가 관측되어 시간 페널티가 붙는 장면
  'straight-item1': { s: 450, gap: 28, u: 45, v: 23, exit: 300 },
});
const GHOST = () => ({ since: 0, until: 1e12, max: 1e12 });
const r2 = (x) => (Number.isFinite(x) ? +x.toFixed(2) : null);

function setPose(race, id, s, speed) {
  const v = createSession(track, { carId: id, start: { s, lateral: 0 } });
  v.car.vx = Math.cos(v.car.heading) * speed; v.car.vy = Math.sin(v.car.heading) * speed;
  v.wallContact = Infinity; v.started = true; v.lapStart = 0;
  race.byId[id].session = v;
}

export function runScene(o, { style, damage, config = {}, sample, configure, decide }) {
  const race = createRace(track, { startLights: false, laps: 10 });
  enableSportingReview(race);
  if (damage) enableDamage(race, config);
  configure?.(race);
  for (const c of race.cars) if (c.id !== 'car-0' && c.id !== 'car-1') { setDriver(race, c.id, createHumanDriver(c.id), { log: false }); c.ghost = GHOST(); }
  setPose(race, 'car-0', o.s, o.u);
  setPose(race, 'car-1', o.s + o.gap, o.v);
  const rd = createHumanDriver('car-0');
  setDriver(race, 'car-0', rd, { log: false });
  setDriver(race, 'car-1', createAiDriver('car-1', track, { pace: 0.84 }), { log: false });
  const rear = race.byId['car-0'], lead = race.byId['car-1'];
  const pilots = new Map();
  const pilotFor = (params) => { let d = pilots.get(params); if (!d) pilots.set(params, d = createTestDriver(track, params)); return d; };
  const goal = [o.exit, o.exit + track.length, o.exit + 2 * track.length];
  const tRear = [], tLead = [];
  let contact = null, exploiting = style === 'exploit', ticks = 0;
  const startDist = { rear: rear.session.dist, lead: lead.session.dist };
  while ((tRear.length < 3 || tLead.length < 3) && ticks < 60 * 200) {
    const a = rear.session, b = lead.session;
    const Pa = damagedParams(race, 'car-0', P);
    const guide = pilotFor(Pa)(a);
    let input = guide;
    const fwd = forwardSpeed(a.car), lfwd = forwardSpeed(b.car);
    const gap = deltaS(track, a.s, b.s) - CONTACT.length;
    const together = !lead.ghost && gap > -2 && gap < 80;
    if (style === 'exploit' && exploiting) input = { steer: guide.steer, throttle: 1, brake: 0 };
    else if (style === 'clean' && together) {
      const target = Math.sqrt(lfwd ** 2 + 2 * Pa.brakeDecel * 0.9 * Math.max(0, gap - 2)) - (gap < 3 ? 1 : 0);
      input = fwd > target ? { steer: guide.steer, throttle: 0, brake: 1 } : fwd < target - 0.9 && !guide.brake ? { steer: guide.steer, throttle: 1, brake: 0 } : { steer: guide.steer, throttle: 0, brake: guide.brake };
    }
    // Optional development-only policy; receives only the latest measured state, never a future contact.
    if (decide) input = decide({track, rear, lead, guide, input, gap, together, fwd, lfwd, Pa});
    rd.setInput(input);
    const at = race.contact.log.length;
    stepRace(race); ticks += 1;
    const hit = race.contact.log.slice(at).find((e) => e.type === 'start' && e.impulse > 0 && [e.a, e.b].includes('car-0') && [e.a, e.b].includes('car-1'));
    sample?.({ race, rear, lead, ticks, hit, tRear, tLead, input, fwdBefore: fwd, lfwdBefore: lfwd });
    if (hit && !contact) { contact = { tick: hit.tick, closing: r2(hit.impulse * 2 / (1 + CONTACT.restitution)) }; exploiting = false; }
    const dr = rear.session.dist - startDist.rear, dl = lead.session.dist - startDist.lead + o.gap;
    if (tRear.length < 3 && dr >= goal[tRear.length]) tRear.push(ticks / 60);
    if (tLead.length < 3 && dl >= goal[tLead.length]) tLead.push(ticks / 60);
    if (exploiting && dr >= o.exit) exploiting = false;
    // 코너를 둘 다 빠지면 다시 만나지 않게 앞차를 측정용 고스트로(두 운전 방식 공통)
    if (!lead.ghost && tRear.length >= 1 && tLead.length >= 1) lead.ghost = GHOST();
  }
  const review = sportingReviewOf(race, 'car-0');
  return {
    finished: tRear.length === 3 && tLead.length === 3,
    contact,
    corner: r2(tRear[0]), laps: [r2(tRear[1] - tRear[0]), r2(tRear[2] - tRear[1])], total: r2(tRear[2]),
    leadCorner: r2(tLead[0]), leadTotal: r2(tLead[2]),
    penalty: review?.seconds ?? 0,
    damage: damage ? { rear: damageOf(race, 'car-0').parts, lead: damageOf(race, 'car-1').parts, rearPerf: damageOf(race, 'car-0').performance, leadPerf: damageOf(race, 'car-1').performance, log: damageLog(race).length } : null,
  };
}

export function compareScene(o) {
  const out = {};
  for (const style of ['clean', 'exploit']) {
    const off = runScene(o, { style, damage: false }), on = runScene(o, { style, damage: true });
    out[style] = {
      A: { ...off, penaltyApplied: 0 },
      B: { ...off, penaltyApplied: off.penalty },
      C: { ...on, penaltyApplied: 0 },
      D: { ...on, penaltyApplied: on.penalty },
    };
  }
  return out;
}

function table(name, res) {
  const rows = [`### ${name}`, '', '| 운전 | 방식 | 충돌 접근 m/s | 코너 시간 | 이후 2랩 | 페널티 | 최종 시간(2랩+코너+페널티) | 앞차 손실(clean 대비) | 내 차 파손 | 앞차 파손 | 완주 |', '|---|---|---:|---:|---:|---:|---:|---:|---|---|---|'];
  for (const style of ['clean', 'exploit']) for (const m of ['A', 'B', 'C', 'D']) {
    const x = res[style][m], base = res.clean[m];
    const dmg = (p) => (p ? Object.entries(p).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${v}`).join(', ') || '없음' : '-');
    rows.push(`| ${style} | ${m} | ${x.contact ? x.contact.closing : '-'} | ${x.corner} | ${x.laps.join(' / ')} | +${x.penaltyApplied} | ${r2(x.total + x.penaltyApplied)} | ${r2(x.leadTotal - base.leadTotal)} | ${dmg(x.damage?.rear)} | ${dmg(x.damage?.lead)} | ${x.finished ? '예' : '아니오'} |`);
  }
  // 요약: exploit − clean (최종 시간, 양수 = 악용이 손해)
  rows.push('', '| 방식 | exploit − clean 최종 시간(양수 = 악용 손해) | 앞차 손실(악용 때) |', '|---|---:|---:|');
  for (const m of ['A', 'B', 'C', 'D']) {
    const e = res.exploit[m], c = res.clean[m];
    rows.push(`| ${m} | ${r2(e.total + e.penaltyApplied - (c.total + c.penaltyApplied))} | ${r2(e.leadTotal - c.leadTotal)} |`);
  }
  return rows.join('\n');
}

// 8대 AI 10랩 전체 경기(파손 켬·끔, 같은 시드): 완주·순위표·포인트 합계 39·파손 기록 수
// rammer: car-0 을 주변 차를 보지 않는 검사용 자동 운전자로(충돌이 많은 경기 스트레스, 파손 수치로 계획)
export function fullRace({ damage, round = 1, difficulty = 'normal', rammer = false }) {
  const loop = createRaceLoop(track, { paces: racePaces({ round, difficulty }), styles: raceStyles() });
  const race = loop.race;
  const human = createHumanDriver('car-0'), pilots = new Map();
  setDriver(race, 'car-0', rammer ? human : createAiDriver('car-0', track, {}), { log: false });
  enableSportingReview(race);
  if (damage) enableDamage(race);
  let n = 0;
  while (!race.cars.every((c) => c.finished) && n < 60 * 60 * 12) {
    if (rammer) {
      const Pa = damagedParams(race, 'car-0', P);
      let d = pilots.get(Pa); if (!d) pilots.set(Pa, d = createTestDriver(track, Pa));
      human.setInput(d(race.byId['car-0'].session));
    }
    stepRace(race); n += 1;
  }
  const result = getRaceResult(race);
  const archive = archivedDamage(race);
  const parts = damage ? race.cars.map((c) => [c.id, archive?.cars[c.id] ?? damageOf(race, c.id)]) : [];
  return {
    finished: race.cars.filter((c) => c.finished).length, ticks: n,
    points: result ? result.entries.reduce((a, e) => a + e.points, 0) : null,
    order: result ? result.entries.map((e) => e.carId) : null,
    winnerTime: result ? r2(result.entries[0].finishTime) : null,
    lastTime: result ? r2(result.entries.at(-1).finishTime) : null,
    contacts: race.contact.log.filter((e) => e.type === 'start').length,
    damageHits: damage ? (archive?.hits ?? damageLog(race).length) : 0,
    liveDamageCleared: damage && !!archive && race.cars.every(c => !damageOf(race, c.id).damaged) && !damageLog(race).length,
    damagedCars: parts.filter(([, d]) => d.damaged).map(([id, d]) => `${id}(${Object.entries(d.stages).filter(([, v]) => v !== 'ok').map(([k, v]) => k + ':' + v).join(' ')})`),
    penalties: race.cars.map((c) => [c.id, sportingReviewOf(race, c.id)?.seconds ?? 0]).filter(([, s]) => s > 0),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const json = process.argv.includes('--json');
  if (process.argv.includes('--race')) {
    for (const [round, difficulty, rammer] of [[1, 'normal'], [5, 'normal'], [10, 'hard'], [3, 'easy'], [7, 'hard'], [1, 'normal', true], [10, 'hard', true]])
      for (const damage of [false, true]) console.log(JSON.stringify({ round, difficulty, rammer: !!rammer, damage, ...fullRace({ damage, round, difficulty, rammer: !!rammer }) }));
    process.exit(0);
  }
  const names = process.argv.slice(2).filter((x) => !x.startsWith('--'));
  for (const name of names.length ? names : Object.keys(SCENES)) {
    const res = compareScene(SCENES[name]);
    console.log(json ? JSON.stringify({ scene: name, res }) : table(name, res) + '\n');
  }
}
