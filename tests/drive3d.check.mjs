// 3D-2 두 번째 세부 작업(?view=3d&drive=1): T-Cam 차를 실제 플레이어 주행(차량 ID car-0, 60Hz 물리)과 연결한 화면의 브라우저 검사 (Chromium).
// - 이 환경의 WebGL은 SwiftShader(소프트웨어)다. FPS는 실기기 성능이 아니다. iPad Safari·사지방 PC 검사를 대신하지 않는다.
// - 계산 순번 결과(위치·랩)는 화면 프레임 간격을 흉내(setFrameStep)해 30·60FPS에서 같은 입력을 재생하고 Node 기준값과 비교한다.
// - 손가락 입력은 CDP 터치 이벤트(실제 터치 이벤트 경로)로 보낸다. 실기기 손가락 입력은 아니다.
// 실행: node tests/drive3d.check.mjs   (SHOTDIR=폴더 를 주면 주행 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { carToWorld } from '../js/render/3d/car-model.js';
import { PALETTE } from '../js/render/3d/harbor-palette.js';
import { tcamPose, lerpPose } from '../js/render/3d/tcam.js';
import { createTestDriver } from './helpers/driver.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SRC = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8');
const VERSION = SRC.match(/VERSION = '([^']+)'/)[1];
const DRIVE_LABEL = SRC.match(/VIEW3D_DRIVE_LABEL = '([^']+)'/)[1];
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const SHOT = (name, buf) => { if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, name), buf); };
const logs = [];

