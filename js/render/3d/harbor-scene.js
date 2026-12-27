// 3D-1 하버 링 확인 장면 (PRD 14쪽, 첫 작업: 도로 형상). 그리기 전용이다.
// - 형상은 track-geometry.js 가 코스 자료(js/sim/track.js buildTrack 결과)로 계산한다. 이 파일은 Three.js 객체로 옮기기만 한다.
// - 경기 계산·입력을 직접 하지 않는다. 3D-2 첫 작업: 플레이어 차량(차량 ID p1)과 기본 T-Cam 을 더했다.
//   기본(player 없음): 차는 표시용 순회 위치(코스 중심선, 물리 아님)를 따라간다 (?view=3d&cam=tcam, 기존 검사 보존).
//   3D-2 두 번째 작업: player = { id, pose(), info() } 를 넘기면 그 차량 ID 의 실제 주행 자세(화면 쪽 주행 고리가 계산)를 그린다 (?view=3d&drive=1).
//   장면은 자세를 읽어 그리기만 한다. 3D-3a: 콕핏(운전자 눈높이, 차에 고정) 시점을 더했다. T-Cam 과 같은 차 자세를 쓴다.
// - 카메라는 확인용 임시 카메라다 (전체 · 직선 · 왼쪽 코너 · 오른쪽 코너 · 자동 순회). 순회는 표시 전용 움직임이며 물리가 아니다.
// - 색은 harbor-palette.js 한 곳에서 관리한다 (Codex 시작 제안값). 텍스처·장식은 Codex 디자인 확정 뒤 반영한다.
import * as THREE from '../../../vendor/three/three.module.js';
import { CHASE, TOUR_CAM, advanceTour, chaseCamera, smoothHeading } from './chase-camera.js';
import { buildCarModel, CAR_SLOTS } from './car-model.js';
import { LIVERIES, DEFAULT_LIVERY, RIVAL_LIVERIES, WHEEL_LOOK, GHOST_LOOK } from './car-livery.js';
import { WHEEL_SLOTS, buildTireModel, wheelMounts, wheelEuler, steerAngle, createSpin, spinStep, resetSpin } from './car-wheels.js';
import { TCAM, tcamFov, tcamPose } from './tcam.js';
import { COCKPIT, cockpitFov, cockpitPose, splitSeeThrough } from './cockpit.js';
import { WHEEL, buildWheelModel, wheelAngle } from './cockpit-wheel.js';
import { poseAt, project as projectOnTrack } from '../../sim/track.js';
import { brakeBoardGeometry, buildTrackGeometry, curbPlan, geometryTotals, offsetPoint, offsetPointAt, trackBounds, viewSpots } from './track-geometry.js';
import { PALETTE } from './harbor-palette.js';
import { createRearMirror, MIRROR_LAYER, rearWallSectors } from './rear-mirror.js';

export const COLORS = PALETTE;
// 조명 (제안): 반구광(하늘색 흰빛) + 해. Lambert 재질의 위를 보는 면 밝기 = (반구광 + 해 × cos θ) / π.
// 해 방향 (300, 500, 200) → cos θ = 0.811. 1.6 + 1.9 × 0.811 ≈ 3.14 ≈ π → 위를 보는 면이 팔레트 색 그대로 보인다(지나치게 어둡거나 밝지 않게).
// 세운 면(벽 옆면)은 이보다 어둡게 보여 높이가 드러난다. 실시간 그림자·후처리는 쓰지 않는다.
export const LIGHT = Object.freeze({ hemi: 1.6, sun: 1.9, sunDir: [300, 500, 200] });
const FOV = 60;              // 도 (제안, 3D-0과 같음)
const NEAR = 0.5, FAR = 4000;
// 추적 카메라 위치·순회 속도는 chase-camera.js (화면 없이 검사하는 순수 계산)
export const VIEWS = Object.freeze(['overview', 'straight', 'left', 'right', 'tour', 'tcam', 'cockpit']);
export const VIEW_LABELS = Object.freeze({ overview: '전체', straight: '직선', left: '왼쪽 코너', right: '오른쪽 코너', tour: '순회', tcam: 'T-Cam', cockpit: '콕핏' });
// 차에 붙은 온보드 시점 (차를 보이고, 차 자세를 따라간다). T-Cam 이 기본, 콕핏은 선택 (PRD 1·3쪽)
export const ONBOARD = Object.freeze(['tcam', 'cockpit']);
// 순회 위치가 움직이는 카메라 (T-Cam 은 순회 위치의 차를 따라간다)
const MOVING = new Set(['tour', 'tcam', 'cockpit']);

// 겹친 평면이 깜빡이지 않도록 아래층일수록 깊이를 뒤로 민다 (3D-0에서 검증한 방식)
const layer = (n) => (n ? { polygonOffset: true, polygonOffsetFactor: n, polygonOffsetUnits: n } : {});

function toThree(g) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3));
  geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

