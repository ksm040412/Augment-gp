// 3D-4 보완 (Codex v0.2.25 검토 P1) 집중 브라우저 검사 (Chromium). 실기기 검사를 대신하지 않는다.
// 성능 측정이 '측정 시작 시각부터 고정 1000ms 구간 · 구간마다 실제 그린 프레임 수 · 프레임 없는 구간 = 0 FPS · 반올림 전 값으로 판정'으로
// 실제 화면 반복(view3d.js)에 연결됐는지 본다. 구간 계산 자체는 tests/stage3d-4.test.mjs 가 가상 시간으로 검사한다.
// 한 화면에서 차례로: 출발 전 0개 → 정지 3초(제외) → 정지 중 5.1초 멈춤(제외, v0.2.26 Codex P2) → 탭 숨김 3초(제외, 0 FPS 로 세지 않음) → 주 스레드 5.1초 멈춤(빈 구간 0 FPS) → 60개 완료·판정.
// SwiftShader FPS 숫자 자체는 통과 조건이 아니다. 해상도 1(&dpr=1)·1대로 실행한다. 실행: node tests/perf3d-4b.check.mjs (약 1분 30초)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { createTestDriver } from './helpers/driver.mjs';
import { perfVerdict, PERF_PASS, PERF_MIN_FPS } from '../js/ui/perf3d.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 자동 운전 입력 (계산 순번별, 2분 분량: 복구 없이 계속 달린다)
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const AUTO = (() => {
  const s = createSession(track, { carId: 'car-0' }), drive = createTestDriver(track, P), list = [];
  for (let t = 1; t <= 7200; t++) { const d = drive(s); list.push(d); stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...d })); }
  return list;
})();

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const log = { outside: [], failed: [], errors: [] };
try {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}?view=3d&drive=1&perf=1&dpr=1`);
  const snap = () => page.evaluate(() => window.__agp3d.snapshot());
  const rec = async () => (await snap()).perf.recorder;
  const waitRec = async (fn, ms) => { const end = Date.now() + ms; for (;;) { const r = await rec(); if (fn(r) || Date.now() > end) return r; await wait(100); } };
  await page.waitForFunction(() => window.__agp3d && window.__agp3d.snapshot().frames > 3);

  // 1) 출발 전: 기록하지 않는다
  await wait(1500);
  let r = await rec();
  check('차가 서 있는 동안은 측정을 시작하지 않음', r.started === false && r.seconds === 0 && r.skipped === 0);

  // 2) 주행 시작 → 구간이 쌓인다. 기록값은 1000ms 구간의 실제 프레임 수(정수, 반올림한 화면 FPS 아님)
  await page.evaluate((l) => window.__agp3d.playInputs(l), AUTO);
  r = await waitRec((x) => x.seconds >= 4, 20000);
  check('주행 시작 뒤 구간 기록, 값은 구간 프레임 수(정수)', r.started && r.seconds >= 4 && r.samples.every((f) => Number.isInteger(f)), `${r.samples.join(',')}`);

  // 3) 정지 3초: 그리기는 계속되지만 정지가 걸친 구간은 버린다
  await page.click('#view3d-pause');
  await wait(200);
  const p0 = await rec();
  await wait(3000);
  const p1 = await rec();
  await page.click('#view3d-pause');
  check('정지 중에는 기록이 늘지 않고, 걸친 구간은 제외로 셈', p1.seconds === p0.seconds && p1.skipped >= p0.skipped + 3, `기록 ${p0.seconds}→${p1.seconds}, 제외 ${p0.skipped}→${p1.skipped}`);

  // 3b) 정지한 상태에서 주 스레드 5.1초 멈춤 (Codex v0.2.26 검토 P2): 정지가 이어지는 구간은 프레임이 없어도 0 FPS 가 아니라 제외
  await waitRec((x) => x.seconds >= p1.seconds + 2, 20000);
  const q0 = await rec();
  await page.click('#view3d-pause');
  await wait(300);
  await page.evaluate(() => { const end = performance.now() + 5100; while (performance.now() < end) { /* 멈춤 */ } });
  await wait(300);
  await page.click('#view3d-pause');
  const q1 = await waitRec((x) => x.seconds >= q0.seconds + 2, 20000);
  const qAdded = q1.samples.slice(q0.seconds);
  check('정지 중 5.1초 프레임 공백 → 0 FPS 로 기록되지 않고 제외 (6구간 이상)', !qAdded.includes(0) && q1.skipped >= q0.skipped + 6,
    `제외 ${q0.skipped}→${q1.skipped}, 재개 뒤 ${qAdded.join(',')}`);

  // 4) 탭 숨김 3초 흉내 (document.hidden + visibilitychange): 그리기가 멈춘 구간을 0 FPS 로 세지 않는다
  await waitRec((x) => x.seconds >= q1.seconds + 2, 20000);
  const h0 = await rec();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await wait(3000);
  const hs = await snap();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  const h1 = await waitRec((x) => x.seconds >= h0.seconds + 2, 20000);
  const added = h1.samples.slice(h0.seconds);
  check('탭 숨김 동안 그리기 멈춤, 숨김 구간은 0 FPS 로 기록되지 않고 제외, 복귀 뒤 다시 기록',
    hs.status === 'hidden' && hs.perf.recorder.seconds === h0.seconds && h1.skipped >= h0.skipped + 3 && !added.includes(0),
    `숨김 중 상태 ${hs.status}, 제외 ${h0.skipped}→${h1.skipped}, 복귀 뒤 ${added.join(',')}`);

  // 5) 주 스레드 5.1초 멈춤 (프레임 공백, 주행 상태 그대로): 완전히 빈 구간은 0 FPS 로 기록된다 (4~5개)
  const f0 = await rec();
  await page.evaluate(() => { const end = performance.now() + 5100; while (performance.now() < end) { /* 멈춤 */ } });
  const f1 = await waitRec((x) => x.seconds >= f0.seconds + 6, 20000);
  const zeros = f1.samples.slice(f0.seconds).filter((f) => f === 0).length;
  check('5.1초 프레임 공백 → 빈 구간이 0 FPS 로 4~5개 기록', zeros >= 4 && zeros <= 5 && f1.skipped === f0.skipped, `0 FPS 구간 ${zeros}개, ${f1.samples.slice(f0.seconds).join(',')}`);

  // 6) 정확히 60개 모은 뒤 판정, 판정은 반올림 전 값 기준, 진단창 결과 줄
  const end = await waitRec((x) => x.seconds >= 60, 120000);
  await wait(400);
  const fin = await rec();
  const re = perfVerdict(fin.samples);
  const info = await page.evaluate(() => document.getElementById('view3d-info-body').textContent);
  check('정확히 60개 뒤 판정 (더 쌓이지 않음), 판정 = 30 이상 구간 수 ≥ 57, 공백 구간 때문에 미달 가능',
    end.seconds === 60 && fin.seconds === 60 && fin.samples.length === 60 && fin.pass === (fin.samples.filter((f) => f >= PERF_MIN_FPS).length >= PERF_PASS)
      && re.pass === fin.pass && re.atLeast30 === fin.atLeast30,
    `30 이상 ${fin.atLeast30}/60, 판정 ${fin.pass ? '통과' : '미달'}, 제외 ${fin.skipped}`);
  check('진단창에 60/60 결과 줄', /성능 측정 60\/60초 · 30FPS 이상 \d+초 · 평균 [\d.]+ · 최저 [\d.]+ → 기준 (통과|미달)/.test(info));
  const sn = await snap();
  check('측정 중에도 주행 계산은 그대로 (복구 0, 화면 실행 중)', sn.drive.recoveries === 0 && sn.status === 'running', `복구 ${sn.drive.recoveries}`);
  check('외부 요청 0 · 실패 요청 0 · 콘솔 오류 0', !log.outside.length && !log.failed.length && !log.errors.length, [...log.outside, ...log.failed, ...log.errors].slice(0, 3).join(' | '));
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
