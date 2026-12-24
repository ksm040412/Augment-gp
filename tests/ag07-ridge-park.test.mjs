// 리지 파크 설산 협곡 배경: 파일 규격, 배치 안전, 시선, 다리·곤돌라 높이, 물, 가까움·멂 전환, 장식 끄기, 실패 처리, 정리, 한 바퀴 예산 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {WATER,ZONES,arrowPlaces,corridor,openWall} from '../js/render/3d/ag07-ridge-land.js';
import {SKY,skySheet} from '../js/render/3d/ag07-ridge-paint.js';
import {DISTRICTS,NEAR_MARGIN,installRidgePark,loadRidgeModels,readRidgeModels} from '../js/render/3d/ag07-ridge-park.js';
import {MODELS,SITES} from '../js/render/3d/ag07-ridge-park-sites.js';
import {parkSightRays} from '../tools/ridge-models/sight.mjs';
const FILE='art/ag07/ridge-park-models.glb',url=p=>new URL('../'+p,import.meta.url),defs=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(defs['ridge-park']),n=track.count;
const glb=async p=>{const b=readFileSync(url(p));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const bytes=readFileSync(url(FILE)),models=readRidgeModels(await glb(FILE)),backdrop=await glb('art/ag07/courses/ridge-park.glb');
// 실제 장면과 같은 이름의 잔디·벽·바다·하늘을 세워 바꾸고 되돌리는 것까지 본다
const plain=(name,count,m)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3));const o=new T.Mesh(g,m);o.name=name;return o;};
const mount=(m=models,t=track)=>{
  const scene=new T.Scene(),scenery=backdrop.clone(),sun=new T.DirectionalLight(0x123456,.7),fill=new T.HemisphereLight(0x111111,0x222222,.3),grass=plain('grass',t.count*4,new T.MeshLambertMaterial({color:0x334455})),wall=plain('wall',t.count*12,new T.MeshLambertMaterial({color:0x556677})),sea=plain('sea',4,new T.MeshLambertMaterial()),sky=new T.Texture(),dome=plain('ag07-cloud-dome',4,new T.MeshBasicMaterial({map:sky}));
  scene.fog=new T.Fog(0,155,1150);scene.add(scenery,sun,fill,grass,wall,sea,dome);const before={sea:sea.geometry,water:sea.material,render:sea.onBeforeRender,compile:wall.material.onBeforeCompile},art=installRidgePark({scene,track:t,scenery,models:m});scene.updateMatrixWorld(true);
  return {scene,scenery,art,sun,fill,grass,wall,sea,dome,sky,before,root:scene.getObjectByName('ag07-ridge-park')};
};
let old;backdrop.traverse(o=>{if(o.isMesh){const a=o.geometry.attributes;old={position:a.position.array,color:a.color.array,index:o.geometry.index.array};}});
const main=mount(),lods=main.root.children.filter(o=>o.isLOD),group=k=>main.root.getObjectByName('ag07-ridge-'+k).children,meshes=o=>o.isMesh?[o]:o.children;
const close=lods.map(l=>meshes(l.levels[0].object)),near=close.map(m=>m[0]),trim=close.flatMap(m=>m.slice(1)),far=lods.map(l=>l.levels[1].object),all=[...near,...trim,...far,...group('land')],tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3;
const each=(list,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of list){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<(ix??p).count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix?ix.getX(i+k):i+k));fn(...v,m);}}};
const distance=corridor(track),clear=(x,z,limit)=>distance(x,z,limit).clear,name=r=>MODELS[r[0]][0];
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]];

