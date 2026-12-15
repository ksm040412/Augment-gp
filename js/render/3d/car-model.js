// 3D-2 플레이어 차량 형상 (그리기 전용, 순수 계산). Three.js·DOM 없음 → Node에서 화면 없이 검사한다.
// - 디자인 (Codex·사용자 협의, 2026-12-14): 강화된 로우폴리 공통 포뮬러 차체, 흰 중앙 쐐기 노즈, 카본 헤일로·서스펜션,
//   검은 슬릭 타이어, 앞뒤 날개와 사이드포드가 구분되는 구조, 양쪽 사이드미러.
// - 이 파일은 '형상'만 만든다. 색은 칸(slot) 이름만 붙이고, 실제 색은 car-livery.js 의 리버리 자료가 정한다 (8종 리버리 대비).
// - 좌표: 차 기준 (f, u, r) = (앞, 위, 오른쪽) m. 원점은 차 가운데 바닥. 평면 (x, y)·진행 방향 heading 으로 옮기는 것은 그리는 쪽이 한다.
// - 크기는 경기 계산의 차 크기(js/sim/params.js CAR_SIZE 길이 5m·폭 2m) 안에 들어간다. 세부 치수는 모두 제안값이다.
// - 정밀 휠·운전자 헬멧·장갑·계기판·미러 반사는 다음 세부 작업이다.
import { CAR_SIZE } from '../../sim/params.js';

export const CAR_SLOTS = Object.freeze(['body', 'nose', 'carbon', 'tire', 'mirror']); // 리버리가 색을 정하는 칸

