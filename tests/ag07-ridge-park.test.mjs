// 리지 파크 산길 배경: 파일 규격, 배치 안전, 시선, 가까움·멂 전환, 실패 처리, 정리, 한 바퀴 예산 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {SOURCE,wallClearance} from '../js/render/3d/ag07-ridge-terrain.js';
import {DISTRICTS,NEAR_MARGIN,RAIL,installRidgePark,loadRidgeModels,readRidgeModels} from '../js/render/3d/ag07-ridge-park.js';
import {MODELS,RAILS,SITES} from '../js/render/3d/ag07-ridge-park-sites.js';
import {officialSightRays} from '../tools/course-scenery/sightlines.mjs';
import {ridgeSightRays} from '../tools/ridge-models/sight.mjs';
const url=p=>new URL('../'+p,import.meta.url),defs=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(defs['ridge-park']);
const glb=async p=>{const b=readFileSync(url(p));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const bytes=readFileSync(url('art/ag07/ridge-park-models.glb')),models=readRidgeModels(await glb('art/ag07/ridge-park-models.glb')),backdrop=await glb('art/ag07/courses/ridge-park.glb');
let source;backdrop.traverse(o=>{if(o.isMesh)source=o;});
const mount=(m=models,t=track)=>{const scene=new T.Scene(),scenery=backdrop.clone();scene.add(scenery);const art=installRidgePark({scene,track:t,scenery,models:m});scene.updateMatrixWorld(true);return {scene,scenery,art,root:scene.getObjectByName('ag07-ridge-park'),hills:scene.getObjectByName('ag07-ridge-hills')};};
const main=mount(),lods=main.root.children,near=lods.map(l=>l.levels[0].object),far=lods.map(l=>l.levels[1].object),tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3;
const each=(meshes,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of meshes){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<(ix??p).count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix?ix.getX(i+k):i+k));fn(...v,m);}}};
const wall=(x,z)=>{const q=project(track,x,z);return {road:Math.abs(q.lateral)-q.halfWidth,out:Math.abs(q.lateral)-q.halfWidth-track.grass-WALL.thickness,s:q.s};};
const clear=wallClearance(track);   // 빠른 거리 계산: 벽에서 먼 점은 자세히 재지 않는다
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]];

