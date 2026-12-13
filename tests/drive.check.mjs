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

// ---- 1-2: 카메라 2종, 개발용 조절 패널, 자동 가속 (iPad 가로)
{
  const C = await open({ ...devices['iPad Pro 11 landscape'] });
  const cc = await C.context.newCDPSession(C.page);
  const tap = async (sel) => { await C.page.locator(sel).tap(); await C.page.waitForTimeout(80); };
  const mid = async (sel) => { const b = await C.page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const TT = { ...(await mid('[data-control="throttle"]')), id: 7 };
  const BB = { ...(await mid('[data-control="brake"]')), id: 8 };
  const t2 = (type, pts) => cc.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  let c = await C.snap();
  check('[1-2] 처음 카메라는 트랙 고정, 자동 가속 끔, 조절 기본값', c.camera.mode === 'fixed' && !c.autoAccel && c.tuning.gripScale === 1 && c.tuningLog.length === 0);

  // 카메라 전환: 같은 입력(가속 버튼)으로 달리며 바꾼다
  await t2('touchStart', [TT]);
  await C.page.waitForTimeout(1500);
  const tickBefore = (await C.snap()).drive.tick;
  await tap('#camera');
  c = await C.snap();
  const label = await C.page.locator('#camera').textContent();
  check('[1-2] 🎥 버튼: 진행 방향 회전으로 바뀌고 경기는 멈추지 않는다', c.camera.mode === 'rotate' && label.includes('회전') && c.drive.tick > tickBefore && !c.paused, label);
  await C.page.waitForTimeout(1200);
  c = await C.snap();
  const dAng = Math.abs(Math.atan2(Math.sin(c.camera.angle - c.drive.heading), Math.cos(c.camera.angle - c.drive.heading)));
  check('[1-2] 회전형: 화면 방향이 차 진행 방향을 따라간다', dAng < 0.3, `차이 ${(dAng * 180 / Math.PI).toFixed(1)}°`);
  await t2('touchEnd', []);
  await C.page.keyboard.press('KeyC');
  await C.page.waitForTimeout(80);
  check('[1-2] C 키로 트랙 고정으로 돌아온다 (제안)', (await C.snap()).camera.mode === 'fixed');

  // 조절 패널
  await tap('#tune');
  c = await C.snap();
  check('[1-2] ⚙ 조절: 패널이 열리고 경기가 멈춘다', c.panelOpen && c.paused && await C.page.locator('#panel').isVisible());
  const pSizes = await C.page.$$eval('#panel button, #top button', (bs) => bs.filter((b) => b.offsetParent !== null).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }));
  check('[1-2] 패널과 상단의 보이는 버튼 모두 최소 48 CSS px', pSizes.every((v) => v >= 48), pSizes.map(Math.round).join(','));
  const pb = await C.page.locator('#panel').boundingBox();
  const vp = C.page.viewportSize();
  check('[1-2] 패널이 화면 안에 다 들어온다', pb.x >= 0 && pb.y >= 0 && pb.x + pb.width <= vp.width && pb.y + pb.height <= vp.height, `${Math.round(pb.width)}×${Math.round(pb.height)}`);
  await tap('.row[data-key="steerSensitivity"] [data-dir="1"]');
  await tap('.row[data-key="brakeScale"] [data-dir="-1"]');
  for (let i = 0; i < 8; i++) await tap('.row[data-key="gripScale"] [data-dir="1"]');
  c = await C.snap();
  const out = await C.page.$$eval('#panel output', (os) => os.map((o) => o.textContent));
  check('[1-2] 감도 +1칸·제동 −1칸·그립 +8칸 → 1.1× / 90% / 150%(상한)', c.tuning.steerSensitivity === 1.1 && c.tuning.brakeScale === 0.9 && c.tuning.gripScale === 1.5 && out.join(',') === '1.1×,90%,150%', out.join(','));
  check('[1-2] 조절값 변경이 계산 순번과 함께 기록된다 (재현용)', c.tuningLog.length === 10 && c.tuningLog.every((e) => e.tick === c.drive.tick), `${c.tuningLog.length}건`);
  check('[1-2] HUD 설정 표시값과 경기 값이 같다', JSON.stringify(c.drive.tuning) === JSON.stringify(c.tuning));
  await tap('#tune-reset');
  c = await C.snap();
  check('[1-2] 기본값으로: 1.0× / 100% / 100%, 자동 가속 끔', c.tuning.steerSensitivity === 1 && c.tuning.brakeScale === 1 && c.tuning.gripScale === 1 && !c.autoAccel);

  // 자동 가속
  await tap('#auto-accel');
  check('[1-2] 자동 가속 켬 표시', (await C.snap()).autoAccel && (await C.page.locator('#auto-accel').getAttribute('aria-pressed')) === 'true');
  await tap('#tune-close');
  c = await C.snap();
  check('[1-2] 닫기: 패널이 닫혀도 직접 재개 전까지 정지 유지', !c.panelOpen && c.paused);
  const v0 = kmh(c.drive);
  await tap('#pause');
  await C.page.waitForTimeout(1500);
  c = await C.snap();
  const v1 = kmh(c.drive);
  check('[1-2] 자동 가속: 아무것도 누르지 않아도 가속', v1 > v0 + 30 && c.lastFrame.throttle === 1, `${v0} → ${v1}km/h`);
  await t2('touchStart', [BB]);
  await C.page.waitForTimeout(500);
  c = await C.snap();
  const v2 = kmh(c.drive);
  check('[1-2] 자동 가속 중 브레이크: 감속 (제동 우선)', v2 < v1 && c.lastFrame.brake === 1, `${v1} → ${v2}km/h`);
  await t2('touchEnd', []);
  await C.page.waitForTimeout(500);
  c = await C.snap();
  check('[1-2] 브레이크를 놓으면 다시 가속', kmh(c.drive) > v2 && c.lastFrame.throttle === 1 && c.lastFrame.brake === 0, `${v2} → ${kmh(c.drive)}km/h`);
  await t2('touchStart', [BB, TT]);
  await C.page.waitForTimeout(300);
  const w1 = kmh(await C.snap().then((x) => x.drive));
  await C.page.waitForTimeout(300);
  c = await C.snap();
  check('[1-2] 자동 가속 + 가속·브레이크 동시: 제동 우선으로 감속', kmh(c.drive) < w1, `${w1} → ${kmh(c.drive)}km/h`);
  await t2('touchEnd', []);
  check('[1-2] 콘솔 오류·요청 실패 0건', C.errors.length === 0 && C.bad.length === 0, [...C.errors, ...C.bad].join(' | '));
  await C.context.close();
}

