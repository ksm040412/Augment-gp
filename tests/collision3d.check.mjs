// 2-3a 차량 간 충돌 3D 브라우저 검사 (Chromium). 실제 iPad Safari 검사를 대신하지 않는다. FPS(SwiftShader)는 참고값이다.
// ?view=3d&race=1 실제 8대 경기에서 충돌이 화면 없는 계산(Node)과 같게 일어나는지(위치 1µm·접촉 수·고스트),
// 복구 고스트가 반투명으로 보이는지(T-Cam), 콕핏에서는 내 차 몸체를 그대로 두는지, 그리기 비용·콘솔 오류를 본다.
// 플레이어 자리는 앞차를 보지 않는 검사용 자동 운전(게임 AI 아님)이라 앞의 AI 를 따라잡아 들이받는다. 30초 뒤 복구 1번.
// 실행: node tests/collision3d.check.mjs (약 2분)
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { goTickOf } from '../js/sim/race.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { raceGridSettings, racePaces, raceStyles } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const GO = goTickOf();
const PACES = racePaces({ round: 1, difficulty: 'normal' });
const RECOVER_AT = GO + 60 * 30;
const TICKS = GO + 60 * 40;
// 화면 없는 같은 경기 (입력 목록 AUTO, 순번별 8대 위치·진행 거리·접촉 시작 수·내 차 고스트 = EXPECT)
const { AUTO, EXPECT, GHOST } = (() => {
  const L = createRaceLoop(track, { paces: PACES, styles: raceStyles(), order: raceGridSettings().order });
  const drive = createTestDriver(track, P);
  const auto = [], expect = new Map();
  let ghost = null;
  L.frame(0, true);
  for (let t = 1; t <= TICKS; t++) {
    const d = drive(L.session);
    auto.push({ steer: d.steer, throttle: d.throttle, brake: d.brake, recover: t === RECOVER_AT ? 1 : 0 });
    L.playInputs([auto[auto.length - 1]]);
    L.frame(t * (1000 / 60) + 0.001, true);
    if (L.race.tick !== t) throw new Error(`순번 ${L.race.tick} ≠ ${t}`);
    const g = L.poses().ghost;
    if (g && !ghost) ghost = { from: t, to: null };
    if (!g && ghost && ghost.to === null) ghost.to = t;
    expect.set(t, { cars: L.race.cars.map((c) => [c.session.car.x, c.session.car.y, c.session.dist]), starts: L.race.contact.log.filter((e) => e.type === 'start').length, ghost: g });
  }
  return { AUTO: auto, EXPECT: expect, GHOST: ghost };
})();
const TOL = 1e-6; // Node·Chromium Math.atan2·sin 1ulp 차이 (2-2a 와 같은 허용)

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
const frames = (page, n) => page.evaluate((k) => window.__agp3d.probe({ frames: k }), n).then((list) => list.map((f) => f.drive));
// 지금 순번부터 to 순번까지 입력을 재생하고 그때 계산을 멈춘다 (끝나면 멈춤). 그동안 그린 프레임을 모두 돌려준다
async function playUntil(page, to) {
  await page.evaluate(([l, end]) => { const t = window.__agp3d.snapshot().drive.race.tick; window.__agp3d.playInputs(l.slice(t, end)); }, [AUTO, to]);
  const seen = [];
  while (true) { const fs = await frames(page, 60); seen.push(...fs); if (fs[fs.length - 1].race.tick >= to) break; }
  return seen;
}

