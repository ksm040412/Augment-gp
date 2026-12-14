// 화면 크기 구분 (제안). 짧은 변이 600 CSS px 미만이면 휴대폰 크기로 보고 작은 화면 배치를 쓴다.
// iPad(짧은 변 744px 이상)·PC(창 높이 600px 이상)는 기존 배치 그대로다. css/main.css 의 @media 와 같은 기준.
export const COMPACT_SIDE = 600;
export const isCompactScreen = (w, h) => Math.min(w, h) < COMPACT_SIDE;