// ---- [v0.1.2 검토1] 조절 패널이 열린 동안에는 경기를 재개할 수 없다 (자동 가속 켬 상태)
{
  const D = await open({ ...devices['iPad Pro 11 landscape'] });
  await D.page.keyboard.down('KeyW');
  await D.page.waitForTimeout(800);
  await D.page.keyboard.up('KeyW');
  await D.page.locator('#tune').tap();
  await D.page.locator('#auto-accel').tap();
  const before = (await D.snap()).drive;
  await D.page.keyboard.press('Escape');
  await D.page.waitForTimeout(300);
  await D.page.locator('#pause').tap();
  await D.page.waitForTimeout(300);
  await D.page.locator('.row[data-key="gripScale"] [data-dir="1"]').tap();
  await D.page.keyboard.press('Escape');
  await D.page.waitForTimeout(500);
  let d = await D.snap();
  const same = d.drive.tick === before.tick && d.drive.x === before.x && d.drive.y === before.y && d.drive.speed === before.speed && d.drive.time === before.time;
  check('[검토1] 패널 열림 + 자동 가속: Esc·⏸재개를 눌러도 정지 유지, 위치·속도·경기 시간 그대로', d.paused && d.panelOpen && d.autoAccel && same,
    `정지 ${d.paused}, 계산 ${before.tick}→${d.drive.tick}, 속도 ${before.speed.toFixed(2)}→${d.drive.speed.toFixed(2)}`);
  await D.page.locator('#tune-close').tap();
  await D.page.waitForTimeout(400);
  d = await D.snap();
  check('[검토1] 패널을 닫아도 직접 재개 전까지 정지 유지', d.paused && !d.panelOpen && d.drive.tick === before.tick);
  await D.page.keyboard.press('Escape');
  await D.page.waitForTimeout(500);
  d = await D.snap();
  check('[검토1] 닫은 뒤 Esc로 재개하면 자동 가속으로 다시 달린다', !d.paused && d.drive.tick > before.tick && d.drive.speed > before.speed);
  await D.page.locator('#tune').tap();
  await D.page.waitForTimeout(100);
  const t1 = (await D.snap()).drive.tick;
  await D.page.locator('#tune').tap(); // ⚙ 조절을 다시 눌러 닫기
  await D.page.locator('#pause').tap();
  await D.page.waitForTimeout(300);
  d = await D.snap();
  check('[검토1] ⚙ 버튼으로 닫고 ▶ 재개하면 정상 진행', !d.paused && !d.panelOpen && d.drive.tick > t1);
  check('[검토1] 콘솔 오류 0건', D.errors.length === 0, D.errors.join(' | '));
  await D.context.close();
}

// ---- [v0.1.2 검토2] 복구 직후 첫 화면부터 차가 화면 안에 보인다 (1194×834, 고정형·회전형)
for (const mode of ['fixed', 'rotate']) {
  const E = await open({ viewport: { width: 1194, height: 834 }, hasTouch: true });
  if (mode === 'rotate') await E.page.keyboard.press('KeyC');
  await E.page.keyboard.down('KeyW');
  // 체크포인트 1번 직전까지 달린다 (체크포인트 간격 약 144m, 출발 20m 뒤)
  await E.page.waitForFunction(() => { const d = window.__agp.snapshot().drive; return d.started && d.s > 120; }, null, { timeout: 15000 });
  const r = await E.page.evaluate(async () => {
    const cam = await import('./js/render/camera.js');
    const out = [];
    const rec0 = window.__agp.snapshot().drive.recoveries;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
    // 이후 화면 40장 동안 그려진 카메라로 차 중심의 화면 위치를 잰다
    for (let i = 0; i < 40; i++) {
      await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
      const s = window.__agp.snapshot();
      if (s.drive.recoveries === rec0) continue;
      const m = cam.cameraMatrix({ ...s.camera }, innerWidth, innerHeight);
      const p = cam.worldToScreen(m, s.drive.x, s.drive.y);
      out.push(p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight);
    }
    return { frames: out.length, off: out.filter((v) => !v).length, mode: window.__agp.snapshot().camera.mode };
  });
  await E.page.keyboard.up('KeyW');
  const snaps = (await E.snap()).cameraSnaps;
  check(`[검토2] ${mode === 'fixed' ? '고정형' : '회전형'}: 주행·카메라 전환 중에는 카메라를 바로 옮기지 않고, 복구 1회에 1번만`, snaps === 1, `${snaps}회`);
  check(`[검토2] ${mode === 'fixed' ? '트랙 고정형' : '진행 방향 회전형'}: 복구 직후 화면 이탈 0프레임`, r.mode === mode && r.frames > 30 && r.off === 0, `${r.frames}장 중 이탈 ${r.off}장`);
  await E.context.close();
}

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
