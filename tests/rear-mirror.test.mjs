import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three/three.module.js';
import { createRearFeedClock, createRearMirror, MIRROR, MIRROR_LAYER, rearMirrorPose, rearWallSectors } from '../js/render/3d/rear-mirror.js';
import { CAR_DIM } from '../js/render/3d/car-model.js';
import { projectTcam } from '../js/render/3d/tcam.js';
import { buildTrackGeometry } from '../js/render/3d/track-geometry.js';
import { buildTrack } from '../js/sim/track.js';

const near = (a,b,eps=1e-7) => assert.ok(Math.abs(a-b)<eps,`${a} ≠ ${b}`);

test('내 차 실제 방향의 뒤를 보고, UV 반전 후 차량 오른쪽이 영상 오른쪽이다', () => {
  for(const heading of [0,Math.PI/2,-Math.PI/2,Math.PI,Math.PI-0.001]){
    const x=48,y=-92,c=Math.cos(heading),s=Math.sin(heading);
    const camera=rearMirrorPose({x,y,heading});
    near(camera.x,x-c*MIRROR.back); near(camera.y,y-s*MIRROR.back);
    near(camera.lookX,camera.x-c*MIRROR.look); near(camera.lookY,camera.y-s*MIRROR.look);
    const projected=lat=>projectTcam(camera,MIRROR.vfov,3,{x:x-17*c-lat*s,y:y-17*s+lat*c,h:.4});
    const left=projected(-3),right=projected(3);
    assert.ok(1-left.u < .5 && 1-right.u > .5);
    near(left.u,1-right.u);
    const w=CAR_DIM.wheelRear;
    assert.ok(projectTcam(camera,MIRROR.vfov,3,{x:x+c*(w.f-w.radius),y:y+s*(w.f-w.radius),h:w.radius}).z<0,'공유한 실제 내 뒷바퀴도 시야 뒤');
    assert.ok(projected(0).z>0);
  }
});

test('60Hz·일시 지연의 20/15Hz 후방 일정. 복귀 프레임에서 여러 번 쌓아 그리지 않는다',()=>{
  for(const rate of [15,20]){
    const clock=createRearFeedClock(rate);
    for(const hz of [60,90,120]){
      clock.reset();
      let updates=0;
      for(let i=0;i<hz*3;i++) if(clock.take(i*1000/hz))updates++;
      assert.equal(updates,3*rate);
    }
    clock.reset();
    assert.equal(clock.take(100),true);
    assert.equal(clock.take(100),false);
    assert.equal(clock.take(1000),true);
    assert.equal(clock.take(1000.1),false);
    clock.reset();
    assert.equal(clock.take(1000.1),true);
  }
});

function fakeRenderer(){
  const rt={}, initial={ target:rt,face:3,mip:2, viewport:new THREE.Vector4(0,2,844,388),
    scissor:new THREE.Vector4(4,5,840,375),scissorOn:false, autoClear:true };
  let target=rt,face=3,mip=2,viewport=initial.viewport.clone(),scissor=initial.scissor.clone(),scissorOn=false;
  const calls=[];
  return {
    calls, initial, fail: null, lost: false, autoClear:true, info:{render:{calls:0,triangles:0}},
    getContext(){ return {isContextLost:()=>this.lost}; },
    getViewport(out){ out.copy(viewport); }, getScissor(out){out.copy(scissor);},
    setViewport(...args){ if(args.length===1)viewport.copy(args[0]);else viewport.set(...args); },
    setScissor(...args){ if(args.length===1)scissor.copy(args[0]);else scissor.set(...args); },
    getScissorTest(){return scissorOn;},setScissorTest(v){scissorOn=v;},
    getRenderTarget(){return target;}, getActiveCubeFace(){return face;},getActiveMipmapLevel(){return mip;},
    setRenderTarget(t,f=0,m=0){target=t;face=f;mip=m;},
    trace(){return {target,face,mip,viewport:viewport.clone(),scissor:scissor.clone(),scissorOn,autoClear:this.autoClear};},
    render(scene,camera){
      const pass=target===null?'quad':'feed';
      if(this.fail===pass)throw new Error('fixture');
      calls.push({pass,scene,camera,target,viewport:viewport.clone(),scissorOn,autoClear:this.autoClear});
      this.info.render.calls=pass==='feed'?8:1;
      this.info.render.triangles=pass==='feed'?400:2;
    },
  };
}

