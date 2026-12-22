// Garage-only static portrait rig. Local metres: +Y up, +Z towards the nose;
// origin is the underside of the existing AG07 helmet seal. No race imports.
import { GLTFLoader } from '../../../vendor/three/loaders/GLTFLoader.js';

const FILE = new URL('../../../art/ag07/garage-driver.glb', import.meta.url);
export async function createGarageDriverBody() {
  const { scene: object } = await new GLTFLoader().loadAsync(FILE.href);
  object.name = 'AG07 • seated works driver';
  const geometries = new Set(), materials = new Set();
  let triangles = 0, draws = 0, bytes = 0;
  const buffers = new Set();
  object.traverse(node => {
    if (!node.isMesh) return;
    const g = node.geometry;
    geometries.add(g);
    for (const m of [].concat(node.material)) materials.add(m);
    for (const a of [g.index, ...Object.values(g.attributes)]) {
      if (!a) continue;
      const b = (a.data || a).array.buffer;
      if (!buffers.has(b)) { buffers.add(b); bytes += b.byteLength; }
    }
    triangles += (g.index?.count ?? g.attributes.position.count) / 3;
    draws += Array.isArray(node.material) ? g.groups.length : 1;
  });
  // The exported GLB contains vertex paint only: no textures, skeleton,
  // lights, cameras, frame updates or resources shared with the equipped helmet.
  let disposed = false;
  const metrics = Object.freeze({ triangles, draws, materials: materials.size,
    geometries: geometries.size, attributeBytes: bytes, textures: 0 });
  return { object, metrics, dispose() {
    if (disposed) return;
    disposed = true;
    object.removeFromParent();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    object.clear();
  } };
}
