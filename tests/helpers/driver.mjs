// 검사 전용 자동 운전자 (게임 AI 아님, 배포 파일에 포함되지 않음).
// 사람처럼 디지털 입력(-1/0/1, 0/1)만 낸다. 코스를 한 바퀴 돌 수 있는지와 랩 시간을 확인하는 데 쓴다.
import { poseAt } from '../../js/sim/track.js';

export function createTestDriver(track, P, { cornerMargin = 0.8, brakeMargin = 0.85 } = {}) {
  return function decide(session) {
    const { car } = session;
    const u = Math.max(0, car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading));
    // 조향: 앞쪽 중심선 지점을 향한다
    const look = poseAt(track, session.s + 8 + 0.35 * u);
    let diff = Math.atan2(look.y - car.y, look.x - car.x) - car.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const steer = Math.abs(diff) < 0.02 ? 0 : Math.sign(diff);
    // 속도: 앞으로 만날 굽은 곳에서 낼 수 있는 속도로 제동 거리를 계산
    const aLat = P.grip * cornerMargin;
    const brake = P.brakeDecel * brakeMargin;
    const horizon = (u * u) / (2 * brake) + 40;
    let target = P.vmax;
    for (let d = 0; d <= horizon; d += 4) {
      const i = poseAt(track, session.s + d).index;
      const k = Math.abs(track.curvature[i]);
      if (k < 1e-4) continue;
      const vCorner = Math.sqrt(aLat / k);
      target = Math.min(target, Math.sqrt(vCorner * vCorner + 2 * brake * d));
    }
    if (u > target + 1) return { steer, throttle: 0, brake: 1 };
    if (u < target) return { steer, throttle: 1, brake: 0 };
    return { steer, throttle: 0, brake: 0 };
  };
}
