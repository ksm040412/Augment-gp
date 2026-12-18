// 3D-4 성능 검증 도구 단위 검사 (화면 없이). js/ui/perf3d.js 는 순수 함수다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PERF_SECONDS, PERF_MIN_FPS, PERF_PASS, PERF_TARGET, DEFAULT_DPR, perfOptions, mockSlots, MOCK_GRID, createPerfMeter, PERF_WINDOW_MS, perfVerdict, perfLine } from '../js/ui/perf3d.js';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { offsetPoint, offsetPointAt } from '../js/render/3d/track-geometry.js';
import { smoothHeading } from '../js/render/3d/chase-camera.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const P = (q) => new URLSearchParams(q);

test('PRD 15쪽 성능 기준 값: 60초 중 30FPS 이상 57개, 목표 60', () => {
  assert.equal(PERF_SECONDS, 60); assert.equal(PERF_MIN_FPS, 30); assert.equal(PERF_PASS, 57); assert.equal(PERF_TARGET, 60);
  assert.match(read('../docs/PRD.md'), /8대 주행 60초 중 1초 단위 FPS가 30 이상인 구간이 57개 이상/);
});

test('주소 옵션: 기본은 지금 화면 그대로(측정 끔·1대·해상도 1.5), 잘못된 값은 기본', () => {
  assert.deepEqual(perfOptions(P('')), { perf: false, mock: 1, dpr: DEFAULT_DPR });
  assert.equal(DEFAULT_DPR, 1.5);
  assert.deepEqual(perfOptions(P('perf=1&mock=8&dpr=1')), { perf: true, mock: 8, dpr: 1 });
  assert.equal(perfOptions(P('dpr=2')).dpr, 2);
  for (const bad of ['dpr=3', 'dpr=0', 'dpr=abc', 'dpr=1.25']) assert.equal(perfOptions(P(bad)).dpr, 1.5, bad);
  for (const bad of ['mock=9', 'mock=0', 'mock=1', 'mock=x']) assert.equal(perfOptions(P(bad)).mock, 1, bad);
  assert.equal(perfOptions(P('perf=yes')).perf, false);
});

test('모형 차 자리: 8대면 7자리, 2열·앞쪽, 도로 반폭 안', () => {
  const s = mockSlots(8);
  assert.equal(s.length, 7);
  assert.deepEqual(s.map((x) => x.ahead), [12, 12, 21, 21, 30, 30, 39]);
  assert.ok(s.every((x) => Math.abs(x.lateral) === MOCK_GRID.lateral));
  assert.equal(mockSlots(1).length, 0);
  const def = JSON.parse(read('../data/tracks.json')).tracks['harbor-ring'];
  const track = buildTrack(def);
  const minHw = Math.min(...track.hw);
  assert.ok(MOCK_GRID.lateral + 1.0 < minHw, `옆 ${MOCK_GRID.lateral}m + 차 반폭 약 1m < 최소 반폭 ${minHw}m`);
});

// 가상 시간으로 프레임을 넣는다: fps 로 일정하게 그리되, gaps = [[시작ms, 끝ms)] 동안은 프레임이 없다 (주 스레드 멈춤 흉내).
// inactive = [[시작, 끝)] 동안 그린 프레임은 '측정 제외 상태'(정지·세로·안내창). 측정 시작 t0 = 1000.3ms (구간 경계가 프레임 시각과 겹치지 않게 조금 어긋남)
function simulate({ fps, ms = 70000, gaps = [], inactive = [], meter = createPerfMeter(), t0 = 1000.3, hide = null }) {
  meter.start(t0);
  const inside = (t, list) => list.some(([a, b]) => t >= t0 + a && t < t0 + b);
  let hidden = false;
  for (let k = 0; ; k++) {
    const t = t0 + (k * 1000) / fps;
    if (t > t0 + ms) break;
    if (hide && !hidden && t >= t0 + hide[0] && t < t0 + hide[1]) { meter.suspend(t); hidden = true; }
    if (hidden) { if (t >= t0 + hide[1]) { meter.resume(t); hidden = false; } else continue; }
    if (inside(t, gaps)) continue;
    meter.frame(t, !inside(t, inactive));
  }
  return meter;
}

