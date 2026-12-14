// 3D-1 하버 링: 코스 3D 형상 계산 (PRD 14쪽). 그리기 전용 자료만 만든다.
// - Three.js·WebGL·DOM을 쓰지 않는다 → Node에서 화면 없이 형상을 검사할 수 있다 (tests/stage3d-1.test.mjs).
// - 코스 자료는 새로 정의하지 않는다. js/sim/track.js buildTrack() 결과(xs, ys, hw, tx, ty, grass)를 그대로 쓴다.
// - 좌표: 평면 (x, y) → 3D (x, 높이, y). 1단위 = 1m. 높이는 Y축.
// - 옆 방향(lateral): 진행 방향 오른쪽이 + (js/sim/track.js project, js/sim/session.js gridPose,
//   js/render/track-view.js 와 같은 식: 점 = (xs − ty·o, ys + tx·o)).
// - 경계: 도로 끝 = 반폭 hw(아스팔트/잔디 판정 경계), 벽 안쪽 면 = hw + grass,
//   차 중심 충돌 한계 = hw + grass − CAR_SIZE.width / 2 (js/sim/session.js). 물리 좌표는 바꾸지 않는다.
import { CAR_SIZE } from '../../sim/params.js';

// 임시 벽 모양 (제안). 최종 모양·재질은 Codex 디자인 확정 뒤 정한다. 벽 안쪽 면 위치는 물리와 같다.
export const WALL = Object.freeze({ height: 1.0, thickness: 0.6 });
// 결승선 표시 폭(진행 방향, 제안). 2D 화면의 체크무늬 두 줄(1.5m × 2)과 같은 길이
export const FINISH_DEPTH = 3.0;

// 평면 좌표 → 3D 좌표
export const toWorld = (x, y, height = 0) => [x, height, y];

// 중심선 점 i에서 옆으로 lateral(m) 옮긴 평면 점
export function offsetPoint(track, i, lateral) {
  return { x: track.xs[i] - track.ty[i] * lateral, y: track.ys[i] + track.tx[i] * lateral };
}

// 물리 경계 (검사·표시 공용)
export function boundaries(track, i) {
  const hw = track.hw[i];
  return { road: hw, wall: hw + track.grass, carLimit: hw + track.grass - CAR_SIZE.width / 2 };
}

// 닫힌 띠 하나. a(i), b(i)는 점 i의 3D 좌표 두 줄이고, 점마다 같은 법선 n(i)를 쓴다.
// 삼각형: (a_i, b_i, a_j), (b_i, b_j, a_j), j = (i + 1) % count → 마지막 칸이 첫 점과 이어진다(점을 겹쳐 두지 않음).
// 앞면(반시계) 법선 = (b − a) × (진행 방향). 예: a = 왼쪽, b = 오른쪽인 바닥 띠 → 위(+Y).
function strip(count, a, b, n) {
  const positions = new Float32Array(count * 6), normals = new Float32Array(count * 6), indices = new Uint32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const pa = a(i), pb = b(i), ni = n(i);
    positions.set(pa, i * 6); positions.set(pb, i * 6 + 3);
    normals.set(ni, i * 6); normals.set(ni, i * 6 + 3);
    const j = (i + 1) % count;
    const ai = 2 * i, bi = 2 * i + 1, aj = 2 * j, bj = 2 * j + 1;
    indices.set([ai, bi, aj, bi, bj, aj], i * 6);
  }
  return { positions, normals, indices };
}

// 여러 띠를 한 덩어리로 합친다 (그리기 1회)
function merge(name, parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.positions.length; ni += p.indices.length; }
  const positions = new Float32Array(nv), normals = new Float32Array(nv), indices = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const p of parts) {
    positions.set(p.positions, ov); normals.set(p.normals, ov);
    const base = ov / 3;
    for (let k = 0; k < p.indices.length; k++) indices[oi + k] = p.indices[k] + base;
    ov += p.positions.length; oi += p.indices.length;
  }
  return { name, positions, normals, indices, vertexCount: nv / 3, triangleCount: ni / 3 };
}

