// 짧은 조향 탭 보존 (v0.2.47) 브라우저 검사 (Chromium).
// 재현 방법: requestAnimationFrame 을 setTimeout 으로 늦춰 화면 프레임 간격만 늘린다(메인 스레드는 쉼 = GPU 대기 등으로 느린 실기기와 비슷한 모양, 추정).
//   이때 짧은 탭의 누름·뗌이 두 계산 사이에 모두 끝나면 수정 전(최신 main 001740d 포함)에는 조향이 어느 계산에도 실리지 않았다.
// 확인: 느린 프레임 짧은 탭은 다음 계산 한 번에만 실림(뗀 뒤 실은 탭 수 +1), 60FPS 탭·길게 누르기·왼쪽+오른쪽 동시·가속 유지·취소·정지 중 탭은 그대로.
// - 손가락 입력은 CDP 터치 이벤트. Chromium 결과는 iPhone·iPad 실기기 확인을 대신하지 않는다.
// 실행: node tests/steer-tap.check.mjs
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const errors = [];
const SLOW = 120; // 프레임 간격 약 120ms (약 8FPS)

try {
  for (const [mode, q, snapName, pauseSel] of [['3D 주행', '?view=3d&drive=1', '__agp3d', '#view3d-pause'], ['2D 단독', '?solo=1', '__agp', '#pause'], ['3D 경기', '?view=3d&race=1', '__agp3d', '#view3d-pause']]) {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
    await page.addInitScript(() => {
      window.__slow = 0; const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => (window.__slow ? setTimeout(() => raf(cb), window.__slow) : raf(cb));
    });
    await page.goto(`${origin}${BASE}${q}`);
    await page.waitForFunction((n) => { const s = window[n] && window[n].snapshot(); return s && (n === '__agp3d' ? s.status === 'running' && !!s.drive : s.loaded); }, snapName, { timeout: 30000 });
    await wait(300);
    const cdp = await ctx.newCDPSession(page);
    const st = () => page.evaluate((n) => {
      const s = window[n].snapshot(); const d = n === '__agp3d' ? s.drive : s;
      const f = n === '__agp3d' ? d.frameInput : d.lastFrame;
      return { used: d.tapUsed, pending: d.tapPending, input: d.input, frame: f && { steer: f.steer, throttle: f.throttle }, tick: d.tick, paused: d.paused };
    }, snapName);
    const slow = (ms) => page.evaluate((v) => { window.__slow = v; }, ms);
    const box = async (s, dx = 0) => { const r = await page.locator(s).boundingBox(); return { x: r.x + r.width / 2 + dx, y: r.y + r.height / 2 }; };
    const L = { ...(await box('#pads [data-control="left"]')), id: 1 }, R = { ...(await box('#pads [data-control="right"]')), id: 2 };
    const T = { ...(await box('#pads [data-control="throttle"]')), id: 4 }, PZ = { ...(await box(pauseSel)), id: 9 };
    const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const frames = async (n) => { const t0 = (await st()).tick; const end = Date.now() + 5000; for (;;) { const s = await st(); if (s.tick >= t0 + n || Date.now() > end) return s; await wait(20); } };
    const tap = async (p, ms, held = []) => { await t('touchStart', [...held, p]); await wait(ms); await t('touchEnd', [p]); };

    // 1) 60FPS 짧은 탭: 평소 경로(뗀 뒤 실은 탭 0), 조향은 계산에 실림
    let s0 = await st();
    await t('touchStart', [L]); await wait(60); const sOn = await st(); await t('touchEnd', [L]); await frames(3);
    let s1 = await st();
    check(`${mode}: 60FPS 탭은 평소대로 (누르는 동안 계산 조향 −1, 뗀 뒤 실은 탭 없음)`, sOn.frame.steer === -1 && s1.used === s0.used && s1.frame.steer === 0, `누르는 중 ${sOn.frame.steer}, 실은 탭 ${s1.used - s0.used}, 뗀 뒤 ${s1.frame.steer}`);

    // 2) 느린 프레임 짧은 탭 10번: 탭마다 정확히 한 번
    await slow(SLOW); await wait(SLOW * 3);
    s0 = await st();
    let once = 0;
    for (let i = 0; i < 10; i++) {
      const a = await st(); await tap(i % 2 ? R : L, 30); await frames(14); const b = await st();
      if (b.used - a.used === 1 && b.pending === 0) once++;
    }
    s1 = await st();
    check(`${mode}: 느린 프레임(약 ${SLOW}ms) 30ms 탭 10번 → 탭마다 다음 계산 한 번`, once === 10 && s1.used - s0.used === 10 && s1.input.steer === 0 && s1.frame.steer === 0, `한 번씩 ${once}/10, 누계 ${s1.used - s0.used}, 끝 입력 ${s1.input.steer}·계산 ${s1.frame.steer}`);

    // 3) 느린 프레임 길게 누르기: 계속 −1, 뗀 뒤 실은 탭 없음, 0 으로 돌아옴
    s0 = await st();
    await t('touchStart', [L]); const lp = await frames(20);
    await t('touchEnd', [L]); const lr = await frames(14);
    check(`${mode}: 느린 프레임 길게 누르기 → 누르는 동안 −1, 뗀 뒤 0 (추가로 싣지 않음)`, lp.frame.steer === -1 && lr.frame.steer === 0 && lr.used === s0.used, `누르는 중 ${lp.frame.steer}, 뗀 뒤 ${lr.frame.steer}, 실은 탭 ${lr.used - s0.used}`);

    // 4) 느린 프레임 왼쪽+오른쪽 동시 (둘 다 두 계산 사이에 누르고 뗌) → 0 그대로
    s0 = await st();
    await t('touchStart', [L]); await t('touchStart', [L, R]); await wait(20); await t('touchEnd', [L]); await t('touchEnd', [R]); await frames(14);
    s1 = await st();
    check(`${mode}: 왼쪽+오른쪽 동시 짧게 → 조향 싣지 않음`, s1.used === s0.used && s1.frame.steer === 0, `실은 탭 ${s1.used - s0.used}, 계산 ${s1.frame.steer}`);

    // 5) 가속을 누른 채 느린 프레임 짧은 조향 탭 → 가속 유지, 탭 한 번
    await t('touchStart', [T]); await frames(14);
    s0 = await st();
    await tap(R, 30, [T]); await frames(14);
    s1 = await st();
    check(`${mode}: 가속 유지 중 짧은 조향 탭 → 가속 그대로·탭 한 번`, s1.input.throttle === 1 && s1.frame.throttle === 1 && s1.used - s0.used === 1, `가속 ${s1.input.throttle}/${s1.frame.throttle}, 실은 탭 ${s1.used - s0.used}`);
    await t('touchEnd', [T]); await frames(14);

    // 6) 느린 프레임 취소(touchcancel) → 싣지 않음
    s0 = await st();
    await t('touchStart', [L]); await wait(20); await t('touchCancel', []); await frames(14);
    s1 = await st();
    check(`${mode}: 짧게 눌렀다 취소 → 조향 싣지 않음`, s1.used === s0.used && s1.frame.steer === 0 && s1.input.steer === 0, `실은 탭 ${s1.used - s0.used}, 계산 ${s1.frame.steer}`);

    // 7) 정지 중 짧은 조향 탭 → 재개 뒤 싣지 않음
    await slow(0); await wait(200);
    await tap(PZ, 50); await wait(250);
    const ps = await st();
    await tap(L, 30); await wait(100);
    await tap(PZ, 50); await wait(250);
    s0 = ps; s1 = await frames(5);
    check(`${mode}: 정지 중 짧은 조향 탭 → 재개 뒤 싣지 않음`, ps.paused === true && s1.paused === false && s1.used === s0.used && s1.frame.steer === 0, `정지 ${ps.paused}→${s1.paused}, 실은 탭 ${s1.used - s0.used}`);
    await ctx.close();
  }
  check('콘솔 오류·요청 실패 0건', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('검사 실행', false, e.stack || String(e));
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
