// 3D-0 시험 화면(?view=3d)의 휴대폰·태블릿 화면 크기 검사 (Chromium 모바일 에뮬레이션).
// - 휴대폰은 PRD 공식 대상 기기가 아니다. 이 검사는 화면 배치 보완용이다 (2026-12-14 사용자 요청).
// - Chromium 에뮬레이션은 iPhone Safari·Android 실기기 결과가 아니다. 안전 영역(노치)은 Chromium에서 0으로 나와 확인할 수 없다.
// - 이 환경의 WebGL은 SwiftShader(소프트웨어 렌더링)이다.
// 실행: node tests/mobile3d.check.mjs   (SHOTDIR=폴더 를 주면 화면을 저장)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOTDIR = process.env.SHOTDIR;
const shot = async (page, name) => { if (SHOTDIR) writeFileSync(join(SHOTDIR, name), await page.screenshot()); };

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
// 3D-0 직선 시험 장면은 3D-1부터 ?view=3d&scene=straight 로 보존한다 (기본 ?view=3d = 3D-1 하버 링, tests/harbor3d.check.mjs)
const URL3D = `${origin}${BASE}?view=3d&scene=straight`;
const browser = await chromium.launch();

// [가로, 세로, 기기 DPR]. 휴대폰 크기 판정(짧은 변 600 미만, 제안)에 따라 1194×834만 펼친 채 시작한다
const SIZES = [[320, 568, 2], [390, 844, 3], [412, 915, 3], [568, 320, 2], [667, 280, 2], [844, 390, 3], [915, 412, 3], [1194, 834, 2]];
const MAX_DPR = 1.5; // js/ui/view3d.js (제안값). Three.js 는 렌더링 크기를 내림(floor)한다
const MIN_TOUCH = 44; // 누를 수 있는 최소 크기 CSS px (제안, iOS 권장 44pt)

async function open(w, h, dpr, { route, init } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  if (route) await page.route(route.match, route.handler);
  const log = { outside: [], failed: [], errors: [] };
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(URL3D);
  return { ctx, page, log };
}
const snap = (page) => page.evaluate(() => window.__agp3d ? window.__agp3d.snapshot() : null);
async function waitFor(page, fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const s = await snap(page);
    if (s && fn(s)) return s;
    if (Date.now() > end) return s;
    await wait(50);
  }
}
const rect = (page, sel) => page.evaluate((q) => {
  const e = document.querySelector(q);
  if (!e || e.hidden || getComputedStyle(e).display === 'none') return null;
  const r = e.getBoundingClientRect();
  return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
}, sel);
const inside = (r, w, h) => r && r.l >= 0 && r.t >= 0 && r.r <= w + 0.5 && r.b <= h + 0.5;
const overlap = (a, b) => !!(a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b);
const fmtR = (r) => (r ? `${Math.round(r.l)},${Math.round(r.t)}–${Math.round(r.r)},${Math.round(r.b)}` : '없음');

// 화면 픽셀: 장면 색 비율과 차량(청록) 위치(CSS px)
async function sceneInfo(page, dpr) {
  const png = decodePng(await page.screenshot());
  const n = png.width * png.height;
  const c = { sky: 0, grass: 0, asphalt: 0, car: 0 };
  let cl = Infinity, ct = Infinity, cr = -1, cb = -1;
  for (let i = 0; i < n; i++) {
    const r = png.data[i * 4], g = png.data[i * 4 + 1], b = png.data[i * 4 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (Math.abs(r - 135) < 20 && Math.abs(g - 206) < 20 && Math.abs(b - 235) < 20) c.sky++;
    else if (g > r + 25 && g > b + 25) c.grass++;
    else if (mx - mn < 14 && (r + g + b) / 3 > 35 && (r + g + b) / 3 < 110) c.asphalt++;
    else if (b > 150 && g > 130 && r < 80) {
      c.car++;
      const x = i % png.width, y = Math.floor(i / png.width);
      cl = Math.min(cl, x); cr = Math.max(cr, x); ct = Math.min(ct, y); cb = Math.max(cb, y);
    }
  }
  const pct = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +(100 * v / n).toFixed(2)]));
  const car = c.car ? { l: cl / dpr, t: ct / dpr, r: (cr + 1) / dpr, b: (cb + 1) / dpr } : null;
  return { pct, car };
}

