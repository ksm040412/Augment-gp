// 루멘 시티 밤 도시 배경: 파일 규격, 배치 안전, 시선, 가까움·멂 전환, 장식 끄기, 실패 처리, 정리, 한 바퀴 예산 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {SOURCE,DISTRICT_KEEP,corridor} from '../js/render/3d/ag07-lumen-city-land.js';
import {DISTRICTS,NEAR_MARGIN,FENCE,installLumenCity,loadLumenModels,readLumenModels} from '../js/render/3d/ag07-lumen-city.js';
import {MODELS,FENCES,SITES,FAR} from '../js/render/3d/ag07-lumen-city-sites.js';
import {lumenSightRays,lightMarks} from '../tools/lumen-models/sight.mjs';
import {HOT} from '../tools/lumen-models/plan.mjs';
const FILE='art/ag07/lumen-city-models.glb',url=p=>new URL('../'+p,import.meta.url),defs=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(defs['lumen-city']);
const glb=async p=>{const b=readFileSync(url(p));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const bytes=readFileSync(url(FILE)),models=readLumenModels(await glb(FILE)),backdrop=await glb('art/ag07/courses/lumen-city.glb');
let source;backdrop.traverse(o=>{if(o.isMesh)source=o;});
const mount=(m=models,t=track)=>{const scene=new T.Scene(),scenery=backdrop.clone(),sun=new T.DirectionalLight(0x123456,.7),fill=new T.HemisphereLight(0x111111,0x222222,.3);scene.add(scenery,sun,fill);const art=installLumenCity({scene,track:t,scenery,models:m});scene.updateMatrixWorld(true);return {scene,scenery,art,sun,fill,root:scene.getObjectByName('ag07-lumen-city')};};
const main=mount(),lods=main.root.children.filter(o=>o.isLOD),group=n=>main.root.getObjectByName('ag07-lumen-'+n).children,meshes=o=>o.isMesh?[o]:o.children;
const close=lods.map(l=>meshes(l.levels[0].object)),near=close.map(m=>m[0]),trim=close.flatMap(m=>m.slice(1)),far=lods.map(l=>l.levels[1].object),all=[...near,...trim,...far],tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3;
const each=(list,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of list){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<(ix??p).count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix?ix.getX(i+k):i+k));fn(...v,m);}}};
const distance=corridor(track),clear=(x,z,limit)=>distance(x,z,limit).clear;
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]],name=r=>MODELS[r[0]][0];

