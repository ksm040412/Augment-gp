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

// 60초 기록기: 1초 FPS 를 차례로 넣는다. 다 차면 더 받지 않는다
export function createPerfRecorder(seconds = PERF_SECONDS) {
  const samples = [];
  return {
    add(fps) { if (samples.length < seconds && Number.isFinite(fps)) samples.push(Math.round(fps)); return samples.length; },
    get done() { return samples.length >= seconds; },
    get samples() { return [...samples]; },
    result() { return perfVerdict(samples, seconds); },
  };
}

// 판정: 60개를 다 모았을 때만 pass 가 true/false, 모으는 중이면 null
export function perfVerdict(samples, seconds = PERF_SECONDS) {
  const n = samples.length;
  const ok = samples.filter((f) => f >= PERF_MIN_FPS).length;
  const avg = n ? Math.round((samples.reduce((a, b) => a + b, 0) / n) * 10) / 10 : null;
  const min = n ? Math.min(...samples) : null;
  const at60 = samples.filter((f) => f >= PERF_TARGET - 1).length; // 목표 60 (반올림 오차 1 허용, 제안)
  return { seconds: n, need: seconds, atLeast30: ok, at60, avg, min, pass: n >= seconds ? ok >= PERF_PASS : null };
}

// 진단창 한 줄
export function perfLine(r) {
  if (!r.seconds) return `성능 측정: 대기 (주행이 시작되면 ${r.need}초 기록)`;
  const head = `성능 측정 ${r.seconds}/${r.need}초 · 30FPS 이상 ${r.atLeast30}초 · 평균 ${r.avg} · 최저 ${r.min}`;
  if (r.pass === null) return head;
  return `${head} → ${r.pass ? '기준 통과' : '기준 미달'} (${PERF_PASS}초 이상 필요)`;
}