try {
  check('화면 없는 계산: 플레이어가 AI 를 들이받는 접촉이 있고, 복구 뒤 고스트 1.5초 이상', EXPECT.get(TICKS).starts >= 2 && GHOST && GHOST.from === RECOVER_AT && GHOST.to - GHOST.from >= 90,
    `접촉 시작 ${EXPECT.get(TICKS).starts}, 고스트 ${GHOST && `${GHOST.from}~${GHOST.to}`}`);

  // ---- 1. T-Cam, 30FPS 흉내(한 프레임 계산 2번)로 고스트 중간까지
  const A = await open('?view=3d&race=1&art=classic&dpr=1');
  await A.evaluate(() => window.__agp3d.setFrameStep(1000 / 30));
  const mid = GHOST.from + 30;
  let seen = await playUntil(A, mid);
  const bad = [];
  let compared = 0;
  for (const d of seen) {
    const want = EXPECT.get(d.race.tick);
    if (!want) continue;
    compared += 1;
    const okPos = d.race.cars.every((c, k) => Math.abs(c.x - want.cars[k][0]) <= TOL && Math.abs(c.y - want.cars[k][1]) <= TOL && Math.abs(c.dist - want.cars[k][2]) <= TOL);
    if (!okPos || d.race.contact.starts !== want.starts || d.race.cars.find((c) => c.isPlayer).ghost !== want.ghost) bad.push(d.race.tick);
  }
  check('3D 경기 = 화면 없는 계산: 순번마다 8대 위치·진행 거리(1µm), 접촉 시작 수, 내 차 고스트가 같다', compared > 500 && bad.length === 0, `비교 ${compared}프레임, 다름 ${bad.length}${bad.length ? ` 첫 ${bad[0]}` : ''}`);
  let s = await snap(A);
  const me = s.drive.race.cars.find((c) => c.isPlayer);
  check('복구 직후 내 차 = 고스트 (경기 계산)', me.ghost === true && me.recoveries === 1 && s.drive.race.tick === mid, `tick ${s.drive.race.tick} ghost ${me.ghost}`);
  const ownWheels = s.wheels.owners.find((o) => o.id === 'car-0');
  check('T-Cam: 고스트인 내 차는 반투명 재질, 바퀴는 그리지 않음 (회전 상태는 유지)', s.ghost && s.ghost.own === true && s.ghost.opacity === 0.4 && ownWheels.ghost === true && s.wheels.instances === 28,
    `own ${s.ghost && s.ghost.own}, 바퀴 ${s.wheels.instances}개`);
  check('고스트 표시가 그리기 호출을 늘리지 않음 (재질만 바꿈)', s.calls <= 15, `calls ${s.calls}, 삼각형 ${s.triangles}`);
  check('경쟁 차 고스트 표시 수 = 경기 계산의 고스트·완주 차 수', s.rivals.ghosts === s.drive.race.cars.filter((c) => !c.isPlayer && (c.ghost || c.finished)).length, `${s.rivals.ghosts}`);
  if (process.env.SHOT) writeFileSync(process.env.SHOT, await A.screenshot()); // 눈으로 볼 때만: SHOT=경로 node tests/collision3d.check.mjs

  // ---- 2. 고스트 끝까지·접촉 이어서 (60FPS 흉내)
  await A.evaluate(() => window.__agp3d.setFrameStep(1000 / 60));
  seen = await playUntil(A, TICKS);
  const bad2 = seen.filter((d) => { const w = EXPECT.get(d.race.tick); return w && (d.race.contact.starts !== w.starts || d.race.cars.find((c) => c.isPlayer).ghost !== w.ghost
    || !d.race.cars.every((c, k) => Math.abs(c.x - w.cars[k][0]) <= TOL && Math.abs(c.y - w.cars[k][1]) <= TOL)); }).map((d) => d.race.tick);
  check('고스트가 끝난 뒤까지 화면 없는 계산과 같음', bad2.length === 0 && seen.length > 300, `${seen.length}프레임, 다름 ${bad2.length}`);
  s = await snap(A);
  check('고스트 종료 뒤 내 차 = 보통 재질·바퀴 32개', s.ghost.own === false && s.wheels.instances === 32 && !s.drive.race.cars.find((c) => c.isPlayer).ghost, `own ${s.ghost.own}, 바퀴 ${s.wheels.instances}`);
  const ends = s.drive.race.contact.recent.filter((e) => e.type === 'ghost-end');
  check('고스트는 겹침이 풀린 뒤 끝남 (튕김 없음)', ends.length === 0 || ends.every((e) => e.overlapped.length === 0), JSON.stringify(ends.map((e) => e.overlapped)));
  check('3D 경기 접촉 기록 요약: 화면 없는 계산과 같은 접촉 수', s.drive.race.contact.starts === EXPECT.get(TICKS).starts, `${s.drive.race.contact.starts}`);

  // ---- 3. 콕핏: 고스트여도 내 차 몸체는 그대로 (안쪽이 비쳐 보이지 않게)
  const C = await open('?view=3d&race=1&art=classic&dpr=1&cam=cockpit');
  await C.evaluate(() => window.__agp3d.setFrameStep(1000 / 30));
  await playUntil(C, mid);
  const c = await snap(C);
  check('콕핏: 경기 계산은 고스트, 내 차 그림은 보통 재질', c.view === 'cockpit' && c.drive.race.cars.find((x) => x.isPlayer).ghost === true && c.ghost.own === false, `view ${c.view} own ${c.ghost.own}`);

  check('외부 요청 0건', log.outside.length === 0, log.outside.slice(0, 3).join(' '));
  check('콘솔 오류 0건', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
} catch (e) {
  check('검사 실행', false, e.stack);
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
