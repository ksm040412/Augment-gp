import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import * as THREE from '../vendor/three/three.module.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {installAeroFieldScenery} from '../js/render/3d/ag07-aero-field-scenery.js';

const defs=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;
const track=buildTrack(defs['aero-field']);
function fixture(t=track,glb=new THREE.Group()){
  const scene=new THREE.Scene();
  const art=installAeroFieldScenery({scene,track:t,scenery:glb});
  return {art,scene};
}

test('Airfield details use the original model as substrate; alternate tracks and missing art fail closed',()=>{
  for(const {art,scene} of [fixture(track,null),fixture(buildTrack(defs['ridge-park']))]){
    assert.equal(scene.children.length,0);assert.deepEqual(art.stats(),{batches:0,triangles:0,textures:0,zones:[]});art.dispose();
  }
});

test('A–D are real vertex ranges, outside the nearest wall and on the approved side of the lap',()=>{
  const {scene,art}=fixture(),root=scene.getObjectByName('ag07-aero-field-landmarks');
  const d=poseAt(track,2140),cx=d.x+50*Math.sin(d.heading),cz=d.y-50*Math.cos(d.heading);
  let total=0;const seen=new Set();
  assert.equal(root.children.length,2);assert.equal(art.stats().textures,0);
  for(const m of root.children){
    assert.equal(m.layers.mask,1);assert.equal(m.frustumCulled,true);
    assert.equal(m.castShadow,false);assert.equal(m.receiveShadow,false);
    assert.ok(!m.material.map);assert.strictEqual(m.material,root.children[0].material);
    const pos=m.geometry.getAttribute('position');
    let next=0;
    for(const r of m.userData.zoneRanges){
      assert.equal(r.first,next);assert.equal(r.count%3,0);assert.ok(r.count>0);next+=r.count;
      seen.add(r.zone);total+=r.count/3;
      // The face centres as well as corners catch flat markings spanning a bend.
      for(let i=r.first;i<next;i+=3){
        const pts=[0,1,2].map(j=>[pos.getX(i+j),pos.getY(i+j),pos.getZ(i+j)]);
        const centroid=pts[0].map((_,a)=>(pts[0][a]+pts[1][a]+pts[2][a])/3);
        for(const [x,h,z] of [...pts,centroid]){
          const p=project(track,x,z);
          assert.ok((r.zone==='D'?-p.lateral:p.lateral)-p.halfWidth-track.grass-.6>20);
          if(r.zone==='B')assert.ok(h<=3.8-.62+.001);
          if(r.zone==='D'){
            assert.ok(Math.hypot(x-cx,z-cz)<=8);
            assert.ok(h<=6-.62+.001);
          }
        }
      }
    }
    assert.equal(next,pos.count);
  }
  assert.deepEqual([...seen].sort(),['A','B','C','D']);
  assert.equal(total,art.stats().triangles);assert.ok(total<1600);
  art.dispose();
});

test('Repeated entry/exit releases both buffers and the shared material exactly once',()=>{
  for(let i=0;i<3;i++){
    const {art,scene}=fixture(),children=scene.children[0].children;
    let buffers=0,materials=0;
    children.forEach(m=>m.geometry.addEventListener('dispose',()=>buffers++));
    children[0].material.addEventListener('dispose',()=>materials++);
    art.dispose();art.dispose();
    assert.deepEqual([scene.children.length,buffers,materials],[0,2,1]);
  }
});
