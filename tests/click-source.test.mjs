// js/input/click-source.js: 터치 뒤 따라온 click 만 무시하고 키보드·마우스 click 은 받는지 (화면 없이)
// 브라우저에서 실제 입력 출처별 동작은 tests/cockpit3d.check.mjs 가 검사한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptClick, TOUCH_CLICK_WINDOW_MS } from '../js/input/click-source.js';

test('창 길이는 0.8초 (제안, 기존 값 유지)', () => {
  assert.equal(TOUCH_CLICK_WINDOW_MS, 800);
});

test('터치 뒤 따라온 click (detail 1, pointerType touch) 은 0.8초 안이면 무시, 지나면 받음', () => {
  for (const ms of [0, 50, 400, 800]) assert.equal(acceptClick({ detail: 1, pointerType: 'touch', lastDownType: 'touch', sinceTouchEndMs: ms }), false, `${ms}ms`);
  assert.equal(acceptClick({ detail: 1, pointerType: 'touch', lastDownType: 'touch', sinceTouchEndMs: 801 }), true);
  assert.equal(acceptClick({ detail: 1, pointerType: 'pen', lastDownType: 'pen', sinceTouchEndMs: 100 }), false);
});

test('pointerType 이 없는 click (click 이 MouseEvent 인 브라우저) 도 터치 뒤면 무시', () => {
  assert.equal(acceptClick({ detail: 1, pointerType: undefined, lastDownType: 'touch', sinceTouchEndMs: 100 }), false);
});

test('키보드 Enter·Space click (detail 0) 은 터치 직후라도 받음', () => {
  for (const pointerType of ['', undefined, 'touch', 'mouse']) {
    for (const ms of [0, 100, 799]) assert.equal(acceptClick({ detail: 0, pointerType, lastDownType: 'touch', sinceTouchEndMs: ms }), true, `${pointerType} ${ms}ms`);
  }
});

test('마우스 click 은 터치 직후라도 받음 (pointerType mouse, 또는 pointerType 없이 마지막 누름이 마우스)', () => {
  assert.equal(acceptClick({ detail: 1, pointerType: 'mouse', lastDownType: 'mouse', sinceTouchEndMs: 50 }), true);
  assert.equal(acceptClick({ detail: 2, pointerType: 'mouse', lastDownType: 'mouse', sinceTouchEndMs: 50 }), true);
  assert.equal(acceptClick({ detail: 1, pointerType: undefined, lastDownType: 'mouse', sinceTouchEndMs: 50 }), true);
});

test('터치를 쓴 적이 없으면 (아주 오래 전) 무엇이든 받음', () => {
  assert.equal(acceptClick({ detail: 1, pointerType: 'touch', lastDownType: '', sinceTouchEndMs: 1e9 }), true);
  assert.equal(acceptClick({ detail: 1, pointerType: 'mouse', lastDownType: '', sinceTouchEndMs: 1e9 }), true);
});


test('WebKit 이 터치 호환 click 을 mouse 라고 보내도 실제 마우스 누름 없으면 한 번만 동작', () => {
  for (const lastDownType of ['touch', 'pen']) {
    for (const ms of [0, 50, 800]) {
      assert.equal(acceptClick({ detail: 1, pointerType: 'mouse', lastDownType, sinceTouchEndMs: ms }), false);
    }
    assert.equal(acceptClick({ detail: 1, pointerType: 'mouse', lastDownType, sinceTouchEndMs: 801 }), true);
  }
});