test('측정기: 고정 1000ms 구간, 판정은 반올림 전 값 (Codex v0.2.25 P1 재현 상황)', () => {
  assert.equal(PERF_WINDOW_MS, 1000);
  const s60 = simulate({ fps: 60 }).result();
  assert.deepEqual([s60.seconds, s60.atLeast30, s60.pass], [60, 60, true], '안정 60FPS');
  const s30 = simulate({ fps: 30 }).result();
  assert.deepEqual([s30.seconds, s30.atLeast30, s30.pass], [60, 60, true], '안정 30FPS = 기준선 통과');
  const m296 = simulate({ fps: 29.6 }), r296 = m296.result();
  assert.ok(m296.samples.every((f) => f === 29 || f === 30), '29.6FPS 구간 프레임 수는 29 또는 30 (반올림 없음)');
  assert.deepEqual([r296.seconds, r296.atLeast30, r296.pass], [60, 36, false], '지속 29.6FPS → 36/60 미달 (이전 방식은 60/60 통과)');
  // 60FPS 도중 5.1초 프레임 공백 (10.0초 ~ 15.1초): 완전히 빈 구간 5개는 0 FPS 로 기록 → 55/60 미달 (이전 방식은 59/60 통과)
  const g = simulate({ fps: 60, gaps: [[10000, 15100]] }), rg = g.result();
  assert.equal(g.samples.filter((f) => f === 0).length, 5, '빈 구간 5개 = 0 FPS');
  assert.deepEqual([rg.seconds, rg.atLeast30, rg.pass], [60, 55, false]);
});

test('측정기: 56/60 미달, 57/60 통과 (가상 시간 프레임으로 경계 확인), 정확히 60개 뒤 판정', () => {
  // 3·4개 구간만 20FPS 처럼 프레임을 줄인다: 해당 구간 [k, k+1)초 동안 3프레임 중 2개를 건너뛴다
  const make = (bad) => {
    const meter = createPerfMeter(), t0 = 500.3;
    meter.start(t0);
    for (let k = 0; k <= 60 * 70; k++) {
      const t = t0 + (k * 1000) / 60, sec = Math.floor((t - t0) / 1000);
      if (sec < bad && k % 3 !== 0) continue;
      meter.frame(t, true);
    }
    return meter;
  };
  const p57 = make(3).result(), p56 = make(4).result();
  assert.deepEqual([p57.seconds, p57.atLeast30, p57.pass], [60, 57, true]);
  assert.deepEqual([p56.seconds, p56.atLeast30, p56.pass], [60, 56, false]);
  // 59개까지는 판정하지 않고, 60개가 차면 더 받지 않는다
  const m = createPerfMeter();
  m.start(0);
  for (let k = 0; k <= 59 * 60; k++) m.frame((k * 1000) / 60 + 0.5, true);
  assert.equal(m.result().seconds, 59); assert.equal(m.result().pass, null); assert.equal(m.done, false);
  for (let k = 59 * 60 + 1; k <= 90 * 60; k++) m.frame((k * 1000) / 60 + 0.5, true);
  assert.equal(m.samples.length, 60); assert.equal(m.done, true); assert.equal(m.result().pass, true);
  assert.equal(perfVerdict([...Array(57).fill(30), 29, 29, 29]).pass, true);
  assert.equal(perfVerdict([...Array(56).fill(30), 29.9, 29, 29, 29]).pass, false, '29.9 는 30 으로 올려 세지 않는다');
  assert.equal(perfVerdict(Array(61).fill(60)).pass, null, '정확히 60개일 때만 판정');
  const v = perfVerdict([60, 59, 30, 20]);
  assert.deepEqual([v.seconds, v.atLeast30, v.at60, v.avg, v.min, v.pass], [4, 3, 2, 42.3, 20, null]);
});