// 바닥 띠: 옆 위치 from(i) → to(i) (from < to), 높이 h, 법선 위
function flatBand(track, from, to, h = 0) {
  const p = (i, o) => { const q = offsetPoint(track, i, o); return toWorld(q.x, q.y, h); };
  return strip(track.count, (i) => p(i, from(i)), (i) => p(i, to(i)), () => [0, 1, 0]);
}

// 오른쪽(진행 방향 기준) 단위 벡터의 3D 표현
const right3 = (track, i) => [-track.ty[i], 0, track.tx[i]];

// 세운 띠: 옆 위치 o(i)에서 바닥(0)~높이 h. facing = +1 이면 오른쪽(+lateral)을, −1 이면 왼쪽을 본다.
// (위 − 아래) × 진행 방향 = 왼쪽 → 왼쪽을 보려면 a = 아래, b = 위. 오른쪽을 보려면 반대.
function wallFace(track, o, h, facing) {
  const p = (i, y) => { const q = offsetPoint(track, i, o(i)); return toWorld(q.x, q.y, y); };
  const low = (i) => p(i, 0), high = (i) => p(i, h);
  const n = (i) => right3(track, i).map((v) => v * facing);
  return facing < 0 ? strip(track.count, low, high, n) : strip(track.count, high, low, n);
}

// 도로 표시 (제안 값, 사용자 지시서의 시작 범위 안):
// - 경계선 폭 0.18m (지시 0.15~0.20m), 연석 폭 0.9m (지시 0.7~1.0m), 적백 한 칸 = 중심선 1칸(약 2.0m, 지시 2~3m)
// - 연석 위치: 반경 150m보다 급한 코너의 안쪽, 코너 앞뒤 12m(6칸)씩 늘림. 끝 칸은 폭 0에서 시작·끝나는 쐐기 모양
export const MARKINGS = Object.freeze({ lineWidth: 0.18, curbWidth: 0.9, stripeSegments: 1, curbRadius: 150, curbMargin: 6 });

// 도로 단면 (옆 방향, 왼쪽 → 오른쪽). 겹치는 면이 없도록 도로 폭 hw 안을 나눈다:
//   −hw | 경계선 | (연석) | 아스팔트 | (연석) | 경계선 | +hw
// 도로 끝(±hw) = 아스팔트/잔디 판정 경계 그대로. 연석·경계선은 모두 도로(아스팔트 판정) 안쪽이다.
export function roadProfile(track, plan, i) {
  const hw = track.hw[i], L = MARKINGS.lineWidth;
  return { edgeL: -hw, lineL: -hw + L, curbL: -hw + L + plan.left[i], curbR: hw - L - plan.right[i], lineR: hw - L, edgeR: hw };
}

// 연석 계획: 코스 곡률(js/sim/track.js curvature, ±10m 평균)로 급한 코너를 찾고 그 안쪽에 둔다.
// 곡률 + = 오른쪽 회전(안쪽 = 오른쪽 +lateral), − = 왼쪽 회전(안쪽 = 왼쪽).
export function curbPlan(track) {
  const n = track.count, kMin = 1 / MARKINGS.curbRadius, M = MARKINGS.curbMargin, W = MARKINGS.curbWidth;
  const left = new Float64Array(n), right = new Float64Array(n);
  const runs = [];
  for (const side of [1, -1]) {
    const on = (i) => side * track.curvature[((i % n) + n) % n] > kMin;
    // 시작점: 코너가 아닌 점 다음부터 한 바퀴 (순환 구간을 한 번에 잡기 위해)
    let base = 0;
    while (base < n && on(base)) base++;
    if (base === n) continue; // 코스 전체가 코너인 경우 없음
    let i = base + 1;
    const found = [];
    while (i <= base + n) {
      if (on(i)) { const from = i; while (i <= base + n && on(i)) i++; found.push({ from, to: i - 1 }); } else i++;
    }
    // 늘린 뒤 겹치거나 맞닿는 구간은 합친다
    const merged = [];
    for (const r of found.map((r) => ({ from: r.from - M, to: r.to + M }))) {
      const last = merged[merged.length - 1];
      if (last && r.from <= last.to + 1) last.to = Math.max(last.to, r.to); else merged.push({ ...r });
    }
    for (const r of merged) {
      const width = side > 0 ? right : left;
      let minR = Infinity;
      for (let q = r.from; q <= r.to; q++) {
        const k = ((q % n) + n) % n;
        width[k] = q === r.from || q === r.to ? 0 : W; // 양 끝은 폭 0 → 쐐기 모양으로 자연스럽게 시작·끝
        if (Math.abs(track.curvature[k])) minR = Math.min(minR, 1 / Math.abs(track.curvature[k]));
      }
      runs.push({ side: side > 0 ? 'right' : 'left', from: ((r.from % n) + n) % n, length: r.to - r.from + 1, s: track.cum[((r.from % n) + n) % n], minRadius: minR });
    }
  }
  return { left, right, runs };
}

