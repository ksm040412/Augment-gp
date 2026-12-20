// 브라우저 이벤트 → 입력 상태 연결. 순수 로직(pointer-tracker, key-state)만 바꾼다.
import { KEYMAP } from './key-state.js';

// data-control 속성이 있는 버튼마다 손가락을 따로 추적한다.
// onPointer({ type: 'down'|'up'|'cancel'|'sync', pointerId, pointerType, control }) 로 원래 이벤트 종류를 알린다.
// 해제 경로 (P1 입력 고착 대책, 2026-12-16):
//   1) pointerup·pointercancel·lostpointercapture (버튼과 window 둘 다)
//   2) 보조 안전망 (터치만, 마우스·펜·키보드는 건드리지 않음): window 의 touchstart·touchend·touchcancel(capture, passive) 마다 그 이벤트의 실제 활성 터치 목록(e.touches)을 버튼별로 세어
//      기록이 더 많은 버튼만 오래된 기록부터 지운다 (tracker.reconcile). 활성 터치가 0개면 남은 터치 기록이 모두 지워진다.
//      PointerEvent 와 TouchEvent 의 ID 가 같다고 가정하지 않는다: 터치가 시작된 버튼(Touch.target)으로만 센다.
//      같은 동작의 포인터 이벤트가 먼저 처리되도록 이번 이벤트 처리가 끝난 뒤(setTimeout 0) 한 번 맞춘다.
//      터치 목록을 읽은 뒤에 생긴 기록은 지우지 않는다(mark). 초기화 때 이미 닿아 있던 손가락(stale)은 떨어질 때까지 세지 않는다(v0.2.45). 시간이 지났다고 지우지 않는다. 손가락이 실제로 닿아 있는 버튼은 지우지 않는다.
// 돌려주는 값: { diag(), sync(), clear() } — diag 는 검사·진단용 읽기(활성 포인터 수·마지막 터치 수·최근 해제), sync 는 즉시 맞추기(검사용),
//   clear 는 전체 초기화(tracker + 보조 기록, clearAll 에서 부른다)
export function bindTouchButtons(root, tracker, onChange, onPointer = () => {}) {
  const els = [...root.querySelectorAll('[data-control]')];
  const info = { touches: null, lastRelease: null, synced: 0, touchEvents: 0 };
  const emit = (type, e, control) => onPointer({ type, pointerId: e.pointerId, pointerType: e.pointerType, control,
    trusted: e.isTrusted, x: e.clientX, y: e.clientY });

  const release = (type) => (e) => {
    const control = tracker.controlOf(e.pointerId);
    if (!tracker.up(e.pointerId)) return; // 이미 처리된 손가락 (pointerup 뒤 lostpointercapture 등)
    info.lastRelease = { type, control, via: e.type };
    emit(type, e, control);
    onChange();
  };

  for (const el of els) {
    const control = el.dataset.control;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      // 손가락이 버튼 밖으로 나가도 떼는 순간을 이 버튼이 받도록 붙잡는다.
      try { el.setPointerCapture(e.pointerId); } catch { /* 일부 브라우저는 실패할 수 있음 */ }
      if (!tracker.down(e.pointerId, control, { group: el, kind: e.pointerType || 'touch' })) return;
      emit('down', e, control);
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

  // 보조 안전망: 실제 활성 터치와 기록 맞추기
  let lastTouches = []; // [{ id: Touch.identifier, target }] — TouchEvent 끼리만 비교한다 (pointerId 와 비교하지 않음)
  let lastMark = 0;
  // 초기화(clear) 때 화면에 닿아 있던 손가락의 Touch.identifier. 그 손가락이 떨어질 때까지 손가락 수에서 뺀다.
  // 이유 (v0.2.45, 독립 검수 P3): 가속을 누른 채 정지·재개하면 그 손가락의 입력 기록은 지워지지만 손가락은 남는다.
  // 그 뒤 둘째 손가락으로 같은 버튼을 눌렀다 뗄 때 해제 포인터 이벤트가 누락되면, 남은 첫 손가락이 '이 버튼에 손가락이 있다'로
  // 세져 둘째 손가락 기록이 지워지지 않았다(첫 손가락까지 떼야 풀림). 초기화로 입력이 끊긴 손가락은 입력을 다시 만들지 않으므로 세지 않는다.
  const stale = new Set();
  let pending = false;
  const sync = () => {
    pending = false;
    const live = new Map();
    for (const { id, target: t } of lastTouches) {
      if (stale.has(id)) continue; // 초기화 전부터 닿아 있던 손가락은 새 입력의 손가락 수로 세지 않는다 (v0.2.45)
      const el = els.find((b) => t instanceof Node && b.contains(t)); // 버튼 4개뿐이라 가볍다 (터치 이벤트 때만, 매 프레임 아님)
      if (el) live.set(el, (live.get(el) || 0) + 1);
    }
    const dropped = tracker.reconcile(live, { before: lastMark });
    if (!dropped.length) return;
    info.synced += dropped.length;
    for (const d of dropped) {
      info.lastRelease = { type: 'sync', control: d.control, via: 'touch-sync' };
      onPointer({ type: 'sync', pointerId: d.pointerId, pointerType: 'touch', control: d.control });
    }
    onChange();
  };
  const onTouch = (e) => {
    info.touchEvents += 1;
    info.touches = e.touches.length;
    lastTouches = Array.from(e.touches, (t) => ({ id: t.identifier, target: t.target }));
    if (stale.size) { const now = new Set(lastTouches.map((t) => t.id)); for (const id of stale) if (!now.has(id)) stale.delete(id); } // 떨어진 손가락은 목록에서 뺀다
    if (stale.size && e.type === 'touchstart') for (const t of e.changedTouches || []) stale.delete(t.identifier); // 방금 닿은 손가락은 새 손가락이다 (번호 재사용 대비)
    lastMark = tracker.mark();
    if (!pending) { pending = true; setTimeout(sync, 0); }
  };
  for (const type of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(type, onTouch, { capture: true, passive: true });

  return {
    diag: () => ({ pointers: tracker.count(), touches: info.touches, staleTouches: stale.size, touchEvents: info.touchEvents, synced: info.synced, lastRelease: info.lastRelease && { ...info.lastRelease } }),
    sync,
    clear: () => { tracker.clearAll(); for (const t of lastTouches) stale.add(t.id); lastMark = tracker.mark(); },
  };
}

// 게임 단축키로 처리할 키인가. Ctrl·Cmd·Alt 조합(복사·전체 선택 등)과
// 글 상자·입력 칸 안에서 누른 키는 브라우저에 맡긴다 (Codex v0.1.4 검토 3).
export function isGameKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const t = e.target;
  if (t instanceof Element && t.closest('textarea, input, select, [contenteditable]')) return false;
  return true;
}

export function bindKeyboard(keys, onChange, onPause, {ignoreRepeat=()=>false}={}) {
  window.addEventListener('keydown', (e) => {
    if (!isGameKey(e)) return;
    if (e.code === 'Escape') { onPause(); e.preventDefault(); return; }
    if (e.code in KEYMAP) {
      e.preventDefault();
      if (e.repeat && ignoreRepeat(KEYMAP[e.code])) return;
      if (keys.keyDown(e.code)) onChange();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (keys.keyUp(e.code)) onChange(); // 떼는 것은 조합키와 관계없이 항상 처리 (눌림이 남지 않게)
  });
}

// 탭 이탈, 창 포커스 잃음, 화면 회전 때 눌림 상태를 모두 비운다 (PRD 3쪽).
// onHidden/onVisible 은 탭 숨김·복귀 때 시간 기준을 다시 잡는 데 쓴다.
// 페이지 이탈(pagehide: 다른 앱·주소로 이동, 뒤로 가기 캐시)·복귀(pageshow)와 화면 방향 바뀜(screen.orientation)도 비운다 (P1 입력 고착).
export function bindSafetyClear(clearAll, { onHidden = () => {}, onVisible = () => {} } = {}) {
  window.addEventListener('blur', clearAll);
  window.addEventListener('orientationchange', clearAll);
  window.addEventListener('pagehide', clearAll);
  window.addEventListener('pageshow', clearAll);
  if (window.screen && screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', clearAll);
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
