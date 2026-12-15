// 3D-4 성능 검증 도구 (순수 함수, 화면·시계 없음 → Node 에서 검사한다).
// - PRD 15쪽 성능 기준: 8대 주행 60초 중 1초 단위 FPS 가 30 이상인 구간이 57개 이상. 목표 60 FPS.
// - 모형 8대(PRD 14쪽 '동일 모델을 반복 배치해 예비 측정'): 내 차 + 같은 모형 7대를 그림으로만 세운다.
//   경기 계산·AI·차량 목록과 연결하지 않는다. 실제 경쟁 주행 측정은 2단계 통합 뒤 다시 한다(PRD 14쪽).
// - 저사양 시험(PRD 14쪽 '해상도부터 줄인다'): 렌더링 해상도 상한을 주소로 고른다.

export const PERF_SECONDS = 60;  // PRD 15쪽
export const PERF_MIN_FPS = 30;  // PRD 15쪽
export const PERF_PASS = 57;     // PRD 15쪽: 60개 중 57개 이상
export const PERF_TARGET = 60;   // PRD 15쪽 목표

export const DPR_CHOICES = Object.freeze([1, 1.5, 2]); // 해상도 상한 선택지 (제안, 3D-MIGRATION 2-8절 '2 → 1.5 → 1')
export const DEFAULT_DPR = 1.5;                       // 지금 기본값 그대로 (v0.2.5부터)
export const MOCK_MAX = 8;                            // 모형 시험 최대 대수 (PRD 2단계 8대)

// 주소 값 읽기. 잘못된 값은 기본으로 (perf: '1' = 60초 측정, mock: 2~8, dpr: 1·1.5·2)
export function perfOptions(params) {
  const get = (k) => (params && typeof params.get === 'function' ? params.get(k) : null);
  const m = Number.parseInt(get('mock'), 10);
  const d = Number(get('dpr'));
  return {
    perf: get('perf') === '1',
    mock: Number.isInteger(m) && m >= 2 && m <= MOCK_MAX ? m : 1,
    dpr: DPR_CHOICES.includes(d) ? d : DEFAULT_DPR,
  };
}

// 모형 차 배치 (제안): 내 차 진행 거리 앞쪽에 2열로. i = 1..count-1 → { ahead m, lateral m }.
// 앞 12m 부터 9m 간격, 좌우 ±2.5m (도로 반폭 안). 두 시점 모두 화면 안에 들어오는 거리
export const MOCK_GRID = Object.freeze({ first: 12, gap: 9, lateral: 2.5 });
export function mockSlots(count, g = MOCK_GRID) {
  const out = [];
  for (let i = 1; i < count; i++) {
    const row = Math.floor((i - 1) / 2);
    out.push({ ahead: g.first + row * g.gap, lateral: (i % 2 ? -1 : 1) * g.lateral });
  }
  return out;
}

