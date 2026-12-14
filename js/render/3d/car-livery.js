// 3D-2 차량 리버리 (색 자료). 형상(car-model.js)과 분리해 두어, 형상은 그대로 두고 색·무늬만 바꿔 끼운다.
// - 지금은 플레이어 기본 리버리 1종만 있다 (Codex·사용자 협의 대표색 청록 #00CCCA). 8종 리버리는 다음 작업에서 이 자료에 더한다.
// - 칸(slot) 이름은 car-model.js CAR_SLOTS 와 같다. 무늬(pattern)는 다음 작업에서 칸별 규칙으로 더할 자리다.
// - 카본·타이어 색은 제안값이다.
export const LIVERIES = Object.freeze({
  teal: Object.freeze({
    name: '청록 (플레이어 기본)',
    slots: Object.freeze({
      body: '#00CCCA',   // 대표 색 (협의값)
      nose: '#F5F5F5',   // 흰 중앙 쐐기 노즈 (흰색 값은 결승선·거리판 흰색과 같음)
      carbon: '#1C1F25', // 카본 블랙 계열: 헤일로·서스펜션·바닥·날개 판 (제안)
      tire: '#121316',   // 검은 슬릭 타이어 (제안)
      mirror: '#00CCCA', // 청록 사이드미러 (협의값)
    }),
    pattern: null,
  }),
});
export const DEFAULT_LIVERY = 'teal';
