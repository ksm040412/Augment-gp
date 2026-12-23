// 하버 링 항구 도시 배경: 파일 규격, 구간별 볼거리, 배치 안전, 시선, 가까움·멂 전환, 작은 장식 묶음, 땅 그림, 실패 처리, 정리 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {wallClearance} from '../js/render/3d/ag07-ridge-terrain.js';
import {DECOR_MARGIN,DISTRICTS,NEAR_MARGIN,calmSea,installHarborRing,loadHarborModels,readHarborModels,retirePreviousScenery} from '../js/render/3d/ag07-harbor-ring.js';
import {buildGround,patternPixels} from '../js/render/3d/ag07-harbor-ground.js';
import {SIGN_TEXTS} from '../js/render/3d/ag07-harbor-signs.js';
import {BANDS,CASTERS,DECOR,MODELS,PLATES,SIGNS,SITES} from '../js/render/3d/ag07-harbor-ring-sites.js';
import {harborSightRays} from '../tools/harbor-models/sight.mjs';

const url=p=>new URL('../'+p,import.meta.url),harbor=JSON.parse(readFileSync(url('data/tracks.json'))).tracks['harbor-ring'],others=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(harbor);
const bytes=readFileSync(url('art/ag07/harbor-ring-models.glb')),glb=async b=>(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene,models=readHarborModels(await glb(bytes));
// 글자판을 그리는 캔버스만 흉내 낸다
const pen=new Proxy({},{get:()=>()=>{},set:()=>true});globalThis.document={createElement:()=>({getContext:()=>pen})};
const renderer={capabilities:{getMaxAnisotropy:()=>4}},surface=()=>Object.assign(new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial()),{});
const mount=(m=models,t=track)=>{const scene=new T.Scene(),meshes={grass:surface(),wall:surface()},old=new T.Group();old.name='ag05-harbor-seven-districts';scene.add(old);
  const art=installHarborRing({renderer,scene,track:t,meshes,models:m});scene.updateMatrixWorld(true);return {scene,art,meshes,old,root:scene.getObjectByName('ag07-harbor-ring'),decor:scene.getObjectByName('ag07-harbor-decor')};};
const main=mount(),lods=main.root.children.filter(o=>o.isLOD),near=lods.map(l=>l.levels[0].object),far=lods.map(l=>l.levels[1].object),small=main.decor.children.map(l=>l.levels[0].object);
const tri=m=>m.geometry.index.count/3,name=r=>MODELS[r[0]][0];
const each=(meshes,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of meshes){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<ix.count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix.getX(i+k)));fn(...v,m);}}};
const clear=wallClearance(track),out=(x,z)=>{const q=project(track,x,z);return Math.abs(q.lateral)-q.halfWidth-track.grass-WALL.thickness;};
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]];

