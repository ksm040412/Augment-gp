// 3D-3b 콕핏 임시 핸들·간단한 계기판·시야 브라우저 검사 (Chromium, 화면 5종). 실기기 검사를 대신하지 않는다.
// - 이 환경의 WebGL 은 SwiftShader(소프트웨어), 터치는 CDP 흉내다. FPS 는 실기기 성능이 아니다.
// - 핸들 형상·회전 계산은 tests/stage3d-3b.test.mjs 가 화면 없이 검사한다. 여기서는 실제로 그려진 화면과 주행 연결을 본다.
// 실행: node tests/cockpit3d-3b.check.mjs   (SHOTDIR=폴더 를 주면 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { WHEEL, wheelAngle, lerpSteer } from '../js/render/3d/cockpit-wheel.js';
import { COCKPIT } from '../js/render/3d/cockpit.js';
import { TCAM, tcamFov } from '../js/render/3d/tcam.js';
import { lapLabel } from '../js/ui/hud3d.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const TRACK_DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(TRACK_DEF);
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const SHOT = (name, buf) => { if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, name), buf); };
const logs = [];
const SCREENS = [[568, 320], [667, 375], [844, 390], [1194, 834], [1280, 720]];
const SPOTS = [['straight', 300], ['hairpin-entry', TRACK_DEF.brakeBoards.cornerS - 40]]; // 직선 · 1번 헤어핀 꺾이기 40m 앞
const FRONT_D = [10, 15, 20, 25, 30, 40, 60];
const HIDE_UI = '#view3d-bar,#view3d-info-body,#view3d-drive,#pads,#view3d-dash{visibility:hidden!important}';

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
  return { ctx, page };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const s = await snap(page); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(40); }
}
const nextFrames = async (page, n = 2) => { const f0 = (await snap(page)).frames; return waitFor(page, (x) => x.frames >= f0 + n, 5000); };
const probe = (page, spec) => page.evaluate((spec) => window.__agp3d.probe(spec), spec);
const call = (page, name, arg) => page.evaluate(([n, a]) => window.__agp3d[n](a), [name, arg]);
async function canvasShot(page) { await nextFrames(page, 2); return decodePng(await page.locator('#view3d-canvas').screenshot()); }
const changed = (a, b, k) => Math.max(Math.abs(a.data[4 * k] - b.data[4 * k]), Math.abs(a.data[4 * k + 1] - b.data[4 * k + 1]), Math.abs(a.data[4 * k + 2] - b.data[4 * k + 2])) > 12;
async function holdAt(page, s) {
  await call(page, 'holdTour', s);
  await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - s) < 1e-6, 5000);
  return nextFrames(page, 2);
}
// 핸들이 그림에서 바꾼 픽셀이 '원래 내 차가 그려진 픽셀'(경계 1px 여유) 안에만 있는지: A 전부 · B 핸들 숨김 · C 내 차·핸들 숨김
async function wheelMasks(page) {
  await call(page, 'setTestHide', {}); const A = await canvasShot(page);
  await call(page, 'setTestHide', { wheel: true }); const B = await canvasShot(page);
  await call(page, 'setTestHide', { car: true, wheel: true }); const C = await canvasShot(page);
  await call(page, 'setTestHide', {});
  const W = A.width, H = A.height, car = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) car[k] = changed(B, C, k) ? 1 : 0;
  let wheelPx = 0, outside = 0; const pts = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (!changed(A, B, k)) continue;
    wheelPx++;
    if (A.data[4 * k] < 90 && A.data[4 * k + 1] > 120 && A.data[4 * k + 2] > 120) pts.push(x); // 위쪽 가운데 청록 표시(topMark)
    let inCar = false;
    for (let dy = -1; dy <= 1 && !inCar; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W && car[yy * W + xx]) { inCar = true; break; } }
    if (!inCar) outside++;
  }
  // 핸들 위쪽 가운데 청록 표시의 가로 중심: 오른쪽으로 돌리면(시계 방향) 오른쪽으로 가야 한다.
  // (맨 윗줄로 재면 안 된다: 시계 방향이면 왼쪽 손잡이 끝이 가장 높이 올라간다. 흰 막대는 한쪽이 화면 아래로 잘려 중심이 치우친다)
  const topX = pts.length ? pts.reduce((a, x) => a + x, 0) / pts.length / W : NaN;
  return { W, H, car, wheelPx, outside, topX };
}
const centerPose = (s) => { const p = poseAt(track, s); return { x: p.x, y: p.y, heading: p.heading }; };

