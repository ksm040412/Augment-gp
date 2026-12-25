// 2단계 2-2c 3D 실제 경기 연결 (화면 없이 실행). 3D 화면이 쓰는 8대 경기 고리(race-loop.js)가
// 2D 경기와 같은 계산(race.js·ai.js·팀 계수)을 쓰는지, 그리기용 자세·HUD 글자·파일 규칙을 검사한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { createRace, stepRace, setDriver, lightsAt, raceStandings, goTickOf, PLAYER_ID, RIVAL_IDS } from '../js/sim/race.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { carAhead } from '../js/sim/contact.js';
import { aiPace, TIER_PACE, DIFFICULTY_PACE } from '../js/sim/teams.js';
import { parseRaceSetup, racePaces } from '../js/ui/race-setup.js';
import { dashState, raceLabels, lightsState } from '../js/ui/hud3d.js';
import { headline } from '../js/render/drive-hud.js';
import { lerpPose } from '../js/render/3d/tcam.js';
import { LIVERIES, RIVAL_LIVERIES } from '../js/render/3d/car-livery.js';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const GO = goTickOf();
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const PACES = racePaces({ round: 1, difficulty: 'normal' });
const STEP = 1000 / 60;
// 플레이어 입력 기록 (출발 뒤 가속 + 약한 조향 + 복구 1회)
const SCRIPT = Array.from({ length: GO + 400 }, (_, i) => ({ steer: i > GO + 200 ? 0.2 : 0, throttle: i > GO - 5 ? 1 : 0, brake: 0, recover: i === GO + 300 ? 1 : 0 }));

// 같은 경기를 2D 화면(main.js)과 같은 방법으로 직접 계산: 사람 운전자 + AI 7대(계수) + stepRace
function directRace(inputs) {
  const r = createRace(track);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h, { log: false });
  for (const c of r.cars) if (!c.isPlayer) setDriver(r, c.id, createAiDriver(c.id, track, { pace: PACES[c.id] }), { log: false });
  const trace = [];
  for (const f of inputs) {
    h.setInput({ steer: f.steer, throttle: f.throttle, brake: f.brake, recover: f.recover });
    stepRace(r);
    trace.push(r.cars.map((c) => `${c.session.car.x},${c.session.car.y},${c.session.car.heading},${c.session.dist},${c.session.lap}`).join('|'));
  }
  return { r, trace };
}

