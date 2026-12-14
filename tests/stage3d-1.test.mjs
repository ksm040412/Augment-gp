// 3D-1 하버 링 첫 작업: 코스 3D 형상 검사 (화면·WebGL 없이 Node에서 실행).
// js/render/3d/track-geometry.js 가 기존 코스 자료(data/tracks.json → js/sim/track.js buildTrack)로 만든 형상을 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, project } from '../js/sim/track.js';
import { CAR_SIZE } from '../js/sim/params.js';
import { buildTrackGeometry, boundaries, offsetPoint, toWorld, viewSpots, geometryTotals, trackBounds, WALL } from '../js/render/3d/track-geometry.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
const DATA = JSON.parse(read('data/tracks.json'));
const DEF = DATA.tracks['harbor-ring'];
const track = buildTrack(DEF);
const geo = buildTrackGeometry(track);
const N = track.count;
const EPS = 1e-3; // Float32 저장 오차 허용 (좌표 최대 약 1000m → 약 6e-5m)
// 물리 판정(project)은 가장 가까운 2m 칸에 수직으로 잰다. 형상 점은 점 i의 칸 방향으로 옮긴 점이라,
// 코너 바깥쪽에서는 이웃 칸이 더 가까워져 몇 cm 차이가 난다 (곡선을 2m 직선 칸으로 나눈 근사 오차, 중심선에서 멀수록 큼). 허용 5cm (제안, 차 폭 2m의 2.5%)
const PHYS_TOL = 0.05;

