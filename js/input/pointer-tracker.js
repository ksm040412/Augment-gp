// 손가락(포인터)마다 어떤 버튼을 누르고 있는지 따로 기억한다.
// 한 손가락을 떼도 다른 손가락의 입력은 그대로 남는다 (PRD 3쪽: 손가락별 입력 분리).
// 화면·DOM 을 모르는 순수 기록이다. group(누른 버튼을 가리키는 값)·kind(포인터 종류)는 브라우저 쪽이 정해 넘긴다.
import { isControl } from './controls.js';

export function createPointerTracker() {
  const byPointer = new Map(); // pointerId -> { control, group, kind, order }
  let order = 0;

  return {
    // group: 같은 버튼끼리 묶는 값(기본 = 조작 이름), kind: 'touch' | 'pen' | 'mouse' (기본 'touch')
    down(pointerId, control, { group = control, kind = 'touch' } = {}) {
      if (!isControl(control)) return false;
      byPointer.set(pointerId, { control, group, kind, order: order++ });
      return true;
    },
    // 손을 뗐거나(pointerup) 취소됐을 때(pointercancel). 버튼 밖에서 떼도 같은 처리.
    up(pointerId) {
      return byPointer.delete(pointerId);
    },
    controlOf(pointerId) {
      const e = byPointer.get(pointerId);
      return e ? e.control : undefined;
    },
    clearAll() {
      byPointer.clear();
    },
    pressed() {
      const set = new Set();
      for (const e of byPointer.values()) set.add(e.control);
      return set;
    },
    count() {
      return byPointer.size;
    },
    // 지금까지 만든 기록 순번 (reconcile before 에 넘김)
    mark() {
      return order;
    },
    // 터치 해제 안전망 (P1 입력 고착): 실제로 화면에 닿아 있는 손가락 수(버튼마다, live: group -> 개수)보다
    //   기록이 많으면, 그 버튼의 오래된 기록부터 지워 개수를 맞춘다. pointerup·lostpointercapture 가 오지 않아 남은 손가락을 지우는 용도.
    //   손가락 ID 는 비교하지 않는다(PointerEvent·TouchEvent 의 ID 는 서로 다를 수 있다). 개수가 같거나 적으면 아무것도 지우지 않는다
    //   → 정상적으로 누르고 있는 버튼은 건드리지 않는다. kinds 에 없는 종류(마우스·펜)는 보지 않는다.
    //   before: mark() 값. 그보다 나중에 생긴 기록(터치 목록을 읽은 뒤 눌린 손가락)은 세지도 지우지도 않는다.
    //   지운 기록 [{ pointerId, control }] 을 돌려준다.
    reconcile(live, { kinds = ['touch'], before = Infinity } = {}) {
      const groups = new Map();
      for (const [id, e] of byPointer) {
        if (!kinds.includes(e.kind) || e.order >= before) continue;
        if (!groups.has(e.group)) groups.set(e.group, []);
        groups.get(e.group).push([id, e]);
      }
      const dropped = [];
      for (const [group, list] of groups) {
        const extra = list.length - (live.get(group) || 0);
        if (extra <= 0) continue;
        list.sort((a, b) => a[1].order - b[1].order);
        for (const [id, e] of list.slice(0, extra)) { byPointer.delete(id); dropped.push({ pointerId: id, control: e.control }); }
      }
      return dropped;
    },
  };
}
