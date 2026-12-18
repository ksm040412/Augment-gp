// 짧은 조향 탭 보존 (v0.2.47) 브라우저 검사 (Chromium).
// 재현 방법: requestAnimationFrame 을 setTimeout 으로 늦춰 화면 프레임 간격만 늘린다(메인 스레드는 쉼 = GPU 대기 등으로 느린 실기기와 비슷한 모양, 추정).
//   이때 짧은 탭의 누름·뗌이 두 계산 사이에 모두 끝나면 수정 전(최신 main 001740d 포함)에는 조향이 어느 계산에도 실리지 않았다.
// 확인: 느린 프레임 짧은 탭은 다음 계산 한 번에만 실림(뗀 뒤 실은 탭 수 +1), 60FPS 탭·길게 누르기·왼쪽+오른쪽 동시·가속 유지·취소·정지 중 탭은 그대로.
// v0.2.48(독립 검토): 판정을 '뗀 뒤 실은 탭 수'만으로 하지 않는다. 고리가 세는 '실제 계산에 실린 왼쪽·오른쪽 조향 횟수'(tapApplied)를 함께 보고
//   탭마다 [누르는 중 실림 / 뗀 뒤 한 번 실림 / 누락 / 중복]으로 나눈다. 프레임 간격이 불규칙해 짧은 탭 도중 계산이 돌면 누르는 중에 이미 실린다
//   (정상, 예전 판정은 이것을 실패로 셌다 = 검사 타이밍 문제). 누락(어느 계산에도 안 실림)·중복(누르는 중 실렸는데 뗀 뒤 또 실림)·반대 방향은 실패다.
//   왼쪽+오른쪽 동시 입력(계산을 사이에 둔 경우, 뗀 순서 둘 다)·한쪽 유지·동시 입력 뒤 새 탭도 본다.
// v0.2.49(독립 검토 P3): 조향 탭을 정상으로 뗀 뒤 다음 계산 전에 페달 손가락이 취소돼도 조향 탭은 지우지 않는다(조향 손가락 취소만 지움).
// - 손가락 입력은 CDP 터치 이벤트. Chromium 결과는 iPhone·iPad 실기기 확인을 대신하지 않는다.
// 실행: node tests/steer-tap.check.mjs
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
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
  for (const [mode, q, snapName, pauseSel] of [['3D 주행', '?view=3d&drive=1', '__agp3d', '#view3d-pause'], ['2D 단독', '?solo=1', '__agp', '#pause'], ['3D 경기', '?view=3d&race=1&art=classic', '__agp3d', '#view3d-pause']]) {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    const page = await ctx.newPage();
    if(q.includes('race=1'))await installStage2TrackOnly(page);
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
      return { used: d.tapUsed, applied: d.tapApplied, pending: d.tapPending, input: d.input, frame: f && { steer: f.steer, throttle: f.throttle }, tick: d.tick, paused: d.paused };
    }, snapName);
    const slow = (ms) => page.evaluate((v) => { window.__slow = v; }, ms);
    const box = async (s, dx = 0) => { const r = await page.locator(s).boundingBox(); return { x: r.x + r.width / 2 + dx, y: r.y + r.height / 2 }; };
    const L = { ...(await box('#pads [data-control="left"]')), id: 1 }, R = { ...(await box('#pads [data-control="right"]')), id: 2 };
    const T = { ...(await box('#pads [data-control="throttle"]')), id: 4 }, PZ = { ...(await box(pauseSel)), id: 9 };
    const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const frames = async (n) => { const t0 = (await st()).tick; const end = Date.now() + 5000; for (;;) { const s = await st(); if (s.tick >= t0 + n || Date.now() > end) return s; await wait(20); } };
    const tap = async (p, ms, held = []) => { await t('touchStart', [...held, p]); await wait(ms); await t('touchEnd', [p]); };
    // 탭 한 번 분류: dir = 'left'|'right'. live = 누르는 중 실린 계산 수, latched = 뗀 뒤 실은 탭 수, other = 반대 방향 계산 수
    const classify = (a, b, dir) => {
      const n = b.applied[dir] - a.applied[dir], other = b.applied[dir === 'left' ? 'right' : 'left'] - a.applied[dir === 'left' ? 'right' : 'left'], u = b.used - a.used;
      const kind = other !== 0 || u > 1 || (u === 1 && n !== 1) ? '중복·반대' : n === 0 ? '누락' : u === 1 ? '뗀 뒤 한 번' : '누르는 중';
      return { n, other, u, kind, ok: kind === '누르는 중' || kind === '뗀 뒤 한 번' };
    };
    const tally = (list) => { const c = {}; for (const x of list) c[x.kind] = (c[x.kind] || 0) + 1; return Object.entries(c).map(([k, v]) => `${k} ${v}`).join(', '); };

    // 1) 60FPS 짧은 탭: 평소 경로(뗀 뒤 실은 탭 0), 조향은 계산에 실림
    let s0 = await st();
    await t('touchStart', [L]); await wait(60); const sOn = await st(); await t('touchEnd', [L]); await frames(3);
    let s1 = await st();
    check(`${mode}: 60FPS 탭은 평소대로 (누르는 동안 계산 조향 −1, 뗀 뒤 실은 탭 없음)`, sOn.frame.steer === -1 && s1.used === s0.used && s1.frame.steer === 0, `누르는 중 ${sOn.frame.steer}, 실은 탭 ${s1.used - s0.used}, 뗀 뒤 ${s1.frame.steer}`);

    // 2) 느린 프레임 짧은 탭 10번: 탭마다 정확히 한 방향으로 실림 (누르는 중 또는 뗀 뒤 한 번), 누락·중복 0
    await slow(SLOW); await wait(SLOW * 3);
    s0 = await st();
    const taps = [];
    for (let i = 0; i < 10; i++) {
      const a = await st(); await tap(i % 2 ? R : L, 30); await frames(14); const b = await st();
      taps.push({ ...classify(a, b, i % 2 ? 'right' : 'left'), pending: b.pending });
    }
    s1 = await st();
    const late = taps.filter((x) => x.kind === '뗀 뒤 한 번').length;
    check(`${mode}: 느린 프레임(약 ${SLOW}ms) 30ms 탭 10번 → 탭마다 한 번 실림 (누락·중복 0)`, taps.every((x) => x.ok && x.pending === 0) && s1.input.steer === 0 && s1.frame.steer === 0, `${tally(taps)}, 끝 입력 ${s1.input.steer}·계산 ${s1.frame.steer}`);
    check(`${mode}: 재현 조건 성립 (두 계산 사이에 끝난 탭이 있음 = 수정 전이면 누락됐을 탭)`, late >= 1, `뗀 뒤 한 번 ${late}/10`);

    // 3) 느린 프레임 길게 누르기: 계속 −1, 뗀 뒤 실은 탭 없음, 0 으로 돌아옴
    s0 = await st();
    await t('touchStart', [L]); const lp = await frames(20);
    await t('touchEnd', [L]); const lr = await frames(14);
    const lpN = lr.applied.left - s0.applied.left, lpTicks = lp.tick - s0.tick;
    check(`${mode}: 느린 프레임 길게 누르기 → 누르는 동안 계산마다 −1, 뗀 뒤 0 (추가로 싣지 않음)`, lp.frame.steer === -1 && lr.frame.steer === 0 && lr.used === s0.used && lpN >= 20 && lr.applied.right === s0.applied.right, `누르는 중 ${lp.frame.steer}, 실린 왼쪽 계산 ${lpN}(누른 뒤 계산 ${lpTicks}+), 뗀 뒤 ${lr.frame.steer}, 실은 탭 ${lr.used - s0.used}`);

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
    const ac = classify(s0, s1, 'right');
    check(`${mode}: 가속 유지 중 짧은 조향 탭 → 가속 그대로·탭 한 번 실림`, s1.input.throttle === 1 && s1.frame.throttle === 1 && ac.ok, `가속 ${s1.input.throttle}/${s1.frame.throttle}, ${ac.kind}(실린 계산 ${ac.n}, 뗀 뒤 ${ac.u})`);
    await t('touchEnd', [T]); await frames(14);

    // 5b) v0.2.48 왼쪽+오른쪽을 함께 누른 채 계산이 지나간 뒤 두 버튼을 다음 계산 전에 차례로 뗌 → 잠깐 남은 쪽을 탭으로 싣지 않음 (뗀 순서 둘 다)
    for (const [A, Bp, label] of [[L, R, '왼쪽 먼저 뗌'], [R, L, '오른쪽 먼저 뗌']]) {
      await t('touchStart', [A]); await t('touchStart', [A, Bp]); await frames(10); // 함께 누른 채 계산 여러 번
      const m0 = await st();
      await t('touchEnd', [A]); await t('touchEnd', [Bp]); await frames(14);
      const m1 = await st();
      check(`${mode}: 왼쪽+오른쪽 누른 사이 계산 → ${label}·다른 쪽도 뗌 → 뗀 뒤 실은 탭 없음, 0`, m0.frame.steer === 0 && m1.used === m0.used && m1.frame.steer === 0 && m1.input.steer === 0,
        `함께 누른 중 계산 ${m0.frame.steer}, 뗀 뒤 실은 탭 ${m1.used - m0.used}, 계산 ${m1.frame.steer}`);
    }
    // 5c) 동시 입력을 다 뗀 뒤 새 짧은 탭은 정상으로 실림
    { const a = await st(); await tap(R, 30); await frames(14); const b = await st(); const c = classify(a, b, 'right');
      check(`${mode}: 동시 입력 해제 뒤 새 짧은 탭 → 한 번 실림`, c.ok, `${c.kind}(실린 계산 ${c.n}, 뗀 뒤 ${c.u})`); }
    // 5d) 왼쪽을 계속 누른 채 오른쪽을 눌렀다 뗌 → 왼쪽 실제 조향은 다시 계속 실리고, 오른쪽은 싣지 않음, 다 뗀 뒤 추가 없음
    { await t('touchStart', [L]); await frames(8);
      await t('touchStart', [L, R]); await frames(8); await t('touchEnd', [R]);
      const a = await st(); const h = await frames(16);
      await t('touchEnd', [L]); const z = await frames(14);
      check(`${mode}: 왼쪽 유지 중 오른쪽 눌렀다 뗌 → 왼쪽 계속 실림, 오른쪽·추가 없음`, h.frame.steer === -1 && h.applied.left - a.applied.left >= 14 && z.applied.right === a.applied.right && z.used === a.used && z.frame.steer === 0,
        `유지 중 계산 ${h.frame.steer}, 실린 왼쪽 ${h.applied.left - a.applied.left}, 오른쪽 ${z.applied.right - a.applied.right}, 뗀 뒤 실은 탭 ${z.used - a.used}, 끝 ${z.frame.steer}`); }

    // 5e) v0.2.49 (독립 검토 P3): 가속 유지 중 짧은 조향 탭을 정상으로 뗀 뒤, 다음 계산 전에 가속 손가락이 취소(pointercancel) → 조향 탭은 그대로 실림, 가속 0
    { const list = [];
      for (let i = 0; i < 5; i++) {
        await t('touchStart', [T]); await frames(8);
        const a = await st();
        await t('touchStart', [T, L]); await wait(20); await t('touchEnd', [L]); await t('touchCancel', []); // 남은 가속 손가락만 취소
        const b = await frames(14);
        list.push({ ...classify(a, b, 'left'), thr: b.input.throttle, fthr: b.frame.throttle });
      }
      check(`${mode}: 가속 유지 중 조향 탭 정상 해제 → 가속 취소 → 조향 탭 한 번 실림·가속 0 (5번)`, list.every((x) => x.ok && x.thr === 0 && x.fthr === 0), `${tally(list)}, 가속 입력 ${list.map((x) => x.thr).join('')}`);
      check(`${mode}: 재현 조건 성립 (가속 취소가 다음 계산 전에 온 탭이 있음)`, list.some((x) => x.kind === '뗀 뒤 한 번'), `뗀 뒤 한 번 ${list.filter((x) => x.kind === '뗀 뒤 한 번').length}/5`); }
    // 5f) 가속 유지 중 조향을 누른 채 둘 다 취소 → 조향 탭으로 싣지 않음, 입력 0 (조향 자체 취소는 그대로 지움)
    { await t('touchStart', [T]); await frames(8);
      const a = await st();
      await t('touchStart', [T, L]); await wait(20); await t('touchCancel', []);
      const b = await frames(14);
      check(`${mode}: 가속+조향 누른 채 전체 취소 → 뗀 뒤 실은 탭 없음, 입력 0`, b.used === a.used && b.input.steer === 0 && b.input.throttle === 0 && b.frame.steer === 0, `뗀 뒤 실은 탭 ${b.used - a.used}, 입력 ${b.input.steer}·${b.input.throttle}, 계산 ${b.frame.steer}`); }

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
