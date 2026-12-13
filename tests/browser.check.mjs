// 브라우저 검사 (Chromium, iPad 가로 크기 흉내). 실제 iPad Safari 검사를 대신하지 않는다.
// 실행: node tests/browser.check.mjs   (playwright 가 설치된 개발 환경에서)
// 확인: 하위 경로 로딩, 외부 요청 0, 콘솔 오류 0, 버전 표시, 멀티터치(동시 누름 → 한쪽 떼기),
//       버튼 밖에서 떼기, 키보드, 탭 이탈 해제, 세로 전환 정지, 버튼 최소 48px
// 전역 설치된 playwright 도 찾도록 require 로 불러온다.
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';

const VERSION = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await context.newPage();

const bad = [];
const consoleErrors = [];
page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) bad.push(`외부/경로밖 ${r.url()}`); });
page.on('requestfailed', (r) => bad.push(`요청 실패 ${r.url()} ${r.failure()?.errorText}`));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

await page.goto(origin + BASE + '?check=input', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__agp);
const snap = () => page.evaluate(() => window.__agp.snapshot());

check('하위 경로에서 모든 파일 로딩, 외부 요청 0건', bad.length === 0, bad.join(', '));
check('콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.join(' | '));
check('favicon 이 빈 아이콘(data:,)으로 지정됨', await page.evaluate(() => document.querySelector('link[rel="icon"]')?.getAttribute('href')) === 'data:,');
check('버전 표시값', (await snap()).version === VERSION, VERSION);
check('경로 밖(/)에는 파일이 없음 (상대 경로 검증 전제)', (await page.request.get(origin + '/index.html')).status() === 404);

// --- 멀티터치: CDP로 손가락 두 개를 실제 터치 이벤트로 보낸다
const cdp = await context.newCDPSession(page);
const center = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const L = await center('[data-control="left"]');
const T = await center('[data-control="throttle"]');
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
const p1 = { ...L, id: 1 }, p2 = { ...T, id: 2 };

await touch('touchStart', [p1]);
await touch('touchStart', [p1, p2]);
let s = await snap();
check('왼손 ◀ + 오른손 가속 동시 누름', s.input.steer === -1 && s.input.throttle === 1 && s.pointers === 2, JSON.stringify(s.input));
await touch('touchEnd', [p2]);
s = await snap();
check('가속만 떼면 조향 −1 유지, 가속 0', s.input.steer === -1 && s.input.throttle === 0 && s.pointers === 1, JSON.stringify(s.input) + ` 손가락 ${s.pointers}`);
await touch('touchEnd', [p1]);
s = await snap();
check('모두 떼면 0으로 복귀', s.input.steer === 0 && s.input.throttle === 0 && s.pointers === 0, JSON.stringify(s.input));
check('화면 속 멀티터치 확인 순서 완료', s.testStep === 3, `단계 ${s.testStep}, 먼저 뗀 쪽 ${s.testReleased}`);

// 반대 순서: 조향을 먼저 떼기
await touch('touchStart', [p1]);
await touch('touchStart', [p1, p2]);
await touch('touchEnd', [p1]);
s = await snap();
check('조향만 떼면 가속 1 유지', s.input.steer === 0 && s.input.throttle === 1, JSON.stringify(s.input));
await touch('touchEnd', [p2]);

// 버튼 밖으로 끌고 가서 떼기
await touch('touchStart', [p2]);
await touch('touchMove', [{ ...p2, x: 600, y: 200 }]);
s = await snap();
const heldOutside = s.input.throttle === 1;
await touch('touchEnd', [{ ...p2, x: 600, y: 200 }]);
s = await snap();
check('버튼 밖으로 끌어도 유지, 밖에서 떼면 해제', heldOutside && s.input.throttle === 0 && s.pointers === 0);

// 키보드
await page.keyboard.down('KeyA');
await page.keyboard.down('KeyW');
await page.keyboard.up('KeyW');
s = await snap();
check('키보드 A+W 누른 뒤 W만 떼면 조향 유지', s.input.steer === -1 && s.input.throttle === 0);
await page.keyboard.up('KeyA');

// 탭 이탈(blur) 때 해제
await touch('touchStart', [p1]);
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
s = await snap();
check('창 포커스를 잃으면 눌림 해제', s.input.steer === 0 && s.pointers === 0);
await touch('touchEnd', [p1]);

// 버튼 크기
const sizes = await page.$$eval('button', (bs) => bs.filter((b) => b.offsetParent !== null).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }));
check('보이는 모든 버튼 최소 48 CSS px', sizes.every((v) => v >= 48), sizes.map(Math.round).join(','));
const driveOnly = await page.$$eval('#recover, #camera, #tune, #panel', (els) => els.map((e) => e.offsetParent !== null));
check('입력 확인 화면에는 주행용 버튼(복구·카메라·조절)과 패널이 숨겨져 있다', driveOnly.every((v) => !v), driveOnly.join(','));

