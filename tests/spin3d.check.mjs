// 2-3a-2 충돌 스핀 3D 브라우저 검사 (Chromium). 실제 iPad Safari 검사를 대신하지 않는다. FPS(SwiftShader)는 참고값이다.
// ?view=3d&race=1 실제 8대 경기에서 내 차가 충돌로 스핀했다가 회복하는 동안
//   - 경기 계산이 화면 없는 계산(Node)과 같은지(위치·진행 거리 1µm, 각속도, 스핀 기록),
//   - T-Cam·콕핏이 스핀 중에 튀지 않는지(그린 방향·카메라 위치가 프레임마다 물리 한계 안에서만 바뀜, 세로 화각 50° 그대로),
//   - 콕핏 헤일로 기둥 25%·바퀴 32개가 그대로인지, 정지 중에는 회전 계산이 멈추는지를 본다.
// 플레이어 자리는 검사용 자동 운전(게임 AI 아님)에 '앞차 뒷모서리 노리기'를 더해 일부러 부딪힌다.
// 실행: node tests/spin3d.check.mjs (약 2분)
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { goTickOf } from '../js/sim/race.js';
import { carAhead, CONTACT } from '../js/sim/contact.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { TCAM } from '../js/render/3d/tcam.js';
import { raceGridSettings, racePaces, raceStyles } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const GO = goTickOf();
const PACES = racePaces({ round: 1, difficulty: 'normal' });
const TOL = 1e-6; // Node·Chromium Math.atan2·sin 1ulp 차이 (2-2a 와 같은 허용)