const vtx = (g, k) => [g.positions[3 * k], g.positions[3 * k + 1], g.positions[3 * k + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
// 삼각형 앞면(반시계) 법선 — Three.js 기본 앞면 규칙
const faceNormal = (g, t) => { const [i, j, k] = [g.indices[3 * t], g.indices[3 * t + 1], g.indices[3 * t + 2]]; const a = vtx(g, i); return cross(sub(vtx(g, j), a), sub(vtx(g, k), a)); };
// 띠(strip)의 점 i 위치: 2i = 왼쪽(작은 lateral) 또는 아래, 2i+1 = 반대쪽
const pair = (g, part, i) => [vtx(g, part * 2 * N + 2 * i), vtx(g, part * 2 * N + 2 * i + 1)];

test('[3D-1] 기존 코스 자료를 그대로 쓴다: 하버 링 길이·점 수·반폭·잔디 폭', () => {
  assert.equal(track.name, '하버 링');
  assert.ok(Math.abs(track.length - 2302.4) < 0.1, `${track.length}`);
  assert.equal(N, 1151);
  assert.equal(track.grass, 10);
  // 형상 계산 파일은 좌표를 따로 갖지 않는다 (data/tracks.json 이나 제어점 숫자를 읽지 않음)
  const code = (f) => read(f).replace(/\/\/.*$/gm, ''); // 주석 제외
  const src = code('js/render/3d/track-geometry.js') + code('js/render/3d/harbor-scene.js');
  assert.doesNotMatch(src, /tracks\.json|controlPoints/);
  assert.match(read('js/ui/view3d.js'), /fetch\('\.\/data\/tracks\.json'[\s\S]*buildTrack\(data\.tracks\[TRACK_ID\]\)/);
});

test('[3D-1] 좌표 대응: 평면 (x, y) → 3D (x, 0, y), 도로 좌우 점의 가운데 = 중심선, 간격 = 도로 폭', () => {
  assert.deepEqual(toWorld(3, 7), [3, 0, 7]);
  let maxC = 0, maxW = 0;
  for (let i = 0; i < N; i++) {
    const [l, r] = pair(geo.asphalt, 0, i);
    assert.equal(l[1], 0); assert.equal(r[1], 0);
    maxC = Math.max(maxC, Math.hypot((l[0] + r[0]) / 2 - track.xs[i], (l[2] + r[2]) / 2 - track.ys[i]));
    maxW = Math.max(maxW, Math.abs(len(sub(r, l)) - 2 * track.hw[i]));
  }
  assert.ok(maxC < EPS, `중심선 최대 차이 ${maxC}`);
  assert.ok(maxW < EPS, `도로 폭 최대 차이 ${maxW}`);
  // 도로 폭 12~15m (data/tracks.json 제어점 폭) 그대로
  assert.ok(Math.min(...track.hw) === 6 && Math.max(...track.hw) === 7.5);
});

test('[3D-1] 옆 방향이 기존 계산과 같다: 오른쪽(+lateral) 경계점을 project()가 +반폭으로 읽음', () => {
  for (let i = 0; i < N; i += 7) {
    const [l, r] = pair(geo.asphalt, 0, i);
    const pr = project(track, r[0], r[2], i), pl = project(track, l[0], l[2], i);
    assert.ok(Math.abs(pr.lateral - track.hw[i]) < PHYS_TOL && Math.abs(pl.lateral + track.hw[i]) < PHYS_TOL, `점 ${i}: ${pr.lateral}, ${pl.lateral}`);
  }
});

test('[3D-1] 좌우 회전 방향: 1번 헤어핀(자료: 오른쪽)은 곡률 +, 안쪽 = 오른쪽 경계가 더 짧다', () => {
  const hp = DEF.hairpin;
  assert.equal(hp.turn, 'right');
  const spots = viewSpots(track);
  assert.ok(spots.right.s > hp.startS && spots.right.s < hp.endS, `오른쪽 코너 ${spots.right.s}`);
  assert.ok(spots.right.curvature > 0 && spots.left.curvature < 0);
  const edgeLen = (side, from, to) => { let L = 0; for (let i = from; i < to; i++) L += len(sub(pair(geo.asphalt, 0, i + 1)[side], pair(geo.asphalt, 0, i)[side])); return L; };
  const a = Math.round(900 / 2), b = Math.round(1080 / 2);
  assert.ok(edgeLen(1, a, b) < edgeLen(0, a, b), '오른쪽 코너의 안쪽은 오른쪽');
  const c = spots.left.index - 20, d = spots.left.index + 20;
  assert.ok(edgeLen(0, c, d) < edgeLen(1, c, d), '왼쪽 코너의 안쪽은 왼쪽');
  // 전체 회전 합 = +360° (위에서 볼 때 2D 지도와 같은 시계 방향)
  let turn = 0;
  for (let i = 0; i < N; i++) { let dh = track.heading[(i + 1) % N] - track.heading[i]; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; turn += dh; }
  assert.ok(Math.abs(turn - 2 * Math.PI) < 1e-6, `${turn}`);
  // 직선 확인 지점은 긴 직선(결승선 뒤 0~840m 구간) 안
  assert.ok(spots.straight.s > 100 && spots.straight.s < 840 && spots.straight.length > 400, `직선 ${spots.straight.s}, ${spots.straight.length}`);
});

test('[3D-1] 모든 층: NaN·Infinity 없음, 잘못된 인덱스 없음, 쓰지 않는 점 없음, 크기 0 삼각형 없음, 같은 면 중복 없음', () => {
  for (const g of Object.values(geo)) {
    assert.ok(g.positions.every(Number.isFinite) && g.normals.every(Number.isFinite), g.name);
    assert.equal(g.indices.length % 3, 0);
    assert.equal(g.positions.length / 3, g.vertexCount);
    const used = new Uint8Array(g.vertexCount);
    const seen = new Set();
    for (let t = 0; t < g.triangleCount; t++) {
      const tri = [g.indices[3 * t], g.indices[3 * t + 1], g.indices[3 * t + 2]];
      for (const k of tri) { assert.ok(Number.isInteger(k) && k >= 0 && k < g.vertexCount, `${g.name} 인덱스 ${k}`); used[k] = 1; }
      assert.ok(new Set(tri).size === 3, `${g.name} 같은 점 반복`);
      assert.ok(len(faceNormal(g, t)) > 1e-4, `${g.name} 삼각형 ${t} 넓이 0`);
      const key = tri.map((k) => vtx(g, k).map((v) => v.toFixed(3)).join(',')).sort().join('|');
      assert.ok(!seen.has(key), `${g.name} 같은 면 중복 ${t}`);
      seen.add(key);
    }
    assert.ok(used.every((u) => u === 1), `${g.name} 쓰지 않는 점`);
  }
});

test('[3D-1] 삼각형 방향: 바닥(도로·잔디·결승선·벽 윗면)은 위, 벽 안쪽 면은 코스 쪽, 바깥 면은 바깥 — 저장한 법선과 같은 쪽', () => {
  for (const g of Object.values(geo)) {
    for (let t = 0; t < g.triangleCount; t++) {
      const n = faceNormal(g, t), k = g.indices[3 * t];
      const stored = [g.normals[3 * k], g.normals[3 * k + 1], g.normals[3 * k + 2]];
      assert.ok(dot(n, stored) > 0, `${g.name} 삼각형 ${t} 뒤집힘`);
    }
  }
  for (const g of [geo.asphalt, geo.grass, geo.finish]) for (let t = 0; t < g.triangleCount; t++) assert.ok(faceNormal(g, t)[1] > 0, `${g.name} ${t}`);
  // 벽: 6개 띠 = [오른쪽 안쪽, 오른쪽 윗면, 오른쪽 바깥, 왼쪽 안쪽, 왼쪽 윗면, 왼쪽 바깥]. 안쪽 면 법선은 중심선을 향한다
  const per = 2 * N;
  for (let i = 0; i < N; i += 5) {
    const c = [track.xs[i], 0, track.ys[i]];
    for (const [part, toward] of [[0, true], [2, false], [3, true], [5, false]]) {
      const p = vtx(geo.wall, part * per + 2 * i), n = [geo.wall.normals[3 * (part * per + 2 * i)], 0, geo.wall.normals[3 * (part * per + 2 * i) + 2]];
      assert.equal(dot(n, sub(c, p)) > 0, toward, `벽 ${part} 점 ${i}`);
    }
    for (const part of [1, 4]) assert.equal(geo.wall.normals[3 * (part * per + 2 * i) + 1], 1);
  }
});

test('[3D-1] 폐곡선: 마지막 칸이 첫 점과 이어지고(점 겹침 없이), 결승선은 s = 0', () => {
  for (const g of [geo.asphalt]) {
    const t = N - 1; // 마지막 칸의 두 삼각형
    const last = [...g.indices.slice(6 * t, 6 * t + 6)];
    assert.deepEqual(last, [2 * (N - 1), 2 * (N - 1) + 1, 0, 2 * (N - 1) + 1, 1, 0]);
    // 마지막 점과 첫 점 사이 간격 = 다른 칸과 같은 약 2m (틈 없음)
    const gap = Math.hypot(track.xs[0] - track.xs[N - 1], track.ys[0] - track.ys[N - 1]);
    assert.ok(Math.abs(gap - track.length / N) < 0.05, `${gap}`);
  }
  const f = geo.finish;
  assert.ok(Math.hypot((f.positions[0] + f.positions[3]) / 2 - track.xs[0], (f.positions[2] + f.positions[5]) / 2 - track.ys[0]) < EPS);
});

test('[3D-1] 코너에서 경계선 교차·접힘 없음, 층 사이 틈 없음', () => {
  // 가장 바깥(벽 뒤 끝) 거리가 모든 점에서 회전 반경보다 작다 → 안쪽 경계가 뒤집히지 않는다
  for (let i = 0; i < N; i++) {
    const far = track.hw[i] + track.grass + WALL.thickness;
    assert.ok(far * Math.abs(track.curvature[i]) < 0.5, `점 ${i}: 반경 ${1 / Math.abs(track.curvature[i])}m, 바깥 ${far}m`);
  }
  // 모든 띠의 각 줄이 진행 방향으로 앞으로만 간다 (접혀서 뒤로 가는 칸 없음)
  for (const g of Object.values(geo)) {
    if (g.name === 'finish') continue;
    const parts = g.vertexCount / (2 * N);
    for (let part = 0; part < parts; part++) for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, f = [track.tx[i], 0, track.ty[i]];
      for (const side of [0, 1]) assert.ok(dot(sub(pair(g, part, j)[side], pair(g, part, i)[side]), f) > 0, `${g.name} ${part} 점 ${i}`);
    }
  }
  // 층 사이: 잔디 안쪽 = 도로 경계, 벽 안쪽 면 아래 = 잔디 바깥 경계 (같은 계산 → 같은 좌표)
  for (let i = 0; i < N; i++) {
    const [al, ar] = pair(geo.asphalt, 0, i);
    const [lgOut, lgIn] = pair(geo.grass, 0, i), [rgIn, rgOut] = pair(geo.grass, 1, i);
    assert.deepEqual(lgIn, al); assert.deepEqual(rgIn, ar);
    const [rwLow] = pair(geo.wall, 0, i); // 오른쪽 안쪽 면: a = 아래
    const [, lwLow] = pair(geo.wall, 3, i); // 왼쪽 안쪽 면: b = 아래
    assert.deepEqual(rwLow, rgOut); assert.deepEqual(lwLow, lgOut);
  }
});

test('[3D-1] 물리와 화면 경계 일치: 도로 끝 = 아스팔트/잔디 판정 경계, 벽 안쪽 면 = hw + grass, 차 중심 한계 = 그보다 차 폭 절반 안', () => {
  assert.match(read('js/sim/session.js'), /const limit = p\.halfWidth \+ track\.grass - CAR_SIZE\.width \/ 2;/);
  assert.match(read('js/sim/session.js'), /Math\.abs\(lateral\) <= halfWidth \? 'asphalt' : 'grass'/);
  let maxRoad = 0, maxWall = 0, maxMid = 0;
  for (let i = 0; i < N; i++) {
    const b = boundaries(track, i);
    assert.equal(b.carLimit, b.wall - CAR_SIZE.width / 2);
    const [, ar] = pair(geo.asphalt, 0, i), [rwLow] = pair(geo.wall, 0, i);
    const [al] = pair(geo.asphalt, 0, i), [, lwLow] = pair(geo.wall, 3, i);
    maxRoad = Math.max(maxRoad, Math.abs(project(track, ar[0], ar[2], i).lateral - b.road), Math.abs(project(track, al[0], al[2], i).lateral + b.road));
    maxWall = Math.max(maxWall, Math.abs(project(track, rwLow[0], rwLow[2], i).lateral - b.wall), Math.abs(project(track, lwLow[0], lwLow[2], i).lateral + b.wall));
    // 화면 경계선은 점 사이를 직선으로 잇는다 → 칸 가운데에서 물리 경계와의 차이 (곡선 근사 오차)
    const j = (i + 1) % N, [, br] = pair(geo.asphalt, 0, j);
    const mid = [(ar[0] + br[0]) / 2, (ar[2] + br[2]) / 2], pm = project(track, mid[0], mid[1], i);
    maxMid = Math.max(maxMid, Math.abs(pm.lateral - pm.halfWidth));
  }
  console.log(`# 물리 경계와 화면 경계 차이: 도로 끝 최대 ${maxRoad.toFixed(4)}m, 벽 안쪽 면 최대 ${maxWall.toFixed(4)}m, 칸 가운데 최대 ${maxMid.toFixed(4)}m`);
  assert.ok(maxRoad < PHYS_TOL, `도로 끝 최대 차이 ${maxRoad}m`);
  assert.ok(maxWall < PHYS_TOL, `벽 최대 차이 ${maxWall}m`);
  assert.ok(maxMid < 0.05, `칸 가운데 최대 차이 ${maxMid}m (허용 0.05m, 제안)`);
  // 경계 바로 안·밖의 점이 판정과 맞는다 (도로 끝 ±2cm)
  for (let i = 0; i < N; i += 3) for (const side of [-1, 1]) {
    const inP = offsetPoint(track, i, side * (track.hw[i] - 0.02)), outP = offsetPoint(track, i, side * (track.hw[i] + 0.02));
    const a = project(track, inP.x, inP.y, i), o = project(track, outP.x, outP.y, i);
    assert.ok(Math.abs(a.lateral) <= a.halfWidth && Math.abs(o.lateral) > o.halfWidth, `점 ${i} ${side}`);
  }
});

test('[3D-1] 형상 크기 기록: 정점·삼각형 수, 층 4개(도로·잔디·벽·결승선) + 바다 = 그리기 5회 이하', () => {
  const t = geometryTotals(geo);
  assert.equal(geo.asphalt.vertexCount, 2 * N); assert.equal(geo.asphalt.triangleCount, 2 * N);
  assert.equal(geo.grass.triangleCount, 4 * N); assert.equal(geo.wall.triangleCount, 12 * N); assert.equal(geo.finish.triangleCount, 2);
  assert.equal(t.layers, 4);
  assert.equal(t.vertices, 18 * N + 4); assert.equal(t.triangles, 18 * N + 2);
  const b = trackBounds(track);
  assert.ok(b.w > 1000 && b.w < 1100 && b.h > 300 && b.h < 360, JSON.stringify(b));
});

test('[3D-1] 형상 계산 파일은 화면·WebGL 없이 동작한다 (Three.js·DOM·경기 진행을 불러오지 않음)', () => {
  const src = read('js/render/3d/track-geometry.js');
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports, ['../../sim/params.js']);
  assert.doesNotMatch(src, /document|window|THREE|Math\.random|Date\.now/);
  // 하버 링 장면은 앞면만 그린다 (양면 재질로 방향 오류를 숨기지 않음)
  const scene = read('js/render/3d/harbor-scene.js');
  assert.doesNotMatch(scene, /DoubleSide|BackSide/);
  assert.match(scene, /side: THREE\.FrontSide/);
});