// 60초 측정기 (Codex v0.2.25 검토 P1 반영): 측정 시작 시각 t0 부터 고정 1000ms 구간 [t0 + k·1000, t0 + (k+1)·1000) 으로 나눈다.
// - 구간마다 그 안에 그린 프레임 수를 센다. 구간 FPS = 프레임 수 × 1000 / 구간 길이 (반올림하지 않는다. 표시용 반올림은 perfLine 만).
// - 프레임이 하나도 없는 구간도 0 FPS 로 기록한다 (프레임 공백을 놓치지 않게). 구간은 다음 프레임이 오거나 suspend/resume 될 때 닫힌다.
// - 제외: 측정하면 안 되는 상태(정지·세로 화면·안내창 = setExcluded, 탭 숨김·화면 손실 = suspend~resume)가 걸치거나 이어진 구간은
//   프레임 도착과 관계없이 기록하지 않는다 (v0.2.26 Codex P2: 정지 중 프레임 공백이 0 FPS 로 들어가던 문제). 주행 중 프레임 공백만 0 FPS.
// - 유효 구간이 정확히 seconds 개 모이면 끝나고, 그 뒤 값은 받지 않는다. 시간 t 는 ms (requestAnimationFrame 시각과 같은 기준).
// 화면·시계를 쓰지 않는 순수 객체라 가상 시간으로 검사한다 (tests/stage3d-4.test.mjs).
export const PERF_WINDOW_MS = 1000;
export function createPerfMeter({ seconds = PERF_SECONDS, windowMs = PERF_WINDOW_MS } = {}) {
  const samples = [];
  let started = false;
  // 측정 제외 상태 두 가지 (Codex v0.2.26 검토 P2): 상태가 이어지는 동안의 구간은 프레임이 오든 안 오든 버린다.
  // excluded = 정지·세로 화면·안내창(그리기는 계속될 수 있음), hidden = 탭 숨김·화면 손실(그리기 멈춤). 둘이 겹쳐도 하나만 풀리면 여전히 제외
  let excluded = false, hidden = false;
  let winStart = 0, count = 0, valid = true, skipped = 0;
  const done = () => samples.length >= seconds;
  const off = () => excluded || hidden;
  // t 이전에 끝난 구간을 차례로 닫는다. 제외 상태가 이어지는 동안 시작된 구간은 기록하지 않고 넘긴다
  function closeUntil(t) {
    while (t >= winStart + windowMs) {
      if (!done()) { if (valid && !off()) samples.push((count * 1000) / windowMs); else skipped += 1; }
      winStart += windowMs; count = 0; valid = !off();
    }
  }
  // 상태가 바뀌는 순간: 그때까지 끝난 구간은 예전 상태로 닫고, 바뀐 순간이 들어 있는 구간은 버린다
  function setState(t, kind, on) {
    on = !!on;
    if ((kind === 'hidden' ? hidden : excluded) === on) return;
    if (started) closeUntil(t);
    if (kind === 'hidden') hidden = on; else excluded = on;
    if (started) valid = false;
  }
  return {
    start(t) { if (!started) { started = true; winStart = t; count = 0; valid = !off(); } return started; },
    frame(t, active = true) {
      if (!started || done()) return;
      closeUntil(t);
      if (hidden || done()) return;
      count += 1;
      if (!active) valid = false; // 상태 알림이 늦어도 제외 상태로 그린 프레임이 든 구간은 버린다
    },
    setExcluded(t, on) { setState(t, 'excluded', on); },
    // 탭 숨김·화면 꺼짐 (suspend) ~ 복귀 (resume)
    suspend(t) { setState(t, 'hidden', true); },
    resume(t) { setState(t, 'hidden', false); count = 0; },
    get started() { return started; },
    get excluded() { return excluded; },
    get hidden() { return hidden; },
    get done() { return done(); },
    get samples() { return [...samples]; },
    get skipped() { return skipped; },
    result() { return perfVerdict(samples, seconds); },
  };
}

// 판정: 정확히 seconds 개를 모았을 때만 pass 가 true/false, 모으는 중이면 null. 기준 비교는 반올림 전 값으로 한다
export function perfVerdict(samples, seconds = PERF_SECONDS) {
  const n = samples.length;
  const ok = samples.filter((f) => f >= PERF_MIN_FPS).length;
  const avg = n ? Math.round((samples.reduce((a, b) => a + b, 0) / n) * 10) / 10 : null;
  const min = n ? Math.round(Math.min(...samples) * 10) / 10 : null; // 표시용 (판정에는 쓰지 않는다)
  const at60 = samples.filter((f) => f >= PERF_TARGET - 1).length; // 목표 60 참고 (60Hz 화면도 구간 경계에 따라 59~61 프레임이라 59 이상, 제안)
  return { seconds: n, need: seconds, atLeast30: ok, at60, avg, min, pass: n === seconds ? ok >= PERF_PASS : null };
}

// 진단창 한 줄
export function perfLine(r) {
  if (!r.seconds) return `성능 측정: 대기 (주행이 시작되면 ${r.need}초 기록)`;
  const head = `성능 측정 ${r.seconds}/${r.need}초 · 30FPS 이상 ${r.atLeast30}초 · 평균 ${r.avg} · 최저 ${r.min}`;
  if (r.pass === null) return head;
  return `${head} → ${r.pass ? '기준 통과' : '기준 미달'} (${PERF_PASS}초 이상 필요)`;
}