// 세로 전환 → 정지 + 안내, 가로 복귀 후에도 정지 유지
await page.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
await page.setViewportSize({ width: 834, height: 1194 });
await page.waitForTimeout(100);
s = await snap();
const portraitOk = s.portrait && s.paused && await page.locator('#rotate').isVisible();
await page.setViewportSize({ width: 1194, height: 834 });
await page.waitForTimeout(100);
s = await snap();
check('세로면 정지·안내, 가로로 돌아와도 직접 재개 전까지 정지', portraitOk && !s.portrait && s.paused);
const t0 = s.tick;
await page.click('#pause');
await page.waitForTimeout(300);
s = await snap();
check('재개하면 60Hz 계산이 다시 진행', !s.paused && s.tick > t0, `계산 ${s.tick - t0}회/약 0.3초`);


// ===== Codex 0단계 검토 회귀 검사 =====
await page.click('#test-reset');

// 문제 1: 키보드·마우스로는 멀티터치 검사가 진행되지 않음
await page.keyboard.down('KeyA');
await page.keyboard.down('KeyW');
s = await snap();
const kbInput = s.input.steer === -1 && s.input.throttle === 1;
await page.keyboard.up('KeyW');
await page.keyboard.up('KeyA');
s = await snap();
check('[1] 키보드 A+W 후 떼기: 입력은 되지만 검사는 0단계 그대로', kbInput && s.testStep === 0, `단계 ${s.testStep}`);

await page.keyboard.down('KeyA');
await page.mouse.move(T.x, T.y);
await page.mouse.down();
s = await snap();
const mixInput = s.input.steer === -1 && s.input.throttle === 1;
await page.mouse.up();
await page.keyboard.up('KeyA');
s = await snap();
check('[1] 키보드 조향 + 마우스 가속: 입력은 되지만 검사는 진행 안 됨', mixInput && s.testStep === 0, `단계 ${s.testStep}`);

await touch('touchStart', [p1]);
await page.keyboard.down('KeyW');
await page.keyboard.up('KeyW');
await touch('touchEnd', [p1]);
s = await snap();
check('[1] 터치 조향 + 키보드 가속: 검사 진행 안 됨', s.testStep === 0, `단계 ${s.testStep}`);

// 문제 1: 취소(touchCancel)로는 통과하지 않음
await touch('touchStart', [p1]);
await touch('touchStart', [p1, p2]);
const before = (await snap()).testStep;
await touch('touchCancel', []);
s = await snap();
check('[1] 두 손가락 누른 뒤 터치 취소: 검사 처음부터, 입력 0', before === 1 && s.testStep === 0 && s.input.steer === 0 && s.input.throttle === 0 && s.pointers === 0, `취소 전 ${before}, 후 ${s.testStep}`);

// 문제 1: 탭 이탈(blur) 시 진행 중인 검사 초기화
await touch('touchStart', [p1]);
await touch('touchStart', [p1, p2]);
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
s = await snap();
check('[1] 검사 중 창 포커스 잃음: 검사 처음부터, 입력 0', s.testStep === 0 && s.pointers === 0);
await touch('touchEnd', []);
s = await snap();
check('[1] 포커스 잃은 뒤 손가락을 떼도 통과로 넘어가지 않음', s.testStep === 0);

// 문제 1: 정상 해제 시 나머지 입력 유지 (다시 확인)
await touch('touchStart', [p1]);
await touch('touchStart', [p1, p2]);
await touch('touchEnd', [p2]);
s = await snap();
check('[1] 정상적으로 가속만 떼면 조향 −1 유지, 검사 2단계', s.input.steer === -1 && s.input.throttle === 0 && s.testStep === 2);
await touch('touchEnd', [p1]);
s = await snap();
check('[1] 남은 조향도 떼면 검사 통과', s.testStep === 3);

// 문제 1: 회전 시 진행 중인 검사 초기화
await page.click('#test-reset');
await touch('touchStart', [p1]);
await touch('touchStart', [p1, p2]);
await page.setViewportSize({ width: 834, height: 1194 });
await page.waitForTimeout(100);
s = await snap();
check('[1] 검사 중 세로로 회전: 검사 처음부터, 입력 0', s.testStep === 0 && s.pointers === 0);
await touch('touchEnd', []);
await page.setViewportSize({ width: 1194, height: 834 });
await page.waitForTimeout(100);
if ((await snap()).paused) await page.click('#pause');

