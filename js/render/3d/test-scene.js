// 3D-0 호환성 시험 장면 (PRD 14쪽). 그리기 전용이다.
// - 경기 계산(js/sim/)과 연결하지 않는다. 차의 움직임은 표시용이며 물리가 아니다.
// - 좌표는 PRD 14쪽 제안대로: 평면 (x, y) → 3D (x, 0, y), 1단위 = 1m, 높이는 Y축.
//   진행 방향 heading 은 Canvas와 같은 atan2(dy, dx) 이고, +X를 보는 모형은 rotation.y = −heading.
// - 이 파일만 Three.js를 불러온다. 기본 2D 화면은 이 파일을 내려받지 않는다 (js/boot.js).
import * as THREE from '../../../vendor/three/three.module.js';
import { CAR_SIZE } from '../../sim/params.js';

// 시험용 임시 색 (제안 · Codex 제안값). 최종 디자인이 아니다.
export const COLORS = Object.freeze({
  sky: '#87CEEB', asphalt: '#42464D', grass: '#529B52', line: '#F5F5F5',
  curbRed: '#E43D30', curbWhite: '#F2F2F2', car: '#00C8D7', tire: '#17191D',
});

// 시험용 도로 (제안). 하버 링 도로 폭 12~15m, 잔디 폭 10m(data/tracks.json)와 비슷한 크기로 둔다.
const ROAD = Object.freeze({ length: 240, width: 13, grass: 10, curbWidth: 1, curbLength: 2, dash: 3, gap: 6, lineWidth: 0.15 });
const DISPLAY_SPEED = 25;   // m/s, 표시용 움직임 (제안, 약 90km/h)
const FOV = 60;             // 도 (제안). 실기기 비교 후 정한다 (PRD 6쪽)
const WHEEL_R = 0.33;       // m (제안)
const NEAR = 0.3;           // m, 카메라 가까운 면 (제안: 깊이 정밀도를 위해 0.1보다 크게. 콕핏 단계에서 다시 정한다)

// 납작한 사각형 여러 개를 한 덩어리로 합친다 → 연석과 차선을 그리기 1회로 그린다
function flatQuads(quads) {
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const q of quads) {
    c.set(q.color);
    const v = [[q.x0, q.z0], [q.x0, q.z1], [q.x1, q.z1], [q.x0, q.z0], [q.x1, q.z1], [q.x1, q.z0]];
    for (const [x, z] of v) { pos.push(x, q.y, z); nor.push(0, 1, 0); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// 겹친 평면(지면 0m · 도로 0.02m · 표시 0.03m)이 카메라 위치에 따라 깜빡이거나 가려지지 않도록,
// 아래층일수록 깊이를 뒤로 민다 (polygonOffset). 처음 판은 차가 x≈86m일 때 지면이 도로를 덮었다(검사로 발견).
const layer = (n) => (n ? { polygonOffset: true, polygonOffsetFactor: n, polygonOffsetUnits: n } : {});

function buildTrackPiece(scene) {
  const lambert = (color, n) => new THREE.MeshLambertMaterial({ color, ...layer(n) });
  // 지면(잔디) — 넓은 평면 하나
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), lambert(COLORS.grass, 4));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  // 아스팔트 직선 — X축 방향
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD.length, ROAD.width), lambert(COLORS.asphalt, 2));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.02;
  scene.add(road);
  // 연석(빨강·흰색 반복)과 가운데 점선
  const quads = [];
  const half = ROAD.width / 2;
  const x0 = -ROAD.length / 2;
  for (let i = 0; i * ROAD.curbLength < ROAD.length; i++) {
    const a = x0 + i * ROAD.curbLength, b = Math.min(a + ROAD.curbLength, -x0);
    const color = i % 2 ? COLORS.curbWhite : COLORS.curbRed;
    quads.push({ x0: a, x1: b, z0: -half - ROAD.curbWidth, z1: -half, y: 0.03, color });
    quads.push({ x0: a, x1: b, z0: half, z1: half + ROAD.curbWidth, y: 0.03, color });
  }
  for (let a = x0; a + ROAD.dash <= -x0; a += ROAD.dash + ROAD.gap) {
    quads.push({ x0: a, x1: a + ROAD.dash, z0: -ROAD.lineWidth / 2, z1: ROAD.lineWidth / 2, y: 0.03, color: COLORS.line });
  }
  scene.add(new THREE.Mesh(flatQuads(quads), new THREE.MeshLambertMaterial({ vertexColors: true })));
}