test('측정기: 정지·세로·안내창 구간, 탭 숨김 구간은 빼고 이어서 60개를 모은다', () => {
  // 20.0 ~ 22.5초 정지(그리기는 계속, 측정 제외 상태): 걸친 구간 [20,21) [21,22) [22,23) 3개를 버린다
  const p = simulate({ fps: 60, inactive: [[20000, 22500]] });
  assert.equal(p.skipped, 3); assert.equal(p.samples.length, 60); assert.ok(p.samples.every((f) => f >= 59)); assert.equal(p.result().pass, true);
  // 30.2 ~ 35.7초 탭 숨김(프레임 없음): 숨김이 걸친 구간 [30,31)…[35,36) 6개를 0 FPS 로 세지 않고 버린다
  const h = simulate({ fps: 60, hide: [30200, 35700] });
  assert.equal(h.samples.filter((f) => f < 30).length, 0, '숨김 구간이 0 FPS 로 들어가지 않음');
  assert.equal(h.skipped, 6); assert.equal(h.samples.length, 60); assert.equal(h.result().pass, true);
  // 시작 전 프레임은 세지 않는다
  const m = createPerfMeter();
  m.frame(10, true); m.suspend(20); m.resume(30);
  assert.equal(m.started, false); assert.equal(m.samples.length, 0);
});

// 사건이 있는 가상 시간 재생 (Codex v0.2.26 검토 P2): events = [[ms, '정지'|'재개'|'숨김'|'복귀']], gaps = 프레임이 없는 [시작, 끝)
// 화면 쪽(view3d.js)처럼 상태가 바뀌는 순간 setExcluded·suspend·resume 을 부르고, 프레임마다 frame(t, 주행 중?) 을 부른다
function replay({ fps = 60, ms = 80000, events = [], gaps = [], t0 = 1000.3, startAt = 0 }) {
  const m = createPerfMeter();
  let paused = false, hidden = false, ei = 0;
  const ev = [...events].sort((x, y) => x[0] - y[0]);
  for (let k = 0; ; k++) {
    const t = t0 + (k * 1000) / fps;
    if (t > t0 + ms) break;
    while (ei < ev.length && t0 + ev[ei][0] <= t) {
      const [at, what] = ev[ei++], te = t0 + at;
      if (what === '정지' || what === '재개') { paused = what === '정지'; m.setExcluded(te, paused); }
      else if (what === '숨김') { hidden = true; m.suspend(te); }
      else { hidden = false; m.resume(te); }
    }
    if (t >= t0 + startAt) m.start(t0 + startAt);
    if (hidden || gaps.some(([a, b]) => t >= t0 + a && t < t0 + b)) continue;
    m.frame(t, !paused);
  }
  return m;
}

test('측정기 P2: 정지 중 프레임 공백은 0 FPS 로 세지 않고 제외, 주행 중 공백은 그대로 0 FPS', () => {
  // 20.0초 정지 → 21.0~26.1초 프레임 공백(정지 중) → 28.3초 재개: 걸친 구간 [20,21)…[28,29) 9개 제외, 0 FPS 없음 (이전 v0.2.26 은 0 FPS 4개)
  // (상태가 바뀐 순간이 든 구간은 버린다: 재개가 정확히 구간 시작 시각이어도 그 구간은 제외된다)
  const p = replay({ events: [[20000, '정지'], [28300, '재개']], gaps: [[21000, 26100]] });
  assert.equal(p.samples.filter((f) => f < 30).length, 0, '정지 중 공백이 0 FPS 로 들어가지 않음');
  assert.equal(p.skipped, 9); assert.equal(p.samples.length, 60); assert.equal(p.result().pass, true);
  // 정지 상태로 프레임이 하나도 오지 않은 채 공백이 시작돼도(정지 직후 멈춤) 같다
  const q = replay({ events: [[20000, '정지'], [27500, '재개']], gaps: [[20000.5, 25100]] });
  assert.equal(q.samples.filter((f) => f < 30).length, 0); assert.equal(q.skipped, 8);
  // 재개 뒤(주행 중) 공백은 0 FPS 로 기록: 재개 28.0초, 공백 30.0~35.1초 → 0 FPS 5개, 미달
  const r = replay({ events: [[20000, '정지'], [28000, '재개']], gaps: [[30000, 35100]] });
  assert.equal(r.samples.filter((f) => f === 0).length, 5); assert.equal(r.result().pass, false);
  // 공백이 재개를 걸쳐 끝나면(정지 25~ 공백 26~31.1, 재개 29.5): 재개 구간까지 제외, 재개 뒤 주행 중 빈 구간 [30,31) 하나만 0 FPS
  const s = replay({ events: [[25000, '정지'], [29500, '재개']], gaps: [[26000, 31100]] });
  assert.equal(s.samples.filter((f) => f === 0).length, 1); assert.equal(s.skipped, 5);
});