// ===== 1. 화면 크기별 정상 실행·배치·접기·펼치기·회전·2D 복귀
for (const [w, h, dpr] of SIZES) {
  const tag = `${w}×${h}`;
  const compact = Math.min(w, h) < 600;
  const { ctx, page, log } = await open(w, h, dpr);
  const s = await waitFor(page, (x) => x.status === 'running' && x.frames > 20 && x.fps > 0);
  const sc = await sceneInfo(page, dpr);
  if ([`390×844`, `844×390`, `568×320`, `1194×834`].includes(tag)) await shot(page, `3d-0-${w}x${h}.png`);
  check(`${tag}: 3D 장면 표시(하늘·잔디·도로·차량)`, s?.status === 'running' && sc.pct.sky > 3 && sc.pct.grass > 3 && sc.pct.asphalt > 8 && sc.pct.car > 0.2,
    `하늘 ${sc.pct.sky}% 잔디 ${sc.pct.grass}% 도로 ${sc.pct.asphalt}% 차 ${sc.pct.car}%`);
  check(`${tag}: DPR 상한 ${MAX_DPR} 유지 (기기 ${dpr})`, s.dpr === MAX_DPR && s.bufferW === Math.floor(w * MAX_DPR) && s.bufferH === Math.floor(h * MAX_DPR), `${s.bufferW}×${s.bufferH}`);
  check(`${tag}: 진단 정보 기본 ${compact ? '접힘' : '펼침'}`, s.infoOpen === !compact && (await page.getAttribute('#view3d-info-toggle', 'aria-expanded')) === String(!compact));
  const tg = await rect(page, '#view3d-info-toggle'), bk = await rect(page, '#view3d-bar a'), body0 = await rect(page, '#view3d-info-body');
  check(`${tag}: 요약 버튼·2D 복귀 버튼이 화면 안, 서로 안 겹침, 누를 수 있는 크기`, inside(tg, w, h) && inside(bk, w, h) && !overlap(tg, bk)
    && bk.w >= MIN_TOUCH && bk.h >= MIN_TOUCH && tg.h >= MIN_TOUCH, `요약 ${fmtR(tg)} 복귀 ${fmtR(bk)}`);
  check(`${tag}: 기본 상태에서 차량을 가리는 창 없음`, !!sc.car && !overlap(sc.car, tg) && !overlap(sc.car, bk) && !overlap(sc.car, body0), `차 ${fmtR(sc.car)}`);
  const scroll = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bw: document.body.scrollWidth, iw: innerWidth, ih: innerHeight }));
  check(`${tag}: 전체 화면 가로·세로 스크롤 없음`, scroll.sw <= scroll.iw && scroll.bw <= scroll.iw && scroll.sh <= scroll.ih, JSON.stringify(scroll));
  // 터치로 펼치기/접기
  await page.tap('#view3d-info-toggle');
  await wait(150);
  const expandedNow = (await snap(page)).infoOpen;
  check(`${tag}: 터치로 ${compact ? '펼치기' : '접기'}`, expandedNow === compact && (await page.getAttribute('#view3d-info-toggle', 'aria-expanded')) === String(compact));
  if (!expandedNow) { await page.tap('#view3d-info-toggle'); await wait(150); }
  const b2 = await rect(page, '#view3d-info-body');
  const bi = await page.evaluate(() => { const e = document.getElementById('view3d-info-body'); return { text: e.textContent, oy: getComputedStyle(e).overflowY, sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth }; });
  check(`${tag}: 펼친 정보 — 기존 측정 항목 모두 보존(GPU·FPS·해상도·DPR·호출·삼각형·첫 화면)`,
    ['GPU:', 'FPS:', '화면:', '렌더링:', 'DPR', '그리기 호출', '삼각형', '첫 화면', 'Three.js: r187', 'WebGL 2: 사용 가능'].every((k) => bi.text.includes(k)));
  check(`${tag}: 펼친 정보창이 화면 안(넘치면 안에서 스크롤), 긴 GPU 이름 줄바꿈, 버튼과 안 겹침`,
    inside(b2, w, h) && bi.sw <= bi.cw && (bi.sh <= bi.ch || bi.oy === 'auto') && !overlap(b2, tg) && !overlap(b2, bk),
    `창 ${fmtR(b2)}, 내용 높이 ${bi.sh}/${bi.ch}`);
  // 키보드: Enter·Space 로 접고 펴기
  await page.focus('#view3d-info-toggle');
  await page.keyboard.press('Enter');
  await wait(100);
  const k1 = (await snap(page)).infoOpen;
  await page.keyboard.press('Space');
  await wait(100);
  const k2 = (await snap(page)).infoOpen;
  check(`${tag}: 키보드 Enter·Space 로 접기·펼치기`, k1 === false && k2 === true);
  // 회전: 가로↔세로를 바꿔도 버튼이 화면 안, 장면 비율 유지, 정보창 상태 유지
  await page.setViewportSize({ width: h, height: w });
  const r = await waitFor(page, (x) => x.cssW === h && x.canvasW === Math.floor(h * MAX_DPR), 3000);
  const tgR = await rect(page, '#view3d-info-toggle'), bkR = await rect(page, '#view3d-bar a'), bodyR = await rect(page, '#view3d-info-body');
  const f = r.frames; await wait(300); const r2 = await snap(page);
  check(`${tag} → 회전 ${h}×${w}: 버튼·정보창 화면 안, 비율 ${(h / w).toFixed(3)}, 계속 그림`,
    inside(tgR, h, w) && inside(bkR, h, w) && inside(bodyR, h, w) && !overlap(tgR, bkR) && Math.abs(r2.aspect - h / w) < 1e-6 && r2.frames > f && r2.infoOpen === true,
    `요약 ${fmtR(tgR)} 복귀 ${fmtR(bkR)} 정보창 ${fmtR(bodyR)}`);
  await page.setViewportSize({ width: w, height: h });
  await waitFor(page, (x) => x.cssW === w, 3000);
  // 2D 복귀 (터치)
  await page.tap('#view3d-bar a');
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
  check(`${tag}: 터치로 2D 화면 복귀`, (await page.evaluate(() => location.pathname + location.search)) === BASE + '?race=1'
    && (await page.evaluate(() => window.__agp.snapshot().race?.cars.length)) === 8);
  check(`${tag}: 콘솔 오류·외부 요청·요청 실패 0건`, log.errors.length === 0 && log.outside.length === 0 && log.failed.length === 0,
    [...log.errors, ...log.outside, ...log.failed].join(', '));
  await ctx.close();
}