// 문제 3: 입력 프레임 tick 이 고유하고 연속
await page.waitForTimeout(500);
s = await snap();
const ft = s.frameTicks;
const consecutive = ft.length > 10 && ft.every((t, i) => i === 0 || t === ft[i - 1] + 1);
check('[3] 최근 입력 프레임 tick 이 중복 없이 1씩 증가', consecutive && s.lastFrame.tick === s.tick, `${ft.length}개, 마지막 ${ft.at(-1)}, 시계 ${s.tick}`);

// 문제 4: 숨긴 탭의 시간은 계산하지 않음, 복귀 직후 입력 고착·추가 계산 없음
await touch('touchStart', [p1]);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
});
const hiddenStart = await snap();
await page.waitForTimeout(1000); // 헤드리스에서는 숨겨도 프레임이 계속 온다 → 계산하면 안 됨
const hiddenEnd = await snap();
check('[4] 숨긴 동안 계산 0회, 입력 해제', hiddenEnd.tick === hiddenStart.tick && hiddenStart.input.steer === 0 && hiddenStart.pointers === 0, `숨긴 1초 동안 ${hiddenEnd.tick - hiddenStart.tick}회`);
await touch('touchEnd', []);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
});
const t1 = performance.now();
await page.waitForTimeout(200);
const back = await snap();
const elapsedMs = performance.now() - t1;
const maxExpected = Math.ceil(elapsedMs / (1000 / 60)) + 2;
const ft2 = back.frameTicks;
check('[4] 복귀 뒤 밀린 계산 없음 (실제 경과 시간만큼만)', back.tick - hiddenEnd.tick <= maxExpected && ft2.every((t, i) => i === 0 || t === ft2[i - 1] + 1),
  `${Math.round(elapsedMs)}ms 동안 ${back.tick - hiddenEnd.tick}회 (상한 ${maxExpected})`);
check('[4] 복귀 직후 입력 고착 없음', back.input.steer === 0 && back.input.throttle === 0 && back.pointers === 0);

// 문제 2: 세로로 처음 열기 → 정지 유지, Esc 로 재개 안 됨, 가로 복귀 후 직접 재개
const pctx = await browser.newContext({ ...devices['iPad Pro 11'] }); // 세로
const pp = await pctx.newPage();
const pErrors = [];
pp.on('console', (m) => { if (m.type() === 'error') pErrors.push(m.text()); });
pp.on('pageerror', (e) => pErrors.push(String(e)));
await pp.goto(origin + BASE + '?check=input', { waitUntil: 'networkidle' });
await pp.waitForFunction(() => window.__agp);
const psnap = () => pp.evaluate(() => window.__agp.snapshot());
let q = await psnap();
const t0p = q.tick;
await pp.waitForTimeout(300);
q = await psnap();
check('[2] 세로로 처음 열면 정지 상태, 계산 0회', q.portrait && q.paused && q.tick === t0p && q.tick === 0, `정지 ${q.paused}, 계산 ${q.tick}`);
await pp.keyboard.press('Escape');
await pp.evaluate(() => document.getElementById('pause').click());
await pp.waitForTimeout(200);
q = await psnap();
check('[2] 세로에서 Esc·정지 버튼으로 재개되지 않음', q.paused && q.tick === 0);
await pp.reload({ waitUntil: 'networkidle' });
await pp.waitForFunction(() => window.__agp);
await pp.waitForTimeout(200);
q = await psnap();
check('[2] 세로에서 새로고침해도 정지 유지', q.paused && q.tick === 0);
await pp.setViewportSize({ width: 1194, height: 834 });
await pp.waitForTimeout(200);
q = await psnap();
check('[2] 가로로 돌려도 직접 재개 전까지 정지', !q.portrait && q.paused && q.tick === 0);
await pp.keyboard.press('Escape');
await pp.waitForTimeout(300);
q = await psnap();
check('[2] 가로에서 Esc 로 직접 재개하면 계산 시작', !q.paused && q.tick > 0, `계산 ${q.tick}회`);
check('[2] 세로 시작 페이지 콘솔 오류 0건', pErrors.length === 0, pErrors.join(' | '));
await pctx.close();

check('[5] 검사 전체: 요청 실패·404·외부 요청 0건', bad.length === 0, bad.join(', '));
check('검사 중 콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.join(' | '));

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length}개 중 ${results.length - failed}개 통과`);
process.exit(failed ? 1 : 0);
