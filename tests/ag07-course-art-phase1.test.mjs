// Structural and resource assertions; use the separate browser captures for pixels.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import * as T from '../vendor/three/three.module.js';
import {buildTrack} from '../js/sim/track.js';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
import {installTracksideKit} from '../js/render/3d/ag07-trackside-kit.js';
import {KITS,SITES} from '../js/render/3d/ag07-trackside-sites.js';
import {officialSightRays} from '../tools/course-scenery/sightlines.mjs';
import {roadInk} from '../js/render/3d/ag07-race-surfaces.js';
const defs=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;
const canvasStub=()=>({width:0,height:0,getContext:()=>new Proxy({},{get:()=>()=>{}})});
test('placement atlas reproduces exactly from nine original GLBs, including the two supplemental districts',()=>{
  execFileSync(process.execPath,['tools/course-scenery/bake.mjs','--check'],{cwd:new URL('../',import.meta.url)});
  assert.equal(SITES['harbor-ring'],undefined);assert.equal(Object.keys(SITES).length,9);
});
for(const course of AG07_COURSES.slice(1))test(course.en+': facilities remain track-relative, static, bounded and releasable',()=>{
  const t=buildTrack(defs[course.id]),scene=new T.Scene(),prior=globalThis.document;
  try{
    globalThis.document={createElement:canvasStub};
    const {stats,dispose}=installTracksideKit({track:t,scene},course);
    for(const k of KITS)assert.ok(stats.counts[k]>0);
    assert.equal(stats.sectors.length,4);assert.ok(stats.draws<=20&&stats.triangles<22_000);
    // Exercise Three's real frustum predicate with 36 canonical forward views.
    const camera=new T.PerspectiveCamera(50,667/320,.5,4000),fr=new T.Frustum(),matrix=new T.Matrix4();
    const fractions=[],rootForViews=scene.getObjectByName('ag07-common-trackside');
    for(let v=0;v<36;v++){
      const i=Math.floor(t.count*v/36);
      camera.position.set(t.xs[i],1.53,t.ys[i]);camera.lookAt(t.xs[i]+30*t.tx[i],1.36,t.ys[i]+30*t.ty[i]);
      camera.updateMatrixWorld(true);fr.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const n=rootForViews.children.filter(o=>fr.intersectsObject(o)).reduce((sum,m)=>sum+m.geometry.index.count/3*(m.isInstancedMesh?m.count:1),0);
      fractions.push(n/stats.triangles);
    }
    assert.ok(Math.max(...stats.sectors.flatMap(s=>s.bounds))<t.length*.17);
    assert.ok(fractions.filter(f=>f<.85).length>=18,course.id+': '+fractions);
    const root=scene.getObjectByName('ag07-common-trackside'),disposed=new Map(),all=new Set();
    for(const o of root.children){
      assert.equal(o.layers.mask,1);assert.equal(o.castShadow,false);
      for(const resource of [o.geometry,o.material,o.material.map,...(o.isInstancedMesh?[o]:[])]){
        if(!resource||all.has(resource))continue;
        all.add(resource);resource.addEventListener('dispose',()=>disposed.set(resource,(disposed.get(resource)??0)+1));
      }
    }
    dispose();dispose();assert.equal(scene.children.length,0);assert.deepEqual([...disposed.values()],Array(all.size).fill(1));
  }finally{if(prior)globalThis.document=prior;else delete globalThis.document;}
});
test('road map has course-specific deterministic linework, remains matte and is not a copied/painted route',()=>{
  const b=id=>roadInk(buildTrack(defs[id])).data,a=b('aero-field');
  assert.deepEqual(a,b('aero-field'));assert.notDeepEqual(a,b('ridge-park'));
  let lo=255,hi=0;for(let i=0;i<a.length;i+=4){assert.equal(a[i],a[i+2]);lo=Math.min(a[i],lo);hi=Math.max(a[i],hi);}
  assert.ok(lo>=190&&hi<=252&&hi-lo>18);
});

test('surface teardown forgets borrowed mesh attributes, shaders and maps; BFCache host can remount',async()=>{
  const {installRaceSurfaces}=await import('../js/render/3d/ag07-race-surfaces.js');
  const course=AG07_COURSES[1],track=buildTrack(defs[course.id]),scene=new T.Scene();
  const road=new T.Mesh(new T.BufferGeometry(),new T.MeshLambertMaterial());
  road.geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(6*track.count),3));
  const plain=()=>new T.Mesh(new T.PlaneGeometry(),new T.MeshLambertMaterial());
  const meshes={asphalt:road,grass:plain()},sea=plain(),oldUV=sea.geometry.attributes.uv;
  const painted=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({vertexColors:true}));
  painted.geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(4*24),4));
  const shader=road.material.onBeforeCompile,stable=painted.material.onBeforeCompile,c=road.material.color.getHex();
  for(let k=0;k<3;k++){
    const art=installRaceSurfaces({scene,track,meshes,sea,renderer:{capabilities:{getMaxAnisotropy:()=>4}}},course,painted);
    const shaderValues={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>'};
    road.material.onBeforeCompile(shaderValues);
    const assets=new Set([shaderValues.uniforms.agInk.value,shaderValues.uniforms.agGrain.value,meshes.grass.material.map,
      scene.getObjectByName('ag07-cloud-dome').material.map]);
    assert.equal(assets.size,4);let drops=0;for(const t of assets)t.addEventListener('dispose',()=>drops++);
    art.dispose();art.dispose();
    assert.equal(drops,4);assert.equal(scene.children.length,0);
    assert.equal(road.material.onBeforeCompile,shader);assert.equal(painted.material.onBeforeCompile,stable);
    assert.equal(road.material.color.getHex(),c);assert.equal(road.geometry.hasAttribute('courseInk'),false);
    assert.equal(sea.material.map,null);assert.equal(meshes.grass.material.map,null);assert.equal(sea.geometry.attributes.uv,oldUV);
  }
});

test('new scenery leaves the actual printed braking faces and surveyed switchback apexes visible',()=>{
  const prior=globalThis.document;
  globalThis.document={createElement:canvasStub};
  try{
    for(const course of AG07_COURSES.slice(1)){
      const track=buildTrack(defs[course.id]),scene=new T.Scene(),kit=installTracksideKit({scene,track},course);
      try {
        scene.updateMatrixWorld(true);
        const ray=new T.Raycaster(),origin=new T.Vector3(),dir=new T.Vector3();
        const approachRays=officialSightRays(track,course.id);
        assert.ok(approachRays.length>600,course.id);
        for(const [x,y,z,dx,dy,dz] of approachRays){
          origin.set(x,y,z);dir.set(dx,dy,dz);ray.near=.06;ray.far=dir.length()-.12;
          ray.set(origin,dir.normalize());
          // Three ignores the catch net alpha texture for ray-triangle tests:
          // an open diamond in the mesh does not excuse a bad placement.
          const [hit]=ray.intersectObjects(scene.children,true);
          assert.ok(!hit,course.id+' '+(hit?.object.name||'')+' at '+x.toFixed(1)+','+z.toFixed(1));
        }
      }finally{kit.dispose();}
    }
  }finally{if(prior)globalThis.document=prior;else delete globalThis.document;}
});
