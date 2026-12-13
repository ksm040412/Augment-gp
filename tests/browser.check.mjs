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
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

await page.goto(origin + BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__agp);
const snap = () => page.evaluate(() => window.__agp.snapshot());

check('하위 경로에서 모든 파일 로딩, 외부 요청 0건', bad.length === 0, bad.join(', '));
check('콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.join(' | '));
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
const sizes = await page.$$eval('button', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }));
check('모든 버튼 최소 48 CSS px', sizes.every((v) => v >= 48), sizes.map(Math.round).join(','));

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

check('검사 중 콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.join(' | '));

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length}개 중 ${results.length - failed}개 통과`);
process.exit(failed ? 1 : 0);