// ===== 2. 휴대폰 가로에서 탭 이탈·복귀
{
  const { ctx, page } = await open(844, 390, 3);
  await waitFor(page, (x) => x.status === 'running' && x.frames > 20);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const a = await snap(page); await wait(1200); const b = await snap(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(250);
  const c = await snap(page);
  const dx = Math.abs(c.carX - b.carX), moved = Math.min(dx, 200 - dx);
  check('844×390: 탭 숨김 때 멈추고, 복귀 후 다시 그림(밀린 시간 따라잡지 않음)', a.status === 'hidden' && b.frames === a.frames && c.status === 'running' && c.frames > b.frames && moved < 12,
    `이동 ${moved.toFixed(1)}m`);
  await ctx.close();
}

// ===== 3. 작은 화면의 오류 화면: 버튼이 화면 안, 누를 수 있고, 2D 복귀
const FAILS = [
  ['view3d.js 로딩 실패', { route: { match: /\/js\/ui\/view3d\.js(?:\?.*)?$/, handler: (r) => r.fulfill({ status: 404, body: 'x' }) } }, '.boot-error'],
  ['three.core.js 로딩 실패', { route: { match: '**/vendor/three/three.core.js', handler: (r) => r.fulfill({ status: 404, body: 'x' }) } }, '#view3d-msg'],
  ['WebGL 2 미지원', { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; } }, '#view3d-msg'],
];
for (const [w, h, dpr] of [[320, 568, 2], [568, 320, 2], [667, 280, 2]]) {
  for (const [name, opts, box] of FAILS) {
    const { ctx, page } = await open(w, h, dpr, opts);
    await page.waitForSelector(`${box}:not([hidden])`, { timeout: 8000 });
    await wait(100);
    if (w === 568 && name === 'view3d.js 로딩 실패') await shot(page, '3d-0-fail-boot-568x320.png');
    if (w === 568 && name === 'three.core.js 로딩 실패') await shot(page, '3d-0-fail-module-568x320.png');
    const bx = await rect(page, box), back = await rect(page, `${box} a`), retry = await rect(page, `${box} button:not([hidden])`);
    check(`${w}×${h} ${name}: 안내창·2D 복귀·다시 시도 버튼이 화면 안, 누를 수 있는 크기`,
      inside(bx, w, h) && inside(back, w, h) && inside(retry, w, h) && back.h >= MIN_TOUCH && retry.h >= MIN_TOUCH, `창 ${fmtR(bx)} 복귀 ${fmtR(back)}`);
    await page.tap(`${box} a`);
    await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
    check(`${w}×${h} ${name}: 터치로 2D 복귀(?view=3d 제거)`, (await page.evaluate(() => location.pathname + location.search)) === BASE + '?race=1'
      && (await page.evaluate(() => window.__agp.snapshot().race?.cars.length)) === 8);
    await ctx.close();
  }
}

await browser.close();
server.close();
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