// 임시 차량: 기본 도형 조합 (정식 차량·콕핏은 이후 단계에서 Codex가 만든다). +X를 본다.
function buildCar() {
  const L = CAR_SIZE.length, W = CAR_SIZE.width; // 5.0 × 2.0 m — 판정 크기와 같다
  const body = new THREE.MeshLambertMaterial({ color: COLORS.car });
  const dark = new THREE.MeshLambertMaterial({ color: COLORS.tire });
  const car = new THREE.Group();
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); car.add(b); return b; };
  box(2.6, 0.45, 0.9, -0.2, 0.45, 0, body);          // 몸통
  box(1.3, 0.28, 0.45, 1.55, 0.36, 0, body);         // 노즈
  box(0.45, 0.06, W * 0.95, L / 2 - 0.25, 0.18, 0, body); // 앞날개
  box(0.4, 0.06, W * 0.75, -L / 2 + 0.2, 0.95, 0, body);  // 뒷날개 판
  box(0.3, 0.5, 0.12, -L / 2 + 0.25, 0.7, 0, dark);   // 뒷날개 기둥
  box(1.4, 0.35, 1.7, -0.6, 0.38, 0, body);          // 사이드포드
  box(0.5, 0.3, 0.45, 0.25, 0.8, 0, dark);           // 운전석(헬멧 자리)
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.38, 14);
  wheelGeo.rotateX(Math.PI / 2); // 바퀴 축 = Z
  for (const [x, z] of [[1.6, 0.8], [1.6, -0.8], [-1.6, 0.82], [-1.6, -0.82]]) {
    const w = new THREE.Mesh(wheelGeo, dark);
    w.position.set(x, WHEEL_R, z);
    car.add(w);
    wheels.push(w);
  }
  return { car, wheels };
}

export function createTestScene(canvas, { maxDpr = 1.5 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); // 실패하면 예외 → 화면 흐름 쪽에서 안내
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  scene.add(new THREE.HemisphereLight(0xffffff, COLORS.grass, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(30, 50, 20);
  scene.add(sun);
  buildTrackPiece(scene);
  const { car, wheels } = buildCar();
  scene.add(car);
  const camera = new THREE.PerspectiveCamera(FOV, 1, NEAR, 1500);

  let t = 0;
  let dpr = 1;
  const span = ROAD.length - 40; // 도로 끝 20m 앞에서 처음으로 돌아간다
  function update(dt) {
    t += dt;
    const d = t * DISPLAY_SPEED;
    const heading = 0; // 표시용 직선 주행 (물리 아님)
    const x = (d % span) - span / 2;
    car.position.set(x, 0, 0);       // 평면 (x, 0) → 3D (x, 0, 0)
    car.rotation.y = -heading;
    for (const w of wheels) w.rotation.z = -d / WHEEL_R;
    // 차 뒤쪽 위에서 앞을 보는 시험용 카메라 (T-Cam 아님, 제안값)
    camera.position.set(x - 9, 3.2, 0);
    camera.lookAt(x + 12, 0.6, 0);
    return x;
  }
  update(0);

  return {
    revision: THREE.REVISION,
    renderer,
    resize(width, height, devicePixelRatio) {
      dpr = Math.min(devicePixelRatio || 1, maxDpr);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    frame(dt) {
      const x = update(dt);
      renderer.render(scene, camera);
      return x;
    },
    stats() {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, bufferW: size.x, bufferH: size.y, dpr, aspect: camera.aspect, carX: car.position.x };
    },
  };
}
