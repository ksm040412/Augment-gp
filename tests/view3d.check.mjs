// 3D-0 호환성 시험 화면(?view=3d) 브라우저 검사 (Chromium).
// - 이 환경의 Chromium은 SwiftShader(소프트웨어 렌더링)로 WebGL 2를 만든다. 여기서 잰 FPS는 실기기 성능이 아니다.
// - 실제 iPad Safari·사지방 PC 검사를 대신하지 않는다.
// 실행: node tests/view3d.check.mjs   (SHOT=파일.png 를 주면 정상 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const VERSION = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
// 3D-0 직선 시험 장면은 3D-1부터 ?view=3d&scene=straight 로 보존한다 (기본 ?view=3d = 3D-1 하버 링, tests/harbor3d.check.mjs)
const URL3D = `${origin}${BASE}?view=3d&scene=straight`;
const browser = await chromium.launch();

// 페이지 열기 + 요청·콘솔 기록
async function open(ctxOpts, url, { init, route } = {}) {
  const ctx = await browser.newContext(ctxOpts);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  if (route) await page.route(route.match, route.handler);
  const log = { requests: [], outside: [], failed: [], errors: [], warnings: [] };
  page.on('request', (r) => { log.requests.push(r.url()); if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); else if (m.type() === 'warning') log.warnings.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(url);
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
const is3dFile = (u) => /\/vendor\/three\/|\/js\/render\/3d\/|\/js\/ui\/view3d\.js/.test(u);

// 화면 픽셀 분류 (임시 색 #87CEEB·#529B52·#42464D·#00C8D7·#E43D30 에 조명이 더해진 값)
async function colorShares(page) {
  const png = decodePng(await page.screenshot());
  const n = png.width * png.height;
  const c = { sky: 0, grass: 0, asphalt: 0, car: 0, curb: 0 };
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const r = png.data[i * 4], g = png.data[i * 4 + 1], b = png.data[i * 4 + 2];
    if (i % 97 === 0) seen.add((r >> 4) * 256 + (g >> 4) * 16 + (b >> 4));
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (Math.abs(r - 135) < 20 && Math.abs(g - 206) < 20 && Math.abs(b - 235) < 20) c.sky++;
    else if (g > r + 25 && g > b + 25) c.grass++;
    else if (mx - mn < 14 && (r + g + b) / 3 > 35 && (r + g + b) / 3 < 110) c.asphalt++;
    else if (b > 150 && g > 130 && r < 80) c.car++;
    else if (r > 170 && g < 90 && b < 90) c.curb++;
  }
  const pct = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +(100 * v / n).toFixed(2)]));
  return { pct, colors: seen.size };
}
const sceneOk = ({ pct, colors }) => pct.sky > 5 && pct.grass > 5 && pct.asphalt > 10 && pct.car > 0.3 && pct.curb > 0.1 && colors > 8;
const fmt = ({ pct, colors }) => `하늘 ${pct.sky}% 잔디 ${pct.grass}% 도로 ${pct.asphalt}% 차 ${pct.car}% 연석 ${pct.curb}%, 색 ${colors}종`;

