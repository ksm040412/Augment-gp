// 에어로 필드 블렌더 모델: 파일 규격, 배치 안전, 가까움·멂 전환, 예비 모델, 메모리 정리 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {installAeroFieldScenery} from '../js/render/3d/ag07-aero-field-scenery.js';
import {AERO_MODELS,readAeroModels} from '../js/render/3d/ag07-aero-field-models.js';
import {officialSightRays} from '../tools/course-scenery/sightlines.mjs';
const defs=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks,track=buildTrack(defs['aero-field']);
const file=new URL('../art/ag07/aero-field-models.glb',import.meta.url),bytes=readFileSync(file);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const models=readAeroModels(gltf.scene),NAME='ag07-aero-field-phase2';
const mount=m=>{const scene=new T.Scene(),art=installAeroFieldScenery({scene,track,scenery:new T.Group(),models:m});scene.updateMatrixWorld(true);return {scene,art,root:scene.getObjectByName(NAME)};};
const {root}=mount(models),near=root.children.map(l=>l.levels[0].object),far=root.children.map(l=>l.levels[1].object);

test('GLB: 1.5MB 이하, 텍스처·조명·애니메이션 없음, 모델마다 AO 가 담긴 정점 색',()=>{
  assert.ok(statSync(file).size<=1.5e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras','extensionsRequired'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.nodes.map(n=>n.name).sort(),[...AERO_MODELS].sort());
  for(const name of AERO_MODELS){
    const ground=models[name].find(p=>p.slot==='ground');assert.ok(ground,name+' 바닥판');
    let lo=1,hi=0;for(let i=0;i<ground.color.count;i++){lo=Math.min(lo,ground.color.getX(i));hi=Math.max(hi,ground.color.getX(i));}
    assert.ok(lo<hi*.8&&hi>.9,name+' 바닥 접촉부가 가장자리보다 어둡다 '+lo.toFixed(2)+'..'+hi.toFixed(2));
  }
});
test('구역 16개마다 가까운 모델·먼 모델 하나씩, 재질 하나, 그림자·텍스처 없음',()=>{
  assert.equal(root.children.length,16);
  for(const [i,lod] of root.children.entries()){
    assert.ok(lod.isLOD&&lod.levels.length===2);
    for(const m of [near[i],far[i]]){assert.strictEqual(m.material,near[0].material);assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.map);}
    const c=near[i].geometry.boundingSphere,cam=new T.PerspectiveCamera();
    cam.position.set(c.center.x,2,c.center.z);cam.updateMatrixWorld();lod.update(cam);assert.deepEqual([near[i].visible,far[i].visible],[true,false]);
    cam.far=115;lod.update(cam);assert.deepEqual([near[i].visible,far[i].visible],[false,true],'후방 미러는 늘 단순한 모델');
    cam.far=2500;cam.position.x+=2000;cam.updateMatrixWorld();lod.update(cam);assert.deepEqual([near[i].visible,far[i].visible],[false,true]);
  }
});
test('먼 모델은 #159 의 단순한 모델과 모양이 같고(격납고만 새 모델 색), 모델 파일이 없으면 그 모델만 그린다',()=>{
  const plain=mount(null).root;assert.equal(plain.children.length,8);
  assert.ok(plain.children.every(m=>m.isMesh));
  // 구역 수만 다르므로 삼각형 전체를 모아 위치를 비교한다
  const all=ms=>ms.flatMap(m=>{const p=m.geometry.attributes.position,o=[];for(let i=0;i<p.count;i+=3)o.push(p.array.slice(i*3,i*3+9).join());return o;}).sort();
  assert.deepEqual(all(far),all(plain.children));
  assert.throws(()=>readAeroModels(new T.Group()),/Missing airport model/);
});
test('새 모델·포장면의 모든 삼각형 꼭짓점·변 가운데·중심이 도로와 벽 바깥에 있다',()=>{
  let points=0,min=Infinity;const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(const m of near){
    const p=m.geometry.attributes.position,ix=m.geometry.index;
    for(let i=0;i<ix.count;i+=3){
      a.fromBufferAttribute(p,ix.getX(i));b.fromBufferAttribute(p,ix.getX(i+1));c.fromBufferAttribute(p,ix.getX(i+2));
      for(const [x,y,z] of [[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]]){
        const q=project(track,a.x*x+b.x*y+c.x*z,a.z*x+b.z*y+c.z*z),clear=Math.abs(q.lateral)-q.halfWidth-track.grass-WALL.thickness;
        min=Math.min(min,clear);points++;if(clear<=0)assert.fail(m.name+' s='+q.s.toFixed(0)+' '+clear.toFixed(2)+'m');
      }
    }
  }
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',points,'점');
});
test('공식 거리판으로 가는 시선(T-Cam·콕핏)을 가리지 않는다',()=>{
  const rays=officialSightRays(track,'aero-field'),ray=new T.Raycaster(),dir=new T.Vector3();
  for(const [x,y,z,dx,dy,dz] of rays){dir.set(dx,dy,dz);ray.far=dir.length()-.1;ray.near=.05;ray.set(new T.Vector3(x,y,z),dir.normalize());assert.equal(ray.intersectObjects(near,false).length,0,`${x},${z}`);}
  assert.ok(rays.length>2000);
});
test('드나들기를 반복해도 형상 32개와 재질 1개를 한 번씩만 정리한다',()=>{
  for(let i=0;i<3;i++){
    const {scene,art,root:r}=mount(models);let g=0,m=0;
    r.traverse(o=>o.geometry?.addEventListener('dispose',()=>g++));r.children[0].levels[0].object.material.addEventListener('dispose',()=>m++);
    art.dispose();art.dispose();assert.deepEqual([scene.children.length,g,m],[0,32,1]);
  }
});
test('다른 코스에는 아무것도 붙지 않는다',()=>{
  for(const [id,def] of Object.entries(defs))if(id!=='aero-field'){const s=new T.Scene();installAeroFieldScenery({scene:s,track:buildTrack(def),scenery:new T.Group(),models});assert.equal(s.children.length,0,id);}
});
test('한 바퀴를 5m 간격으로 보아도 본 화면 + 후방 미러 증가가 삼각형 +20000·그리기 +8 이내',()=>{
  const plain=mount(null).root,tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3;let mt=0,mc=0,at=0;
  const show=(m,F)=>F.intersectsObject(m);
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s);let dt=0,dc=0;
    for(const [dir,far,fov,aspect] of [[1,2500,50,16/9],[-1,115,32,3]]){          // T-Cam, 후방 미러
      const c=new T.PerspectiveCamera(fov,aspect,.18,far);c.position.set(p.x,1.6,p.y);c.lookAt(p.x+dir*Math.cos(p.heading),1.5,p.y+dir*Math.sin(p.heading));c.updateMatrixWorld();
      const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));
      for(const m of plain.children)if(show(m,F)){dt-=tri(m);dc--;}
      for(const l of root.children){l.update(c);const m=l.levels.find(x=>x.object.visible).object;if(show(m,F)){dt+=tri(m);dc++;}}
    }
    if(dt>mt){mt=dt;at=s;}mc=Math.max(mc,dc);
  }
  console.log('한 바퀴 최대 삼각형 +'+mt,'@'+at+'m','그리기 +'+mc);
  assert.ok(mt<=20000&&mc<=8);
});
