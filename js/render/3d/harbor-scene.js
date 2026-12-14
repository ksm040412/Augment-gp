// 3D-1 하버 링 확인 장면 (PRD 14쪽, 첫 작업: 도로 형상). 그리기 전용이다.
// - 형상은 track-geometry.js 가 코스 자료(js/sim/track.js buildTrack 결과)로 계산한다. 이 파일은 Three.js 객체로 옮기기만 한다.
// - 경기 계산·입력과 연결하지 않는다. 차량·T-Cam·콕핏은 다음 작업이다.
// - 카메라는 확인용 임시 카메라다 (전체 · 직선 · 왼쪽 코너 · 오른쪽 코너 · 자동 순회). 순회는 표시 전용 움직임이며 물리가 아니다.
// - 색은 임시 단색이다 (제안). 최종 색·텍스처·연석·장식은 Codex 디자인 확정 뒤 반영한다.
import * as THREE from '../../../vendor/three/three.module.js';
import { poseAt } from '../../sim/track.js';
import { buildTrackGeometry, geometryTotals, trackBounds, viewSpots } from './track-geometry.js';

// 임시 색 (제안 · 최종 디자인 아님). 3D-0 시험 장면 색과 맞춤
export const COLORS = Object.freeze({
  sky: '#87CEEB', sea: '#2B5F7A', asphalt: '#42464D', grass: '#529B52', wall: '#C6D0D9', finish: '#F5F5F5',
});
const FOV = 60;              // 도 (제안, 3D-0과 같음)
const NEAR = 0.5, FAR = 4000;
const TOUR_SPEED = 40;       // m/s, 자동 순회 표시 속도 (제안, 약 144km/h). 물리 아님
const CHASE = Object.freeze({ back: 30, up: 14, ahead: 25 });   // 확인용 지점 카메라 (제안)
const TOUR_CAM = Object.freeze({ back: 16, up: 7, ahead: 30 }); // 순회 카메라 (제안, T-Cam 아님)
export const VIEWS = Object.freeze(['overview', 'straight', 'left', 'right', 'tour']);
export const VIEW_LABELS = Object.freeze({ overview: '전체', straight: '직선', left: '왼쪽 코너', right: '오른쪽 코너', tour: '순회' });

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

export function createHarborScene(canvas, { maxDpr = 1.5, track, view = 'overview' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  scene.add(new THREE.HemisphereLight(0xffffff, COLORS.grass, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(300, 500, 200);
  scene.add(sun);

  const geo = buildTrackGeometry(track);
  const totals = geometryTotals(geo);
  const bounds = trackBounds(track);
  // 앞면만 그린다 (FrontSide). 삼각형 방향 오류를 양면 재질로 숨기지 않는다.
  const mat = (color, n) => new THREE.MeshLambertMaterial({ color, side: THREE.FrontSide, ...layer(n) });
  const meshes = {
    asphalt: new THREE.Mesh(toThree(geo.asphalt), mat(COLORS.asphalt, 2)),
    grass: new THREE.Mesh(toThree(geo.grass), mat(COLORS.grass, 2)),
    wall: new THREE.Mesh(toThree(geo.wall), mat(COLORS.wall, 0)),
    finish: new THREE.Mesh(toThree(geo.finish), mat(COLORS.finish, 0)),
  };
  for (const [name, m] of Object.entries(meshes)) { m.name = name; scene.add(m); }
  // 바다(바닥) — 코스 밖 넓은 평면 하나 (임시)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(bounds.w + 2000, bounds.h + 2000), mat(COLORS.sea, 6));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(bounds.cx, -0.05, bounds.cy);
  sea.name = 'sea';
  scene.add(sea);

  const camera = new THREE.PerspectiveCamera(FOV, 1, NEAR, FAR);
  const spots = viewSpots(track);
  let current = VIEWS.includes(view) ? view : 'overview';
  let tourS = 0;
  let dpr = 1;

  // 진행 거리 s 지점 뒤쪽 위에서 앞을 보는 카메라
  function chase(s, c) {
    const p = poseAt(track, s), ahead = poseAt(track, s + c.ahead);
    const fx = Math.cos(p.heading), fy = Math.sin(p.heading);
    camera.up.set(0, 1, 0);
    camera.position.set(p.x - fx * c.back, c.up, p.y - fy * c.back);   // (x, y) → (x, 높이, y)
    camera.lookAt(ahead.x, 0, ahead.y);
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
  function place() {
    if (current === 'overview') overview();
    else if (current === 'tour') chase(tourS, TOUR_CAM);
    else chase(spots[current].s - CHASE.ahead / 2, CHASE);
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
    frame(dt) {
      if (current === 'tour') tourS = (tourS + dt * TOUR_SPEED) % track.length;
      place();
      renderer.render(scene, camera);
    },
    // 검사용: 평면 점 (x, y)가 화면 어디에 그려지는지 (CSS px 비율 0~1)
    project(x, y, h = 0) {
      const v = new THREE.Vector3(x, h, y).project(camera);
      return { u: (v.x + 1) / 2, v: (1 - v.y) / 2, inFront: v.z < 1 };
    },
    stats() {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      return {
        calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, bufferW: size.x, bufferH: size.y, dpr, aspect: camera.aspect,
        scene: 'harbor', view: current, tourS,
        geometry: { vertices: totals.vertices, triangles: totals.triangles, layers: Object.fromEntries(Object.entries(geo).map(([k, g]) => [k, { vertices: g.vertexCount, triangles: g.triangleCount }])) },
        track: { name: track.name, length: track.length, count: track.count },
        spots: Object.fromEntries(Object.entries(spots).map(([k, p]) => [k, { s: p.s, x: p.x, y: p.y }])),
      };
    },
  };
}
