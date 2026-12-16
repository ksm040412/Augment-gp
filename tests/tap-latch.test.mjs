// 짧은 조향 탭 보존 (v0.2.47, js/sim/tap-latch.js): 화면 프레임이 느려 두 계산 사이에 누르고 뗀 조향을 다음 계산 한 번에만 싣는다 (화면 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTapLatch } from '../js/sim/tap-latch.js';
import { buildTrack } from '../js/sim/track.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { createRaceLoop } from '../js/sim/race-loop.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const STEP = 1000 / 60;

test('[v0.2.47] 규칙: 두 계산 사이에 누르고 뗀 탭은 다음 계산 한 번에만, 그 뒤는 0', () => {
  const t = createTapLatch();
  t.set(-1, true); t.set(0, false);
  assert.equal(t.take(0), -1);
  assert.equal(t.take(0), 0, '한 번만');
  assert.equal(t.used, 1);
});

test('[v0.2.47] 규칙: 계산에 이미 실린 탭·길게 누르기는 뗀 뒤 더 싣지 않음', () => {
  const t = createTapLatch();
  t.set(1, true);
  assert.equal(t.take(1), 1);
  assert.equal(t.take(1), 1);
  t.set(0, false);
  assert.equal(t.take(0), 0);
  assert.equal(t.used, 0);
});

test('[v0.2.47] 규칙: 왼쪽·오른쪽 동시(합 0)·취소·초기화는 싣지 않음, 가속·제동은 다루지 않음', () => {
  const t = createTapLatch();
  t.set(-1, true); t.set(0, true); t.set(0, false); // 왼쪽 → 오른쪽 겹침 → 둘 다 뗌 (계산 없이)
  assert.equal(t.take(0), 0, '반대 동시 입력');
  t.set(-1, true); t.set(0, true); t.set(1, true); t.set(0, false); // 왼쪽+오른쪽 → 왼쪽 먼저 뗌(잠깐 오른쪽만) → 오른쪽 뗌
  assert.equal(t.take(0), 0, '먼저 뗀 쪽 때문에 잠깐 남은 한쪽은 탭이 아님');
  t.set(1, true); t.set(0, false); // 다음 계산 뒤에는 다시 탭을 기억
  assert.equal(t.take(0), 1);
  t.set(-1, true); t.clear(); t.set(0, false); // 취소(pointercancel 등)
  assert.equal(t.take(0), 0, '취소');
  t.set(1, true); t.set(0, false); t.clear(); // 정지·재개 초기화
  assert.equal(t.take(0), 0, '초기화');
  t.set(1, true); t.set(-1, true); t.set(0, false); // 마지막으로 눌린 방향
  assert.equal(t.take(0), -1);
  assert.doesNotMatch(read('js/sim/tap-latch.js'), /throttle|brake|document|window|Date\.now|Math\.random|performance/);
});

test('[v0.2.47] 3D 단독 주행 고리: 프레임 사이 탭이 다음 계산 한 번에 실리고, 계속 누르면 그대로', () => {
  const d = createDriveLoop(track);
  let now = 0;
  d.frame(now, true);
  d.setInput({ steer: -1, steerHeld: true }); d.setInput({ steer: 0 }); // 프레임 사이 짧은 탭
  now += STEP; d.frame(now, true);
  assert.equal(d.lastFrame.steer, -1, '다음 계산에 실림');
  now += STEP; d.frame(now, true);
  assert.equal(d.lastFrame.steer, 0, '한 번만');
  assert.equal(d.tapUsed, 1);
  // 한 프레임에 계산 여러 번(느린 프레임): 첫 계산에만
  d.setInput({ steer: 1, steerHeld: true }); d.setInput({ steer: 0 });
  const steers = [];
  for (let i = 0; i < 6; i++) { now += STEP; d.frame(now, true); steers.push(d.lastFrame.steer); }
  assert.deepEqual(steers, [1, 0, 0, 0, 0, 0]);
  // 길게 누르기
  d.setInput({ steer: 1, steerHeld: true });
  for (let i = 0; i < 3; i++) { now += STEP; d.frame(now, true); assert.equal(d.lastFrame.steer, 1); }
  d.setInput({ steer: 0 });
  now += STEP; d.frame(now, true);
  assert.equal(d.lastFrame.steer, 0, '뗀 뒤 더 싣지 않음');
  // 정지 중 탭 → 재개 초기화(clearTap) 뒤 실리지 않음
  d.setInput({ steer: -1, steerHeld: true }); d.setInput({ steer: 0 });
  now += STEP; d.frame(now, false);
  d.clearTap();
  now += STEP; d.frame(now, true);
  assert.equal(d.lastFrame.steer, 0);
  assert.equal(d.tapUsed, 2);
});

test('[v0.2.47] 3D 경기 고리도 같다 (사람 차 입력 프레임)', () => {
  const L = createRaceLoop(track, {});
  let now = 0;
  L.frame(now, true);
  L.setInput({ steer: 1, steerHeld: true }); L.setInput({ steer: 0 });
  now += STEP; L.frame(now, true);
  assert.equal(L.lastFrame.steer, 1);
  now += STEP; L.frame(now, true);
  assert.equal(L.lastFrame.steer, 0);
  assert.equal(L.tapUsed, 1);
});

test('[v0.2.47] 탭이 없으면 고리 계산은 이전과 같다 (같은 입력 순서 → 같은 차 상태)', () => {
  // 입력이 계산 사이에 바뀌지 않는 재생(playInputs)과 setInput 을 계산마다 넣는 경우가 같은 결과
  const seq = Array.from({ length: 240 }, (_, i) => ({ steer: i % 40 < 20 ? 1 : -1, throttle: 1, brake: 0 }));
  const a = createDriveLoop(track), b = createDriveLoop(track);
  let now = 0;
  a.playInputs(seq); a.frame(now, true); b.frame(now, true);
  for (const f of seq) { now += STEP; a.frame(now, true); b.setInput({ ...f, steerHeld: f.steer !== 0 }); b.frame(now, true); }
  assert.deepEqual({ x: b.session.car.x, y: b.session.car.y, h: b.session.car.heading }, { x: a.session.car.x, y: a.session.car.y, h: a.session.car.heading });
  assert.equal(b.tapUsed, 0);
});

test('[v0.2.47] 화면 연결: 2D·3D 가 조향 눌림(steerHeld)을 넘기고, 초기화·취소에서 탭 기억을 지운다', () => {
  const v = read('js/ui/view3d.js'), m = read('js/main.js');
  assert.match(v, /drive\.setInput\(\{ \.\.\.input, steerHeld: /);
  assert.match(v, /drive\.clearPending\(\);\s*drive\.clearTap\(\);/);
  assert.match(v, /ev\.type === 'cancel' \|\| ev\.type === 'sync'\) drive\.clearTap\(\)/);
  assert.match(m, /tap\.set\(input\.steer, /);
  assert.match(m, /pendingRecover = false;\s*tap\.clear\(\);/);
  assert.match(m, /ev\.type === 'cancel' \|\| ev\.type === 'sync'\) tap\.clear\(\)/);
  assert.match(m, /steer: tap\.take\(input\.steer\)/);
});
