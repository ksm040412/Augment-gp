// 3D-3a 콕핏 시점 브라우저 검사 (Chromium). T-Cam ↔ 콕핏 전환, 실제 주행 연결, 시야(거리판·코너·노즈·앞바퀴·헤일로), 깊이.
// - 이 환경의 WebGL은 SwiftShader(소프트웨어)다. FPS는 실기기 성능이 아니다. iPad Safari·사지방 PC 검사를 대신하지 않는다.
// - 콕핏 구도 계산 자체는 tests/stage3d-3a.test.mjs 가 화면 없이 검사한다. 여기서는 실제로 그려진 화면과 주행 연결을 본다.
// - 손가락 입력은 CDP 터치 이벤트, 화면 손실은 WEBGL_lose_context 흉내다 (실기기 아님).
// 실행: node tests/cockpit3d.check.mjs   (SHOTDIR=폴더 를 주면 같은 위치의 T-Cam·콕핏 비교 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { PALETTE } from '../js/render/3d/harbor-palette.js';
import { BOARD, curbPlan } from '../js/render/3d/track-geometry.js';
import { brakeBoardPoints } from '../js/render/track-view.js';
import { buildCarModel, carToWorld, CAR_DIM } from '../js/render/3d/car-model.js';
import { LIVERIES, DEFAULT_LIVERY } from '../js/render/3d/car-livery.js';
import { COCKPIT, cockpitFov, cockpitPose } from '../js/render/3d/cockpit.js';
import { tcamPose, lerpPose } from '../js/render/3d/tcam.js';
import { createTestDriver } from './helpers/driver.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const TRACK_DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(TRACK_DEF);
const MODEL = buildCarModel();
const EYE = MODEL.keyPoints.driverEye;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const SHOT = (name, buf) => { if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, name), buf); };
const logs = [];
const SCREENS = [[568, 320], [667, 375], [844, 390], [1194, 834], [1280, 720]];

