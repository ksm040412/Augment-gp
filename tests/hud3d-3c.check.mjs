// 3D-3c HUD·입력·시점 전환 통합 브라우저 검사 (Chromium). 실기기 검사를 대신하지 않는다.
// - 이 환경의 WebGL 은 SwiftShader(소프트웨어), 터치는 CDP 흉내다. FPS 는 실기기 성능이 아니다.
// - 계기판 글자 계산은 tests/stage3d-3c.test.mjs 가 화면 없이 검사한다. 여기서는 실제 화면 배치와 입력·전환 연결을 본다.
// 1) 좁은 가로 화면 포함 8종: 계기판·조작 버튼 겹침 0 (Codex 3D-3b 검토 P2), 버튼 크기, 계기판이 원래 내 차 몸체 자리 안 (T-Cam·콕핏)
// 2) 화면 5종 × T-Cam·콕핏: 동시 터치 한쪽 떼기·취소, 두 손가락 중 C, 탭 숨김·복귀, 정지·재개, 정지 중 전환, 자동 가속, 후진, 수동 복구,
//    세로 회전·직접 재개, Ctrl+C, 화면 손실 — 매번 계기판이 그 순간의 물리·화면 상태와 같은지
// 3) 30·60FPS 고정 틱 재생 중 C 전환 반복: 결과가 Node 기준과 같고, 전환 직후 계기판이 바로 새 시점·같은 값, 결승선 전 → 랩 1
// 실행: node tests/hud3d-3c.check.mjs   (SHOTDIR=폴더 를 주면 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { lapLabel, REVERSE_BELOW } from '../js/ui/hud3d.js';
import { TCAM, tcamFov } from '../js/render/3d/tcam.js';
import { COCKPIT } from '../js/render/3d/cockpit.js';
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
const LAYOUT = [[480, 320], [534, 320], [556, 320], [568, 320], [667, 375], [844, 390], [1194, 834], [1280, 720]];
const SCREENS = [[568, 320], [667, 375], [844, 390], [1194, 834], [1280, 720]];
const HIDE_UI = '#view3d-bar,#view3d-info-body,#view3d-drive,#pads,#view3d-dash{visibility:hidden!important}';
// 버튼 너비 기대값 (css/main.css, 안전 영역 0): clamp(56, (너비 − 40 − 148) / 4, 96)
const BTN_W = (w) => Math.min(96, Math.max(56, (w - 188) / 4));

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
const call = (page, name, arg) => page.evaluate(([n, a]) => window.__agp3d[n](a), [name, arg]);
const changed = (a, b, k) => Math.max(Math.abs(a.data[4 * k] - b.data[4 * k]), Math.abs(a.data[4 * k + 1] - b.data[4 * k + 1]), Math.abs(a.data[4 * k + 2] - b.data[4 * k + 2])) > 12;
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const setView = async (page, v) => { if ((await snap(page)).view !== v) await page.keyboard.press('KeyC'); return waitFor(page, (x) => x.view === v, 3000); };
// 계기판이 '지금' 물리·화면 상태와 같은지 (같은 스냅숏 안에서 비교. 계산은 그리기 반복 안에서만 진행되고, 계기판은 계산 뒤·정지·자동 가속·전환 때 바로 고친다)
function dashMismatch(s) {
  const d = s.drive.dash, v = s.drive, bad = [];
  if (!d.shown) bad.push('숨김');
  if (d.view !== s.view) bad.push(`시점 ${d.view}≠${s.view}`);
  if (d.speed !== String(Math.round(Math.abs(v.speed) * 3.6))) bad.push(`속도 ${d.speed}≠${(v.speed * 3.6).toFixed(1)}`);
  if (d.lap !== lapLabel(v)) bad.push(`랩 '${d.lap}'≠'${lapLabel(v)}'`);
  if (d.rev !== (v.forward < REVERSE_BELOW)) bad.push(`후진 ${d.rev}`);
  if (d.paused !== v.paused) bad.push(`정지 ${d.paused}≠${v.paused}`);
  if (d.auto !== v.autoAccel) bad.push(`자동 ${d.auto}≠${v.autoAccel}`);
  if (/rpm|기어|gear/i.test(`${d.speed}${d.lap}`)) bad.push('기어·RPM');
  return bad;
}
const dashOk = (s) => dashMismatch(s).length === 0;
const inputZero = (s) => s.drive.input.steer === 0 && s.drive.input.throttle === 0 && s.drive.input.brake === 0 && s.drive.pointers === 0;

