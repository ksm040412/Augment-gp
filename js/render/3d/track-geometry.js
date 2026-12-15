// 3D-1 하버 링: 코스 3D 형상 계산 (PRD 14쪽). 그리기 전용 자료만 만든다.
// - Three.js·WebGL·DOM을 쓰지 않는다 → Node에서 화면 없이 형상을 검사할 수 있다 (tests/stage3d-1.test.mjs).
// - 코스 자료는 새로 정의하지 않는다. js/sim/track.js buildTrack() 결과(xs, ys, hw, tx, ty, grass)를 그대로 쓴다.
// - 좌표: 평면 (x, y) → 3D (x, 높이, y). 1단위 = 1m. 높이는 Y축.
// - 옆 방향(lateral): 진행 방향 오른쪽이 + (js/sim/track.js project, js/sim/session.js gridPose,
//   js/render/track-view.js 와 같은 식: 점 = (xs − ty·o, ys + tx·o)).
// - 경계: 도로 끝 = 반폭 hw(아스팔트/잔디 판정 경계), 벽 안쪽 면 = hw + grass,
//   차 중심 충돌 한계 = hw + grass − CAR_SIZE.width / 2 (js/sim/session.js). 물리 좌표는 바꾸지 않는다.
import { CAR_SIZE } from '../../sim/params.js';
import { brakeBoardPoints } from '../track-view.js';
import { poseAt, wrapS } from '../../sim/track.js';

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

