// 3D-1 순회 카메라 안정화 검사 (화면·WebGL 없이 Node에서 실행). 지시서 5-B 카메라 연속성 수치 검사.
// - js/render/3d/chase-camera.js 의 카메라 위치가 코스 구간 경계·결승선·±π 방향 경계에서 이어지는지 본다.
// - 연석 포함 화면 투영: Three.js(저장소 안 vendor 파일)의 카메라로 도로·연석 경계가 프레임마다 화면에서 얼마나 움직이는지 잰다.
// - 비교용 '이전 방식'(구간 heading 그대로)도 같은 조건으로 재서, 이 검사가 실제로 튐을 잡아낸다는 것을 함께 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three/three.module.js';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { curbPlan, roadProfile, offsetPoint, buildTrackGeometry, geometryTotals } from '../js/render/3d/track-geometry.js';
import { chaseCamera, smoothHeading, advanceTour, TOUR_CAM, CHASE, TOUR_SPEED, HEADING_SPAN } from '../js/render/3d/chase-camera.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const plan = curbPlan(track);
const L = track.length, N = track.count;
const wrap = (s) => ((s % L) + L) % L;

// 이전 방식 (v0.2.10까지): 구간마다 고정된 물리 heading 으로 뒤쪽에 둔다. 비교용으로만 여기 남긴다.
function legacyCamera(s, c) {
  const p = poseAt(track, s), at = poseAt(track, s + c.ahead);
  return { x: p.x - Math.cos(p.heading) * c.back, y: p.y - Math.sin(p.heading) * c.back, height: c.up, lookX: at.x, lookY: at.y };
}
const camGap = (f, s, e = 1e-6) => { const a = f(s - e), b = f(s + e); return Math.hypot(a.x - b.x, a.y - b.y); };
function worstBoundary(f) {
  let w = { d: 0, s: 0 };
  for (let i = 0; i < N; i++) { const d = camGap(f, track.cum[i]); if (d > w.d) w = { d, s: track.cum[i] }; }
  return w;
}

