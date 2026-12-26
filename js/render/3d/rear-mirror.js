// 2-3c-2: 같은 세상과 렌더러의 낮은 해상도 후방 화면. 물리나 입력을 읽거나 바꾸지 않는다.
import * as THREE from '../../../vendor/three/three.module.js';

export const MIRROR_LAYER = 1;
export const MIRROR = Object.freeze({ width: 240, height: 80, vfov: 32, near: 0.18, far: 115, back: 2.04, up: 1.24, drop: 0.7, look: 10 });

export function rearMirrorPose({ x, y, heading }) {
  const cx = Math.cos(heading), sy = Math.sin(heading);
  const eyeX = x - MIRROR.back * cx, eyeY = y - MIRROR.back * sy;
  // 뒷바퀴 끝은 차 중심에서 1.90m. 카메라가 그보다 뒤에 있어 공유 인스턴스에서도 내 바퀴는 시야 뒤다.
  return { x: eyeX, y: eyeY, height: MIRROR.up, lookX: eyeX - MIRROR.look * cx, lookY: eyeY - MIRROR.look * sy, lookHeight: MIRROR.up - MIRROR.drop };
}

export function createRearFeedClock(fps) {
  const interval = 1000 / fps;
  let next = null;
  return {
    reset() { next = null; },
    take(now) {
      // 새 그림은 프레임당 한 번만. 지연·탭 복귀 뒤에도 누락된 횟수를 몰아 그리지 않는다.
      if (next !== null && now + 0.02 < next) return false;
      if (next === null) next = now + interval;
      else next += Math.max(1, Math.floor((now + 0.02 - next) / interval) + 1) * interval;
      return true;
    },
  };
}

// 가장 무거운 벽은 양쪽 6면에 같은 순서로 쌓인 트랙 구간이다. 기존 정점·재질을 공유하는
// 짧은 인덱스 묶음만 미러 레이어에 둔다. 115m 시야 밖은 Three가 GPU에 보내기 전에 거른다.
export function rearWallSectors(geometry, trackCount, wallIndices) {
  const faceStride = trackCount * 6;
  if (wallIndices !== faceStride * 6 || geometry.index.count < wallIndices) return [];
  const src = geometry.index.array, position = geometry.getAttribute('position'), sectors = [];
  const bounds = new THREE.Box3(), point = new THREE.Vector3();
  for (let start = 0; start < trackCount; start += 64) {
    const count = Math.min(trackCount - start, 64) * 6;
    const group = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) group.setAttribute(name, geometry.getAttribute(name));
    const indices = new src.constructor(count * 6);
    bounds.makeEmpty();
    for (let face = 0; face < 6; face++) {
      const offset = face * faceStride + start * 6;
      indices.set(src.subarray(offset, offset + count), face * count);
    }
    for (const index of indices) bounds.expandByPoint(point.fromBufferAttribute(position, index));
    group.setIndex(new THREE.BufferAttribute(indices, 1));
    group.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    sectors.push(group);
  }
  return sectors;
}

export function createRearMirror(renderer, world, fps) {
  const feed = createRearFeedClock(fps);
  const camera = new THREE.PerspectiveCamera(MIRROR.vfov, MIRROR.width / MIRROR.height, MIRROR.near, MIRROR.far);
  camera.layers.set(MIRROR_LAYER);
  const target = new THREE.WebGLRenderTarget(MIRROR.width, MIRROR.height, { depthBuffer: true, stencilBuffer: false });
  target.texture.generateMipmaps = false;
  // 정상 카메라로 그리고 마지막 UV만 뒤집는다. 투영 행렬을 뒤집어 앞면 컬링이 바뀌지 않는다.
  target.texture.repeat.x = -1;
  target.texture.offset.x = 1;
  const image = new THREE.Scene();
  const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  screen.position.z = 1;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({
    map: target.texture, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  image.add(quad);

  const viewport = new THREE.Vector4(), scissor = new THREE.Vector4();
  let ready = false;
  let failed = false;
  let frames = 0, lastAt = null, lastPose = null, lastCalls = 0, lastTriangles = 0;
  let extraCalls = 0, extraTriangles = 0, updated = false;
  function reset() {
    feed.reset();
    ready = false;
    updated = false;
    extraCalls = extraTriangles = 0;
  }
  return {
    reset,
    failed: () => failed,
    // 거울용 셰이더를 미리 만든다 (그리지는 않는다). 거울은 색 처리 방식이 본 화면과 달라 따로 만들어야 한다.
    prepare(build) {
      const old = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      try { renderer.setRenderTarget(target); build(camera); } finally { renderer.setRenderTarget(old, face, mip); }
    },
    // An opt-in art car may sample the last completed existing rear pass.
    // Keep camera/layers/render cadence the same and do not expose a stale texture.
    currentTexture: () => ready && !failed ? target.texture : null,
    frame(now, pose, box) {
      extraCalls = extraTriangles = 0;
      updated = false;
      if (!box || !pose || failed) { reset(); return; }
      if (renderer.getContext().isContextLost()) { reset(); return; }
      renderer.getViewport(viewport);
      renderer.getScissor(scissor);
      const scissorOn = renderer.getScissorTest();
      const oldTarget = renderer.getRenderTarget();
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      const autoClear = renderer.autoClear;
      try {
        if (feed.take(now)) {
          const q = rearMirrorPose(pose);
          camera.position.set(q.x, q.height, q.y);
          camera.lookAt(q.lookX, q.lookHeight, q.lookY);
          // 렌더 타깃은 화면 DPR과 무관한 고정 픽셀. 메인 카메라와 메시에 손대지 않는다.
          renderer.setRenderTarget(target);
          renderer.autoClear = true;
          // 바로 앞의 본 화면이 모든 물체의 자리를 이미 계산했다. 같은 프레임에 다시 계산하지 않는다.
          const placed = world.matrixWorldAutoUpdate;
          world.matrixWorldAutoUpdate = false;
          try { renderer.render(world, camera); } finally { world.matrixWorldAutoUpdate = placed; }
          lastCalls = renderer.info.render.calls;
          lastTriangles = renderer.info.render.triangles;
          extraCalls += lastCalls;
          extraTriangles += lastTriangles;
          lastPose = q;
          lastAt = now;
          frames += 1;
          ready = updated = true;
        }
        if (ready) {
          renderer.setRenderTarget(null);
          renderer.setViewport(box.x, box.y, box.width, box.height);
          renderer.setScissor(box.x, box.y, box.width, box.height);
          renderer.setScissorTest(true);
          renderer.autoClear = false;
          renderer.render(image, screen); // 캐시된 텍스처의 2삼각형만 얹는다. CPU 픽셀 복사 없음.
          extraCalls += renderer.info.render.calls;
          extraTriangles += renderer.info.render.triangles;
        }
      } catch {
        // 선택 기능의 오류는 메인 경기까지 중단시키지 않는다. 컨텍스트 손실은 기존 복구 흐름을 따른다.
        if (!renderer.getContext().isContextLost()) failed = true;
        reset();
      } finally {
        renderer.autoClear = autoClear;
        renderer.setRenderTarget(oldTarget, face, mip);
        renderer.setViewport(viewport);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorOn);
      }
    },
    stats: () => ({ fps, ready, failed, frames, updated, lastAt, lastPose, lastCalls, lastTriangles, extraCalls, extraTriangles }),
  };
}
