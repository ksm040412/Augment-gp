import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPointerTracker } from '../js/input/pointer-tracker.js';
import { createKeyState } from '../js/input/key-state.js';
import { combineInputs } from '../js/input/combine.js';
import { makeInputFrame, makeHoldFrame, sameValues } from '../js/sim/input-frame.js';
import { createFixedClock, createFrameTimer } from '../js/sim/clock.js';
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
  assert.deepEqual({ ...f }, { kind: 'set', carId: 'car-0', tick: 5, seq: 9, steer: -1, throttle: 1, brake: 0, recover: 0 });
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

// --- 문제 1: 멀티터치 검사 오판정 (Codex 0단계 검토)
const T = (type, pointerId, control, pointerType = 'touch') => ({ type, pointerId, pointerType, control });

test('멀티터치 검사: 실제 터치 2개로 동시 누름 → 가속만 떼기 → 조향 떼기 = 통과', () => {
  const s = createTouchTest();
  s.handle(T('down', 1, 'left'));
  assert.equal(s.step, 0, '한 손가락만으로는 시작하지 않음');
  s.handle(T('down', 2, 'throttle'));
  assert.equal(s.step, 1);
  s.handle(T('up', 2, 'throttle'));
  assert.equal(s.step, 2);
  assert.equal(s.released, '가속');
  s.handle(T('up', 1, 'left'));
  assert.ok(s.done);
});

test('멀티터치 검사: 조향을 먼저 떼도 통과 (▶ 사용)', () => {
  const s = createTouchTest();
  s.handle(T('down', 5, 'right'));
  s.handle(T('down', 6, 'throttle'));
  s.handle(T('up', 5, 'right'));
  assert.equal(s.released, '조향');
  s.handle(T('up', 6, 'throttle'));
  assert.ok(s.done);
});

test('멀티터치 검사: 마우스·펜 포인터로는 진행되지 않음', () => {
  const s = createTouchTest();
  s.handle(T('down', 1, 'left', 'mouse'));
  s.handle(T('down', 2, 'throttle', 'pen'));
  assert.equal(s.step, 0);
  s.handle(T('down', 3, 'left'));
  s.handle(T('down', 4, 'throttle', 'mouse'));
  assert.equal(s.step, 0, '터치 1개 + 마우스 1개도 안 됨');
});

test('멀티터치 검사: 같은 손가락 하나로는 조향·가속을 동시에 채울 수 없음', () => {
  const s = createTouchTest();
  s.handle(T('down', 1, 'left'));
  s.handle(T('down', 1, 'throttle')); // 같은 pointerId 재사용
  assert.equal(s.step, 0);
});

test('멀티터치 검사: pointercancel 로는 통과하지 않고 처음부터 다시', () => {
  const s = createTouchTest();
  s.handle(T('down', 1, 'left'));
  s.handle(T('down', 2, 'throttle'));
  s.handle(T('cancel', 2, 'throttle'));
  assert.equal(s.step, 0);
  s.handle(T('cancel', 1, 'left'));
  assert.equal(s.step, 0);
  assert.equal(s.done, false);
});

test('멀티터치 검사: 2단계에서 남은 손가락이 취소되면 처음부터', () => {
  const s = createTouchTest();
  s.handle(T('down', 1, 'left'));
  s.handle(T('down', 2, 'throttle'));
  s.handle(T('up', 2, 'throttle'));
  s.handle(T('cancel', 1, 'left'));
  assert.equal(s.step, 0);
});

test('멀티터치 검사: reset()(탭 이탈·회전)은 진행 중인 검사를 지운다', () => {
  const s = createTouchTest();
  s.handle(T('down', 1, 'left'));
  s.handle(T('down', 2, 'throttle'));
  s.reset();
  assert.equal(s.step, 0);
  s.handle(T('up', 2, 'throttle')); // 리셋 전 손가락의 해제는 무시
  s.handle(T('up', 1, 'left'));
  assert.equal(s.step, 0);
});

test('멀티터치 검사: 상관없는 세 번째 손가락을 떼도 단계가 바뀌지 않음', () => {
  const s = createTouchTest();
  s.handle(T('down', 1, 'left'));
  s.handle(T('down', 2, 'throttle'));
  s.handle(T('down', 3, 'brake'));
  s.handle(T('up', 3, 'brake'));
  assert.equal(s.step, 1);
});

// --- 문제 3: 계산 순번(tick) 중복
test('고정 시계: 35ms 경과 시 tick 은 [1,2] (중복 없음)', () => {
  const c = createFixedClock({ hz: 60 });
  const ticks = [];
  assert.equal(c.advance(35, (t) => ticks.push(t)), 2);
  assert.deepEqual(ticks, [1, 2]);
  c.advance(35, (t) => ticks.push(t));
  assert.deepEqual(ticks, [1, 2, 3, 4], '다음 프레임도 이어서 연속');
});

