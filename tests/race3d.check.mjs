// 2-2c 3D 실제 경기 연결 브라우저 검사 (Chromium). 실제 iPad Safari 검사를 대신하지 않는다. 이 환경의 FPS(SwiftShader)는 참고값이다.
// ?view=3d&race=1: 플레이어(car-0)와 실제 AI 7대가 2D 경기와 같은 경기 계산(race.js·ai.js·팀 계수)으로 달리는지,
// 출발 신호·순위 계기판·경쟁 차 보간 그리기·T-Cam/콕핏·모형 차 중복 방지·단독 주행 경로 유지·60초 측정을 본다.
// 실제 시간에 기대지 않도록 화면 프레임마다 정해진 시간이 지난 것으로 계산하고(setFrameStep), 플레이어 입력은 계산 순번별로 재생한다(playInputs).
// 실행: node tests/race3d.check.mjs (약 2분 30초, 60초 성능 측정 1회 포함)
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { lightsAt, goTickOf } from '../js/sim/race.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { raceGridSettings, racePaces, raceStyles } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const VERSION = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const GO = goTickOf();
const PACES = racePaces({ round: 1, difficulty: 'normal' });
const TICKS = GO + 60 * 75; // 출발 뒤 75초 (60초 측정에 충분)
// 화면 없는 같은 경기: 플레이어 자리는 검사용 자동 운전 입력(게임 AI 아님), AI 7대는 1전·보통 계수.
// 입력 목록(AUTO)을 브라우저에 재생하고, 순번별 8대 위치·진행 거리(EXPECT)와 비교한다.
const { AUTO, EXPECT } = (() => {
  const L = createRaceLoop(track, { paces: PACES, styles: raceStyles(), order: raceGridSettings().order });
  const drive = createTestDriver(track, P);
  const auto = [], expect = new Map();
  L.frame(0, true); // 시계 시작 (첫 프레임은 계산하지 않는다)
  for (let t = 1; t <= TICKS; t++) {
    const d = drive(L.session);
    auto.push({ steer: d.steer, throttle: d.throttle, brake: d.brake });
    L.playInputs([auto[auto.length - 1]]);
    L.frame(t * (1000 / 60) + 0.001, true); // 계산 1번
    if (L.race.tick !== t) throw new Error(`순번 ${L.race.tick} ≠ ${t}`);
    expect.set(t, L.race.cars.map((c) => [c.session.car.x, c.session.car.y, c.session.dist]));
  }
  return { AUTO: auto, EXPECT: expect };
})();
const TOL = 1e-6; // Node·Chromium Math.atan2·sin 1ulp 차이 (2-2a 와 같은 허용)
const sameCars = (got, want) => got.length === want.length && got.every((c, k) => Math.abs(c.x - want[k][0]) <= TOL && Math.abs(c.y - want[k][1]) <= TOL && Math.abs(c.dist - want[k][2]) <= TOL);
const lerp = (a, b, t) => { let d = b.heading - a.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, heading: a.heading + d * t }; };

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const log = { outside: [], errors: [] };
async function open(query, viewport = { width: 1180, height: 820 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await installStage2TrackOnly(page);
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}${query}`);
  await page.waitForFunction(() => window.__agp3d && window.__agp3d.snapshot().frames > 2, null, { timeout: 60000 });
  return page;
}
const snap = (page) => page.evaluate(() => window.__agp3d.snapshot());
// 그린 직후 같은 프레임에서 n 프레임을 읽는다 (probe: 경기 상태 + 그린 경쟁 차 자세 + 계기판)
const frames = (page, n) => page.evaluate((k) => window.__agp3d.probe({ frames: k }), n).then((list) => list.map((f) => ({ frame: f.frame, view: f.view, d: f.drive })));

try {
  // ---- 1. 8대 경기 (T-Cam, 60FPS 흉내)
  const A = await open('?view=3d&race=1&art=classic&dpr=1');
  // 입력 재생은 지금 순번부터 맞춘다 (페이지가 이미 몇 번 계산했을 수 있음. evaluate 안에서는 프레임이 돌지 않는다)
  await A.evaluate((l) => { window.__agp3d.setFrameStep(1000 / 60); window.__agp3d.playInputs(l.slice(window.__agp3d.snapshot().drive.race.tick)); }, AUTO);
  let s = await snap(A);
  const r0 = s.drive.race;
  check('?view=3d&race=1&art=classic: 2-2c 3D 8대 경기 화면, 버전·T-Cam 시작', s.label === '2-2c 하버 링 3D 8대 경기' && s.version === VERSION && s.view === 'tcam' && s.status === 'running', `${s.label} v${s.version} ${s.view}`);
  check('8대 = 플레이어(사람, 8번 칸) + AI 7대, 계수 = 1전·보통 (2D 와 같음)', r0.cars.length === 8 && r0.cars.filter((c) => c.control === 'ai').length === 7 && r0.cars.find((c) => c.isPlayer).control === 'human'
    && r0.cars.find((c) => c.isPlayer).slot === 8 && r0.cars.filter((c) => !c.isPlayer).every((c) => c.pace === PACES[c.id]) && r0.setup.round === 1 && r0.setup.difficulty === 'normal',
    r0.cars.map((c) => `${c.id}:${c.control}:${c.pace}`).join(' '));
  check('실제 경쟁 차 7대 그림, 모형 차 0대', s.rivals.count === 7 && s.rivals.visible === 7 && s.mock.count === 0, `경쟁 ${s.rivals.count}/${s.rivals.visible}, 모형 ${s.mock.count}`);

  // 신호 중 (순번 GO 전): 불 개수 = 경기 신호, 계기판 '8번 칸 · 출발 대기', 8대 정지
  const early = [];
  while (true) { const fs = await frames(A, 60); early.push(...fs); if (fs[fs.length - 1].d.race.tick >= GO - 2) break; }
  const pre = early.filter((f) => f.d.race.tick < GO); // 마지막 묶음이 출발을 넘을 수 있어 순번으로 나눈다
  const preBad = pre.filter((f) => { const L = lightsAt({ lights: { count: 5, firstTick: 60, gapTicks: 60, holdTicks: 60 } }, f.d.race.tick); const want = L.phase !== 'go'; return f.d.race.lightsShown !== want || (want && f.d.race.lightsLit !== L.lit); });
  check('출발 신호: 그린 불 개수 = 경기 계산 신호(lightsAt), 모든 관측 프레임', pre.length > 100 && preBad.length === 0 && pre.some((f) => f.d.race.lightsLit === 5), `관측 ${pre.length}, 다름 ${preBad.length}${preBad.length ? ` (순번 ${preBad[0].d.race.tick})` : ''}`);
  check('신호 중 계기판 \'8번 칸 · 출발 대기\', 8대 모두 정지', pre.every((f) => f.d.dash.pos === '8번 칸' && f.d.dash.lap === '출발 대기' && f.d.race.cars.every((c) => c.dist === 0)));

  // 출발 뒤: 8대 위치 = 화면 없는 계산, 경쟁 차 그림 = 마지막 두 계산 사이 보간, 계기판 = 순위·랩
  const post = [];
  while (true) { const fs = await frames(A, 120); post.push(...fs); if (fs[fs.length - 1].d.race.tick >= GO + 900) break; }
  const all = early.concat(post);
  const posBad = all.filter((f) => !sameCars(f.d.race.cars, EXPECT.get(f.d.race.tick)));
  check('8대 위치·진행 거리 = 화면 없는 같은 경기 계산 (1µm 안, 모든 관측 프레임)', posBad.length === 0 && post.length > 600, `관측 ${all.length}, 다름 ${posBad.length}${posBad.length ? ` (순번 ${posBad[0].d.race.tick})` : ''}`);
  const drawBad = all.filter((f) => f.d.race.drawn.some((dp, k) => {
    const o = f.d.race.others[k], want = lerp(o.prev, o.cur, f.d.race.alpha);
    return dp.id !== o.id || Math.abs(dp.pose.x - want.x) > 1e-9 || Math.abs(dp.pose.y - want.y) > 1e-9 || Math.abs(dp.pose.heading - want.heading) > 1e-9;
  }));
  check('경쟁 차 7대 그림 = 마지막 두 계산 자세 사이 보간 (lerpPose, 같은 alpha)', drawBad.length === 0, `다름 ${drawBad.length}`);
  const othersMatch = all.filter((f) => f.d.race.others.some((o) => { const c = f.d.race.cars.find((q) => q.id === o.id); return o.cur.x !== c.x || o.cur.y !== c.y; }));
  check('그리기용 최신 자세(cur) = 경기 계산의 지금 위치', othersMatch.length === 0);
  const after = all.filter((f) => f.d.race.tick > GO);
  check('출발 뒤: 신호 숨김, 계기판 \'N위/8 · 랩 L/10\' = 경기 순위·랩', after.length > 500 && after.every((f) => !f.d.race.lightsShown && f.d.dash.pos === `${f.d.race.position}위/8` && f.d.dash.lap === `랩 ${Math.min(f.d.lap + 1, 10)}/10`),
    after.length ? `${after[after.length - 1].d.dash.pos} ${after[after.length - 1].d.dash.lap}` : '');
  // 끊김 없음: 출발 뒤 AI 차가 달리는 동안 그린 위치가 한 프레임에 한 계산 이동량을 넘게 튀지 않음
  let maxJump = 0;
  for (let i = 1; i < after.length; i++) {
    if (after[i].frame !== after[i - 1].frame + 1) continue;
    for (let k = 0; k < 7; k++) { const a = after[i - 1].d.race.drawn[k].pose, b = after[i].d.race.drawn[k].pose; maxJump = Math.max(maxJump, Math.hypot(b.x - a.x, b.y - a.y)); }
  }
  check('60FPS: 경쟁 차 그린 위치가 프레임마다 한 계산 이동량 안 (최고 속도 83m/s ÷ 60 ≈ 1.4m)', maxJump > 0.3 && maxJump < 1.45, `최대 ${maxJump.toFixed(3)}m`);
  check('AI 7대: 출발 15초 뒤까지 복구 0·잔디 0', after.every((f) => f.d.race.cars.filter((c) => !c.isPlayer).every((c) => c.recoveries === 0 && c.surface !== 'grass')));

  // 120FPS 흉내: 계산 사이 프레임에서도 경쟁 차가 움직인다 (보간, 멈춘 프레임 없음)
  await A.evaluate(() => window.__agp3d.setFrameStep(1000 / 120));
  const f120 = await frames(A, 120);
  let frozen = 0, half = 0;
  for (let i = 1; i < f120.length; i++) {
    const moved = f120[i].d.race.drawn.every((dp, k) => Math.hypot(dp.pose.x - f120[i - 1].d.race.drawn[k].pose.x, dp.pose.y - f120[i - 1].d.race.drawn[k].pose.y) > 1e-6);
    if (!moved) frozen += 1;
    // 계산 사이 프레임: 계산 순번은 그대로이고 보간 비율이 0과 1 사이 (값은 앞선 60FPS 구간의 남은 시간에 따라 달라 0.5 로 고정하지 않는다)
    if (f120[i].d.race.tick === f120[i - 1].d.race.tick && f120[i].d.race.alpha > 1e-6 && f120[i].d.race.alpha < 1 - 1e-6) half += 1;
  }
  check('120FPS 흉내: 경쟁 차 7대가 모든 프레임에서 움직임 (계산 사이 보간 프레임 포함)', frozen === 0 && half > 30, `멈춘 프레임 ${frozen}, 보간 프레임 ${half}`);
  await A.evaluate(() => window.__agp3d.setFrameStep(1000 / 60));

  // 콕핏: 같은 경기, 계기판 순위 칸, 경쟁 차 보임, 내 차 기둥만 반투명
  await A.keyboard.press('KeyC');
  const fc = await frames(A, 30);
  s = await snap(A);
  check('콕핏 전환(C): 같은 경기 계속, 계기판 순위·랩, 경쟁 차 7대 보임, 내 차 기둥 반투명', s.view === 'cockpit' && fc.every((f) => f.view === 'cockpit' && f.d.dash.pos === `${f.d.race.position}위/8`)
    && s.rivals.visible === 7 && s.car.pillar.seeThrough === true && fc.every((f) => sameCars(f.d.race.cars, EXPECT.get(f.d.race.tick))), `${s.view} ${s.drive.dash.pos} 기둥 ${s.car.pillar.seeThrough}`);
  await A.keyboard.press('KeyC');
  s = await snap(A);
  check('T-Cam 으로 돌아옴', s.view === 'tcam' && s.car.pillar.seeThrough === false);

  // 정지: 8대 모두 멈춤 (계산 순번 그대로), 재개하면 이어서
  await A.click('#view3d-pause');
  const fp = await frames(A, 20);
  check('정지: 8대 경기 계산 멈춤 (20프레임 동안 순번·위치 그대로), 계기판 정지 표시', fp.every((f) => f.d.race.tick === fp[0].d.race.tick && f.d.dash.paused) && fp.every((f) => JSON.stringify(f.d.race.cars) === JSON.stringify(fp[0].d.race.cars)), `순번 ${fp[0].d.race.tick}`);
  await A.click('#view3d-pause');
  const fr = await frames(A, 10);
  check('재개: 같은 경기 이어서 (계산 기록과 같음)', fr[fr.length - 1].d.race.tick > fp[0].d.race.tick && fr.every((f) => sameCars(f.d.race.cars, EXPECT.get(f.d.race.tick))));
  s = await snap(A);
  check('진단창: 경기 설정·순위·실제 AI 대수', s.infoOpen === false && /경기: 1전 · 보통 · AI 7대 계수 0\.86~0\.92/.test(await A.textContent('#view3d-info-body')) && /차 8대 \(실제 AI 7대\)/.test(await A.textContent('#view3d-info-body')));
  await A.screenshot({ path: process.env.SHOT ? `${process.env.SHOT}/2-2c-race3d-tcam.png` : '/dev/null' }).catch(() => {});
  await A.context().close();

  // ---- 2. 경기 설정·모형 차 무시
  const B = await open('?view=3d&race=1&art=classic&mock=8&round=3&diff=hard&dpr=1');
  s = await snap(B);
  const want3 = racePaces({ round: 3, difficulty: 'hard' });
  check('&round=3&diff=hard: 3전·어려움 계수 (상위 1.03)', s.drive.race.cars.filter((c) => !c.isPlayer).every((c) => c.pace === want3[c.id]) && s.drive.race.cars[0].pace === 1.03);
  check('&mock=8 을 붙여도 경기 모드는 모형 차 0대 (실제 AI 와 중복 표시 없음), 진단창에 무시 안내', s.mock.count === 0 && s.rivals.count === 7 && /모형 차\(&mock\) 무시/.test(await B.textContent('#view3d-info-body')), `모형 ${s.mock.count}`);
  await B.context().close();

  // ---- 3. 단독 주행 경로 유지
  const C = await open('?view=3d&drive=1&dpr=1');
  s = await snap(C);
  check('?view=3d&drive=1 단독 주행 그대로: 경기·경쟁 차·신호·순위 칸 없음, 계기판 \'결승선 전\'', s.label === '3D-2 하버 링 주행·T-Cam 시험' && s.drive.race === null && s.rivals.count === 0 && s.drive.dash.pos === null
    && s.drive.dash.lap === '결승선 전' && !s.drive.locked && (await C.$('#view3d-lights')) === null, `${s.label} ${s.drive.dash.lap}`);
  await C.context().close();
  const M = await open('?view=3d&drive=1&mock=8&dpr=1');
  s = await snap(M);
  check('?view=3d&drive=1&mock=8 (3D-4 모형 시험) 그대로: 모형 7대, 경쟁 차 0', s.mock.count === 7 && s.rivals.count === 0);
  await M.context().close();

  // ---- 4. 화면 크기별: 출발 신호 상자가 위쪽 버튼과 겹치지 않음
  for (const vp of [{ width: 1180, height: 820 }, { width: 1366, height: 1024 }, { width: 1280, height: 720 }, { width: 844, height: 390 }, { width: 667, height: 375 }, { width: 568, height: 320 }]) {
    const V = await open('?view=3d&race=1&art=classic&dpr=1', vp);
    await V.waitForFunction(() => window.__agp3d.snapshot().drive.race.lightsShown, null, { timeout: 30000 });
    const over = await V.evaluate(() => {
      const box = document.getElementById('view3d-lights').getBoundingClientRect();
      const hits = [...document.querySelectorAll('#view3d-bar > *, #view3d-drive > *, #pads button, #view3d-dash')].filter((e) => e.offsetParent !== null).filter((e) => {
        const r = e.getBoundingClientRect(); return !(r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom);
      }).map((e) => e.id || e.textContent.trim());
      return { hits, box: { l: Math.round(box.left), t: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height) } };
    });
    check(`${vp.width}×${vp.height}: 출발 신호 상자가 버튼·계기판과 겹치지 않음`, over.hits.length === 0, `${JSON.stringify(over.box)} ${over.hits.join(',')}`);
    if (process.env.SHOT && vp.width === 844) await V.screenshot({ path: `${process.env.SHOT}/2-2c-race3d-phone.png` });
    await V.context().close();
  }

  // ---- 5. 실제 AI 7대 포함 60초 성능 측정 (&perf=1, 실제 시간. FPS 는 SwiftShader 참고값)
  const Q = await open('?view=3d&race=1&art=classic&perf=1&dpr=1');
  await Q.evaluate((l) => window.__agp3d.playInputs(l.slice(window.__agp3d.snapshot().drive.race.tick)), AUTO);
  await Q.waitForFunction(() => { const r = window.__agp3d.snapshot().perf.recorder; return r && r.pass !== null; }, null, { timeout: 150000, polling: 1000 });
  s = await snap(Q);
  const rec = s.perf.recorder;
  const fpsList = rec.samples;
  check('60초 측정: 실제 AI 7대 포함 8대 경기에서 유효 1초 구간 60개 기록, 판정 계산', rec.samples.length === 60 && typeof rec.pass === 'boolean' && s.rivals.visible === 7 && s.drive.race.tick > GO,
    `구간 ${rec.samples.length}, 30 이상 ${rec.atLeast30}, 판정 ${rec.pass ? '통과' : '미달'} (참고: SwiftShader 평균 ${(fpsList.reduce((a, b) => a + b, 0) / fpsList.length).toFixed(1)}·최저 ${Math.min(...fpsList).toFixed(1)} FPS, 그리기 ${s.calls}회)`);
  await Q.context().close();

  check('콘솔 오류·외부 요청 0건', log.errors.length === 0 && log.outside.length === 0, [...log.errors, ...log.outside].slice(0, 3).join(' / '));
} catch (e) {
  check(`검사 실행 오류: ${e.message}`, false);
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