test('GLB: 4MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  assert.ok(statSync(url(FILE)).size<=4e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.extensionsRequired??[],['KHR_mesh_quantization']);
  for(const [a,b,small] of MODELS){assert.ok(models[a].near.length,a);if(b)assert.ok(models[a].far.length,b);else assert.ok(small||/^(river[abc]|skyline.)$/.test(a),a);}
  assert.throws(()=>readLumenModels(new T.Group()),/Missing Lumen City model/);
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/lumen-models/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
const at=SITES.map(r=>distance(r[2],r[3],400).s);
test('다섯 구간마다 대표물이 있고, 안 쓰는 모델이 없다',()=>{
  const has=(a,b)=>new Set(SITES.filter((r,i)=>a<b?at[i]>=a&&at[i]<b:at[i]>=a||at[i]<b).map(name));
  for(const [a,b,names] of [[2800,400,['stand','bigscreen','clocktower','towera','blocka','pit']],[400,900,['stalla','stallb','foodyard','string','scooters','lampwarm']],[900,1500,['quayseat','riverlamp','blockc']],[1500,2000,['cherrya','cherryb','cherryc','pond','teahouse','pavilion','stonelamp','petals']],[2000,2800,['viaduct','viaspan','traincar','trainhead','parking','subway','busstop','station']]]){
    const h=has(a,b);for(const n of names)assert.ok(h.has(n),a+'~'+b+' '+n);
  }
  const every=new Set(SITES.map(name));for(const n of ['bridge','ferry','rowboat'])assert.ok(every.has(n),n);
  const used=new Set([...SITES,...FAR].map(name));for(const [n] of MODELS)assert.ok(used.has(n),'안 쓰는 모델 '+n);
});
test('노란·청록 불빛은 제동 예고와 출구 표시에서 떨어져 있다',()=>{
  const {position,color}=source.geometry.attributes,marks=lightMarks({position:position.array,index:source.geometry.index.array,color},distance);
  assert.ok(marks.some(m=>m.kind==='amber')&&marks.some(m=>m.kind==='cyan'));let min=99,n=0;
  SITES.forEach((r,i)=>{
    if(!HOT.test(name(r)))return;const reach=/^(quayseat|riverlamp)$/.test(name(r))?22:30,gap=(a,b)=>{const d=Math.abs(a-b);return Math.min(d,track.length-d);};
    if(!marks.some(m=>gap(m.s,at[i])<reach-2))return;n++;const c=Math.cos(r[5]),s=Math.sin(r[5]);
    for(const p of models[name(r)].near)for(let j=0;j<p.pos.length;j+=3)min=Math.min(min,distance(r[2]+(s*p.pos[j]+c*p.pos[j+2])*r[6],r[3]+(-c*p.pos[j]+s*p.pos[j+2])*r[6],30).clear);
  });
  console.log('표지',marks.length,'곳, 근처의 더운 불빛',n,'개, 벽에서 최소',min.toFixed(1)+'m');assert.ok(min>=6.9);
});
test('새 모델이 도로·벽 안으로 들어오지 않는다(고가 철도는 차 위 6m 이상)',()=>{
  let where='',min=Infinity,bridge=Infinity;
  each(all,(a,b,c,m)=>{
    const X0=(a.x+b.x+c.x)/3,Z0=(a.z+b.z+c.z)/3,R=Math.max(...[a,b,c].map(q=>Math.hypot(q.x-X0,q.z-Z0)));if(clear(X0,Z0,R+3)>R+1)return;   // 벽에서 먼 삼각형
    for(const [x,y,z] of GRID){
    const h=a.y*x+b.y*y+c.y*z,X=a.x*x+b.x*y+c.x*z,Z=a.z*x+b.z*y+c.z*z,q=distance(X,Z,6);
    if(q.clear>1)continue;
    if(h>6&&SITES.some(r=>/^(via|train)/.test(name(r))&&Math.hypot(r[2]-X,r[3]-Z)<12)){bridge=Math.min(bridge,h);continue;}
    if(q.clear<min){min=q.clear;where=[m.name,q.s.toFixed(0),h.toFixed(2)].join(' ');}
    assert.ok(q.clear>.1,`${m.name} s=${q.s.toFixed(0)} h=${h.toFixed(2)} 벽 ${q.clear.toFixed(2)}m`);
  }});
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',where,'· 고가 철도 최저',bridge.toFixed(1)+'m');assert.ok(bridge<20,'고가 철도가 도로 위에 있다');
});
test('T-Cam·콕핏에서 앞 도로 150m, 공식 거리판, 방향 표지판을 가리지 않는다',()=>{
  // 광선 7만 개: 8m 칸에 나눠 담은 삼각형만 비교한다
  const size=8,grid=new Map(),tris=[],v=()=>new T.Vector3();
  const top=6;assert.ok(Math.max(...lumenSightRays(track,{position:source.geometry.attributes.position.array,index:source.geometry.index.array,color:source.geometry.attributes.color}).map(r=>Math.max(r[1],r[1]+r[4])))<top);
  each(all,(a,b,c,m)=>{if(Math.min(a.y,b.y,c.y)>top||clear((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3,95)>90)return;const n=tris.push([a.clone(),b.clone(),c.clone(),m.name])-1;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
  const {position,color}=source.geometry.attributes,src={position:position.array,index:source.geometry.index.array,color};
  const rays=lumenSightRays(track,src),ray=new T.Ray(),hit=v(),blocked=[];
  // 가는 길 어디서든 원래 벽(높이 1m)에 막히는 시선은 전에도 안 보였으므로 새 모델이 가린 것이 아니다
  const walled=([x,y,z,dx,dy,dz],L)=>{for(let q=0;q<L*.985;q+=.25)if(y+dy*q/L<WALL.height&&Math.abs(clear(x+dx*q/L,z+dz*q/L,2)+WALL.thickness/2)<.3)return true;return false;};
  for(const r of rays){
    const [x,y,z,dx,dy,dz]=r;
    const L=Math.hypot(dx,dy,dz);ray.origin.set(x,y,z);ray.direction.set(dx/L,dy/L,dz/L);const seen=new Set(),n=Math.ceil(L/2);
    for(let i=0;i<=n;i++)for(const t of grid.get(Math.floor((x+dx*i/n)/size)+','+Math.floor((z+dz*i/n)/size))??[]){
      if(seen.has(t))continue;seen.add(t);const d=ray.intersectTriangle(tris[t][0],tris[t][1],tris[t][2],false,hit)?.distanceTo(ray.origin);if(d!==undefined&&d<L*.985&&!walled(r,L))blocked.push([tris[t][3],...[x,z,d,...hit.toArray(),distance(hit.x,hit.z,20).s].map(q=>+q.toFixed(1))]);
    }
  }
  assert.equal(blocked.length,0,JSON.stringify(blocked.slice(0,5)));assert.ok(rays.length>60000);
});
test('구역마다 가까운 모델·먼 모델, 150m 안에서는 바뀌지 않고 그림자·투명이 없다',()=>{
  assert.equal(lods.length,DISTRICTS+2);   // 강 두 구역 포함
  assert.ok(NEAR_MARGIN>=90);
  for(const m of [...all,...group('distance'),...group('yard')])assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.transparent,m.name);
  for(const [i,lod] of lods.entries()){
    for(const m of [...close[i],far[i]])assert.strictEqual(m.material,near[0].material);
    const {center,radius}=near[i].geometry.boundingSphere,cam=new T.PerspectiveCamera(50,1.7,.1,2500),see=()=>{cam.updateMatrixWorld();lod.update(cam);return lod.levels.map(l=>l.object.visible);};
    cam.position.set(center.x+radius+NEAR_MARGIN-1,center.y,center.z);assert.deepEqual(see(),[true,false]);
    cam.position.x+=2;assert.deepEqual(see(),[false,true]);
    assert.ok(tri(far[i])<tri(near[i])*.6,'먼 모델이 가볍다 '+i);
  }
});
test('작은 장식만 한 번에 껐다 켤 수 있다',()=>{
  assert.ok(trim.length>=DISTRICTS-2);main.art.setTrim(false);assert.ok(trim.every(m=>!m.visible)&&near.every(m=>m.visible));assert.equal(main.art.stats().trim,false);
  main.art.setTrim(true);assert.ok(trim.every(m=>m.visible));
});
test('난간은 벽 바로 뒤이고, 제동 예고·출구 표시 앞에서는 끊긴다. 옛 탑은 남길 부분만 남는다',()=>{
  assert.ok(FENCE.gap>0&&FENCE.gap<.6&&FENCES.length>=8);
  const {position,color}=source.geometry.attributes,marks=lightMarks({position:position.array,index:source.geometry.index.array,color},distance);
  for(const [a,b,side] of FENCES)for(let k=a;k<=b;k++){const i=k%track.count;
    for(const m of marks){const dx=m.x-track.xs[i],dz=m.z-track.ys[i];if(Math.hypot(dx,dz)<26&&(-track.ty[i]*dx+track.tx[i]*dz)*side>0)assert.ok(Math.abs(track.tx[i]*dx+track.ty[i]*dz)>9,'난간이 표지와 겹침 '+Math.round(track.cum[i]));}}
  assert.ok(DISTRICT_KEEP.length>0&&DISTRICT_KEEP.every(([,a,b])=>b>a));
});
test('출발 문·가로등·제동 예고·출구 표시·화살표는 옛 그림의 삼각형 그대로다',()=>{
  const signs=main.scenery.getObjectByName('ag07-lumen-signs')??main.scene.getObjectByName('ag07-lumen-signs'),ix=signs.geometry.index.array;
  assert.deepEqual([...ix],[...source.geometry.index.array.slice(SOURCE.kept*3)]);assert.strictEqual(signs.material,source.material);
});
test('파일이 없거나 깨졌거나 다른 코스면 원래 배경 그대로다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>new Response(bytes.subarray(0,90000)),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadLumenModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,4);
  for(const r of [mount(null),...Object.entries(defs).filter(([id])=>id!=='lumen-city').map(([,d])=>mount(models,buildTrack(d)))]){assert.equal(r.root,undefined);assert.equal(r.scene.children.length,3);assert.equal(r.sun.intensity,.7);}
});
test('드나들기를 반복해도 형상과 재질을 한 번씩만 정리하고 원래 배경·조명을 돌려놓는다',()=>{
  for(let i=0;i<2;i++){
    const {scene,scenery,art,root,sun,fill}=mount(),shapes=new Set(),mats=new Set();let g=0,m=0;assert.notEqual(sun.intensity,.7);
    root.traverse(o=>{if(o.geometry){shapes.add(o.geometry);mats.add(o.material);}});
    shapes.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));
    art.dispose();art.dispose();assert.deepEqual([g,m],[shapes.size,3]);assert.deepEqual(scene.children,[scenery,sun,fill]);
    assert.deepEqual([sun.color.getHex(),sun.intensity,fill.groundColor.getHex(),fill.intensity],[0x123456,.7,0x222222,.3]);let back=0;scenery.traverse(o=>{if(o.isMesh)back++;});assert.equal(back,1);
  }
});
test('한 바퀴 5m 간격: 앞 화면 배경이 삼각형 42만·그리기 130회 이내(차·도로·미러 몫을 뺀 목표)',()=>{
  // 차 8대·도로·미러는 변경 전 실제 화면에서 최대 약 26만·138회. 합계 한도 68만·270회
  let mt=0,mc=0,at=0,n=0;const share=[0,0,0];
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s),c=new T.PerspectiveCamera(66,16/9,.18,2500);let t=0,k=0;
    c.position.set(p.x,1.6,p.y);c.lookAt(p.x+Math.cos(p.heading),1.5,p.y+Math.sin(p.heading));c.updateMatrixWorld();
    const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)),add=(m,part)=>{if(F.intersectsObject(m)){t+=tri(m);k++;share[part]+=tri(m);}};
    group('distance').forEach(m=>add(m,2));group('yard').forEach(m=>add(m,0));for(const l of lods){l.update(c);const i=l.levels.findIndex(x=>x.object.visible);meshes(l.levels[i].object).forEach(m=>add(m,i));}
    if(t>mt){mt=t;at=s;}mc=Math.max(mc,k);n++;
  }
  const sum=share.reduce((a,b)=>a+b);console.log('배경 최대 삼각형',mt,'@'+at+'m','평균',Math.round(sum/n),'그리기 최대',mc,'배분 도로 옆/중간/먼 배경',share.map(x=>Math.round(x/sum*100)+'%').join(' '));
  assert.ok(mt<=420000&&mc<=130);
});
