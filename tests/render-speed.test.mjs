// 3D 그리기 부담 줄이기 (docs/RENDER-SPEED.md): 화면 없이 확인할 수 있는 약속
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from '../vendor/three/three.module.js';
import { mountAG04Vehicles, REAR_CARS } from '../js/render/3d/ag04-vehicles.js';
import { loadRaceCar } from '../js/render/3d/ag07-race-car.js';
import { MIRROR, MIRROR_LAYER, rearMirrorPose, createRearMirror } from '../js/render/3d/rear-mirror.js';

async function rigOf(t, places) {
  t.mock.method(globalThis, 'fetch', async (u) => { const d = await readFile(new URL(u)); return new Response(d); });
  const kit = await loadRaceCar(); assert.equal(kit.model, 'race-car');
  const scene = new T.Scene(), ghosts = new Set();
  const roots = places.map(([x, z, yaw = 0], i) => { const root = new T.Group(); root.position.set(x, 0, z); root.rotation.y = -yaw; scene.add(root); return { id: 'car-' + i, own: i === 0, root, ghost: () => ghosts.has(i) }; });
  const rig = mountAG04Vehicles(kit, { scene, roots });
  return { kit, scene, roots, rig, ghosts };
}
const eye = () => { const c = new T.PerspectiveCamera(60, 16 / 9, 0.1, 5000); c.position.set(0, 1.1, 0); c.lookAt(10, 1, 0); return c; };
const wheelsOn = (scene, layer, role = 'rubber') => scene.children.filter((o) => o.isInstancedMesh && o.visible && o.name.includes('-' + role) && o.layers.isEnabled(layer)).reduce((n, o) => n + o.count, 0);

test('화면 밖 바퀴만 빠진다: 화면에 한 점이라도 걸리는 바퀴는 모두 남는다', async (t) => {
  const { kit, scene, roots, rig } = await rigOf(t, Array.from({ length: 8 }, () => [0, 0]));
  let reach = 0;
  for (const [name, parts] of kit.groups) if (/^(front|rear)/.test(name)) for (const p of parts) for (let i = 0; i < p.vertices; i++) reach = Math.max(reach, Math.hypot(p.data[i * 6], p.data[i * 6 + 1], p.data[i * 6 + 2]));
  assert.ok(reach < 0.6, '검사 구가 바퀴보다 크다: ' + reach);
  const camera = eye(), clip = new T.Matrix4(), v = new T.Vector3(), f = new T.Frustum();
  let left = 0;
  for (let step = 0; step < 120; step++) {
    roots.forEach((r, i) => { const a = step * 0.37 + i * 1.7, d = 3 + ((step * 7 + i * 31) % 90); r.root.position.set(i ? Math.cos(a) * d : 0, 0, i ? Math.sin(a) * d : 0); r.root.rotation.y = i ? a * 2 : 0; });
    rig.update({ wheelOwners: roots, cockpitOwn: true, camera, cull: true });
    f.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let need = 0;
    for (const r of roots) for (const [x, y, z] of [[1.55, .33, .8], [1.55, .33, -.8], [-1.55, .35, .78], [-1.55, .35, -.78]]) if (f.intersectsSphere(new T.Sphere(v.set(x, y, z).applyMatrix4(r.root.matrix), reach).clone())) need++;
    const drawn = wheelsOn(scene, 0); left += 32 - drawn;
    assert.ok(drawn >= need, `${step}: ${drawn} < ${need}`);
    assert.equal(rig.stats().highWheels + rig.stats().nearWheels + rig.stats().farWheels, 32);
  }
  assert.ok(left > 120 * 8, '실제로 빠진 바퀴: ' + left);
  rig.update({ wheelOwners: roots, cockpitOwn: true, camera }); // 차고처럼 cull 을 켜지 않으면 예전처럼 모두 그린다
  assert.equal(wheelsOn(scene, 0), 32);
});

test('후방 거울: 뒤에 보일 차만, 가까우면 원래 모델·멀면 간단한 모델 하나로 그린다', async (t) => {
  const { scene, roots, rig } = await rigOf(t, [[0, 0], [20, 0], [-10, 1], [-30, -2], [-60, 60], [-113, 5], [-160, 0], [-4, 1.5]]);
  const camera = eye(); rig.update({ wheelOwners: roots, cockpitOwn: true, camera, cull: true });
  const inRear = (i) => { const out = []; roots[i].root.traverse((o) => { if (!o.isMesh || !o.layers.isEnabled(MIRROR_LAYER)) return; for (let p = o; p; p = p.parent) if (!p.visible) return; out.push(o.name); }); return out; };
  assert.deepEqual([0, 1, 4, 6].map((i) => inRear(i).length), [0, 0, 0, 0]);
  for (const i of [2, 7]) assert.ok(inRear(i).length && inRear(i).every((n) => !n.endsWith('-rear')), '가까운 차 ' + i);
  for (const i of [3, 5]) assert.ok(inRear(i).length && inRear(i).every((n) => n.endsWith('-rear')), '먼 차 ' + i);
  assert.equal(wheelsOn(scene, MIRROR_LAYER), 16);
  // 거울 카메라에 조금이라도 보이는 차는 빠지지 않는다
  const q = rearMirrorPose({ x: 0, y: 0, heading: 0 }), cam = new T.PerspectiveCamera(MIRROR.vfov, 3, MIRROR.near, MIRROR.far); cam.position.set(q.x, q.height, q.y); cam.lookAt(q.lookX, q.lookHeight, q.lookY); cam.updateMatrixWorld();
  const f = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (let x = -125; x < 10; x += 1.5) for (let z = -90; z < 90; z += 3) {
    roots[1].root.position.set(x, 0, z); roots[1].root.rotation.y = x + z; roots[1].root.updateMatrix();
    const corner = [[2.6, 1], [2.6, -1], [-2.6, 1], [-2.6, -1], [0, 0]].some(([a, b]) => f.containsPoint(new T.Vector3(a, 0.5, b).applyMatrix4(roots[1].root.matrix)));
    if (!corner) continue;
    rig.update({ wheelOwners: roots, cockpitOwn: true, camera, cull: true }); assert.ok(inRear(1).length, `${x}, ${z}`);
  }
  // 경계 거리에서 모델이 오락가락하지 않는다
  let changes = 0, was = null;
  for (let i = 0; i < 400; i++) { roots[1].root.position.set(-(MIRROR.back + REAR_CARS.simple + Math.sin(i * 1.7) * 0.9 + (i - 200) * 0.01), 0, 0); rig.update({ wheelOwners: roots, cockpitOwn: true, camera, cull: true }); const now = inRear(1)[0].endsWith('-rear'); if (was !== null && now !== was) changes++; was = now; }
  assert.equal(changes, 1);
});