// ===== 1. 정상 실행 (PC 1280×720)
{
  const { ctx, page, log } = await open({ viewport: { width: 1280, height: 720 } }, URL3D);
  const s = await waitFor(page, (x) => x.status === 'running' && x.frames > 30);
  check('?view=3d 진입, 실행 중', s?.status === 'running', s?.status);
  check('버전 표시', s?.version === VERSION && (await page.textContent('#view3d-info-body')).includes(`v${VERSION}`), VERSION);
  check('실제 WebGL 2 컨텍스트 생성', s?.webgl2 === true && await page.evaluate(() => document.getElementById('view3d-canvas').getContext('webgl2') instanceof WebGL2RenderingContext), s?.gpu);
  check('Three.js 로컬 모듈 로딩 (r187, vendor/three 2개 파일)', s?.revision === '187'
    && log.requests.some((u) => u.endsWith(`${BASE}vendor/three/three.module.js`)) && log.requests.some((u) => u.endsWith(`${BASE}vendor/three/three.core.js`)));
  const shares = await colorShares(page);
  if (process.env.SHOT) writeFileSync(process.env.SHOT, await page.screenshot());
  check('지면·도로·연석·차량이 보이고 화면이 비어 있지 않음', sceneOk(shares), fmt(shares));
  check('그리기 호출·삼각형 수 측정됨', s?.calls > 0 && s?.triangles > 0, `호출 ${s?.calls}, 삼각형 ${s?.triangles}`);
  // 표시용 움직임 한 바퀴(200m ÷ 25m/s = 8초) 동안 0.4초마다 찍어 도로가 끊기거나 가려지지 않는지 본다
  // (처음 판에서 차가 x≈86m일 때 지면이 도로를 덮던 문제의 회귀 검사)
  const loopBad = [];
  let loopN = 0;
  for (const end = Date.now() + 8500; Date.now() < end; loopN++) {
    const sh = await colorShares(page);
    if (!sceneOk(sh)) loopBad.push(`x=${(await snap(page)).carX.toFixed(0)}m: ${fmt(sh)}`);
    await wait(400);
  }
  check('표시 한 바퀴(8초) 내내 도로·연석·차량 정상', loopBad.length === 0, loopBad.length ? loopBad.join(' / ') : `${loopN}장 확인`);
  const f1 = (await snap(page)).frames; await wait(1000); const s2 = await snap(page);
  check('렌더링 프레임 계속 갱신 (1초)', s2.frames - f1 >= 10, `${s2.frames - f1}프레임`);
  check('첫 화면 시간 측정됨', s2.firstFrameMs > 0, `${Math.round(s2.firstFrameMs)}ms, Three.js 불러오기 ${Math.round(s2.threeLoadMs)}ms`);
  // 자동 성능 측정 (소프트웨어 렌더링 — 실기기 아님)
  const fps = [];
  for (let i = 0; i < 5; i++) { await wait(1000); fps.push((await snap(page)).fps); }
  console.log(`참고 - 자동 FPS 5초 (SwiftShader 소프트웨어 렌더링, 실기기 성능 아님): ${fps.join(', ')}`);
  // 창 크기 변경
  await page.setViewportSize({ width: 900, height: 700 });
  const r = await waitFor(page, (x) => x.canvasW === 900 && x.canvasH === 700, 3000);
  check('캔버스 크기 변경 반영 (900×700)', r.canvasW === 900 && r.canvasH === 700 && Math.abs(r.aspect - 900 / 700) < 1e-6, `${r.canvasW}×${r.canvasH}, 비율 ${r.aspect.toFixed(4)}`);
  // 탭 이탈과 복귀: 숨기면 멈추고, 돌아오면 밀린 시간을 몰아 쓰지 않는다
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const h1 = await snap(page); await wait(1500); const h2 = await snap(page);
  check('탭 숨김: 그리기 멈춤', h1.status === 'hidden' && h2.frames === h1.frames, `${h1.status}, 프레임 ${h1.frames}→${h2.frames}`);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(250);
  const h3 = await snap(page);
  const span = 200, dx = Math.abs(h3.carX - h2.carX), moved = Math.min(dx, span - dx);
  check('탭 복귀: 다시 그리고, 숨긴 1.5초를 따라잡지 않음', h3.status === 'running' && h3.frames > h2.frames && moved < 12, `이동 ${moved.toFixed(1)}m (따라잡으면 37m 이상)`);
  // WebGL 컨텍스트 손실 → 멈춤·안내 → 복구 → 사용자가 다시 그리기
  await page.evaluate(() => { window.__lose = document.getElementById('view3d-canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
  const l1 = await waitFor(page, (x) => x.status === 'lost', 3000); await wait(500); const l2 = await snap(page);
  const resumeBtn = page.locator('#view3d-msg button', { hasText: '다시 그리기' });
  check('컨텍스트 손실: 멈추고 안내 표시, 다시 그리기는 복구 전까지 비활성', l1.status === 'lost' && l2.frames === l1.frames && l2.msgShown && await resumeBtn.isDisabled(), l2.msgTitle);
  await page.evaluate(() => window.__lose.restoreContext());
  await waitFor(page, (x) => x.restored > 0, 3000);
  const l3 = await snap(page);
  check('복구 후에도 사용자가 누르기 전에는 멈춤', l3.status === 'lost' && await resumeBtn.isEnabled());
  await resumeBtn.click();
  const l4 = await waitFor(page, (x) => x.status === 'running' && x.frames > l3.frames + 10, 3000);
  const shares2 = await colorShares(page);
  check('다시 그리기 후 장면 정상', l4.status === 'running' && !l4.msgShown && sceneOk(shares2), fmt(shares2));
  // 2D 화면으로 돌아가기
  await page.click('#view3d-bar a');
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
  const back = await page.evaluate(() => ({ url: location.pathname + location.search, s: window.__agp.snapshot() }));
  check('← 2D 화면으로: 기본 8대 경기 화면 열림', back.url === BASE + '?race=1' && back.s.mode === 'drive' && !back.s.solo && back.s.race?.cars.length === 8, back.url);
  check('정상 경로: 콘솔 오류 0건', log.errors.length === 0, log.errors.join(' | '));
  check('정상 경로: 외부 요청·경로 밖 요청 0건, 요청 실패·404 0건', log.outside.length === 0 && log.failed.length === 0, [...log.outside, ...log.failed].join(', '));
  if (log.warnings.length) console.log(`참고 - 콘솔 경고 ${log.warnings.length}건 (예: ${log.warnings[0].slice(0, 90)})`);
  await ctx.close();
}

// ===== 2. iPad 가로·세로 회전 (기기 DPR 2 → 적용 1.5)
{
  const { ctx, page, log } = await open({ ...devices['iPad Pro 11 landscape'] }, URL3D);
  const a = await waitFor(page, (x) => x.status === 'running' && x.frames > 10);
  check('iPad 가로: DPR 상한 1.5 적용, 렌더링 해상도 = 화면 × 1.5', a.dpr === 1.5 && a.bufferW === Math.round(a.cssW * 1.5) && a.bufferH === Math.round(a.cssH * 1.5),
    `화면 ${a.cssW}×${a.cssH}, 렌더링 ${a.bufferW}×${a.bufferH}, 기기 DPR ${a.deviceDpr}`);
  const vp = page.viewportSize();
  await page.setViewportSize({ width: vp.height, height: vp.width });
  const b = await waitFor(page, (x) => x.cssW === vp.height && x.bufferW === Math.round(vp.height * 1.5), 3000);
  const f = b.frames; await wait(500); const b2 = await snap(page);
  check('iPad 세로 회전: 비율·해상도 다시 맞추고 계속 그림', Math.abs(b2.aspect - vp.height / vp.width) < 1e-6 && b2.bufferH === Math.round(vp.width * 1.5) && b2.frames > f,
    `비율 ${b2.aspect.toFixed(4)}, 렌더링 ${b2.bufferW}×${b2.bufferH}`);
  await page.setViewportSize(vp);
  const c = await waitFor(page, (x) => x.cssW === vp.width && Math.abs(x.aspect - vp.width / vp.height) < 1e-6, 3000);
  const shares = await colorShares(page);
  check('iPad 가로로 복귀: 비율 유지, 장면 정상', Math.abs(c.aspect - vp.width / vp.height) < 1e-6 && sceneOk(shares), fmt(shares));
  check('iPad: 콘솔 오류·외부 요청·요청 실패 0건', log.errors.length === 0 && log.outside.length === 0 && log.failed.length === 0, [...log.errors, ...log.outside, ...log.failed].join(', '));
  await ctx.close();
}

// ===== 3. WebGL 2 사용 불가 (WebGL 1만 됨 / 둘 다 안 됨)
for (const [name, init] of [
  ['WebGL 1만 가능', () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; }],
  ['WebGL 꺼짐', () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; }],
]) {
  const { ctx, page, log } = await open({ viewport: { width: 1280, height: 720 } }, URL3D, { init });
  const s = await waitFor(page, (x) => x.status === 'failed', 5000);
  const text = await page.textContent('#view3d-msg');
  check(`${name}: 안내 표시 (빈 화면 아님)`, s?.reason === 'no-webgl2' && s.msgShown && text.includes('3D 화면을 실행할 수 없습니다') && text.includes(name === 'WebGL 1만 가능' ? 'WebGL 1만 가능' : '그래픽 가속'), s?.detail);
  // 미니맵의 차 색은 car-livery.js 색 표를 쓴다. 이 파일 하나만 허용하고, 다른 파일을 끌어오지 않는 색 자료인지도 확인한다
  const files3d = [...new Set(log.requests.map((u) => new URL(u).pathname.slice(BASE.length)).filter((f) => /^(vendor\/three|js\/render\/3d)\//.test(f)))];
  check(`${name}: Three.js·3D 장면 파일을 내려받지 않음 (색 표 car-livery.js 만)`, files3d.every((f) => f === 'js/render/3d/car-livery.js'), files3d.join(', '));
  check(`${name}: car-livery.js 는 다른 파일을 불러오지 않는 색 자료`, !/^\s*(import\b|export\b.*\bfrom\b)|\bimport\s*\(/m.test(readFileSync(new URL('../js/render/3d/car-livery.js', import.meta.url), 'utf8')));
  check(`${name}: 콘솔 오류 0건`, log.errors.length === 0, log.errors.join(' | '));
  await page.click('#view3d-msg a');
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
  check(`${name}: 2D 화면으로 복귀해 경기 화면 사용 가능`, (await page.evaluate(() => window.__agp.snapshot().race?.cars.length)) === 8);
  await ctx.close();
}

// ===== 4. WebGL 2 확인은 되지만 장면 캔버스 생성 실패 (초기화 실패)
{
  const init = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return this.id === 'view3d-canvas' && /webgl/.test(t) ? null : g.call(this, t, ...a); }; };
  const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } }, URL3D, { init });
  const s = await waitFor(page, (x) => x.status === 'failed', 8000);
  check('WebGL 초기화 실패: 이유와 2D 복귀 버튼 표시', s?.reason === 'init' && s.msgShown && await page.locator('#view3d-msg a').isVisible(), s?.detail);
  await ctx.close();
}