test('[2-2c] 3D 경기 고리 = 2D 경기와 같은 계산: 사람 입력 재생 + AI 7대(1전·보통 계수), 위치·방향·진행 거리·랩이 비트까지 같다 (60·30·120FPS)', () => {
  const want = directRace(SCRIPT);
  for (const ms of [STEP, 2 * STEP, STEP / 2]) {
    const L = createRaceLoop(track, { paces: PACES });
    L.playInputs(SCRIPT);
    const got = [];
    let now = 0;
    while (L.scriptLeft > 0) {
      now += ms;
      const before = L.race.tick;
      L.frame(now, true);
      // 한 프레임에 여러 계산이 돌 수 있으므로, 마지막 계산 상태만 같은 순번 값과 비교한다
      if (L.race.tick !== before) got.push([L.race.tick, L.race.cars.map((c) => `${c.session.car.x},${c.session.car.y},${c.session.car.heading},${c.session.dist},${c.session.lap}`).join('|')]);
    }
    assert.equal(L.race.tick, SCRIPT.length, `${ms}ms`);
    for (const [t, line] of got) assert.equal(line, want.trace[t - 1], `${ms}ms 순번 ${t}`);
    assert.equal(L.session.recoveries, 1, '플레이어 복구 1회 (입력대로)');
    assert.deepEqual(L.race.cars.map((c) => c.driver.type), ['ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'human']);
    assert.deepEqual(L.race.cars.filter((c) => !c.isPlayer).map((c) => c.driver.pace), RIVAL_IDS.map((id) => PACES[id]));
  }
});

test('[2-2c] 그리기용 자세: 8대 모두 마지막 두 계산 자세(prev·cur), 복구한 계산은 prev = cur, 멈추면 prev = cur, 다른 차 목록은 7대(출발 칸 순서)', () => {
  const L = createRaceLoop(track, { paces: PACES });
  assert.deepEqual(L.others().map((o) => o.id), [...RIVAL_IDS]);
  assert.ok(!L.others().some((o) => o.id === PLAYER_ID));
  L.playInputs(SCRIPT, { stopAtEnd: true });
  let now = 0, last = null;
  while (L.scriptLeft > 0) {
    now += STEP;
    L.frame(now, true);
    const cur = new Map(L.race.cars.map((c) => [c.id, { x: c.session.car.x, y: c.session.car.y, heading: c.session.car.heading }]));
    const all = [{ id: PLAYER_ID, ...L.poses() }, ...L.others()];
    for (const o of all) assert.deepEqual(o.cur, cur.get(o.id), `${o.id} cur = 지금 물리`);
    if (last && L.race.tick === last.tick + 1) {
      for (const o of all) {
        const recovered = o.id === PLAYER_ID && L.session.recoveries !== last.rec;
        assert.deepEqual(o.prev, recovered ? o.cur : last.cur.get(o.id), `${o.id} 순번 ${L.race.tick} prev`);
      }
    }
    last = { tick: L.race.tick, cur, rec: L.session.recoveries };
  }
  // 멈춤(정지·세로 화면): 8대 모두 prev = cur (뒤로 튀지 않게)
  L.frame(now + STEP, false);
  for (const o of [L.poses(), ...L.others()]) assert.deepEqual(o.prev, o.cur);
  // 그린 자세 = lerpPose(prev, cur, alpha) 는 두 계산 자세 사이 (예측 없음)
  const L2 = createRaceLoop(track, { paces: PACES });
  L2.setInput({ throttle: 1 });
  let t = 0;
  for (let i = 0; i < GO + 120; i++) { t += STEP * 0.75; L2.frame(t, true); }
  const a = L2.poses().alpha;
  assert.ok(a > 0 && a < 1, `alpha ${a}`);
  for (const o of L2.others()) {
    const p = lerpPose(o.prev, o.cur, a);
    assert.ok(Math.hypot(p.x - o.prev.x, p.y - o.prev.y) <= Math.hypot(o.cur.x - o.prev.x, o.cur.y - o.prev.y) + 1e-9);
  }
});

test('[2-2c] 출발 신호: 1~360번 계산은 8대 모두 잠금(플레이어 가속도 무시), 361번부터 출발, 잠금 중 복구 요청은 받지 않는다', () => {
  const L = createRaceLoop(track, { paces: PACES });
  L.setInput({ throttle: 1 });
  let now = 0;
  const start = L.race.cars.map((c) => [c.session.car.x, c.session.car.y]);
  while (L.race.tick < GO) {
    now += STEP; L.frame(now, true);
    // 360번 계산이 끝나면 다음 계산(361)은 잠금이 풀려 있어 복구를 받는다 → 그 전까지만 거부 확인
    if (L.race.tick < GO) assert.equal(L.requestRecover(), false, `순번 ${L.race.tick}`);
    const info = L.raceInfo();
    assert.deepEqual(info.lights, lightsAt(L.race));
  }
  assert.deepEqual(L.race.cars.map((c) => [c.session.car.x, c.session.car.y]), start, '신호 중 8대 정지');
  assert.equal(L.raceInfo().lights.phase, 'go');
  now += STEP; L.frame(now, true);
  assert.equal(L.race.tick, GO + 1);
  assert.ok(L.race.cars.every((c) => c.session.dist > 0), '361번 계산에서 8대 모두 움직임');
  assert.equal(L.requestRecover(), true);
  L.clearPending();
});

test('[2-2c] 경기 정보(raceInfo)는 경기 계산의 순위·신호·완주를 그대로 읽는다 (읽기 전용)', () => {
  const L = createRaceLoop(track, { paces: PACES });
  L.setInput({ throttle: 1 });
  let now = 0;
  for (let i = 0; i < GO + 600; i++) { now += STEP; L.frame(now, true); }
  const before = JSON.stringify(L.race.cars.map((c) => c.session.car));
  const info = L.raceInfo();
  assert.equal(JSON.stringify(L.race.cars.map((c) => c.session.car)), before);
  assert.deepEqual(info.standings, raceStandings(L.race));
  assert.equal(info.position, raceStandings(L.race).find((r) => r.id === PLAYER_ID).position);
  assert.equal(info.slot, 8);
  assert.equal(info.laps, 10);
  assert.equal(info.cars, 8);
  assert.throws(() => createRaceLoop(track, { carId: 'car-3' }), /플레이어/);
});

// 2-3b-2b: 전 차량 계수 1이면 8위 유지, 팀 계수에서는 7번 차와 나란히 달리다 7위로 완주한다.
function checkFinish(paces, expected) {
  const L = createRaceLoop(track, { paces });
  const pilot = createAiDriver(PLAYER_ID, track); // 검사용: 사람 입력 자리에 AI 판단값을 넣는다 (계수 1, 앞차 감속 포함)
  let now = 0;
  while (L.race.finishOrder.length < 8 && L.race.tick < GO + 60 * 60 * 8) {
    const f = pilot.next({ tick: L.race.tick + 1, state: L.view(), lead: carAhead(L.race, L.race.byId[PLAYER_ID]) });
    L.setInput({ steer: f.steer, throttle: f.throttle, brake: f.brake });
    now += STEP; L.frame(now, true);
  }
  const info = L.raceInfo();
  assert.equal(info.finishOrder.length, 8);
  assert.equal(L.race.finishOrder.indexOf(PLAYER_ID) + 1, expected);
  assert.deepEqual(info.finishOrder, L.race.finishOrder);
  assert.ok(info.finished && info.position === expected);
  assert.ok(L.race.cars.every(c => c.contact.count === 0 && c.spin.count === 0));
  assert.ok(L.race.cars.every((c) => c.session.recoveries === 0));
  const d = dashState(L.view(), { race: info });
  assert.equal(d.pos, `완주 ${expected}위`);
  assert.equal(d.lap, '10랩');
}

test('[2-2c] 8대 경기 고리로 10랩: 플레이어 자리를 AI 입력으로 몰면 8대 모두 완주, 완주 순서·HUD 완주 글자', () => {
  checkFinish(PACES, 7);
});

test('[2-2c] 같은 계수에서는 앞차를 따라 8위, 완주 순서·HUD 완주 글자', () => {
  checkFinish(Object.fromEntries(RIVAL_IDS.map(id => [id, 1])), 8);
});

test('[2-2c] 계기판 경기 칸: 신호 중 \'N번 칸·출발 대기\', 주행 \'N위/8·랩 L/10\', 완주 \'완주 N위·10랩\' (2D 첫 줄과 같은 숫자), 단독 주행은 그대로', () => {
  const base = { tick: 0, laps: 10, cars: 8, slot: 8, position: 8, finished: false, finishTime: null, finishOrder: [], standings: [] };
  const v0 = { speed: 0, forward: 0, lap: 0, started: false };
  assert.deepEqual(raceLabels(v0, { ...base, lights: { phase: 'lights', lit: 3 } }), { pos: '8번 칸', lap: '출발 대기' });
  assert.deepEqual(raceLabels(v0, { ...base, lights: { phase: 'grid', lit: 0 } }), { pos: '8번 칸', lap: '출발 대기' });
  assert.deepEqual(raceLabels(v0, { ...base, lights: { phase: 'go', lit: 0 } }), { pos: '8위/8', lap: '랩 1/10' });
  assert.deepEqual(raceLabels({ ...v0, lap: 3, started: true }, { ...base, position: 2, lights: { phase: 'go', lit: 0 } }), { pos: '2위/8', lap: '랩 4/10' });
  assert.deepEqual(raceLabels({ ...v0, lap: 12 }, { ...base, position: 5, lights: { phase: 'go', lit: 0 } }), { pos: '5위/8', lap: '랩 10/10' });
  assert.deepEqual(raceLabels({ ...v0, lap: 10 }, { ...base, position: 3, finished: true, lights: { phase: 'go', lit: 0 } }), { pos: '완주 3위', lap: '10랩' });
  // 2D 첫 줄(headline)과 같은 순위·랩 숫자
  const h = headline({ lap: 3, started: true, race: { finished: false, waiting: false, position: 2, cars: 8, laps: 10, slot: 8 } });
  assert.equal(h, '2위/8 · 랩 4/10');
  // 단독 주행: pos 칸 없음, 기존 글자 그대로
  assert.deepEqual(Object.keys(dashState(v0)).sort(), ['auto', 'lap', 'paused', 'rev', 'speed']);
  assert.equal(dashState(v0).lap, '결승선 전');
  // 출발 신호 칸
  assert.deepEqual(lightsState(null), { shown: false, lit: 0 });
  assert.deepEqual(lightsState({ lights: { phase: 'grid', lit: 0 } }), { shown: true, lit: 0 });
  assert.deepEqual(lightsState({ lights: { phase: 'lights', lit: 4 } }), { shown: true, lit: 4 });
  assert.deepEqual(lightsState({ lights: { phase: 'go', lit: 0 } }), { shown: false, lit: 0 });
});

test('[2-2c 보완 P3] aiPace: 등급·난이도는 표의 자체 이름만 받는다 (constructor·toString 등 상속 이름은 NaN 대신 오류)', () => {
  for (const tier of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 1, null, undefined]) assert.throws(() => aiPace(tier, 1, 'normal'), /팀 등급/, String(tier));
  for (const d of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 0, null]) assert.throws(() => aiPace('top', 1, d), /난이도/, String(d));
  for (const tier of Object.keys(TIER_PACE)) for (const d of Object.keys(DIFFICULTY_PACE)) assert.ok(Number.isFinite(aiPace(tier, 1, d)));
  assert.deepEqual(parseRaceSetup(new URLSearchParams('diff=constructor')), { round: 1, difficulty: 'normal' });
});