// 코스 3D 형상 전체. 층마다 따로 돌려준다 (재질을 나중에 바꾸기 쉽게):
// asphalt(아스팔트), lines(좌우 경계선), curbs(적백 연석, 점마다 색), grass(좌우 잔디), wall(좌우 벽: 안쪽 면·윗면·바깥 면), finish(결승선 띠).
// 그릴 때는 lines + curbs 를 점 색(vertex color) 한 덩어리로 합쳐 그리기 1회로 그린다 (harbor-scene.js).
// 결승선 무늬·제동 거리판·체크포인트 표시·주변 장식은 이후 작업에서 같은 방식(띠·점 목록)으로 층을 더한다.
export function buildTrackGeometry(track, plan = curbPlan(track)) {
  const wall = (i) => track.hw[i] + track.grass;
  const H = WALL.height, T = WALL.thickness;
  const pr = (i) => roadProfile(track, plan, i);
  const asphalt = merge('asphalt', [flatBand(track, (i) => pr(i).curbL, (i) => pr(i).curbR)]);
  const lines = merge('lines', [
    flatBand(track, (i) => pr(i).edgeL, (i) => pr(i).lineL), // 왼쪽 경계선
    flatBand(track, (i) => pr(i).lineR, (i) => pr(i).edgeR), // 오른쪽 경계선
  ]);
  const grass = merge('grass', [
    flatBand(track, (i) => -wall(i), (i) => -track.hw[i]), // 왼쪽 잔디
    flatBand(track, (i) => track.hw[i], wall),              // 오른쪽 잔디
  ]);
  const walls = merge('wall', [
    wallFace(track, wall, H, -1),                          // 오른쪽 벽 안쪽 면 (코스 쪽 = 왼쪽을 봄). 위치 = 물리 벽
    flatBand(track, wall, (i) => wall(i) + T, H),          // 오른쪽 벽 윗면
    wallFace(track, (i) => wall(i) + T, H, +1),            // 오른쪽 벽 바깥 면
    wallFace(track, (i) => -wall(i), H, +1),               // 왼쪽 벽 안쪽 면 (코스 쪽 = 오른쪽을 봄)
    flatBand(track, (i) => -wall(i) - T, (i) => -wall(i), H), // 왼쪽 벽 윗면
    wallFace(track, (i) => -wall(i) - T, H, -1),           // 왼쪽 벽 바깥 면
  ]);
  return { asphalt, lines, curbs: buildCurbs(track, plan), grass, wall: walls, finish: finishLine(track) };
}

