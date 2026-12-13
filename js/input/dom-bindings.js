// 브라우저 이벤트 → 입력 상태 연결. 순수 로직(pointer-tracker, key-state)만 바꾼다.
import { KEYMAP } from './key-state.js';

// data-control 속성이 있는 버튼마다 손가락을 따로 추적한다.
export function bindTouchButtons(root, tracker, onChange) {
  for (const el of root.querySelectorAll('[data-control]')) {
    const control = el.dataset.control;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      // 손가락이 버튼 밖으로 나가도 떼는 순간을 이 버튼이 받도록 붙잡는다.
      try { el.setPointerCapture(e.pointerId); } catch { /* 일부 브라우저는 실패할 수 있음 */ }
      tracker.down(e.pointerId, control);
      onChange();
    });
    const release = (e) => {
      if (tracker.up(e.pointerId)) onChange();
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
  }
  // 안전망: 버튼이 아닌 곳에서 손가락이 떨어져도 해제한다.
  window.addEventListener('pointerup', (e) => { if (tracker.up(e.pointerId)) onChange(); });
  window.addEventListener('pointercancel', (e) => { if (tracker.up(e.pointerId)) onChange(); });
}

export function bindKeyboard(keys, onChange, onPause) {
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') { onPause(); e.preventDefault(); return; }
    if (e.code in KEYMAP) {
      e.preventDefault();
      if (keys.keyDown(e.code)) onChange();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (keys.keyUp(e.code)) onChange();
  });
}

// 탭 이탈, 창 포커스 잃음, 화면 회전 때 눌림 상태를 모두 비운다 (PRD 3쪽).
export function bindSafetyClear(clearAll) {
  window.addEventListener('blur', clearAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearAll(); });
  window.addEventListener('orientationchange', clearAll);
}

// 경기 화면에서 스크롤·확대·텍스트 선택·길게 누르기 메뉴를 막는다.
export function blockPageGestures() {
  const stop = (e) => e.preventDefault();
  document.addEventListener('touchmove', stop, { passive: false });
  document.addEventListener('gesturestart', stop);
  document.addEventListener('dblclick', stop);
  document.addEventListener('contextmenu', stop);
  document.addEventListener('selectstart', stop);
}
