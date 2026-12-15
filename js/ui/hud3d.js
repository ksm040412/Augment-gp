// 3D 주행 임시 HUD(계기판) 글자 계산 (3D-3c). DOM·Three.js 없이 Node 에서 검사한다 (tests/stage3d-3c.test.mjs).
// - 기존 물리·경기 상태를 읽어 글자로 바꾸기만 한다. 경기 계산·랩 판정은 바꾸지 않는다 (js/sim 그대로).
// - 물리에 없는 값(기어·RPM)은 만들지 않는다. 공식 HUD 디자인(증강 카드 칸 등)은 해당 단계에서 한다.

// HUD 를 보여 주는 시점 (제안: T-Cam·콕핏 둘 다. 3D-3b 에서는 콕핏만이었다)
export const HUD_VIEWS = Object.freeze(['tcam', 'cockpit']);
export const showsHud = (view) => HUD_VIEWS.includes(view);

// 랩 칸 문구 (제안). Codex 3D-3b 검토 P3: 결승선을 처음 넘기 전 주행 중(67km/h)에도 '출발 전'이 보였다.
// - 출발 신호 잠금(session.locked, 2-1b 경기에서만 켜짐) → '출발 대기'
// - 잠금이 없고 결승선을 아직 넘지 않음(started false: 단독 주행은 결승선 20m 뒤에서 시작) → '결승선 전'
// - 결승선을 넘은 뒤 → '랩 (완료 랩 + 1)'
export function lapLabel({ locked = false, started = false, lap = 0 } = {}) {
  if (locked) return '출발 대기';
  if (!started) return '결승선 전';
  return `랩 ${lap + 1}`;
}

// 뒤로 움직이는지 (앞 방향 속도 < −0.05 m/s, 3D-3b 와 같은 기준)
export const REVERSE_BELOW = -0.05;

// 계기판 한 번 그릴 글자 모음. view = sessionView 결과(speed·forward·lap·started), ui = 화면 상태(정지·자동 가속)
export function dashState(view, { locked = false, paused = false, autoAccel = false } = {}) {
  return {
    speed: String(Math.round(Math.abs(view.speed) * 3.6)), // km/h = 속력 m/s × 3.6 반올림
    lap: lapLabel({ locked, started: view.started, lap: view.lap }),
    rev: view.forward < REVERSE_BELOW,
    paused: !!paused,
    auto: !!autoAccel,
  };
}