// 연석: 구간마다 적·백 칸을 따로 만든다 (칸마다 색이 달라 점을 나눠 쓴다). 폭 0인 끝은 삼각형 1개(쐐기).
// 앞면은 바닥 띠와 같은 규칙(a = 왼쪽, b = 오른쪽 → 위).
function buildCurbs(track, plan) {
  const pos = [], nor = [], col = [], idx = [], stripes = [];
  const n = track.count;
  const p3 = (i, o) => { const q = offsetPoint(track, i, o); return toWorld(q.x, q.y, 0); };
  for (const run of plan.runs) {
    for (let q = 0; q < run.length - 1; q++) {
      const i = (run.from + q) % n, j = (i + 1) % n;
      const red = Math.floor(q / MARKINGS.stripeSegments) % 2 === 0;
      const pi = roadProfile(track, plan, i), pj = roadProfile(track, plan, j);
      const [ai, bi, aj, bj] = run.side === 'right'
        ? [[i, pi.curbR], [i, pi.lineR], [j, pj.curbR], [j, pj.lineR]]
        : [[i, pi.lineL], [i, pi.curbL], [j, pj.lineL], [j, pj.curbL]];
      const wi = bi[1] - ai[1], wj = bj[1] - aj[1];
      const base = pos.length / 3;
      const add = (pt) => { pos.push(...p3(pt[0], pt[1])); nor.push(0, 1, 0); col.push(red ? 1 : 0); };
      if (wi === 0) { add(ai); add(bj); add(aj); idx.push(base, base + 1, base + 2); }            // 시작 쐐기 (b_i, b_j, a_j) 와 같은 방향
      else if (wj === 0) { add(ai); add(bi); add(aj); idx.push(base, base + 1, base + 2); }       // 끝 쐐기 (a_i, b_i, a_j)
      else { add(ai); add(bi); add(aj); add(bj); idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2); }
      stripes.push({ side: run.side, index: i, red });
    }
  }
  return {
    name: 'curbs', positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx),
    red: new Uint8Array(col), // 점마다 1 = 빨강, 0 = 흰색
    vertexCount: pos.length / 3, triangleCount: idx.length / 3, stripes,
  };
}

// 결승선: 중심선 첫 점(s = 0, data/tracks.json 첫 제어점)에서 진행 방향으로 FINISH_DEPTH 만큼, 도로 폭 전체
export function finishLine(track) {
  const h = track.hw[0], fx = track.tx[0], fy = track.ty[0];
  const at = (along, o) => { const q = offsetPoint(track, 0, o); return toWorld(q.x + fx * along, q.y + fy * along, 0); };
  const positions = new Float32Array([...at(0, -h), ...at(0, h), ...at(FINISH_DEPTH, -h), ...at(FINISH_DEPTH, h)]);
  const normals = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2, 1, 3, 2]);
  return { name: 'finish', positions, normals, indices, vertexCount: 4, triangleCount: 2 };
}

export function geometryTotals(geo) {
  const layers = Object.values(geo);
  return { vertices: layers.reduce((a, l) => a + l.vertexCount, 0), triangles: layers.reduce((a, l) => a + l.triangleCount, 0), layers: layers.length };
}

// 평면 범위 (벽 바깥까지)
export function trackBounds(track) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < track.count; i++) {
    for (const side of [-1, 1]) {
      const q = offsetPoint(track, i, side * (track.hw[i] + track.grass + WALL.thickness));
      minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
    }
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}

// 확인용 지점을 코스 자료에서 찾는다 (좌표를 따로 적지 않는다).
// - right: 곡률이 가장 큰(+) 점 = 가장 급한 오른쪽 코너 (화면 y가 아래로 커지는 좌표라 heading 증가 = 오른쪽 회전)
// - left: 곡률이 가장 작은(−) 점 = 가장 급한 왼쪽 코너
// - straight: 곡률이 거의 0인 가장 긴 구간의 가운데
export const STRAIGHT_CURVATURE = 0.0005; // 1/m, 반경 2km 이상을 직선으로 본다 (제안)
export function viewSpots(track) {
  let right = 0, left = 0;
  for (let i = 0; i < track.count; i++) {
    if (track.curvature[i] > track.curvature[right]) right = i;
    if (track.curvature[i] < track.curvature[left]) left = i;
  }
  let best = { from: 0, len: 0 };
  const n = track.count;
  for (let i = 0; i < n; i++) {
    if (Math.abs(track.curvature[i]) >= STRAIGHT_CURVATURE || Math.abs(track.curvature[(i - 1 + n) % n]) < STRAIGHT_CURVATURE) continue;
    let len = 0;
    while (len < n && Math.abs(track.curvature[(i + len) % n]) < STRAIGHT_CURVATURE) len++;
    if (len > best.len) best = { from: i, len };
  }
  const straight = (best.from + Math.floor(best.len / 2)) % n;
  const at = (i) => ({ index: i, s: track.cum[i], x: track.xs[i], y: track.ys[i], heading: track.heading[i], curvature: track.curvature[i] });
  return { straight: { ...at(straight), length: best.len * (track.length / n) }, left: at(left), right: at(right) };
}
