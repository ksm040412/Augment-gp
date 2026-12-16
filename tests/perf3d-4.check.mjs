// 3D-4 성능 검증 자동 검사 (Chromium). 실기기 검사를 대신하지 않는다.
// 이 환경의 WebGL 은 SwiftShader(소프트웨어 그리기)라 FPS 숫자는 실기기 성능이 아니다 → FPS 값은 기록만 하고 통과 조건으로 쓰지 않는다.
// 통과 조건으로 쓰는 것: 시험 경로가 바르게 동작하는지(모형 8대 표시·물리 무관, 해상도 상한, 60초 기록·판정·정지 제외), 콘솔 오류·외부 요청 0.
// 주행 입력은 실제 시간에 기대지 않도록, 검사용 자동 운전자(tests/helpers/driver.mjs)로 Node 에서 만든 계산 순번별 입력을 playInputs 로 재생한다.
// 실행: node tests/perf3d-4.check.mjs   (60초 측정 4회 포함, 약 5분)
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

// 자동 운전 입력 (정지 상태에서 시작하는 세션과 같은 계산, 80초 분량: 한 바퀴 이상 복구 없이 달린다)
const def = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(def);
function autoInputs(ticks) {
  const s = createSession(track, { carId: 'car-0' }), drive = createTestDriver(track, P), list = [];
  for (let t = 1; t <= ticks; t++) { const d = drive(s); list.push(d); stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...d })); }
  return { list, end: { x: s.car.x, y: s.car.y, dist: s.dist, lap: s.lap, recoveries: s.recoveries } };
}
const AUTO = autoInputs(4800);

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const logs = [];
async function open(query, { viewport = { width: 1180, height: 820 }, scale = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
  const page = await ctx.newPage();
  const log = { outside: [], failed: [], errors: [] };
  logs.push(log);
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}${query}`);
  return { ctx, page };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const s = await snap(page); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(50); }
}
const ready = (page) => waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
const setView = async (page, v) => { if ((await snap(page)).view !== v) await page.keyboard.press('KeyC'); return waitFor(page, (x) => x.view === v, 3000); };
const info = (page) => page.evaluate(() => document.getElementById('view3d-info-body')?.textContent || document.body.innerText);

try {
  // ───── 1. 모형 8대: 두 시점에서 7대가 더 보이고, 그리기 호출만 7회 늘어난다 ─────
  {
    const base = await open('?view=3d&drive=1');
    const mock = await open('?view=3d&drive=1&mock=8');
    await ready(base.page); await ready(mock.page);
    for (const view of ['tcam', 'cockpit']) {
      await setView(base.page, view); await setView(mock.page, view); await wait(150);
      const a = await snap(base.page), b = await snap(mock.page);
      const onScreen = await mock.page.evaluate(() => {
        const s = window.__agp3d.snapshot();
        return s.mock.poses.map((p) => { const q = window.__agp3d.project(p.x, p.y, 0.5); return q.inFront && q.u > 0 && q.u < 1 && q.v > 0 && q.v < 1; });
      });
      check(`모형 8대 ${view}: 모형 7대 모두 보임·화면 안, 몸체 그리기 호출 +7 (1대 ${a.calls} → 8대 ${b.calls}), 바퀴 4 → 32개는 같은 덩어리 (2-2d)`,
        b.mock.count === 7 && b.mock.visible === 7 && onScreen.every(Boolean) && (b.calls - b.wheels.calls) - (a.calls - a.wheels.calls) === 7 && a.mock.count === 0 && a.wheels.instances === 4 && b.wheels.instances === 32 && b.wheels.calls === a.wheels.calls,
        `화면 안 ${onScreen.filter(Boolean).length}/7, 삼각형 ${a.triangles} → ${b.triangles}`);
    }
    const t = await info(mock.page);
    check('진단창에 성능 시험 줄(차 8대·모형 포함·해상도 상한) 표시', /성능 시험: 차 8대 \(모형 포함, 그림만\) · 해상도 상한 1\.5/.test(t));
    await base.ctx.close(); await mock.ctx.close();
  }

  // ───── 2. 모형 차는 물리와 무관: 같은 입력 재생 결과가 1대·8대에서 같다 ─────
  {
    const n = 900, out = {};
    for (const q of ['', '&mock=8']) {
      const { ctx, page } = await open(`?view=3d&drive=1${q}`);
      await ready(page);
      await page.evaluate((l) => window.__agp3d.playInputs(l), AUTO.list.slice(0, n));
      const s = await waitFor(page, (x) => x.drive.scriptLeft === 0, 60000);
      out[q || 'one'] = { x: s.drive.x, y: s.drive.y, speed: s.drive.speed, tick: s.drive.tick, dist: s.drive.dist };
      await ctx.close();
    }
    const a = out.one, b = out['&mock=8'], ref = autoInputs(n).end; // 화면 없는 계산(Node)과도 비교. tick 은 재생 전 대기 시간만큼 달라서 비교하지 않는다
    check(`같은 입력 ${n}계산 재생: 1대·모형 8대·화면 없는 계산의 위치·속력·진행 거리가 같다 (모형은 경기 계산과 무관)`,
      a.x === b.x && a.y === b.y && a.speed === b.speed && a.dist === b.dist && a.x === ref.x && a.y === ref.y && a.dist === ref.dist,
      `${a.dist.toFixed(2)}m / ${b.dist.toFixed(2)}m / Node ${ref.dist.toFixed(2)}m`);
  }

  // ───── 3. 해상도 상한 (저사양 시험, 기기 DPR 2 흉내) ─────
  for (const [q, want] of [['', 1.5], ['&dpr=1', 1], ['&dpr=1.5', 1.5], ['&dpr=2', 2], ['&dpr=3', 1.5]]) {
    const { ctx, page } = await open(`?view=3d&drive=1${q}`);
    const s = await ready(page);
    check(`해상도 상한 ${q || '(기본)'} → ${want} (그리기 크기 ${Math.round(1180 * want)}×${Math.round(820 * want)})`,
      s.dpr === want && s.bufferW === Math.round(1180 * want) && s.bufferH === Math.round(820 * want), `dpr ${s.dpr}, ${s.bufferW}×${s.bufferH}`);
    await ctx.close();
  }

  // ───── 4. 60초 기록: 정지한 1초는 빼고, 주행이 시작된 뒤부터 센다 ─────
  {
    const { ctx, page } = await open('?view=3d&drive=1&perf=1');
    await ready(page);
    await wait(2500);
    const idle = await snap(page);
    check('차가 서 있는 동안은 기록하지 않음 (주행 시작 전 0초)', idle.perf.recorder.seconds === 0 && idle.perf.recorder.started === false);
    await page.evaluate((l) => window.__agp3d.playInputs(l), AUTO.list);
    const r1 = await waitFor(page, (x) => x.perf.recorder.seconds >= 3, 20000);
    await page.click('#view3d-pause');
    await wait(400);
    const p0 = (await snap(page)).perf.recorder.seconds;
    await wait(3000);
    const p1 = (await snap(page)).perf.recorder.seconds;
    check('정지 중에는 기록 초가 늘지 않음 (정지가 걸친 1초는 버림)', p1 === p0 && r1.perf.recorder.started, `정지 전후 ${p0} → ${p1}초`);
    await page.click('#view3d-pause');
    const r2 = await waitFor(page, (x) => x.perf.recorder.seconds >= p1 + 2, 20000);
    check('재개하면 다시 기록', r2.perf.recorder.seconds >= p1 + 2, `${r2.perf.recorder.seconds}초`);
    await ctx.close();
  }

  // ───── 5. 60초 측정 (SwiftShader, 참고값): 1대 기준 · 모형 8대 T-Cam · 모형 8대 콕핏 · 모형 8대 T-Cam 저사양(dpr 1) ─────
  const runs = [
    ['1대 T-Cam (기준, 해상도 1.5)', '?view=3d&drive=1&perf=1'],
    ['모형 8대 T-Cam (해상도 1.5)', '?view=3d&drive=1&perf=1&mock=8'],
    ['모형 8대 콕핏 (해상도 1.5)', '?view=3d&drive=1&cam=cockpit&perf=1&mock=8'],
    ['모형 8대 T-Cam 저사양 (해상도 1)', '?view=3d&drive=1&perf=1&mock=8&dpr=1'],
  ];
  const table = [];
  for (const [name, q] of runs) {
    const { ctx, page } = await open(q);
    await ready(page);
    await page.evaluate((l) => window.__agp3d.playInputs(l), AUTO.list);
    const s = await waitFor(page, (x) => x.perf.recorder.seconds >= 60, 150000);
    const r = s.perf.recorder, re = perfVerdict(r.samples);
    let t = await info(page); // 진단창 글자는 0.25초마다 갱신된다 → 결과 줄이 나올 때까지 기다린다
    for (let k = 0; k < 20 && !/성능 측정 60\/60초/.test(t); k++) { await wait(100); t = await info(page); }
    const okRec = r.seconds === 60 && r.samples.length === 60 && re.atLeast30 === r.atLeast30 && re.pass === r.pass && re.avg === r.avg && re.min === r.min
      && r.pass === (r.samples.filter((f) => f >= PERF_MIN_FPS).length >= PERF_PASS);
    check(`${name}: 60초 기록·판정이 기록값과 일치, 진단창에 결과 줄, 복구 0, 모형 ${s.mock.count}대 끝까지 보임`,
      okRec && /성능 측정 60\/60초 · 30FPS 이상 \d+초 · 평균 [\d.]+ · 최저 \d+ → 기준 (통과|미달)/.test(t) && s.drive.recoveries === 0 && s.mock.visible === s.mock.count,
      `SwiftShader 참고값: 30FPS 이상 ${r.atLeast30}/60초, 평균 ${r.avg}, 최저 ${r.min}, 그리기 호출 ${s.calls}, ${s.bufferW}×${s.bufferH}`);
    table.push({ name, atLeast30: r.atLeast30, avg: r.avg, min: r.min, calls: s.calls, buffer: `${s.bufferW}×${s.bufferH}`, gpu: s.gpu, pass: r.pass });
    await ctx.close();
  }
  console.log('참고 (SwiftShader, 실기기 아님):');
  for (const x of table) console.log(`  ${x.name}: 30FPS 이상 ${x.atLeast30}/60초 · 평균 ${x.avg} · 최저 ${x.min} · 호출 ${x.calls} · ${x.buffer} · 판정 ${x.pass ? '기준 통과' : '기준 미달'}`);
  console.log(`  GPU: ${table[0]?.gpu}`);

  // ───── 6. 공통: 콘솔 오류·외부 요청·실패 요청 0 ─────
  const outside = logs.flatMap((l) => l.outside), failed = logs.flatMap((l) => l.failed), errors = logs.flatMap((l) => l.errors);
  check('외부 요청 0 · 실패 요청 0 · 콘솔 오류 0', !outside.length && !failed.length && !errors.length, [...outside, ...failed, ...errors].slice(0, 3).join(' | '));
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
