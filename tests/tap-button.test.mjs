// js/input/tap-button.js: 화면 버튼 한 번 누르기 = 동작 한 번 (화면 없이, 가짜 버튼으로). v0.2.47 화면 정지(⏸) 버튼.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindTapButton } from '../js/input/tap-button.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
function fakeButton() {
  const on = {};
  return { on, addEventListener: (t, f) => { (on[t] ||= []).push(f); }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 50 }),
    fire: (t, e) => (on[t] || []).forEach((f) => f(e)) };
}
function setup() {
  const btn = fakeButton();
  let clock = 1000, n = 0;
  const h = bindTapButton(btn, () => { n += 1; }, { now: () => clock });
  return { btn, h, count: () => n, tick: (ms) => { clock += ms; } };
}
const IN = { clientX: 50, clientY: 25 }, OUT = { clientX: 50, clientY: 200 };

test('[v0.2.47] 터치 탭: 버튼 안에서 떼면 한 번, 따라온 click(0.8초 안)은 무시 → 한 번만', () => {
  const s = setup();
  s.btn.fire('pointerdown', { pointerType: 'touch', pointerId: 9 });
  s.btn.fire('pointerup', { pointerType: 'touch', pointerId: 9, ...IN });
  assert.equal(s.count(), 1);
  s.tick(50);
  s.btn.fire('click', { detail: 1, pointerType: 'touch' });
  assert.equal(s.count(), 1, '따라온 click 무시');
  assert.equal(s.h.pending(), 0);
});

test('[v0.2.47] 다른 손가락이 눌려 있어 click 이 오지 않아도 pointerup 으로 한 번', () => {
  const s = setup();
  s.btn.fire('pointerdown', { pointerType: 'touch', pointerId: 12 });
  s.btn.fire('pointerup', { pointerType: 'touch', pointerId: 12, ...IN });
  assert.equal(s.count(), 1);
});

test('[v0.2.47] 취소·밖에서 떼기·이 버튼에서 누르지 않은 포인터는 동작 없음', () => {
  const s = setup();
  s.btn.fire('pointerdown', { pointerType: 'touch', pointerId: 1 });
  s.btn.fire('pointercancel', { pointerType: 'touch', pointerId: 1 });
  s.btn.fire('pointerdown', { pointerType: 'touch', pointerId: 2 });
  s.btn.fire('pointerup', { pointerType: 'touch', pointerId: 2, ...OUT });
  s.btn.fire('pointerup', { pointerType: 'touch', pointerId: 3, ...IN }); // 누른 적 없는 포인터
  assert.equal(s.count(), 0);
  assert.equal(s.h.pending(), 0);
});

test('[v0.2.47] 마우스·키보드·펜', () => {
  const s = setup();
  // 마우스: pointerup 은 무시, click 으로 한 번
  s.btn.fire('pointerdown', { pointerType: 'mouse', pointerId: 1 });
  s.btn.fire('pointerup', { pointerType: 'mouse', pointerId: 1, ...IN });
  assert.equal(s.count(), 0);
  s.btn.fire('click', { detail: 1, pointerType: 'mouse' });
  assert.equal(s.count(), 1);
  // 터치 직후라도 키보드 click(detail 0)은 받음
  s.btn.fire('pointerdown', { pointerType: 'touch', pointerId: 5 });
  s.btn.fire('pointerup', { pointerType: 'touch', pointerId: 5, ...IN });
  assert.equal(s.count(), 2);
  s.tick(10);
  s.btn.fire('click', { detail: 0 });
  assert.equal(s.count(), 3, '키보드 Enter·Space');
  // 펜: 터치와 같음
  s.tick(1000);
  s.btn.fire('pointerdown', { pointerType: 'pen', pointerId: 7 });
  s.btn.fire('pointerup', { pointerType: 'pen', pointerId: 7, ...IN });
  s.btn.fire('click', { detail: 1, pointerType: 'pen' });
  assert.equal(s.count(), 4);
  // 터치 뒤 0.8초가 지난 click(detail 1, pointerType 없음, 마지막이 터치)은 받음 (예전 브라우저 click)
  s.tick(900);
  s.btn.fire('click', { detail: 1 });
  assert.equal(s.count(), 5);
});

test('[v0.2.47] 2D·3D 화면 정지 버튼은 bindTapButton 을 쓴다 (click 만 듣지 않음)', () => {
  for (const f of ['js/main.js', 'js/ui/view3d.js']) {
    const src = read(f);
    assert.match(src, /bindTapButton\(pauseBtn, togglePause\)/, f);
    assert.doesNotMatch(src, /pauseBtn\.addEventListener\('click'/, f);
  }
  assert.doesNotMatch(read('js/input/tap-button.js'), /window|document\.|setTimeout/, '버튼 자기 이벤트만 쓴다');
});

test('[v0.2.48] 복구(2D·3D)·3D 자동 가속 버튼도 bindTapButton 을 쓴다 (가속을 누른 채 눌러도 동작, 독립 검토 P2-1)', () => {
  for (const f of ['js/main.js', 'js/ui/view3d.js']) {
    const src = read(f);
    assert.match(src, /bindTapButton\(recoverBtn, requestRecover\)/, f);
    assert.doesNotMatch(src, /recoverBtn\.addEventListener\('click'/, f);
  }
  const v = read('js/ui/view3d.js');
  assert.match(v, /bindTapButton\(autoBtn, \(\) => \{\s*if\(inputBlocked\(\)\|\|selectionHeld\(\)\)return;\s*autoAccel = !autoAccel;/);
  assert.doesNotMatch(v, /autoBtn\.addEventListener\('click'/);
});