try {
  const carMasks = {};
  // ───────── 1. 순회 차 콕핏 (그림만): 핸들이 바깥 시야를 가리지 않음, 앞차 10~60m 보이는 면적 그대로 ─────────
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page } = await open({ width: w, height: h }, '?view=3d&cam=cockpit');
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3);
    await page.addStyleTag({ content: HIDE_UI });
    s = await holdAt(page, 300);
    check(`${tag} 콕핏: 임시 핸들 보임(순회 차 조향 0), 세로 화각 ${COCKPIT.vfov}° 규칙·기둥 불투명도 ${COCKPIT.pillarOpacity} 그대로`,
      s.car.wheel.visible && s.car.wheel.steer === 0 && s.car.pillar.opacity === 0.25 && s.car.pillar.seeThrough && Math.abs(s.car.fov - Math.max(50, s.car.fov)) < 1e-9,
      `핸들 ${s.car.wheel.visible} 화각 ${s.car.fov.toFixed(2)} 기둥 ${s.car.pillar.opacity}`);
    const lim = Math.ceil(0.00005 * w * h); // 경계선 부드럽게 칠하기(안티에일리어싱)로 생기는 몇 px 만 허용 (화면의 0.005%)
    const rows = [];
    for (const [nm, at] of SPOTS) {
      await holdAt(page, at);
      for (const st of [-1, 0, 1]) {
        await call(page, 'setWheelSteer', st);
        const m = await wheelMasks(page);
        rows.push({ nm, st, px: m.wheelPx, out: m.outside, topX: m.topX, ok: m.outside <= lim && m.wheelPx > 0.005 * w * h });
        if (nm === 'straight' && st === 0) carMasks[tag] = m;
        if (nm === 'straight' || st !== 0) SHOT(`wheel-${w}x${h}-${nm}-s${st}.png`, await page.locator('#view3d-canvas').screenshot());
      }
    }
    check(`${tag} 핸들은 원래 내 차가 그려진 곳 안에만 그려짐 (직선·헤어핀 앞 × 조향 −1·0·+1, 차 밖 ${lim}px 이하) — 바깥 시야 손실 없음`, rows.every((r) => r.ok),
      rows.map((r) => `${r.nm}/${r.st}: 핸들 ${(100 * r.px / (w * h)).toFixed(1)}% 밖 ${r.out}px`).join(' · '));
    const turn = SPOTS.map(([nm]) => rows.filter((r) => r.nm === nm).map((r) => r.topX));
    check(`${tag} 그려진 핸들 방향: 조향 +1이면 위쪽 청록 표시가 오른쪽, −1이면 왼쪽 (직선·헤어핀 앞)`, turn.every(([l, c, r]) => l < c - 0.005 && r > c + 0.005),
      turn.map((t) => t.map((x) => x.toFixed(3)).join('/')).join(' · '));
    // 앞차 10~60m: 같은 차선 정지 앞차의 보이는 픽셀 수가 핸들이 있어도 그대로 (핸들 최대로 꺾음 = 가장 넓게 가린 상태)
    await holdAt(page, 300);
    await call(page, 'setWheelSteer', 1);
    const fr = [];
    for (const d of FRONT_D) {
      const area = async (hideWheel) => {
        await call(page, 'setTestHide', { wheel: hideWheel });
        await call(page, 'setTestCar', null); const a = await canvasShot(page);
        await call(page, 'setTestCar', centerPose(300 + d)); const b = await canvasShot(page);
        let n = 0; for (let k = 0; k < a.width * a.height; k++) if (changed(a, b, k)) n++;
        return n;
      };
      const withW = await area(false), noW = await area(true);
      fr.push({ d, withW, noW });
    }
    await call(page, 'setTestCar', null); await call(page, 'setTestHide', {}); await call(page, 'setWheelSteer', null);
    check(`${tag} 앞차 10·15·20·25·30·40·60m: 핸들을 끝까지 꺾어도 앞차가 보이는 픽셀 수가 핸들 없을 때와 같음 (±0.5%)`,
      fr.every((r) => r.noW > 0 && Math.abs(r.withW - r.noW) <= Math.max(2, 0.005 * r.noW)), fr.map((r) => `${r.d}m ${r.withW}/${r.noW}`).join(' '));
    await ctx.close();
  }

  // ───────── 2. 실제 주행 콕핏 (터치 지원): 계기판·핸들 연결, 버튼 겹침, T-Cam 유지, 후진, 복구, 화면 손실 ─────────
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page } = await open({ width: w, height: h }, '?view=3d&drive=1&cam=cockpit', { touch: true });
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive && x.drive.dash);
    check(`${tag} 주행 모드: 진단 창은 접힌 채 시작 (시야 개선), 요약 버튼에 상태 표시`, !s.infoOpen && (await page.getAttribute('#view3d-info-toggle', 'aria-expanded')) === 'false',
      await page.textContent('#view3d-info-toggle'));
    // 계기판 위치: 화면 안, 조작 버튼·위쪽 버튼과 겹치지 않음, 원래 내 차(운전석 테두리)가 가리던 자리 위
    const boxes = await page.evaluate(() => Object.fromEntries(['#view3d-dash', '#pads .cluster.left', '#pads .cluster.right', '#view3d-drive', '#view3d-bar', '#view3d-info-toggle'].map((q) => {
      const r = document.querySelector(q).getBoundingClientRect(); return [q, { l: r.left, t: r.top, r: r.right, b: r.bottom }];
    })));
    const D = boxes['#view3d-dash'];
    const hit = (a, c) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
    const others = ['#pads .cluster.left', '#pads .cluster.right', '#view3d-drive', '#view3d-info-toggle'].filter((q) => hit(D, boxes[q]));
    const gaps = [D.l - boxes['#pads .cluster.left'].r, boxes['#pads .cluster.right'].l - D.r];
    const m = carMasks[tag];
    let inCar = 0, all = 0;
    for (let y = Math.ceil(D.t); y < Math.floor(D.b); y++) for (let x = Math.ceil(D.l); x < Math.floor(D.r); x++) { all++; if (m.car[y * m.W + x]) inCar++; }
    const font = await page.evaluate(() => ['.speed', '.small'].map((q) => parseFloat(getComputedStyle(document.querySelector(`#view3d-dash ${q}`)).fontSize)));
    check(`${tag} 계기판: 화면 아래 가운데, 조작·위쪽 버튼과 겹치지 않음, 98% 이상이 원래 내 차가 가리던 자리 (도로 안 가림), 글자 속도 ${font[0]}px·랩 ${font[1]}px`,
      s.drive.dash.shown && others.length === 0 && D.l >= 0 && D.r <= w && D.b <= h && gaps.every((g) => g >= 4) && inCar / all >= 0.98 && font[0] >= 24 && font[1] >= 12,
      `상자 ${Math.round(D.l)},${Math.round(D.t)}~${Math.round(D.r)},${Math.round(D.b)} · 좌우 여유 ${gaps.map(Math.round).join('/')}px · 차 자리 ${(100 * inCar / all).toFixed(1)}% · 겹침 ${others.join(',') || '없음'}`);
    // 시점 전환: T-Cam 에서는 계기판·핸들 숨김, T-Cam 화각 50° 규칙·기둥 불투명 그대로
    await page.keyboard.press('KeyC'); await nextFrames(page, 3);
    const tc = await snap(page);
    await page.keyboard.press('KeyC'); await nextFrames(page, 3);
    const ck = await snap(page);
    // 3D-3c: 계기판은 T-Cam 에서도 보인다(같은 자리). 핸들은 콕핏에서만
    check(`${tag} T-Cam: 핸들 숨김·계기판 보임(3D-3c), 세로 화각 ${TCAM.vfov}° 규칙(${tcamFov(w / h).toFixed(1)}°) 그대로, 기둥 불투명 · 콕핏으로 돌아오면 핸들 다시 보임`,
      tc.view === 'tcam' && tc.drive.dash.shown && !tc.car.wheel.visible && Math.abs(tc.car.fov - tcamFov(w / h)) < 1e-9 && TCAM.vfov === 50 && !tc.car.pillar.seeThrough
      && ck.view === 'cockpit' && ck.drive.dash.shown && ck.car.wheel.visible, `T-Cam 호출 ${tc.calls}·삼각형 ${tc.triangles} / 콕핏 호출 ${ck.calls}·삼각형 ${ck.triangles}`);
    // 출발 위치(결승선 20m 뒤, 정지): 계기판 0 km/h · '결승선 전' (3D-3c: 잠금 '출발 대기'와 구분, Codex 3D-3b 검토 P3)
    check(`${tag} 출발 위치 계기판: 속도 ${ck.drive.dash.speed} km/h · '${ck.drive.dash.lap}' (물리 상태와 같음, 잠금 없음)`, ck.drive.dash.speed === String(Math.round(Math.abs(ck.drive.speed) * 3.6))
      && !ck.drive.locked && ck.drive.dash.lap === lapLabel(ck.drive) && ck.drive.dash.lap === '결승선 전' && !ck.drive.dash.rev);
    // 아래는 실제 키보드 경로를 그대로 쓰되, 실제 시간(ms)을 기다리지 않고 '물리 상태 조건'이 될 때까지 기다린다 (Codex 3D-3b 검토 P3:
    // 느린 환경에서 1.5초 가속으로 20 km/h 에 못 미치거나 0.3초 조향으로 0.5 에 못 미쳐 실패). 조건 값·오차 기준은 그대로다.
    // 가속: 속력 8 m/s(28.8 km/h) 넘을 때까지 W → 오른쪽 조향 상태 0.3 넘을 때까지 D → 그 뒤 30프레임 핸들 = 물리 조향 상태(보간) × 40°
    await page.keyboard.down('KeyW');
    const acc = await waitFor(page, (x) => x.drive.speed > 8, 30000);
    await page.keyboard.down('KeyD');
    await waitFor(page, (x) => x.drive.steerCur > 0.3, 10000);
    const fs = await probe(page, { frames: 30 });
    await page.keyboard.up('KeyD');
    const err = Math.max(...fs.map((q) => Math.abs(q.wheel.angle - wheelAngle(lerpSteer(q.drive.steerPrev, q.drive.steerCur, q.drive.alpha)))));
    const last = fs.at(-1);
    check(`${tag} 오른쪽 조향: 30프레임 모두 핸들 각도 = 물리 조향 상태(보간) × ${WHEEL.maxAngle}°, 오른쪽(+)으로 돔`, fs.length === 30 && err < 1e-9 && last.wheel.steer > 0.3 && last.wheel.angle > 0,
      `최대 오차 ${err.toExponential(1)} · 조향 ${last.wheel.steer.toFixed(2)} → ${(last.wheel.angle * 180 / Math.PI).toFixed(1)}°`);
    s = await snap(page);
    // (1) 속도 일치: 같은 순간의 계기판 글자 = 물리 속력 × 3.6 반올림 (계산은 그리기 반복 안에서만 진행되고 계기판은 매 프레임 계산 뒤 고친다)
    check(`${tag} 주행 중 계기판 속도 일치: ${s.drive.dash.speed} km/h = 물리 속력 ${s.drive.speed.toFixed(2)} m/s × 3.6 반올림, 랩 '${s.drive.dash.lap}' = 물리 상태 글자, 기어·RPM 칸 없음`,
      s.drive.dash.speed === String(Math.round(Math.abs(s.drive.speed) * 3.6)) && s.drive.dash.lap === lapLabel(s.drive) && s.drive.dash.lap !== '출발 전'
      && !(await page.textContent('#view3d-dash')).match(/rpm|기어|gear/i));
    // (2) 주행 속도 조건: 속력 8 m/s 에 도달한 '그 순간'의 스냅숏에서 계기판도 같은 값이고 20 km/h 초과.
    // (조향을 끝까지 꺾은 뒤에는 느린 화면에서 차가 잔디·벽 쪽으로 가며 느려질 수 있어 그 시점으로 재지 않는다)
    check(`${tag} 주행 속도 조건: W 로 속력 ${acc.drive.speed.toFixed(1)} m/s (> 8) 도달한 순간 계기판 ${acc.drive.dash.speed} km/h (= 속력 × 3.6, > 20)`,
      acc.drive.speed > 8 && acc.drive.dash.speed === String(Math.round(Math.abs(acc.drive.speed) * 3.6)) && Number(acc.drive.dash.speed) > 20);
    if (w === 1194 || w === 568) SHOT(`dash-${w}x${h}-drive.png`, await page.screenshot());
    // 왼쪽 조향은 반대로 (조향 상태 −0.3 아래가 될 때까지 A)
    await page.keyboard.down('KeyA');
    await waitFor(page, (x) => x.drive.steerCur < -0.3, 10000);
    const lf = await probe(page, {});
    await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
    check(`${tag} 왼쪽 조향: 핸들 왼쪽으로 돔 (각도 < 0)`, lf.wheel.steer < -0.3 && lf.wheel.angle < 0, `${lf.wheel.steer.toFixed(2)} → ${(lf.wheel.angle * 180 / Math.PI).toFixed(1)}°`);
    // 후진: 정지 뒤 브레이크를 더 누르면 뒤로 → 계기판 '후진' 표시, 속도는 속력 그대로
    await page.keyboard.down('KeyS');
    s = await waitFor(page, (x) => x.drive.forward < -0.5, 30000);
    await page.keyboard.up('KeyS');
    check(`${tag} 후진: 계기판 '후진' 표시, 속도 ${s.drive.dash.speed} km/h`, s.drive.forward < -0.5 && s.drive.dash.rev && s.drive.dash.speed === String(Math.round(Math.abs(s.drive.speed) * 3.6)),
      `앞 방향 속도 ${s.drive.forward.toFixed(2)} m/s`);
    // 복구: 고정 물리 틱 입력으로 재생한다 (화면 1프레임 = 1계산, 실제 시간과 무관). 오른쪽 조향 40계산 → 복구 → 오른쪽 조향 40계산.
    // 같은 page.evaluate 안에서 재생과 70프레임 기록을 함께 시작해, 복구 직전·직후 프레임을 반드시 담는다.
    const rf = await page.evaluate(() => {
      const a = window.__agp3d, R = { steer: 1, throttle: 0, brake: 0 };
      a.setFrameStep(1000 / 60);
      a.playInputs([...Array.from({ length: 40 }, () => R), { ...R, recover: true }, ...Array.from({ length: 40 }, () => R)]);
      return a.probe({ frames: 70 });
    });
    const ai = rf.findIndex((q, i) => i > 0 && q.drive.recoveries > rf[i - 1].drive.recoveries);
    const firstAfter = ai > 0 ? rf[ai] : null, pre = ai > 0 ? rf[ai - 1].drive : null;
    await page.evaluate(() => { window.__agp3d.playInputs(null); window.__agp3d.setFrameStep(null); });
    // 복구하면 조향 상태도 0에서 다시 시작한다. 복구 뒤 첫 프레임의 보간 출발값이 복구 전 조향(≈1)이면 핸들이 끌려 돈다.
    check(`${tag} 복구(고정 틱): 복구 직전 조향 ${pre ? pre.steerCur.toFixed(2) : '-'} → 복구 뒤 첫 프레임 핸들이 끌려오지 않음(보간 출발값 = 새 조향 상태), 70프레임 모두 보간 식 일치`,
      !!firstAfter && pre.steerCur > 0.5 && firstAfter.drive.steerPrev < pre.steerCur - 0.3 && firstAfter.drive.steerPrev <= firstAfter.drive.steerCur
      && rf.every((q) => Math.abs(q.wheel.angle - wheelAngle(lerpSteer(q.drive.steerPrev, q.drive.steerCur, q.drive.alpha))) < 1e-9),
      firstAfter ? `출발값 ${firstAfter.drive.steerPrev.toFixed(2)} 조향 ${firstAfter.drive.steerCur.toFixed(2)} 각도 ${(firstAfter.wheel.angle * 180 / Math.PI).toFixed(1)}°` : '복구 없음');
    // WebGL 화면 손실: 안내 중 계기판 숨김(조작 버튼과 같이), 다시 그리면 콕핏 계기판 다시 보임
    await page.evaluate(() => { window.__lose = document.getElementById('view3d-canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
    await waitFor(page, (x) => x.status === 'lost', 5000);
    const lostDisp = await page.evaluate(() => getComputedStyle(document.getElementById('view3d-dash')).display);
    await page.evaluate(() => window.__lose.restoreContext());
    await waitFor(page, (x) => x.restored >= 1, 5000);
    await page.click('#view3d-msg button:not([hidden]):has-text("다시 그리기")');
    s = await waitFor(page, (x) => x.status === 'running' && !x.msgShown, 5000);
    await nextFrames(page, 3);
    const backDisp = await page.evaluate(() => getComputedStyle(document.getElementById('view3d-dash')).display);
    s = await snap(page);
    check(`${tag} 화면 손실: 안내 중 계기판 숨김, 다시 그린 뒤 콕핏 계기판·핸들 다시 보임`, lostDisp === 'none' && backDisp !== 'none' && s.view === 'cockpit' && s.car.wheel.visible, `${lostDisp} → ${backDisp}`);
    await ctx.close();
  }

  // ───────── 3. 30·60FPS: 같은 입력(조향 포함)을 재생하면 결과와 핸들·계기판이 같음 ─────────
  {
    const script = [...Array.from({ length: 90 }, () => ({ steer: 0, throttle: 1, brake: 0 })), ...Array.from({ length: 60 }, () => ({ steer: 1, throttle: 1, brake: 0 })),
      ...Array.from({ length: 30 }, () => ({ steer: -0.5, throttle: 1, brake: 0 }))];
    const out = {};
    for (const fps of [30, 60]) {
      const { ctx, page } = await open({ width: 844, height: 390 }, '?view=3d&drive=1&cam=cockpit', { touch: true });
      await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
      const k0 = await page.evaluate(({ ms, l }) => { const a = window.__agp3d; a.setFrameStep(ms); const k = a.snapshot().drive.tick; a.playInputs(l); return k; }, { ms: 1000 / fps, l: script });
      const end = await waitFor(page, (x) => x.drive.scriptLeft === 0, 30000);
      await nextFrames(page, 3);
      const f = await probe(page, {});
      out[fps] = { k0, f, s: await snap(page) };
      await ctx.close();
    }
    const a = out[30], b = out[60];
    const same = a.s.drive.tick - a.k0 === b.s.drive.tick - b.k0 && ['x', 'y', 'heading', 'speed', 'steerCur'].every((k) => a.s.drive[k] === b.s.drive[k]);
    check('30·60FPS 흉내로 같은 입력 180계산 재생: 위치·방향·속도·조향 상태 같음, 핸들 각도 = 조향 상태 × 40°, 계기판 속도 같음',
      same && Math.abs(a.f.wheel.angle - wheelAngle(a.s.drive.steerCur)) < 1e-9 && Math.abs(b.f.wheel.angle - wheelAngle(b.s.drive.steerCur)) < 1e-9 && a.s.drive.dash.speed === b.s.drive.dash.speed,
      `재생 계산 ${a.s.drive.tick - a.k0}/${b.s.drive.tick - b.k0} · 조향 ${a.s.drive.steerCur.toFixed(3)}/${b.s.drive.steerCur.toFixed(3)} · 속도 ${a.s.drive.dash.speed}/${b.s.drive.dash.speed}`);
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