async function open(viewport, query, { touch = false } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch });
  const page = await ctx.newPage();
  const log = { outside: [], failed: [], errors: [] };
  logs.push(log);
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}${query}`);
  return { ctx, page, log };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const s = await snap(page); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(50); }
}
async function holdAt(page, s) {
  const t = ((s % track.length) + track.length) % track.length;
  await page.evaluate((t) => window.__agp3d.holdTour(t), t);
  await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - t) < 1e-6, 5000);
  const f0 = (await snap(page)).frames; await waitFor(page, (x) => x.frames >= f0 + 2, 5000);
  return snap(page);
}
const closeInfo = async (page) => { if ((await snap(page)).infoOpen) await page.click('#view3d-info-toggle'); };
const setView = async (page, v) => { for (let k = 0; k < 8 && (await snap(page)).view !== v; k++) { await page.click('#view3d-cam'); await wait(120); } const f0 = (await snap(page)).frames; return waitFor(page, (x) => x.view === v && x.frames >= f0 + 2, 5000); };
const probe = (page, spec) => page.evaluate((spec) => window.__agp3d.probe(spec), spec);
const projW = (page, pts) => page.evaluate((pts) => pts.map((p) => window.__agp3d.project(p.x, p.y, p.h)), pts);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const camErr = (cam, q) => Math.max(Math.abs(cam.x - q.x), Math.abs(cam.y - q.y), Math.abs(cam.height - q.height));
const camFor = (view, pose) => (view === 'cockpit' ? cockpitPose(pose, EYE) : tcamPose(pose));
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

// 픽셀 분류 (tcam3d.check 와 같은 방식)
const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
const LIV = LIVERIES[DEFAULT_LIVERY].slots;
const REF = [['asphalt', PALETTE.asphalt], ['grass', PALETTE.grass], ['sea', PALETTE.sea], ['sky', PALETTE.sky], ['curbRed', PALETTE.curbRed], ['curbWhite', PALETTE.curbWhite],
  ['line', PALETTE.line], ['wall', PALETTE.wall], ['carDark', LIV.carbon], ['carDark', LIV.tire]].map(([k, h]) => [k, hex(h)]);
function kind(r, g, b) {
  if (g > 90 && b > 90 && Math.abs(g - b) < 25 && g - r > 60) return 'teal';
  let best = 'other', bd = 30;
  for (const [k, c] of REF) { const d = Math.hypot(r - c[0], g - c[1], b - c[2]); if (d < bd) { bd = d; best = k; } }
  return best;
}
async function pixels(page) {
  const png = decodePng(await page.screenshot());
  const at = (u, v) => { const x = Math.min(png.width - 1, Math.max(0, Math.round(u * png.width))), y = Math.min(png.height - 1, Math.max(0, Math.round(v * png.height))), i = (y * png.width + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
  return { png, at, kindAt: (u, v) => kind(...at(u, v)) };
}
const inFrame = (p) => p.inFront && p.u > 0.01 && p.u < 0.99 && p.v > 0.01 && p.v < 0.99;
const noseTop = (f) => 0.58 - 0.28 * ((f - 0.95) / 1.35);

// 입력 재생 (drive3d.check 와 같은 자료)
function reference(k, list) {
  const s = createSession(track, { carId: 'car-0' });
  let t = 0;
  for (let i = 0; i < k; i++) stepSession(s, makeInputFrame({ carId: 'car-0', tick: ++t, seq: t, steer: 0, throttle: 0, brake: 0 }));
  for (const d of list) stepSession(s, makeInputFrame({ carId: 'car-0', tick: ++t, seq: t, ...d }));
  return s;
}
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
const OFF_SCRIPT = [...Array.from({ length: 150 }, () => ({ steer: 1, throttle: 1, brake: 0 })), ...Array.from({ length: 400 }, () => ({ steer: 0, throttle: 0, brake: 0 }))];

try {
  // ───────── 1. 시야: 같은 위치에서 T-Cam·콕핏 (자동 순회 차, 위치를 세워 둠) ─────────
  const boards = brakeBoardPoints(track, TRACK_DEF.brakeBoards);
  const T1 = curbPlan(track).corners.find((c) => c.id === 'T1');
  const sAt = (i) => track.cum[i];
  const ROADK = ['asphalt', 'line', 'curbRed', 'curbWhite'];
  // 코스 s 위치의 도로 가로 단면(가장자리 0.5m 안쪽, 1m 간격)을 투영해 화면 색을 읽는다
  const roadRow = async (page, pk, at) => {
    const p = poseAt(track, at), rx = -Math.sin(p.heading), ry = Math.cos(p.heading), hw = p.halfWidth - 0.5;
    const offs = []; for (let l = -hw; l <= hw + 1e-9; l += (2 * hw) / Math.max(4, Math.round(2 * hw))) offs.push(l);
    const pts = await projW(page, offs.map((l) => ({ x: p.x + rx * l, y: p.y + ry * l, h: 0 })));
    const kinds = pts.map((q) => (inFrame(q) ? pk.kindAt(q.u, q.v) : 'out'));
    const seenAt = pts.filter((q, k) => ROADK.includes(kinds[k]));
    return { kinds, seen: seenAt.length, leftSeen: seenAt.some((q) => q.u < 0.5), rightSeen: seenAt.some((q) => q.u > 0.5), minV: Math.min(...pts.filter(inFrame).map((q) => q.v)) };
  };
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page, log } = await open({ width: w, height: h }, '?view=3d&cam=cockpit');
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3);
    await closeInfo(page);
    s = await holdAt(page, 300);
    check(`${tag} ?view=3d&cam=cockpit: 콕핏으로 시작, 차 보임, 화각 ${cockpitFov(w / h)}°·near ${COCKPIT.near}m, 카메라 = 차 눈 위치`, s.view === 'cockpit' && s.car.visible && Math.abs(s.car.fov - cockpitFov(w / h)) < 1e-9 && s.car.near === COCKPIT.near
      && camErr(s.camera, cockpitPose(s.car.pose, EYE)) < 1e-6, `${s.view} fov ${s.car.fov} near ${s.car.near}`);
    const pose = s.car.pose;
    const pk = await pixels(page);
    // 앞바퀴 양쪽 윗면 (타이어 색), 좌우 반전 없음
    const fw = MODEL.keyPoints.frontWheelTopR;
    const [wl, wr] = await projW(page, [carToWorld(pose, [fw[0], fw[1] - 0.02, -fw[2]]), carToWorld(pose, [fw[0], fw[1] - 0.02, fw[2]])]);
    check(`${tag} 콕핏: 앞바퀴 양쪽 윗면이 화면 안 (타이어 색), 왼쪽은 왼쪽`, inFrame(wl) && inFrame(wr) && pk.kindAt(wl.u, wl.v) === 'carDark' && pk.kindAt(wr.u, wr.v) === 'carDark' && wl.u < 0.5 && wr.u > 0.5,
      `${wl.u.toFixed(3)}:${pk.kindAt(wl.u, wl.v)} / ${wr.u.toFixed(3)}:${pk.kindAt(wr.u, wr.v)}`);
    // 흰 노즈: 헤일로 가운데 기둥 좌우 (기둥은 유지, 사용자 결정)
    const [nl, nr] = await projW(page, [carToWorld(pose, [1.8, noseTop(1.8) - 0.005, -0.12]), carToWorld(pose, [1.8, noseTop(1.8) - 0.005, 0.12])]);
    const cl = pk.at(nl.u, nl.v), cr = pk.at(nr.u, nr.v);
    check(`${tag} 콕핏: 흰 노즈가 헤일로 기둥 좌우로 보임`, inFrame(nl) && inFrame(nr) && cl.every((c) => c > 190) && cr.every((c) => c > 190), `왼 ${cl} (${Math.round((0.5 - nl.u) * w)}px) / 오 ${cr}`);
    // 헤일로 윗고리는 보이고(카본), 고리 아래로 하늘·먼 도로가 열려 있음.
    // 가운데 기둥은 사용자 결정으로 유지하므로, 도로는 중심선 한 점이 아니라 도로 폭 전체(가로 단면)로 본다.
    const [hl, hr] = await projW(page, [carToWorld(pose, [0.49, CAR_DIM.haloTop, -0.16]), carToWorld(pose, [0.49, CAR_DIM.haloTop, 0.16])]);
    const rows = [];
    for (const d of [60, 120, 200]) rows.push({ d, ...(await roadRow(page, pk, 300 + d)) });
    // 헤일로 고리는 작은 화면에서 몇 px 두께라 투영점 위아래 ±2px 안에서 카본 색을 찾는다
    // 위쪽 버튼(진단·카메라·2D)에 덮인 점은 3D 그림이 아니므로 'ui'로 따로 적는다 (568×320 오른쪽 고리 = 카메라 버튼 아래)
    const onCanvas = await page.evaluate((qs) => qs.map((q) => document.elementFromPoint(q.u * innerWidth, q.v * innerHeight)?.id === 'view3d-canvas'), [hl, hr]);
    const ringAt = (q, k0) => (!onCanvas[k0] ? 'ui' : [-2, -1, 0, 1, 2].some((k) => pk.kindAt(q.u, q.v + k / h) === 'carDark'));
    const skyV = Math.min(...rows.map((r) => r.minV)) - 0.08, skyL = pk.kindAt(0.3, skyV), skyR = pk.kindAt(0.7, skyV);
    check(`${tag} 콕핏: 헤일로 윗고리 보임, 고리 아래로 하늘이 열려 있고 앞 60·120·200m 도로가 모두 고리보다 아래`,
      [ringAt(hl, 0), ringAt(hr, 1)].every((r) => r !== false) && [ringAt(hl, 0), ringAt(hr, 1)].includes(true) && skyL === 'sky' && skyR === 'sky' && rows.every((r) => r.minV > hl.v + 0.05),
      `헤일로 ${ringAt(hl, 0)},${ringAt(hr, 1)} v ${hl.v.toFixed(3)} · 고리 아래 ${skyL},${skyR} · 도로 v ${rows.map((r) => r.minV.toFixed(3)).join('/')}`);
    const r60 = rows[0];
    check(`${tag} 콕핏: 앞 60m 도로가 헤일로 기둥 좌우 양쪽으로 보임 (120·200m 정면 중앙은 기둥 뒤, 기둥 유지 결정)`,
      r60.leftSeen && r60.rightSeen, rows.map((r) => `${r.d}m ${r.kinds.join(',')}`).join(' | '));
    // 그리기 호출: T-Cam 과 같음 (코스 6 + 차 1)
    check(`${tag} 콕핏 그리기 호출 7회 이하 (T-Cam 과 같음)`, s.calls >= 6 && s.calls <= 7, `호출 ${s.calls}`);
    if (w === 1194 || true) SHOT(`ck-${w}x${h}-straight.png`, await page.screenshot());

    // 제동 거리판 300/200/100: 각 판 35m 앞에서 좌우 판이 화면 안, 차·헤일로에 가리지 않음 (tcam3d.check 와 같은 기준)
    const bres = [];
    for (const d of TRACK_DEF.brakeBoards.distances) {
      await holdAt(page, TRACK_DEF.brakeBoards.cornerS - d - 35);
      const bp = await pixels(page);
      for (const b of boards.filter((q) => q.dist === d)) {
        const rx = -Math.sin(b.heading), ry = Math.cos(b.heading), half = BOARD.width / 2, zc = BOARD.bottom + BOARD.height / 2;
        const [l, c, r, tp, bt] = await projW(page, [{ x: b.x - rx * half, y: b.y - ry * half, h: zc }, { x: b.x, y: b.y, h: zc }, { x: b.x + rx * half, y: b.y + ry * half, h: zc },
          { x: b.x, y: b.y, h: zc + BOARD.height / 2 }, { x: b.x, y: b.y, h: zc - BOARD.height / 2 }]);
        const W = bp.png.width, H = bp.png.height;
        const X0 = Math.min(l.u, r.u) * W, X1 = Math.max(l.u, r.u) * W, Y0 = tp.v * H, Y1 = bt.v * H;
        let n = 0, gray = 0, bright = 0;
        for (let y = Math.ceil(Y0 + 0.2 * (Y1 - Y0)); y < Y1 - 0.2 * (Y1 - Y0); y++) for (let x = Math.ceil(X0 + 0.2 * (X1 - X0)); x < X1 - 0.2 * (X1 - X0); x++) {
          const i = (y * W + x) * 4, R = bp.png.data[i], G = bp.png.data[i + 1], B = bp.png.data[i + 2];
          n++; if (Math.max(R, G, B) - Math.min(R, G, B) <= 16) gray++; if (R > 200 && G > 200 && B > 200) bright++;
        }
        bres.push({ d, inFrame: inFrame(c), on: n > 0 && gray / n >= 0.6 && bright / n >= 0.15, px: Math.round(Math.abs(r.u - l.u) * W) });
      }
      if (d === 300) SHOT(`ck-${w}x${h}-board300.png`, await page.screenshot());
    }
    const btxt = bres.map((o) => `${o.d}:${o.px}px${o.on ? '' : '·가림'}${o.inFrame ? '' : '·밖'}`).join(' ');
    check(`${tag} 콕핏 제동 거리판 300/200/100m: 각 판 35m 앞에서 좌우 6개 모두 화면 안, 차·헤일로에 가리지 않음`, bres.length === 6 && bres.every((o) => o.inFrame && o.on), btxt);
    // 1번 헤어핀 진입·출구 (tcam3d.check 와 같은 지점)
    for (const [name, carS, targets] of [['진입', sAt(T1.turnIn) - 40, [sAt(T1.turnIn), sAt(T1.turnIn) + 15, sAt(T1.apexFrom)]], ['출구', sAt(T1.apexTo) - 20, [sAt(T1.apexTo), (sAt(T1.apexTo) + sAt(T1.turnOut)) / 2, sAt(T1.turnOut)]]]) {
      await holdAt(page, carS);
      const cp = await pixels(page);
      // 각 지점의 도로 가로 단면 중 화면에 보이는 도로 칸 수 (기둥이 가리는 좁은 띠는 허용, 단면 전체가 가리면 실패)
      const secs = [];
      for (const t of targets) secs.push(await roadRow(page, cp, t));
      check(`${tag} 콕핏 1번 헤어핀 ${name}: ${name === '진입' ? '꺾이는 곳·정점' : '정점 끝·출구'} 도로 단면이 화면 안에 보이고 차·헤일로에 다 가리지 않음`,
        secs.every((r) => r.seen >= 2), targets.map((t, k) => `${Math.round(t)}m:${secs[k].kinds.join(',')}`).join(' | '));
      SHOT(`ck-${w}x${h}-hairpin-${name === '진입' ? 'entry' : 'exit'}.png`, await page.screenshot());
    }
    // 같은 위치 T-Cam 비교 화면 (기존 T-Cam 그대로)
    await setView(page, 'tcam');
    for (const [nm, at] of [['straight', 300], ['board300', TRACK_DEF.brakeBoards.cornerS - 300 - 35], ['hairpin-entry', sAt(T1.turnIn) - 40]]) { await holdAt(page, at); SHOT(`tc-${w}x${h}-${nm}.png`, await page.screenshot()); }
    s = await snap(page);
    check(`${tag} 카메라 버튼으로 T-Cam 으로 돌아오면 T-Cam 값 그대로 (near 0.5m)`, s.view === 'tcam' && s.car.near === 0.5 && camErr(s.camera, tcamPose(s.car.pose)) < 1e-6);
    // 다른 확인용 카메라에서는 차를 숨김 (기존 검사 화면 보존)
    s = await setView(page, 'overview');
    check(`${tag} 전체 카메라: 차 숨김, 기존 화각 60°·near 0.5m, 그리기 호출 6회`, !s.car.visible && s.car.fov === 60 && s.car.near === 0.5 && s.calls === 6, `${s.car.fov} ${s.car.near} ${s.calls}`);
    await ctx.close();
  }

  // ───────── 2. 같은 입력 재생: 콕핏·T-Cam 을 계속 바꿔도 위치·랩이 Node 기준과 같음 (30·60FPS 흉내) ─────────
  for (const fps of [60, 30]) {
    const { ctx, page } = await open({ width: 640, height: 360 }, '?view=3d&drive=1&cam=cockpit');
    await waitFor(page, (x) => x.status === 'running' && x.frames > 2);
    const k = await page.evaluate(({ ms, list }) => { const a = window.__agp3d; a.setFrameStep(ms); const k0 = a.snapshot().drive.tick; a.playInputs(list); return k0; }, { ms: 1000 / fps, list: LAP_SCRIPT });
    let toggles = 0;
    for (;;) { const s = await snap(page); if (s.drive.scriptLeft === 0) break; await page.keyboard.press('KeyC'); toggles++; await wait(300); }
    const s = await snap(page);
    const ref = reference(k, LAP_SCRIPT), d = s.drive;
    const lapDiff = d.lapTimes.length === ref.lapTimes.length ? Math.max(0, ...d.lapTimes.map((t, j) => Math.abs(t - ref.lapTimes[j]))) : Infinity;
    check(`${fps}FPS 흉내: 재생 중 C 로 시점 ${toggles}번 전환 → 위치·방향·계산 순번·랩·복구 횟수가 Node 기준과 같음 (랩 시간 1e-9초 안)`,
      toggles >= 4 && d.tick === ref.tick && d.x === ref.car.x && d.y === ref.car.y && d.heading === ref.car.heading && d.lap === ref.lap && lapDiff < 1e-9 && d.recoveries === ref.recoveries && d.nextCp === ref.nextCp,
      `위치 ${d.x.toFixed(4)},${d.y.toFixed(4)} / ${ref.car.x.toFixed(4)},${ref.car.y.toFixed(4)} · 랩 ${d.lapTimes.map((t) => t.toFixed(4))} (차이 ${lapDiff.toExponential(1)}초)`);
    await ctx.close();
  }

  // ───────── 3. 코스 이탈 → 자동 복구 직후: 콕핏·T-Cam 모두 첫 프레임에 복구 위치 ─────────
  for (const view of ['cockpit', 'tcam']) {
    const { ctx, page } = await open({ width: 844, height: 390 }, `?view=3d&drive=1&cam=${view}`);
    await waitFor(page, (x) => x.status === 'running' && x.frames > 2);
    const frames = await page.evaluate(({ list }) => { const a = window.__agp3d; a.setFrameStep(1000 / 60); a.playInputs(list); return a.probe({ frames: list.length + 20 }); }, { list: OFF_SCRIPT });
    const i = frames.findIndex((f) => f.drive.recoveries > 0), f = frames[i], before = frames[i - 1];
    const cam = Math.max(...frames.map((q) => camErr(q.camera, camFor(view, q.car.pose))));
    const lerpErr = Math.max(...frames.map((q) => dist(lerpPose(q.drive.prev, q.drive.cur, q.drive.alpha), q.car.pose)));
    check(`${view === 'cockpit' ? '콕핏' : 'T-Cam'}: 잔디에서 멈춰 자동 복구된 첫 프레임에 차·카메라가 복구 위치로 바로 이동, 매 프레임 카메라 = 차 자세의 ${view}`,
      i > 0 && before.drive.surface === 'grass' && dist(f.car.pose, f.drive) < 1e-9 && dist(before.car.pose, f.car.pose) > 5 && cam < 1e-6 && lerpErr < 1e-9,
      i > 0 ? `이동 ${dist(before.car.pose, f.car.pose).toFixed(1)}m · 카메라 오차 최대 ${cam.toExponential(1)} · 보간 오차 ${lerpErr.toExponential(1)}` : '복구 없음');
    await ctx.close();
  }

  // ───────── 4. 실제 입력으로 주행하며 전환 (화면 5종) ─────────
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page } = await open({ width: w, height: h }, '?view=3d&drive=1', { touch: true });
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
    await closeInfo(page);
    const vb = await page.evaluate(() => { const e = document.getElementById('view3d-view'); const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { text: e.textContent, ok: r.width >= 40 && r.height >= 40 && r.right <= innerWidth && r.bottom <= innerHeight && (top === e || e.contains(top)) }; });
    check(`${tag} 주행 모드 기본 시점 T-Cam, 시점 버튼('${vb.text}')이 화면 안·맨 위`, s.view === 'tcam' && vb.ok && vb.text.includes('콕핏'));
    // 정지 상태에서 20번 전환 (C 10번 + 버튼 10번): 물리 상태·입력·정지 상태 그대로
    await page.keyboard.down('KeyW'); await wait(500); await page.keyboard.up('KeyW');
    await page.keyboard.press('Escape');
    const a = (await snap(page)).drive;
    const views = [];
    for (let k = 0; k < 20; k++) { if (k % 2) await page.click('#view3d-view'); else await page.keyboard.press('KeyC'); views.push((await snap(page)).view); }
    await wait(300);
    const b = (await snap(page)).drive;
    const same = ['tick', 'x', 'y', 'heading', 'speed', 'lap', 'nextCp', 'lastCp', 'dist', 'recoveries', 'paused', 'autoAccel', 'pointers', 'pendingRecover'].every((key) => a[key] === b[key]) && JSON.stringify(a.input) === JSON.stringify(b.input) && JSON.stringify(a.lapTimes) === JSON.stringify(b.lapTimes);
    check(`${tag} 정지 중 C·버튼으로 20번 전환: 시점은 번갈아 바뀌고, 위치·속도·랩·체크포인트·경기 시간·입력·정지 상태 그대로`, same && views.every((v, k) => v === (k % 2 ? 'tcam' : 'cockpit')), views.slice(0, 4).join(','));
    await page.keyboard.press('Escape');
    // 콕핏으로 고속 주행 → 급제동 → 후진: 매 프레임 카메라 = 차 눈 위치
    await page.keyboard.press('KeyC');
    await page.keyboard.down('KeyW');
    s = await waitFor(page, (x) => x.drive.speed > 30, 12000);
    const hi = await probe(page, { frames: 20 });
    await page.keyboard.up('KeyW'); await page.keyboard.down('KeyS');
    const br = await probe(page, { frames: 20 });
    s = await waitFor(page, (x) => x.drive.forward < -0.5, 15000);
    const rv = await probe(page, { frames: 20 });
    await page.keyboard.up('KeyS');
    const all = [...hi, ...br, ...rv];
    const err = Math.max(...all.map((q) => camErr(q.camera, cockpitPose(q.car.pose, EYE))));
    check(`${tag} 콕핏 고속(${Math.round(hi[0].drive.speed * 3.6)}km/h)·급제동·후진: 매 프레임 카메라 = 그린 차 자세의 눈 위치, 그린 차 = 마지막 두 계산 사이`, all.every((q) => q.view === 'cockpit') && err < 1e-6
      && all.every((q) => dist(lerpPose(q.drive.prev, q.drive.cur, q.drive.alpha), q.car.pose) < 1e-9) && rv.at(-1).drive.forward < 0, `카메라 오차 ${err.toExponential(1)}`);
    // 멀티터치 중 시점 변경: 두 손가락(◀+가속) 누른 채 C 키와 세 번째 손가락으로 시점 버튼 → 입력·손가락 그대로
    const cdp = await ctx.newCDPSession(page);
    const center = async (sel) => { const r = await page.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const L = { ...(await center('[data-control="left"]')), id: 1 }, T = { ...(await center('[data-control="throttle"]')), id: 2 }, V = { ...(await center('#view3d-view')), id: 3 };
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await touch('touchStart', [L]); await touch('touchStart', [L, T]);
    const v0 = (await snap(page)).view;
    await page.keyboard.press('KeyC');
    const v1 = (await snap(page)).view;
    await touch('touchStart', [L, T, V]); await touch('touchEnd', [V]); await wait(150);
    s = await snap(page);
    check(`${tag} 두 손가락 누른 채 C 키·세 번째 손가락 시점 버튼: 시점 ${v0}→${v1}→${s.view}, 입력(◀ −1·가속 1)·손가락 2개 그대로`, v1 !== v0 && s.view === v0 && s.drive.input.steer === -1 && s.drive.input.throttle === 1 && s.drive.pointers === 2, JSON.stringify(s.drive.input) + ` 손가락 ${s.drive.pointers}`);
    await touch('touchEnd', [L, T]);
    if (s.view !== 'cockpit') await page.keyboard.press('KeyC');
    // 탭 이탈·복귀: 시점 유지, 입력 비움, 밀린 시간 따라잡지 않음
    await page.keyboard.down('KeyW'); await wait(100);
    await setHidden(page, true); const hd = await snap(page); await wait(500);
    await page.keyboard.up('KeyW');
    await setHidden(page, false); await wait(250);
    s = await snap(page);
    check(`${tag} 콕핏에서 탭 숨김 → 복귀: 입력 0, 시점 콕핏 유지, 다시 실행 (0.25초 계산 30회 미만)`, hd.drive.input.throttle === 0 && s.view === 'cockpit' && s.status === 'running' && s.drive.tick - hd.drive.tick < 30 && s.drive.tick > hd.drive.tick);
    // 화면 회전: 세로 → 정지, 시점 유지 → 가로 → 직접 재개
    await page.setViewportSize({ width: h, height: w });
    s = await waitFor(page, (x) => x.drive.portrait, 3000);
    await page.setViewportSize({ width: w, height: h });
    const back = await waitFor(page, (x) => !x.drive.portrait, 3000);
    await page.click('#view3d-pause'); await wait(250);
    const res = await snap(page);
    check(`${tag} 콕핏에서 화면 회전: 세로 정지 → 가로 정지 유지 → ▶ 재개, 시점 콕핏 유지`, s.drive.paused && back.drive.paused && !res.drive.paused && res.view === 'cockpit' && res.drive.tick > back.drive.tick);
    // WebGL 화면 손실: 손실 중 C 무효, 복구 → 다시 그리기 → 콕핏 그대로 그려짐 → 직접 재개
    await page.evaluate(() => { window.__lose = document.getElementById('view3d-canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
    s = await waitFor(page, (x) => x.status === 'lost', 5000);
    await page.keyboard.press('KeyC');
    const lv = await snap(page);
    await page.evaluate(() => window.__lose.restoreContext());
    await waitFor(page, (x) => x.restored >= 1, 5000);
    await page.click('#view3d-msg button:not([hidden]):has-text("다시 그리기")');
    await waitFor(page, (x) => x.status === 'running' && !x.msgShown, 5000);
    const pr = await probe(page, {});
    await page.click('#view3d-pause'); await wait(250);
    const after = await snap(page);
    check(`${tag} 콕핏에서 화면 손실: 손실 중 C 무효(시점 그대로), 복구 뒤 콕핏으로 다시 그려짐, ▶ 재개로 진행`, lv.view === 'cockpit' && pr.view === 'cockpit' && camErr(pr.camera, cockpitPose(pr.car.pose, EYE)) < 1e-6 && !after.drive.paused && after.drive.tick > s.drive.tick);
    await ctx.close();
  }

  // ───────── 5. 콕핏 직접 진입 주소 ─────────
  {
    const { ctx, page } = await open({ width: 1194, height: 834 }, '?view=3d&drive=1&cam=cockpit');
    const s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
    const t = await page.evaluate(() => document.getElementById('view3d-view').textContent);
    check('?view=3d&drive=1&cam=cockpit: 실제 주행을 콕핏으로 시작 (차량 ID car-0·사람), 시점 버튼은 T-Cam 으로 돌아가기', s.view === 'cockpit' && s.car.id === 'car-0' && s.car.driver === 'human' && t.includes('T-Cam'), `${s.view} ${t}`);
    SHOT('ck-drive-start-1194x834.png', await page.screenshot());
    await ctx.close();
  }
  const allLog = logs.flatMap((l) => [...l.errors, ...l.outside, ...l.failed]);
  check('모든 화면에서 콘솔 오류 0건, 외부 요청·요청 실패·404 0건', allLog.length === 0, allLog.slice(0, 5).join(', '));
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
