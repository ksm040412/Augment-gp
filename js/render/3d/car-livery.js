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

// 2-2c 임시 경쟁 차 색 (제안, 차량 간 구분용). 팀(teams.js) 차량 ID 마다 몸체·미러 색만 다르고 나머지 칸은 플레이어와 같다.
// 실제 팀 색·무늬 디자인은 뒤 단계에서 정한다. 플레이어 청록(#00CCCA)과 겹치지 않는 색만 쓴다.
const rival = (name, body) => Object.freeze({ name, slots: Object.freeze({ ...LIVERIES.teal.slots, body, mirror: body }), pattern: null });
export const RIVAL_LIVERIES = Object.freeze({
  'car-1': rival('임시 빨강 (팀 A)', '#E0403A'),
  'car-2': rival('임시 주황 (팀 B)', '#F28C28'),
  'car-3': rival('임시 노랑 (팀 C)', '#E9C53A'),
  'car-4': rival('임시 파랑 (팀 D)', '#3A6FE0'),
  'car-5': rival('임시 보라 (팀 E)', '#8E5BD9'),
  'car-6': rival('임시 분홍 (팀 F)', '#D9529B'),
  'car-7': rival('임시 은색 (팀 G)', '#9AA3AD'),
});
