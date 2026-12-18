// Experimental AG03 graphics only; race poses, control slots, spin and ghosting
// still come from harbor-scene.js. The kit has identical xyz across all eight
// liveries, so the local artifact stores one geometry and per-face palettes.
import * as T from '../../../vendor/three/three.module.js';
import { WHEEL_SLOTS, buildTireModel } from './car-wheels.js';
import { GHOST_LOOK, RIVAL_LIVERIES, WHEEL_LOOK } from './car-livery.js';

const DIR = new URL('../../../art/ag03/', import.meta.url);
const LIMIT = 23000;
const MIRROR_SKY = 0x17232e;
export const AG03_WHEELS = Object.freeze([
  { name:'Wheel.FR', x:1.55, y:0.33, z:0.80, width:0.32, front:true },
  { name:'Wheel.FL', x:1.55, y:0.33, z:-0.80, width:0.32, front:true },
  { name:'Wheel.RR', x:-1.55, y:0.35, z:0.78, width:0.40, front:false },
  { name:'Wheel.RL', x:-1.55, y:0.35, z:-0.78, width:0.40, front:false },
].map(Object.freeze));

async function asset(name, kind) {
  const result = await fetch(new URL(name, DIR));
  if (!result.ok) throw new Error(`AG03 ${name}: HTTP ${result.status}`);
  return result[kind]();
}

export async function loadAG03Vehicles() {
  const [def, bin] = await Promise.all([asset('car-colors.json', 'json'), asset('car-positions.bin', 'arrayBuffer')]);
  if (def.version !== 1 || !Number.isInteger(def.vertices) || def.vertices > LIMIT ||
      bin.byteLength !== def.vertices * 12 || !Array.isArray(def.groups) || def.groups.length !== 30)
    throw new Error('AG03 car geometry header mismatch');
  let offset = 0;
  for (const [part, start, count, rough, metal] of def.groups) {
    if ((!part.startsWith('AG01.') && part !== 'Halo.Post' && !AG03_WHEELS.some(w => w.name === part)) ||
        start !== offset || !Number.isInteger(count) || count < 3 || count % 3 ||
        [rough, metal].some(v => !Number.isFinite(v) || v < 0 || v > 1))
      throw new Error('AG03 invalid material range');
    offset += count;
  }
  if (offset !== def.vertices) throw new Error('AG03 partial car geometry');
  const rgb = id => def.liveries?.[id];
  for (let i = 0; i < 8; i++) {
    const palette = rgb('car-' + i);
    if (!Array.isArray(palette) || palette.length !== def.groups.length || palette.some(c =>
      !Array.isArray(c) || c.length !== 3 || c.some(v => !Number.isFinite(v) || v < 0 || v > 1)))
      throw new Error('AG03 invalid livery');
  }
  const xyz = new Float32Array(def.vertices * 3);
  const view = new DataView(bin);
  for (let i = 0; i < xyz.length; i++) {
    const v = view.getFloat32(i * 4, true);
    if (!Number.isFinite(v) || Math.abs(v) > 5) throw new Error('AG03 invalid car coordinate');
    xyz[i] = v;
  }
  return { groups:def.groups, palette:def.liveries, xyz };
}

// MeshStandard shading with exact face-wise kit roughness and metalness. One
// shared draw per body, rather than a call for each of its ten material ranges.
// Every authored triangle has three equal material values, so no blending.
function coat({ transparent = false, opacity = 1 } = {}) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true, side: T.DoubleSide, transparent, opacity,
    depthWrite: !transparent, forceSinglePass: true,
  });
  m.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 ag03Surface; varying vec2 vAG03Surface;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAG03Surface = ag03Surface;');
    shader.fragmentShader = 'varying vec2 vAG03Surface;\n' +
      shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vAG03Surface.x;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vAG03Surface.y;');
  };
  m.customProgramCacheKey = () => 'aug-gp-ag03-surface-v1';
  return m;
}

const blank = new T.Vector3();
// The reference viewer clears these small polygons from the player's source
// model for its new instrument and mirror housing. Mirror art replaces them.
function originalHardware(xyz, i) {
  const inside = (dx, check) => check(xyz[i+dx], xyz[i+dx+1], Math.abs(xyz[i+dx+2]));
  return [0,3,6].every(k => inside(k, (x,y,z) => x>.369 && x<.455 && y>.621 && y<.709 && z>.44)) ||
         [0,3,6].every(k => inside(k, (x,y,z) => x>.27 && x<.34 && y>.56 && y<.72 && z<.16));
}

