// 3D-1 하버 링 첫 작업: 코스 3D 형상 검사 (화면·WebGL 없이 Node에서 실행).
// js/render/3d/track-geometry.js 가 기존 코스 자료(data/tracks.json → js/sim/track.js buildTrack)로 만든 형상을 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildTrack, project } from '../js/sim/track.js';
import { CAR_SIZE } from '../js/sim/params.js';
import { buildTrackGeometry, boundaries, offsetPoint, toWorld, viewSpots, geometryTotals, trackBounds, WALL, MARKINGS, CURBS, FINISH_DEPTH, curbPlan, roadProfile, joinCurbPieces, brakeBoardGeometry, BOARD } from '../js/render/3d/track-geometry.js';
import { PALETTE } from '../js/render/3d/harbor-palette.js';
import { brakeBoardPoints } from '../js/render/track-view.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
const DATA = JSON.parse(read('data/tracks.json'));
const DEF = DATA.tracks['harbor-ring'];
const track = buildTrack(DEF);
const plan = curbPlan(track);
const geo = buildTrackGeometry(track, plan);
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
// 도로 바깥 끝(= 아스팔트/잔디 판정 경계 ±hw): 왼쪽 경계선의 a, 오른쪽 경계선의 b
const roadEdges = (i) => [pair(geo.lines, 0, i)[0], pair(geo.lines, 1, i)[1]];
const STRIPS = ['asphalt', 'lines', 'grass', 'wall']; // 점마다 두 줄인 닫힌 띠 층 (연석·결승선은 따로 검사)