test('GLB: 1.5MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  assert.ok(statSync(url('art/ag07/ridge-park-models.glb')).size<=1.5e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras','extensionsRequired'])assert.equal(json[k],undefined,k);
  for(const [a,b] of MODELS){assert.ok(models[a].near.length,a);if(b)assert.ok(models[a].far.length,b);else assert.match(a,/^flower/,'먼 모양이 없는 것은 0.4m 이하 들꽃뿐');}
  assert.throws(()=>readRidgeModels(new T.Group()),/Missing Ridge Park model/);
});
test('보강 모델은 승인된 구간과 안전한 LOD에만 배치된다',()=>{
  const selected=name=>SITES.filter(r=>MODELS[r[0]][0]===name);
  for(const n of ['valley-lake','camping'])assert.ok(selected(n).some(r=>r[1]>=1140&&r[1]<=1490),n);
  for(const n of ['cliff-falls','granite-c','granite-d','granite-e'])assert.ok(selected(n).length&&selected(n).every(r=>r[1]>=800&&r[1]<=1050),n);
  for(const n of ['flower-fern','flower-duff'])assert.ok(selected(n).length>80,n);
  for(const [n,f] of MODELS.filter(([n])=>/^(valley-lake|camping|cliff-falls|granite-)/.test(n)))assert.equal(f,n+'-far');
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/ridge-models/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
test('다섯 구간마다 서로 다른 대표물이 있다',()=>{
  const has=(a,b)=>new Set(SITES.filter(r=>a<b?r[1]>=a&&r[1]<b:r[1]>=a||r[1]<b).map(r=>MODELS[r[0]][0]));
  for(const [a,b,names] of [[2560,220,['pit','stand','flags']],[220,770,['pine-a','pine-d','bush-a','cabin']],[770,1200,['cliff-a','net','spire','rock-b']],[1200,1660,['deck','crowd']],[1660,2130,['larch']],[2130,2560,['station','lodge']]]){
    const h=has(a,b);for(const n of names)assert.ok(h.has(n),a+'~'+b+' '+n);
  }
  const big=SITES.filter(r=>!MODELS[r[0]][0].startsWith('flower')).map(r=>r[1]);let gap=0;big.forEach((s,i)=>gap=Math.max(gap,(big[i+1]??big[0]+track.length)-s));
  assert.ok(gap<=30,'빈 간격 최대 '+gap.toFixed(1)+'m');
});
test('새 모델과 언덕이 도로·벽 안으로 들어오지 않는다(들꽃은 벽 앞 풀밭, 케이블은 14m 위)',()=>{
  let where='',min=Infinity,cable=Infinity,flower=Infinity;
  each([...near,...far],(a,b,c,m)=>{for(const [x,y,z] of GRID){
    const h=a.y*x+b.y*y+c.y*z,X=a.x*x+b.x*y+c.x*z,Z=a.z*x+b.z*y+c.z*z;if(clear(X,Z,6)>1)continue;
    const q=wall(X,Z);if(h>14){if(q.out<=0)cable=Math.min(cable,h);continue;}
    if(q.out>0){if(q.out<min){min=q.out;where=[m.name,q.s.toFixed(0),h.toFixed(2)].join(' ');}continue;}
    if(h<=.45&&q.road>3&&q.out<-WALL.thickness){flower=Math.min(flower,q.road);continue;}
    assert.fail(`${m.name} s=${q.s.toFixed(0)} h=${h.toFixed(2)} 벽 ${q.out.toFixed(2)}m`);
  }});
  each(main.hills.children,(a,b,c)=>{if(Math.min(a.y,b.y,c.y)<-1.4&&Math.max(a.y,b.y,c.y)<=0)return;for(const [x,y,z] of GRID){const h=a.y*x+b.y*y+c.y*z;const X=a.x*x+b.x*y+c.x*z,Z=a.z*x+b.z*y+c.z*z;if(h<-.05||clear(X,Z,6)>1)continue;const q=wall(X,Z);assert.ok(q.out>-.1,`언덕 s=${q.s.toFixed(0)} h=${h.toFixed(2)} ${q.out.toFixed(2)}`);}});
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',where,'· 케이블·곤돌라 최저',cable.toFixed(1)+'m','· 들꽃과 도로 끝 최소',flower.toFixed(1)+'m');
});
test('T-Cam·콕핏에서 앞 도로 150m, 공식 거리판, 방향 표지판을 가리지 않는다',()=>{
  // 광선 7만 개: 16m 칸에 나눠 담은 삼각형만 비교한다
  const size=16,grid=new Map(),tris=[],v=()=>new T.Vector3();
  each([...near,...far],(a,b,c)=>{const n=tris.push([a.clone(),b.clone(),c.clone()])-1;if(Math.max(a.y,b.y,c.y)<=.45)return;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
  const {position,color}=source.geometry.attributes,src={position:position.array,index:source.geometry.index.array,color:color.array};
  const rays=[...officialSightRays(track,'ridge-park').map(r=>r.slice(0,6)),...ridgeSightRays(track,src,SOURCE)],ray=new T.Ray(),hit=v(),blocked=[];
  // 가는 길 어디서든 원래 벽(높이 1m)에 막히는 시선은 전에도 안 보였으므로 새 모델이 가린 것이 아니다
  const walled=([x,y,z,dx,dy,dz],L)=>{for(let q=0;q<L*.985;q+=.25)if(y+dy*q/L<WALL.height&&Math.abs(clear(x+dx*q/L,z+dz*q/L,2)+WALL.thickness/2)<.3)return true;return false;};
  for(const r of rays){
    const [x,y,z,dx,dy,dz]=r;
    const L=Math.hypot(dx,dy,dz);ray.origin.set(x,y,z);ray.direction.set(dx/L,dy/L,dz/L);const seen=new Set(),n=Math.ceil(L/4);
    for(let i=0;i<=n;i++)for(const t of grid.get(Math.floor((x+dx*i/n)/size)+','+Math.floor((z+dz*i/n)/size))??[]){
      if(seen.has(t))continue;seen.add(t);const d=ray.intersectTriangle(...tris[t],false,hit)?.distanceTo(ray.origin);if(d!==undefined&&d<L*.985&&!walled(r,L))blocked.push([x,z,d,...hit.toArray()].map(q=>+q.toFixed(1)));
    }
  }
  assert.equal(blocked.length,0,JSON.stringify(blocked.slice(0,5)));assert.ok(rays.length>60000);
});
test('구역마다 가까운 모델·먼 모델 하나씩, 95m 안에서는 바뀌지 않고 미러는 늘 단순한 모델',()=>{
  assert.equal(lods.length,DISTRICTS);assert.ok(NEAR_MARGIN>=90);
  for(const [i,lod] of lods.entries()){
    for(const m of [near[i],far[i]]){assert.strictEqual(m.material,near[0].material);assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.map);}
    const {center,radius}=near[i].geometry.boundingSphere,cam=new T.PerspectiveCamera(50,1.7,.1,2500),see=()=>{cam.updateMatrixWorld();lod.update(cam);return [near[i].visible,far[i].visible];};
    cam.position.set(center.x+radius+NEAR_MARGIN-1,center.y,center.z);assert.deepEqual(see(),[true,false]);
    cam.position.x+=2;assert.deepEqual(see(),[false,true]);
    cam.position.x-=2;assert.deepEqual(see(),[false,true]); // no 2m boundary chatter
    cam.position.x-=4;assert.deepEqual(see(),[true,false]);
    cam.position.x=center.x;cam.far=115;assert.deepEqual(see(),[false,true]);
    cam.far=2500;assert.deepEqual(see(),[true,false]); // rear must not change main LOD history
  }
});
test('가드레일은 벽 바로 뒤, 직선과 코너 바깥에만 있다',()=>{
  assert.ok(RAIL.gap>0&&RAIL.high<1.5&&RAILS.length>=6);
  for(const [a,b,side] of RAILS)for(let k=a;k<=b;k++)assert.ok(track.curvature[k%track.count]*side<.0046,'코너 안쪽 '+k);
});
test('파일이 없거나 깨졌거나 다른 코스면 원래 배경 그대로다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadRidgeModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,3);
  for(const r of [mount(null),...Object.entries(defs).filter(([id])=>id!=='ridge-park').map(([,d])=>mount(models,buildTrack(d)))]){assert.equal(r.root,undefined);assert.equal(r.hills,undefined);assert.equal(r.scene.children.length,1);}
});
test('드나들기를 반복해도 형상과 재질을 한 번씩만 정리하고 원래 배경을 돌려놓는다',()=>{
  for(let i=0;i<2;i++){
    const {scene,scenery,art,root,hills}=mount(),all=new Set(),mats=new Set();let g=0,m=0;
    for(const r of [root,hills])r.traverse(o=>{if(o.geometry){all.add(o.geometry);mats.add(o.material);}});
    all.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));
    art.dispose();art.dispose();assert.deepEqual([g,m],[all.size,2]);assert.deepEqual(scene.children,[scenery]);let back=0;scenery.traverse(o=>{if(o.isMesh)back++;});assert.equal(back,1);
  }
});
test('한 바퀴를 5m 간격으로 보아 본 화면 + 후방 미러의 삼각형 증가가 +6만 이내, 그리기 +25 이내',()=>{
  const old=tri(source);let mt=-1e9,mc=0,at=0,total=0,n=0;
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s);let dt=0,dc=0;
    for(const [dir,range,fov,aspect] of [[1,2500,58,16/9],[-1,115,32,3]]){      // 앞 화면, 후방 미러
      const c=new T.PerspectiveCamera(fov,aspect,.18,range);c.position.set(p.x,1.6,p.y);c.lookAt(p.x+dir*Math.cos(p.heading),1.5,p.y+dir*Math.sin(p.heading));c.updateMatrixWorld();
      const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)),add=m=>{if(F.intersectsObject(m)){dt+=tri(m);dc++;}};
      dt-=old;dc--;main.hills.children.forEach(add);for(const l of lods){l.update(c);add(l.levels.find(x=>x.object.visible).object);}
    }
    if(dt>mt){mt=dt;at=s;}mc=Math.max(mc,dc);total+=dt;n++;
  }
  console.log('한 바퀴 최대 삼각형',mt,'@'+at+'m','평균',Math.round(total/n),'그리기 최대 +'+mc);
  assert.ok(mt<=60000&&mc<=25);
});
