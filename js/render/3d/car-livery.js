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
  'car-1': rival('임시 빨강 (크레스트윈드)', '#E0403A'),
  'car-2': rival('임시 주황 (아이언헤론)', '#F28C28'),
  'car-3': rival('임시 노랑 (문레이크)', '#E9C53A'),
  'car-4': rival('임시 파랑 (스톰페더)', '#3A6FE0'),
  'car-5': rival('임시 보라 (오로라폭스)', '#8E5BD9'),
  'car-6': rival('임시 분홍 (그레이릿지)', '#D9529B'),
  'car-7': rival('임시 은색 (솔트핀치)', '#9AA3AD'),
});

// 2-2d 바퀴 색 (제안). 8대 모두 같은 바퀴라 형상 하나를 함께 쓴다 (car-wheels.js, 칸 이름 WHEEL_SLOTS).
// 검은 슬릭(tire)은 차 리버리 타이어 색 그대로다. 옆면 회전 표시(mark)·윗면 명암(tread)은 은은하게(어두운 회색),
// 휠은 어두운 금속(hub)과 그 사이 틈(hubGap), 가운데 너트(nut)는 밝은 회색. 실제 브랜드 글자·로고는 없다.
// 빠르게 돌 때는 무늬 대신 그 평균색(…Blur)으로 그린다 → 고속 역회전 착시·깜빡임을 줄인다 (car-wheels.js WHEEL_SPIN).
const hex = (v) => [1, 3, 5].map((k) => parseInt(v.slice(k, k + 2), 16));
const mix = (a, b, t) => `#${hex(a).map((x, k) => Math.round(x + (hex(b)[k] - x) * t).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const TIRE = LIVERIES.teal.slots.tire, TREAD = '#1E2026', MARK = '#34373E', HUB = '#5A616B', HUB_GAP = '#17191D';
export const WHEEL_LOOK = Object.freeze({
  tire: TIRE,         // 슬릭 고무 (차 리버리 타이어 색)
  tread: TREAD,       // 윗면 띠 명암 (한 칸 걸러, 제안)
  mark: MARK,         // 옆면 회전 표시 3칸 (제안)
  hub: HUB,           // 휠 살 (6개, 제안)
  hubGap: HUB_GAP,    // 휠 살 사이 (제안)
  nut: '#9AA1AA',     // 가운데 너트 (제안)
  treadBlur: mix(TIRE, TREAD, 0.5),  // 윗면 띠 평균 (두 칸 중 한 칸)
  markBlur: mix(TIRE, MARK, 0.25),   // 옆면 평균 (12칸 중 3칸)
  hubBlur: mix(HUB_GAP, HUB, 0.5),   // 휠 평균 (12칸 중 6칸)
});

// 블렌더 레이싱카(art/ag07/race-car.glb) 부품별 바탕색·거칠기·금속도 (제안). 팀 색 여섯 칸은 car-model.json 을 그대로 쓴다.
export const RACE_CAR_FINISH = Object.freeze({
  carbon: ['#2C343B', .36, .14], halo: ['#1B2025', .38, .12], satin: ['#22282E', .46, .12], weave: ['#364049', .32, .16],
  rubber: ['#17191C', .86, 0], pad: ['#23272C', .96, 0], gap: ['#0A0D10', .9, 0], open: ['#06090C', .85, 0],
  metal: ['#A3ABB0', .27, .88], metalDark: ['#444A52', .33, .74], titan: ['#A09C96', .32, .88],
  hot: ['#8D7F74', .34, .90], spoke: ['#8E969E', .32, .42], nut: ['#C7362F', .34, .55],
  tireWear: ['#202227', .97, 0], tireScrub: ['#1A1C20', .74, 0],   // 어깨의 마른 띠, 가운데 닳은 띠 (둥근 띠라 돌아도 깜빡이지 않는다)
  spinDisc: ['#454B52', .50, .50],                                  // 빠르게 돌 때만 펴지는 휠 살 평균 원판
  glassy: ['#0A1016', .08, .1], lamp: ['#E83B42', .30, .05],
});

// 2-3a 충돌하지 않는 차(복구 고스트·완주)의 그림 (제안): 같은 리버리를 반투명으로 그리고 바퀴는 그리지 않는다.
// 경기 계산의 상태(ghost·finished)를 그대로 보여 주기만 한다. 2D 화면은 track-view.js GHOST_ALPHA(같은 0.4).
export const GHOST_LOOK = Object.freeze({ opacity: 0.4 });