try {
  // ───────── 1. 배치: 좁은 가로 화면 포함 8종 × 콕핏·T-Cam ─────────
  for (const [w, h] of LAYOUT) {
    const tag = `${w}×${h}`;
    const { ctx, page } = await open({ width: w, height: h }, '?view=3d&drive=1&cam=cockpit', { touch: true });
    await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
    // 가장 넓은 계기판: 정지 + 자동 + 후진 표시를 모두 켠다 (후진 표시는 글자 폭만 재려고 잠깐 보이게 한다, 정지 중이라 다시 고쳐지지 않음)
    await page.click('#view3d-auto'); await page.click('#view3d-pause');
    await page.evaluate(() => { document.querySelector('#view3d-dash .rev').hidden = false; });
    for (const view of ['cockpit', 'tcam']) {
      await setView(page, view); await nextFrames(page, 2);
      const L = await page.evaluate(() => {
        const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
        const btns = [...document.querySelectorAll('#pads [data-control]')].map((e) => {
          const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const rg = document.createRange(); rg.selectNodeContents(e);
          const lines = new Set([...rg.getClientRects()].map((q) => Math.round(q.top))).size; // 글자 줄 수 ('브레이크'가 두 줄로 꺾이지 않는지)
          return { c: e.dataset.control, w: r.width, h: r.height, top: top === e || e.contains(top), lines, font: parseFloat(getComputedStyle(e).fontSize) };
        });
        return { dash: box('#view3d-dash'), left: box('#pads .cluster.left'), right: box('#pads .cluster.right'), drive: box('#view3d-drive'), info: box('#view3d-info-toggle'), btns,
          font: ['.speed', '.small', '.flags'].map((q) => parseFloat(getComputedStyle(document.querySelector(`#view3d-dash ${q}`)).fontSize)) };
      });
      const D = L.dash;
      const hit = (a, c) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
      const gaps = [D.l - L.left.r, L.right.l - D.r];
      const overlapX = Math.max(0, L.left.r - D.l) + Math.max(0, D.r - L.right.l);
      const bw = BTN_W(w);
      const sizeOk = L.btns.every((b) => Math.abs(b.w - bw) < 0.6 && b.w >= 56 && b.h === (b.c === 'throttle' ? 128 : 96) && b.top && b.lines === 1
        && (b.c === 'brake' || b.c === 'throttle' ? Math.abs(b.font - Math.min(18, Math.max(14, bw * 0.19))) < 0.05 : b.font === 28));
      check(`${tag} ${view} 계기판(정지·자동·후진 모두 켬)과 조작 버튼 겹침 0, 좌우 여유 ≥ 4px, 위쪽 버튼과도 안 겹침, 화면 안`,
        overlapX === 0 && gaps.every((g) => g >= 4) && !hit(D, L.drive) && !hit(D, L.info) && D.l >= 0 && D.r <= w && D.b <= h,
        `계기판 ${Math.round(D.l)}~${Math.round(D.r)} (${Math.round(D.w)}×${Math.round(D.h)}) · 여유 ${gaps.map((g) => g.toFixed(1)).join('/')}px · 겹침 ${overlapX.toFixed(1)}px`);
      check(`${tag} ${view} 조작 버튼: 너비 ${bw.toFixed(1)}px(= clamp(56, (너비−188)/4, 96), 최소 56) · 높이 96/가속 128 그대로 · 버튼 가운데를 누르면 그 버튼 (계기판이 가로채지 않음) · 글자 한 줄 (브레이크·가속 글자 = 너비×0.19, 14~18px)`,
        sizeOk, L.btns.map((b) => `${b.c} ${b.w.toFixed(1)}×${b.h} ${b.font}px ${b.lines}줄${b.top ? '' : ' 가려짐'}`).join(' · '));
      check(`${tag} ${view} 계기판 글자: 속도 ${L.font[0]}px ≥ 24 · 랩 ${L.font[1]}px ≥ 12 · 정지/자동 ${L.font[2]}px ≥ 12`, L.font[0] >= 24 && L.font[1] >= 12 && L.font[2] >= 12);
      // 계기판 자리가 원래 내 차 몸체가 그려진 곳 안인지 (도로·앞차·거리판·신호 영역을 새로 가리지 않음): B 핸들만 숨김 · C 내 차·핸들 숨김
      const style = await page.addStyleTag({ content: HIDE_UI });
      await call(page, 'setTestHide', { wheel: true }); await nextFrames(page, 2);
      const B = decodePng(await page.locator('#view3d-canvas').screenshot());
      await call(page, 'setTestHide', { car: true, wheel: true }); await nextFrames(page, 2);
      const C = decodePng(await page.locator('#view3d-canvas').screenshot());
      await call(page, 'setTestHide', {}); await style.evaluate((e) => e.remove());
      let all = 0, inCar = 0;
      for (let y = Math.ceil(D.t); y < Math.floor(D.b); y++) for (let x = Math.ceil(D.l); x < Math.floor(D.r); x++) { all++; if (changed(B, C, y * B.width + x)) inCar++; }
      check(`${tag} ${view} 계기판 자리의 98% 이상이 원래 내 차 몸체가 그려진 곳 (도로를 새로 가리지 않음)`, all > 0 && inCar / all >= 0.98, `${(100 * inCar / all).toFixed(1)}%`);
      if (w <= 568 || w === 1194) SHOT(`layout-${w}x${h}-${view}.png`, await page.screenshot());
    }
    await ctx.close();
  }

  // ───────── 2. 입력·전환 통합: 화면 5종 × T-Cam·콕핏 ─────────
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page } = await open({ width: w, height: h }, '?view=3d&drive=1', { touch: true });
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
    check(`${tag} 주행 모드 기본 T-Cam: 계기판 보임·출발 위치 글자 '${s.drive.dash.lap}', 세로 화각 ${TCAM.vfov}° 규칙 그대로`,
      s.view === 'tcam' && dashOk(s) && s.drive.dash.lap === '결승선 전' && !s.drive.locked && Math.abs(s.car.fov - tcamFov(w / h)) < 1e-9 && TCAM.vfov === 50, dashMismatch(s).join(', '));
    const cdp = await ctx.newCDPSession(page);
    const center = async (sel) => { const r = await page.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    for (const view of ['tcam', 'cockpit']) {
      const vt = `${tag} ${view === 'tcam' ? 'T-Cam' : '콕핏'}`;
      s = await setView(page, view);
      const Lp = { ...(await center('[data-control="left"]')), id: 1 }, Tp = { ...(await center('[data-control="throttle"]')), id: 2 };
      // (1) 동시 터치 → 한쪽 떼기 → 취소. 두 손가락 누른 채 C 두 번(시점 왕복): 입력 그대로
      await touch('touchStart', [Lp]); await touch('touchStart', [Lp, Tp]);
      const both = await waitFor(page, (x) => x.drive.speed > 0.5, 10000);
      await page.keyboard.press('KeyC'); const mid = await snap(page);
      await page.keyboard.press('KeyC'); const back = await snap(page);
      await touch('touchEnd', [Lp]); const one = await snap(page);
      await touch('touchStart', [Lp, Tp]); await touch('touchCancel', []); const cancel = await snap(page);
      check(`${vt} 동시 터치(◀+가속) 중 C 왕복: 시점 ${view}→${mid.view}→${back.view}, 입력 −1·1·손가락 2 그대로, 전환 직후 계기판 = 새 시점·같은 값`,
        both.drive.input.steer === -1 && both.drive.input.throttle === 1 && both.drive.pointers === 2 && mid.view !== view && back.view === view
        && [mid, back].every((x) => x.drive.input.steer === -1 && x.drive.input.throttle === 1 && x.drive.pointers === 2 && dashOk(x)),
        [mid, back].map((x) => dashMismatch(x).join(',')).join(' / '));
      check(`${vt} 한쪽 손가락(◀)만 떼면 가속만 남음, 터치 취소(touchCancel)면 입력·손가락 0, 계기판 그대로 맞음`,
        one.drive.input.steer === 0 && one.drive.input.throttle === 1 && one.drive.pointers === 1 && inputZero(cancel) && dashOk(one) && dashOk(cancel), JSON.stringify(one.drive.input));
      // (2) 탭 숨김 → 복귀: 입력 비움, 시점·계기판 유지, 숨긴 동안 계산 없음
      await page.keyboard.down('KeyW'); await waitFor(page, (x) => x.drive.input.throttle === 1, 3000);
      await setHidden(page, true); const hd = await snap(page); await wait(400); const hd2 = await snap(page);
      await page.keyboard.up('KeyW');
      await setHidden(page, false); s = await waitFor(page, (x) => x.status === 'running' && x.drive.tick > hd.drive.tick, 5000);
      check(`${vt} 탭 숨김 → 복귀: 숨김 즉시 입력 0, 숨긴 동안 계산 ${hd2.drive.tick - hd.drive.tick}회, 시점 유지, 계기판 맞음`,
        inputZero(hd) && hd2.drive.tick === hd.drive.tick && s.view === view && s.status === 'running' && dashOk(hd) && dashOk(s), dashMismatch(s).join(', '));
      // (3) 정지(Esc) → 계기판 '정지' · 계산 멈춤 · 정지 중 C 전환 2번 상태 불변 → 재개(Esc)
      await page.keyboard.press('Escape'); const p0 = await snap(page); await wait(300);
      await page.keyboard.press('KeyC'); const p1 = await snap(page); await page.keyboard.press('KeyC'); await wait(200); const p2 = await snap(page);
      await page.keyboard.press('Escape'); const p3 = await waitFor(page, (x) => x.drive.tick > p2.drive.tick, 5000);
      const same = (a, b) => ['tick', 'x', 'y', 'heading', 'speed', 'lap', 'started', 'recoveries'].every((k) => a.drive[k] === b.drive[k]);
      check(`${vt} 정지(Esc): 계기판 '정지' 표시, 정지 중 C 왕복(${p0.view}→${p1.view}→${p2.view}) 물리 상태 그대로, Esc 재개 뒤 표시 꺼짐·계산 진행`,
        p0.drive.paused && p0.drive.dash.paused && same(p0, p1) && same(p0, p2) && p1.view !== view && p2.view === view && [p0, p1, p2].every(dashOk) && !p3.drive.paused && !p3.drive.dash.paused && dashOk(p3),
        [p0, p1, p2, p3].map((x) => dashMismatch(x).join(',')).join(' / '));
      // (4) 자동 가속: 계기판 '자동', 입력 가속 1 → 끄면 사라짐
      await page.click('#view3d-auto'); const a1 = await snap(page);
      await page.click('#view3d-auto'); const a2 = await snap(page);
      check(`${vt} 자동 가속 켬 → 계기판 '자동'·가속 1, 끔 → 표시 꺼짐·가속 0`, a1.drive.autoAccel && a1.drive.dash.auto && a1.drive.input.throttle === 1 && !a2.drive.autoAccel && !a2.drive.dash.auto && a2.drive.input.throttle === 0 && dashOk(a1) && dashOk(a2));
      // (5) 후진: 브레이크를 계속 → 뒤로 움직이면 계기판 '후진' (상태 조건으로 기다림)
      await page.keyboard.down('KeyS'); const rv = await waitFor(page, (x) => x.drive.forward < -0.5, 30000); await page.keyboard.up('KeyS');
      check(`${vt} 후진: 앞 방향 속도 ${rv.drive.forward.toFixed(2)} m/s → 계기판 '후진', 속도 ${rv.drive.dash.speed} km/h`, rv.drive.forward < -0.5 && rv.drive.dash.rev && dashOk(rv), dashMismatch(rv).join(', '));
      // (6) 수동 복구(R): 다음 계산에서 복구, 계기판이 복구 뒤 상태(속도 0)와 같음
      const r0 = (await snap(page)).drive.recoveries;
      await page.keyboard.press('KeyR'); const rc = await waitFor(page, (x) => x.drive.recoveries > r0, 5000);
      check(`${vt} 수동 복구(R): 복구 ${r0}→${rc.drive.recoveries}, 계기판 ${rc.drive.dash.speed} km/h·'${rc.drive.dash.lap}' = 복구 뒤 물리 상태`, rc.drive.recoveries === r0 + 1 && dashOk(rc) && rc.view === view, dashMismatch(rc).join(', '));
      // (7) Ctrl+C(복사 단축키): 시점·입력 그대로 (C 시점 키와 충돌하지 않음)
      await page.keyboard.press('Control+KeyC'); await wait(100); const cc = await snap(page);
      check(`${vt} Ctrl+C: 시점 그대로(${cc.view}), 입력 0`, cc.view === view && inputZero(cc) && dashOk(cc));
      // (8) 세로 회전: 정지·입력 0·계기판 '정지' → 가로로 돌아와도 정지 유지 → ▶ 재개 버튼으로 직접 재개, 시점 유지
      await page.keyboard.down('KeyW');
      await page.setViewportSize({ width: h, height: w });
      const pt = await waitFor(page, (x) => x.drive.portrait, 3000);
      await page.keyboard.up('KeyW');
      await page.setViewportSize({ width: w, height: h });
      const ls = await waitFor(page, (x) => !x.drive.portrait, 3000); await wait(200); const ls2 = await snap(page);
      await page.click('#view3d-pause'); const go = await waitFor(page, (x) => x.drive.tick > ls2.drive.tick, 5000);
      check(`${vt} 세로 회전 → 정지·입력 0·계기판 '정지' / 가로 복귀 → 정지 유지(계산 없음) / ▶ 재개 → 진행, 시점 유지`,
        pt.drive.paused && inputZero(pt) && pt.drive.dash.paused && ls.drive.paused && ls2.drive.tick === ls.drive.tick && !go.drive.paused && !go.drive.dash.paused && go.view === view && dashOk(pt) && dashOk(go),
        [pt, go].map((x) => dashMismatch(x).join(',')).join(' / '));
    }
    // (9) WebGL 화면 손실 (T-Cam): 안내 중 계기판 숨김·C 무효 → 다시 그리기 → T-Cam 계기판 다시 보임
    s = await setView(page, 'tcam');
    await page.evaluate(() => { window.__lose = document.getElementById('view3d-canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
    await waitFor(page, (x) => x.status === 'lost', 5000);
    await page.keyboard.press('KeyC');
    const lost = await snap(page);
    const lostDisp = await page.evaluate(() => getComputedStyle(document.getElementById('view3d-dash')).display);
    await page.evaluate(() => window.__lose.restoreContext());
    await waitFor(page, (x) => x.restored >= 1, 5000);
    await page.click('#view3d-msg button:not([hidden]):has-text("다시 그리기")');
    await waitFor(page, (x) => x.status === 'running' && !x.msgShown, 5000); await nextFrames(page, 2);
    const backDisp = await page.evaluate(() => getComputedStyle(document.getElementById('view3d-dash')).display);
    s = await snap(page);
    check(`${tag} T-Cam 화면 손실: 안내 중 계기판 숨김(${lostDisp}), 손실 중 C 무효, 다시 그린 뒤 T-Cam 계기판 보임·정지 표시 맞음`,
      lostDisp === 'none' && lost.view === 'tcam' && backDisp !== 'none' && s.view === 'tcam' && dashOk(s) && s.drive.paused, dashMismatch(s).join(', '));
    await ctx.close();
  }

  // ───────── 3. 30·60FPS 고정 틱 재생 중 C 전환 반복: Node 기준과 같은 결과, 전환 직후 계기판, 결승선 전 → 랩 1 ─────────
  {
    // 가속 240 → 오른쪽 살짝 60 → 직진 가속 120 = 420계산 (출발 위치 결승선 20m 뒤 → 도중에 결승선 통과)
    const script = [...Array.from({ length: 240 }, () => ({ steer: 0, throttle: 1, brake: 0 })), ...Array.from({ length: 60 }, () => ({ steer: 0.3, throttle: 1, brake: 0 })),
      ...Array.from({ length: 120 }, () => ({ steer: 0, throttle: 1, brake: 0 }))];
    // Node 기준: 같은 주행 고리에 같은 입력을 재생 (화면 없음)
    const ref = createDriveLoop(track, { carId: 'car-0' });
    ref.playInputs(script);
    for (let t = 0; ref.scriptLeft > 0 && t < 100000; t += 1000 / 60) ref.frame(t, true);
    const R = ref.view();
    const out = {};
    for (const fps of [30, 60]) {
      const { ctx, page } = await open({ width: 844, height: 390 }, '?view=3d&drive=1', { touch: true });
      await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
      const k0 = await page.evaluate(({ ms, l }) => { const a = window.__agp3d; a.setFrameStep(ms); const k = a.snapshot().drive.tick; a.playInputs(l); return k; }, { ms: 1000 / fps, l: script });
      const toggles = [];
      for (let n = 0; n < 200; n++) {
        const cur = await snap(page);
        if (cur.drive.scriptLeft === 0) break;
        await page.keyboard.press('KeyC');
        toggles.push(await snap(page));
        await wait(60);
      }
      await waitFor(page, (x) => x.drive.scriptLeft === 0, 60000);
      await nextFrames(page, 2);
      out[fps] = { k0, toggles, s: await snap(page) };
      await ctx.close();
    }
    for (const fps of [30, 60]) {
      const { toggles, s } = out[fps];
      const bad = toggles.map((t) => dashMismatch(t)).filter((b) => b.length);
      const beforeLine = toggles.filter((t) => !t.drive.started && t.drive.speed > 1);
      const afterLine = toggles.filter((t) => t.drive.started);
      check(`${fps}FPS: 재생 중 C 전환 ${toggles.length}번 — 매번 전환 직후 계기판 = 새 시점·그 순간 물리 값 (어긋남 ${bad.length}번)`, toggles.length >= 6 && bad.length === 0
        && toggles.every((t, i) => i === 0 || t.view !== toggles[i - 1].view), bad.slice(0, 2).map((b) => b.join(',')).join(' / '));
      check(`${fps}FPS: 결승선을 넘기 전 달리는 동안 '결승선 전'(${beforeLine.length}번, 최고 ${Math.round(Math.max(0, ...beforeLine.map((t) => t.drive.speed)) * 3.6)} km/h), 넘은 뒤 '랩 1'(${afterLine.length}번), '출발 전' 없음`,
        beforeLine.length > 0 && afterLine.length > 0 && beforeLine.every((t) => t.drive.dash.lap === '결승선 전') && afterLine.every((t) => t.drive.dash.lap === '랩 1')
        && toggles.every((t) => t.drive.dash.lap !== '출발 전') && s.drive.dash.lap === '랩 1');
    }
    const a = out[30].s, b = out[60].s;
    const keys = ['x', 'y', 'heading', 'speed', 'lap', 'started', 'dist', 'recoveries'];
    const same = (x) => keys.every((k) => x.drive[k] === R[k]);
    check(`30·60FPS 재생(420계산) 중 C 전환을 섞어도 위치·방향·속도·랩·진행 거리가 Node 기준과 정확히 같음, 계기판 속도 같음`,
      same(a) && same(b) && a.drive.tick - out[30].k0 === 420 && b.drive.tick - out[60].k0 === 420 && a.drive.dash.speed === b.drive.dash.speed && dashOk(a) && dashOk(b),
      `Node x ${R.x.toFixed(3)} · 30FPS ${a.drive.x.toFixed(3)} · 60FPS ${b.drive.x.toFixed(3)} · 속도 ${a.drive.dash.speed}/${b.drive.dash.speed} km/h`);
  }

  // 유지 값 (바꾸지 않음)
  check(`유지 값: T-Cam 세로 화각 ${TCAM.vfov}°, 콕핏 세로 화각 ${COCKPIT.vfov}°, 콕핏 기둥 불투명도 ${COCKPIT.pillarOpacity}`, TCAM.vfov === 50 && COCKPIT.vfov === 50 && COCKPIT.pillarOpacity === 0.25);
  const allLog = logs.flatMap((l) => [...l.errors, ...l.outside, ...l.failed]);
  check('모든 화면에서 콘솔 오류 0건, 외부 요청·요청 실패·404 0건', allLog.length === 0, allLog.slice(0, 5).join(', '));
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