test('측정기 P2: 정지와 탭 숨김이 겹치거나 엇갈려도 제외 상태가 이어진다', () => {
  // 정지 20.2 → 숨김 21.5 → (숨김 중) 재개 23.0 → 복귀 25.4: [20,21)…[25,26) 6개 제외, 0 FPS 없음
  const a = replay({ events: [[20200, '정지'], [21500, '숨김'], [23000, '재개'], [25400, '복귀']] });
  assert.equal(a.samples.filter((f) => f < 30).length, 0); assert.equal(a.skipped, 6); assert.equal(a.result().pass, true);
  // 숨김 20.2 → 복귀 22.6 (아직 정지) → 정지 중 공백 23.0~27.1 → 재개 28.3: [20,21)…[28,29) 9개 제외
  const b = replay({ events: [[19000, '정지'], [20200, '숨김'], [22600, '복귀'], [28300, '재개']], gaps: [[23000, 27100]] });
  assert.equal(b.samples.filter((f) => f < 30).length, 0); assert.equal(b.skipped, 10, '[19,20) 정지 시작 구간 포함 10개'); assert.equal(b.result().pass, true);
  assert.equal(b.excluded, false); assert.equal(b.hidden, false);
  // 측정 시작 전부터 정지: 시작 구간부터 제외, 재개 구간까지 제외
  const c = replay({ events: [[0, '정지'], [2500, '재개']], startAt: 100 });
  assert.equal(c.skipped, 3); assert.equal(c.samples.filter((f) => f < 30).length, 0);
  // 같은 상태를 거듭 알려도(프레임마다 동기화) 구간을 더 버리지 않는다
  const m = createPerfMeter();
  m.start(0);
  for (let k = 0; k < 60 * 61; k++) { const t = (k * 1000) / 60 + 0.5; m.setExcluded(t, false); m.frame(t, true); }
  assert.equal(m.skipped, 0); assert.equal(m.samples.length, 60);
});

test('모형 차 위치 연속성 (사용자 실기기·Codex 분석): 진행 거리 보간으로 매 프레임 이어서 움직이고, 결승선에서도 끊기지 않는다', () => {
  const track = buildTrack(JSON.parse(read('../data/tracks.json')).tracks['harbor-ring']);
  for (const kmh of [66, 170]) {
    const ds = kmh / 3.6 / 60; // 60FPS 한 프레임 진행 거리
    for (const lateral of [-2.5, 2.5]) {
      let frozenOld = 0, frozenNew = 0, worst = 0, jumps = 0, prevOld = null, prev = null, prevH = null, maxTurn = 0;
      const start = track.length - 30; // 결승선(s = 0)을 넘어 한 바퀴 반
      for (let f = 0; f * ds < track.length * 1.5; f++) {
        const sAt = start + f * ds;
        const o = offsetPoint(track, poseAt(track, sAt).index, lateral), n = offsetPointAt(track, sAt, lateral), h = smoothHeading(track, sAt);
        if (prevOld && o.x === prevOld.x && o.y === prevOld.y) frozenOld += 1;
        if (prev) {
          const d = Math.hypot(n.x - prev.x, n.y - prev.y);
          if (d === 0) frozenNew += 1;
          worst = Math.max(worst, d / ds);
          if (d > ds * 1.6) jumps += 1; // 옆 2.5m 에서 가장 급한 코너도 한 프레임 이동은 진행 거리의 1.6배 안 (제안 한도)
          let dh = Math.abs(h - prevH); if (dh > Math.PI) dh = 2 * Math.PI - dh;
          maxTurn = Math.max(maxTurn, dh);
        }
        prevOld = o; prev = n; prevH = h;
      }
      assert.ok(frozenOld > 0, `옛 방식은 위치가 멈춘 프레임이 있다 (${kmh}km/h, ${frozenOld})`);
      assert.equal(frozenNew, 0, `${kmh}km/h 옆 ${lateral}m: 멈춘 프레임 0`);
      assert.equal(jumps, 0, `${kmh}km/h 옆 ${lateral}m: 순간 이동 0 (최대 ${worst.toFixed(2)}배)`);
      assert.ok(maxTurn < 0.05, `방향 변화 한 프레임 ${maxTurn.toFixed(4)} rad < 0.05`);
    }
  }
  // 코스 점 위에서는 기존 offsetPoint 와 같은 자리, 한 바퀴 차이 s 는 같은 자리
  for (const i of [0, 7, 123, track.count - 1]) {
    const a = offsetPoint(track, i, 2.5), b = offsetPointAt(track, track.cum[i], 2.5);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-9, `점 ${i}`);
  }
  const p = offsetPointAt(track, 12.3, -2.5), q = offsetPointAt(track, 12.3 + track.length, -2.5), r = offsetPointAt(track, 12.3 - track.length, -2.5);
  assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 1e-9 && Math.hypot(p.x - r.x, p.y - r.y) < 1e-9);
  // 장면은 모형 차에 연속 함수를 쓴다 (코스 점 index 위치 금지)
  const scene = read('../js/render/3d/harbor-scene.js');
  assert.match(scene, /p = offsetPointAt\(track, sAt, m\.lateral\)/);
  assert.doesNotMatch(scene, /offsetPoint\(track, poseAt\(track, sAt\)\.index/);
});

