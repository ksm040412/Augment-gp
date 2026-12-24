// 2단계 2-1b 8대 경기 화면 + 2-1c 순위·랩 표시 + 2-2a 기본 AI 7대 브라우저 검사 (Chromium). 실제 iPad Safari 검사를 대신하지 않는다.
// 경쟁 차량 7대는 2-2a 기본 AI이고 2-2b 팀 속도 계수(기본 1전·보통)로 달린다(충돌 없음).
// 실행: node tests/race.check.mjs  (SHOT=폴더 를 주면 신호 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRace, stepRace, setDriver, goTickOf } from '../js/sim/race.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { parseRaceSetup, raceGridSettings, racePaces, raceStyles } from '../js/ui/race-setup.js';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const VERSION = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
const ORDER = raceGridSettings().order;
const GO = 360; // js/sim/race.js goTickOf() (제안값: 6.0초)
if (goTickOf() !== GO) throw new Error(`출발 순번 ${goTickOf()} ≠ ${GO}`);
const results = [];

// 출발 순번 판정 기준 (Codex v0.2.29 P3): 화면이 몇 번째 계산을 관측했는지(렌더링 관측 순번)는 화면 프레임 타이밍에 따라 달라진다.
// 그래서 '처음 움직인 프레임의 순번'이 아니라 물리 계산 결과로 판정한다.
// 화면 없이 같은 경기(플레이어 8번 칸, 가속 1만 계속)를 Node에서 계산해 순번별 진행 거리를 미리 만든다.
// 출발 뒤 관측한 모든 프레임의 진행 거리가 이 값과 같으면, 화면 FPS와 관계없이 361번째 계산부터 움직였다는 뜻이다.
const START_WINDOW = 25; // 출발 뒤 이 순번까지만 비교 (모든 경우 가속을 떼기 전, 제안)
const EXPECT_D = (() => {
  const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
  const r = createRace(track, { order: ORDER });
  const h = createHumanDriver('car-0');
  setDriver(r, 'car-0', h);
  const m = new Map();
  for (let t = 1; t <= GO + START_WINDOW; t++) { h.setInput({ steer: 0, throttle: 1, brake: 0 }); stepRace(r); m.set(t, r.byId['car-0'].session.dist); }
  return m;
})();
// 2-2a: AI 7대의 순번별 위치·진행 거리 (화면 없는 같은 경기, 2-2b: 기본 주소의 계수 = 1전·보통). AI는 자기 차와 코스만 보고 충돌이 없어 플레이어 조작과 무관하다.
// 화면 기록의 others(x,y,진행 거리)가 같은 순번에서 이 값과 같으면, 브라우저의 AI가 Node 계산과 같은 운전을 한 것이다.
// 비교 허용 오차 1µm: Node(V8 12.4)와 Chromium(V8)의 Math.atan2·Math.sin 결과가 마지막 자리(1ulp)에서 다를 때가 있어
// 비트 단위로는 같지 않다. 실측 차이는 7분(약 10랩) 동안 최대 3×10⁻¹¹m이고 랩 판정 차이는 없었다 (PROGRESS 2-2a).
const AI_TOL = 1e-6;
const sameAi = (got, want) => {
  const a = got.split('|').map((c) => c.split(',').map(Number)), b = want.split('|').map((c) => c.split(',').map(Number));
  return a.length === b.length && a.every((c, k) => c.every((v, j) => Math.abs(v - b[k][j]) <= AI_TOL));
};
const AI_TICKS = GO + 600;
const EXPECT_AI = (() => {
  const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
  const r = createRace(track, { order: ORDER });
  const paces = racePaces(parseRaceSetup(new URLSearchParams('')));
  const styles = raceStyles();
  for (const c of r.cars) if (!c.isPlayer) setDriver(r, c.id, createAiDriver(c.id, track, { pace: paces[c.id], style: styles[c.id] }), { log: false });
  const m = new Map();
  for (let t = 1; t <= AI_TICKS; t++) { stepRace(r); m.set(t, r.cars.filter((c) => !c.isPlayer).map((c) => `${c.session.car.x},${c.session.car.y},${c.session.dist}`).join('|')); }
  return m;
})();
// 출발 뒤 관측 프레임(순번 361~385)의 진행 거리 = 화면 없는 계산의 같은 순번 값. 361번 계산의 진행 거리는 0보다 크다(361부터 움직임).
function startExact(r) {
  const w = r.filter((e) => e.t > GO && e.t <= GO + START_WINDOW);
  const bad = w.filter((e) => e.d !== EXPECT_D.get(e.t));
  return { ok: EXPECT_D.get(GO) === 0 && EXPECT_D.get(GO + 1) > 0 && w.length >= 3 && bad.length === 0,
    detail: `관측 ${w.length}프레임(순번 ${w.length ? w[0].t : '-'}~${w.length ? w[w.length - 1].t : '-'}), 계산 기록과 다름 ${bad.length}${bad.length ? ` (순번 ${bad[0].t})` : ''}` };
}
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const PC = { viewport: { width: 1280, height: 720 } };

