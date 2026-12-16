// 차량 기본값. 단위: m, s, m/s, m/s².
// [PRD] 표시는 PRD 3쪽 기준값, 나머지는 Claude 제안값(1단계 조절 패널과 실기기 시험으로 조정).
export const DT = 1 / 60; // [PRD 8쪽] 초당 60회 고정 계산

export const CAR_SIZE = Object.freeze({ length: 5.0, width: 2.0 }); // [PRD 길이 약 5m] 폭은 제안

export const DEFAULT_CAR = Object.freeze({
  vmax: 300 / 3.6,        // [PRD] 최고속도 300km/h
  engineAccel: 9.6,       // 0→100km/h 약 3초가 되도록 맞춘 값 [PRD 목표 약 3초]
  brakeDecel: 20.5,       // 250→100km/h 약 2초가 되도록 맞춘 값 [PRD 목표 약 2초]
  rollDrag: 0.6,          // 가속을 떼었을 때 감속 (제안)
  airDrag: 0.0006,        // 속도² 비례 감속 (제안)
  reverseDelay: 0.5,      // [PRD] 정지 후 0.5초 더 누르면 후진
  reverseAccel: 4.0,      // 제안
  reverseMax: 8.0,        // 후진 최고 약 29km/h (제안)
  steerRise: 4.0,         // 조향이 끝까지 가는 속도 (1/초). 누른 시간에 따라 부드럽게 [PRD]
  steerReturn: 8.0,       // 손을 떼면 돌아오는 속도 (제안)
  steerSensitivity: 1.0,  // 조향 감도 배율 (1-2 조절 패널)
  minRadius: 7.0,         // 저속 최소 회전 반경 m (제안)
  maxYaw: 2.0,            // 최대 회전 속도 rad/s (제안)
  grip: 28.0,             // 아스팔트 횡그립 m/s² (약 2.9g, 제안)
  yawGripMargin: 1.1,     // 그립 한계를 조금 넘겨 미끄러질 여지 (제안)
  slideScrub: 0.4,        // 미끄러질 때 속도 손실 (제안)
  grassGrip: 0.5,         // 잔디 그립 배율 (제안)
  grassDrag: 18.0,        // 잔디 추가 감속 m/s² [PRD '급격히 떨어진다'] 값은 제안
  grassAccel: 0.5,        // 잔디 가속 배율 (제안)
  grassMaxSpeed: 90 / 3.6,// 잔디 위 사실상 상한 (제안)
  grassHighFactor: 1.5,   // 90km/h 초과 시 잔디 감속 배율 → 18×1.5 = 27m/s² (제안)
  grassLowFactor: 0.35,   // 90km/h 이하 잔디 감속 배율 최대치 → 6.3m/s² (제안)
  grassLowRamp: 12.0,     // 저속 잔디 저항이 최대가 되는 속도 m/s(약 43km/h). 그 아래는 속도에 비례 (v0.1.1 제안)
  offTrackDragScale: 1.0, // 코스 이탈 추가 감속 배율. 카드 C05(−50%)가 이 값을 0.5로 만든다
  wallSpeedKeep: 0.6,     // 벽에 닿으면 속도 60% 유지 (제안)
  wallBounce: 0.2,        // 벽 반대 방향 튕김 (제안)
  // 2-3a-2 충돌 스핀 회복 (모두 제안, 사용자 승인 체감 목표에 맞춘 초기값. 충돌이 없으면 쓰지 않는다)
  spinDamp: 4.0,          // 충돌 회전 각속도가 타이어 그립으로 줄어드는 정도 rad/s² (아스팔트·조향 없음). ω0²/(2×4) 만큼 돈다
  spinCounter: 1.0,       // 반대 조향(카운터 스티어) 끝까지: 줄어드는 정도 ×(1 + 1.0) — 조향 자체의 반대 회전과 함께 작용
  spinSame: 0.5,          // 회전 방향과 같은 조향 끝까지: 줄어드는 정도 ×(1 − 0.5) → 회복에 불리
  spinStop: 0.05,         // 이보다 느린 충돌 회전(rad/s)은 0 으로 끝낸다
  spinRecover: 1.0,       // 회복 배율 (증강 연결 지점, 지금은 1 = 효과 없음)
  spinResist: 1.0,        // 충돌로 받는 회전 배율 (증강 연결 지점, 지금은 1 = 효과 없음)
});

// 2-3a 충돌 위치 보정으로 앞으로 밀린 거리(session.pushAhead) 갚기 (제안, v0.2.39 Codex v0.2.38 P2):
// 실제 앞 방향 주행 거리의 release 비율만큼 조금씩 진행에 되돌린다(순간 순위 변화 없이 실제 위치로 수렴). 선을 실제 주행으로 넘으면 남은 값을 모두 해제.
export const PUSH = Object.freeze({ release: 0.1 });

export const RECOVERY = Object.freeze({
  behindCheckpoint: 15,   // 최근 체크포인트보다 15m 뒤 (제안)
  stuckSpeed: 1.0,        // m/s 미만이면 멈춘 것으로 봄 (제안)
  stuckTime: 3.0,         // 잔디·벽에서 3초 멈추면 자동 복구 (제안)
});
