// 2-2d 바퀴 조향·회전 브라우저 검사 (Chromium). 실기기 검사를 대신하지 않는다. 이 환경의 FPS(SwiftShader)는 참고값이다.
// 바뀐 부분만 본다: 8대 경기(T-Cam·콕핏)에서 정지·전진·저/중/고속·AI 7대 굴림과 보간(60·120FPS), 단독 주행에서 후진·좌우 조향·복구·정지,
// 불규칙 프레임(60·30FPS 번갈아)에서 무늬·흐림 전환 안정화(v0.2.35 P3), 그리기 횟수·삼각형·형상 수(매 프레임 새로 만들지 않음), 물리 결과 동일성(화면 없는 계산과 1µm), 콘솔 오류.
// 실제 시간에 기대지 않도록 화면 프레임마다 정해진 시간이 지난 것으로 계산하고(setFrameStep), 입력은 계산 순번별로 재생한다(playInputs).
// 실행: node tests/wheels3d.check.mjs (약 1분 30초)
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { goTickOf } from '../js/sim/race.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { raceGridSettings, racePaces, raceStyles } from '../js/ui/race-setup.js';
import { WHEEL_SPIN, steerAngle } from '../js/render/3d/car-wheels.js';
import { CAR_DIM } from '../js/render/3d/car-model.js';
import { createTestDriver } from './helpers/driver.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const GO = goTickOf();
const PACES = racePaces({ round: 1, difficulty: 'normal' });
const RF = CAR_DIM.wheelFront.radius;
const TICKS = GO + 60 * 25;
// 화면 없는 같은 경기 (race3d.check.mjs 와 같은 방법): 입력 목록 AUTO, 순번별 8대 위치·굴린 거리(prev, cur)
const { AUTO, EXPECT } = (() => {
  const L = createRaceLoop(track, { paces: PACES, styles: raceStyles(), order: raceGridSettings().order });
  const drive = createTestDriver(track, P);
  const auto = [], expect = new Map();
  L.frame(0, true);
  for (let t = 1; t <= TICKS; t++) {
    const d = drive(L.session);
    auto.push({ steer: d.steer, throttle: d.throttle, brake: d.brake });
    L.playInputs([auto[auto.length - 1]]);
    L.frame(t * (1000 / 60) + 0.001, true);
    const rolls = new Map([[L.carId, [L.poses().prevRoll, L.poses().curRoll]], ...L.others().map((o) => [o.id, [o.prevRoll, o.curRoll]])]);
    expect.set(t, { cars: L.race.cars.map((c) => [c.id, c.session.car.x, c.session.car.y]), rolls });
  }
  return { AUTO: auto, EXPECT: expect };
})();
const TOL = 1e-6; // Node·Chromium 1ulp 차이 (2-2a 와 같은 허용)
const wrapD = (d) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const errors = [];
async function open(query, viewport = { width: 1180, height: 820 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await installStage2TrackOnly(page);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}${query}`);
  await page.waitForFunction(() => window.__agp3d && window.__agp3d.snapshot().frames > 2, null, { timeout: 60000 });
  return page;
}
const snap = (page) => page.evaluate(() => window.__agp3d.snapshot());
const frames = (page, n) => page.evaluate((k) => window.__agp3d.probe({ frames: k }), n);
// 이어지는 두 프레임 사이 바퀴 회전량 (그린 각도 차이)
const turned = (a, b, axle = 'front') => wrapD(b[axle].angle - a[axle].angle);

try {
  // ---- 1. 8대 경기 T-Cam (60FPS 흉내)
  const A = await open('?view=3d&race=1&art=classic&dpr=1');
  let s = await snap(A);
  check('바퀴: 8대 × 4 = 32개, 인스턴싱 덩어리 하나(정지 = 무늬 바퀴), 바퀴 하나 98 삼각형', s.wheels.instances === 32 && s.wheels.sharp === 32 && s.wheels.blur === 0 && s.wheels.calls === 1 && s.wheels.triangles === 98,
    `${s.wheels.sharp}+${s.wheels.blur}, 덩어리 ${s.wheels.calls}`);
  check('그리기 호출 = 코스·차 몸체 + 바퀴 1회 (2-2c 13회 → 14회), 몸체 삼각형 620 → 444', s.calls === 14 && s.car.triangles === 444, `호출 ${s.calls}, 화면 삼각형 ${s.triangles}`);
  const geo0 = s.memory.geometries;
  await A.evaluate((l) => { window.__agp3d.setFrameStep(1000 / 60); window.__agp3d.playInputs(l.slice(window.__agp3d.snapshot().drive.race.tick)); }, AUTO);
  // 신호 중: 8대 모두 정지 → 바퀴 회전 0
  const early = [];
  while (true) { const fs = await frames(A, 60); early.push(...fs); if (fs[fs.length - 1].drive.race.tick >= GO - 2) break; }
  const pre = early.filter((f) => f.drive.race.tick < GO);
  let preTurn = 0;
  for (let i = 1; i < pre.length; i++) for (let k = 0; k < 8; k++) preTurn = Math.max(preTurn, Math.abs(turned(pre[i - 1].wheels.owners[k], pre[i].wheels.owners[k])), Math.abs(turned(pre[i - 1].wheels.owners[k], pre[i].wheels.owners[k], 'rear')));
  check('출발 신호 중(정지): 8대 32개 바퀴 회전 0', pre.length > 100 && preTurn === 0, `관측 ${pre.length}, 최대 ${preTurn}`);
  // 출발 뒤 15초
  const post = [];
  while (true) { const fs = await frames(A, 120); post.push(...fs); if (fs[fs.length - 1].drive.race.tick >= GO + 900) break; }
  const all = early.concat(post);
  const posBad = all.filter((f) => { const e = EXPECT.get(f.drive.race.tick); return f.drive.race.cars.some((c, k) => c.id !== e.cars[k][0] || Math.abs(c.x - e.cars[k][1]) > TOL || Math.abs(c.y - e.cars[k][2]) > TOL); });
  check('물리 결과 그대로: 8대 위치 = 화면 없는 같은 경기 계산 (1µm, 모든 관측 프레임)', posBad.length === 0, `관측 ${all.length}, 다름 ${posBad.length}`);
  // 그린 굴린 거리 = 그 순번의 마지막 두 계산 굴린 거리 사이 보간 (같은 alpha)
  const rollBad = post.filter((f) => { const e = EXPECT.get(f.drive.race.tick), a = f.drive.alpha; return f.wheels.owners.some((o) => { const [p, c] = e.rolls.get(o.id); return Math.abs(o.roll - (p + (c - p) * a)) > 1e-5; }); });
  check('8대 그린 굴림 = 마지막 두 계산 굴린 거리 사이 보간 (화면 없는 계산과 같음)', rollBad.length === 0 && post.length > 800, `관측 ${post.length}, 다름 ${rollBad.length}`);
  // 프레임마다: 무늬 바퀴는 실제 굴린 만큼 앞으로, 흐린 바퀴는 상한 안에서 앞으로, 뒤로 도는 프레임 없음 (전진 중)
  let wrongDir = 0, sharpErr = 0, blurOver = 0, rotating = new Set(), nSharp = 0, nBlur = 0;
  const bySpeed = { low: { sharp: 0, blur: 0 }, mid: { sharp: 0, blur: 0 }, high: { sharp: 0, blur: 0 } };
  for (let i = 1; i < all.length; i++) { // 출발 순간(저속)부터
    if (all[i].frame !== all[i - 1].frame + 1) continue;
    const kmh = all[i].drive.speed * 3.6, band = kmh < 18 ? 'low' : kmh < 120 ? 'mid' : 'high';
    all[i].wheels.owners.forEach((o, k) => {
      const q = all[i - 1].wheels.owners[k], dr = o.roll - q.roll, da = turned(q, o), want = dr / RF;
      if (dr > 1e-4) { rotating.add(o.id); if (da < 0) wrongDir++; }
      if (o.front.blur) { nBlur++; if (Math.abs(da) > WHEEL_SPIN.blurCap * WHEEL_SPIN.period + 1e-9) blurOver++; }
      else if (q.front.blur === false) { nSharp++; if (Math.abs(da - Math.max(-WHEEL_SPIN.sharpCap * WHEEL_SPIN.period, Math.min(WHEEL_SPIN.sharpCap * WHEEL_SPIN.period, want))) > 1e-6) sharpErr++; }
      if (k === 0) bySpeed[band][o.front.blur ? 'blur' : 'sharp']++;
    });
  }
  check('전진 중 8대 모두 바퀴가 앞으로 돈다 (뒤로 도는 프레임 0), AI 7대 포함', rotating.size === 8 && wrongDir === 0, `도는 차 ${rotating.size}, 역방향 ${wrongDir}`);
  check('무늬 바퀴: 한 프레임 회전 = 굴린 거리 ÷ 반지름, 흐린 바퀴: 한 프레임 회전 상한(주기 25%) 안', nSharp > 20 && sharpErr === 0 && nBlur > 500 && blurOver === 0, `무늬 ${nSharp}(오차 ${sharpErr}) · 흐림 ${nBlur}(초과 ${blurOver})`);
  check('속도별 (내 차): 저속(18km/h 미만) 무늬 바퀴, 고속(120km/h 이상) 흐린 바퀴 (60FPS)', bySpeed.low.sharp > 0 && bySpeed.low.blur === 0 && bySpeed.high.blur > 100 && bySpeed.high.sharp === 0,
    JSON.stringify(bySpeed));
  // 깜빡임: 무늬 ↔ 흐림 전환 횟수 (내 차 앞바퀴, 15초)
  let flips = 0; for (let i = 1; i < post.length; i++) if (post[i].wheels.owners[0].front.blur !== post[i - 1].wheels.owners[0].front.blur) flips++;
  check('무늬 ↔ 흐린 바퀴 전환이 드묾 (켜고 끄기 간격, 내 차 15초 동안 6번 이하)', flips <= 6, `전환 ${flips}`);
  // AI 앞바퀴 조향 = 보간한 실제 조향 상태 (코너에서 움직임)
  const aiSteer = new Set(post.flatMap((f) => f.wheels.owners.slice(1).filter((o) => Math.abs(o.steerAngle) > 0.02).map((o) => o.id)));
  check('AI 7대 앞바퀴가 코너에서 꺾인다 (|각도| 1° 이상 관측)', aiSteer.size === 7, `${[...aiSteer].join(',')}`);
  s = await snap(A);
  const geo1 = s.memory.geometries; // 흐린 바퀴·거리판 숫자 면이 처음 그려질 때 한 번씩 올라간다
  // 바퀴 말고 그리는 것 = 코스 고정 물체 최대 6개(아스팔트·잔디·벽·표시·거리판 숫자 면·바다) + 차 몸체 최대 8대 = 14 이하.
  // 화면 안에 보이는 물체 수는 그 순간 차 위치에 따라 13~14 로 바뀐다(2-3a 충돌로 이 순번의 차 위치가 달라져 14). 바퀴는 32개라도 1~2회만 더한다
  check('그리기 호출: 바퀴 덩어리 1~2회만 더함 (무늬·흐린 바퀴)', s.wheels.calls >= 1 && s.wheels.calls <= 2 && s.calls - s.wheels.calls >= 13 && s.calls - s.wheels.calls <= 14,
    `호출 ${s.calls} (바퀴 ${s.wheels.calls}), 화면 삼각형 ${s.triangles}`);
  // 120FPS 흉내: 계산 사이 프레임에서도 바퀴가 돈다 (보간)
  await A.evaluate(() => window.__agp3d.setFrameStep(1000 / 120));
  const f120 = await frames(A, 120);
  let between = 0, still = 0;
  for (let i = 1; i < f120.length; i++) {
    const a = f120[i - 1], b = f120[i];
    if (b.frame !== a.frame + 1 || b.drive.race.tick !== a.drive.race.tick) continue;
    if (b.wheels.owners.every((o, k) => Math.abs(o.roll - a.wheels.owners[k].roll) > 1e-4)) between++; else still++;
  }
  check('120FPS: 같은 계산 사이 프레임에서도 8대 바퀴 굴림이 이어짐 (보간, 멈춘 프레임 0)', between > 30 && still === 0, `보간 프레임 ${between}, 멈춤 ${still}`);
  // 정지 버튼: 회전 멈춤
  await A.evaluate(() => window.__agp3d.setFrameStep(1000 / 60));
  await A.click('#view3d-pause');
  const paused = await frames(A, 30);
  let pTurn = 0; for (let i = 1; i < paused.length; i++) for (let k = 0; k < 8; k++) pTurn = Math.max(pTurn, Math.abs(turned(paused[i - 1].wheels.owners[k], paused[i].wheels.owners[k])));
  check('정지 중: 8대 바퀴 회전 0', paused.every((f) => f.drive.paused) && pTurn === 0, `최대 ${pTurn}`);
  s = await snap(A);
  check('형상 수 그대로: 출발 뒤 15초 이후 120FPS·정지까지 새 형상 0 (매 프레임 바퀴 형상을 새로 만들지 않음)', s.memory.geometries === geo1 && geo1 - geo0 <= 2, `처음 ${geo0} → 15초 ${geo1} → 끝 ${s.memory.geometries}`);
  await A.context().close();

  // ---- 2. 8대 경기 콕핏: 내 차 앞바퀴가 보이고, 조향하면 앞바퀴 화면이 바뀐다 (출발 직후 제자리 조향, 신호 중에는 계산이 잠겨 조향 상태도 그대로)
  const C = await open('?view=3d&race=1&art=classic&dpr=1&cam=cockpit');
  s = await snap(C);
  check('콕핏: 바퀴 32개 그림, 그리기 호출 = 2-2c 15회 + 1', s.view === 'cockpit' && s.wheels.instances === 32 && s.calls === 16, `호출 ${s.calls}`);
  const shotAt = async () => C.screenshot({ clip: { x: 0, y: 380, width: 1180, height: 300 } });
  await C.evaluate((go) => { window.__agp3d.setFrameStep(1000 / 60); const t = window.__agp3d.snapshot().drive.race.tick;
    window.__agp3d.playInputs(Array.from({ length: go + 2 - t }, () => ({ steer: 0, throttle: 0, brake: 0 }))); }, GO);
  await C.waitForFunction(() => window.__agp3d.snapshot().drive.scriptLeft === 0, null, { timeout: 60000 });
  await C.evaluate(() => window.__agp3d.setTestHide({ car: false, wheel: true })); // 핸들은 숨기고 앞바퀴만 비교
  const img0 = await shotAt();
  await C.evaluate(() => window.__agp3d.playInputs(Array.from({ length: 90 }, () => ({ steer: 1, throttle: 0, brake: 0 }))));
  await C.waitForFunction(() => window.__agp3d.snapshot().drive.scriptLeft === 0, null, { timeout: 60000 });
  const fc = (await frames(C, 2))[1];
  const img1 = await shotAt();
  check('콕핏 출발 직후 제자리 오른쪽 조향: 앞바퀴 각도 = 조향 상태 × 20°, 뒷바퀴는 그대로, 차는 제자리', Math.abs(fc.wheels.owners[0].steerAngle - steerAngle(fc.drive.steer)) < 1e-9 && fc.drive.steer > 0.9 && fc.drive.speed === 0,
    `조향 ${fc.drive.steer.toFixed(3)} → ${(fc.wheels.owners[0].steerAngle * 180 / Math.PI).toFixed(1)}°`);
  check('콕핏: 조향하면 앞바퀴가 보이는 화면 아래쪽이 바뀐다 (핸들 숨김, 차 제자리)', !img0.equals(img1));
  await C.context().close();

  // ---- 3. 단독 주행 T-Cam: 전진 → 정지 → 후진 → 왼쪽·오른쪽 조향 → 복구
  const D = await open('?view=3d&drive=1&dpr=1');
  await D.evaluate(() => window.__agp3d.setFrameStep(1000 / 60));
  const script = [];
  for (let i = 0; i < 100; i++) script.push({ steer: 0, throttle: 1, brake: 0 });          // 전진 (약 1.7초)
  for (let i = 0; i < 200; i++) script.push({ steer: 0, throttle: 0, brake: 1 });          // 제동 → 멈춘 뒤 0.5초 → 후진
  for (let i = 0; i < 40; i++) script.push({ steer: -1, throttle: 0, brake: 0 });          // 왼쪽 조향
  for (let i = 0; i < 40; i++) script.push({ steer: 1, throttle: 0, brake: 0 });           // 오른쪽 조향
  script.push({ steer: 0, throttle: 0, brake: 0, recover: true });                          // 복구
  for (let i = 0; i < 30; i++) script.push({ steer: 0, throttle: 0, brake: 0 });
  await D.evaluate((l) => window.__agp3d.playInputs(l), script);
  const dl = [];
  while (true) { const fs = await frames(D, 60); dl.push(...fs); if (fs[fs.length - 1].drive.scriptLeft === 0) break; }
  const st = (f) => f.wheels.owners[0];
  let fwd = 0, back = 0, backWrong = 0, fwdWrong = 0, jumpAtRec = null, recMove = 0, lastTick = 0;
  for (let i = 1; i < dl.length; i++) {
    const a = dl[i - 1], b = dl[i]; if (b.frame !== a.frame + 1) continue;
    const da = turned(st(a), st(b)), v = b.drive.forward;
    if (b.drive.recoveries !== a.drive.recoveries) { jumpAtRec = da; recMove = Math.hypot(b.drive.x - a.drive.x, b.drive.y - a.drive.y); lastTick = Math.abs(a.drive.forward) / 60 / RF; }
    else if (v > 0.5) { fwd++; if (da <= 0) fwdWrong++; }
    else if (v < -0.5) { back++; if (da >= 0) backWrong++; }
  }
  check('전진 = 앞으로 굴림, 후진 = 거꾸로 굴림 (모든 프레임)', fwd > 50 && back > 20 && fwdWrong === 0 && backWrong === 0, `전진 ${fwd}(틀림 ${fwdWrong}) · 후진 ${back}(틀림 ${backWrong})`);
  // 복구 프레임의 회전은 직전 계산에서 남은 보간분(그 계산 이동량 이하)뿐이고, 옮겨진 거리만큼 돌지 않는다
  check('복구로 옮겨진 프레임: 옮겨진 거리만큼 바퀴가 돌지 않음 (직전 계산 이동분 이하)', jumpAtRec !== null && recMove > 1 && Math.abs(jumpAtRec) <= lastTick + 1e-9 && Math.abs(jumpAtRec) < recMove / RF / 10,
    `옮겨진 거리 ${recMove.toFixed(2)}m, 회전 ${jumpAtRec} rad (직전 계산분 ${lastTick.toFixed(4)})`);
  const L = dl.filter((f) => f.drive.steer < -0.9), Rr = dl.filter((f) => f.drive.steer > 0.9);
  check('왼쪽 조향 = 앞바퀴 왼쪽(−), 오른쪽 조향 = 오른쪽(+), 각도 = 보간한 조향 상태 × 20°', L.length > 5 && Rr.length > 5 && L.every((f) => st(f).steerAngle < -0.3) && Rr.every((f) => st(f).steerAngle > 0.3)
    && dl.every((f) => Math.abs(st(f).steerAngle - steerAngle(f.drive.steerPrev + (f.drive.steerCur - f.drive.steerPrev) * Math.min(1, Math.max(0, f.drive.alpha)))) < 1e-9), `왼쪽 ${L.length} · 오른쪽 ${Rr.length}`);
  const end = dl.slice(-10);
  let endTurn = 0; for (let i = 1; i < end.length; i++) endTurn = Math.max(endTurn, Math.abs(turned(st(end[i - 1]), st(end[i]))));
  check('복구 뒤 정지: 바퀴 멈춤', endTurn === 0 && end.every((f) => f.drive.speed === 0), `최대 ${endTurn}`);
  s = await snap(D);
  check('단독 주행: 내 차 바퀴 4개, 그리기 호출 7 → 8회 (바퀴 1)', s.wheels.instances === 4 && s.calls === 7 + s.wheels.calls && s.wheels.calls === 1, `호출 ${s.calls}`);
  await D.context().close();

  // ---- 3b. 불규칙 프레임 (Codex v0.2.35 P3): 약 20km/h 로 달리며 60·30FPS 프레임 간격이 번갈아 오면 무늬 ↔ 흐림이 거의 매 프레임 바뀌었다
  {
    const E = await open('?view=3d&drive=1&dpr=1');
    // 약 20km/h 유지 입력 (화면 없는 같은 세션으로 미리 만든다: 느리면 살짝 가속, 빠르면 뗌)
    const hold = (() => {
      const Lq = createDriveLoop(track), out = [];
      Lq.frame(0, true);
      for (let t = 1; t <= 600; t++) { const f = { steer: 0, throttle: Lq.session.car.vx * Math.cos(Lq.session.car.heading) + Lq.session.car.vy * Math.sin(Lq.session.car.heading) < 20 / 3.6 ? 0.3 : 0, brake: 0 }; out.push(f); Lq.playInputs([f]); Lq.frame(t * (1000 / 60) + 0.001, true); }
      return out;
    })();
    await E.evaluate((l) => { window.__agp3d.setFrameStep([1000 / 60, 1000 / 30]); window.__agp3d.playInputs(l); }, hold);
    await E.waitForFunction(() => window.__agp3d.snapshot().drive.tick >= 300, null, { timeout: 60000 });
    const ir = await frames(E, 60);
    let flips = 0, back = 0;
    for (let i = 1; i < ir.length; i++) {
      if (st(ir[i]).front.blur !== st(ir[i - 1]).front.blur) flips++;
      if (turned(st(ir[i - 1]), st(ir[i])) <= 0) back++;
    }
    const kmh = ir.map((f) => f.drive.speed * 3.6);
    check('불규칙 프레임(60·30FPS 번갈아, 약 20km/h): 무늬 ↔ 흐림 전환 60프레임 중 1번 이하, 바퀴는 매 프레임 앞으로', flips <= 1 && back === 0 && Math.min(...kmh) > 15 && Math.max(...kmh) < 25,
      `전환 ${flips}, 뒤로 ${back}, 속도 ${Math.min(...kmh).toFixed(1)}~${Math.max(...kmh).toFixed(1)}km/h`);
    await E.context().close();
  }

  // ---- 4. 모형 차 8대 시험 경로(&mock=8): 모형 차도 바퀴가 있다 (바퀴 덩어리는 그대로 1~2회)
  const M = await open('?view=3d&drive=1&dpr=1&mock=8');
  s = await snap(M);
  check('&mock=8: 바퀴 32개, 그리기 호출 = 2-2c 14회 + 바퀴 1회', s.wheels.instances === 32 && s.calls === 15, `호출 ${s.calls}`);
  await M.context().close();

  check('콘솔 오류 0건', errors.length === 0, errors.slice(0, 2).join(' / '));
} catch (e) {
  check(`검사 실행 오류: ${e.stack || e.message}`, false);
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
