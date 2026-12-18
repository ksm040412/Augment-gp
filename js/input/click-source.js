// 버튼 click 이 '터치 뒤 브라우저가 따라 만든 click'인지 가리는 순수 함수 (DOM 없음, 화면 없이 검사: tests/click-source.test.mjs)
// 쓰는 곳: 터치·펜은 pointerup 에서 직접 처리하고, click 은 키보드·마우스용으로 쓰는 버튼 (3D 시점 버튼).
// - 키보드 Enter·Space 로 만든 click 은 detail 0 이다 → 언제나 받는다 (터치 직후라도).
// - 진짜 마우스는 버튼에서 먼저 mouse pointerdown 을 보내므로 터치 직후라도 받는다.
//   WebKit 은 실제 터치 뒤 따라오는 click 에도 pointerType 'mouse' 를 붙일 수 있다. click 종류만으로는 마우스라고 보지 않는다.
// - 그 밖의 click(터치 탭 뒤 따라온 click, detail ≥ 1)은 터치가 끝난 뒤 windowMs(0.8초, 제안) 안이면 무시한다 (이미 pointerup 에서 처리함).
export const TOUCH_CLICK_WINDOW_MS = 800;

/**
 * @param {{ detail?: number, pointerType?: string, lastDownType?: string, sinceTouchEndMs: number, windowMs?: number }} c
 * @returns {boolean} true = 이 click 으로 동작한다, false = 터치 뒤 중복 click 이라 무시
 */
export function acceptClick({ detail, pointerType, lastDownType, sinceTouchEndMs, windowMs = TOUCH_CLICK_WINDOW_MS }) {
  if (detail === 0) return true; // 키보드(Enter·Space)·보조 기술
  if (lastDownType === 'mouse' && (!pointerType || pointerType === 'mouse')) return true;
  return !(sinceTouchEndMs <= windowMs);
}