// 화면 투영 (Codex 조건): 1194×834, FOV 60°, s + 8m 의 도로 오른쪽 끝·오른쪽 연석 안쪽 끝, 형상 정점 사이 선형 보간
const W = 1194, H = 834;
const cam3 = new THREE.PerspectiveCamera(60, W / H, 0.5, 4000);
function edgeAt(s, which) {
  const p = poseAt(track, s), i = p.index, k = (i + 1) % N;
  const t = (wrap(s) - track.cum[i]) / (track.cum[i + 1] - track.cum[i]);
  const a = offsetPoint(track, i, roadProfile(track, plan, i)[which]), b = offsetPoint(track, k, roadProfile(track, plan, k)[which]);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
function screenX(q, pt) {
  cam3.position.set(q.x, q.height, q.y); cam3.up.set(0, 1, 0); cam3.lookAt(q.lookX, 0, q.lookY); cam3.updateMatrixWorld();
  return ((new THREE.Vector3(pt.x, 0, pt.y).project(cam3).x + 1) / 2) * W;
}
// 연석 안쪽 끝(curbR)은 연석 폭이 다 찬 곳에서만 잰다: 연석 시작·끝의 좁아지는 칸(taper)에서는
// 연석 모양 자체가 옆으로 움직이므로(카메라 흔들림이 아님) 그 프레임은 빼고, 빼기 전 값(withTaper)도 함께 돌려준다.
const fullCurb = (s) => { const i = poseAt(track, s).index, k = (i + 1) % N; return plan.right[i] > 0 && plan.right[i] === plan.right[k] && plan.right[i] === Math.max(...plan.runs.filter((r) => r.side === 'right').map((r) => r.width).filter((w) => Math.abs(w - plan.right[i]) < 1e-9)); };
// from~to 구간을 fps 로 순회할 때 각 경계의 프레임 간 수평 이동 최댓값과 2차 차분 최댓값 (px)
function screenMotion(f, fps, from, to, edges = ['edgeR', 'curbR']) {
  const xs = Object.fromEntries(edges.map((e) => [e, []])), ok = [];
  for (let s = from; s <= to + 1e-9; s += TOUR_SPEED / fps) { const q = f(s); ok.push(fullCurb(s + 8)); for (const e of edges) xs[e].push(screenX(q, edgeAt(s + 8, e))); }
  const stat = (a, use) => {
    let d1 = 0, d2 = 0;
    for (let k = 1; k < a.length; k++) if (use(k) && use(k - 1)) d1 = Math.max(d1, Math.abs(a[k] - a[k - 1]));
    for (let k = 2; k < a.length; k++) if (use(k) && use(k - 1) && use(k - 2)) d2 = Math.max(d2, Math.abs(a[k] - 2 * a[k - 1] + a[k - 2]));
    return { move: d1, jerk: d2 };
  };
  const out = {};
  for (const e of edges) {
    out[e] = e.startsWith('curb') ? { ...stat(xs[e], (k) => ok[k]), withTaper: stat(xs[e], () => true), frames: ok.filter(Boolean).length } : stat(xs[e], () => true);
  }
  return out;
}
const tour = (s) => chaseCamera(track, s, TOUR_CAM);
const old = (s) => legacyCamera(s, TOUR_CAM);
const fmt = (m) => Object.entries(m).map(([e, v]) => `${e === 'edgeR' ? '도로' : '연석'} 이동 ${v.move.toFixed(2)}px·2차 ${v.jerk.toFixed(2)}px${v.withTaper ? ` (폭 다 찬 프레임 ${v.frames}개, 연석 시작 좁아지는 칸 포함 시 이동 ${v.withTaper.move.toFixed(2)}px·2차 ${v.withTaper.jerk.toFixed(2)}px)` : ''}`).join(', ');

// 기준 (제안): Codex 중앙 차분 측정값(60FPS 이동 2.94px·2차 0.62px, 30FPS 이동 5.77px)에 여유를 둔 값.
// 이전 방식(60FPS 이동 11.6px·2차 13.3px)은 넘는다. 수치를 코드에 맞추지 않도록 측정값을 함께 출력한다.
const LIMIT = { 60: { move: 4, jerk: 1 }, 30: { move: 7, jerk: 2 } };
const GAP_LIMIT = 1e-3; // m, 구간 경계 카메라 위치 불연속 허용 (제안, 1mm)

test('카메라 연속성: 코스 1,151개 구간 경계 모두에서 순회 카메라 위치가 이어진다 (이전 방식의 0.97m 튐 재현 포함)', () => {
  assert.equal(N, 1151);
  const before = worstBoundary(old), after = worstBoundary(tour);
  console.log(`  구간 경계 최대 불연속 — 이전 ${before.d.toFixed(6)}m @ s=${before.s.toFixed(6)}, 지금 ${after.d.toFixed(6)}m @ s=${after.s.toFixed(6)}`);
  assert.ok(Math.abs(before.d - 0.968753) < 1e-5 && Math.abs(before.s - 948.170232) < 1e-5, `Codex 측정 재현: ${before.d} @ ${before.s}`);
  assert.ok(after.d < GAP_LIMIT, `지금 방식 ${after.d}m`);
  // 확인용 지점 카메라(직선·좌우 코너)도 같은 계산을 쓴다
  const spot = worstBoundary((s) => chaseCamera(track, s, CHASE));
  assert.ok(spot.d < GAP_LIMIT, `지점 카메라 ${spot.d}m`);
});

test('카메라 연속성: 결승선(s = 0) 통과 전후와 ±π 방향 경계에서 튐 없음', () => {
  // 결승선: 바로 앞·뒤
  assert.ok(Math.hypot(tour(L - 1e-6).x - tour(1e-6).x, tour(L - 1e-6).y - tour(1e-6).y) < GAP_LIMIT);
  assert.ok(camGap(tour, 0) < GAP_LIMIT && camGap(tour, L) < GAP_LIMIT);
  // 결승선 ±10m를 1cm 간격으로: 한 걸음 이동이 코스 다른 곳 최대 비율을 넘지 않는다
  const ratio = (from, to, step = 0.01) => { let r = 0; for (let s = from; s < to; s += step) { const a = tour(s), b = tour(s + step); r = Math.max(r, Math.hypot(a.x - b.x, a.y - b.y) / step); } return r; };
  const atFinish = ratio(-10, 10), overall = ratio(20, L - 20, 0.5);
  console.log(`  결승선 ±10m 카메라 이동/진행 비 최대 ${atFinish.toFixed(3)} (코스 나머지 최대 ${overall.toFixed(3)})`);
  assert.ok(atFinish <= overall + 0.05, `${atFinish} > ${overall}`);
  // ±π: 이 코스의 물리 heading 은 ±π 를 지나는 점이 있다. 그 구간 경계에서도 이어지는지 따로 확인
  const piIdx = [];
  for (let i = 0; i < N; i++) { const k = (i + 1) % N; if (Math.abs(track.heading[i] - track.heading[k]) > Math.PI) piIdx.push(k); }
  assert.ok(piIdx.length >= 1, '±π 를 지나는 구간이 있어야 검사가 의미 있음');
  for (const k of piIdx) {
    const s = track.cum[k];
    assert.ok(camGap(tour, s) < GAP_LIMIT, `±π 경계 s=${s}`);
    const h1 = smoothHeading(track, s - 0.01), h2 = smoothHeading(track, s + 0.01);
    assert.ok(Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) < 0.01, `방향 차 ${h2 - h1}`);
  }
  console.log(`  ±π 방향 경계 ${piIdx.length}곳 확인`);
});