test('[3D-1] 기존 코스 자료를 그대로 쓴다: 하버 링 길이·점 수·반폭·잔디 폭', () => {
  assert.equal(track.name, '하버 링');
  assert.ok(Math.abs(track.length - 2302.4) < 0.1, `${track.length}`);
  assert.equal(N, 1151);
  assert.equal(track.grass, 10);
  // 형상 계산 파일은 좌표를 따로 갖지 않는다 (data/tracks.json 이나 제어점 숫자를 읽지 않음)
  const code = (f) => read(f).replace(/\/\/.*$/gm, ''); // 주석 제외
  const src = code('js/render/3d/track-geometry.js') + code('js/render/3d/harbor-scene.js');
  assert.doesNotMatch(src, /tracks\.json|controlPoints/);
  assert.match(read('js/ui/view3d.js'), /fetch\('\.\/data\/tracks\.json'[\s\S]*trackDef = data\.tracks\[TRACK_ID\];\s*return buildTrack\(trackDef\)/);
});

test('[3D-1] 좌표 대응: 평면 (x, y) → 3D (x, 0, y), 도로 좌우 끝(경계선 바깥)의 가운데 = 중심선, 간격 = 도로 폭', () => {
  assert.deepEqual(toWorld(3, 7), [3, 0, 7]);
  let maxC = 0, maxW = 0;
  for (let i = 0; i < N; i++) {
    const [l, r] = roadEdges(i);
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
    const [l, r] = roadEdges(i);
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
  const edgeLen = (side, from, to) => { let L = 0; for (let i = from; i < to; i++) L += len(sub(roadEdges(i + 1)[side], roadEdges(i)[side])); return L; };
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
  for (const g of [geo.asphalt, geo.lines, geo.curbs, geo.grass, geo.finish]) for (let t = 0; t < g.triangleCount; t++) assert.ok(faceNormal(g, t)[1] > 0, `${g.name} ${t}`);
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
  for (const g of [geo.asphalt, geo.lines]) {
    const t = N - 1; // 마지막 칸의 두 삼각형
    const last = [...g.indices.slice(6 * t, 6 * t + 6)];
    assert.deepEqual(last, [2 * (N - 1), 2 * (N - 1) + 1, 0, 2 * (N - 1) + 1, 1, 0], g.name);
    if (g.name === 'lines') assert.deepEqual([...g.indices.slice(6 * (2 * N - 1), 6 * 2 * N)], [2 * (2 * N - 1), 2 * (2 * N - 1) + 1, 2 * N, 2 * (2 * N - 1) + 1, 2 * N + 1, 2 * N], '오른쪽 경계선 마지막 칸');
    // 마지막 점과 첫 점 사이 간격 = 다른 칸과 같은 약 2m (틈 없음)
    const gap = Math.hypot(track.xs[0] - track.xs[N - 1], track.ys[0] - track.ys[N - 1]);
    assert.ok(Math.abs(gap - track.length / N) < 0.05, `${gap}`);
  }
  // 결승선 체크무늬: 앞 끝 = s = 0 (중심선 첫 점), 진행 방향으로 3m, 옆으로는 좌우 경계선 안쪽 끝 사이
  const f = geo.finish, fx = track.tx[0], fy = track.ty[0];
  let aMin = Infinity, aMax = -Infinity, oMin = Infinity, oMax = -Infinity;
  for (let k = 0; k < f.vertexCount; k++) {
    const p = vtx(f, k), dx = p[0] - track.xs[0], dy = p[2] - track.ys[0];
    const along = dx * fx + dy * fy, lat = -dx * fy + dy * fx;
    aMin = Math.min(aMin, along); aMax = Math.max(aMax, along); oMin = Math.min(oMin, lat); oMax = Math.max(oMax, lat);
  }
  assert.ok(Math.abs(aMin) < EPS && Math.abs(aMax - FINISH_DEPTH) < EPS, `결승선 진행 방향 ${aMin}~${aMax}`);
  const inner = track.hw[0] - MARKINGS.lineWidth;
  assert.ok(Math.abs(oMin + inner) < EPS && Math.abs(oMax - inner) < EPS, `결승선 옆 ${oMin}~${oMax} (경계선 안쪽 ±${inner})`);
});

test('[3D-1] 결승선 체크무늬: 흑백 교대, 칸 약 0.6m(제안, 지시 0.5~0.75m), 진행 방향과 직각, 칸마다 한 색, 경계선과 겹치지 않음', () => {
  const f = geo.finish;
  assert.equal(f.rows * f.cols, f.cells.length); assert.equal(f.triangleCount, 2 * f.cells.length); assert.equal(f.vertexCount, 4 * f.cells.length);
  assert.ok(f.cellWidth >= 0.5 && f.cellWidth <= 0.75 && f.cellDepth >= 0.5 && f.cellDepth <= 0.75, `${f.cellWidth} × ${f.cellDepth}`);
  assert.ok(Math.abs(f.rows * f.cellDepth - FINISH_DEPTH) < 1e-9);
  const at = (r, c) => f.cells[r * f.cols + c];
  for (let r = 0; r < f.rows; r++) for (let c = 0; c < f.cols; c++) {
    if (c + 1 < f.cols) assert.notEqual(at(r, c).dark, at(r, c + 1).dark, `칸 ${r},${c} 옆`);
    if (r + 1 < f.rows) assert.notEqual(at(r, c).dark, at(r + 1, c).dark, `칸 ${r},${c} 뒤`);
  }
  const darkN = f.cells.filter((c) => c.dark).length;
  assert.ok(Math.abs(darkN - f.cells.length / 2) <= 1, `검정 ${darkN}/${f.cells.length}`);
  // 칸마다 점 4개가 같은 색, 칸의 두 변은 진행 방향(tx, ty)과 나란하거나 직각
  const t0 = [track.tx[0], 0, track.ty[0]];
  for (let c = 0; c < f.cells.length; c++) {
    const k = 4 * c, d = f.dark[k];
    assert.ok(f.dark[k + 1] === d && f.dark[k + 2] === d && f.dark[k + 3] === d, `칸 ${c} 색`);
    const across = sub(vtx(f, k + 1), vtx(f, k)), along = sub(vtx(f, k + 2), vtx(f, k));
    assert.ok(Math.abs(dot(across, t0)) < 1e-4 && Math.abs(len(along) - f.cellDepth) < 1e-3 && dot(along, t0) > 0, `칸 ${c} 방향`);
  }
  // 결승선 판정(js/sim)은 그대로: 체크포인트 첫 값이 s = 0
  assert.equal(track.checkpoints[0], 0);
});

test('[3D-1] 코너에서 경계선 교차·접힘 없음, 층 사이 틈 없음', () => {
  // 가장 바깥(벽 뒤 끝) 거리가 모든 점에서 회전 반경보다 작다 → 안쪽 경계가 뒤집히지 않는다
  for (let i = 0; i < N; i++) {
    const far = track.hw[i] + track.grass + WALL.thickness;
    assert.ok(far * Math.abs(track.curvature[i]) < 0.5, `점 ${i}: 반경 ${1 / Math.abs(track.curvature[i])}m, 바깥 ${far}m`);
  }
  // 모든 띠의 각 줄이 진행 방향으로 앞으로만 간다 (접혀서 뒤로 가는 칸 없음)
  for (const g of STRIPS.map((k) => geo[k])) {
    const parts = g.vertexCount / (2 * N);
    for (let part = 0; part < parts; part++) for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, f = [track.tx[i], 0, track.ty[i]];
      for (const side of [0, 1]) assert.ok(dot(sub(pair(g, part, j)[side], pair(g, part, i)[side]), f) > 0, `${g.name} ${part} 점 ${i}`);
    }
  }
  // 층 사이: 잔디 안쪽 = 도로 경계, 벽 안쪽 면 아래 = 잔디 바깥 경계 (같은 계산 → 같은 좌표)
  for (let i = 0; i < N; i++) {
    const [al, ar] = roadEdges(i);
    const [lgOut, lgIn] = pair(geo.grass, 0, i), [rgIn, rgOut] = pair(geo.grass, 1, i);
    assert.deepEqual(lgIn, al); assert.deepEqual(rgIn, ar);
    // 도로 안: 경계선 안쪽 끝 = (연석이 없으면) 아스팔트 끝
    const [, lIn] = pair(geo.lines, 0, i), [rIn] = pair(geo.lines, 1, i), [aL, aR] = pair(geo.asphalt, 0, i);
    if (plan.left[i] === 0) assert.deepEqual(aL, lIn);
    if (plan.right[i] === 0) assert.deepEqual(aR, rIn);
    const [rwLow] = pair(geo.wall, 0, i); // 오른쪽 안쪽 면: a = 아래
    const [, lwLow] = pair(geo.wall, 3, i); // 왼쪽 안쪽 면: b = 아래
    assert.deepEqual(rwLow, rgOut); assert.deepEqual(lwLow, lgOut);
  }
});

test('[3D-1] 물리와 화면 경계 일치: 도로 끝 = 아스팔트/잔디 판정 경계, 벽 안쪽 면 = hw + grass, 차 중심 한계 = 그보다 차 폭 절반 안', () => {
  // 2-3a: 벽 한계 식은 session.js 한 곳(wallLimitOf)에 두고 단독 주행·충돌 보정이 함께 쓴다
  assert.match(read('js/sim/session.js'), /const wallLimitOf = \(track, p\) => p\.halfWidth \+ track\.grass - CAR_SIZE\.width \/ 2;/);
  assert.match(read('js/sim/session.js'), /Math\.abs\(lateral\) <= halfWidth \? 'asphalt' : 'grass'/);
  let maxRoad = 0, maxWall = 0, maxMid = 0;
  for (let i = 0; i < N; i++) {
    const b = boundaries(track, i);
    assert.equal(b.carLimit, b.wall - CAR_SIZE.width / 2);
    const [, ar] = roadEdges(i), [rwLow] = pair(geo.wall, 0, i);
    const [al] = roadEdges(i), [, lwLow] = pair(geo.wall, 3, i);
    maxRoad = Math.max(maxRoad, Math.abs(project(track, ar[0], ar[2], i).lateral - b.road), Math.abs(project(track, al[0], al[2], i).lateral + b.road));
    maxWall = Math.max(maxWall, Math.abs(project(track, rwLow[0], rwLow[2], i).lateral - b.wall), Math.abs(project(track, lwLow[0], lwLow[2], i).lateral + b.wall));
    // 화면 경계선은 점 사이를 직선으로 잇는다 → 칸 가운데에서 물리 경계와의 차이 (곡선 근사 오차)
    const j = (i + 1) % N, [, br] = roadEdges(j);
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

test('[3D-1] 형상 크기 기록: 층 6개(아스팔트·경계선·연석·잔디·벽·결승선), 그릴 때 경계선+연석+결승선은 한 덩어리', () => {
  const t = geometryTotals(geo);
  assert.equal(geo.asphalt.vertexCount, 2 * N); assert.equal(geo.asphalt.triangleCount, 2 * N);
  assert.equal(geo.lines.vertexCount, 4 * N); assert.equal(geo.lines.triangleCount, 4 * N);
  assert.equal(geo.grass.triangleCount, 4 * N); assert.equal(geo.wall.triangleCount, 12 * N); assert.equal(geo.finish.triangleCount, 2 * geo.finish.cells.length);
  assert.equal(t.layers, 6);
  assert.equal(t.vertices, 22 * N + geo.finish.vertexCount + geo.curbs.vertexCount); assert.equal(t.triangles, 22 * N + geo.finish.triangleCount + geo.curbs.triangleCount);
  console.log(`# 정점 ${t.vertices}, 삼각형 ${t.triangles} (연석 정점 ${geo.curbs.vertexCount}, 삼각형 ${geo.curbs.triangleCount}, 칸 ${geo.curbs.stripes.length})`);
  const b = trackBounds(track);
  assert.ok(b.w > 1000 && b.w < 1100 && b.h > 300 && b.h < 360, JSON.stringify(b));
  // 장면은 Mesh 를 몇 개만 만든다 (연석·결승선 칸마다 Mesh 없음): 아스팔트·잔디·벽·경계선+연석+결승선·바다 = 5, 제동 거리판 숫자 면 = 6
  const scene = read('js/render/3d/harbor-scene.js');
  // 새 생성 지점은 미러 레이어에만 있는 원본 벽의 컬링용 구간이다. 메인 장면의 기존 12개 생성 지점은 유지한다.
  const rearOnly = /new THREE\.Mesh\(g, meshes\.wall\.material\);\s*m\.layers\.set\(MIRROR_LAYER\);/g;
  assert.equal((scene.match(rearOnly) || []).length, 1);
  assert.equal((scene.replace(rearOnly, '').match(/new THREE\.Mesh\(/g) || []).length, 12);
});

test('[3D-1] 경계선: 도로 양쪽에 폭 0.18m(제안), 바깥 끝 = 도로 끝(±hw), 한 바퀴 닫힘', () => {
  assert.equal(MARKINGS.lineWidth, 0.18);
  let maxW = 0;
  for (let i = 0; i < N; i++) for (const part of [0, 1]) {
    const [a, b] = pair(geo.lines, part, i);
    maxW = Math.max(maxW, Math.abs(len(sub(b, a)) - MARKINGS.lineWidth));
    const p = roadProfile(track, plan, i);
    const outer = part === 0 ? a : b, inner = part === 0 ? b : a;
    const exp = offsetPoint(track, i, part === 0 ? p.edgeL : p.edgeR), expIn = offsetPoint(track, i, part === 0 ? p.lineL : p.lineR);
    assert.ok(Math.hypot(outer[0] - exp.x, outer[2] - exp.y) < EPS && Math.hypot(inner[0] - expIn.x, inner[2] - expIn.y) < EPS, `점 ${i} ${part}`);
  }
  assert.ok(maxW < EPS, `경계선 폭 차이 ${maxW}`);
  assert.equal(geo.lines.triangleCount, 4 * N); // 좌우 각 N칸 × 2 → 빠진 칸 없음
});

// ── 3D-1 연석 배치 개선 (2026-12-14 사용자 디자인 결정): 코너마다 진입(바깥)·정점(안쪽)·탈출(바깥) ──
const corners = plan.corners;
const sAt = (i) => track.cum[((i % N) + N) % N];
const runOf = (corner, role) => plan.runs.find((r) => r.parts.some((p) => p.corner === corner && p.role === role));
const curbAt = (side, i) => (side === 'right' ? plan.right : plan.left)[((i % N) + N) % N];
const cornerAt = (s0, s1, dir) => corners.find((c) => c.dir === dir && sAt(c.turnIn) >= s0 && sAt(c.turnIn) <= s1);

test('[3D-1 연석] 코너 찾기: 누적 회전 20° 이상 4곳 (헤어핀 오른쪽 184°, 왼쪽 26°, 빠른 오른쪽 32°, 마지막 오른쪽 156°) — 반경 하나로 일괄 제외하지 않음', () => {
  const sum = corners.map((c) => `${c.id} ${c.dir} ${Math.round(c.turnDeg)}° R${Math.round(c.minRadius)} @${Math.round(sAt(c.turnIn))}`).join(', ');
  console.log(`  코너: ${sum}`);
  assert.equal(corners.length, 4, sum);
  assert.deepEqual(corners.map((c) => c.dir), ['right', 'left', 'right', 'right']);
  assert.ok(corners[0].turnDeg > 170 && corners[0].minRadius < 50, '1번 헤어핀');
  // 반경 150m 이상인 완만한 코너(빠른 오른쪽, 최소 반경 약 220m)도 누적 회전으로 포함한다
  assert.ok(corners.some((c) => c.minRadius > 150 && c.turnDeg >= 20), '완만한 코너 포함');
  for (const c of corners) assert.ok(c.turnDeg >= CURBS.cornerMinTurnDeg && c.apexFrom >= c.turnIn && c.apexTo <= c.turnOut && c.turnIn >= c.from && c.turnOut <= c.to, c.id);
});

test('[3D-1 연석] 오른쪽 코너: 진입 = 왼쪽 바깥, 정점 = 오른쪽 안쪽, 탈출 = 왼쪽 바깥 / 왼쪽 코너: 진입 = 오른쪽, 정점 = 왼쪽, 탈출 = 오른쪽', () => {
  for (const c of corners) {
    const inside = c.dir, outside = c.dir === 'right' ? 'left' : 'right';
    const e = runOf(c.id, 'entry'), a = runOf(c.id, 'apex'), x = runOf(c.id, 'exit');
    assert.ok(e && a && x, `${c.id} 진입·정점·탈출 모두 있음`);
    assert.equal(e.side, outside, `${c.id} 진입 쪽`); assert.equal(a.side, inside, `${c.id} 정점 쪽`); assert.equal(x.side, outside, `${c.id} 탈출 쪽`);
    // 위치 순서: 진입 연석은 유효 코너 시작점을 걸치고, 정점은 최대 곡률 구간을 덮고, 탈출은 유효 코너 끝점 근처에서 시작해 그 뒤로 이어진다
    const tin = c.turnIn, tout = c.turnOut;
    assert.ok(curbAt(outside, tin) > 0 || curbAt(outside, tin - 1) > 0, `${c.id} 진입 연석이 꺾이기 시작하는 곳에 걸침`);
    let peak = c.apexFrom, kMax = 0;
    for (let q = c.apexFrom; q <= c.apexTo; q++) { const k = Math.abs(track.curvature[q % N]); if (k > kMax) { kMax = k; peak = q; } }
    assert.ok(curbAt(inside, peak) > 0, `${c.id} 최대 곡률 지점 안쪽에 연석`);
    assert.ok(curbAt(outside, tout + 10) > 0 || c.id === 'T4', `${c.id} 탈출 연석이 코너 끝 뒤 20m 까지 이어짐`);
    console.log(`  ${c.id}(${c.dir}): 진입 ${e.side} ${Math.round(e.s)}~${Math.round(e.sEnd)}m, 정점 ${a.side} ${Math.round(a.s)}~${Math.round(a.sEnd)}m, 탈출 ${x.side} ${Math.round(x.s)}~${Math.round(x.sEnd % track.length)}m`);
  }
});

test('[3D-1 연석] 헤어핀: 진입 바깥(왼쪽)·회전 구간 안쪽(오른쪽) 충분히 긺·탈출 바깥(왼쪽), 길이는 코너마다 다름', () => {
  const hp = corners[0];
  const e = runOf(hp.id, 'entry'), a = runOf(hp.id, 'apex'), x = runOf(hp.id, 'exit');
  const lenM = (r) => (r.length - 1) * (track.length / N);
  // 안쪽 연석은 반경 70m(최대 곡률 60%) 이하로 도는 구간을 모두 덮는다 → 100m 이상
  assert.ok(lenM(a) >= 100, `헤어핀 안쪽 ${lenM(a)}m`);
  for (let q = hp.apexFrom; q <= hp.apexTo; q++) assert.ok(plan.right[q % N] > 0, `헤어핀 회전 구간 점 ${q % N}`);
  // 진입 30~60m, 탈출 40~80m (제안 범위)
  assert.ok(lenM(e) >= 29.5 && lenM(e) <= 60.5 && lenM(x) >= 39.5 && lenM(x) <= 80.5, // 칸 간격이 2.0002m 라 0.5m 반올림 여유
    `진입 ${lenM(e)} 탈출 ${lenM(x)}`);
  // 느린 코너(반경 60m 미만) 정점 폭 1.2m, 나머지 1.0m (제안, 지시 0.9~1.2m)
  assert.equal(a.width, CURBS.slowWidth);
  for (const r of plan.runs) assert.ok(r.width >= 0.9 && r.width <= 1.2, `${r.side}@${r.s} 폭 ${r.width}`);
  // 모든 코너에 같은 길이를 강제하지 않는다
  assert.ok(new Set(plan.runs.map((r) => r.length)).size >= 6, '연석 길이가 코너마다 다름');
});

test('[3D-1 연석] 긴 직선 가운데·결승선 주변에는 연석 없음, 연석 12구간이 곡률 근처에만', () => {
  // 결승선 뒤 긴 직선(100~800m)과 결승선 앞뒤 6m
  for (let i = 0; i < N; i++) {
    const s = track.cum[i];
    if (s > 100 && s < 800) assert.ok(plan.left[i] === 0 && plan.right[i] === 0, `직선 점 ${i}`);
    if (s < 3 + CURBS.finishClear || s > track.length - CURBS.finishClear) assert.ok(plan.left[i] === 0 && plan.right[i] === 0, `결승선 점 ${i}`);
  }
  assert.equal(plan.runs.length, 12, plan.runs.map((r) => `${r.side}@${Math.round(r.s)}`).join(', '));
  // 모든 연석 칸은 어떤 코너의 [진입 시작 − 0, 탈출 끝] 범위 안에 있다 (코너와 무관한 연석 없음)
  for (let i = 0; i < N; i++) {
    if (!plan.left[i] && !plan.right[i]) continue;
    const s = track.cum[i];
    assert.ok(corners.some((c) => { const a = sAt(c.turnIn) - CURBS.entry.max, b = sAt(c.turnOut) + CURBS.exit.max; return s >= a && s <= b; }), `코너와 먼 연석 점 ${i} (${s.toFixed(0)}m)`);
  }
});

test('[3D-1 연석] 연속 코너 경계: 같은 쪽 연석은 겹치지 않고, 10m 미만 틈은 하나로 이어진다 (중복 생성 없음)', () => {
  for (const side of ['left', 'right']) {
    const rs = plan.runs.filter((r) => r.side === side).sort((p, q) => p.from - q.from);
    for (let k = 0; k < rs.length; k++) {
      const a = rs[k], b = rs[(k + 1) % rs.length];
      if (rs.length < 2) break;
      const endS = a.s + (a.length - 1) * (track.length / N), gapM = ((b.s - endS) % track.length + track.length) % track.length; // 끝점 → 다음 시작점 실제 거리
      assert.ok(gapM >= CURBS.joinGap, `${side} ${Math.round(a.s)}m 와 ${Math.round(b.s)}m 사이 틈 ${gapM.toFixed(3)}m`);
    }
  }
  // 칸 번호가 같은 쪽에서 두 번 나오지 않는다 (같은 자리 중복 면 없음)
  const seen = new Set();
  for (const st of geo.curbs.stripes) { const k = `${st.side}:${st.index}`; assert.ok(!seen.has(k), `중복 칸 ${k}`); seen.add(k); }
  // 합치기 동작 자체: 같은 쪽 두 조각 사이 실제 거리로 판단 (Codex P2: 이전에는 한 칸이 빠져 10.002m 도 이어졌다)
  const piece = (from, to, extra = {}) => ({ side: 'left', from, to, width: 1, corner: 'A', role: 'exit', minRadius: 50, ...extra });
  const D = track.length / N; // 2.0002m
  // 실제 하버 링 점 간격: 4칸 = 8.001m 이음, 5칸 = 10.002m 나눔, 6칸 = 12.002m 나눔
  for (const [k, expect] of [[4, 1], [5, 2], [6, 2]]) {
    const r = joinCurbPieces([piece(10, 30), piece(30 + k, 60, { corner: 'B', role: 'entry', width: 1.2 })], track, CURBS.joinGap);
    assert.equal(r.length, expect, `${(k * D).toFixed(3)}m`);
    if (expect === 1) { assert.equal(r[0].from, 10); assert.equal(r[0].to, 60); assert.equal(r[0].width, 1.2); assert.deepEqual(r[0].parts.map((p) => p.corner + p.role), ['Aexit', 'Bentry']); }
  }
  // 점 간격이 정확히 2m 인 가짜 코스: 9.999m·10m·10.001m 경계 (정확히 10m 는 나눔)
  const n2 = 200, fake = { count: n2, length: 2 * n2, cum: Float64Array.from({ length: n2 + 1 }, (_, i) => 2 * i) };
  assert.equal(joinCurbPieces([piece(10, 30), piece(34, 50)], fake, 10).length, 1, '8m 이음');
  assert.equal(joinCurbPieces([piece(10, 30), piece(35, 50)], fake, 10).length, 2, '정확히 10m 나눔');
  assert.equal(joinCurbPieces([piece(10, 30), piece(35, 50)], fake, 10.001).length, 1, '10m < 10.001m 이음');
  assert.equal(joinCurbPieces([piece(10, 30), piece(35, 50)], fake, 9.999).length, 2, '10m ≥ 9.999m 나눔');
  // 겹치는 조각은 하나로, 끝은 더 긴 쪽
  const ov = joinCurbPieces([piece(10, 40), piece(20, 35, { role: 'apex' }), piece(38, 70, { role: 'entry' })], fake, 10);
  assert.equal(ov.length, 1); assert.equal(ov[0].from, 10); assert.equal(ov[0].to, 70); assert.equal(ov[0].parts.length, 3);
  // 결승선 순환: 끝 조각(…n−2)과 첫 조각(2…)이 한 바퀴를 넘어 8m → 이음, 정확히 10m → 나눔
  const wrapJ = joinCurbPieces([piece(2, 20), piece(n2 - 40, n2 - 2)], fake, 10);
  assert.equal(wrapJ.length, 1, '결승선 넘어 8m 이음'); assert.equal(wrapJ[0].from, n2 - 40); assert.equal(wrapJ[0].to, n2 + 20);
  assert.equal(joinCurbPieces([piece(3, 20), piece(n2 - 40, n2 - 2)], fake, 10).length, 2, '결승선 넘어 정확히 10m 나눔');
});

test('[3D-1 연석] 시작·끝은 3칸(6m)에 걸쳐 폭이 0 에서 늘고 줄며, 그 사이에 틈 없음', () => {
  for (const r of plan.runs) {
    const w = r.side === 'right' ? plan.right : plan.left, at = (q) => w[(r.from + q) % N];
    assert.equal(at(0), 0); assert.equal(at(r.length - 1), 0);
    assert.equal(w[(r.from - 1 + N) % N], 0); assert.equal(w[(r.from + r.length) % N], 0);
    for (let q = 1; q < r.length - 1; q++) assert.ok(at(q) > 0, `${r.side}@${Math.round(r.s)} 칸 ${q} 틈`);
    for (let q = 0; q < CURBS.taper; q++) assert.ok(at(q) < at(q + 1) && at(r.length - 1 - q) < at(r.length - 2 - q), `${r.side}@${Math.round(r.s)} 좁아지는 칸`);
    assert.ok(Math.abs(at(CURBS.taper) - r.width) < 1e-9);
  }
});

test('[3D-1] 연석 적백 무늬와 위치: 칸마다 빨강·흰색이 번갈아, 칸 길이 약 2m(제안), 모든 점이 도로 안(경계선 안쪽), 틈·겹침 없이 아스팔트와 경계선 사이', () => {
  const c = geo.curbs;
  // 칸 순서대로 빨강·흰색 교대 (같은 구간 안에서)
  let prev = null;
  for (const st of c.stripes) {
    if (prev && prev.side === st.side && (prev.index + 1) % N === st.index) assert.notEqual(st.red, prev.red, `칸 ${st.index}`);
    prev = st;
  }
  assert.ok(c.stripes.some((x) => x.red) && c.stripes.some((x) => !x.red));
  const segLen = track.length / N;
  assert.ok(segLen * MARKINGS.stripeSegments > 1.9 && segLen * MARKINGS.stripeSegments < 3.0, `${segLen}`);
  // 한 삼각형의 점은 모두 같은 색 (칸마다 점을 나눠 씀 → 색이 번지지 않음)
  for (let t = 0; t < c.triangleCount; t++) {
    const [i, j, k] = [c.indices[3 * t], c.indices[3 * t + 1], c.indices[3 * t + 2]];
    assert.ok(c.red[i] === c.red[j] && c.red[j] === c.red[k], `삼각형 ${t}`);
  }
  // 연석 점 = 아스팔트 끝 또는 경계선 안쪽 끝과 같은 좌표 (틈 없음), 그리고 |옆 위치| ≤ hw − 경계선 폭 (도로 판정 안)
  const key = (p) => p.map((v) => v.toFixed(4)).join(',');
  const edgeKeys = new Set();
  for (let i = 0; i < N; i++) { for (const p of pair(geo.asphalt, 0, i)) edgeKeys.add(key(p)); edgeKeys.add(key(pair(geo.lines, 0, i)[1])); edgeKeys.add(key(pair(geo.lines, 1, i)[0])); }
  let maxLat = -Infinity;
  for (let k = 0; k < c.vertexCount; k++) {
    const p = vtx(c, k);
    assert.ok(edgeKeys.has(key(p)), `연석 점 ${k} 이 아스팔트·경계선과 맞닿지 않음`);
    const pr = project(track, p[0], p[2]);
    maxLat = Math.max(maxLat, Math.abs(pr.lateral) - (pr.halfWidth - MARKINGS.lineWidth));
  }
  assert.ok(maxLat < PHYS_TOL, `연석이 도로 밖으로 ${maxLat}m`);
  // 아스팔트 폭 = 도로 폭 − 경계선 2개 − 연석 (연석과 아스팔트가 겹치지 않음)
  for (let i = 0; i < N; i++) {
    const [a, b] = pair(geo.asphalt, 0, i);
    assert.ok(Math.abs(len(sub(b, a)) - (2 * track.hw[i] - 2 * MARKINGS.lineWidth - plan.left[i] - plan.right[i])) < EPS, `점 ${i}`);
  }
});

test('[3D-1] 색은 팔레트 한 곳에서 관리 (Codex 시작 제안값)', () => {
  assert.deepEqual({ ...PALETTE }, { asphalt: '#434B60', grass: '#91A938', sea: '#009FC5', curbRed: '#ED4936', curbWhite: '#FFF5E5', wall: '#B8C1CF', sky: '#55B5FF', line: '#F2F2F2', finish: '#F5F5F5', finishBlack: '#171B24', boardFace: '#F5F5F5', boardText: '#111820' });
  const scene = read('js/render/3d/harbor-scene.js');
  assert.doesNotMatch(scene.replace(/\/\/.*$/gm, ''), /#[0-9A-Fa-f]{6}/, '장면 파일에 색 값을 따로 적지 않는다');
});

test('[3D-1] 형상 계산 파일은 화면·WebGL 없이 동작한다 (Three.js·DOM·경기 진행을 불러오지 않음)', () => {
  const src = read('js/render/3d/track-geometry.js');
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  // 제동 거리판 위치는 2D 와 같은 계산(track-view.js brakeBoardPoints)을 쓴다. 그 파일도 sim 의 순수 계산만 불러온다
  // 3D-4 보완(v0.2.28): 움직이는 물체의 연속 위치(offsetPointAt)에 sim/track.js 의 순수 계산(poseAt·wrapS)을 쓴다 (track-view.js 도 이미 쓰는 파일)
  assert.deepEqual(imports, ['../../sim/params.js', '../track-view.js', '../../sim/track.js']);
  const tv = read('js/render/track-view.js');
  assert.deepEqual([...tv.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]), ['../sim/params.js', '../sim/track.js']);
  assert.doesNotMatch(src, /document|window|THREE|Math\.random|Date\.now/);
  // 하버 링 장면은 앞면만 그린다 (양면 재질로 방향 오류를 숨기지 않음)
  const scene = read('js/render/3d/harbor-scene.js');
  assert.doesNotMatch(scene, /DoubleSide|BackSide/);
  assert.match(scene, /side: THREE\.FrontSide/);
});

// ── 제동 거리판 (3D-1 세부 작업 3) ──
const BB = brakeBoardGeometry(track, DEF.brakeBoards);
const uvAt = (g, k) => [g.uvs[2 * k], g.uvs[2 * k + 1]];

test('[3D-1] 제동 거리판: 6개, 2D 와 같은 위치·방향, 300·200·100 순서, 진행 방향 양쪽', () => {
  assert.equal(DEF.brakeBoards.cornerS, 900);
  assert.deepEqual(DEF.brakeBoards.distances, [300, 200, 100]);
  const pts2d = brakeBoardPoints(track, DEF.brakeBoards);
  assert.equal(BB.boards.length, 6);
  assert.deepEqual(BB.labels, [300, 200, 100]);
  assert.deepEqual(BB.boards.map((b) => b.dist), [300, 300, 200, 200, 100, 100]);
  BB.boards.forEach((b, k) => {
    assert.equal(b.x, pts2d[k].x); assert.equal(b.y, pts2d[k].y); assert.equal(b.heading, pts2d[k].heading);
    const pr = project(track, b.x, b.y);
    assert.ok(Math.abs(pr.s - (900 - b.dist)) < 1.5, `${b.dist}m 판 s=${pr.s}`); // 헤어핀 기준 앞 300·200·100m
    assert.equal(b.side, pr.lateral > 0 ? 'right' : 'left'); // lateral + = 진행 방향 오른쪽
  });
  // 차가 먼저 지나는 판이 300 → 200 → 100 (s 증가 순서)
  const s = BB.boards.filter((b) => b.side === 'right').map((b) => project(track, b.x, b.y).s);
  assert.ok(s[0] < s[1] && s[1] < s[2], `${s}`);
});

test('[3D-1] 제동 거리판: 잔디 안에만 있다 (도로·경계선·연석·벽 침범 없음), 주행 계산 영향 없음', () => {
  for (const g of [BB.face, BB.body]) {
    for (let k = 0; k < g.vertexCount; k++) {
      const p = vtx(g, k);
      const pr = project(track, p[0], p[2]);
      const lat = Math.abs(pr.lateral);
      assert.ok(lat > pr.halfWidth + 1, `${g.name} 점 ${k}: 도로 끝에서 ${lat - pr.halfWidth}m (1m 이상 떨어져야 함)`);
      assert.ok(lat < pr.halfWidth + track.grass - 1, `${g.name} 점 ${k}: 벽까지 ${pr.halfWidth + track.grass - lat}m`);
      assert.ok(p[1] >= 0 && p[1] <= BOARD.bottom + BOARD.height + 1e-6, `${g.name} 점 ${k} 높이 ${p[1]}`);
    }
  }
  // 판 앞뒤 20m 안에 연석이 없다 (연석은 도로 안쪽이라 겹칠 수 없지만, 같은 구간에 놓이지 않는지도 확인)
  for (const b of BB.boards) {
    const i0 = project(track, b.x, b.y).index;
    for (let d = -10; d <= 10; d++) {
      const i = (i0 + d + N) % N;
      assert.equal(plan.left[i] + plan.right[i], 0, `${b.dist}m 판 근처 점 ${i} 에 연석`);
    }
  }
  // 그림만: 경기 계산 파일은 거리판 형상을 모른다
  for (const f of readdirSync(ROOT + 'js/sim')) assert.doesNotMatch(read('js/sim/' + f), /brakeBoard|track-geometry|render\//, f);
});

test('[3D-1] 제동 거리판: 숫자 면은 다가오는 차 쪽, 좌우 어느 판도 숫자가 바로 읽힘 (u 왼→오, v 아래→위)', () => {
  const g = BB.face;
  assert.equal(g.vertexCount, 4 * 6);
  BB.boards.forEach((b, n) => {
    const fwd = [Math.cos(b.heading), 0, Math.sin(b.heading)];
    const right = [-Math.sin(b.heading), 0, Math.cos(b.heading)]; // 다가오는 운전자의 오른쪽
    for (const t of [2 * n, 2 * n + 1]) {
      const fnv = faceNormal(g, t);
      assert.ok(dot(fnv, fwd) < -0.99 * len(fnv), `${b.dist}m ${b.side} 판 앞면이 차 쪽을 보지 않음`);
    }
    const ks = [0, 1, 2, 3].map((q) => 4 * n + q);
    for (const k of ks) assert.ok(dot([g.normals[3 * k], g.normals[3 * k + 1], g.normals[3 * k + 2]], fwd) < -0.99);
    const K = BB.labels.length, slot = BB.labels.indexOf(b.dist);
    assert.equal(b.slot, slot);
    for (const a of ks) for (const c of ks) {
      const [pa, pc] = [vtx(g, a), vtx(g, c)], [ua, uc] = [uvAt(g, a), uvAt(g, c)];
      if (uc[0] > ua[0]) assert.ok(dot(sub(pc, pa), right) > BOARD.width * 0.99, 'u 가 커지면 운전자 오른쪽');
      if (uc[1] > ua[1]) assert.ok(pc[1] - pa[1] > BOARD.height * 0.99, 'v 가 커지면 위쪽');
    }
    // 같은 숫자는 같은 텍스처 칸: v 범위가 칸 slot 안
    for (const k of ks) { const v = uvAt(g, k)[1]; assert.ok(v >= 1 - (slot + 1) / K - 1e-6 && v <= 1 - slot / K + 1e-6); }
  });
});

test('[3D-1] 제동 거리판 크기: 약 2m × 1.2m, 앞면 12 삼각형, 몸통·기둥 108 삼각형, 코스 형상 크기는 그대로', () => {
  assert.equal(BOARD.width, 2.0); assert.equal(BOARD.height, 1.2);
  assert.equal(BB.face.triangleCount, 12); assert.equal(BB.body.triangleCount, 108);
  assert.equal(BB.face.vertexCount + BB.body.vertexCount, 240);
  const t = geometryTotals(geo);
  assert.deepEqual([t.vertices, t.triangles], [27114, 26206]);
  assert.deepEqual(brakeBoardGeometry(track, null).boards, []);
});