function shape(data, kind, center = blank, player = false) {
  const { xyz, groups } = data, p = [], rm = [], slots = [];
  groups.forEach(([name, start, count, rough, metal], slot) => {
    if (kind === 'body' ? !name.startsWith('AG01.') : name !== kind) return;
    for (let i=start*3; i<(start+count)*3; i+=9) {
      if (player && kind === 'body' && originalHardware(xyz,i)) continue;
      for (const k of [i,i+3,i+6]) {
        p.push(xyz[k]-center.x,xyz[k+1]-center.y,xyz[k+2]-center.z);
        rm.push(rough,metal);
        slots.push(slot);
      }
    }
  });
  if (!p.length) throw new Error('AG03 missing mesh ' + kind);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('ag03Surface',new T.Float32BufferAttribute(rm,2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return {geo,slots};
}

function painted(base,palette) {
  const geo=new T.BufferGeometry();
  for (const key of ['position','normal','ag03Surface']) geo.setAttribute(key,base.geo.getAttribute(key));
  const rgb = new Float32Array(base.slots.length*3);
  for (let i=0;i<base.slots.length;i++) rgb.set(palette[base.slots[i]],i*3);
  geo.setAttribute('color',new T.BufferAttribute(rgb,3));
  geo.boundingSphere=base.geo.boundingSphere;
  return geo;
}

function paletteFor(data,id) {
  const p=data.palette[id] ?? data.palette['car-0'];
  if (id !== 'car-6') return p;
  // Original F body is green; official team F/minimap remains pink. Map
  // only the two prominent paint slots to the existing identity. Exact
  // bronze stripe, other kit colors and all material values are retained.
  const c=new T.Color(RIVAL_LIVERIES[id].slots.body);
  const mapped=p.slice();
  mapped[1]=[c.r,c.g,c.b];
  mapped[2]=[c.r*.84,c.g*.84,c.b*.84];
  return mapped;
}
const emitBox = (root, size, position, material, rz = 0, rx = 0) => {
  const mesh=new T.Mesh(new T.BoxGeometry(...size),material);
  root.add(mesh);
  mesh.position.set(...position);
  mesh.rotation.set(rx,0,rz);
  return mesh;
};

function hardware(root, own, mirrorLayer) {
  const tone = new T.MeshStandardMaterial({ color:own?0xf7fafc:0x202632, roughness:.33, metalness:.10 });
  const group = new T.Group();
  const nose=emitBox(group,[.33,.24,.296],[1.83,.353,0],tone,-.25);
  if (!own) nose.layers.enable(mirrorLayer);
  if (own) {
    const rim=new T.MeshStandardMaterial({color:0x00c8c7,roughness:.33,metalness:.10});
    const face=new T.MeshBasicMaterial({color:MIRROR_SKY});
    for (const side of [-1,1]) {
      emitBox(group,[.027,.035,.19],[.436,.65,side*.56],rim,0,-side*.54);
      emitBox(group,[.049,.108,.241],[.47,.72,side*.687],rim);
      const plate=new T.Mesh(new T.PlaneGeometry(.219,.086),face);
      group.add(plate);
      plate.name='ag03-mirror-no-reflection';
      plate.rotation.y=-Math.PI/2;
      plate.position.set(.444,.722,side*.687);
    }
  }
  root.add(group);
  return group;
}

function shadows(scene,max) {
  // AG03 reference contact shadow, generated once as a tiny texture. Moving
  // planes reuse the real chassis matrix and do not introduce a shadow pass.
  const size=64, rgb=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2));
    const at=(y*size+x)*4;
    rgb[at]=4;rgb[at+1]=8;rgb[at+2]=20;
    rgb[at+3]=Math.round(205*(1-Math.min(1,r))**1.07);
  }
  const map=new T.DataTexture(rgb,size,size);
  map.colorSpace=T.SRGBColorSpace;
  map.minFilter=T.LinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const geo=new T.PlaneGeometry(6.5,2.9);
  geo.rotateX(-Math.PI/2);
  geo.translate(0,.012,0);
  const m=new T.InstancedMesh(geo,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity:.82,polygonOffset:true,polygonOffsetFactor:-1}),max);
  m.name='ag03-contact-shadows';
  m.frustumCulled=false;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.count=0;
  scene.add(m);
  return m;
}

function lowTire() {
  const model=buildTireModel({blurred:true}), mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.BufferAttribute(model.positions,3));
  mesh.setAttribute('normal',new T.BufferAttribute(model.normals,3));
  const values=new Float32Array(model.vertexCount*3), rm=new Float32Array(model.vertexCount*2);
  const palette=WHEEL_SLOTS.map(key=>new T.Color(WHEEL_LOOK[key]));
  for(let i=0;i<model.vertexCount;i++){
    const c=palette[model.slots[i]];
    values.set([c.r,c.g,c.b],i*3);
    rm.set([.63,0],i*2);
  }
  mesh.setAttribute('color',new T.BufferAttribute(values,3));
  mesh.setAttribute('ag03Surface',new T.BufferAttribute(rm,2));
  mesh.setIndex(new T.BufferAttribute(model.indices,1));
  mesh.computeBoundingSphere();
  return mesh;
}

