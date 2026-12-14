// 화면 크기 구분 (제안). 짧은 변이 600 CSS px 미만이면 휴대폰 크기로 보고 작은 화면 배치를 쓴다.
// iPad(짧은 변 744px 이상)·PC(창 높이 600px 이상)는 기존 배치 그대로다. css/main.css 의 @media 와 같은 기준.
export const COMPACT_SIDE = 600;
export const isCompactScreen = (w, h) => Math.min(w, h) < COMPACT_SIDE;
// 작은 화면 중에서도 세로가 매우 낮은 화면(예: 667×280, 제안: 높이 320px 미만).
// 아래 조작 버튼(왼쪽 위 끝 = 높이 − 116, 제동 위 끝 = 높이 − 148)과 기록 상자 아래 글씨 줄·출발 신호 상자가 겹치므로
// 이때만 글씨 줄을 기록 상자 안 한 줄로 줄이고, 출발 신호 상자를 낮게 만든다. 속도·랩·출발 신호는 그대로 보인다.
export const LOW_HEIGHT = 320;
export const isLowScreen = (w, h) => isCompactScreen(w, h) && h < LOW_HEIGHT;
