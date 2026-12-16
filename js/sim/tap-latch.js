// 짧은 조향 탭 보존 (v0.2.47, 순수: DOM·시계 없음).
// 이유: 조향은 계산(60Hz) 한 번마다 '지금 누른 값'을 읽는다. 화면 프레임이 느리면(예: 8FPS) 짧은 탭의 누름과 뗌이
//   두 계산 사이에 모두 끝나 어느 계산에도 실리지 않았다(Chromium 에서 프레임 간격만 늘려 재현, 최신 main 001740d 포함).
// 규칙: 조향이 눌린(0 아님) 적이 있는데 아직 어느 계산에도 실리지 않은 채 정상적으로 떼어졌으면, 다음 계산 한 번에만 그 값을 싣는다.
// - 계산이 한 번이라도 돌면 기억을 지운다 (길게 누르기·이미 실린 탭은 그대로, 뗀 뒤 더 싣지 않음).
// - 조향 버튼·키가 눌린 채 합이 0 이 되면(왼쪽·오른쪽 동시) 기억을 지우고, 다음 계산까지 새로 기억하지 않는다
//   (반대 동시 입력은 0 그대로. 둘 중 하나를 먼저 떼어 잠깐 한쪽만 남은 순간을 탭으로 보지 않음).
// - 취소(pointercancel·touchcancel·해제 안전망)·정지·재개·초기화 때는 clear() 로 지운다 (정상 탭이 아님).
// - 조향만 다룬다. 가속·제동은 그대로다.
export function createTapLatch() {
  let pending = 0, used = 0, mixed = false;
  return {
    /** 입력이 바뀔 때: steer = 합친 조향(−1·0·1), held = 조향 버튼·키가 하나라도 눌려 있음 */
    set(steer, held = false) {
      if (steer !== 0) { if (!mixed) pending = steer; }
      else if (held) { pending = 0; mixed = true; }
    },
    /** 계산 한 번마다: 이번 계산에 실을 조향 (지금 누른 값이 있으면 그 값, 없으면 아직 안 실린 탭 한 번) */
    take(steer) {
      const out = steer !== 0 ? steer : pending;
      if (steer === 0 && pending !== 0) used += 1;
      pending = 0; mixed = false;
      return out;
    },
    clear() { pending = 0; mixed = false; },
    get pending() { return pending; },
    get used() { return used; }, // 검사용: 뗀 뒤 다음 계산에 실은 탭 수
  };
}