test('GLB: 4MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  assert.ok(statSync(url('art/ag07/harbor-ring-models.glb')).size<=4e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  for(const [a,b] of MODELS){assert.ok(models[a].near.index.length,a);if(b)assert.ok(models[a].far.index.length,b);else assert.ok(DECOR.includes(a),'먼 모양이 없는 것은 작은 장식뿐 '+a);}
  assert.throws(()=>readHarborModels(new T.Group()),/Missing Harbor Ring model/);
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/harbor-models/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
test('여섯 구간마다 약속한 볼거리가 있고 비어 있는 곳이 없다',()=>{
  const has=(a,b)=>new Set(SITES.filter(r=>a<b?r[1]>=a&&r[1]<b:r[1]>=a||r[1]<b).map(name));
  for(const [a,b,names] of [[0,480,['sts-crane','ship','stack-a','port-truck-a','pit-0','stand-c']],[480,870,['tetra-a','beacon-red','ship','fishing-a','tug']],[870,1130,['lighthouse','rocks-a','stand-b']],
    [1130,1560,['jetty','yacht-a','sail-a','cat','palm-a','cafe-a','tables']],[1560,2120,['house-a','house-g','clock-tower','lamp','wheel-ride']],[2120,2302,['stand-a','stand-b']]]){
    const h=has(a,b);for(const n of names)assert.ok(h.has(n),a+'~'+b+' '+n);
  }
  const s=SITES.filter(r=>!DECOR.includes(name(r))).map(r=>r[1]);let gap=0;s.forEach((x,i)=>gap=Math.max(gap,(s[i+1]??s[0]+track.length)-x));assert.ok(gap<=30,'빈 간격 최대 '+gap);
});
test('같은 건물이나 배가 연달아 나오지 않는다',()=>{
  for(const side of [-1,1]){
    const row=SITES.filter(r=>/^house/.test(name(r))&&Math.sign(project(track,r[2],r[3]).lateral)===side).map(name);assert.ok(row.length>10);
    row.forEach((n,i)=>assert.ok(n!==row[i+1]&&n!==row[i+2],n+' '+i));
  }
  const boats=SITES.filter(r=>/^(yacht|sail|cat|speed|fishing|tug|ferry|ship)/.test(name(r)));
  for(const a of boats)for(const b of boats)if(a!==b&&name(a)===name(b))assert.ok(Math.hypot(a[2]-b[2],a[3]-b[3])>20,name(a)+' '+a[1]+' '+b[1]);
});
test('새 모델이 도로·잔디·벽 안으로 들어오지 않는다(야자수·나무 잎은 2m 위, 문형 구조물은 5m 위)',()=>{
  let min=Infinity,leaf=Infinity;
  each([...near,...far,...small],(a,b,c,m)=>{for(const [x,y,z] of GRID){
    const X=a.x*x+b.x*y+c.x*z,Z=a.z*x+b.z*y+c.z*z;const rough=clear(X,Z,4);if(rough>.3){min=Math.min(min,rough);continue;}
    const h=a.y*x+b.y*y+c.y*z,q=out(X,Z);if(q>0){min=Math.min(min,q);continue;}
    assert.ok(h>2,`${m.name} s=${project(track,X,Z).s.toFixed(0)} h=${h.toFixed(2)} 벽 ${q.toFixed(2)}m`);leaf=Math.min(leaf,h);
  }});
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m','· 벽 위로 나온 잎·문형 구조물의 최저 높이',leaf.toFixed(2)+'m');
  const g=buildGround(track,BANDS,PLATES);for(let i=0;i<g.pos.length;i+=3)assert.ok(out(g.pos[i],g.pos[i+2])>-.1,'땅이 0.6m 두께 벽을 넘어 안쪽 '+i/3);
});
test('T-Cam·콕핏에서 앞 도로 150m, 제동판, 방향 화살표를 가리지 않는다',()=>{
  const size=16,grid=new Map(),tris=[],hit=new T.Vector3(),ray=new T.Ray(),blocked=[];
  each([...near,...far,...small],(a,b,c)=>{if(Math.max(a.y,b.y,c.y)<=.45)return;const n=tris.push([a.clone(),b.clone(),c.clone()])-1;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
  const arrows=SIGNS.filter(r=>SIGN_TEXTS[r[6]][0]==='>>>').map(r=>[r[0],r[1],r[2]]),rays=harborSightRays(track,arrows);assert.ok(arrows.length>=7&&rays.length>50000);
  // 원래 벽(높이 1m)에 막히는 시선은 전에도 안 보였다
  const walled=([x,y,z,dx,dy,dz],L)=>{for(let q=0;q<L*.985;q+=.25)if(y+dy*q/L<WALL.height&&Math.abs(clear(x+dx*q/L,z+dz*q/L,2)+WALL.thickness/2)<.3)return true;return false;};
  for(const r of rays){
    const [x,y,z,dx,dy,dz]=r,L=Math.hypot(dx,dy,dz),n=Math.ceil(L/4),seen=new Set();let old=null;ray.origin.set(x,y,z);ray.direction.set(dx/L,dy/L,dz/L);
    for(let i=0;i<=n;i++)for(const t of grid.get(Math.floor((x+dx*i/n)/size)+','+Math.floor((z+dz*i/n)/size))??[]){
      if(seen.has(t))continue;seen.add(t);const d=ray.intersectTriangle(...tris[t],false,hit)?.distanceTo(ray.origin);if(d!==undefined&&d<L*.985&&!(old??=walled(r,L)))blocked.push([x,z,d,...hit.toArray()].map(q=>+q.toFixed(1)));
    }
  }
  assert.equal(blocked.length,0,blocked.length+' '+JSON.stringify(blocked.slice(0,8)));
});
test('구역마다 가까운 모델·먼 모델 하나씩이고 미러는 늘 단순한 모델, 작은 장식은 따로 끌 수 있다',()=>{
  assert.equal(lods.length,DISTRICTS);assert.ok(NEAR_MARGIN>=90&&DECOR_MARGIN>=50);
  for(const [i,lod] of lods.entries()){
    for(const m of [near[i],far[i]]){assert.strictEqual(m.material,near[0].material);assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.map&&!m.material.transparent);}
    assert.ok(tri(far[i])<tri(near[i])*.62,'먼 모델 '+i+' '+tri(far[i])+'/'+tri(near[i]));
    const {center,radius}=near[i].geometry.boundingSphere,cam=new T.PerspectiveCamera(50,1.7,.1,2500),see=()=>{cam.updateMatrixWorld();lod.update(cam);return [near[i].visible,far[i].visible];};
    cam.position.set(center.x+radius+NEAR_MARGIN-1,center.y,center.z);assert.deepEqual(see(),[true,false]);cam.position.x+=2;assert.deepEqual(see(),[false,true]);
  }
  assert.ok(main.decor.children.length>=10&&main.decor.parent===main.scene&&!main.root.getObjectByName('ag07-harbor-decor'));
  for(const n of DECOR)assert.ok(SITES.some(r=>name(r)===n),n);
});
test('땅 그림: 위를 보는 면, 정해진 무늬, 잔디·벽 모양은 그대로',()=>{
  const g=buildGround(track,BANDS,PLATES);let up=0,down=0;
  for(let i=0;i<g.idx.length;i+=3){
    const [a,b,c]=[g.idx[i],g.idx[i+1],g.idx[i+2]].map(k=>[g.pos[k*3],g.pos[k*3+1],g.pos[k*3+2]]);if(g.nor[g.idx[i]*3+1]<.5)continue;
    (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>0?up++:down++;
  }
  assert.ok(up>2000);assert.equal(down,0);assert.equal(patternPixels().length,256*256*4);
  assert.equal(main.meshes.grass.geometry.attributes.position,undefined);          // 이 파일은 형상에 손대지 않는다
  assert.ok(CASTERS.length<=54);for(const [,,w,d,h] of CASTERS)assert.ok(w<=135&&d<=135&&h<=95);
});
test('간판 글은 이 게임을 위해 지은 이름이고 번호가 모두 맞다',()=>{for(const r of SIGNS)assert.ok(r[6]>=0&&r[6]<SIGN_TEXTS.length);assert.ok(!/formula|F1\b/i.test(SIGN_TEXTS.flat().join(' ')));});
test('예전 배경만 치우고 도로 그림·자동차·제동판은 남긴다. 바다는 두 색으로 맞춘다',()=>{
  const scene=new T.Scene(),add=(p,n)=>{const m=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial());m.name=n;p.add(m);return m;},g=new T.Group();g.name='ag04-waterfront-details';scene.add(g);
  for(const n of ['ag03-blender-scenery','ag03-opening-gantry-sign','ag05-harbor-seven-districts','ag03-asphalt-rubber','ag04-car-car-1','ag04-contact-shadows','ag05-wall-grass-clumps-0','ag07-braking-distance-boards','ag07-harbor-ring'])add(scene,n);
  for(const n of ['ag04-box/a','ag04-harbor-wire-fence','ag04-official-grid-painted-boxes','ag04-course-aligned-skid-ghosts','ag04-static-gantry-shade'])add(g,n);
  assert.equal(retirePreviousScenery(scene),5);
  assert.deepEqual(scene.children.map(o=>o.name).sort(),['ag03-asphalt-rubber','ag04-car-car-1','ag04-contact-shadows','ag04-waterfront-details','ag05-wall-grass-clumps-0','ag07-braking-distance-boards','ag07-harbor-ring']);assert.equal(g.children.length,3);
  const u={deep:{value:new T.Color()},shallow:{value:new T.Color()},haze:{value:new T.Color()}};calmSea({material:{uniforms:u}});calmSea(null);assert.ok(u.deep.value.b>u.deep.value.r);
});
test('파일이 없거나 깨졌거나 다른 코스면 설치하지 않는다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadHarborModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,3);assert.throws(()=>mount(null));
  for(const d of Object.values(others))assert.throws(()=>mount(models,buildTrack(d)),/belongs to Harbor Ring/);
});
test('드나들기를 반복해도 형상과 재질을 한 번씩만 정리한다',()=>{
  for(let i=0;i<2;i++){
    const {scene,art,root,decor,old}=mount(),all=new Set(),mats=new Set();let g=0,m=0;for(const r of [root,decor])r.traverse(o=>{if(o.isMesh){all.add(o.geometry);mats.add(o.material);}});
    all.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));art.dispose();art.dispose();assert.deepEqual([g,m],[all.size,mats.size]);assert.deepEqual(scene.children,[old]);
  }
});
test('한 바퀴 10m 간격: 새 배경만 40만 삼각형·70회 이하(앞 화면)',()=>{
  const meshes=[],top={t:0,c:0};main.root.children.filter(o=>o.isMesh).forEach(m=>meshes.push(m));
  for(let s=0;s<track.length;s+=10){
    const p=poseAt(track,s),c=new T.PerspectiveCamera(58,16/9,.18,2500);c.position.set(p.x,1.6,p.y);c.lookAt(p.x+Math.cos(p.heading),1.55,p.y+Math.sin(p.heading));c.updateMatrixWorld();
    const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));let t=0,n=0;const add=m=>{if(m.isMesh&&F.intersectsObject(m)){t+=tri(m);n++;}};
    meshes.forEach(add);for(const l of [...lods,...main.decor.children]){l.update(c);add(l.levels.find(x=>x.object.visible).object);}
    top.t=Math.max(top.t,t);top.c=Math.max(top.c,n);
  }
  console.log('새 배경 최대 삼각형',top.t,'그리기',top.c);assert.ok(top.t<=400000&&top.c<=70);
});
