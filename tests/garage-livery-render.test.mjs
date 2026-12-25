// Exercise the actual binary and the shared renderer without claiming GPU or device FPS.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../vendor/three/three.module.js';
import {loadAG04Vehicles,mountAG04Vehicles} from '../js/render/3d/ag04-vehicles.js';
import {GARAGE_LIVERIES} from '../js/sim/garage-liveries.js';
import {ACHIEVEMENTS} from '../js/sim/career-achievements.js';

test('all 20 have stable IDs, real award/level conditions and zero gameplay stats',()=>{
 assert.equal(new Set(GARAGE_LIVERIES.map(x=>x.id)).size,20);
 assert.deepEqual(GARAGE_LIVERIES.filter(x=>x.condition.type==='free').map(x=>x.id),['original','arctic-white','carbon-black','bubblegum','retro-sunset']);
 const awards=new Map(ACHIEVEMENTS.map(x=>[x.id,x.target]));
 for(const row of GARAGE_LIVERIES){
   assert.equal(Object.keys(row).sort().join(','),'colors,condition,description,id,name,tier');
   if(row.condition.type==='achievement')assert.equal(awards.get(row.condition.achievementId),row.condition.target);
 }
});

test('real kit: original roundtrip, one owner only, production ghost/cockpit/LOD, unrelated part identity and disposal',async t=>{
 t.mock.method(globalThis,'fetch',async u=>{const data=await readFile(u);return {ok:true,json:async()=>JSON.parse(data),arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)};});
 const nativeCanvas=Object.getOwnPropertyDescriptor(globalThis,'OffscreenCanvas'),paintCalls=[];
 class FakeCanvas{getContext(){return new Proxy({},{get:(o,k)=>o[k]??((...args)=>paintCalls.push([k,...args]))});}}
 Object.defineProperty(globalThis,'OffscreenCanvas',{configurable:true,value:FakeCanvas});t.after(()=>nativeCanvas?Object.defineProperty(globalThis,'OffscreenCanvas',nativeCanvas):delete globalThis.OffscreenCanvas);
 const kit=await loadAG04Vehicles(),scene=new T.Scene();let ghost=false;
 // Controlled vehicle deliberately not id 0 or array slot 0.
 const roots=['car-5','car-3','car-0'].map(id=>{const root=new T.Group();scene.add(root);return {id,root,own:id==='car-3',ghost:()=>id==='car-3'&&ghost};});
 const rig=mountAG04Vehicles(kit,{scene,roots});
 const nodes=r=>{const out=[];r.root.traverse(o=>{if(o.isMesh)out.push(o);});return out;};
 const paint=nodes(roots[1]).filter(m=>m.name.startsWith('ag04-paint'));
 const all=roots.flatMap(nodes);
 const color=m=>m.geometry.getAttribute('color');
 const original=new Map(all.map(m=>[m,{rgb:new Float32Array(color(m).array),geom:m.geometry,index:m.geometry.index,material:m.material}]));
 const init=nodes(roots[1]).filter(m=>m.name.startsWith('ag04-paint')&&!m.name.endsWith('-far'))[0];
 function untouched(m){assert.equal(m.geometry,original.get(m).geom);assert.equal(m.geometry.index,original.get(m).index);assert.deepEqual(color(m).array,original.get(m).rgb);}
 function tick(){rig.update({wheelOwners:roots,cockpitOwn:true,pillarOpacity:.25});}
 assert.equal(rig.stats().liveryId,'original');
 const designs=new Set();let prevSkin=null,disposed=0;
 for(const row of GARAGE_LIVERIES.slice(1)){
   const before=paintCalls.length;assert.equal(rig.setLivery(row.id),row.id);tick();const marks=paintCalls.slice(before);
   designs.add(JSON.stringify(marks));assert.ok(marks.length>40,row.id);
   assert.notDeepEqual(color(init).array,original.get(init).rgb);
   for(const mesh of all.filter(m=>!paint.includes(m)))untouched(mesh);
   const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>'};
   init.material.onBeforeCompile(shader);
   assert.match(shader.fragmentShader,/vAG04RM/);assert.match(shader.fragmentShader,/agInk/);
   const texture=shader.uniforms.agVinyl.value;assert.equal(texture.image.width,512);assert.equal(texture.image.height,256);
   texture.addEventListener('dispose',()=>disposed++);if(prevSkin)assert.notEqual(texture,prevSkin);prevSkin=texture;
 }
 assert.equal(designs.size,19);assert.equal(disposed,18);
 ghost=true;tick();assert.equal(init.material.transparent,true);assert.equal(rig.stats().liveryId,'dragon');
 ghost=false;tick();assert.equal(init.material.transparent,false);
 assert.equal(rig.setLivery('stale-custom-id'),'original');tick();assert.equal(disposed,19);
 for(const mesh of all)untouched(mesh);
 assert.equal(init.material,original.get(init).material);assert.equal(rig.stats().liveryId,'original');
 // A missing optional paint module or unavailable 2D canvas keeps the original chassis.
 class Broken{getContext(){return null;}}
 Object.defineProperty(globalThis,'OffscreenCanvas',{configurable:true,value:Broken});
 assert.equal(rig.setLivery('crimson-edge'),'original');for(const mesh of all)untouched(mesh);
 const fallback=mountAG04Vehicles({...kit,createLivery:undefined},{scene:new T.Scene(),roots:[],liveryId:'world-champion'});
 assert.equal(fallback.stats().liveryId,'original');
});