const pose={x:10,y:20,heading:0}, box={x:44,y:260,width:162,height:54};
test('한 렌더러의 같은 세계와 240×80 텍스처. 텍스처 캐시는 메인 프레임에 한 사각형으로 그리고 상태를 돌려놓는다',()=>{
  const renderer=fakeRenderer(), world=new THREE.Scene();
  const mirror=createRearMirror(renderer,world,20);
  mirror.frame(0,pose,box);mirror.frame(16,pose,box);mirror.frame(50,pose,box);
  const { calls }=renderer;
  assert.deepEqual(calls.map(c=>c.pass),['feed','quad','quad','feed','quad']);
  assert.ok(calls[0].scene===world && calls[3].scene===world && calls[0].target===calls[3].target);
  assert.equal(calls[0].camera.layers.mask,1<<MIRROR_LAYER);
  assert.deepEqual([calls[0].target.width,calls[0].target.height],[240,80]);
  assert.equal(calls[1].scene.children[0].material.map.repeat.x,-1);
  assert.equal(calls[1].scene.children[0].material.map.offset.x,1);
  assert.deepEqual(calls[1].viewport.toArray(),[44,260,162,54]);
  assert.ok(calls[1].scissorOn && !calls[1].autoClear);
  assert.equal(mirror.stats().frames,2);
  assert.deepEqual([mirror.stats().lastCalls,mirror.stats().extraCalls,mirror.stats().extraTriangles],[8,9,402]);
  assert.deepEqual(renderer.trace(),renderer.initial);
  mirror.frame(55,pose,null);
  assert.equal(calls.length,5);
  assert.equal(mirror.stats().ready,false);
  mirror.frame(56,pose,box);
  assert.equal(mirror.stats().frames,3,'다시 켜면 캐시를 즉시 새로 그린다');
});

test('미러 패스 오류가 메인 상태를 바꾸지 않는다. 컨텍스트 손실에는 타깃을 다시 사용하기 전 재생성된 첫 화면을 그린다',()=>{
  for(const type of ['feed','quad']){
    const r=fakeRenderer(),m=createRearMirror(r,new THREE.Scene(),20);
    r.fail=type;
    assert.doesNotThrow(()=>m.frame(0,pose,box));
    assert.ok(m.failed()&&!m.stats().ready);
    assert.deepEqual(r.trace(),r.initial);
    const n=r.calls.length;
    r.fail=null;m.frame(100,pose,box);
    assert.equal(r.calls.length,n);
  }
  const r=fakeRenderer(),m=createRearMirror(r,new THREE.Scene(),15);
  m.frame(100,pose,box);
  r.lost=true;m.frame(200,pose,box);
  assert.equal(m.stats().ready,false);
  assert.equal(r.calls.length,2);
  r.lost=false;m.frame(201,pose,box);
  assert.equal(r.calls.length,4);
  assert.ok(m.stats().ready && !m.failed());
});

test('미러의 벽 구간은 같은 정점/정확한 삼각형을 쓰며 멀리 있는 묶음만 컬링할 수 있다',()=>{
  const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
  const wall=buildTrackGeometry(track).wall, geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(wall.positions,3));
  geo.setAttribute('normal',new THREE.BufferAttribute(wall.normals,3));
  geo.setIndex(new THREE.BufferAttribute(wall.indices,1));
  const sections=rearWallSectors(geo,track.count,wall.indices.length), used=[];
  assert.equal(sections.length,Math.ceil(track.count/64));
  for(const scene of sections) {
    assert.equal(scene.getAttribute('position'),geo.getAttribute('position'));
    assert.equal(scene.getAttribute('normal'),geo.getAttribute('normal'));
    const idx=scene.index.array;
    for(let i=0;i<idx.length;i+=3)used.push(`${idx[i]},${idx[i+1]},${idx[i+2]}`);
    for(const k of idx)assert.ok(new THREE.Vector3().fromBufferAttribute(geo.getAttribute('position'),k).distanceTo(scene.boundingSphere.center)<=scene.boundingSphere.radius+1e-6);
  }
  const expected=[];
  for(let i=0;i<wall.indices.length;i+=3)expected.push(`${wall.indices[i]},${wall.indices[i+1]},${wall.indices[i+2]}`);
  assert.deepEqual(used.sort(),expected.sort());
  assert.deepEqual(rearWallSectors(geo,track.count,wall.indices.length-1),[]);
});
