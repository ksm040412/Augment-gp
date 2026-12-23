// Optional Lumen City artwork only. Asset consists of 6 independent baked
// district rows. No light objects, secondary camera, simulation or road hooks.
import * as THREE from '../../../vendor/three/three.module.js';
import {DISTRICT_KEEP} from './ag07-lumen-city-land.js';

const folder=new URL('../../../art/ag07/',import.meta.url);
const zero=Object.freeze({districts:0,triangles:0,draws:0,extraFramePasses:0});
function check(meta,bin) {
  if(meta?.version!==1||meta.track!=='lumen-city'||!Number.isFinite(meta.meters)||bin.byteLength>1_600_000||
      !Array.isArray(meta.groups)||meta.groups.length!==6)throw new TypeError('Invalid Lumen district manifest');
  let end=0,triangles=0;
  for(const g of meta.groups){
    if(!g||typeof g.name!=='string'||!Number.isSafeInteger(g.offset)||g.offset!==end||g.offset%4||
       !Number.isSafeInteger(g.vertices)||g.vertices<3||g.vertices>=65536||
       !Number.isSafeInteger(g.indices)||g.indices<3||g.indices%3||
       g.offset+g.vertices*16+g.indices*2>bin.byteLength)throw new RangeError('Invalid Lumen district member');
    const ids=new Uint16Array(bin,g.offset+g.vertices*16,g.indices);
    for(const i of ids)if(i>=g.vertices)throw new RangeError('Invalid Lumen artwork index');
    const points=new Float32Array(bin,g.offset,g.vertices*3);
    for(const v of points)if(!Number.isFinite(v)||Math.abs(v)>4096)throw new RangeError('Invalid Lumen artwork vertex');
    end=g.offset+g.vertices*16+g.indices*2;
    end+=(-end&3);
    triangles+=g.indices/3;
  }
  if(end!==bin.byteLength||triangles!==meta.triangles)throw new RangeError('Invalid Lumen artwork buffer end');
}

export async function loadAG07LumenDistrict(){
  try{
    const [a,b]=await Promise.all([fetch(new URL('lumen-district.json',folder)),fetch(new URL('lumen-district.bin',folder))]);
    if(!a.ok||!b.ok)throw new Error('Lumen scenery detail unavailable');
    const [meta,bin]=await Promise.all([a.json(),b.arrayBuffer()]);
    check(meta,bin);
    return {meta,bin};
  }catch(error){
    console.warn('Lumen City extra night districts unavailable; using the prior scenery.',error);
    return null;
  }
}

export function installAG07LumenDistrict(payload,{scene,track}){
  if(!payload||track?.name!=='루멘 시티'||Math.abs(track.length-payload.meta.meters)>.002)return zero;
  const {meta,bin}=payload;
  // Baked colors need neither dynamic light nor PBR. Double-sided panels are
  // intentional thin building sign faces; opaque and one pass.
  const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,forceSinglePass:true});
  material.name='AG07 Lumen night — baked architectural colors';
  const root=new THREE.Group();root.name='AG07 Lumen City six night districts';
  // With the Blender city in place only the landmark parts of these districts stay.
  const partly=!!scene.getObjectByName?.('ag07-lumen-city');let shown=0;
  for(const [n,g] of meta.groups.entries()){
    const kept=DISTRICT_KEEP.filter(r=>r[0]===n);if(partly&&!kept.length)continue;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(bin,g.offset,g.vertices*3),3));
    geometry.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(bin,g.offset+g.vertices*12,g.vertices*4),4,true));
    const all=new Uint16Array(bin,g.offset+g.vertices*16,g.indices),index=partly?Uint16Array.from(kept.flatMap(([,a,b])=>[...all.subarray(a*3,b*3)])):all;
    geometry.setIndex(new THREE.BufferAttribute(index,1));shown+=index.length/3;
    geometry.computeBoundingSphere();
    const m=new THREE.Mesh(geometry,material);
    m.name='Lumen / '+g.name;
    // Keep default frustum culling per district.
    root.add(m);
  }
  scene.add(root);
  return Object.freeze({districts:root.children.length,triangles:shown,draws:root.children.length,
    bytes:bin.byteLength,extraFramePasses:0,model:'night-line-v1'});
}
