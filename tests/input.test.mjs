import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPointerTracker } from '../js/input/pointer-tracker.js';
import { createKeyState } from '../js/input/key-state.js';
import { combineInputs } from '../js/input/combine.js';
import { makeInputFrame, makeHoldFrame, sameValues } from '../js/sim/input-frame.js';
import { createFixedClock } from '../js/sim/clock.js';
import { createTouchTest } from '../js/ui/touch-test.js';

test('왼손 조향 + 오른손 가속을 동시에 누른 뒤 가속만 떼면 조향은 유지된다', () => {
  const t = createPointerTracker();
  t.down(1, 'left');
  t.down(2, 'throttle');
  assert.deepEqual(combineInputs(t.pressed()), { steer: -1, throttle: 1, brake: 0 });
  t.up(2);
  assert.deepEqual(combineInputs(t.pressed()), { steer: -1, throttle: 0, brake: 0 });
  t.up(1);
  assert.deepEqual(combineInputs(t.pressed()), { steer: 0, throttle: 0, brake: 0 });
});

test('반대로 조향만 떼면 가속은 유지된다', () => {
  const t = createPointerTracker();
  t.down(7, 'right');
  t.down(8, 'throttle');
  t.up(7);
  assert.deepEqual(combineInputs(t.pressed()), { steer: 0, throttle: 1, brake: 0 });
});

test('같은 버튼을 두 손가락으로 누르면 둘 다 떼야 풀린다', () => {
  const t = createPointerTracker();
  t.down(1, 'throttle');
  t.down(2, 'throttle');
  t.up(1);
  assert.equal(combineInputs(t.pressed()).throttle, 1);
  t.up(2);
  assert.equal(combineInputs(t.pressed()).throttle, 0);
});

test('모르는 버튼 이름과 모르는 손가락은 무시한다', () => {
  const t = createPointerTracker();
  assert.equal(t.down(1, 'drs'), false);
  assert.equal(t.up(99), false);
  assert.equal(t.count(), 0);
});

test('clearAll 은 모든 눌림을 비운다 (탭 이탈·회전·취소)', () => {
  const t = createPointerTracker();
  const k = createKeyState();
  t.down(1, 'left'); k.keyDown('KeyW');
  t.clearAll(); k.clearAll();
  assert.deepEqual(combineInputs(t.pressed(), k.pressed()), { steer: 0, throttle: 0, brake: 0 });
});

test('키보드: A와 ←를 함께 누르면 둘 다 떼야 조향이 풀린다', () => {
  const k = createKeyState();
  k.keyDown('KeyA'); k.keyDown('ArrowLeft'); k.keyDown('KeyW');
  k.keyUp('KeyA');
  assert.deepEqual(combineInputs(k.pressed()), { steer: -1, throttle: 1, brake: 0 });
  k.keyUp('ArrowLeft');
  assert.equal(combineInputs(k.pressed()).steer, 0);
  assert.equal(k.keyDown('Space'), false, 'DRS 키(Space)는 v1.3에서 없음');
});

test('좌우를 함께 누르면 조향 0, 가속·제동은 둘 다 그대로 넘긴다', () => {
  assert.deepEqual(combineInputs(new Set(['left', 'right', 'throttle', 'brake'])), { steer: 0, throttle: 1, brake: 1 });
});

test('터치와 키보드는 같은 값으로 합쳐진다', () => {
  const t = createPointerTracker();
  const k = createKeyState();
  t.down(1, 'left');
  k.keyDown('KeyW');
  assert.deepEqual(combineInputs(t.pressed(), k.pressed()), { steer: -1, throttle: 1, brake: 0 });
});

test('입력 프레임은 범위를 벗어난 값과 NaN을 고친다', () => {
  const f = makeInputFrame({ carId: 'car-0', tick: 5, seq: 9, steer: -3, throttle: 2, brake: NaN });
  assert.deepEqual({ ...f }, { kind: 'set', carId: 'car-0', tick: 5, seq: 9, steer: -1, throttle: 1, brake: 0 });
  assert.ok(Object.isFrozen(f));
  assert.equal(makeHoldFrame({ carId: 'car-0', tick: 6, seq: 10 }).kind, 'hold');
  assert.ok(sameValues(f, makeInputFrame({ carId: 'x', tick: 0, seq: 0, steer: -1, throttle: 1, brake: 0 })));
});

test('고정 시계: 60Hz, 1초면 60회', () => {
  const c = createFixedClock({ hz: 60 });
  let total = 0;
  for (let i = 0; i < 60; i++) total += c.advance(1000 / 60);
  assert.ok(total === 60 || total === 59, `계산 횟수 ${total}`);
  assert.equal(c.tick, total);
});

test('고정 시계: 숨긴 탭에서 10초 뒤 돌아와도 최대 5회만 계산한다', () => {
  const c = createFixedClock({ hz: 60, maxSteps: 5 });
  assert.equal(c.advance(10_000), 5);
  assert.equal(c.advance(1000 / 60 - 0.001), 0, '밀린 시간은 버린다');
  assert.equal(c.advance(0), 0);
  assert.equal(c.advance(-5), 0);
});

test('멀티터치 확인 순서: 동시 누름 → 한쪽 떼기 → 모두 떼기', () => {
  const s = createTouchTest();
  assert.equal(s.update({ steer: -1, throttle: 0 }), 0);
  assert.equal(s.update({ steer: -1, throttle: 1 }), 1);
  assert.equal(s.update({ steer: -1, throttle: 0 }), 2);
  assert.equal(s.released, '가속');
  assert.equal(s.update({ steer: 0, throttle: 0 }), 3);
  assert.ok(s.done);
  s.reset();
  s.update({ steer: 1, throttle: 1 });
  s.update({ steer: 0, throttle: 1 });
  assert.equal(s.released, '조향');
});

test('멀티터치 확인: 두 손을 동시에 떼면 처음부터 다시', () => {
  const s = createTouchTest();
  s.update({ steer: -1, throttle: 1 });
  assert.equal(s.update({ steer: 0, throttle: 0 }), 0);
});