// 치수 (제안, m). 앞바퀴·뒷바퀴는 [앞뒤 위치, 반지름, 옆 중심, 폭]
export const CAR_DIM = Object.freeze({
  wheelFront: Object.freeze({ f: 1.55, radius: 0.33, r: 0.80, width: 0.32 }),
  wheelRear: Object.freeze({ f: -1.55, radius: 0.35, r: 0.78, width: 0.40 }),
  wheelSegments: 12,                 // 타이어 둘레 면 수 (로우폴리)
  noseTip: Object.freeze({ f: 2.30, u: 0.23 }),
  haloTop: 0.90,                     // 헤일로 고리 높이
  driverEye: Object.freeze({ f: 0.10, u: 0.80 }), // 운전자 눈 위치 (3D-3a 콕핏 카메라, 제안). 처음 시안 f −0.11·u 0.78 에서는 노즈 윗면이 뒤를 보여 노즈가 안 보였다 → 0.21m 앞·0.02m 위로 옮김 (docs/3D-MIGRATION.md 18절)
});

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function buildCarModel() {
  const pos = [], nor = [], idx = [], slotOf = [];
  const parts = [];
  // 볼록한 조각 하나: 면(4각형 또는 n각형) 목록을 받아 면마다 바깥을 보는 평면 법선으로 넣는다 (로우폴리 평면 음영)
  function solid(name, slot, faces) {
    const all = faces.flat();
    const c = all.reduce((a, p) => [a[0] + p[0] / all.length, a[1] + p[1] / all.length, a[2] + p[2] / all.length], [0, 0, 0]);
    const t0 = idx.length / 3;
    for (let poly of faces) {
      let n = norm(cross(sub(poly[1], poly[0]), sub(poly[2], poly[0])));
      const fc = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length, a[2] + p[2] / poly.length], [0, 0, 0]);
      if (dot(n, sub(fc, c)) < 0) { poly = [...poly].reverse(); n = n.map((v) => -v); } // 앞면(반시계)이 바깥을 보게
      const base = pos.length / 3;
      for (const p of poly) { pos.push(...p); nor.push(...n); slotOf.push(CAR_SLOTS.indexOf(slot)); }
      for (let k = 1; k + 1 < poly.length; k++) idx.push(base, base + k, base + k + 1);
    }
    parts.push({ name, slot, centroid: c, triStart: t0, triCount: idx.length / 3 - t0 });
  }
  // 육면체: 8 꼭짓점 [뒤아래왼, 뒤아래오, 뒤위오, 뒤위왼, 앞아래왼, 앞아래오, 앞위오, 앞위왼]
  const hexa = (name, slot, v) => solid(name, slot, [
    [v[0], v[1], v[2], v[3]], [v[4], v[5], v[6], v[7]], [v[0], v[1], v[5], v[4]],
    [v[3], v[2], v[6], v[7]], [v[0], v[3], v[7], v[4]], [v[1], v[2], v[6], v[5]],
  ]);
  // 앞뒤로 좁아지는 몸통 조각: 뒤(f0)와 앞(f1) 단면 [아래, 위, 왼쪽 r, 오른쪽 r]
  const taper = (name, slot, f0, [d0, t0, l0, r0], f1, [d1, t1, l1, r1]) => hexa(name, slot, [
    [f0, d0, l0], [f0, d0, r0], [f0, t0, r0], [f0, t0, l0], [f1, d1, l1], [f1, d1, r1], [f1, t1, r1], [f1, t1, l1]]);
  const box = (name, slot, f0, f1, u0, u1, r0, r1) => taper(name, slot, f0, [u0, u1, r0, r1], f1, [u0, u1, r0, r1]);
  // 두 점을 잇는 가는 막대 (서스펜션·헤일로), 단면 한 변 t
  function beam(name, slot, a, b, t) {
    const d = norm(sub(b, a));
    const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = norm(cross(d, ref)), e2 = norm(cross(d, e1));
    const o = (p, s1, s2) => [p[0] + (e1[0] * s1 + e2[0] * s2) * t / 2, p[1] + (e1[1] * s1 + e2[1] * s2) * t / 2, p[2] + (e1[2] * s1 + e2[2] * s2) * t / 2];
    hexa(name, slot, [o(a, -1, -1), o(a, 1, -1), o(a, 1, 1), o(a, -1, 1), o(b, -1, -1), o(b, 1, -1), o(b, 1, 1), o(b, -1, 1)]);
  }
  // 타이어: 옆(r) 방향 축의 각기둥 (둘레 n면 + 양쪽 n각형 뚜껑)
  function wheel(name, w, side) {
    const n = CAR_DIM.wheelSegments, rc = w.r * side, h = w.width / 2;
    const ring = (rr) => Array.from({ length: n }, (_, k) => { const a = (2 * Math.PI * k) / n; return [w.f + Math.cos(a) * w.radius, w.radius + Math.sin(a) * w.radius, rr]; });
    const inS = ring(rc - h), outS = ring(rc + h);
    const faces = [inS, outS];
    for (let k = 0; k < n; k++) faces.push([inS[k], inS[(k + 1) % n], outS[(k + 1) % n], outS[k]]);
    solid(name, 'tire', faces);
  }

  const FW = CAR_DIM.wheelFront, RW = CAR_DIM.wheelRear, NT = CAR_DIM.noseTip, HT = CAR_DIM.haloTop;
  box('floor', 'carbon', -1.15, 1.15, 0.04, 0.10, -0.72, 0.72);
  taper('tub', 'body', -0.55, [0.10, 0.62, -0.40, 0.40], 0.95, [0.13, 0.58, -0.32, 0.32]);
  taper('nose', 'nose', 0.95, [0.13, 0.58, -0.32, 0.32], NT.f, [0.16, 0.30, -0.08, 0.08]); // 흰 중앙 쐐기 노즈 (운전석 앞부터 끝까지 좁아짐)
  box('frontWing', 'carbon', 1.98, 2.42, 0.06, 0.13, -0.95, 0.95);
  for (const s of [-1, 1]) {
    const R = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    box(`frontFlap${s > 0 ? 'R' : 'L'}`, 'body', 1.98, 2.18, 0.13, 0.19, ...R(0.35, 0.92));
    box(`frontEndplate${s > 0 ? 'R' : 'L'}`, 'body', 1.95, 2.45, 0.06, 0.30, ...R(0.92, 0.97));
    // 사이드포드: 앞이 넓고 높으며 뒤로 좁아짐 (몸통 옆, 바퀴 사이)
    taper(`sidepod${s > 0 ? 'R' : 'L'}`, 'body', -0.95, [0.12, 0.42, ...R(0.40, 0.62)], 0.75, [0.12, 0.52, ...R(0.40, 0.88)]);
    box(`rearEndplate${s > 0 ? 'R' : 'L'}`, 'body', -2.48, -2.02, 0.40, 1.00, ...R(0.52, 0.56));
    // 서스펜션 (카본): 위·아래 팔
    beam(`suspFU${s}`, 'carbon', [1.05, 0.48, 0.28 * s], [FW.f, 0.42, (FW.r - FW.width / 2) * s], 0.045);
    beam(`suspFL${s}`, 'carbon', [1.10, 0.18, 0.28 * s], [FW.f, 0.22, (FW.r - FW.width / 2) * s], 0.045);
    beam(`suspRU${s}`, 'carbon', [-1.00, 0.45, 0.35 * s], [RW.f, 0.45, (RW.r - RW.width / 2) * s], 0.045);
    beam(`suspRL${s}`, 'carbon', [-1.05, 0.18, 0.35 * s], [RW.f, 0.22, (RW.r - RW.width / 2) * s], 0.045);
    // 헤일로 옆 고리: 앞 가운데 → 옆 → 뒤 → 몸통
    beam(`haloSideA${s}`, 'carbon', [0.62, HT, 0], [0.35, HT, 0.33 * s], 0.05);
    beam(`haloSideB${s}`, 'carbon', [0.35, HT, 0.33 * s], [-0.25, HT - 0.04, 0.36 * s], 0.05);
    beam(`haloRear${s}`, 'carbon', [-0.25, HT - 0.04, 0.36 * s], [-0.30, 0.62, 0.36 * s], 0.05);
    // 사이드미러 (청록): 카본 받침 + 미러 몸체
    beam(`mirrorStalk${s}`, 'carbon', [0.55, 0.57, 0.30 * s], [0.50, 0.70, 0.52 * s], 0.035);
    box(`mirror${s > 0 ? 'R' : 'L'}`, 'mirror', 0.44, 0.56, 0.66, 0.76, ...R(0.50, 0.66));
    wheel(`wheelF${s > 0 ? 'R' : 'L'}`, FW, s);
    wheel(`wheelR${s > 0 ? 'R' : 'L'}`, RW, s);
  }
  box('cockpit', 'carbon', -0.30, 0.60, 0.56, 0.64, -0.30, 0.30);           // 운전석 테두리 (어두운 칸)
  beam('haloPillar', 'carbon', [0.95, 0.58, 0], [0.62, HT, 0], 0.06);       // 헤일로 가운데 기둥
  taper('engineCover', 'body', -1.95, [0.30, 0.48, -0.12, 0.12], -0.30, [0.55, 0.86, -0.22, 0.22]);
  box('airboxIntake', 'carbon', -0.36, -0.28, 0.72, 0.86, -0.09, 0.09);
  box('rearWing', 'carbon', -2.45, -2.05, 0.82, 0.94, -0.52, 0.52);
  box('rearFlap', 'body', -2.25, -2.05, 0.94, 1.00, -0.52, 0.52);
  beam('rearPylon', 'carbon', [-1.90, 0.45, 0], [-2.25, 0.82, 0], 0.06);

  const f32 = (a) => new Float32Array(a);
  let minF = Infinity, maxF = -Infinity, minU = Infinity, maxU = -Infinity, minR = Infinity, maxR = -Infinity;
  for (let k = 0; k < pos.length; k += 3) {
    minF = Math.min(minF, pos[k]); maxF = Math.max(maxF, pos[k]); minU = Math.min(minU, pos[k + 1]); maxU = Math.max(maxU, pos[k + 1]); minR = Math.min(minR, pos[k + 2]); maxR = Math.max(maxR, pos[k + 2]);
  }
  return {
    positions: f32(pos), normals: f32(nor), indices: new Uint32Array(idx), slots: new Uint8Array(slotOf),
    vertexCount: pos.length / 3, triangleCount: idx.length / 3, parts,
    bounds: { minF, maxF, minU, maxU, minR, maxR, length: maxF - minF, width: maxR - minR, height: maxU - minU },
    // 카메라·검사용 기준점 (차 기준 좌표)
    keyPoints: {
      noseTip: [NT.f, NT.u, 0],
      frontWheelOuterL: [FW.f, FW.radius, -(FW.r + FW.width / 2)], frontWheelOuterR: [FW.f, FW.radius, FW.r + FW.width / 2],
      frontWheelTopL: [FW.f, 2 * FW.radius, -FW.r], frontWheelTopR: [FW.f, 2 * FW.radius, FW.r],
      haloTop: [0.62, HT, 0],
      driverEye: [CAR_DIM.driverEye.f, CAR_DIM.driverEye.u, 0], // 콕핏 카메라 눈 위치 (모델을 바꾸면 그 모델의 눈 위치를 쓴다)
    },
    size: CAR_SIZE,
  };
}

// 차 기준 점 (f, u, r) → 평면 (x, y)·높이. heading 은 평면 진행 방향(라디안), 오른쪽 = (−sin, cos) (track-geometry 와 같은 규칙)
export function carToWorld(pose, [f, u, r]) {
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  return { x: pose.x + c * f - s * r, y: pose.y + s * f + c * r, h: u };
}
