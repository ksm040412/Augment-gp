// Codex 2-1b 지적 보완: 출발 잠금 중 recover(session) 를 직접 불러도 차가 움직이거나 복구 횟수가 늘면 안 된다.
// (화면 쪽 경로는 이미 막혀 있었고, 함수 자체에도 잠금 확인을 넣었다.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createSession, stepSession, recover } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, goTickOf, PLAYER_ID } from '../js/sim/race.js';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const GO = goTickOf();
const snap = (s) => JSON.stringify({
  x: s.car.x, y: s.car.y, heading: s.car.heading, vx: s.car.vx, vy: s.car.vy, steer: s.car.steer,
  dist: s.dist, s: s.s, index: s.index, nextCp: s.nextCp, lastCp: s.lastCp, anchorS: s.anchorS,
  lap: s.lap, lapTimes: s.lapTimes, recoveries: s.recoveries, stuck: s.stuck,
});

test('[2-1b 보완] 출발 잠금 중 recover 직접 호출 → 위치·속도·거리·체크포인트·랩·복구 횟수 그대로', () => {
  const r = createRace(track);
  for (let i = 0; i < 100; i++) stepRace(r); // 신호등 켜지는 중
  for (const c of r.cars) {
    const s = c.session;
    assert.equal(s.locked, true, `${c.id} 잠금`);
    const before = snap(s);
    assert.equal(recover(s), undefined, '반환값 형식 유지');
    recover(s); recover(s);
    assert.equal(snap(s), before, `${c.id} 바뀐 것 없음`);
    assert.equal(s.recoveries, 0);
  }
});

test('[2-1b 보완] 출발 전 아직 한 번도 안 굴린 경기(tick 0)에서도 막힌다', () => {
  const r = createRace(track);
  const s = r.byId[PLAYER_ID].session;
  assert.equal(s.locked, true);
  const before = snap(s);
  recover(s);
  assert.equal(snap(s), before);
});

test('[2-1b 보완] 출발 뒤에는 recover 직접 호출이 정상 동작한다', () => {
  const r = createRace(track);
  while (r.tick <= GO + 5) stepRace(r);
  const s = r.byId[PLAYER_ID].session;
  assert.equal(s.locked, false);
  s.car.x += 3; s.car.y += 3; s.car.vx = 10; // 옆으로 밀려나 굴러가는 상태로 만든다
  recover(s);
  assert.equal(s.recoveries, 1);
  assert.equal(s.car.vx, 0);
  assert.equal(s.car.vy, 0);
});

test('[2-1b 보완] 출발 뒤 입력 프레임 recover=1 로도 정상 복구', () => {
  const r = createRace(track);
  while (r.tick <= GO + 5) stepRace(r);
  const s = r.byId[PLAYER_ID].session;
  const f = makeInputFrame({ carId: PLAYER_ID, tick: s.tick + 1, seq: 999, steer: 0, throttle: 0, brake: 0, recover: 1 });
  stepSession(s, f);
  assert.equal(s.recoveries, 1);
});

test('[2-1b 보완] 단독 주행(잠금 없음) 복구는 그대로 동작', () => {
  const s = createSession(track);
  assert.ok(!s.locked);
  let seq = 0;
  for (let t = 1; t <= 120; t++) stepSession(s, makeInputFrame({ carId: s.carId, tick: t, seq: ++seq, steer: 0, throttle: 1, brake: 0, recover: 0 }));
  const distBefore = s.dist;
  recover(s);
  assert.equal(s.recoveries, 1);
  assert.equal(s.car.vx, 0);
  assert.ok(s.dist <= distBefore + 1e-9, '복구로 앞으로 가지 않음');
});
