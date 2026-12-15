// 3D-2 실제 주행 모드(?view=3d&drive=1)의 WebGL 화면 손실·초기화 실패 검사 (Chromium). Codex 3D-2 두 번째 작업 검토 P1·P2 회귀 검사.
// - P1: 화면 손실 즉시 키보드·터치·대기 복구 요청을 비우고, 손실 중 입력·복구·정지 해제를 받지 않으며, 경기 계산을 멈춘다.
//       복구 뒤에는 사용자가 ▶ 다시 그리기 → ▶ 재개를 직접 눌러야 달린다. 손실 전·중 입력이나 복구 요청이 다시 실행되지 않는다.
// - P2: 안내창이 주행 조작 버튼보다 위에 있고, 안내 중 주행 버튼은 숨긴다. 작은 화면에서도 안내 버튼을 실제로 누를 수 있다.
// - 손실은 WEBGL_lose_context 로 흉내 낸다. 이 환경의 WebGL은 SwiftShader(소프트웨어)이고, 실기기 화면 손실과 같다고 보장하지 않는다.
// 실행: node tests/drive3d-lost.check.mjs
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const SCREENS = [[568, 320], [667, 375], [844, 390], [1194, 834], [1280, 720]];
const URL3D = `${origin}${BASE}?view=3d&drive=1`;