test('[2-2c] 임시 경쟁 차 색: 7대 서로 다르고 플레이어 청록과 다르다, 차량 ID 는 경쟁 차량과 같다, 몸체·미러 외 칸은 플레이어와 같다', () => {
  assert.deepEqual(Object.keys(RIVAL_LIVERIES), [...RIVAL_IDS]);
  const bodies = Object.values(RIVAL_LIVERIES).map((l) => l.slots.body.toUpperCase());
  assert.equal(new Set(bodies).size, 7);
  assert.ok(!bodies.includes(LIVERIES.teal.slots.body.toUpperCase()));
  for (const l of Object.values(RIVAL_LIVERIES)) {
    assert.deepEqual(Object.keys(l.slots).sort(), Object.keys(LIVERIES.teal.slots).sort());
    for (const k of ['nose', 'carbon', 'tire']) assert.equal(l.slots[k], LIVERIES.teal.slots[k]);
    assert.doesNotMatch(l.name, /F1|Formula/i);
  }
});

test('[2-2c] 파일 규칙: race-loop 는 sim 안 순수 계산, 장면은 경기 계산을 모르고 받은 자세만 그림, 3D 경기 모드는 모형 차를 쓰지 않음, 단독 주행 경로 유지', () => {
  const rl = read('js/sim/race-loop.js');
  const code = rl.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random|Date\.now|performance|window|document|requestAnimationFrame|THREE/);
  assert.doesNotMatch(rl, /결승선 전|출발 대기|hud3d|view3d|mock|perf3d/);
  assert.deepEqual([...new Set([...rl.matchAll(/from '([^']+)'/g)].map((m) => m[1]))].sort(), ['./ai.js', './augment.js', './clock.js', './drivers.js', './lap-checkpoint.js', './opponent-augments.js', './race-format.js', './race-selection.js', './race.js', './session.js', './start-reaction.js', './tap-latch.js'] /* 순수 사람·AI 선택, v0.2.47 짧은 조향 탭 보존, 출발 반응·랩 이어하기(아래에서 순수인지 함께 검사) */);
  for (const f of ['start-reaction', 'lap-checkpoint']) assert.doesNotMatch(read(`js/sim/${f}.js`).replace(/\/\/.*$/gm, ''), /Math\.random|Date\.now|performance\.now|window|document|localStorage|requestAnimationFrame|THREE|ui\/|render\//, f);
  const scene = read('js/render/3d/harbor-scene.js');
  assert.doesNotMatch(scene, /race-loop|race\.js|stepRace|createAiDriver|raceStandings/);
  assert.match(scene, /if \(rivals && Array\.isArray\(mock\) && mock\.length\) throw/);
  const v = read('js/ui/view3d.js');
  assert.match(v, /const RACE = SCENE === 'harbor' && PARAMS\.get\('race'\) === '1'/);
  assert.match(v, /const MOCK_COUNT = RACE \? 1 : PERF\.mock;/);
  assert.match(v, /const RACE_PACES = RACE \? racePaces\(RACE_SETUP\) : null;/); // 2D 와 같은 계수 함수 (계수 변경 없음)
  assert.match(v.replace(/\/\/.*$/gm, '').replace(/\s+/g, ' '), /rivals: RACE \? \{ ids: drive\.others\(\)\.map\(\(o\) => o\.id\), poses: \(\) => \{ const a = drive\.poses\(\)\.alpha; mapRivalPoses = drive\.others\(\)\.map\(\(o\) => \(\{ id: o\.id, \.\.\.lerpPose\(o\.prev, o\.cur, a\)(, steer: lerpSteer\(o\.prevSteer, o\.curSteer, a\), roll: lerpRoll\(o\.prevRoll, o\.curRoll, a\))?(, ghost: !!o\.ghost)? \}\)\); return mapRivalPoses; \} \} : null/); // 2-2d: 같은 alpha 로 조향·굴림도 보간, 2-3a: 고스트 표시
  // 단독 주행 고리는 그대로 (경기 계산을 읽지 않음)
  assert.doesNotMatch(read('js/sim/drive-loop.js').replace(/\/\/.*$/gm, ''), /race|ai\.js/); // 주석 속 파일 이름은 빼고 코드만
  const D = createDriveLoop(track);
  assert.equal(D.race, undefined);
  assert.equal(D.session.locked, false);
});
