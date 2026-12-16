// 화면 버튼 한 번 누르기 = 동작 한 번 (터치·펜·마우스·키보드 공통). v0.2.47: 화면 정지(⏸) 버튼.
// 이유: 다른 손가락이 조작 버튼(가속 등)을 누르고 있으면 모바일 브라우저(Chromium 확인)는 둘째 손가락 탭에 click 을 만들지 않는다.
//   그래서 click 만 듣는 버튼은 가속을 누른 채로는 눌리지 않았다. 3D 시점 버튼(view3d.js)과 같은 방식으로 고친다:
// - 터치·펜: 이 버튼에서 누른 그 포인터가 '버튼 안에서' 떨어질 때(pointerup) 한 번 동작한다. 밖으로 밀고 나가 떼기·취소(pointercancel)는 무시.
// - 그 뒤 브라우저가 따라 만든 click(detail ≥ 1)은 터치가 끝난 뒤 0.8초 안이면 무시한다(두 번 바뀌지 않게, js/input/click-source.js).
// - 마우스 click·키보드(Enter·Space, detail 0)·보조 기술 click 은 언제나 click 으로 한 번 동작한다.
import { acceptClick } from './click-source.js';

/**
 * @param {HTMLElement} btn
 * @param {() => void} action
 * @param {{ now?: () => number }} [o]
 * @returns {{ pending: () => number }} 검사용: 이 버튼에서 누르고 아직 떼지 않은 터치·펜 포인터 수
 */
export function bindTapButton(btn, action, { now = () => performance.now() } = {}) {
  const down = new Set();
  let touchEndedAt = -1e9;
  let lastDownType = '';
  const inside = (e) => { const r = btn.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
  btn.addEventListener('pointerdown', (e) => { lastDownType = e.pointerType; if (e.pointerType !== 'mouse') down.add(e.pointerId); });
  btn.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    touchEndedAt = now();
    if (down.delete(e.pointerId) && inside(e)) action();
  });
  btn.addEventListener('pointercancel', (e) => { if (down.delete(e.pointerId)) touchEndedAt = now(); });
  btn.addEventListener('click', (e) => {
    if (acceptClick({ detail: e.detail, pointerType: e.pointerType, lastDownType, sinceTouchEndMs: now() - touchEndedAt })) action();
  });
  return { pending: () => down.size };
}