// 화면 없는 같은 경기: 입력 목록 AUTO, 순번별 8대 위치·진행 거리·각속도 = EXPECT, 내 차 스핀 시작·끝 = SPIN
const { AUTO, EXPECT, SPIN, END } = (() => {
  const L = createRaceLoop(track, { paces: PACES, styles: raceStyles(), order: raceGridSettings().order });
  const drive = createTestDriver(track, P);
  const auto = [], expect = new Map();
  let spin = null, end = null;
  L.frame(0, true);
  for (let t = 1; t <= GO + 60 * 60; t++) {
    let d = drive(L.session);
    const me = L.race.byId['car-0'];
    const a = carAhead(L.race, me);
    if (a && a.space < 25 && t > GO && !spin) {
      // 앞차 뒷모서리(뒤 2.2m, 옆 1.3m, 약 2초마다 좌우 번갈아)를 노린다
      const o = L.race.byId[a.id].session.car, c = me.session.car, side = (t >> 7) & 1 ? 1 : -1;
      const tx = o.x - Math.cos(o.heading) * 2.2 - Math.sin(o.heading) * side * 1.3, ty = o.y - Math.sin(o.heading) * 2.2 + Math.cos(o.heading) * side * 1.3;
      const w = Math.atan2(ty - c.y, tx - c.x) - c.heading;
      d = { steer: Math.max(-1, Math.min(1, 3 * Math.atan2(Math.sin(w), Math.cos(w)))), throttle: 1, brake: 0 };
    }
    auto.push({ steer: d.steer, throttle: d.throttle, brake: d.brake, recover: 0 });
    L.playInputs([auto[auto.length - 1]]);
    L.frame(t * (1000 / 60) + 0.001, true);
    if (L.race.tick !== t) throw new Error(`순번 ${L.race.tick} ≠ ${t}`);
    expect.set(t, L.race.cars.map((c) => [c.session.car.x, c.session.car.y, c.session.dist, c.session.car.yaw]));
    if (!spin) spin = L.race.contact.log.find((e) => e.type === 'spin' && e.a === 'car-0') || null;
    if (spin && !end) end = L.race.contact.log.find((e) => e.type === 'spin-end' && e.a === 'car-0') || null;
    if (end && t >= end.tick + 60) break;
  }
  return { AUTO: auto, EXPECT: expect, SPIN: spin, END: end };
})();

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const log = { outside: [], errors: [] };
async function open(query, viewport = { width: 1180, height: 820 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await installStage2TrackOnly(page);
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}${query}`);
  await page.waitForFunction(() => window.__agp3d && window.__agp3d.snapshot().frames > 2, null, { timeout: 60000 });
  return page;
}
const snap = (page) => page.evaluate(() => window.__agp3d.snapshot());
const probe = (page, n) => page.evaluate((k) => window.__agp3d.probe({ frames: k }), n);
async function playUntil(page, to) {
  await page.evaluate(([l, end]) => { const t = window.__agp3d.snapshot().drive.race.tick; window.__agp3d.playInputs(l.slice(t, end)); }, [AUTO, to]);
  const seen = [];
  while (true) { const fs = await probe(page, 60); seen.push(...fs); if (fs[fs.length - 1].drive.race.tick >= to) break; }
  return seen;
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// 프레임 목록이 화면 없는 계산과 같은지, 그린 방향·카메라가 튀지 않는지
function judge(seen, step) {
  const bad = [], jumps = [];
  let compared = 0, maxTurn = 0, maxCam = 0;
  for (let i = 0; i < seen.length; i++) {
    const f = seen[i], d = f.drive, want = EXPECT.get(d.race.tick);
    if (want) {
      compared += 1;
      const ok = d.race.cars.every((c, k) => Math.abs(c.x - want[k][0]) <= TOL && Math.abs(c.y - want[k][1]) <= TOL && Math.abs(c.dist - want[k][2]) <= TOL && Math.abs(c.yaw - want[k][3]) <= TOL);
      if (!ok) bad.push(d.race.tick);
    }
    if (i === 0) continue;
    // 60프레임 요청 사이에는 기록하지 않은 프레임이 지나갈 수 있다. 그 경계에서만 실제로 지난 계산 수로 한계를 잰다
    const frameDt = i % 60 === 0 ? Math.max(step, (d.race.tick - seen[i - 1].drive.race.tick) / 60) : step;
    const a = seen[i - 1], dh = Math.abs(wrap(f.car.pose.heading - a.car.pose.heading));
    // 한 프레임에 돌 수 있는 최대: (충돌 회전 상한 + 조향 회전 최대) × 프레임 간격
    const turnLimit = (CONTACT.spinMax + P.maxYaw) * frameDt + 1e-6;
    // 카메라 이동 최대: 차 이동(최고속 × 간격) + 차 중심에서 카메라까지 거리 × 방향 변화 + 여유
    const camMove = Math.hypot(f.camera.x - a.camera.x, f.camera.y - a.camera.y);
    const camLimit = (P.vmax * frameDt) + (TCAM.back + 2) * dh + 0.05;
    maxTurn = Math.max(maxTurn, dh); maxCam = Math.max(maxCam, camMove);
    if (dh > turnLimit || camMove > camLimit) jumps.push(d.race.tick);
  }
  return { bad, jumps, compared, maxTurn, maxCam };
}

try {
  check('화면 없는 계산: 내 차가 충돌로 스핀했다가 회복한다 (각속도 1.5rad/s 이상, 회복 기록)', !!SPIN && !!END && Math.abs(SPIN.yaw) >= CONTACT.spinMark,
    SPIN ? `스핀 ${SPIN.tick} by ${SPIN.by} yaw ${SPIN.yaw.toFixed(2)}, 회복 ${END && END.tick} 돈 각도 ${END && (END.turn * 180 / Math.PI).toFixed(0)}°` : '없음');
  const from = SPIN.tick - 20, to = END.tick + 40;

  // ---- 1. T-Cam, 30FPS 흉내
  const A = await open('?view=3d&race=1&art=classic&dpr=1');
  await A.evaluate(() => window.__agp3d.setFrameStep(1000 / 30));
  await playUntil(A, from);
  let seen = await playUntil(A, to);
  let j = judge(seen, 1 / 30);
  check('T-Cam 스핀 구간: 3D 경기 = 화면 없는 계산 (8대 위치·진행 거리·각속도 1µm)', j.compared > 30 && j.bad.length === 0, `비교 ${j.compared}, 다름 ${j.bad.length}${j.bad.length ? ` 첫 ${j.bad[0]}` : ''}`);
  check('T-Cam 스핀 중 그린 방향·카메라가 튀지 않음 (프레임마다 물리 한계 안)', j.jumps.length === 0, `최대 방향 변화 ${(j.maxTurn * 180 / Math.PI).toFixed(1)}°/프레임, 카메라 ${j.maxCam.toFixed(2)}m/프레임${j.jumps.length ? ` 튐 ${j.jumps[0]}` : ''}`);
  const spinFrame = seen.find((f) => f.drive.race.cars.find((c) => c.isPlayer).spinning);
  check('스핀 상태가 경기 요약에 보임 (spinning·spins·스핀 기록 수)', !!spinFrame && spinFrame.drive.race.cars.find((c) => c.isPlayer).spins >= 1 && spinFrame.drive.race.spin.starts >= 1);
  let s = await snap(A);
  check('T-Cam 세로 화각 50° 그대로 (동적 화각 없음), 바퀴 32개', s.car.fov === TCAM.vfov && s.wheels.instances === 32, `fov ${s.car.fov}, 바퀴 ${s.wheels.instances}`);
  check('회복 뒤 내 차 각속도 0·스핀 끝', s.drive.race.cars.find((c) => c.isPlayer).yaw === 0 && !s.drive.race.cars.find((c) => c.isPlayer).spinning, `tick ${s.drive.race.tick}`);
  if (process.env.SHOT) writeFileSync(process.env.SHOT, await A.screenshot());

  // ---- 2. 콕핏 60FPS 흉내 + 스핀 중 정지
  const C = await open('?view=3d&race=1&art=classic&dpr=1&cam=cockpit');
  await C.evaluate(() => window.__agp3d.setFrameStep(1000 / 60));
  await playUntil(C, SPIN.tick + 3);
  const before = await snap(C);
  const yaw0 = before.drive.race.cars.find((c) => c.isPlayer).yaw;
  await C.click('#view3d-pause');
  await probe(C, 30);
  const paused = await snap(C);
  check('스핀 중 정지: 계산 순번·각속도·방향이 그대로 (회전 계산 멈춤)', yaw0 !== 0 && paused.drive.paused && paused.drive.race.tick === before.drive.race.tick
    && paused.drive.race.cars.find((c) => c.isPlayer).yaw === yaw0 && paused.drive.heading === before.drive.heading, `yaw ${yaw0.toFixed(3)} → ${paused.drive.race.cars.find((c) => c.isPlayer).yaw.toFixed(3)}, tick ${before.drive.race.tick} → ${paused.drive.race.tick}`);
  await C.click('#view3d-pause');
  seen = await playUntil(C, to);
  j = judge(seen, 1 / 60);
  check('콕핏 스핀 구간: 3D 경기 = 화면 없는 계산, 그린 방향·카메라 튐 없음', j.bad.length === 0 && j.jumps.length === 0 && j.compared >= 50, `비교 ${j.compared}, 다름 ${j.bad.length}, 튐 ${j.jumps.length}, 최대 ${(j.maxTurn * 180 / Math.PI).toFixed(1)}°/프레임`);
  s = await snap(C);
  check('콕핏: 헤일로 가운데 기둥 25% 그대로', s.view === 'cockpit' && s.car.pillar.opacity === 0.25 && s.car.pillar.seeThrough === true, `view ${s.view} pillar ${s.car.pillar.opacity}`);

  check('외부 요청 0건', log.outside.length === 0, log.outside.slice(0, 3).join(' '));
  check('콘솔 오류 0건', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
} catch (e) {
  check('검사 실행', false, e.stack);
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