// 매 화면 프레임마다 경기 상태를 기록하는 장치 (게임보다 먼저 등록 → 직전 프레임까지 그린 상태를 읽는다)
const RECORDER = () => {
  window.__rec = [];
  const loop = () => {
    const a = window.__agp;
    if (a) {
      const s = a.snapshot();
      if (s.race) {
        const others = s.race.cars.filter((c) => !c.isPlayer);
        window.__rec.push({
          t: s.race.tick, lit: s.race.lights.lit, ph: s.race.lights.phase, shown: s.race.lightsShown ? s.race.lightsShown.lit : null,
          d: s.drive.dist, x: s.drive.x, y: s.drive.y, sp: s.drive.speed, fwd: s.drive.forward, rec: s.drive.recoveries,
          locked: s.drive.locked, paused: s.paused, others: others.map((c) => `${c.x},${c.y},${c.dist}`).join('|'),
          ticks: s.race.cars.every((c) => c.tick === s.race.tick), fps: s.fps,
          title: s.race.hudShown ? s.race.hudShown.title : null, pos: s.race.standings.find((c) => c.id === 'car-0').position,
        });
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
};
// 화면 프레임을 30FPS로 줄이는 장치 (느린 기기 흉내)
const FPS30 = () => {
  // 같은 화면 프레임(같은 시각 t)에 불린 콜백들은 같은 결정을 받는다 → 게임과 기록 장치가 함께 30FPS로 돈다
  const orig = window.requestAnimationFrame.bind(window);
  let last = -1e9, curT = null, ok = false;
  const allow = (t) => { if (t !== curT) { curT = t; ok = t - last >= 33; if (ok) last = t; } return ok; };
  window.requestAnimationFrame = (cb) => orig(function f(t) { if (allow(t)) cb(t); else orig(f); });
};

const pages = [];
async function open(ctxOpts, { query = '?race=1', init = [] } = {}) {
  const context = await browser.newContext(ctxOpts);
  for (const fn of init) await context.addInitScript(fn);
  const page = await context.newPage();
  const bad = [], errors = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => bad.push(`요청 실패 ${r.url()}`));
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) bad.push(`외부/경로밖 ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(origin + BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 5000 }).catch(() => {});
  const snap = () => page.evaluate(() => window.__agp.snapshot());
  const rec = () => page.evaluate(() => window.__rec);
  const waitTick = (t, timeout = 20000) => page.waitForFunction((n) => window.__agp.snapshot().race.tick >= n, t, { timeout });
  const waitLit = (n) => page.waitForFunction((k) => window.__agp.snapshot().race.lights.lit >= k, n, { timeout: 15000 });
  const o = { context, page, bad, errors, snap, rec, waitTick, waitLit };
  pages.push(o);
  return o;
}

// 출발 전 차단 공통 판정: 출발 순번(360)까지 플레이어와 7대가 움직이지 않음
function judgeLock(r, label) {
  const pre = r.filter((e) => e.t <= GO);
  const p0 = pre[0];
  const still = pre.every((e) => e.d === 0 && e.x === p0.x && e.y === p0.y && e.sp === 0 && e.others === p0.others);
  check(`${label}: 출발 순번(${GO})까지 플레이어·7대 이동 0, 진행 거리 0`, pre.length > 20 && still, `${pre.length}프레임, 순번 ${p0.t}~${pre[pre.length - 1].t}`);
  const firstMove = r.find((e) => e.d !== 0 || e.x !== p0.x || e.y !== p0.y);
  return { p0, firstMove };
}

// ---- 1. PC 키보드: 가속을 처음부터 누르고 있기
const A = await open(PC, { init: [RECORDER] });
await A.page.keyboard.down('KeyW');
let s = await A.snap();
check('기본 화면 = 8대 경기, 버전 표시', s.mode === 'drive' && !s.solo && !!s.race && s.version === VERSION, VERSION);
const ids = s.race.cars.map((c) => c.id);
check('차량 8대, ID 고유', ids.length === 8 && new Set(ids).size === 8, ids.join(','));
const me = s.race.cars.find((c) => c.isPlayer);
check('플레이어 = car-0, 8번 칸, 사람 운전자', me.id === 'car-0' && me.slot === 8 && me.control === 'human');
check('[2-2a] 경쟁 차량 7대 = 기본 AI 운전자', s.race.cars.filter((c) => !c.isPlayer).every((c) => c.control === 'ai'));
check('불러온 직후: 출발 전 잠금, 신호 대기', s.drive.locked && s.race.lights.phase !== 'go', `${s.race.lights.phase} ${s.race.lights.lit}`);
await A.waitTick(GO + 60);
await A.page.keyboard.up('KeyW');
let r = await A.rec();
let { firstMove } = judgeLock(r, '가속 계속 누름');
{ const se = startExact(r); check('불이 모두 꺼진 다음 계산(361)부터 출발 (출발 뒤 관측 프레임의 진행 거리 = 화면 없는 계산)', firstMove && firstMove.t > GO && se.ok, se.detail); }
const lits = r.filter((e) => e.t < GO).map((e) => e.lit);
check('빨간불 1→5개 차례로 켜짐 (줄지 않고 1씩)', [1, 2, 3, 4, 5].every((k) => lits.includes(k)) && lits.every((v, i) => i === 0 || v === lits[i - 1] || v === lits[i - 1] + 1), [...new Set(lits)].join('→'));
const lit5 = r.filter((e) => e.lit === 5);
check('5개가 모두 켜진 뒤 꺼지고(0개) 주행 시작', lit5.length > 0 && r.filter((e) => e.t >= GO).every((e) => e.lit === 0 && e.ph === 'go'));
const lightTicks = [1, 2, 3, 4, 5].map((k) => r.find((e) => e.lit === k).t);
check('불이 켜진 순번 60·120·180·240·300 (1초 간격, 제안값) 부근', lightTicks.every((t, i) => t >= 60 * (i + 1) && t <= 60 * (i + 1) + 3), lightTicks.join(','));
const miss = r.filter((e) => e.ph !== 'go' && e.shown !== null && e.shown !== e.lit); // null = 첫 그림 전 프레임
check('화면에 그린 신호 = 경기 신호 상태', miss.length === 0, miss.slice(0, 3).map((e) => `순번 ${e.t} 그림 ${e.shown} 경기 ${e.lit}`).join(', '));
check('모든 프레임에서 8대 계산 순번 = 경기 순번', r.every((e) => e.ticks));
s = await A.snap();
check('[2-2a] 출발 뒤 1초: 플레이어와 AI 7대 모두 달린다', s.drive.dist > 3 && s.race.cars.filter((c) => !c.isPlayer).every((c) => c.dist > 3), `플레이어 ${s.drive.dist.toFixed(1)}m, AI ${s.race.cars.filter((c) => !c.isPlayer).map((c) => c.dist.toFixed(0)).join('/')}m`);
// 2-1c: 위쪽 기록 상자 첫 줄 = 순위·랩 (PRD 7쪽), 경기 순위 = 출발 칸 순서
{
  const pre = r.filter((e) => e.title !== null && e.t < GO), post = r.filter((e) => e.title !== null && e.t >= GO); // 순번 360 = 불이 모두 꺼진 순간(phase 'go')
  check('[2-1c] 신호 중 첫 줄 = \'출발 대기 · 8번 칸 · 8위\' (모든 프레임)', pre.length > 20 && pre.every((e) => e.title === '출발 대기 · 8번 칸 · 8위' && e.pos === 8), pre.length ? pre[pre.length - 1].title : '없음');
  check('[2-1c] 출발 뒤 첫 줄 = \'8위/8 · 랩 1/10\' (AI 7대가 앞)', post.length > 10 && post.every((e) => e.title === '8위/8 · 랩 1/10' && e.pos === 8), post.length ? post[post.length - 1].title : '없음');
  const st = s.race.standings;
  check('[2-1c] 경기 순위 8대 = 출발 칸 순서, 10랩 경기, 완주 0대', s.race.laps === 10 && st.length === 8 && st.every((c, k) => c.position === k + 1 && c.id === s.race.cars[k].id && !c.finished) && s.race.finishOrder.length === 0,
    st.map((c) => c.id.replace('car-', '')).join(''));
}
// 2-2a: AI 7대가 출발 뒤 10초 동안 매 관측 프레임에서 화면 없는 계산과 똑같이 달림 (FPS·관측 순번과 무관한 물리 판정)
{
  await A.waitTick(AI_TICKS);
  const all = (await A.rec()).filter((e) => e.t >= 1 && e.t <= AI_TICKS);
  const moving = all.filter((e) => e.t > GO);
  const bad = all.filter((e) => !sameAi(e.others, EXPECT_AI.get(e.t)));
  const exact = all.filter((e) => e.others === EXPECT_AI.get(e.t)).length;
  check('[2-2a] AI 7대 위치·진행 거리 = 화면 없는 같은 경기 계산, 1µm 안 (순번 1~960 관측 프레임 전부)', moving.length > 300 && bad.length === 0,
    `관측 ${all.length}프레임(출발 뒤 ${moving.length}), 1µm 넘게 다름 ${bad.length}${bad.length ? ` (순번 ${bad[0].t})` : ''}, 비트까지 같음 ${exact}`);
  const s2 = await A.snap();
  const ai = s2.race.cars.filter((c) => !c.isPlayer);
  check('[2-2a] AI 7대: 10초 주행 뒤 모두 결승선을 넘어 1랩 진행 중, 복구 0', ai.every((c) => c.nextCp >= 2 && c.lap === 0 && c.recoveries === 0) && s2.race.standings.slice(0, 7).every((c) => c.id !== 'car-0'),
    ai.map((c) => c.nextCp).join(','));
}
const lastFrameOk = s.lastFrame.carId === 'car-0' && s.lastFrame.tick === s.race.tick && s.frameTicks.every((t, i, a) => i === 0 || t === a[i - 1] + 1);
check('입력 프레임: car-0, 경기 순번과 같은 순번, 빠짐·중복 없음', lastFrameOk, `마지막 ${s.lastFrame.tick}`);

// ---- 2. 자동 가속 켜고 기다리기
const B = await open(PC, { init: [RECORDER] });
await B.page.click('#tune');
const tPanel = (await B.snap()).race.tick;
await B.page.click('#auto-accel');
await B.page.waitForTimeout(500);
check('조절 패널 열린 동안 신호·계산 정지', (await B.snap()).race.tick === tPanel);
await B.page.click('#tune-close');
await B.page.keyboard.press('Escape'); // 패널을 닫은 뒤 직접 재개
await B.waitTick(GO + 60);
s = await B.snap();
r = await B.rec();
({ firstMove } = judgeLock(r, '자동 가속 켬'));
{ const se = startExact(r); check('자동 가속: 출발 전에도 입력은 가속 1이지만 차는 그대로, 꺼진 뒤 361부터 출발', s.autoAccel && s.lastFrame.throttle === 1 && firstMove && firstMove.t > GO && se.ok && s.drive.dist > 3, se.detail); }

// ---- 3. 제동(후진 키)을 처음부터 누르고 있기
const C = await open(PC, { init: [RECORDER] });
await C.page.keyboard.down('KeyS');
await C.waitTick(GO + 20);
s = await C.snap();
check('제동 계속: 출발 전·출발 직후 0.33초까지 후진 없음', s.drive.dist === 0 && s.drive.forward === 0, `진행 ${s.drive.dist}`);
await C.waitTick(GO + 90);
s = await C.snap();
await C.page.keyboard.up('KeyS');
r = await C.rec();
judgeLock(r, '제동 계속');
check('제동 계속: 출발 뒤 0.5초를 넘기면 기존 규칙대로 후진 (후진 대기는 출발 뒤부터)', s.drive.dist < 0 && s.drive.forward < 0, `${(s.drive.forward * 3.6).toFixed(1)}km/h`);

// ---- 4. 출발 전 복구 키 반복
const D = await open(PC, { init: [RECORDER] });
await D.page.keyboard.down('KeyW');
for (let i = 0; i < 10; i++) { await D.page.keyboard.press('KeyR'); await D.page.waitForTimeout(400); }
await D.page.click('#recover');
await D.waitTick(GO + 30);
await D.page.keyboard.up('KeyW');
s = await D.snap();
r = await D.rec();
judgeLock(r, '복구 반복');
check('출발 전 복구(R 10회 + 버튼): 실행 0회, 출발 뒤에도 0회', s.drive.recoveries === 0 && r.every((e) => e.rec === 0) && s.drive.dist > 0, `복구 ${s.drive.recoveries}, 진행 ${s.drive.dist.toFixed(1)}m`);

// ---- 5. 신호 중 일시정지
const E = await open(PC, { init: [RECORDER] });
await E.page.keyboard.down('KeyW');
await E.waitLit(2);
await E.page.keyboard.press('Escape');
const e0 = await E.snap();
await E.page.waitForTimeout(1500);
const e1 = await E.snap();
check('신호 중 일시정지: 순번·켜진 불 수 그대로 (1.5초)', e0.paused && e1.race.tick === e0.race.tick && e1.race.lights.lit === e0.race.lights.lit && e1.drive.dist === 0, `순번 ${e0.race.tick}, 불 ${e0.race.lights.lit}개`);
// Codex 3D-0 검토 P2: 신호 중 일시정지 — 신호등은 그대로, 안내 문구만 일시정지 안내로 바뀌고 가운데 문구는 그리지 않는다
check('신호 중 일시정지: 신호등 유지, 신호 상자 문구가 일시정지 안내, 가운데 일시정지 문구 없음',
  e1.race.lightsShown && e1.race.lightsShown.label === 'paused' && e1.race.lightsShown.lit === e1.race.lights.lit && e1.race.hudShown.pauseBox === null,
  `신호 ${e1.race.lightsShown && e1.race.lightsShown.label}, 불 ${e1.race.lightsShown && e1.race.lightsShown.lit}개, 가운데 문구 ${e1.race.hudShown.pauseBox ? '있음' : '없음'}`);
await E.page.keyboard.press('Escape');
// v0.2.44(P1 입력 고착): 정지·재개는 모든 눌림을 비운다. 실제 키보드는 누르고 있으면 keydown 을 반복해 다시 잡히지만
// playwright 는 반복하지 않으므로 재개 뒤(아직 신호 중) W 를 다시 누른다
await E.page.keyboard.up('KeyW'); await E.page.keyboard.down('KeyW');
await E.waitTick(GO + 30);
await E.page.keyboard.up('KeyW');
r = await E.rec();
({ firstMove } = judgeLock(r, '일시정지 후 재개'));
{ const se = startExact(r); check('재개 뒤 신호가 이어지고 같은 순번(361)부터 출발', firstMove && firstMove.t > GO && se.ok, se.detail); }
// 재개 뒤 켜진 불 수가 줄지 않고 이어짐 (기록 장치가 잡은 모든 프레임)
{
  const lits = r.filter((e) => e.ph !== 'go').map((e) => e.lit);
  check('재개 뒤 신호 순서 유지 (켜진 불 수가 줄지 않음, 0→5)', lits.every((v, i) => i === 0 || v >= lits[i - 1]) && lits[lits.length - 1] === 5, `불 수 변화 ${[...new Set(lits)].join('→')}`);
}
// 출발 뒤('출발!' 표시가 끝난 뒤) 일시정지: 가운데 문구가 나오고 경기 계산이 멈춤, 재개하면 다시 달림
{
  await E.waitTick(GO + 100);
  await E.page.keyboard.press('Escape');
  const a = await E.snap();
  await E.page.waitForTimeout(800);
  const b = await E.snap();
  await E.page.keyboard.press('Escape');
  await E.page.keyboard.down('KeyW');
  await E.page.waitForTimeout(600);
  await E.page.keyboard.up('KeyW');
  const c = await E.snap();
  check('출발 뒤 일시정지: 신호 상자 없음, 가운데 일시정지 문구 표시, 계산 정지', a.paused && !b.race.lightsShown && b.race.hudShown.pauseBox && b.race.tick === a.race.tick && b.drive.dist === a.drive.dist, `순번 ${a.race.tick}→${b.race.tick}`);
  check('출발 뒤 재개: 정상 주행', !c.paused && c.race.tick > b.race.tick && c.drive.dist > b.drive.dist + 1, `거리 ${b.drive.dist.toFixed(1)}→${c.drive.dist.toFixed(1)}m`);
}

// ---- 6. 신호 중 탭 숨김
const F = await open(PC, { init: [RECORDER] });
await F.waitLit(3);
await F.page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
});
const f0 = await F.snap();
await F.page.waitForTimeout(1200);
const f1 = await F.snap();
check('신호 중 탭 숨김: 숨긴 1.2초 동안 순번·불 그대로', f1.race.tick === f0.race.tick && f1.race.lights.lit === f0.race.lights.lit, `순번 ${f0.race.tick}`);
const backAt = Date.now();
await F.page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
});
await F.page.waitForTimeout(300);
const f2 = await F.snap();
const maxTicks = Math.ceil(((Date.now() - backAt) / 1000) * 60) + 3;
check('탭 복귀: 밀린 시간을 따라잡지 않음', f2.race.tick - f1.race.tick <= maxTicks, `${f2.race.tick - f1.race.tick}회 (상한 ${maxTicks})`);
await F.page.keyboard.down('KeyW');
await F.waitTick(GO + 30);
await F.page.keyboard.up('KeyW');
r = await F.rec();
({ firstMove } = judgeLock(r, '탭 숨김 후 복귀'));
{ const se = startExact(r); check('탭 복귀 뒤에도 361부터 출발', firstMove && firstMove.t > GO && se.ok, se.detail); }

// ---- 7. iPad: 신호 중 세로로 돌리기, 터치 가속
const G = await open({ ...devices['iPad Pro 11 landscape'] }, { init: [RECORDER] });
const cdp = await G.context.newCDPSession(G.page);
const tb = await G.page.locator('[data-control="throttle"]').boundingBox();
const T = { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2, id: 1 };
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [T] });
await G.waitLit(1);
await G.page.setViewportSize({ width: 834, height: 1194 });
await G.page.waitForTimeout(300);
const g0 = await G.snap();
await G.page.waitForTimeout(1000);
const g1 = await G.snap();
check('신호 중 세로 회전: 정지, 순번·불 그대로, 터치 해제', g0.portrait && g0.paused && g1.race.tick === g0.race.tick && g1.race.lights.lit === g0.race.lights.lit && g1.pointers === 0, `순번 ${g0.race.tick}, 불 ${g0.race.lights.lit}`);
await G.page.setViewportSize({ width: 1194, height: 834 });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); // 검사 도구 쪽 손가락도 뗀다
await G.page.waitForTimeout(300);
const g2 = await G.snap();
check('가로로 돌아와도 직접 재개 전까지 정지', g2.paused && g2.race.tick === g0.race.tick);
await G.page.locator('#pause').tap();
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [T] });
await G.waitTick(GO + 60);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
r = await G.rec();
({ firstMove } = judgeLock(r, 'iPad 회전 후 재개'));
s = await G.snap();
{ const se = startExact(r); check('iPad 터치 가속: 361부터 출발', firstMove && firstMove.t > GO && se.ok && s.drive.dist > 5, se.detail); }
if (process.env.SHOT) {
  const H = await open({ ...devices['iPad Pro 11 landscape'], deviceScaleFactor: 1 }, { init: [RECORDER] });
  await H.waitLit(3);
  await H.page.screenshot({ path: `${process.env.SHOT}/race-lights.png` });
}

// ---- 8. 30FPS 화면: 같은 계산 순번에서 출발, 같은 순번의 위치가 60FPS와 같다
const S30 = await open(PC, { init: [FPS30, RECORDER] });
await S30.page.keyboard.down('KeyW');
await S30.waitTick(GO + 90);
await S30.page.keyboard.up('KeyW');
const r30 = await S30.rec();
const r60 = await A.rec();
const fm30 = judgeLock(r30, '30FPS').firstMove;
const span = r30.filter((e) => e.t >= 100 && e.t <= 300);
const perFrame = (span[span.length - 1].t - span[0].t) / (span.length - 1);
check('30FPS 화면 흉내 확인: 화면 프레임당 계산 약 2회', perFrame > 1.7 && perFrame < 2.7, `프레임당 ${perFrame.toFixed(2)}회`);
{ const se = startExact(r30); check('30FPS 화면: 361부터 출발 (출발 뒤 관측 프레임의 진행 거리 = 화면 없는 계산)', fm30 && fm30.t > GO && se.ok, `${se.detail}, 처음 움직임을 본 순번 ${fm30 && fm30.t}`); }
const common = r30.filter((e) => e.t > GO && e.t <= GO + 55).map((e) => [e, r60.find((q) => q.t === e.t)]).filter(([, q]) => q);
check('30FPS와 60FPS: 출발 뒤 같은 순번의 위치·진행 거리가 같다 (가속 계속)', common.length >= 5 && common.every(([a, b]) => a.x === b.x && a.y === b.y && a.d === b.d), `비교 ${common.length}개 순번`);

// ---- 8b. 2-2b 경기 설정: 기본 1전·보통, 주소 &round=3&diff=hard 로 계수만 바뀐다
{
  const a = await A.snap();
  const want1 = racePaces({ round: 1, difficulty: 'normal' });
  check('[2-2b] 기본 주소: 1전·보통, AI 7대 계수 = 팀 등급 × 0.92 (플레이어는 계수 없음)',
    a.race.setup.round === 1 && a.race.setup.difficulty === 'normal' && JSON.stringify(a.race.paces) === JSON.stringify(want1)
    && a.race.cars.every((c) => (c.isPlayer ? c.pace === null && c.control === 'human' : c.control === 'ai' && c.pace === want1[c.id])),
    a.race.cars.map((c) => c.pace).join('/'));
  const Q = await open(PC, { query: '?round=3&diff=hard' });
  const q = await Q.snap();
  const want3 = racePaces({ round: 3, difficulty: 'hard' });
  check('[2-2b] ?round=3&diff=hard: 3전·어려움, 상위 1.03 · 중위 0.9991 · 하위 0.9682', q.race.setup.round === 3 && q.race.setup.difficulty === 'hard'
    && q.race.cars.filter((c) => !c.isPlayer).every((c) => c.pace === want3[c.id]) && JSON.stringify([1, 2, 3, 4, 5, 6, 7].map((n) => q.race.cars.find((c) => c.id === 'car-' + n).pace)) === '[1.03,1.03,0.9991,0.9991,0.9991,0.9682,0.9682]', // 출발 칸 순서는 시드마다 달라 차량 ID 로 비교
    q.race.cars.map((c) => c.pace).join('/'));
  const R = await open(PC, { query: '?round=99&diff=bad' });
  const rr = await R.snap();
  check('[2-2b] 잘못된 주소 값은 기본 1전·보통', rr.race.setup.round === 1 && rr.race.setup.difficulty === 'normal');
}

// ---- 9. 단독 주행 경로(?solo=1) 보존
const P = await open(PC, { query: '?solo=1' });
s = await P.snap();
check('?solo=1: 1단계 단독 주행 (경기·신호 없음, 결승선 20m 뒤 출발)', s.solo && s.race === null && !s.drive.locked);
await P.page.keyboard.down('KeyW');
await P.page.waitForTimeout(800);
await P.page.keyboard.up('KeyW');
s = await P.snap();
check('?solo=1: 신호 없이 바로 달린다', s.drive.dist > 3, `${s.drive.dist.toFixed(1)}m`);

const allBad = pages.flatMap((p) => p.bad), allErr = pages.flatMap((p) => p.errors);
check('콘솔 오류·요청 실패·외부 요청 0건', allBad.length === 0 && allErr.length === 0, [...allBad, ...allErr].slice(0, 3).join(' / '));

await browser.close();
server.close();
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