function batch(scene,geo,mat,count,name,mirrorLayer) {
  const m=new T.InstancedMesh(geo,mat,count);
  m.name=name;
  m.frustumCulled=false;
  m.count=0;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.layers.enable(mirrorLayer);
  scene.add(m);
  return m;
}

export function mountAG03Vehicles(data,{scene,roots,mirrorLayer=1}) {
  const opaque=coat(), ghost=coat({transparent:true,opacity:GHOST_LOOK.opacity}),
        halo=coat({transparent:true,opacity:.25});
  const body=shape(data,'body'), ownBody=shape(data,'body',blank,true);
  const post=shape(data,'Halo.Post');
  const wheelBatches=AG03_WHEELS.map(w=>batch(scene,painted(shape(data,w.name,new T.Vector3(w.x,w.y,w.z)),data.palette['car-0']),
    opaque,roots.length,'ag03-'+w.name,mirrorLayer));
  const far=batch(scene,lowTire(),opaque,roots.length*4,'ag03-far-wheels',mirrorLayer);
  const shadow=shadows(scene,roots.length);
  const mounted=roots.map(entry=>{
    const palette=paletteFor(data,entry.id);
    const m=new T.Mesh(painted(entry.own?ownBody:body,palette),opaque);
    const h=new T.Mesh(painted(post,palette),opaque);
    m.name='ag03-chassis-'+entry.id;
    h.name='ag03-halo-post-'+entry.id;
    if(!entry.own){m.layers.enable(mirrorLayer);h.layers.enable(mirrorLayer);}
    h.renderOrder=10;
    entry.root.add(m,h);
    return {...entry, m, h, detail:hardware(entry.root,entry.own,mirrorLayer)};
  });
  const own=mounted.find(c=>c.own);
  const local=new T.Matrix4(), matrix=new T.Matrix4(), q=new T.Quaternion(), e=new T.Euler(), pos=new T.Vector3(),
        scale=new T.Vector3(), ones=new T.Vector3(1,1,1), counts=new Uint32Array(4);
  let lowCount=0, highCount=0;

  function update({wheelOwners,cockpitOwn,pillarOpacity=.25,camera=null}) {
    const px=own?.root.position.x??0, pz=own?.root.position.z??0;
    const ownerCamX=camera?.position.x??px, ownerCamZ=camera?.position.z??pz;
    let s=0;
    lowCount=highCount=0;
    counts.fill(0);
    for(const car of mounted){
      if(!car.root.visible)continue;
      const fade=Boolean(car.ghost?.());
      car.m.material=fade?ghost:opaque;
      car.h.material=fade?ghost:(car.own&&cockpitOwn&&pillarOpacity<1?halo:opaque);
      if (car.h.material===halo) halo.opacity=pillarOpacity;
      car.detail.visible=!fade;
      if(fade)continue;
      const owner=wheelOwners.find(w=>w.id===car.id);
      if(!owner)continue;
      car.root.updateMatrix();
      const d=Math.hypot(car.root.position.x-ownerCamX,car.root.position.z-ownerCamZ);
      const source=car.own||d<125;
      if(d<175)shadow.setMatrixAt(s++,car.root.matrix);
      for(let i=0;i<AG03_WHEELS.length;i++){
        const w=AG03_WHEELS[i], spin=w.front?owner.spinF:owner.spinR, steer=w.front?owner.lastSteer:0;
        // Authored left/right wheels were separately exported, already
        // facing out. A negative z rotation rolls forward along +X.
        e.set(0,-steer - (!source&&w.z<0?Math.PI:0),
          (source||w.z>0?-1:1)*spin.angle,'YXZ');
        q.setFromEuler(e);
        local.compose(pos.set(w.x,w.y,w.z),q,source?ones:scale.set(w.y,w.y,w.width));
        matrix.multiplyMatrices(car.root.matrix,local);
        if(source){wheelBatches[i].setMatrixAt(counts[i]++,matrix);highCount++;}
        else far.setMatrixAt(lowCount++,matrix);
      }
    }
    for(let i=0;i<wheelBatches.length;i++){
      const b=wheelBatches[i]; b.count=counts[i];
      if(b.count)b.instanceMatrix.needsUpdate=true;
    }
    far.count=lowCount;if(lowCount)far.instanceMatrix.needsUpdate=true;
    shadow.count=s;if(s)shadow.instanceMatrix.needsUpdate=true;
  }
  return {update, stats:()=>({cars:mounted.length,sourceWheels:highCount,farWheels:lowCount,
    shadows:shadow.count,teamF:'official-pink-primary',mirrorGlass:'unreflective'})};
}