async function open(viewport, init = null) {
  const ctx = await browser.newContext({ viewport, hasTouch: true });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const log = { outside: [], failed: [], errors: [] };
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(URL3D);
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, log, cdp };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const s = await snap(page); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(50); }
}
// 화면에 보이는 요소인지 (display:none 이면 크기 0)
const shown = (page, sel) => page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }, sel);
// 안내창 버튼이 실제로 맨 위에 있어 누를 수 있는지: 버튼 가운데에서 elementFromPoint 가 그 버튼(또는 안의 글자)을 돌려주고, 버튼 전체가 화면 안
async function msgButtons(page) {
  return page.evaluate(() => [...document.querySelectorAll('#view3d-msg .row > a, #view3d-msg .row > button')].filter((b) => !b.hidden).map((b) => {
    const r = b.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { text: b.textContent, top: !!top && (top === b || b.contains(top)), inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, h: Math.round(r.height), hit: top ? (top.id || top.tagName) : null };
  }));
}
// 안내창 전체가 화면 안 (스크롤 없이 내용 전부)
const msgFits = (page) => page.evaluate(() => { const m = document.getElementById('view3d-msg'), r = m.getBoundingClientRect(); return { fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && m.scrollHeight <= m.clientHeight + 1, h: Math.round(r.height), sh: m.scrollHeight }; });
const lose = (page) => page.evaluate(() => { window.__lose = document.getElementById('view3d-canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
const restore = (page) => page.evaluate(() => window.__lose.restoreContext());
const touchAt = (cdp, type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });

try {
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page, log, cdp } = await open({ width: w, height: h });
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
    if (s.infoOpen) await page.click('#view3d-info-toggle');
    const center = async (sel) => { const r = await page.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const L = { ...(await center('[data-control="left"]')), id: 1 }, T = { ...(await center('[data-control="throttle"]')), id: 2 }, B = { ...(await center('[data-control="brake"]')), id: 3 };

    // ── 1회차: 가속 + 조향(키보드) + 터치 가속 중 화면 손실 ──
    await page.keyboard.down('KeyW'); await page.keyboard.down('KeyA');
    s = await waitFor(page, (x) => x.drive.speed > 3, 8000);
    await touchAt(cdp, 'touchStart', [T]);
    const before = await snap(page);
    const rec0 = before.drive.recoveries;
    await lose(page);
    s = await waitFor(page, (x) => x.status === 'lost', 5000);
    check(`${tag} 가속·조향 중 화면 손실: 입력 0·손가락 0·대기 복구 없음·경기 정지 상태`, s.status === 'lost' && s.drive.input.throttle === 0 && s.drive.input.steer === 0 && s.drive.input.brake === 0 && s.drive.pointers === 0 && !s.drive.pendingRecover && s.drive.paused,
      `손실 전 ${JSON.stringify(before.drive.input)} → ${JSON.stringify(s.drive.input)} · 손가락 ${s.drive.pointers}`);
    check(`${tag} 안내 중 주행 버튼(조작·정지·복구·자동 가속) 숨김, 안내창 표시`, s.msgShown && !(await shown(page, '#pads')) && !(await shown(page, '#view3d-drive')) && (await shown(page, '#view3d-msg')));
    // 손실 중 입력: R·Esc·D·멀티터치 모두 무효, 계산 순번 멈춤
    await page.keyboard.press('KeyR'); await page.keyboard.press('Escape'); await page.keyboard.down('KeyD');
    await touchAt(cdp, 'touchStart', [L]); await touchAt(cdp, 'touchStart', [L, B]);
    s = await snap(page); await wait(400); const s2 = await snap(page);
    check(`${tag} 손실 중 R·Esc·D·두 손가락 입력 무효 (복구 대기 없음, 정지 유지, 입력 0, 계산 멈춤)`, !s.drive.pendingRecover && s.drive.paused && s.drive.input.steer === 0 && s.drive.input.throttle === 0 && s.drive.input.brake === 0 && s.drive.pointers === 0 && s2.drive.tick === s.drive.tick,
      `복구 대기 ${s.drive.pendingRecover} · 입력 ${JSON.stringify(s.drive.input)} · 손가락 ${s.drive.pointers} · 계산 ${s.drive.tick}→${s2.drive.tick}`);
    await touchAt(cdp, 'touchEnd', [L, B]); await touchAt(cdp, 'touchEnd', [T]);
    // 안내창 버튼 접근 (손실 직후: 2D·다시 시도·다시 그리기(복구 전 비활성))
    let btn = await msgButtons(page), fit = await msgFits(page);
    check(`${tag} 손실 안내: 내용 전체가 화면 안, 버튼 ${btn.length}개 모두 맨 위(elementFromPoint)·화면 안`, fit.fits && btn.length === 3 && btn.every((b) => b.top && b.inView),
      `안내 높이 ${fit.h}px · ${btn.map((b) => `${b.text}:${b.top ? '보임' : `가림(${b.hit})`}`).join(' ')}`);
    // 복구 → 다시 그리기(실제 클릭) → 아직 정지, 이전 입력·복구 실행 없음
    await restore(page);
    await waitFor(page, (x) => x.restored >= 1, 5000);
    await page.click('#view3d-msg button:not([hidden]):has-text("다시 그리기")');
    s = await waitFor(page, (x) => x.status === 'running' && !x.msgShown, 5000);
    await wait(400);
    const s3 = await snap(page);
    check(`${tag} 복구 뒤 ▶ 다시 그리기(실제 클릭): 그리기 재개, 경기는 정지 유지(직접 재개), 입력 0, 계산 멈춤`, s.status === 'running' && s3.drive.paused && s3.drive.input.steer === 0 && s3.drive.input.throttle === 0 && s3.drive.tick === s.drive.tick,
      `입력 ${JSON.stringify(s3.drive.input)} · 계산 ${s.drive.tick}→${s3.drive.tick}`);
    check(`${tag} 안내 종료 뒤 주행 버튼 다시 보임`, (await shown(page, '#pads')) && (await shown(page, '#view3d-drive')) && (await shown(page, '[data-control="throttle"]')));
    await page.keyboard.up('KeyW'); await page.keyboard.up('KeyA'); await page.keyboard.up('KeyD');
    await page.click('#view3d-pause'); await wait(500);
    s = await snap(page);
    check(`${tag} ▶ 재개(실제 클릭) 뒤 계산 진행, 잘못된 차량 복구 0건 (손실 중 R 실행 안 됨)`, !s.drive.paused && s.drive.tick > s3.drive.tick && s.drive.recoveries === rec0, `복구 ${rec0} → ${s.drive.recoveries}`);
    // 정상 조작 복원: 키보드·터치
    await page.keyboard.down('KeyW'); await wait(80);
    const k = await snap(page);
    await page.keyboard.up('KeyW');
    await touchAt(cdp, 'touchStart', [L]); await touchAt(cdp, 'touchStart', [L, T]);
    const t2 = await snap(page);
    await touchAt(cdp, 'touchEnd', [L, T]);
    check(`${tag} 정상 조작 복원: W 가속 1, 터치 ◀+가속 두 손가락`, k.drive.frameInput.throttle === 1 && t2.drive.input.steer === -1 && t2.drive.input.throttle === 1 && t2.drive.pointers === 2, `${JSON.stringify(t2.drive.input)}`);

    // ── 2회차: 자동 가속 중 화면 손실 (설정은 보존, 유효 입력만 0) ──
    await page.click('#view3d-auto'); await wait(100);
    s = await snap(page);
    const autoOn = s.drive.autoAccel && s.drive.input.throttle === 1;
    const rec1 = s.drive.recoveries;
    await page.keyboard.down('KeyR'); // 누른 채 손실 (keydown 은 손실 전이라 정상 복구 1회. 아래 횟수는 손실 뒤 기준)
    await lose(page);
    s = await waitFor(page, (x) => x.status === 'lost', 5000);
    const recLost = s.drive.recoveries;
    await page.keyboard.up('KeyR');
    await page.keyboard.press('KeyR');
    check(`${tag} 자동 가속 중 화면 손실: 자동 가속 설정은 켬 그대로, 유효 입력 가속 0, 대기 복구 없음`, autoOn && s.drive.autoAccel && s.drive.input.throttle === 0 && !s.drive.pendingRecover && s.drive.paused, `${JSON.stringify(s.drive.input)} auto ${s.drive.autoAccel}`);
    await restore(page);
    await waitFor(page, (x) => x.restored >= 2, 5000);
    await page.click('#view3d-msg button:not([hidden]):has-text("다시 그리기")');
    await waitFor(page, (x) => x.status === 'running' && !x.msgShown, 5000);
    await page.click('#view3d-pause'); await wait(400);
    s = await snap(page);
    check(`${tag} 복구·재개 뒤 자동 가속 다시 적용(가속 1), 손실 뒤 복구 실행 0건`, s.drive.autoAccel && s.drive.input.throttle === 1 && s.drive.frameInput.throttle === 1 && s.drive.recoveries === recLost && recLost <= rec1 + 1,
      `복구 ${rec1} → 손실 시점 ${recLost} → ${s.drive.recoveries}`);
    check(`${tag} 콘솔 오류 0건, 외부 요청·요청 실패·404 0건`, log.errors.length + log.outside.length + log.failed.length === 0, [...log.errors, ...log.outside, ...log.failed].join(', '));
    await ctx.close();
  }

  // ── WebGL 초기화 실패 (3D 캔버스만 WebGL 을 못 얻음): 안내가 맨 위, 주행 버튼 숨김, 입력 무효, 안내 버튼 실제로 누를 수 있음 ──
  const initFail = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return this.id === 'view3d-canvas' && /webgl/.test(t) ? null : g.call(this, t, ...a); }; };
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page, log, cdp } = await open({ width: w, height: h }, initFail);
    let s = await waitFor(page, (x) => x.status === 'failed', 15000);
    const btn = await msgButtons(page), fit = await msgFits(page);
    check(`${tag} WebGL 초기화 실패: 안내 표시, 주행 버튼 숨김, 안내 내용 화면 안, 버튼 ${btn.length}개 모두 맨 위·화면 안`,
      s.reason === 'init' && s.msgShown && !(await shown(page, '#pads')) && !(await shown(page, '#view3d-drive')) && fit.fits && btn.length === 2 && btn.every((b) => b.top && b.inView),
      `안내 높이 ${fit.h}px · ${btn.map((b) => `${b.text}:${b.top ? '보임' : `가림(${b.hit})`}`).join(' ')}`);
    await page.keyboard.down('KeyW'); await page.keyboard.press('KeyR');
    await touchAt(cdp, 'touchStart', [{ x: w - 60, y: h - 60, id: 1 }]);
    s = await snap(page);
    await touchAt(cdp, 'touchEnd', [{ x: w - 60, y: h - 60, id: 1 }]);
    await page.keyboard.up('KeyW');
    check(`${tag} 초기화 실패 중 W·R·터치 입력 무효 (입력 0, 대기 복구 없음, 계산 0회)`, s.drive && s.drive.input.throttle === 0 && !s.drive.pendingRecover && s.drive.pointers === 0 && s.drive.tick === 0 && s.drive.recoveries === 0, JSON.stringify(s.drive && s.drive.input));
    if (w === 568) {
      // 가장 작은 화면에서 '← 2D' 를 실제로 눌러 2D 화면으로 돌아가는지
      await page.click('#view3d-msg .row > a');
      await page.waitForURL((u) => !u.search.includes('view=3d'), { timeout: 5000 }).catch(() => {});
      check(`${tag} 초기화 실패 안내의 '← 2D' 실제 클릭 → 2D 화면으로 이동`, !page.url().includes('view=3d'), page.url().replace(origin, ''));
    }
    // 흉내 낸 실패 때문에 Three.js 가 스스로 남기는 'Error creating WebGL context' 1줄은 예상된 것이라 뺀다. 그 밖의 오류는 0건이어야 한다
    const other = log.errors.filter((e) => !/THREE\.WebGLRenderer: Error creating WebGL context/.test(e));
    check(`${tag} 초기화 실패 화면: 예상된 Three.js 생성 실패 1줄 밖의 콘솔 오류 0건, 외부 요청 0건`, other.length + log.outside.length === 0 && log.errors.length <= 1, [...other, ...log.outside].join(', ') || `예상된 줄 ${log.errors.length}개`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
