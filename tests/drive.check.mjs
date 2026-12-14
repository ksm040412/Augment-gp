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
  await page.goto(origin + BASE + '?solo=1', { waitUntil: 'networkidle' }); // 1단계 단독 주행 경로 (2-1b부터 기본 화면은 8대 경기)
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
  // v0.1.5: 상한에서 더 누른 3번은 값이 안 바뀌므로 기록하지 않는다 (Codex v0.1.4 검토 2) → 감도 1 + 제동 1 + 그립 5 = 7건
  check('[1-2] 조절값 변경이 계산 순번과 함께 기록된다 (재현용, 실제로 바뀐 것만)', c.tuningLog.length === 7 && c.tuningLog.every((e) => e.tick === c.drive.tick), `${c.tuningLog.length}건`);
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

// ---- 1-3: 헤어핀 측정과 기록표 (검사용 운전자가 페이지 안에서 키보드 이벤트로 운전)
async function startBot(page) {
  await page.evaluate(async () => {
    const { buildTrack } = await import('./js/sim/track.js');
    const { DEFAULT_CAR } = await import('./js/sim/params.js');
    const { createTestDriver } = await import('./tests/helpers/driver.mjs');
    const data = await (await fetch('./data/tracks.json')).json();
    const track = buildTrack(data.tracks['harbor-ring']);
    const drive = createTestDriver(track, DEFAULT_CAR, { cornerMargin: 0.7, brakeMargin: 0.75 });
    const down = new Set();
    const set = (code, on) => {
      if (on && !down.has(code)) { down.add(code); window.dispatchEvent(new KeyboardEvent('keydown', { code })); }
      if (!on && down.has(code)) { down.delete(code); window.dispatchEvent(new KeyboardEvent('keyup', { code })); }
    };
    window.__botStop = () => { clearInterval(window.__bot); for (const c of [...down]) set(c, false); };
    window.__bot = setInterval(() => {
      const d = window.__agp.snapshot().drive;
      const i = drive({ car: { x: d.x, y: d.y, heading: d.heading, vx: d.forward * Math.cos(d.heading), vy: d.forward * Math.sin(d.heading) }, s: d.s });
      set('KeyA', i.steer < 0); set('KeyD', i.steer > 0); set('KeyW', i.throttle > 0); set('KeyS', i.brake > 0);
    }, 16);
  });
}
{
  const H = await open({ ...devices['iPad Pro 11 landscape'], permissions: ['clipboard-read', 'clipboard-write'] });
  await startBot(H.page);
  await H.page.waitForFunction(() => window.__agp.snapshot().hairpin.active, null, { timeout: 40000 });
  let h = await H.snap();
  check('[1-3] 노란 시작선을 정방향으로 넘으면 헤어핀 측정 시작', h.hairpin.active && h.drive.s >= 740 && h.drive.s < 800, `${h.drive.s.toFixed(0)}m`);
  await H.page.waitForFunction(() => window.__agp.snapshot().hairpin.records.length >= 1, null, { timeout: 40000 });
  h = await H.snap();
  let r = h.hairpin.records[0];
  check('[1-3] 1회 완료 기록: 시간·조향 보정·코스 이탈·기기·카메라·설정', r.status === 'ok' && r.time > 6 && r.time < 12 && r.corrections === r.steerInputs - 1
    && r.device === 'iPad Safari' && r.camera === '트랙 고정' && r.autoAccel === '끔' && r.tuning.gripScale === 1,
    `${r.time.toFixed(2)}초, 보정 ${r.corrections}, 이탈 ${r.offTrack}, ${r.device}`);
  // 두 번째: 구간 도중 카메라를 바꾸면 '전환됨'으로 따로 묶는다
  await H.page.waitForFunction(() => window.__agp.snapshot().hairpin.active, null, { timeout: 60000 });
  await H.page.keyboard.press('KeyC');
  await H.page.waitForFunction(() => window.__agp.snapshot().hairpin.records.length >= 2, null, { timeout: 40000 });
  await H.page.evaluate(() => window.__botStop());
  h = await H.snap();
  r = h.hairpin.records[1];
  check('[1-3] 구간 도중 카메라를 바꾼 기록은 카메라 "전환됨"', r.status === 'ok' && r.n === 2 && r.camera === '전환됨', r.camera);

  await H.page.locator('#tune').tap();
  await H.page.locator('#records-open').tap();
  h = await H.snap();
  check('[1-3] 조절 → 📋 기록 보기: 기록 화면이 열리고 경기는 정지', h.recordsOpen && !h.panelOpen && h.paused && await H.page.locator('#records').isVisible());
  const tick0 = h.drive.tick;
  await H.page.keyboard.press('Escape');
  await H.page.evaluate(() => document.getElementById('pause').click());
  await H.page.waitForTimeout(300);
  h = await H.snap();
  check('[1-3] 기록 화면이 열린 동안 Esc·재개로 경기가 진행되지 않는다', h.paused && h.drive.tick === tick0);
  const rows = await H.page.$$eval('#records-table tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
  check('[1-3] 표: 최신 기록이 위, 2줄', rows.length === 2 && rows[0][0] === '2' && rows[1][0] === '1' && rows[0][2] === '전환됨', JSON.stringify(rows.map((x) => x.slice(0, 3))));
  const rSizes = await H.page.$$eval('#records button', (bs) => bs.filter((b) => b.offsetParent !== null).map((b) => { const q = b.getBoundingClientRect(); return Math.min(q.width, q.height); }));
  check('[1-3] 기록 화면 버튼 모두 최소 48 CSS px', rSizes.every((v) => v >= 48), rSizes.map(Math.round).join(','));
  await H.page.locator('#records-copy').tap();
  await H.page.waitForTimeout(200);
  const clip = await H.page.evaluate(() => navigator.clipboard.readText());
  const area = await H.page.inputValue('#records-text');
  check('[1-3] 결과 복사: 클립보드 = 글 상자, 제목·2줄·요약 포함', clip === area && /^증강 GP v[\d.]+ · 1번 헤어핀\(740~1140m\) 기록/.test(clip) && /\n1 \| iPad Safari \| 트랙 고정/.test(clip) && /\n2 \| iPad Safari \| 전환됨/.test(clip) && /\[요약\]/.test(clip),
    clip.split('\n').length + '줄');
  const scroll = await H.page.evaluate(() => {
    const fire = (el) => { const e = new Event('touchmove', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
    return { table: fire(document.querySelector('#records-table')), text: fire(document.querySelector('#records-text')), canvas: fire(document.querySelector('#screen')) };
  });
  check('[1-3] 기록 표·글 상자만 손가락 스크롤 허용, 경기 화면은 계속 막음', !scroll.table && !scroll.text && scroll.canvas, JSON.stringify(scroll));
  await H.page.locator('#records-clear').tap();
  h = await H.snap();
  check('[1-3] 기록 지우기 1번 누름: 아직 지우지 않음', h.hairpin.records.length === 2 && (await H.page.locator('#records-clear').textContent()).includes('한 번 더'));
  await H.page.locator('#records-clear').tap();
  h = await H.snap();
  check('[1-3] 3초 안에 한 번 더: 지움', h.hairpin.records.length === 0 && (await H.page.$$('#records-table tbody tr')).length === 0);
  await H.page.locator('#records-back').tap();
  h = await H.snap();
  check('[1-3] ← 조절: 조절 패널로 돌아가고 여전히 정지', h.panelOpen && !h.recordsOpen && h.paused);
  check('[1-3] 콘솔 오류·요청 실패 0건', H.errors.length === 0 && H.bad.length === 0, [...H.errors, ...H.bad].join(' | '));
  await H.context.close();
}

// ---- 1-3c: 제동 거리판(두 카메라), 기록표 '이탈 위치' 칸
{
  const B2 = await open({ ...devices['iPad Pro 11 landscape'] });
  await startBot(B2.page);
  await B2.page.waitForFunction(() => { const d = window.__agp.snapshot().drive; return d.started && d.s > 610 && d.s < 700; }, null, { timeout: 30000 });
  let b = await B2.snap();
  const fixedDists = [...new Set(b.boardLabels.map((x) => x.dist))];
  if (process.env.SHOT) await B2.page.screenshot({ path: process.env.SHOT.replace(/\.png$/, '-boards-fixed.png') });
  check('[1-3c] 트랙 고정: 헤어핀 앞 제동 거리판 숫자가 화면에 보인다', b.camera.mode === 'fixed' && b.boardLabels.length >= 2, fixedDists.join(','));
  await B2.page.evaluate(() => window.__botStop());
  await B2.page.keyboard.press('KeyC');
  await B2.page.waitForTimeout(600);
  b = await B2.snap();
  if (process.env.SHOT) await B2.page.screenshot({ path: process.env.SHOT.replace(/\.png$/, '-boards-rotate.png') });
  check('[1-3c] 진행 방향 회전: 거리판 숫자가 화면에 보인다', b.camera.mode === 'rotate' && b.boardLabels.length >= 2, [...new Set(b.boardLabels.map((x) => x.dist))].join(','));
  await B2.page.locator('#tune').tap();
  await B2.page.locator('#records-open').tap();
  const head = await B2.page.$$eval('#records-table thead th', (ths) => ths.map((t) => t.textContent));
  check('[1-3c] 기록 표에 "이탈 위치" 칸', head.includes('이탈 위치') && head.indexOf('이탈 위치') === head.indexOf('코스 이탈') + 1, head.join('|'));
  check('[1-3c] 콘솔 오류·요청 실패 0건', B2.errors.length === 0 && B2.bad.length === 0, [...B2.errors, ...B2.bad].join(' | '));
  await B2.context.close();
}

// ---- [v0.1.4 검토2] 같은 값 조절은 기록하지 않음, 기본값 복원 때 자동 가속 변경은 '바뀜'
{
  const G = await open({ ...devices['iPad Pro 11 landscape'] });
  await G.page.locator('#tune').tap();
  for (let i = 0; i < 8; i++) await G.page.locator('.row[data-key="gripScale"] [data-dir="1"]').tap();
  let g = await G.snap();
  check('[v0.1.4 검토2] 그립 + 8번(상한 150%): 변경 기록은 실제로 바뀐 5건', g.tuning.gripScale === 1.5 && g.tuningLog.length === 5, `${g.tuningLog.length}건`);
  await G.page.locator('#tune-reset').tap();
  await G.page.locator('#tune-reset').tap();
  g = await G.snap();
  check('[v0.1.4 검토2] 기본값으로 2번: 복원 1건만 기록', g.tuning.gripScale === 1 && g.tuningLog.length === 6, `${g.tuningLog.length}건`);
  // 자동 가속을 켠 채 구간에 들어간 뒤, 구간 안에서 '기본값으로' → 자동 가속만 바뀜, 측정은 유효
  await G.page.locator('#auto-accel').tap();
  await G.page.locator('#tune-close').tap();
  await G.page.locator('#pause').tap();
  await startBot(G.page);
  await G.page.waitForFunction(() => window.__agp.snapshot().hairpin.active, null, { timeout: 40000 });
  await G.page.evaluate(() => window.__botStop());
  await G.page.locator('#tune').tap();
  await G.page.locator('#tune-reset').tap();
  g = await G.snap();
  const logLen = g.tuningLog.length;
  check('[v0.1.4 검토2] 구간 안에서 기본값으로: 조절값이 같으면 변경 기록 없음, 자동 가속은 끔', logLen === 6 && !g.autoAccel, `${logLen}건`);
  await G.page.locator('#tune-close').tap();
  await G.page.locator('#pause').tap();
  await startBot(G.page);
  await G.page.waitForFunction(() => window.__agp.snapshot().hairpin.records.length >= 1, null, { timeout: 40000 });
  await G.page.evaluate(() => window.__botStop());
  const gr = (await G.snap()).hairpin.records[0];
  check('[v0.1.4 검토2] 그 기록: 무효가 아니고 자동 가속 "바뀜"', gr.status === 'ok' && gr.autoAccel === '바뀜', `${gr.status}, ${gr.autoAccel}`);
  check('[v0.1.4 검토2] 콘솔 오류 0건', G.errors.length === 0, G.errors.join(' | '));
  await G.context.close();
}

// ---- [v0.1.4 검토3] 복사 단축키·글 상자 입력이 게임 조작을 건드리지 않는다
{
  const K = await open({ viewport: { width: 1366, height: 768 } });
  const before = await K.snap();
  for (const combo of ['Control+KeyC', 'Meta+KeyC', 'Alt+KeyC', 'Control+KeyR']) await K.page.keyboard.press(combo);
  await K.page.waitForTimeout(150);
  let k = await K.snap();
  check('[v0.1.4 검토3] Ctrl·Cmd·Alt + C/R: 카메라·복구가 바뀌지 않는다', k.camera.mode === before.camera.mode && k.drive.recoveries === before.drive.recoveries, `${k.camera.mode}, 복구 ${k.drive.recoveries}`);
  await K.page.keyboard.down('Control');
  await K.page.keyboard.down('KeyW');
  await K.page.waitForTimeout(200);
  k = await K.snap();
  await K.page.keyboard.up('KeyW');
  await K.page.keyboard.up('Control');
  check('[v0.1.4 검토3] Ctrl + W 는 가속으로 쓰지 않는다', k.input.throttle === 0);
  await K.page.keyboard.press('KeyC');
  await K.page.waitForTimeout(80);
  check('[v0.1.4 검토3] 대조: C 키만 누르면 카메라가 바뀐다', (await K.snap()).camera.mode !== before.camera.mode);
  await K.page.keyboard.press('KeyC');

  await K.page.click('#tune');
  await K.page.click('#records-open');
  const mode0 = (await K.snap()).camera.mode;
  await K.page.focus('#records-text');
  const prevented = await K.page.evaluate(() => {
    const ta = document.getElementById('records-text');
    const fire = (type, init) => { const e = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }); ta.dispatchEvent(e); return e.defaultPrevented; };
    const cm = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    ta.dispatchEvent(cm);
    const cm2 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.getElementById('screen').dispatchEvent(cm2);
    return {
      ctrlA: fire('keydown', { code: 'KeyA', key: 'a', ctrlKey: true }),
      ctrlC: fire('keydown', { code: 'KeyC', key: 'c', ctrlKey: true }),
      plainC: fire('keydown', { code: 'KeyC', key: 'c' }),
      plainA: fire('keydown', { code: 'KeyA', key: 'a' }),
      menuText: cm.defaultPrevented, menuCanvas: cm2.defaultPrevented,
    };
  });
  await K.page.evaluate(() => { for (const code of ['KeyA', 'KeyC']) document.getElementById('records-text').dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); });
  k = await K.snap();
  check('[v0.1.4 검토3] 글 상자 안: Ctrl+A·Ctrl+C·C·A 를 막지 않고 카메라도 그대로', !prevented.ctrlA && !prevented.ctrlC && !prevented.plainC && !prevented.plainA && k.camera.mode === mode0 && k.input.steer === 0, JSON.stringify(prevented));
  check('[v0.1.4 검토3] 우클릭(길게 누르기) 메뉴: 글 상자는 허용, 경기 화면은 계속 막음', !prevented.menuText && prevented.menuCanvas);
  // 자동 복사가 막힌 환경: 글 상자를 선택해 둔다 → Ctrl+C 로 직접 복사해도 카메라가 바뀌지 않는다
  await K.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } }); });
  await K.page.click('#records-copy');
  await K.page.waitForTimeout(100);
  const sel = await K.page.evaluate(() => { const ta = document.getElementById('records-text'); return { focused: document.activeElement === ta, len: ta.selectionEnd - ta.selectionStart, total: ta.value.length }; });
  await K.page.keyboard.press('Control+KeyC');
  await K.page.waitForTimeout(100);
  k = await K.snap();
  const status = await K.page.locator('#records-status').textContent();
  check('[v0.1.4 검토3] 자동 복사 차단: 글 상자 전체 선택 + 안내, Ctrl+C 로 카메라가 바뀌지 않음', sel.focused && sel.len === sel.total && sel.total > 0 && /길게 눌러/.test(status) && k.camera.mode === mode0, `${JSON.stringify(sel)}, ${k.camera.mode}`);
  const css = await K.page.$eval('#records-text', (ta) => { const c = getComputedStyle(ta); return { sel: c.userSelect || c.webkitUserSelect, callout: c.webkitTouchCallout ?? '(미지원)' }; });
  check('[v0.1.4 검토3] 글 상자는 글자 선택 가능 (iPad 직접 복사용)', css.sel === 'text', JSON.stringify(css));
  check('[v0.1.4 검토3] 콘솔 오류 0건', K.errors.length === 0, K.errors.join(' | '));
  await K.context.close();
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
check('[1-3] PC 크기 기기 이름: PC Chrome', s.device === 'PC Chrome', s.device);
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