test('카메라 연속성: 1번 헤어핀 920~1040m 화면 투영 — 도로·연석 경계 프레임 간 이동과 2차 차분 (30·60FPS)', () => {
  for (const fps of [60, 30]) {
    const b = screenMotion(old, fps, 920, 1040), a = screenMotion(tour, fps, 920, 1040);
    console.log(`  ${fps}FPS 이전: ${fmt(b)}`);
    console.log(`  ${fps}FPS 지금: ${fmt(a)}`);
    for (const e of ['edgeR', 'curbR']) {
      assert.ok(a[e].move <= LIMIT[fps].move && a[e].jerk <= LIMIT[fps].jerk, `${fps}FPS ${e} ${JSON.stringify(a[e])}`);
      assert.ok(b[e].jerk > LIMIT[fps].jerk, `이전 방식이 기준에 걸려야 검사가 의미 있음: ${JSON.stringify(b[e])}`);
      if (a[e].frames !== undefined) assert.ok(a[e].frames >= 0.7 * (120 / (TOUR_SPEED / fps)), `연석 폭이 다 찬 프레임이 구간의 70% 이상이어야 함 (제안): ${a[e].frames}`);
    }
  }
});

test('카메라 연속성: 코스 한 바퀴 전체 — 도로 양쪽 경계의 화면 이동 2차 차분 (60FPS)', () => {
  const a = screenMotion(tour, 60, 0, L, ['edgeR', 'edgeL']), b = screenMotion(old, 60, 0, L, ['edgeR', 'edgeL']);
  console.log(`  한 바퀴 60FPS 2차 차분 최대 — 이전 오른쪽 ${b.edgeR.jerk.toFixed(2)}px·왼쪽 ${b.edgeL.jerk.toFixed(2)}px, 지금 오른쪽 ${a.edgeR.jerk.toFixed(2)}px·왼쪽 ${a.edgeL.jerk.toFixed(2)}px`);
  assert.ok(a.edgeR.jerk <= LIMIT[60].jerk && a.edgeL.jerk <= LIMIT[60].jerk);
});

test('프레임 속도와 무관: 30FPS와 60FPS로 같은 시간 순회하면 같은 진행 거리·같은 카메라 위치 (결승선 통과 포함)', () => {
  for (const start of [900, L - 30]) {
    let s60 = start, s30 = start;
    for (let k = 0; k < 60 * 3; k++) s60 = advanceTour(track, s60, 1 / 60);
    for (let k = 0; k < 30 * 3; k++) s30 = advanceTour(track, s30, 1 / 30);
    const d = Math.abs(s60 - s30), expect = wrap(start + 3 * TOUR_SPEED);
    assert.ok(d < 1e-6 && Math.abs(s60 - expect) < 1e-6, `${s60} ${s30} ${expect}`);
    const a = tour(s60), b = tour(s30);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6);
  }
});

test('물리·코스·연석 보존: 물리 heading 과 poseAt 은 그대로, 형상 크기 그대로, 그리기 전용 파일만 바뀜', () => {
  // poseAt 은 여전히 구간 heading 을 돌려준다 (물리용, 이번 작업에서 바꾸지 않음)
  for (const i of [0, 474, 1000]) assert.equal(poseAt(track, track.cum[i] + 0.5).heading, track.heading[i]);
  const t = geometryTotals(buildTrackGeometry(track, plan));
  // 형상 크기: 결승선 체크무늬(v0.2.13) 뒤 값. 정점 27,114·삼각형 26,206, 연석 12구간 그대로
  assert.deepEqual([t.vertices, t.triangles], [27114, 26206]);
  assert.equal(plan.runs.length, 12);
  assert.equal(HEADING_SPAN, 2);
  // 카메라 계산은 Three.js·DOM 을 쓰지 않는다 (Node 에서 바로 실행)
  const src = read('js/render/3d/chase-camera.js');
  assert.ok(!/three|document|window|Date\.now|Math\.random/.test(src.replace(/\/\/.*$/gm, '')));
  // 장면 파일은 물리 heading(poseAt().heading·track.heading)을 카메라·차에 직접 쓰지 않는다.
  // 3D-2: 차 자세의 heading 은 그리기용 매끄러운 방향(smoothHeading)에서만 온다
  const scene = read('js/render/3d/harbor-scene.js').replace(/\/\/.*$/gm, '');
  assert.ok(!/poseAt\([^)]*\)\.heading|track\.heading|\bp\.heading/.test(scene));
  // 3D-2 두 번째 작업: 순회 차는 smoothHeading, 실제 주행 차(driver 'human')는 물리 차 자세(player.pose, 두 계산 사이 보간)
  assert.match(scene, /const poseOf = \(c\) => \{\s*if \(c\.driver === 'human'\) return player\.pose\(\);\s*const p = poseAt\(track, tourS\);\s*return \{ x: p\.x, y: p\.y, heading: smoothHeading\(track, tourS\) \};/);
});
