// 3D-1 확인용 추적 카메라 계산 (그리기 전용, 순수 함수). Three.js·DOM 없음 → Node에서 화면 없이 검사한다.
// - 코스 중심선을 따라가는 '확인용' 카메라다. 3D-2의 실제 T-Cam은 차량 상태(위치·방향·속도) 기반으로 따로 만든다.
// - 물리용 poseAt 과 코스 자료는 바꾸지 않는다. 진행 방향만 그리기용으로 매끄럽게 다시 계산한다.
//
// 왜 필요한가 (Codex P1, 2026-12-14):
//   poseAt(track, s).heading 은 2m 구간마다 고정된 track.heading[i] 이다. 위치는 구간 안에서 보간되지만 방향은 구간 경계에서 갑자기 바뀐다.
//   카메라를 '방향 × 뒤쪽 거리'만큼 뒤에 두면 경계마다 카메라가 튄다 (순회 카메라 16m 뒤 → 최대 0.97m, s ≈ 948m 헤어핀).
// 해결: 앞뒤 ±HEADING_SPAN m 위치의 차이(중앙 차분)로 방향을 구한다. 위치가 연속이라 방향도 연속이다.
//   같은 조건에서 비교한 '인접 접선 보간'보다 화면 흔들림이 조금 더 작아 이 방식을 골랐다 (PROGRESS.md 기록).
import { poseAt } from '../../sim/track.js';

export const HEADING_SPAN = 2;   // m, 중앙 차분 앞뒤 거리 (제안, 코스 점 간격과 같음)
export const TOUR_SPEED = 40;    // m/s, 자동 순회 표시 속도 (제안, 약 144km/h). 물리 아님
export const CHASE = Object.freeze({ back: 24, up: 9, ahead: 25 });    // 확인용 지점 카메라 (제안)
export const TOUR_CAM = Object.freeze({ back: 16, up: 7, ahead: 30 }); // 순회 카메라 (제안, T-Cam 아님)

// 진행 거리 s 에서 그리기용 진행 방향(라디안). atan2 결과는 cos·sin 으로만 쓰므로 ±π 경계에서도 튀지 않는다.
// poseAt 이 s 를 한 바퀴 안으로 감아 주므로 결승선(s = 0) 앞뒤도 이어진다.
export function smoothHeading(track, s, span = HEADING_SPAN) {
  const b = poseAt(track, s - span), a = poseAt(track, s + span);
  return Math.atan2(a.y - b.y, a.x - b.x);
}

// 진행 거리 s 지점 뒤쪽 위에서 앞(s + ahead)을 보는 카메라. 결과는 평면 (x, y)와 높이.
// 카메라 위치는 s 만의 함수다 → 화면 프레임 수(30·60FPS)와 상관없이 같은 s 에서 같은 위치.
export function chaseCamera(track, s, c) {
  const p = poseAt(track, s), at = poseAt(track, s + c.ahead);
  const h = smoothHeading(track, s);
  return { x: p.x - Math.cos(h) * c.back, y: p.y - Math.sin(h) * c.back, height: c.up, lookX: at.x, lookY: at.y, heading: h };
}

// 순회 진행 거리를 dt 초만큼 앞으로 (한 바퀴 안으로 감음)
export function advanceTour(track, s, dt) {
  const n = s + dt * TOUR_SPEED;
  return ((n % track.length) + track.length) % track.length;
}