// 진행 거리 s(연속 값)에서 옆으로 lateral(m) 옮긴 평면 점 (3D-4 보완, 사용자 실기기·Codex 분석).
// offsetPoint 는 코스 점 i(약 2m 간격)에 붙은 위치라, 움직이는 물체에 쓰면 2m 마다 뚝뚝 끊겨 보인다.
// 인접한 두 코스 점의 옆 점 사이를 s 의 구간 비율로 선형 보간한다 → s 가 조금만 바뀌어도 위치가 이어서 움직인다.
// s 는 한 바퀴 안으로 감아서 결승선(s = 0) 앞뒤도 이어진다. 움직이는 물체(모형 차, 앞으로 AI 차 표시 등)는 이 함수나 물리 자세 보간을 쓴다
export function offsetPointAt(track, s, lateral) {
  const w = wrapS(track, s);
  const i = poseAt(track, w).index, k = (i + 1) % track.count;
  const t = (w - track.cum[i]) / (track.cum[i + 1] - track.cum[i]);
  const a = offsetPoint(track, i, lateral), b = offsetPoint(track, k, lateral);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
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
// - 경계선 폭 0.18m (지시 0.15~0.20m), 적백 한 칸 = 중심선 1칸(약 2.0m, 지시 약 2m)
// - 연석 배치는 아래 CURBS 와 curbPlan 참고 (3D-1 연석 배치 개선, 2026-12-14 사용자 디자인 결정)
export const MARKINGS = Object.freeze({ lineWidth: 0.18, stripeSegments: 1 });

// 연석 배치 기준 (모두 제안 값, 근거는 docs/3D-MIGRATION.md 11절·PROGRESS.md):
// - 코너 찾기: |곡률| > 1/600m 인 같은 방향 구간, 20m 미만 틈은 하나로 이음, 누적 회전 20° 이상만 코너로 본다
//   (반경 하나로 자르지 않는다 → 완만하지만 많이 도는 코너도 포함, 1~14° 짧은 흔들림은 직선 취급)
// - 실제로 꺾이는 구간(유효 코너): 곡률이 그 코너 최대의 25% 이상인 구간. 진입·탈출 위치는 이 구간 기준
//   (반경이 점점 줄어드는 마지막 코너처럼 앞쪽 완만한 부분이 길면, 그 시작이 아니라 실제로 꺾이기 시작하는 곳에 진입 연석)
// - 정점(안쪽) 연석: 곡률이 그 코너 최대의 60% 이상인 실제 회전 구간 + 앞뒤 4m.
//   빠른 코너(반경 60m 이상)는 반경이 거의 일정해 이 구간이 길어지므로, 회전각 절반 지점을 가운데로 최대 60m
// - 진입(바깥) 연석: 길이 = 20m + 회전각×0.2m/°, 30~60m. 유효 코너 시작점 앞 75% · 뒤 25%
// - 탈출(바깥) 연석: 길이 = 30m + 회전각×0.3m/°, 40~80m. 유효 코너 끝점 앞 25% · 뒤 75%
// - 폭: 반경 60m 미만 느린 코너의 정점 1.2m, 나머지 1.0m (지시 0.9~1.2m). 양 끝 3칸(6m)에 걸쳐 폭이 0 에서 늘고 줄어든다
// - 같은 쪽 연석끼리 겹치거나 틈이 10m 미만이면 하나로 잇는다 (같은 자리 중복 생성 없음)
// - 결승선(s = 0~3m) 앞뒤 6m 에는 두지 않는다 (결승선 띠와 같은 높이에서 겹치지 않게)
export const CURBS = Object.freeze({
  cornerCurv: 1 / 600, cornerJoin: 20, cornerMinTurnDeg: 20,
  effectiveRatio: 0.25, apexRatio: 0.6, apexMargin: 4, fastApexMax: 60,
  entry: { base: 20, perDeg: 0.2, min: 30, max: 60, before: 0.75 },
  exit: { base: 30, perDeg: 0.3, min: 40, max: 80, after: 0.75 },
  width: 1.0, slowWidth: 1.2, slowRadius: 60, taper: 3, joinGap: 10, finishClear: 6,
});

// 도로 단면 (옆 방향, 왼쪽 → 오른쪽). 겹치는 면이 없도록 도로 폭 hw 안을 나눈다:
//   −hw | 경계선 | (연석) | 아스팔트 | (연석) | 경계선 | +hw
// 도로 끝(±hw) = 아스팔트/잔디 판정 경계 그대로. 연석·경계선은 모두 도로(아스팔트 판정) 안쪽이다.
export function roadProfile(track, plan, i) {
  const hw = track.hw[i], L = MARKINGS.lineWidth;
  return { edgeL: -hw, lineL: -hw + L, curbL: -hw + L + plan.left[i], curbR: hw - L - plan.right[i], lineR: hw - L, edgeR: hw };
}

// 코스 곡률(js/sim/track.js curvature, ±10m 평균)로 코너를 찾는다. 곡률 + = 오른쪽 회전.
// 결과: [{ id, dir: 'right'|'left', from, to (점 번호, to 는 from 보다 클 수 있음 = 한 바퀴 넘김), turnDeg, minRadius,
//          turnIn, turnOut (유효 코너 시작·끝), apexFrom, apexTo }]
export function findCorners(track) {
  const n = track.count, ds = track.length / n, C = CURBS;
  const sgn = (i) => { const k = track.curvature[((i % n) + n) % n]; return Math.abs(k) > C.cornerCurv ? Math.sign(k) : 0; };
  let base = 0;
  while (base < n && sgn(base) !== 0) base++;
  const raw = [];
  for (let i = base + 1; i <= base + n;) {
    const g = sgn(i);
    if (!g) { i++; continue; }
    const from = i;
    while (i <= base + n && sgn(i) === g) i++;
    raw.push({ g, from, to: i - 1 });
  }
  const joinPts = Math.round(C.cornerJoin / ds), regions = [];
  for (const r of raw) {
    const last = regions[regions.length - 1];
    if (last && last.g === r.g && r.from - last.to - 1 < joinPts) last.to = r.to; else regions.push({ ...r });
  }
  const corners = [];
  for (const r of regions) {
    let turn = 0, kMax = 0, at = r.from;
    for (let q = r.from; q <= r.to; q++) { const k = track.curvature[q % n] * r.g; turn += k * ds; if (k > kMax) { kMax = k; at = q; } }
    const turnDeg = (turn * 180) / Math.PI;
    if (turnDeg < C.cornerMinTurnDeg) continue;
    // 최대 곡률 지점에서 앞뒤로, 곡률이 최대의 ratio 이상인 동안 넓힌 구간
    const span = (ratio) => {
      let a = at, b = at;
      while (a > r.from && track.curvature[(a - 1) % n] * r.g >= kMax * ratio) a--;
      while (b < r.to && track.curvature[(b + 1) % n] * r.g >= kMax * ratio) b++;
      return [a, b];
    };
    const [turnIn, turnOut] = span(C.effectiveRatio);
    let [a, b] = span(C.apexRatio);
    const minRadius = 1 / kMax;
    const cap = Math.round(C.fastApexMax / ds);
    if (minRadius >= C.slowRadius && b - a + 1 > cap) {
      // 회전각 절반 지점(유효 구간 안)을 가운데로 cap 칸
      let acc = 0, half = 0, mid = a;
      for (let q = turnIn; q <= turnOut; q++) half += track.curvature[q % n] * r.g * ds;
      for (let q = turnIn; q <= turnOut; q++) { acc += track.curvature[q % n] * r.g * ds; if (acc >= half / 2) { mid = q; break; } }
      a = Math.max(turnIn, mid - Math.floor(cap / 2)); b = Math.min(turnOut, a + cap - 1); a = Math.max(turnIn, b - cap + 1);
    }
    corners.push({ dir: r.g > 0 ? 'right' : 'left', from: r.from, to: r.to, turnDeg, minRadius, turnIn, turnOut, apexFrom: a, apexTo: b });
  }
  corners.sort((p, q) => (p.from % n) - (q.from % n));
  return corners.map((c, k) => ({ id: `T${k + 1}`, ...c }));
}

// 연석 계획: 코너마다 진입(바깥)·정점(안쪽)·탈출(바깥). 같은 쪽에서 겹치거나 가까우면 하나로 잇는다.
// 결과: { left, right (점마다 연석 폭 m), runs: [{ side, from, length, s, sEnd, width, minRadius, parts: [{ corner, role }] }], corners }
// role: 'entry' 진입 · 'apex' 정점 · 'exit' 탈출. side: 'right' = 진행 방향 오른쪽(+lateral)
export function curbPlan(track) {
  const n = track.count, ds = track.length / n, C = CURBS;
  const corners = findCorners(track);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pieces = [];
  for (const c of corners) {
    const inside = c.dir, outside = c.dir === 'right' ? 'left' : 'right';
    const slow = c.minRadius < C.slowRadius;
    const m = Math.round(C.apexMargin / ds);
    pieces.push({ side: inside, from: c.apexFrom - m, to: c.apexTo + m, width: slow ? C.slowWidth : C.width, corner: c.id, role: 'apex', minRadius: c.minRadius });
    const le = Math.round(clamp(C.entry.base + C.entry.perDeg * c.turnDeg, C.entry.min, C.entry.max) / ds);
    const eFrom = c.turnIn - Math.round(le * C.entry.before);
    pieces.push({ side: outside, from: eFrom, to: eFrom + le, width: C.width, corner: c.id, role: 'entry', minRadius: c.minRadius });
    const lx = Math.round(clamp(C.exit.base + C.exit.perDeg * c.turnDeg, C.exit.min, C.exit.max) / ds);
    const xTo = c.turnOut + Math.round(lx * C.exit.after);
    pieces.push({ side: outside, from: xTo - lx, to: xTo, width: C.width, corner: c.id, role: 'exit', minRadius: c.minRadius });
  }
  // 결승선 앞뒤는 비운다: 점 번호 기준 [n − clear, n + 3m + clear) 와 겹치는 부분을 잘라낸다
  const clr = Math.round(C.finishClear / ds), finTo = Math.round(3 / ds) + clr;
  for (const p of pieces) {
    for (const shift of [-n, 0, n]) {
      const a = shift - clr, b = shift + finTo; // 금지 구간 [a, b]
      if (p.to < a || p.from > b) continue;
      if (p.from >= a) p.from = b + 1; else p.to = a - 1;
    }
  }
  const left = new Float64Array(n), right = new Float64Array(n);
  const runs = [];
  for (const side of ['right', 'left']) {
    const merged = joinCurbPieces(pieces.filter((p) => p.side === side && p.to - p.from >= 2), track, C.joinGap);
    const width = side === 'right' ? right : left;
    for (const r of merged) {
      const len = r.to - r.from + 1;
      for (let q = 0; q < len; q++) {
        const k = (((r.from + q) % n) + n) % n;
        const t = Math.min(1, q / C.taper, (len - 1 - q) / C.taper); // 양 끝 taper 칸에 걸쳐 0 → 폭
        width[k] = Math.max(width[k], r.width * t);
      }
      const from = ((r.from % n) + n) % n;
      runs.push({ side, from, length: len, s: track.cum[from], sEnd: track.cum[from] + (len - 1) * ds, width: r.width, minRadius: r.minRadius, parts: r.parts });
    }
  }
  runs.sort((p, q) => p.from - q.from);
  return { left, right, runs, corners };
}

// 같은 쪽 연석 조각을 잇는다: 겹치거나, 앞 조각 끝점과 다음 조각 시작점 사이 실제 진행 거리가 gapM 미만이면 하나로
// (폭은 큰 쪽, 용도 목록은 합침). 정확히 gapM 이면 잇지 않는다. 결승선을 넘는 한 바퀴 순환에도 같은 거리 규칙을 쓴다.
// 조각: { from, to (점 번호, 음수·n 이상 가능), width, minRadius, corner, role } → [{ from, to, width, minRadius, parts }]
// (Codex P2: 이전에는 '점 번호 차 − 1'을 칸 수와 비교해 한 칸(약 2m)이 빠졌다 → 실제 10.002m 간격도 이어졌다)
export function joinCurbPieces(pieces, track, gapM) {
  const n = track.count;
  const sU = (i) => track.cum[((i % n) + n) % n] + Math.floor(i / n) * track.length; // 감지 않은 점 번호의 진행 거리
  const gapBetween = (endIdx, startIdx) => sU(startIdx) - sU(endIdx);               // 끝점 → 시작점 실제 거리 (겹치면 0 이하)
  const list = pieces.map((p) => ({ ...p })).sort((p, q) => p.from - q.from);
  const merged = [];
  for (const p of list) {
    const last = merged[merged.length - 1];
    if (last && gapBetween(last.to, p.from) < gapM) {
      last.to = Math.max(last.to, p.to); last.width = Math.max(last.width, p.width);
      last.minRadius = Math.min(last.minRadius, p.minRadius); last.parts.push({ corner: p.corner, role: p.role });
    } else merged.push({ from: p.from, to: p.to, width: p.width, minRadius: p.minRadius, parts: [{ corner: p.corner, role: p.role }] });
  }
  // 마지막 구간이 한 바퀴를 넘어 첫 구간과 이어지는지 확인
  if (merged.length > 1) {
    const first = merged[0], last = merged[merged.length - 1];
    if (gapBetween(last.to, first.from + n) < gapM) {
      last.to = Math.max(last.to, first.to + n); last.width = Math.max(last.width, first.width);
      last.minRadius = Math.min(last.minRadius, first.minRadius); last.parts.push(...first.parts); merged.shift();
    }
  }
  return merged;
}

// 코스 3D 형상 전체. 층마다 따로 돌려준다 (재질을 나중에 바꾸기 쉽게):
// asphalt(아스팔트), lines(좌우 경계선), curbs(적백 연석, 점마다 색), grass(좌우 잔디), wall(좌우 벽: 안쪽 면·윗면·바깥 면), finish(결승선 띠).
// 그릴 때는 lines + curbs + finish 를 점 색(vertex color) 한 덩어리로 합쳐 그리기 1회로 그린다 (harbor-scene.js).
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

// 결승선 체크무늬 (3D-1, Codex 디자인 제안): 중심선 첫 점(s = 0, data/tracks.json 첫 제어점)에서 진행 방향으로 FINISH_DEPTH(3m),
// 옆으로는 좌우 흰 경계선 안쪽 끝 사이(경계선은 결승선을 지나 그대로 이어진다 → 자연스럽게 연결, 같은 높이에서 겹치는 면 없음).
// 칸 크기 약 0.6m (제안, 지시 0.5~0.75m): 폭과 깊이를 칸 수로 나눠 칸이 딱 맞게 한다. 칸마다 점을 따로 써서 색이 번지지 않게 한다.
// 랩·체크포인트 판정(js/sim)은 바꾸지 않는다. 그림만이다.
export const FINISH_CELL = 0.6;
export function finishLine(track) {
  const h = track.hw[0] - MARKINGS.lineWidth, fx = track.tx[0], fy = track.ty[0];
  const cols = Math.max(2, Math.round((2 * h) / FINISH_CELL)), rows = Math.max(2, Math.round(FINISH_DEPTH / FINISH_CELL));
  const cw = (2 * h) / cols, rd = FINISH_DEPTH / rows;
  const at = (along, o) => { const q = offsetPoint(track, 0, o); return toWorld(q.x + fx * along, q.y + fy * along, 0); };
  const pos = [], nor = [], idx = [], dark = [], cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const d = (r + c) % 2 === 0 ? 1 : 0; // 왼쪽 앞 칸 = 검정
    const a0 = r * rd, a1 = (r + 1) * rd, o0 = -h + c * cw, o1 = -h + (c + 1) * cw;
    const base = pos.length / 3;
    for (const [al, o] of [[a0, o0], [a0, o1], [a1, o0], [a1, o1]]) { pos.push(...at(al, o)); nor.push(0, 1, 0); dark.push(d); }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2); // 바닥 띠와 같은 규칙 (a = 왼쪽, b = 오른쪽 → 위)
    const m = at((a0 + a1) / 2, (o0 + o1) / 2);
    cells.push({ row: r, col: c, dark: d === 1, x: m[0], y: m[2], along: (a0 + a1) / 2, lateral: (o0 + o1) / 2 });
  }
  return {
    name: 'finish', positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx),
    dark: new Uint8Array(dark), // 점마다 1 = 검정, 0 = 흰색
    rows, cols, cellWidth: cw, cellDepth: rd, halfWidth: h, cells,
    vertexCount: pos.length / 3, triangleCount: idx.length / 3,
  };
}