test('진단창 문구', () => {
  assert.match(perfLine(perfVerdict([])), /성능 측정: 대기/);
  assert.equal(perfLine(perfVerdict([60, 20])), '성능 측정 2/60초 · 30FPS 이상 1초 · 평균 40 · 최저 20');
  assert.match(perfLine(perfVerdict([29.6, 30])), /30FPS 이상 1초 · 평균 29\.8 · 최저 29\.6/, '표시만 반올림, 29.6 은 30 이상으로 세지 않음');
  assert.match(perfLine(perfVerdict(Array(60).fill(60))), /→ 기준 통과 \(57초 이상 필요\)$/);
  assert.match(perfLine(perfVerdict(Array(60).fill(20))), /→ 기준 미달/);
});

test('그리기·물리 분리: 모형 차는 장면에서만, js/sim 은 성능 도구를 모른다', () => {
  const scene = read('../js/render/3d/harbor-scene.js'), view = read('../js/ui/view3d.js');
  assert.match(scene, /mock = null/);
  assert.match(view, /mock: DRIVE && MOCK_COUNT > 1 \? mockSlots\(MOCK_COUNT\) : null/);
  assert.match(view, /const MOCK_COUNT = RACE \? 1 : PERF\.mock;/); // 2-2c: 8대 경기에서는 모형 차를 그리지 않는다 (실제 AI 와 중복 표시 방지)
  assert.match(view, /const MAX_DPR = PERF\.dpr;/);
  assert.match(view, /perfRec\.frame\(now, active && !selectionHeld\(\)\)/);
  assert.match(view, /function syncPerf\(\) \{ if \(perfRec\) perfRec\.setExcluded\(performance\.now\(\), paused \|\| portrait \|\| inputBlocked\(\) \|\| selectionHeld\(\) \|\| preparing\(\)\); \}/);
  assert.ok((view.match(/syncPerf\(\);/g) || []).length >= 3, '정지·세로 화면·안내창에서 상태를 알린다'); // 프레임 시각을 그대로 구간에 센다
  assert.match(view, /perfRec\.suspend\(performance\.now\(\)\)/); assert.match(view, /perfRec\.resume\(performance\.now\(\)\)/);
  assert.doesNotMatch(view, /perfRec\.add\(st\.fps\)/, '표시용 반올림 FPS 로 판정하지 않는다');
  for (const f of ['drive-loop.js', 'session.js', 'car.js', 'race.js']) assert.doesNotMatch(read(`../js/sim/${f}`), /perf3d|mock/i, f);
});
