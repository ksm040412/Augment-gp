// 손가락(포인터)마다 어떤 버튼을 누르고 있는지 따로 기억한다.
// 한 손가락을 떼도 다른 손가락의 입력은 그대로 남는다 (PRD 3쪽: 손가락별 입력 분리).
import { isControl } from './controls.js';

export function createPointerTracker() {
  const byPointer = new Map(); // pointerId -> control

  return {
    down(pointerId, control) {
      if (!isControl(control)) return false;
      byPointer.set(pointerId, control);
      return true;
    },
    // 손을 뗐거나(pointerup) 취소됐을 때(pointercancel). 버튼 밖에서 떼도 같은 처리.
    up(pointerId) {
      return byPointer.delete(pointerId);
    },
    clearAll() {
      byPointer.clear();
    },
    pressed() {
      return new Set(byPointer.values());
    },
    count() {
      return byPointer.size;
    },
  };
}
