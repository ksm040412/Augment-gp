// 브라우저 이벤트 → 입력 상태 연결. 순수 로직(pointer-tracker, key-state)만 바꾼다.
import { KEYMAP } from './key-state.js';

// data-control 속성이 있는 버튼마다 손가락을 따로 추적한다.
// onPointer({ type: 'down'|'up'|'cancel', pointerId, pointerType, control }) 로 원래 이벤트 종류를 알린다.
export function bindTouchButtons(root, tracker, onChange, onPointer = () => {}) {
  const controlOf = new Map(); // pointerId -> control (해제 알림용)
  const emit = (type, e) => onPointer({ type, pointerId: e.pointerId, pointerType: e.pointerType, control: controlOf.get(e.pointerId) });

  const release = (type) => (e) => {
    if (!tracker.up(e.pointerId)) return; // 이미 처리된 손가락 (pointerup 뒤 lostpointercapture 등)
    emit(type, e);
    controlOf.delete(e.pointerId);
    onChange();
  };

  for (const el of root.querySelectorAll('[data-control]')) {
    const control = el.dataset.control;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      // 손가락이 버튼 밖으로 나가도 떼는 순간을 이 버튼이 받도록 붙잡는다.
      try { el.setPointerCapture(e.pointerId); } catch { /* 일부 브라우저는 실패할 수 있음 */ }
      if (!tracker.down(e.pointerId, control)) return;
      controlOf.set(e.pointerId, control);
      emit('down', e);
      onChange();
    });
    el.addEventListener('pointerup', release('up'));
    el.addEventListener('pointercancel', release('cancel'));
    // pointerup 없이 붙잡기가 풀리면 정상 해제가 아니므로 취소로 본다.
    el.addEventListener('lostpointercapture', release('cancel'));
  }
  // 안전망: 버튼이 아닌 곳에서 손가락이 떨어져도 해제한다.
  window.addEventListener('pointerup', release('up'));
  window.addEventListener('pointercancel', release('cancel'));
}

// 게임 단축키로 처리할 키인가. Ctrl·Cmd·Alt 조합(복사·전체 선택 등)과
// 글 상자·입력 칸 안에서 누른 키는 브라우저에 맡긴다 (Codex v0.1.4 검토 3).
export function isGameKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const t = e.target;
  if (t instanceof Element && t.closest('textarea, input, select, [contenteditable]')) return false;
  return true;
}

export function bindKeyboard(keys, onChange, onPause) {
  window.addEventListener('keydown', (e) => {
    if (!isGameKey(e)) return;
    if (e.code === 'Escape') { onPause(); e.preventDefault(); return; }
    if (e.code in KEYMAP) {
      e.preventDefault();
      if (keys.keyDown(e.code)) onChange();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (keys.keyUp(e.code)) onChange(); // 떼는 것은 조합키와 관계없이 항상 처리 (눌림이 남지 않게)
  });
}

// 탭 이탈, 창 포커스 잃음, 화면 회전 때 눌림 상태를 모두 비운다 (PRD 3쪽).
// onHidden/onVisible 은 탭 숨김·복귀 때 시간 기준을 다시 잡는 데 쓴다.
export function bindSafetyClear(clearAll, { onHidden = () => {}, onVisible = () => {} } = {}) {
  window.addEventListener('blur', clearAll);
  window.addEventListener('orientationchange', clearAll);
  document.addEventListener('visibilitychange', () => {
    clearAll();
    if (document.hidden) onHidden();
    else onVisible();
  });
}

// 경기 화면에서 스크롤·확대·텍스트 선택·길게 누르기 메뉴를 막는다.
export function blockPageGestures() {
  const stop = (e) => e.preventDefault();
  // 예외: data-scroll 이 붙은 곳(1-3 기록 표·복사 글 상자)만 손가락 스크롤과 글자 선택을 허용한다
  const stopOutside = (e) => { if (!(e.target instanceof Element && e.target.closest('[data-scroll]'))) e.preventDefault(); };
  document.addEventListener('touchmove', stopOutside, { passive: false });
  document.addEventListener('gesturestart', stop);
  document.addEventListener('dblclick', stop);
  document.addEventListener('contextmenu', stopOutside); // 기록 글 상자에서는 복사 메뉴 허용
  document.addEventListener('selectstart', stopOutside);
}