// ===== 5. 모듈 파일 로딩 실패: 3D 화면 흐름(view3d.js)이 뜬 뒤 장면·Three.js 파일 404
for (const file of ['js/render/3d/test-scene.js', 'vendor/three/three.module.js', 'vendor/three/three.core.js']) {
  const route = { match: `**/${file}`, handler: (r) => r.fulfill({ status: 404, body: 'not found' }) };
  const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } }, URL3D, { route });
  const s = await waitFor(page, (x) => x.status === 'failed', 8000);
  const name = file.split('/').pop();
  check(`${name} 로딩 실패: 안내와 원인 표시`, s?.reason === 'module' && s.msgShown && s.msgTitle.includes('불러오지 못했습니다'), s?.detail);
  await page.click('#view3d-msg a');
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
  check(`${name} 로딩 실패: 2D 화면 복귀(?view=3d 제거, 하위 경로 유지)`, (await page.evaluate(() => location.pathname + location.search)) === BASE + '?race=1'
    && (await page.evaluate(() => window.__agp.snapshot().race?.cars.length)) === 8);
  await ctx.close();
}

// ===== 5b. 첫 3D 파일(view3d.js) 자체를 못 받음 → boot.js 안내 (Codex 3D-0 검토 P1)
{
  const route = { match: /\/js\/ui\/view3d\.js(?:\?.*)?$/, handler: (r) => r.fulfill({ status: 404, body: 'not found' }) };
  const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } }, URL3D, { route });
  await page.waitForSelector('.boot-error', { timeout: 8000 });
  const text = await page.textContent('.boot-error');
  check('view3d.js 로딩 실패: 안내·원인·2D 복귀·다시 시도 버튼 표시', text.includes('불러오지 못했습니다') && text.includes('원인')
    && await page.locator('.boot-error a', { hasText: '2D 화면으로' }).isVisible() && await page.locator('.boot-error button', { hasText: '다시 시도' }).isVisible());
  await page.click('.boot-error a');
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
  check('view3d.js 로딩 실패: 2D 화면 복귀(?view=3d 제거, 하위 경로 유지)', (await page.evaluate(() => location.pathname + location.search)) === BASE + '?race=1'
    && (await page.evaluate(() => window.__agp.snapshot().race?.cars.length)) === 8);
  await ctx.close();
}

// ===== 6. 기존 화면은 3D 파일을 내려받지 않는다
for (const q of ['?race=1', '?solo=1', '?check=input']) {
  const { ctx, page, log } = await open({ ...devices['iPad Pro 11 landscape'] }, `${origin}${BASE}${q}`);
  await page.waitForFunction(() => window.__agp, null, { timeout: 8000 });
  await wait(800);
  const s = await page.evaluate(() => window.__agp.snapshot());
  const name = q || '기본';
  const okMode = q === '?check=input' ? s.mode === 'input' : q === '?solo=1' ? s.solo && s.loaded : s.race?.cars.length === 8 && s.race.lights;
  check(`${name} 화면: 정상 실행, 3D 파일 요청 0건, 콘솔 오류 0건`, okMode && !log.requests.some(is3dFile) && log.errors.length === 0 && log.outside.length === 0,
    log.requests.filter(is3dFile).join(', '));
  await ctx.close();
}

await browser.close();
server.close();
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