// 제동 거리판 (3D-1, PRD 7쪽 하버 링 '제동 거리판으로 추월할 지점을 익힌다'). 그림만 있고 주행 계산·충돌에는 영향 없음.
// - 위치는 2D 화면과 같은 계산(js/render/track-view.js brakeBoardPoints, data/tracks.json brakeBoards)을 그대로 쓴다:
//   헤어핀 기준 cornerS(900m) 앞 300·200·100m, 도로 끝에서 3m 바깥 잔디 위, 도로 양쪽 → 6개.
// - 판: 흰 바탕 숫자판(앞면, 다가오는 차 쪽을 봄) + 벽 색 몸통(뒷면·윗면·옆면·아랫면) + 기둥 1개. 크기는 BOARD (Codex 디자인 제안값).
// - 앞면 텍스처 좌표(u)는 다가오는 운전자 기준 왼쪽 0 → 오른쪽 1, v 는 아래 → 위 → 좌우 어느 쪽 판도 숫자가 바로 읽힌다.
//   같은 숫자는 같은 텍스처 칸(slot)을 쓴다 (labels 순서).
export const BOARD = Object.freeze({ width: 2.0, height: 1.2, bottom: 0.6, thickness: 0.08, postWidth: 0.12 });
export function brakeBoardGeometry(track, boardsDef) {
  const pts = brakeBoardPoints(track, boardsDef);
  const labels = [...new Set(pts.map((b) => b.dist))].sort((a, b) => b - a); // 300, 200, 100
  const face = { pos: [], nor: [], uv: [], idx: [] }, body = { pos: [], nor: [], idx: [] };
  const boards = [];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // 사각형 p0 p1 p2 p3 (둘레 순서)을 바깥 법선 n 이 앞면이 되도록 넣는다
  const quad = (g, p0, p1, p2, p3, n, uvs) => {
    const c = cross3(sub3(p1, p0), sub3(p3, p0));
    const flip = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0;
    const order = flip ? [0, 3, 2, 1] : [0, 1, 2, 3];
    const P = [p0, p1, p2, p3], base = g.pos.length / 3;
    for (const k of order) { g.pos.push(...P[k]); g.nor.push(...n); if (uvs) g.uv.push(...uvs[k]); }
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const B = BOARD;
  for (const b of pts) {
    const fx = Math.cos(b.heading), fy = Math.sin(b.heading), rx = -fy, ry = fx; // 진행 방향, 오른쪽 (2D 와 같은 heading)
    const P = (along, lat, h) => toWorld(b.x + fx * along + rx * lat, b.y + fy * along + ry * lat, h);
    const w = B.width / 2, z0 = B.bottom, z1 = B.bottom + B.height, t = B.thickness;
    const back = [fx, 0, fy], front = [-fx, 0, -fy], right = [rx, 0, ry], left = [-rx, 0, -ry];
    const slot = labels.indexOf(b.dist), K = labels.length;
    const vTop = 1 - slot / K, vBot = 1 - (slot + 1) / K;
    // 앞면: 왼쪽 아래 → 오른쪽 아래 → 오른쪽 위 → 왼쪽 위
    quad(face, P(0, -w, z0), P(0, w, z0), P(0, w, z1), P(0, -w, z1), front, [[0, vBot], [1, vBot], [1, vTop], [0, vTop]]);
    // 몸통 (앞면 바로 뒤로 두께 t)
    quad(body, P(t, -w, z0), P(t, w, z0), P(t, w, z1), P(t, -w, z1), back);
    quad(body, P(0, -w, z1), P(0, w, z1), P(t, w, z1), P(t, -w, z1), [0, 1, 0]);
    quad(body, P(0, -w, z0), P(0, w, z0), P(t, w, z0), P(t, -w, z0), [0, -1, 0]);
    quad(body, P(0, w, z0), P(t, w, z0), P(t, w, z1), P(0, w, z1), right);
    quad(body, P(0, -w, z0), P(t, -w, z0), P(t, -w, z1), P(0, -w, z1), left);
    // 기둥: 판 가운데 아래, 땅에서 판 아래까지
    const pw = B.postWidth / 2;
    quad(body, P(0, -pw, 0), P(0, pw, 0), P(0, pw, z0), P(0, -pw, z0), front);
    quad(body, P(t, -pw, 0), P(t, pw, 0), P(t, pw, z0), P(t, -pw, z0), back);
    quad(body, P(0, pw, 0), P(t, pw, 0), P(t, pw, z0), P(0, pw, z0), right);
    quad(body, P(0, -pw, 0), P(t, -pw, 0), P(t, -pw, z0), P(0, -pw, z0), left);
    // 도로 어느 쪽인지(진행 방향 오른쪽 = right): 2D 점 목록은 거리마다 [오른쪽, 왼쪽] 순서
    boards.push({ dist: b.dist, x: b.x, y: b.y, heading: b.heading, slot, side: boards.length % 2 === 0 ? 'right' : 'left' });
  }
  const f32 = (a) => new Float32Array(a);
  return {
    labels, boards,
    face: { name: 'boardFace', positions: f32(face.pos), normals: f32(face.nor), uvs: f32(face.uv), indices: new Uint32Array(face.idx), vertexCount: face.pos.length / 3, triangleCount: face.idx.length / 3 },
    body: { name: 'boardBody', positions: f32(body.pos), normals: f32(body.nor), indices: new Uint32Array(body.idx), vertexCount: body.pos.length / 3, triangleCount: body.idx.length / 3 },
  };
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