test('GLB: 4MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  assert.ok(statSync(url(FILE)).size<=4e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.extensionsRequired??[],['KHR_mesh_quantization']);
  for(const [a,b,small] of MODELS){assert.ok(models[a].near.count,a);if(b)assert.ok(models[a].far.count,b);else assert.ok(small||/^(peak|ridge-e|boulder|flags|pole|sail|mesa)/.test(a),a);}
  assert.throws(()=>readRidgeModels(new T.Group()),/Missing Ridge Park model/);
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/ridge-models/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
test('여섯 구간마다 요청한 대표물이 있고, 큰 모델 사이가 30m 넘게 비지 않는다',()=>{
  const want={festival:['stand','pit','flags-','tents','pole'],forest:['grandlodge','helicopter','giant-a','giant-c','mossrock-','sawmill','bush-fern'],canyon:['viaduct','train','falls-main','falls-veil','wall-','boulder-'],lake:['boathouse','dock','island','sail-','camp','crowd-'],larch:['larch-a','barn','herd-','fence','bales-','wagon','bush-gold'],village:['church','ropeway','chalet-a','chalet-e','stalls','fountain','flags-']};
  for(const [zone,a,b] of ZONES){const h=new Set(SITES.filter(r=>a<b?r[1]>=a-5&&r[1]<b:r[1]>=a||r[1]<b).map(name));for(const k of want[zone])assert.ok([...h].some(x=>x.startsWith(k)),zone+' '+k);}
  const homes=SITES.filter(r=>/^chalet-/.test(name(r))&&r[1]>=2130&&r[1]<2560);assert.ok(homes.length>=40,'마을 집 '+homes.length);assert.ok(new Set(homes.map(name)).size>=6);
  const big=SITES.filter(r=>!models[name(r)].trim).map(r=>r[1]).sort((a,b)=>a-b);let gap=0;big.forEach((s,i)=>gap=Math.max(gap,(big[i+1]??big[0]+track.length)-s));assert.ok(gap<=30,'빈 간격 '+gap.toFixed(1)+'m');
});
test('새 모델과 땅이 벽 안쪽(도로)으로 들어오지 않고, 철교·열차·곤돌라는 도로 위 6.5m 이상이다',()=>{
  let min=Infinity,where='',over=Infinity,what='';
  each(all,(a,b,c,m)=>{
    const X0=(a.x+b.x+c.x)/3,Z0=(a.z+b.z+c.z)/3,R=Math.max(...[a,b,c].map(q=>Math.hypot(q.x-X0,q.z-Z0)));if(clear(X0,Z0,R+3)>R+1)return;
    const ground=/-(land|hills)-/.test(m.name),N=ground?3:Math.max(2,Math.min(60,Math.ceil(R/.6)));
    for(let i=0;i<=N;i++)for(let j=0;j<=N-i;j++){
      const x=i/N,y=j/N,z=1-x-y,h=a.y*x+b.y*y+c.y*z,q=distance(a.x*x+b.x*y+c.x*z,a.z*x+b.z*y+c.z*z,6);if(q.clear>1)continue;
      if(ground){assert.ok(q.clear>-.25&&h<.5,`땅 s=${q.s.toFixed(0)} 벽 ${q.clear.toFixed(2)} h=${h.toFixed(2)}`);continue;}
      if(q.clear<=.1&&h>=6.5){if(h<over){over=h;what=m.name+' s='+q.s.toFixed(0);}continue;}
      if(q.clear<min){min=q.clear;where=m.name+' s='+q.s.toFixed(0)+' h='+h.toFixed(1);}
    }
  });
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',where,'· 도로 위 최저',over.toFixed(1)+'m',what);assert.ok(min>.1);assert.ok(over>=6.5&&over<40);
});
test('T-Cam·콕핏에서 앞 도로 150m, 공식 거리판, 방향 표지판, 코너 정점을 모델과 언덕이 가리지 않는다',()=>{
  const size=8,grid=new Map(),tris=[],top=4,rays=parkSightRays(track,old);assert.ok(Math.max(...rays.map(r=>Math.max(r[1],r[1]+r[4])))<top);
  each(all,(a,b,c,m)=>{if(Math.min(a.y,b.y,c.y)>top||Math.max(a.y,b.y,c.y)<-.1||clear((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3,95)>90)return;const k0=tris.push([a.clone(),b.clone(),c.clone(),m.name])-1;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(k0);}});
  const ray=new T.Ray(),hit=new T.Vector3(),blocked=[];
  // 원래 벽(높이 1m)에 막히는 시선은 전에도 안 보였으므로 새 모델이 가린 것이 아니다
  const walled=([x,y,z,dx,dy,dz],L)=>{for(let q=0;q<L*.985;q+=.25)if(y+dy*q/L<WALL.height&&Math.abs(clear(x+dx*q/L,z+dz*q/L,2)+WALL.thickness/2)<.3)return true;return false;};
  for(const r of rays){
    const [x,y,z,dx,dy,dz]=r,L=Math.hypot(dx,dy,dz),seen=new Set(),steps=Math.ceil(L/2);ray.origin.set(x,y,z);ray.direction.set(dx/L,dy/L,dz/L);
    for(let i=0;i<=steps;i++)for(const t of grid.get(Math.floor((x+dx*i/steps)/size)+','+Math.floor((z+dz*i/steps)/size))??[]){
      if(seen.has(t))continue;seen.add(t);const d=ray.intersectTriangle(tris[t][0],tris[t][1],tris[t][2],false,hit)?.distanceTo(ray.origin);
      if(d!==undefined&&d<L*.985&&!walled(r,L))blocked.push([tris[t][3],...[x,z,d,...hit.toArray(),distance(hit.x,hit.z,20).s].map(q=>+q.toFixed(1))]);
    }
  }
  console.log('시선',rays.length,'막힘',blocked.length);assert.equal(blocked.length,0,JSON.stringify(blocked.slice(0,6)));assert.ok(rays.length>60000);
});
test('물: 도로보다 낮고, 수면과 거의 겹치는 평평한 면이 없으며(깜빡임 방지), 벽 안으로 들어오지 않는다',()=>{
  let flat=0,low=Infinity;const u=new T.Vector3(),v=new T.Vector3(),water=main.root.getObjectByName('ag07-ridge-water');assert.ok(WATER<-.5&&water&&!water.material.transparent);
  each([...near,...far,...group('land')],(a,b,c,m)=>{if(Math.max(...[a,b,c].map(q=>Math.abs(q.y-WATER)))>.06)return;const q=u.subVectors(b,a).cross(v.subVectors(c,a));if(Math.abs(q.y)>.95*q.length()&&q.length()>1)flat++;});
  each([water],(a,b,c)=>{for(const p of [a,b,c]){const q=clear(p.x,p.z,6);if(q<1&&p.y>-.5)low=Math.min(low,q);}});
  console.log('물과 겹친 면',flat,'벽 안쪽 땅 위로 나온 물',low);assert.equal(flat,0);assert.equal(low,Infinity,'벽 안쪽에서는 물이 늘 땅 밑이다');
  let see=0;main.scene.traverse(o=>{if(o.isMesh&&o.material.transparent){see++;assert.ok(!o.material.depthWrite,o.name);}});assert.equal(see,1,'투명한 것은 물보라·빛줄기 한 장뿐');
});
test('물가에서만 벽이 난간 그림으로 바뀌고, 원래 방향 표지판은 제자리에 있다',()=>{
  let open=0;for(let i=0;i<n;i++)for(const side of [-1,1])if(openWall(track.cum[i],side))open++;assert.ok(open/n>.2&&open/n<.6,'난간 '+open/n);
  const signs=arrowPlaces(old.position,old.index),shown=main.root.getObjectByName('ag07-ridge-arrows');assert.ok(signs.length>=20,'표지 '+signs.length);assert.strictEqual(shown.geometry.attributes.position.array,old.position);
});
test('구역마다 가까운 모델·먼 모델, 95m 안에서는 바뀌지 않고 그림자·투명이 없다',()=>{
  assert.equal(lods.length,DISTRICTS);assert.ok(NEAR_MARGIN>=90);
  for(const m of [...near,...trim,...far])assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.map&&m.material===near[0].material,m.name);
  for(const [i,lod] of lods.entries()){
    const {center,radius}=near[i].geometry.boundingSphere,cam=new T.PerspectiveCamera(50,1.7,.1,2500),see=()=>{cam.updateMatrixWorld();lod.update(cam);return lod.levels.map(l=>l.object.visible);};
    cam.position.copy(center);see();cam.position.set(center.x+radius+NEAR_MARGIN-1,center.y,center.z);assert.deepEqual(see(),[true,false]);cam.position.x+=2;assert.deepEqual(see(),[false,true]);cam.position.x-=2;assert.deepEqual(see(),[false,true],'경계에서 깜빡이지 않는다');cam.position.x-=(radius+NEAR_MARGIN)*.03+1;assert.deepEqual(see(),[true,false]);
    assert.ok(tri(far[i])<tri(near[i])*.75,'먼 모델이 가볍다 '+i+' '+tri(far[i])+'/'+tri(near[i]));
  }
});
test('작은 장식만 한 번에 껐다 켤 수 있다',()=>{
  assert.ok(trim.length>=DISTRICTS-2);main.art.setTrim(false);assert.ok(trim.every(m=>!m.visible)&&near.every(m=>m.visible));main.art.setTrim(true);assert.ok(trim.every(m=>m.visible));
});
test('하늘은 맑은 파랑에 흰 구름이다',()=>{
  const a=skySheet();let white=0,blue=0,k0=0;for(let y=Math.round(SKY.height*.1);y<SKY.height*.45;y++)for(let x=0;x<SKY.width;x++){const k=4*(y*SKY.width+x);k0++;if(a[k]>225)white++;if(a[k+2]>a[k]+60)blue++;}
  assert.ok(white/k0>.04&&white/k0<.55&&blue/k0>.35,[white/k0,blue/k0].join());
});
test('파일이 없거나 깨졌거나 다른 코스면 원래 배경 그대로다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>new Response(bytes.subarray(0,90000)),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadRidgeModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,4);
  for(const r of [mount(null),...Object.entries(defs).filter(([id])=>id!=='ridge-park').map(([,d])=>mount(models,buildTrack(d)))]){assert.equal(r.root,undefined);assert.equal(r.scene.children.length,7);assert.equal(r.sun.intensity,.7);assert.equal(r.sea.material,r.before.water);}
});
test('드나들기를 반복해도 형상과 재질을 한 번씩만 정리하고 하늘·조명·땅·바다·벽을 돌려놓는다',()=>{
  for(let i=0;i<2;i++){
    const r=mount(),shapes=new Set(),mats=new Set();let g=0,m=0;assert.notEqual(r.sun.intensity,.7);assert.notEqual(r.dome.material.map,r.sky);assert.ok(r.grass.geometry.attributes.color&&r.wall.geometry.attributes.agSurfaceMetric);
    r.root.traverse(o=>{if(o.geometry){shapes.add(o.geometry);mats.add(o.material);}});mats.delete(r.root.getObjectByName('ag07-ridge-arrows').material);
    shapes.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));
    r.art.dispose();r.art.dispose();assert.deepEqual([g,m],[shapes.size,5]);assert.equal(r.root.parent,null);assert.equal(r.scenery.parent,r.scene);let back=0;r.scenery.traverse(o=>{if(o.isMesh)back++;});assert.equal(back,1);
    assert.deepEqual([r.sun.color.getHex(),r.sun.intensity,...r.sun.position.toArray(),r.fill.groundColor.getHex(),r.fill.intensity],[0x123456,.7,0,1,0,0x222222,.3]);
    assert.deepEqual([r.scene.fog.near,r.scene.fog.far,r.dome.material.map,r.sea.geometry,r.sea.material,r.sea.onBeforeRender],[155,1150,r.sky,r.before.sea,r.before.water,r.before.render]);
    assert.deepEqual([r.grass.material.color.getHex(),r.grass.material.vertexColors,r.grass.geometry.attributes.color,r.wall.material.color.getHex(),r.wall.material.onBeforeCompile,r.wall.geometry.attributes.agSurfaceMetric],[0x334455,false,undefined,0x556677,r.before.compile,undefined]);
  }
});
test('한 바퀴 5m 간격: 앞 화면 배경이 삼각형 42만·그리기 130회 이내(차·도로·미러 몫을 뺀 목표)',()=>{
  // 차 8대·도로·미러가 실제 화면에서 최대 약 30만·160회를 쓴다. 합계 한도는 사용자 결정 75만·280회(ag07-background-phase1 이 실제 화면으로 검사)
  let mt=0,mc=0,at=0,k0=0;const share=[0,0,0],eye=new T.Vector3();
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s),c=new T.PerspectiveCamera(71,16/9,.18,2500);let t=0,k=0;c.position.set(p.x,1.5,p.y);c.lookAt(p.x+Math.cos(p.heading),1.4,p.y+Math.sin(p.heading));c.updateMatrixWorld();eye.copy(c.position);
    const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)),add=(m,part)=>{if(F.intersectsObject(m)){t+=tri(m);k++;share[part]+=tri(m);}};
    group('distance').forEach(m=>add(m,2));for(const m of group('land')){const b=m.geometry.boundingSphere;add(m,b.center.distanceTo(eye)<b.radius+NEAR_MARGIN?0:1);}
    for(const l of lods){l.update(c);const i=l.levels.findIndex(x=>x.object.visible);meshes(l.levels[i].object).forEach(m=>add(m,i));}
    if(t>mt){mt=t;at=s;}mc=Math.max(mc,k);k0++;
  }
  const sum=share.reduce((a,b)=>a+b);console.log('배경 최대 삼각형',mt,'@'+at+'m','평균',Math.round(sum/k0),'그리기 최대',mc,'배분 도로 옆/중간/먼 배경',share.map(x=>Math.round(x/sum*100)+'%').join(' '));
  assert.ok(mt<=420000&&mc<=130);
});