// 경계선(한 색)·연석(점마다 빨강·흰색)·결승선 체크무늬(점마다 검정·흰색)를 합친 형상. 재질 색은 팔레트에서 읽는다 (Three.js 가 sRGB → 선형으로 바꿔 준다)
function markingsGeometry(lines, curbs, finish) {
  const line = new THREE.Color(COLORS.line), red = new THREE.Color(COLORS.curbRed), white = new THREE.Color(COLORS.curbWhite);
  const fw = new THREE.Color(COLORS.finish), fb = new THREE.Color(COLORS.finishBlack);
  const parts = [[lines, () => line], [curbs, (k) => (curbs.red[k] ? red : white)], [finish, (k) => (finish.dark[k] ? fb : fw)]];
  const nv = parts.reduce((a, [g]) => a + g.vertexCount, 0), ni = parts.reduce((a, [g]) => a + g.indices.length, 0);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let v0 = 0, i0 = 0;
  for (const [g, color] of parts) {
    pos.set(g.positions, v0 * 3); nor.set(g.normals, v0 * 3);
    for (let k = 0; k < g.vertexCount; k++) { const c = color(k); col.set([c.r, c.g, c.b], (v0 + k) * 3); }
    for (let k = 0; k < g.indices.length; k++) idx[i0 + k] = g.indices[k] + v0;
    v0 += g.vertexCount; i0 += g.indices.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

// 제동 거리판 숫자 텍스처: 숫자마다 한 칸(위 → 아래 = labels 순서), 캔버스로 한 번만 그린다 (외부 글꼴·파일 없음, 시스템 글꼴).
// 흰 바탕(boardFace)·얇은 어두운 테두리·굵은 숫자(boardText). 같은 숫자의 판은 같은 칸을 쓴다.
const BOARD_TEX = Object.freeze({ w: 512, h: 307 }); // 판 2m × 1.2m 비율 (제안)
function boardTexture(labels, maxAniso) {
  const c = document.createElement('canvas');
  c.width = BOARD_TEX.w; c.height = BOARD_TEX.h * labels.length;
  const g = c.getContext('2d');
  labels.forEach((label, k) => {
    const y0 = k * BOARD_TEX.h, b = 12;
    g.fillStyle = COLORS.boardText; g.fillRect(0, y0, BOARD_TEX.w, BOARD_TEX.h);
    g.fillStyle = COLORS.boardFace; g.fillRect(b, y0 + b, BOARD_TEX.w - 2 * b, BOARD_TEX.h - 2 * b);
    g.fillStyle = COLORS.boardText;
    g.font = `bold ${Math.round(BOARD_TEX.h * 0.72)}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(label), BOARD_TEX.w / 2, y0 + BOARD_TEX.h * 0.54);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso; // 비스듬히 볼 때 숫자 번짐을 줄인다
  return t;
}
function mergeGeo(a, b) { // 같은 재질로 그릴 두 형상(위치·법선·번호)을 한 덩어리로 → 그리기 1회
  const pos = new Float32Array(a.positions.length + b.positions.length), nor = new Float32Array(pos.length);
  pos.set(a.positions); pos.set(b.positions, a.positions.length); nor.set(a.normals); nor.set(b.normals, a.normals.length);
  const idx = new Uint32Array(a.indices.length + b.indices.length);
  idx.set(a.indices); for (let k = 0; k < b.indices.length; k++) idx[a.indices.length + k] = b.indices[k] + a.vertexCount;
  return { positions: pos, normals: nor, indices: idx, vertexCount: a.vertexCount + b.vertexCount, triangleCount: a.triangleCount + b.triangleCount };
}

const PROBE_MAX_FRAMES = 1200; // 검사용 연속 읽기 한도 (제안: 120FPS 10초). 무한 대기 방지

// 차 형상(car-model.js)에 리버리(car-livery.js) 색을 점 색으로 입힌다 → 차 한 대 = 한 덩어리 = 그리기 1회
function carGeometry(model, livery, indices = null) {
  const cols = CAR_SLOTS.map((k) => new THREE.Color(livery.slots[k]));
  const col = new Float32Array(model.vertexCount * 3);
  for (let k = 0; k < model.vertexCount; k++) { const c = cols[model.slots[k]]; col.set([c.r, c.g, c.b], k * 3); }
  const g = toThree(indices ? { ...model, indices } : model);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// 2-2d 바퀴 형상(car-wheels.js)에 바퀴 색(car-livery.js WHEEL_LOOK)을 점 색으로 입힌다. 8대 모두 같은 바퀴 → 형상 하나를 함께 쓴다
function tireGeometry(model) {
  const cols = WHEEL_SLOTS.map((k) => new THREE.Color(WHEEL_LOOK[k]));
  const col = new Float32Array(model.vertexCount * 3);
  for (let k = 0; k < model.vertexCount; k++) { const c = cols[model.slots[k]]; col.set([c.r, c.g, c.b], k * 3); }
  const g = toThree(model);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function createHarborScene(canvas, { maxDpr = 1.5, track, view = 'overview', boards = null, player = null, mock = null, rivals = null, artPack = null, playerLivery = 'original', playerHelmet = 'helmet-original' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  const ambient = new THREE.HemisphereLight(0xffffff, COLORS.grass, LIGHT.hemi);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff, LIGHT.sun);
  sun.position.set(...LIGHT.sunDir);
  scene.add(sun);

  const plan = curbPlan(track);
  const geo = buildTrackGeometry(track, plan);
  const totals = geometryTotals(geo);
  // 제동 거리판 (data/tracks.json brakeBoards, 2D 와 같은 위치 계산). 자료가 없으면 만들지 않는다
  const bgeo = boards ? brakeBoardGeometry(track, boards) : null;
  const bounds = trackBounds(track);
  // 앞면만 그린다 (FrontSide). 삼각형 방향 오류를 양면 재질로 숨기지 않는다.
  const mat = (color, n) => new THREE.MeshLambertMaterial({ color, side: THREE.FrontSide, ...layer(n) });
  const meshes = {
    asphalt: new THREE.Mesh(toThree(geo.asphalt), mat(COLORS.asphalt, 2)),
    grass: new THREE.Mesh(toThree(geo.grass), mat(COLORS.grass, 2)),
    // 안전벽 + 제동 거리판 몸통·기둥(같은 벽 색): 한 덩어리 → 그리기 1회
    wall: new THREE.Mesh(toThree(bgeo ? mergeGeo(geo.wall, bgeo.body) : geo.wall), mat(COLORS.wall, 0)),
    // 경계선 + 적백 연석 + 결승선 체크무늬: 점 색으로 한 덩어리 → 그리기 1회 (칸마다 Mesh 를 만들지 않는다).
    // 결승선은 경계선 안쪽에만 있어 같은 덩어리 안에서 겹치는 면이 없고, 아래 아스팔트는 깊이를 뒤로 민다(layer 2) → 깜빡임 없음
    markings: new THREE.Mesh(markingsGeometry(geo.lines, geo.curbs, geo.finish), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.FrontSide })),
  };
  if (bgeo) {
    // 거리판 숫자 면 6개: 한 텍스처(숫자마다 한 칸)·한 Mesh → 그리기 1회. 조명 없이(MeshBasic) 바탕색이 팔레트 그대로 보인다
    const fg = toThree(bgeo.face);
    fg.setAttribute('uv', new THREE.BufferAttribute(bgeo.face.uvs, 2));
    meshes.boardFace = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ map: boardTexture(bgeo.labels, renderer.capabilities.getMaxAnisotropy()), side: THREE.FrontSide }));
  }
  for (const [name, m] of Object.entries(meshes)) { m.name = name; scene.add(m); }
  // 바다(바닥) — 코스 밖 넓은 평면 하나 (임시)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(bounds.w + 2000, bounds.h + 2000), mat(COLORS.sea, 6));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(bounds.cx, -0.05, bounds.cy);
  sea.name = 'sea';
  scene.add(sea);
  const experimentLandscape = artPack?.landscape({ renderer, scene, track, meshes, ambient, sun, sea, THREE });

  // 플레이어 차량 (3D-2). 차량 ID 로 찾고, 운전 주체만 바꿔 끼울 수 있게 목록으로 둔다.
  // player 가 없으면 p1 = 순회 위치를 따라가는 표시용 차, 있으면 player.id = 실제 주행 차(운전 주체 'human', 자세는 player.pose()).
  const carModel = buildCarModel();
  const cars = player ? [{ id: player.id, driver: 'human', livery: player.livery || DEFAULT_LIVERY }] : [{ id: 'p1', driver: 'tour', livery: DEFAULT_LIVERY }];
  const carMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.FrontSide });
  // 2-3a 충돌하지 않는 차(복구 고스트·완주)용 반투명 재질: 처음 한 번만 만들고 차마다 재질만 바꿔 끼운다 (형상 재생성 없음)
  const ghostMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.FrontSide, transparent: true, opacity: GHOST_LOOK.opacity, depthWrite: false });
  for (const c of cars) {
    c.mesh = new THREE.Mesh(carGeometry(carModel, LIVERIES[c.livery]), carMaterial);
    c.mesh.name = `car-${c.id}`;
    c.mesh.visible = false;
    scene.add(c.mesh);
  }
  let followId = cars[0].id; // T-Cam 이 따라갈 차량 ID
  // 콕핏 반투명 기둥 (Codex 3D-3a 검토 P1): 시점 차(내 차)에만 붙인다. 형상·재질은 처음에 한 번만 만든다.
  // 내 차 색인을 [나머지 | 기둥] 순서로 바꿔 두고, 콕핏에서는 앞부분만(drawRange) 불투명으로, 기둥은 같은 점 자료를 쓰는 반투명 덩어리로 그린다.
  // T-Cam·다른 시점에서는 전체를 그려 모양·색·그리기 횟수(1회)가 그대로다. 다른 차는 원래 형상 그대로라 기둥이 불투명하다.
  const seeThrough = splitSeeThrough(carModel);
  let pillarOpacity = COCKPIT.pillarOpacity;
  const pillarMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.FrontSide, transparent: true, opacity: pillarOpacity, depthWrite: false });
  {
    const own = cars[0];
    own.mesh.geometry.dispose();
    own.mesh.geometry = carGeometry(carModel, LIVERIES[own.livery], seeThrough.indices);
    const pg = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) pg.setAttribute(k, own.mesh.geometry.getAttribute(k)); // 점 자료 공유 (복사 없음)
    pg.setIndex(new THREE.BufferAttribute(seeThrough.seeThroughIndices, 1));
    pg.computeBoundingSphere();
    own.pillar = new THREE.Mesh(pg, pillarMaterial);
    own.pillar.name = `car-${own.id}-cockpit-pillar`;
    own.pillar.renderOrder = 10; // 불투명 장면을 다 그린 뒤 (투명 재질은 원래도 나중에 그린다)
    own.pillar.visible = false;
    own.mesh.add(own.pillar); // 차와 함께 움직인다
  }
  // 3D-3b 콕핏 임시 핸들 (cockpit-wheel.js): 내 차에만 붙이고 콕핏에서만 보인다. 형상은 처음에 한 번만 만들고 차와 같은 재질(그리기 +1회).
  // 기울기 묶음(위치·rotation.z) 안에서 핸들만 rotation.x = 조향각으로 돌린다. 실제 주행이면 물리 조향 상태(보간), 순회 차는 0
  const wheelModel = buildWheelModel();
  const wheel = { tilt: new THREE.Group(), mesh: new THREE.Mesh(carGeometry(wheelModel, LIVERIES[cars[0].livery]), carMaterial), steer: 0, testSteer: null };
  wheel.tilt.name = `car-${cars[0].id}-cockpit-wheel`;
  wheel.tilt.position.set(WHEEL.center.f, WHEEL.center.u, 0);
  wheel.tilt.rotation.z = (WHEEL.tilt * Math.PI) / 180;
  wheel.tilt.visible = false;
  wheel.tilt.add(wheel.mesh);
  cars[0].mesh.add(wheel.tilt);
  // 3D-4 모형 차 (PRD 14쪽 '8대 부하는 동일 모델을 반복 배치해 예비 측정'): 실제 주행일 때만, mock = [{ ahead, lateral }] 자리마다
  // 내 차와 같은 모형·같은 재질을 하나 더 세운다(형상 하나를 함께 쓰고 차마다 그리기 1번). 그림만 있다:
  // 경기 계산·충돌·AI·차량 목록과 연결하지 않고, 내 차 진행 거리 앞 ahead m · 옆 lateral m 자리에 매 프레임 놓는다(통과해도 부딪히지 않음)
  const mockCars = [];
  if (player && Array.isArray(mock) && mock.length) {
    const g = carGeometry(carModel, LIVERIES[DEFAULT_LIVERY]);
    for (const slot of mock) {
      const m = new THREE.Mesh(g, carMaterial);
      m.name = `mock-car-${mockCars.length + 1}`;
      m.visible = false;
      scene.add(m);
      mockCars.push({ mesh: m, ahead: slot.ahead, lateral: slot.lateral, pose: null });
    }
  }
  // 2-2c 실제 경쟁 차 (8대 경기 ?view=3d&race=1): rivals = { ids: [차량 ID], poses() → [{ id, x, y, heading }] (같은 순서) }.
  // 자세는 화면 쪽이 경기 고리의 마지막 두 계산 사이 보간(lerpPose)으로 넘긴다. 이 파일은 받은 자세에 그리기만 한다.
  // 같은 모형·같은 재질, 색만 차량 ID 별 임시 리버리(car-livery.js RIVAL_LIVERIES). 차마다 그리기 1번.
  // 모형 차(mock)와 함께 쓰지 않는다 (화면 쪽이 경기 모드에서는 mock 을 넘기지 않는다 → 같은 자리 중복 표시 없음)
  if (rivals && Array.isArray(mock) && mock.length) throw new Error('실제 경쟁 차와 모형 차를 함께 그리지 않습니다');
  const rivalCars = [];
  if (player && rivals && Array.isArray(rivals.ids)) {
    for (const id of rivals.ids) {
      const livery = RIVAL_LIVERIES[id] || LIVERIES[DEFAULT_LIVERY];
      const m = new THREE.Mesh(carGeometry(carModel, livery), carMaterial);
      m.name = `rival-${id}`;
      m.visible = false;
      scene.add(m);
      rivalCars.push({ id, mesh: m, livery: livery.name, pose: null, steer: 0, roll: 0, ghost: false });
    }
  }
  // 2-2d 바퀴 (car-wheels.js): 차 몸체와 따로, 모든 차의 바퀴를 인스턴싱 두 덩어리로 그린다 → 바퀴 32개라도 그리기 1~2번.
  // 무늬 바퀴(sharp)와 빠를 때 쓰는 흐린 바퀴(blur, 무늬 평균색). 형상은 처음 한 번만 만들고 매 프레임 자리(행렬)만 바꾼다.
  // 앞바퀴 각도 = 보간한 물리 조향 상태, 굴림 = 경기 고리가 쌓은 앞 방향 이동 거리(보간). 물리 값을 바꾸지 않는다.
  const MOUNTS = wheelMounts();
  const tireModel = buildTireModel(), tireBlurModel = buildTireModel({ blurred: true });
  const wheelOwners = [];
  const ownCar = cars[0];
  const ownSteer = () => (ownCar.driver === 'human' && player.steer ? player.steer() : 0);
  const ownRoll = () => (ownCar.driver === 'human' ? (player.roll ? player.roll() : 0) : tourRoll);
  // 2-3a: 내 차 고스트 표시는 T-Cam 등 밖에서 볼 때만 (콕핏에서는 내 차 몸체를 그대로 둔다)
  const ownGhost = () => ownCar.driver === 'human' && current !== 'cockpit' && !!(player.ghost && player.ghost());
  const addOwner = (id, mesh, steer, roll, ghost = () => false) => wheelOwners.push({ id, mesh, steer, roll, ghost, spinF: createSpin(), spinR: createSpin(), lastSteer: 0 });
  addOwner(ownCar.id, ownCar.mesh, ownSteer, ownRoll, ownGhost);
  for (const r of rivalCars) addOwner(r.id, r.mesh, () => r.steer, () => r.roll, () => r.ghost);
  for (const m of mockCars) addOwner(m.mesh.name, m.mesh, () => 0, ownRoll); // 모형 차는 내 차 진행을 따라 놓이므로 같은 굴림
  const wheelCap = (wheelOwners.length + 1) * MOUNTS.length; // +1 = 검사 전용 앞차 자리
  const makeWheels = (model, name) => {
    const m = new THREE.InstancedMesh(tireGeometry(model), carMaterial, wheelCap);
    m.name = name; m.count = 0; m.visible = false;
    m.frustumCulled = false; // 바퀴가 차마다 흩어져 있어 한 덩어리 경계구가 맞지 않는다 (그리기 1번이라 자르기 이득도 작음)
    scene.add(m);
    return m;
  };
  const wheelsSharp = makeWheels(tireModel, 'wheels'), wheelsBlur = makeWheels(tireBlurModel, 'wheels-blur');
  const artVehicleRoots = artPack ? [
    { id: ownCar.id, root: ownCar.mesh, own: true, ghost: ownGhost },
    ...rivalCars.map(r => ({ id: r.id, root: r.mesh, own: false, ghost: () => r.ghost, ...(rivals.skinned === r.id ? { skin: true } : {}) })),
  ] : null;
  const experimentCars = artPack?.vehicles({
    renderer, scene, mirrorLayer: MIRROR_LAYER, materials: experimentLandscape?.materials,
    roots: artVehicleRoots,
  });
  let equippedPaint='original',driverHelmet=null,driverMount=null;
  if(player&&artPack?.id==='ag07'&&artPack.mountDriverHelmet){
    try {
      ({helmet:driverHelmet,mount:driverMount}=artPack.mountDriverHelmet(ownCar.mesh,playerHelmet));
    }catch(error){console.warn('AG07 optional driver helmet unavailable.',error);}
  }
  // 온라인 상대 한 명의 스킨·헬멧 (rivals.skinned = 차량 ID). 싱글플레이는 넘기지 않는다.
  let rivalLook = null, rivalHead = null;
  function setRivalLook({ livery, helmet }) {
    const r = rivalCars.find(c => c.id === rivals?.skinned);
    if (!r) return null;
    try { livery = experimentCars?.setRivalLivery?.(r.id, livery) ?? null; }
    catch (error) { console.warn('상대 스킨을 입히지 못했습니다.', error); livery = null; }
    if (artPack?.mountDriverHelmet && rivalHead?.id !== helmet) {
      rivalHead?.mount.dispose(); rivalHead?.helmet.dispose(); rivalHead = null;
      try {
        rivalHead = { id: helmet, ...artPack.mountDriverHelmet(r.mesh, helmet) };
        rivalHead.mount.object.traverse(o => { if (o.isMesh) o.layers.enable(MIRROR_LAYER); });
      } catch (error) { console.warn('상대 헬멧을 올리지 못했습니다.', error); }
    }
    return rivalLook = { livery, helmet: rivalHead ? helmet : null };
  }
  const HELMET_REACH = 90; // 이보다 먼 상대의 헬멧은 그리지 않는다 (m, 제안)
  function placeRivalHead() {
    if (!rivalHead) return;
    const r = rivalCars.find(c => c.id === rivals.skinned);
    rivalHead.mount.object.visible = !r.ghost && r.mesh.position.distanceTo(camera.position) < HELMET_REACH;
  }
  const experimentCockpit = artPack?.cockpit({ renderer, root: ownCar.mesh, materials: experimentLandscape?.materials });
  const experimentAtmosphere = artPack?.atmosphere?.({
    renderer, scene, track, meshes, ambient, sun, sea, THREE, vehicleRoots:artVehicleRoots,
    landscape:experimentLandscape,
  });
  let artRenderMs=0;
  if (experimentCars) {
    // Keep the genuine standard transforms/logic, but never draw the stock
    // rigid bodies or their wheels a second time in either camera.
    for (const m of [ownCar.mesh, ownCar.pillar, ...rivalCars.map(r => r.mesh), wheelsSharp, wheelsBlur]) m.layers.set(31);
  }
  if (experimentCockpit) wheel.mesh.layers.set(31);
  const wm = { local: new THREE.Matrix4(), out: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3() };
  // spin = true 는 새 프레임을 그릴 때만 (시점 전환·크기 바꾸기에서 다시 놓을 때는 돌리지 않는다)
  function placeWheels(spin) {
    let ns = 0, nb = 0;
    for (const o of wheelOwners) {
      if (!o.mesh.visible) { if (spin) { resetSpin(o.spinF); resetSpin(o.spinR); } continue; }
      const roll = o.roll(), st = steerAngle(o.steer());
      o.lastSteer = st;
      if (spin) { spinStep(o.spinF, roll, MOUNTS[0].radius); spinStep(o.spinR, roll, MOUNTS[2].radius); }
      if (o.ghost() || experimentCars) continue; // 2-3a 고스트 차는 바퀴를 그리지 않는다 (회전 상태는 계속 센다 → 고스트가 끝나도 바퀴가 튀지 않음)
      o.mesh.updateMatrix();
      for (const w of MOUNTS) {
        const sp = w.front ? o.spinF : o.spinR;
        // 차 기준: 자리 (f, u, r) → 왼쪽 바퀴 반 바퀴·앞바퀴 조향·굴림 (car-wheels.js wheelEuler) → 크기 (반지름, 반지름, 폭)
        const [ex, ey, ez] = wheelEuler(w, st, sp.angle);
        wm.e.set(ex, ey, ez, 'YXZ');
        wm.q.setFromEuler(wm.e);
        wm.local.compose(wm.p.set(w.f, w.u, w.r), wm.q, wm.s.set(w.radius, w.radius, w.width));
        wm.out.multiplyMatrices(o.mesh.matrix, wm.local);
        if (sp.blur) wheelsBlur.setMatrixAt(nb++, wm.out); else wheelsSharp.setMatrixAt(ns++, wm.out);
      }
    }
    for (const [m, n] of [[wheelsSharp, ns], [wheelsBlur, nb]]) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }
  }
  const wheelInfo = () => ({
    sharp: wheelsSharp.count, blur: wheelsBlur.count, instances: wheelsSharp.count + wheelsBlur.count, calls: (wheelsSharp.count > 0) + (wheelsBlur.count > 0), capacity: wheelCap,
    triangles: tireModel.triangleCount, blurTriangles: tireBlurModel.triangleCount, vertices: tireModel.vertexCount,
    owners: wheelOwners.map((o) => ({ id: o.id, visible: o.mesh.visible, ghost: o.ghost(), steerAngle: o.lastSteer, roll: o.spinF.roll,
      front: { angle: o.spinF.angle, rate: o.spinF.rate, blur: o.spinF.blur }, rear: { angle: o.spinR.angle, rate: o.spinR.rate, blur: o.spinR.blur } })),
  });
  function placeRivals() {
    if (!rivalCars.length) return;
    const list = rivals.poses();
    for (let k = 0; k < rivalCars.length; k++) {
      const r = rivalCars[k], drawn = list[k]; // 화면 쪽이 보간한 물리 차 자세 (poseAt 방향 아님)
      if (!drawn || drawn.id !== r.id) throw new Error(`경쟁 차 자세 순서 오류: ${r.id}`);
      r.mesh.position.set(drawn.x, 0, drawn.y);
      r.mesh.rotation.set(0, -drawn.heading, 0);
      r.pose = { x: drawn.x, y: drawn.y, heading: drawn.heading };
      r.steer = Number.isFinite(drawn.steer) ? drawn.steer : 0; r.roll = Number.isFinite(drawn.roll) ? drawn.roll : 0; // 2-2d 바퀴용 (보간 값)
      r.ghost = !!drawn.ghost; // 2-3a 충돌하지 않는 차: 반투명
      r.mesh.material = r.ghost ? ghostMaterial : carMaterial;
    }
  }
  let mockHint = -1;
  function placeMocks(pose) {
    if (!mockCars.length) return;
    let pr = projectOnTrack(track, pose.x, pose.y, mockHint);
    const near = poseAt(track, pr.s);
    if (Math.hypot(near.x - pose.x, near.y - pose.y) > 40) pr = projectOnTrack(track, pose.x, pose.y); // 복구로 멀리 옮겨졌으면 전체에서 다시 찾는다
    mockHint = pr.index;
    for (const m of mockCars) {
      const sAt = pr.s + m.ahead, p = offsetPointAt(track, sAt, m.lateral), h = smoothHeading(track, sAt); // 진행 거리 연속 보간 (코스 점에 붙으면 2m 마다 끊김)
      m.mesh.position.set(p.x, 0, p.y);
      m.mesh.rotation.set(0, -h, 0);
      m.pose = { x: p.x, y: p.y, heading: h };
    }
  }
  const testHide = { car: false, wheel: false }; // 검사 전용: 내 차·핸들을 숨겨 그 부분이 화면 어디를 가리는지 비교 (평소 false)
  // 콕핏이면 내 차 기둥만 반투명으로, 아니면 전체 불투명 (불투명도 1 이면 콕핏도 원래 그대로)
  function applySeeThrough() {
    const own = cars[0], cockpitOwn = current === 'cockpit' && followId === own.id, on = cockpitOwn && pillarOpacity < 1;
    own.mesh.geometry.setDrawRange(0, on ? seeThrough.opaqueTriangles * 3 : Infinity);
    own.pillar.visible = on;
    wheel.tilt.visible = cockpitOwn && !testHide.wheel;
  }
  // 검사 전용 앞차 (Codex 3D-3a 검토 P1 검증용): 화면에만 놓는 정지 차. 경기 계산·AI·차량 목록과 연결하지 않는다. 처음 쓸 때 한 번만 만든다
  let testCar = null;
  const carById = (id) => cars.find((c) => c.id === id) || null;
  // 차 자세: 평면 (x, y)·그리기용 진행 방향. 순회 차는 중심선 위치 + 매끄러운 방향(10절 안정화 방식),
  // 실제 주행 차는 물리 차의 위치·방향(마지막 두 계산 사이 보간, tcam.js lerpPose). 물리 poseAt().heading 은 쓰지 않는다
  const poseOf = (c) => {
    if (c.driver === 'human') return player.pose();
    const p = poseAt(track, tourS);
    return { x: p.x, y: p.y, heading: smoothHeading(track, tourS) };
  };

  const camera = new THREE.PerspectiveCamera(FOV, 1, NEAR, FAR);
  const artFrame={now:0,dt:0,camera};
  const spots = viewSpots(track);
  let current = VIEWS.includes(view) ? view : 'overview';
  // Only the real AG07 owned mesh can receive an optional paint program.
  if(artPack?.id==='ag07'&&playerLivery!=='original'&&experimentCars?.setLivery){
    try {
      experimentCars.setLivery(playerLivery);
      equippedPaint=experimentCars.stats().liveryId??playerLivery;
    } catch(error) {
      console.warn('AG07 paint unavailable; using the original finish.',error);
      try{experimentCars.setLivery('original');}catch{}
    }
  }
  let tourS = 0;
  let tourRoll = 0; // 2-2d: 순회 차가 굴러간 누적 거리 (바퀴 굴림용, 그리기 전용)
  let tourHold = false; // 검사용: 순회를 한 지점에 세워 둔다 (같은 진행 거리에서 반복 재현)
  // 검사용 요청 줄: 요청이 온 뒤 그린 프레임에서만 카메라 위치·화면 위치·픽셀을 함께 읽는다 (평소에는 빈 줄 → 추가 비용 없음).
  // 동시에 여러 요청이 와도 앞 요청을 덮어쓰지 않고 모두 같은 프레임에서 처리한다 (Codex 검토 보완, 2026-12-14).
  let probeQueue = [];
  let frameNo = 0;
  let tourStepForTest = null; // 검사용: 순회가 프레임마다 실제 경과 시간 대신 이 시간(초)만큼 움직인다 (FPS 흉내). 평소 null
  let dpr = 1;

  // 진행 거리 s 지점 뒤쪽 위에서 앞을 보는 카메라 (방향은 구간 경계에서 튀지 않는 그리기용 방향)
  function chase(s, c) {
    const q = chaseCamera(track, s, c);
    camera.up.set(0, 1, 0);
    camera.position.set(q.x, q.height, q.y);   // (x, y) → (x, 높이, y)
    camera.lookAt(q.lookX, 0, q.lookY);
  }
  // 전체: 코스 가운데 남쪽(화면 아래, +y) 위에서 내려다본다 → 2D 지도와 같은 방향(x 오른쪽, y 아래)
  function overview() {
    const vFov = (FOV * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const margin = 1.12; // 제안
    const dist = Math.max((bounds.h * margin) / 2 / Math.tan(vFov / 2), (bounds.w * margin) / 2 / Math.tan(hFov / 2));
    const tilt = 0.18; // 살짝 기울여 벽 높이가 보이게 (제안)
    camera.up.set(0, 1, 0);
    camera.position.set(bounds.cx, dist * Math.cos(tilt), bounds.cy + dist * Math.sin(tilt));
    camera.lookAt(bounds.cx, 0, bounds.cy);
  }
  // 그린 직후 같은 프레임에서 읽는다 (그리기 버퍼가 아직 지워지지 않음). readPixels 는 이 검사 요청이 있을 때만 쓴다.
  function runProbe(spec) {
    const gl = renderer.getContext();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const buf = new Uint8Array(4);
    // 평면 점 (x, y, 높이 h) → 화면 비율 위치, read 가 false 가 아니면 그 픽셀 색
    const sample = (x, y, h, read) => {
      const v = new THREE.Vector3(x, h, y).project(camera);
      const u = (v.x + 1) / 2, w = (1 - v.y) / 2, inFront = v.z < 1;
      const px = Math.floor(u * size.x), py = Math.floor((1 - w) * size.y);
      let rgb = null;
      if (read !== false && inFront && px >= 0 && py >= 0 && px < size.x && py < size.y) { gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf); rgb = [buf[0], buf[1], buf[2]]; }
      return { u, v: w, inFront, rgb };
    };
    const points = (spec.points || []).map(({ ahead, lateral }) => {
      const i = poseAt(track, tourS + ahead).index, q = offsetPoint(track, i, lateral);
      return { ahead, lateral, ...sample(q.x, q.y, 0) };
    });
    const world = (spec.world || []).map(({ x, y, h = 0, read }) => sample(x, y, h, read));
    const fc = carById(followId);
    return { frame: frameNo, view: current, tourS, tourHold, camera: { x: camera.position.x, y: camera.position.z, height: camera.position.y }, points, world,
      car: { id: fc.id, driver: fc.driver, pose: drawnPose }, wheels: wheelInfo(), wheel: { visible: wheel.tilt.visible, steer: wheel.steer, angle: wheel.mesh.rotation.x },
      drive: player && player.info ? player.info() : null };
  }
  // 카메라 화각·자르기 면: T-Cam 만 화면 비율에 맞춘 값(tcam.js), 나머지는 기존 값 그대로
  function lens(fov, near) {
    if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
  }
  let drawnPose = null; // 이번 프레임에 그린 차 자세 (검사 요청이 같은 프레임 값을 읽는다)
  // 온보드 시점 (T-Cam·콕핏): 같은 차 자세 하나로 차와 카메라를 함께 놓는다 → 두 시점이 같은 위치·방향을 따라가고, 바꿔도 차 자세는 그대로
  function onboard(kind) {
    const c = carById(followId);
    const pose = poseOf(c);
    drawnPose = pose;
    c.mesh.position.set(pose.x, 0, pose.y);  // (x, y) → (x, 0, y)
    c.mesh.rotation.set(0, -pose.heading, 0); // 차 기준 앞(+f) → 진행 방향, 오른쪽(+r) → 오른쪽
    placeMocks(pose);
    let q;
    if (kind === 'cockpit') {
      if (artPack?.cockpitView) {
        const { eye, optics } = artPack.cockpitView;
        lens(cockpitFov(camera.aspect, optics), optics.near); q = cockpitPose(pose, eye, optics);
      } else { lens(cockpitFov(camera.aspect), COCKPIT.near); q = cockpitPose(pose, carModel.keyPoints.driverEye); }
      wheel.steer = wheel.testSteer !== null ? wheel.testSteer : (c.driver === 'human' && player.steer ? player.steer() : 0);
      wheel.mesh.rotation.x = wheelAngle(wheel.steer);
    }
    else if (artPack?.tcamView?.optics) {
      const optics=artPack.tcamView.optics;
      lens(tcamFov(camera.aspect, optics), optics.near); q=tcamPose(pose,optics);
    } else { lens(tcamFov(camera.aspect), TCAM.near); q = tcamPose(pose); }
    camera.up.set(0, 1, 0);
    camera.position.set(q.x, q.height, q.y);
    camera.lookAt(q.lookX, q.lookHeight, q.lookY);
  }
  function place(spin = false) {
    placeBodies();
    placeWheels(spin);
    if (experimentCars || experimentCockpit) {
      const cockpitOwn = current === 'cockpit' && followId === ownCar.id;
      placeRivalHead();
      experimentCars?.update({ wheelOwners, cockpitOwn, pillarOpacity, camera, cull: true });
      experimentCockpit?.update({ visible: wheel.tilt.visible, steerAngle: wheel.mesh.rotation.x, speed: player.speed() });
    }
  }
  function placeBodies() {
    applySeeThrough();
    if(driverMount)driverMount.object.visible=current==='tcam'&&followId===ownCar.id&&!ownGhost()&&!testHide.car;
    const on = ONBOARD.includes(current);
    for (const m of mockCars) m.mesh.visible = on;
    for (const r of rivalCars) r.mesh.visible = true; // 실제 경쟁 차는 모든 시점에서 보인다 (경기 모드에만 있음)
    placeRivals();
    for (const c of cars) c.mesh.visible = on && !(testHide.car && c === cars[0]); // 온보드 시점(T-Cam·콕핏)에서만 차를 보인다 (기존 확인용 카메라 검사 화면 보존)
    cars[0].mesh.material = ownGhost() ? ghostMaterial : carMaterial; // 2-3a 내 차 고스트 (콕핏 제외)
    if (on) return onboard(current);
    lens(FOV, NEAR);
    if (current === 'overview') overview();
    else if (current === 'tour') chase(tourS, TOUR_CAM);
    else chase(spots[current].s - CHASE.ahead / 2, CHASE);
  }

  let rearMirror = null;
  let mainCalls = 0, mainTriangles = 0;
  function prepareRearMirror(fps) {
    // 레이어 0은 기존 그대로다. 뒤 화면은 가까운 도로·경계·벽과 팀 차만, 제동판 글자·내 차/핸들·검사 차량은 제외한다.
    const ordinaryVehicles = experimentCars ? [] : [...rivalCars.map(r => r.mesh), wheelsSharp, wheelsBlur];
    for (const o of [ambient, sun, meshes.asphalt, meshes.grass, meshes.markings, sea,
      ...ordinaryVehicles]) o.layers.enable(MIRROR_LAYER);
    const wallSections = rearWallSectors(meshes.wall.geometry, track.count, geo.wall.indices.length);
    if (!wallSections.length) meshes.wall.layers.enable(MIRROR_LAYER);
    else for (const g of wallSections) {
      // Any experimental surface attribute is immutable and shared with
      // the original wall vertices. The stock rear layer remains identical.
      const surfaceMetric=meshes.wall.geometry.getAttribute('agSurfaceMetric');
      if(surfaceMetric)g.setAttribute('agSurfaceMetric',surfaceMetric);
      const m = new THREE.Mesh(g, meshes.wall.material);
      m.layers.set(MIRROR_LAYER);
      scene.add(m);
      m.updateMatrixWorld();
    }
    rearMirror = createRearMirror(renderer, scene, fps);
  }

  // 경기 중에 처음 쓰이는 재질(고스트, T-Cam 헬멧)의 셰이더를 첫 화면 바로 뒤에 만들어 둔다. 그림은 바꾸지 않는다.
  const warmed = { main: false, rear: false };
  function warmLater(kind) {
    if (warmed[kind]) return;
    warmed[kind] = true;
    if (!experimentCars?.warm) return;
    try {
      if (kind === 'main') experimentCars.warm({ renderer, camera, extra: driverMount ? [driverMount.object] : [], finish: experimentAtmosphere?.finish });
      else rearMirror.prepare(cam => experimentCars.warm({ renderer, camera: cam, rear: true, finish: experimentAtmosphere?.finish }));
    } catch (error) { console.warn('미리 준비하지 못한 재질은 처음 쓰일 때 준비합니다.', error); }
  }

  return {
    revision: THREE.REVISION,
    renderer,
    views: VIEWS,
    viewLabels: VIEW_LABELS,
    get view() { return current; },
    setView(v) { if (VIEWS.includes(v)) { current = v; place(); } return current; },
    resize(width, height, devicePixelRatio) {
      dpr = Math.min(devicePixelRatio || 1, maxDpr);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      place();
    },
    disposeCourseArt(){experimentLandscape?.disposeCourseArt?.();},
    disposeDriverAppearance(){driverMount?.dispose();driverHelmet?.dispose();driverMount=null;driverHelmet=null;rivalHead?.mount.dispose();rivalHead?.helmet.dispose();rivalHead=null;},
    setRivalLook,
    resetRearMirror() { rearMirror?.reset(); experimentCars?.setMirrorTexture?.(null); },
    rearMirrorFailed() { return rearMirror?.failed() ?? false; },
    frame(dt, rear = null) {
      if (MOVING.has(current) && !tourHold) {
        const before = tourS;
        tourS = advanceTour(track, tourS, tourStepForTest === null ? dt : tourStepForTest);
        tourRoll += (((tourS - before) % track.length) + track.length) % track.length;
      }
      // User-selected rear HUD remains the sole owner of source rendering.
      // Its last completed target is read-only for art panels, with no extra
      // pass/readback. Surface meshes are excluded by their mirror layer.
      if (experimentCars?.setMirrorTexture) {
        experimentCars.setMirrorTexture(rear ? rearMirror?.currentTexture() ?? null : null);
      }
      place(true);
      if(experimentAtmosphere?.update){
        artRenderMs+=dt*1000;
        artFrame.now=artRenderMs; artFrame.dt=dt;
        experimentAtmosphere.update(artFrame);
      }
      renderer.render(scene, camera);
      mainCalls = renderer.info.render.calls;
      mainTriangles = renderer.info.render.triangles;
      // rear 는 미러 칸이 있는 주행(8대 경기·자유주행)만 넘긴다
      if (rear && player && ONBOARD.includes(current)) {
        if (!rearMirror) prepareRearMirror(rear.fps);
        rearMirror.frame(rear.now, drawnPose, rear.box);
      } else rearMirror?.reset();
      warmLater('main');
      if (rearMirror?.currentTexture()) warmLater('rear');
      frameNo += 1;
      if (probeQueue.length) probeQueue = probeQueue.filter((r) => r.step()); // 검사 요청이 있을 때만
    },
    // 검사용 (자동 검사 전용): 다음 프레임을 그린 직후, 그 프레임의 순회 진행 거리 기준 지점들을 투영하고 그 화면 픽셀을 읽는다.
    // spec.points = [{ ahead, lateral }] (진행 거리 tourS + ahead 의 점, 옆 위치 lateral m), spec.world = [{ x, y, h, read }] (평면 좌표 점).
    // spec.frames = N 이면 이어지는 N 프레임을 빠짐없이 읽어 배열로 돌려준다 (최대 PROBE_MAX_FRAMES).
    // spec.travel = d(m) 를 함께 주면 순회가 요청 뒤 d m 를 움직인 프레임에서 멈춘다 (FPS 와 무관하게 같은 구간). frames 는 그때 무한 대기 방지 한도.
    // 배열에는 stop: 'travel' | 'frames' 가 붙는다. 진단창 갱신 주기와 무관하다.
    requestProbe(spec = {}) {
      return new Promise((resolve) => {
        const many = Number.isInteger(spec.frames) && spec.frames > 0;
        const n = many ? Math.min(spec.frames, PROBE_MAX_FRAMES) : 1;
        const travel = many && spec.travel > 0 ? spec.travel : null;
        const out = [];
        let lastS = null, moved = 0;
        probeQueue.push({ step: () => {
          if (lastS !== null) moved += (((tourS - lastS) % track.length) + track.length) % track.length;
          lastS = tourS;
          out.push(runProbe(spec));
          if (travel !== null && moved >= travel) { out.stop = 'travel'; resolve(out); return false; }
          if (out.length < n) return true;
          out.stop = 'frames';
          resolve(many ? out : out[0]);
          return false;
        } });
      });
    },
    // 검사용: 순회 이동을 프레임마다 고정 시간 dt(초)로 바꾼다 (30·60·120FPS 등 흉내). null 이면 실제 경과 시간으로 돌아간다
    setTourStep(dt) { tourStepForTest = dt > 0 ? dt : null; return tourStepForTest; },
    // 검사용: 순회 카메라를 진행 거리 s 에 세운다. null 이면 다시 움직인다 (그리기 상태만 바꿈, 경기 계산과 무관)
    holdTour(s) {
      if (s === null || s === undefined) { tourHold = false; return null; }
      tourHold = true;
      tourS = ((s % track.length) + track.length) % track.length;
      place();
      return tourS;
    },
    // 콕핏 기둥 불투명도 (0~1, 1 = 원래 불투명). 재질 값만 바꾼다 (새 형상·재질 없음). 검사의 원본·개선 비교와 추후 설정용
    setPillarOpacity(a) {
      pillarOpacity = Math.min(1, Math.max(0, Number(a)));
      pillarMaterial.opacity = pillarOpacity;
      applySeeThrough();
      return pillarOpacity;
    },
    // 검사 전용: 핸들 조향각을 고정 (−1~1, null = 실제 조향 상태). 그림만 바뀐다
    setWheelSteer(v) { wheel.testSteer = v === null || v === undefined ? null : Math.max(-1, Math.min(1, Number(v))); place(); return wheel.testSteer; },
    // 검사 전용: 내 차(car)·핸들(wheel)을 숨긴다 → 같은 자세 화면 비교로 '핸들이 원래 내 차가 가리던 곳만 가리는지' 확인
    setTestHide({ car = false, wheel: w = false } = {}) { testHide.car = !!car; testHide.wheel = !!w; place(); return { ...testHide }; },
    // 검사 전용: 정지한 앞차 하나를 평면 자세 { x, y, heading }에 놓는다 (null 이면 치움). 그림만 있고 경기 계산과 무관
    setTestCar(pose) {
      if (!pose) { if (testCar) { testCar.visible = false; placeWheels(false); } return null; }
      if (!testCar) {
        testCar = new THREE.Mesh(carGeometry(carModel, LIVERIES[DEFAULT_LIVERY]), carMaterial);
        testCar.name = 'test-car';
        scene.add(testCar);
        addOwner('test-car', testCar, () => 0, () => 0); // 바퀴도 함께 (자리는 처음부터 남겨 둠, 멈춘 차라 돌지 않음)
      }
      testCar.position.set(pose.x, 0, pose.y);
      testCar.rotation.set(0, -pose.heading, 0);
      testCar.visible = true;
      placeWheels(false);
      return { x: pose.x, y: pose.y, heading: pose.heading };
    },
    // 검사용: 평면 점 (x, y)가 화면 어디에 그려지는지 (CSS px 비율 0~1)
    project(x, y, h = 0) {
      const v = new THREE.Vector3(x, h, y).project(camera);
      return { u: (v.x + 1) / 2, v: (1 - v.y) / 2, inFront: v.z < 1 };
    },
    stats() {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      return {
        calls: mainCalls, triangles: mainTriangles, rearMirror: rearMirror?.stats() ?? null, bufferW: size.x, bufferH: size.y, dpr, aspect: camera.aspect,
        scene: 'harbor', view: current, tourS, tourHold,
        art: artPack?.id ?? 'classic',
        ...(artPack ? { artDetail: {
          landscape: experimentLandscape?.stats?.() ?? experimentLandscape ?? null,
          vehicles: experimentCars?.stats?.() ?? null,
          cockpit: experimentCockpit?.stats?.() ?? (experimentCockpit ? { visible: wheel.tilt.visible, speedKmh: experimentCockpit.speedKmh, steerAngle: wheel.mesh.rotation.x } : null),
          ...(experimentAtmosphere ? {atmosphere:experimentAtmosphere.stats?.() ?? null} : {}),
        } } : {}),
        camera: { x: camera.position.x, y: camera.position.z, height: camera.position.y }, // 검사용: 평면 (x, y)와 높이
        geometry: { vertices: totals.vertices, triangles: totals.triangles, layers: Object.fromEntries(Object.entries(geo).map(([k, g]) => [k, { vertices: g.vertexCount, triangles: g.triangleCount }])) },
        track: { name: track.name, length: track.length, count: track.count },
        boards: bgeo ? { count: bgeo.boards.length, labels: bgeo.labels, list: bgeo.boards, faceTriangles: bgeo.face.triangleCount, bodyTriangles: bgeo.body.triangleCount, vertices: bgeo.face.vertexCount + bgeo.body.vertexCount } : null,
        curbs: plan.runs.map((r) => ({ side: r.side, s: r.s, length: r.length, minRadius: r.minRadius })),
        car: { id: followId, driver: carById(followId).driver, playerLivery:followId===ownCar.id?equippedPaint:null, requestedLivery:followId===ownCar.id?playerLivery:null, rivalLook, playerHelmet:followId===ownCar.id&&driverHelmet?(driverHelmet.id??playerHelmet):null, helmetVisible:!!driverMount?.object.visible, livery: carById(followId).livery, visible: carById(followId).mesh.visible, vertices: carModel.vertexCount, triangles: carModel.triangleCount,
          length: carModel.bounds.length, width: carModel.bounds.width, fov: camera.fov, near: camera.near, pose: poseOf(carById(followId)),
          wheel: { visible: wheel.tilt.visible, steer: wheel.steer, angle: wheel.mesh.rotation.x, triangles: wheelModel.triangleCount, testSteer: wheel.testSteer },
          pillar: { opacity: pillarOpacity, seeThrough: cars[0].pillar.visible, opaqueTriangles: seeThrough.opaqueTriangles, seeThroughTriangles: seeThrough.seeThroughTriangles, drawCount: cars[0].mesh.geometry.drawRange.count } },
        wheels: wheelInfo(),
        rivals: { count: rivalCars.length, visible: rivalCars.filter((r) => r.mesh.visible).length, ghosts: rivalCars.filter((r) => r.ghost).length, list: rivalCars.map((r) => ({ id: r.id, livery: r.livery, pose: r.pose, ghost: r.ghost })) },
        ghost: { own: ownGhost(), opacity: GHOST_LOOK.opacity },
        mock: { count: mockCars.length, visible: mockCars.filter((m) => m.mesh.visible).length, poses: mockCars.map((m) => m.pose) },
        memory: { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs ? renderer.info.programs.length : null },
        spots: Object.fromEntries(Object.entries(spots).map(([k, p]) => [k, { s: p.s, x: p.x, y: p.y }])),
      };
    },
  };
}