test('상대 차는 같은 재질끼리 한 덩어리: 한 대 4번, 삼각형 수는 그대로', async (t) => {
  const { kit, roots } = await rigOf(t, [[0, 0], [10, 0], [50, 0]]);
  const count = (names) => names.flatMap((n) => kit.groups.get(n)).reduce((n, p) => n + p.indices / 3, 0);
  for (const [name, shapes] of [['ag04-car-car-1', ['bodyNear', 'team1']], ['ag04-close-car-car-1', ['bodyClose', 'teamClose1']], ['ag04-far-car-car-1', ['bodyFar', 'teamFar1']]]) {
    const parts = roots[1].root.getObjectByName(name).children;
    assert.ok(parts.length <= 4, name + ' ' + parts.length); assert.equal(new Set(parts.map((p) => p.material)).size, parts.length);
    assert.equal(parts.reduce((n, p) => n + p.geometry.index.count / 3, 0), count(shapes), name);
  }
});

test('고스트 재질은 미리 만들고, 준비한 것과 경기 중 쓰는 것이 같다', async (t) => {
  const { roots, rig, ghosts } = await rigOf(t, [[0, 0], [10, 0], [-8, 0], [-40, 0]]);
  const camera = eye(), ready = { main: new Set(), rear: new Set() };
  for (const kind of ['main', 'rear']) rig.warm({ renderer: { compile(group) { group.traverse((o) => { if (o.isMesh) ready[kind].add(o.material); }); } }, camera, rear: kind === 'rear' });
  [0, 1, 2, 3].forEach((i) => ghosts.add(i)); rig.update({ wheelOwners: roots, cockpitOwn: false, camera, cull: true });
  for (const r of roots) r.root.traverse((o) => { if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (!p.visible) return;
    if (o.layers.isEnabled(0)) assert.ok(ready.main.has(o.material), o.name); if (o.layers.isEnabled(MIRROR_LAYER)) assert.ok(ready.rear.has(o.material), o.name); });
});

test('거울은 본 화면이 계산한 자리를 다시 계산하지 않고, 설정을 돌려놓는다', () => {
  let during = null, target = null;
  const r = { info: { render: { calls: 0, triangles: 0 } }, autoClear: true, getContext: () => ({ isContextLost: () => false }), getViewport: (v) => v, getScissor: (v) => v, getScissorTest: () => false, getRenderTarget: () => null,
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget(x) { target = x; }, setViewport() {}, setScissor() {}, setScissorTest() {}, render(w) { if (w === world) during = w.matrixWorldAutoUpdate; } };
  const world = new T.Scene(), m = createRearMirror(r, world, 20);
  m.frame(0, { x: 0, y: 0, heading: 0 }, { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(during, false); assert.equal(world.matrixWorldAutoUpdate, true); assert.equal(m.failed(), false);
  m.prepare((c) => { assert.ok(target?.isRenderTarget); assert.ok(c.layers.isEnabled(MIRROR_LAYER)); }); assert.equal(target, null);
});

test('거울 속 먼 차도 몸체와 칠한 색은 가까울 때와 같다 (온라인 상대 스킨 포함)', async (t) => {
  t.mock.method(globalThis, 'fetch', async (u) => new Response(await readFile(new URL(u))));
  const kit = await loadRaceCar(), scene = new T.Scene();
  const roots = [0, 1, 2].map((i) => { const root = new T.Group(); root.position.x = -30 * i; scene.add(root); return { id: 'car-' + i, own: i === 0, root, ghost: () => false, ...(i === 1 ? { skin: true } : {}) }; });
  const rig = mountAG04Vehicles(kit, { scene, roots });
  rig.update({ wheelOwners: roots, cockpitOwn: true, camera: eye(), cull: true });
  for (const i of [1, 2]) {
    const back = roots[i].root.getObjectByName('ag04-rear-view-car-car-' + i), live = roots[i].root.getObjectByName('ag04-car-car-' + i);
    assert.ok(back.visible); assert.deepEqual(back.children.map((m) => m.geometry), live.children.map((m) => m.geometry));
    for (const m of back.children) assert.ok(m.layers.isEnabled(MIRROR_LAYER) && !m.layers.isEnabled(0), m.name);
  }
});