async function open(viewport, { touch = false } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch });
  const page = await ctx.newPage();
  const log = { outside: [], failed: [], errors: [] };
  logs.push(log);
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}?view=3d&drive=1`);
  return { ctx, page, log };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const s = await snap(page); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(50); }
}
const probe = (page, spec) => page.evaluate((spec) => window.__agp3d.probe(spec), spec);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const camErr = (cam, pose) => { const q = tcamPose(pose); return Math.max(Math.abs(cam.x - q.x), Math.abs(cam.y - q.y), Math.abs(cam.height - q.height)); };
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

// Node 기준: 시작 전 정지 입력 k 회 + 같은 입력 목록
function reference(k, list) {
  const s = createSession(track, { carId: 'car-0' });
  let t = 0;
  for (let i = 0; i < k; i++) stepSession(s, makeInputFrame({ carId: 'car-0', tick: ++t, seq: t, steer: 0, throttle: 0, brake: 0 }));
  for (const d of list) stepSession(s, makeInputFrame({ carId: 'car-0', tick: ++t, seq: t, ...d }));
  return s;
}
// 재생 입력: 검사용 자동 운전자로 한 바퀴(랩 1회 기록) + 가속·제동 동시 1초 + 복구 요청 + 정지 0.5초
const LAP_SCRIPT = (() => {
  const s = createSession(track, { carId: 'car-0' });
  const decide = createTestDriver(track, P);
  const list = [];
  let t = 0;
  const push = (d) => { list.push(d); stepSession(s, makeInputFrame({ carId: 'car-0', tick: ++t, seq: t, ...d })); };
  while (s.lapTimes.length < 1) push(decide(s));
  for (let i = 0; i < 60; i++) push({ steer: 0, throttle: 1, brake: 1 });
  push({ steer: 0, throttle: 0, brake: 0, recover: true });
  for (let i = 0; i < 30; i++) push({ steer: 0, throttle: 0, brake: 0 });
  return list;
})();
// 코스 이탈: 오른쪽으로 2.5초 꺾어 잔디로 나간 뒤 손을 떼고 멈춤 → 3초 뒤 자동 복구 (session.js RECOVERY, 제안)
const OFF_SCRIPT = [...Array.from({ length: 150 }, () => ({ steer: 1, throttle: 1, brake: 0 })), ...Array.from({ length: 400 }, () => ({ steer: 0, throttle: 0, brake: 0 }))];

try {
  // ───────── 1. 같은 입력 재생: 화면 30·60FPS 흉내에서 위치·랩이 Node 기준값과 같음 ─────────
  for (const fps of [60, 30]) {
    const { ctx, page } = await open({ width: 640, height: 360 });
    await waitFor(page, (x) => x.status === 'running' && x.frames > 2);
    const k = await page.evaluate(({ ms, list }) => { const a = window.__agp3d; a.setFrameStep(ms); const k0 = a.snapshot().drive.tick; a.playInputs(list); return k0; }, { ms: 1000 / fps, list: LAP_SCRIPT });
    const s = await waitFor(page, (x) => x.drive.scriptLeft === 0, 240000);
    const ref = reference(k, LAP_SCRIPT);
    const d = s.drive;
    // 위치·방향·계산 순번·랩 수·복구 횟수는 완전히 같아야 한다. 랩 시간은 Node·Chromium 사이 부동소수점 마지막 자리(1e-14초) 차이가 있어 1e-9초 안이면 같다고 본다
    const lapDiff = d.lapTimes.length === ref.lapTimes.length ? Math.max(0, ...d.lapTimes.map((t, j) => Math.abs(t - ref.lapTimes[j]))) : Infinity;
    const same = d.tick === ref.tick && d.x === ref.car.x && d.y === ref.car.y && d.heading === ref.car.heading && d.lap === ref.lap
      && lapDiff < 1e-9 && d.recoveries === ref.recoveries && d.nextCp === ref.nextCp;
    check(`${fps}FPS 흉내: 같은 입력 ${LAP_SCRIPT.length}회 재생 → 위치·방향·랩·랩 시간·복구 횟수가 Node 기준과 같음 (가속·제동 동시, 복구 요청 포함)`, same,
      `시작 전 ${k}회 · 위치 ${d.x.toFixed(4)},${d.y.toFixed(4)} / 기준 ${ref.car.x.toFixed(4)},${ref.car.y.toFixed(4)} · 랩 ${d.lapTimes.map((t) => t.toFixed(4))} / ${ref.lapTimes.map((t) => t.toFixed(4))} (차이 ${lapDiff.toExponential(1)}초) · 복구 ${d.recoveries}`);
    await ctx.close();
  }

  // ───────── 2. 코스 이탈 → 자동 복구 직후 카메라 (30·60FPS 흉내) ─────────
  for (const fps of [60, 30]) {
    const { ctx, page } = await open({ width: 844, height: 390 });
    await waitFor(page, (x) => x.status === 'running' && x.frames > 2);
    const frames = await page.evaluate(({ ms, list, n }) => {
      const a = window.__agp3d; a.setFrameStep(ms); a.playInputs(list);
      return a.probe({ frames: n });
    }, { ms: 1000 / fps, list: OFF_SCRIPT, n: Math.ceil(OFF_SCRIPT.length / (fps === 60 ? 1 : 2)) + 20 });
    const i = frames.findIndex((f) => f.drive.recoveries > 0);
    const f = frames[i], before = frames[i - 1];
    const ok = i > 0 && before.drive.surface === 'grass' && dist(f.car.pose, f.drive) < (fps === 60 ? 1e-9 : 0.05) && camErr(f.camera, f.car.pose) < 1e-6
      && dist(before.car.pose, f.car.pose) > 5 && f.drive.surface === 'asphalt';
    check(`${fps}FPS 흉내: 잔디에서 멈춰 자동 복구된 첫 프레임에 차·T-Cam 이 복구 위치로 바로 이동 (보간으로 끌리지 않음)`, ok,
      i > 0 ? `복구 프레임 ${i} · 이동 ${dist(before.car.pose, f.car.pose).toFixed(1)}m · 그린 차↔물리 ${dist(f.car.pose, f.drive).toExponential(1)}m · 카메라 오차 ${camErr(f.camera, f.car.pose).toExponential(1)} · 직전 ${before.drive.surface}` : '복구 없음');
    // 모든 프레임에서 카메라 = 그린 차 자세의 T-Cam (흔들림 보정으로 따로 움직이지 않음), 그린 차는 물리 차에서 계산 1회 거리 이내
    // 그린 차 = 마지막 두 계산 자세(prev·cur) 사이의 보간점 (예측·늦은 따라가기 없음), 지금 계산 자세(cur) = 물리 차
    const lerpErr = Math.max(...frames.map((q) => { const m = lerpPose(q.drive.prev, q.drive.cur, q.drive.alpha); return Math.max(dist(m, q.car.pose), Math.abs(m.heading - q.car.pose.heading)); }));
    const curErr = Math.max(...frames.map((q) => Math.max(dist(q.drive.cur, q.drive), Math.abs(q.drive.cur.heading - q.drive.heading))));
    const gap = Math.max(...frames.map((q) => dist(q.drive.prev, q.drive.cur)));
    const cam = Math.max(...frames.map((q) => camErr(q.camera, q.car.pose)));
    check(`${fps}FPS 흉내: 매 프레임 카메라 = 차 자세의 T-Cam, 그린 차는 마지막 두 계산 사이(지금 계산 = 물리 차)`, cam < 1e-6 && lerpErr < 1e-9 && curErr === 0 && gap <= P.vmax / 60 + 1e-9,
      `카메라 오차 최대 ${cam.toExponential(1)} · 보간 오차 ${lerpErr.toExponential(1)} · 두 계산 사이 최대 ${gap.toFixed(3)}m`);
    await ctx.close();
  }

  // ───────── 3. 실제 입력 (키보드·버튼·터치·안전 해제), iPad 가로 크기 ─────────
  {
    const { ctx, page } = await open({ width: 1194, height: 834 }, { touch: true });
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3);
    check(`?view=3d&drive=1: T-Cam·차량 ID car-0(사람)·라벨 '${DRIVE_LABEL}'·버전 ${VERSION}, 출발 위치에 정지`, s.view === 'tcam' && s.car?.id === 'car-0' && s.car.driver === 'human' && s.car.visible && s.label === DRIVE_LABEL && s.version === VERSION && s.drive.carId === 'car-0' && s.drive.speed === 0,
      `${s.view} ${s.car?.id} ${s.car?.driver} ${s.label}`);
    if (s.infoOpen) await page.click('#view3d-info-toggle');
    const vis = await page.evaluate(() => ['#view3d #pads', '#view3d-drive', '[data-control="left"]', '[data-control="throttle"]', '#view3d-pause', '#view3d-recover', '#view3d-auto']
      .map((q) => { const e = document.querySelector(q); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 40 && getComputedStyle(e).visibility !== 'hidden' && r.bottom <= innerHeight && r.right <= innerWidth; }));
    check('조작 버튼(◀ ▶ 브레이크 가속)과 정지·복구·자동 가속 버튼이 화면 안에 보임', vis.every(Boolean), vis.join(','));
    // 노즈 끝 부근 좌우 가시성 (출발 위치, 실제 주행 차): 끝 0.25m 뒤 노즈 윗면이 헤일로 기둥 좌우 모두 흰색, 끝 앞 바닥 좌우 도로색
    {
      const pose = s.car.pose, noseTop = (f) => 0.58 - 0.28 * ((f - 0.95) / 1.35);
      const pts = [[2.05, noseTop(2.05) - 0.005, -0.09], [2.05, noseTop(2.05) - 0.005, 0.09], [3.5, 0, -0.3], [3.5, 0, 0.3]].map((k) => carToWorld(pose, k));
      const pr = await probe(page, { world: pts });
      const asph = PALETTE.asphalt, ah = [1, 3, 5].map((k) => parseInt(asph.slice(k, k + 2), 16));
      const white = pr.world.slice(0, 2).every((p) => p.rgb && p.rgb.every((v) => v > 190));
      const road = pr.world.slice(2).every((p) => p.rgb && Math.hypot(p.rgb[0] - ah[0], p.rgb[1] - ah[1], p.rgb[2] - ah[2]) < 30);
      check('실제 주행 차: 노즈 끝 부근 좌우가 보임 (헤일로 기둥 좌우 흰색, 끝 앞 바닥 좌우 도로색, 좌우 순서 맞음)', white && road && pr.world[0].u < 0.5 && pr.world[1].u > 0.5,
        pr.world.map((p) => `${p.u.toFixed(3)}:${p.rgb}`).join(' / '));
    }
    SHOT('3d-2-drive-start.png', await page.screenshot());

    // 키보드 가속 (W)
    await page.keyboard.down('KeyW');
    s = await waitFor(page, (x) => x.drive.speed > 15, 8000);
    const pr = await probe(page, {});
    check('W 가속: 입력 프레임 가속 1, 차가 앞으로 달림, 카메라가 실제 차를 따라감', s.drive.input.throttle === 1 && s.drive.frameInput.throttle === 1 && s.drive.forward > 15 && camErr(pr.camera, pr.car.pose) < 1e-6 && dist(pr.car.pose, pr.drive) <= pr.drive.speed / 60 + 1e-6,
      `${(s.drive.speed * 3.6).toFixed(0)} km/h · 카메라 오차 ${camErr(pr.camera, pr.car.pose).toExponential(1)}`);
    SHOT('3d-2-drive-moving.png', await page.screenshot());
    // 가속 + 제동 동시 → 제동 우선 (속도 줄어듦)
    await page.keyboard.down('KeyS');
    const a = await snap(page); await wait(400); const b = await snap(page);
    check('W+S 동시: 입력은 가속 1·제동 1, 경기 계산이 제동 우선 (0.4초 동안 감속)', b.drive.frameInput.throttle === 1 && b.drive.frameInput.brake === 1 && b.drive.speed < a.drive.speed - 3,
      `${a.drive.speed.toFixed(1)} → ${b.drive.speed.toFixed(1)} m/s`);
    await page.keyboard.up('KeyW');
    // 제동 유지 → 멈춘 뒤 0.5초 더 누르면 후진
    s = await waitFor(page, (x) => x.drive.forward < -0.5, 10000);
    check('S 유지: 멈춘 뒤 0.5초 더 누르면 후진 (기존 물리 그대로)', s.drive.forward < -0.5 && s.drive.reverseHold >= 0.5, `앞방향 속도 ${s.drive.forward.toFixed(2)} · 누른 시간 ${s.drive.reverseHold.toFixed(2)}초`);
    await page.keyboard.up('KeyS');
    s = await snap(page);
    check('키를 모두 떼면 입력 0', s.drive.input.steer === 0 && s.drive.input.throttle === 0 && s.drive.input.brake === 0, JSON.stringify(s.drive.input));
    // 조향 (A·D)
    await page.keyboard.down('KeyA'); await wait(100);
    s = await snap(page);
    const steerL = s.drive.frameInput.steer;
    await page.keyboard.up('KeyA'); await page.keyboard.down('ArrowRight'); await wait(100);
    s = await snap(page);
    check('A = 왼쪽 −1, → = 오른쪽 +1 (입력 프레임)', steerL === -1 && s.drive.frameInput.steer === 1, `${steerL} / ${s.drive.frameInput.steer}`);
    await page.keyboard.up('ArrowRight');

    // 자동 가속
    await page.click('#view3d-auto');
    const a2 = await snap(page); await wait(600); let b2 = await snap(page);
    check('자동 가속 켬: 손을 대지 않아도 가속 1, 앞으로 빨라짐', a2.drive.autoAccel && b2.drive.input.throttle === 1 && b2.drive.frameInput.throttle === 1 && b2.drive.forward > Math.max(0, a2.drive.forward) + 2,
      `${a2.drive.forward.toFixed(1)} → ${b2.drive.forward.toFixed(1)} m/s`);
    await page.keyboard.down('KeyS'); await wait(80);
    const c2 = await snap(page);
    await page.keyboard.up('KeyS'); await wait(80);
    b2 = await snap(page);
    check('자동 가속 중 S: 누르는 동안 가속 0·제동 1, 떼면 바로 가속 1', c2.drive.input.throttle === 0 && c2.drive.input.brake === 1 && b2.drive.input.throttle === 1 && b2.drive.input.brake === 0);
    await page.click('#view3d-auto');
    s = await snap(page);
    check('자동 가속 끔: 입력 0으로 돌아옴', !s.drive.autoAccel && s.drive.input.throttle === 0, JSON.stringify(s.drive.input));

    // 복구 버튼 → 첫 프레임에 카메라가 복구 위치
    {
      const r0 = (await snap(page)).drive.recoveries;
      const pending = probe(page, { frames: 30 });
      await page.click('#view3d-recover');
      const fr = await pending;
      const i = fr.findIndex((q) => q.drive.recoveries > r0), f = fr[i];
      check('↺ 복구 버튼: 복구 횟수 +1, 복구된 첫 프레임에 차·T-Cam 이 새 위치 (그린 차↔물리 0.05m 이내)', i >= 0 && f.drive.recoveries === r0 + 1 && dist(f.car.pose, f.drive) < 0.05 && camErr(f.camera, f.car.pose) < 1e-6,
        i >= 0 ? `프레임 ${i} · ${dist(f.car.pose, f.drive).toExponential(1)}m` : '복구 없음');
    }
    await page.keyboard.press('KeyR');
    s = await waitFor(page, (x) => x.drive.recoveries >= 2, 3000);
    check('R 키로도 복구 (2D 와 같음)', s.drive.recoveries >= 2, `복구 ${s.drive.recoveries}`);

    // Esc 정지·재개
    await page.keyboard.press('Escape');
    s = await snap(page); await wait(400); let s2 = await snap(page);
    check('Esc: 정지 (계산 순번 멈춤)', s.drive.paused && s2.drive.tick === s.drive.tick, `${s.drive.tick} → ${s2.drive.tick}`);
    await page.keyboard.press('Escape'); await wait(300);
    s2 = await snap(page);
    check('Esc 다시: 재개 (계산 순번 진행)', !s2.drive.paused && s2.drive.tick > s.drive.tick);

    // 멀티터치 (CDP 터치 이벤트)
    const cdp = await ctx.newCDPSession(page);
    const center = async (sel) => { const r = await page.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const L = { ...(await center('[data-control="left"]')), id: 1 }, T = { ...(await center('[data-control="throttle"]')), id: 2 };
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const onCls = () => page.evaluate(() => [...document.querySelectorAll('#pads [data-control].on')].map((e) => e.dataset.control).sort().join(','));
    await touch('touchStart', [L]); await touch('touchStart', [L, T]);
    s = await snap(page);
    check('터치: 왼손 ◀ + 오른손 가속 동시 (손가락 2개, 버튼 켜짐 표시)', s.drive.input.steer === -1 && s.drive.input.throttle === 1 && s.drive.pointers === 2 && (await onCls()) === 'left,throttle', JSON.stringify(s.drive.input));
    await touch('touchEnd', [T]);
    s = await snap(page);
    check('터치: 가속 손가락만 떼면 조향 −1 유지, 가속 0', s.drive.input.steer === -1 && s.drive.input.throttle === 0 && s.drive.pointers === 1 && (await onCls()) === 'left', JSON.stringify(s.drive.input));
    await touch('touchEnd', [L]);
    s = await snap(page);
    check('터치: 모두 떼면 입력 0', s.drive.input.steer === 0 && s.drive.input.throttle === 0 && s.drive.pointers === 0 && (await onCls()) === '');
    await touch('touchStart', [L]); await touch('touchStart', [L, T]);
    await touch('touchCancel', []);
    s = await snap(page);
    check('터치 취소(touchCancel): 두 손가락 입력 모두 0, 남은 손가락 0', s.drive.input.steer === 0 && s.drive.input.throttle === 0 && s.drive.pointers === 0 && (await onCls()) === '', JSON.stringify(s.drive.input));

    // 창 포커스 잃음(blur): 키·손가락 모두 비움
    await page.keyboard.down('KeyW');
    await touch('touchStart', [L]);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    s = await snap(page);
    check('창 포커스 잃음(blur): 누르던 키·손가락 입력 모두 0', s.drive.input.throttle === 0 && s.drive.input.steer === 0 && s.drive.pointers === 0, JSON.stringify(s.drive.input));
    await touch('touchEnd', [L]);
    await page.keyboard.up('KeyW');

    // 탭 숨김 → 복귀: 입력 비움, 숨긴 동안 계산 없음, 돌아와서 밀린 시간을 따라잡지 않음
    await page.keyboard.down('KeyW'); await wait(100);
    await setHidden(page, true);
    s = await snap(page); await wait(600); s2 = await snap(page);
    check('탭 숨김: 입력 0, 그리기·계산 멈춤', s.status === 'hidden' && s.drive.input.throttle === 0 && s2.drive.tick === s.drive.tick, `${s.status} ${s.drive.tick} → ${s2.drive.tick}`);
    await page.keyboard.up('KeyW');
    await setHidden(page, false);
    await wait(250);
    const s3 = await snap(page);
    check('탭 복귀: 다시 실행, 숨긴 0.6초를 몰아서 계산하지 않음 (0.25초 동안 계산 30회 미만)', s3.status === 'running' && s3.drive.tick > s2.drive.tick && s3.drive.tick - s2.drive.tick < 30 && s3.drive.input.throttle === 0,
      `복귀 뒤 0.25초 계산 ${s3.drive.tick - s2.drive.tick}회`);

    // 화면 회전: 세로 → 정지·입력 비움·안내, 가로로 돌아와도 직접 재개
    await page.keyboard.down('KeyW'); await wait(100);
    await page.setViewportSize({ width: 834, height: 1194 });
    s = await waitFor(page, (x) => x.drive.portrait, 3000); await wait(400); s2 = await snap(page);
    const note = await page.evaluate(() => !document.getElementById('view3d-rotate').hidden);
    check('세로로 돌림: 정지·입력 0·회전 안내 표시, 계산 멈춤', s.drive.paused && s.drive.input.throttle === 0 && note && s2.drive.tick === s.drive.tick, `${s.drive.tick} → ${s2.drive.tick}`);
    await page.keyboard.up('KeyW');
    await page.setViewportSize({ width: 1194, height: 834 });
    s = await waitFor(page, (x) => !x.drive.portrait, 3000);
    const note2 = await page.evaluate(() => !document.getElementById('view3d-rotate').hidden);
    check('가로로 돌아옴: 안내 사라짐, 정지 상태 유지 (직접 재개)', !s.drive.portrait && s.drive.paused && !note2);
    await page.click('#view3d-pause'); await wait(300);
    s2 = await snap(page);
    check('▶ 재개 버튼: 계산 다시 진행', !s2.drive.paused && s2.drive.tick > s.drive.tick);
    await ctx.close();
  }

  // ───────── 4. 순회 모드(기존 검사 화면)는 그대로: ?view=3d&cam=tcam 은 표시용 순회 차(p1), 조작 버튼 없음 ─────────
  {
    const ctx = await browser.newContext({ viewport: { width: 1194, height: 834 } });
    const page = await ctx.newPage();
    await page.goto(`${origin}${BASE}?view=3d&cam=tcam`);
    const s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3);
    const pads = await page.evaluate(() => { const e = document.getElementById('pads'); return !!e && !!e.closest('#view3d'); });
    check('?view=3d&cam=tcam 은 기존 그대로 (순회 차 p1, 주행 정보 없음, 조작 버튼을 3D 화면에 넣지 않음)', s.car.id === 'p1' && s.car.driver === 'tour' && s.drive === null && !pads, `${s.car.id} ${s.car.driver}`);
    await ctx.close();
  }
  const all = logs.flatMap((l) => [...l.errors, ...l.outside, ...l.failed]);
  check('모든 주행 화면에서 콘솔 오류 0건, 외부 요청·요청 실패·404 0건', all.length === 0, all.join(', '));
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
