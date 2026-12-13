// 1단계 1-1 하버 링 주행 화면 브라우저 검사 (Chromium). 실제 iPad Safari 검사를 대신하지 않는다.
// 실행: node tests/drive.check.mjs  (SHOT=경로 를 주면 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const VERSION = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const kmh = (d) => Math.round(Math.abs(d.forward) * 3.6);

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

async function open(contextOptions) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const bad = [], errors = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => bad.push(`요청 실패 ${r.url()}`));
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) bad.push(`외부/경로밖 ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(origin + BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 5000 }).catch(() => {});
  const snap = () => page.evaluate(() => window.__agp.snapshot());
  return { context, page, bad, errors, snap };
}

// ---- iPad 가로
const A = await open({ ...devices['iPad Pro 11 landscape'] });
let s = await A.snap();
check('주행 화면: 코스 데이터(./data/tracks.json) 하위 경로에서 로딩', s.mode === 'drive' && s.loaded && !s.loadError, s.loadError);
check('버전 표시값', s.version === VERSION, VERSION);
check('출발 상태: 도로 위 정지, 1랩 전', s.drive.surface === 'asphalt' && s.drive.speed === 0 && !s.drive.started);
const dSizes = await A.page.$$eval('button', (bs) => bs.filter((b) => b.offsetParent !== null).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }));
check('주행 화면: 보이는 모든 버튼 최소 48 CSS px', dSizes.every((v) => v >= 48), dSizes.map(Math.round).join(','));
check('복구 버튼은 보이고 테스트 다시 버튼은 숨김', await A.page.locator('#recover').isVisible() && !(await A.page.locator('#test-reset').isVisible()));

const cdp = await A.context.newCDPSession(A.page);
const center = async (sel) => { const b = await A.page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const T = { ...(await center('[data-control="throttle"]')), id: 2 };
const B = { ...(await center('[data-control="brake"]')), id: 3 };
const L = { ...(await center('[data-control="left"]')), id: 1 };
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });

await touch('touchStart', [T]);
await A.page.waitForTimeout(2500);
s = await A.snap();
const fast = kmh(s.drive);
check('가속 버튼 2.5초: 속도가 오른다', fast > 60, `${fast}km/h`);
await touch('touchStart', [T, B]);
await A.page.waitForTimeout(600);
s = await A.snap();
check('가속+브레이크 동시: 제동 우선으로 감속', kmh(s.drive) < fast, `${fast} → ${kmh(s.drive)}km/h`);
await touch('touchEnd', []);

const h0 = (await A.snap()).drive.heading;
await touch('touchStart', [T]);
await touch('touchStart', [T, L]);
await A.page.waitForTimeout(700);
s = await A.snap();
check('왼손 ◀ + 오른손 가속: 방향이 바뀌며 달린다', s.drive.heading !== h0 && kmh(s.drive) > 10, `방향 변화 ${((s.drive.heading - h0) * 180 / Math.PI).toFixed(0)}°`);
await touch('touchEnd', []);

await A.page.click('#recover');
await A.page.waitForTimeout(150);
s = await A.snap();
check('복구 버튼: 정지 상태로 다시 시작, 복구 1회', s.drive.recoveries === 1 && s.drive.speed === 0 && s.drive.surface === 'asphalt');
await A.page.keyboard.press('KeyR');
await A.page.waitForTimeout(150);
s = await A.snap();
check('R 키로도 복구 (제안)', s.drive.recoveries === 2);

// [검토5] R 키 직후(계산 전) 탭을 숨겼다 돌아오면 예전 복구 요청이 실행되지 않는다
const rec0 = (await A.snap()).drive.recoveries;
const sameFrame = await A.page.evaluate(() => {
  const t0 = window.__agp.snapshot().tick;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' }));
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  return window.__agp.snapshot().tick === t0; // 같은 계산 안에서 일어났는지
});
await A.page.waitForTimeout(300);
await A.page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
});
await A.page.waitForTimeout(400);
s = await A.snap();
check('[검토5] R 직후 탭 숨김 → 복귀: 예전 복구 요청 실행 0건', sameFrame && s.drive.recoveries === rec0 && s.drive.tick > 0, `복구 ${rec0} → ${s.drive.recoveries}`);

// [검토5] R 직후(계산 전) 정지했다가 재개해도 실행되지 않는다
const rec1 = s.drive.recoveries;
await A.page.evaluate(() => {
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' }));
  document.getElementById('pause').click();
});
await A.page.waitForTimeout(200);
await A.page.click('#pause');
await A.page.waitForTimeout(300);
s = await A.snap();
check('[검토5] R 직후 정지 → 재개: 예전 복구 요청 실행 0건', s.drive.recoveries === rec1 && !s.paused);

// 대조: 숨기지 않으면 R 은 정상적으로 복구된다
await A.page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })));
await A.page.waitForTimeout(150);
s = await A.snap();
check('[검토5] 대조: 아무 일 없으면 R 복구는 정상 실행', s.drive.recoveries === rec1 + 1);

await A.page.waitForTimeout(400);
s = await A.snap();
const ft = s.frameTicks;
check('주행 중 입력 프레임 tick 연속, 경기 계산 tick 과 일치', ft.every((t, i) => i === 0 || t === ft[i - 1] + 1) && s.drive.tick === s.tick, `시계 ${s.tick}, 경기 ${s.drive.tick}`);

await A.page.click('#pause');
const p0 = (await A.snap()).drive.tick;
await A.page.waitForTimeout(400);
check('일시정지 중에는 경기 계산이 멈춘다', (await A.snap()).drive.tick === p0);
await A.page.click('#pause');

if (process.env.SHOT) {
  await touch('touchStart', [T]);
  await A.page.waitForTimeout(1500);
  await A.page.screenshot({ path: process.env.SHOT });
  await touch('touchEnd', []);
}
check('외부 요청·404·요청 실패 0건', A.bad.length === 0, A.bad.join(', '));
check('콘솔 오류 0건', A.errors.length === 0, A.errors.join(' | '));
await A.context.close();

// ---- 사지방 PC 크기, 키보드로 한 바퀴 일부 주행
const P = await open({ viewport: { width: 1366, height: 768 } });
await P.page.keyboard.down('KeyW');
await P.page.waitForTimeout(3000);
s = await P.snap();
check('PC 키보드 W 3초: 결승선을 넘어 1랩 시작', s.drive.started && kmh(s.drive) > 80, `${kmh(s.drive)}km/h`);
await P.page.keyboard.up('KeyW');
await P.page.keyboard.down('KeyS');
await P.page.waitForTimeout(4000);
s = await P.snap();
check('PC 키보드 S: 정지 후 0.5초 더 누르면 후진', s.drive.forward < -0.3, `${(s.drive.forward * 3.6).toFixed(1)}km/h`);
await P.page.keyboard.up('KeyS');
check('PC 콘솔 오류·요청 실패 0건', P.errors.length === 0 && P.bad.length === 0, [...P.errors, ...P.bad].join(' | '));
await P.context.close();

// ---- 세로 시작: 정지 유지
const V = await open({ ...devices['iPad Pro 11'] });
await V.page.waitForTimeout(300);
s = await V.snap();
check('세로로 열면 주행 화면도 정지, 계산 0회', s.portrait && s.paused && s.drive.tick === 0);
await V.context.close();

await browser.close();
server.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length}개 중 ${results.length - failed}개 통과`);
process.exit(failed ? 1 : 0);