test('고정 시계: 최대 횟수로 잘려도 tick 은 연속', () => {
  const c = createFixedClock({ hz: 60, maxSteps: 5 });
  const ticks = [];
  c.advance(10_000, (t) => ticks.push(t));
  c.advance(1000 / 60 + 0.01, (t) => ticks.push(t));
  assert.deepEqual(ticks, [1, 2, 3, 4, 5, 6]);
});

// --- 문제 4: 탭 복귀 시간 처리
test('프레임 타이머: 숨긴 동안의 시간은 계산하지 않고, 복귀 첫 프레임은 기준만 잡는다', () => {
  const c = createFixedClock({ hz: 60 });
  const t = createFrameTimer(c);
  assert.equal(t.frame(0, true), 0, '첫 프레임은 기준 시각만');
  assert.equal(t.frame(17, true), 1);
  t.hide();
  assert.equal(t.frame(3000, true), 0, '숨긴 동안 프레임이 와도 계산 없음');
  assert.equal(t.frame(9000, true), 0);
  t.show();
  assert.equal(t.frame(10_000, true), 0, '복귀 직후 추가 계산 없음');
  assert.equal(t.frame(10_017, true), 1);
  assert.equal(c.tick, 2);
});

test('프레임 타이머: 정지 중 시간은 쌓이지 않는다', () => {
  const c = createFixedClock({ hz: 60 });
  const t = createFrameTimer(c);
  t.frame(0, true);
  t.frame(10, true); // 10ms 쌓임
  t.frame(5000, false); // 정지
  assert.equal(t.frame(5000 + 8, true), 0, '정지 전 10ms 가 남아 있으면 18ms 로 1회 계산됨');
  assert.equal(c.tick, 0);
});

// P1 터치 입력 고착 (2026-12-16): pointerup·lostpointercapture 가 오지 않아 남은 손가락을 실제 활성 터치 수로 맞춘다
test('[P1 고착] 활성 터치가 0개면 남은 터치 기록을 모두 지운다 (ID 비교 없음)', () => {
  const t = createPointerTracker();
  t.down(11, 'left', { group: 'L' });
  t.down(12, 'throttle', { group: 'T' });
  const dropped = t.reconcile(new Map());
  assert.deepEqual(dropped.map((d) => d.control).sort(), ['left', 'throttle']);
  assert.deepEqual(combineInputs(t.pressed()), { steer: 0, throttle: 0, brake: 0 });
});

test('[P1 고착] 가속을 누르고 있는 동안 조향 기록만 남았으면 조향만 지운다 (정상 입력 유지)', () => {
  const t = createPointerTracker();
  t.down(1, 'left', { group: 'L' });
  t.down(2, 'throttle', { group: 'T' });
  t.reconcile(new Map([['T', 1]])); // 가속 버튼에만 손가락이 남음
  assert.deepEqual(combineInputs(t.pressed()), { steer: 0, throttle: 1, brake: 0 });
  t.reconcile(new Map([['T', 1]]));
  assert.equal(t.count(), 1, '맞는 개수면 아무것도 지우지 않음');
});

test('[P1 고착] 같은 버튼 두 손가락 중 하나만 남으면 하나만 지우고 입력은 유지, 오래된 기록부터 지운다', () => {
  const t = createPointerTracker();
  t.down(5, 'throttle', { group: 'T' }); // 해제가 누락된 옛 손가락
  t.down(9, 'throttle', { group: 'T' }); // 다시 누른 손가락
  const d = t.reconcile(new Map([['T', 1]]));
  assert.deepEqual(d, [{ pointerId: 5, control: 'throttle' }], '옛 기록(5)만 지움');
  assert.equal(combineInputs(t.pressed()).throttle, 1);
  t.up(9); // 다시 누른 손가락을 정상적으로 떼면 입력 0 (옛 입력이 남지 않음)
  assert.equal(combineInputs(t.pressed()).throttle, 0);
});

test('[P1 고착] 마우스·펜 기록은 터치 수로 지우지 않는다, controlOf', () => {
  const t = createPointerTracker();
  t.down(1, 'brake', { group: 'B', kind: 'mouse' });
  t.down(2, 'right', { group: 'R', kind: 'pen' });
  t.down(3, 'left', { group: 'L' });
  assert.equal(t.controlOf(2), 'right');
  assert.equal(t.controlOf(99), undefined);
  t.reconcile(new Map());
  assert.deepEqual([...t.pressed()].sort(), ['brake', 'right'], '터치만 지우고 마우스·펜은 남김 (Codex: 키보드·마우스·펜은 건드리지 않는다)');
});

test('[P1 고착] 터치 목록을 읽은 뒤 생긴 기록은 지우지 않는다 (mark)', () => {
  const t = createPointerTracker();
  t.down(1, 'left', { group: 'L' });
  const m = t.mark(); // 여기서 터치 목록을 읽었다 (L 손가락 없음)
  t.down(2, 'left', { group: 'L' }); // 그 뒤 새로 누름
  const d = t.reconcile(new Map(), { before: m });
  assert.deepEqual(d, [{ pointerId: 1, control: 'left' }]);
  assert.equal(combineInputs(t.pressed()).steer, -1, '새 손가락 입력 유지');
});
