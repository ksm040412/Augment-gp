// 솔트 런 소금 평원 배경: 파일 규격, 배치 안전, 시선, 가까움·멂 전환, 장식 끄기, 실패 처리, 정리, 한 바퀴 예산 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {corridor} from '../js/render/3d/ag07-copper-works-land.js';
import {SOURCE,ZONES,plainHeight,shoulderTone} from '../js/render/3d/ag07-salt-run-land.js';
import {SHEET,SKY,crackSheet,skySheet} from '../js/render/3d/ag07-salt-run-paint.js';
import {DISTRICTS,NEAR_MARGIN,FENCE,installSaltRun,loadSaltModels,readSaltModels} from '../js/render/3d/ag07-salt-run.js';
import {MODELS,FENCES,SITES} from '../js/render/3d/ag07-salt-run-sites.js';
import {saltSightRays} from '../tools/salt-models/sight.mjs';
const FILE='art/ag07/salt-run-models.glb',url=p=>new URL('../'+p,import.meta.url),defs=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(defs['salt-run']);
const glb=async p=>{const b=readFileSync(url(p));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const bytes=readFileSync(url(FILE)),models=readSaltModels(await glb(FILE)),backdrop=await glb('art/ag07/courses/salt-run.glb');
let source;backdrop.traverse(o=>{if(o.isMesh)source=o;});
const flat=(name,count)=>{const g=new T.BufferGeometry(),m=new T.Mesh(g,new T.MeshStandardMaterial({color:0x445566,map:new T.Texture()}));g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3));m.name=name;return m;};
const mount=(m=models,t=track)=>{
  const scene=new T.Scene(),scenery=backdrop.clone(),sun=new T.DirectionalLight(0x123456,.7),fill=new T.HemisphereLight(0x111111,0x222222,.3),grass=flat('grass',track.count*4),sea=flat('sea',4),dome=flat('ag07-cloud-dome',4);
  scene.fog=new T.Fog(0xffffff,155,1150);scene.add(scenery,sun,fill,grass,sea,dome);
  const look=()=>[sun.color.getHex(),sun.intensity,...sun.position.toArray(),fill.groundColor.getHex(),fill.intensity,scene.fog.near,scene.fog.far,...[grass,sea,dome].flatMap(o=>[o.material.color.getHex(),o.material.map.uuid,o.material.vertexColors,o.geometry.getAttribute('color')===undefined])],before=look();
  const art=installSaltRun({scene,track:t,scenery,models:m});scene.updateMatrixWorld(true);return {scene,scenery,art,look,before,root:scene.getObjectByName('ag07-salt-run')};};
const main=mount(),plain=main.root.getObjectByName('ag07-salt-plain'),lods=main.root.children.filter(o=>o.isLOD),group=n=>main.root.getObjectByName('ag07-salt-'+n).children,meshes=o=>o.isMesh?[o]:o.children;
const close=lods.map(l=>meshes(l.levels[0].object)),near=close.map(m=>m[0]),trim=close.flatMap(m=>m.slice(1)),far=lods.map(l=>l.levels[1].object),all=[...near,...trim,...far],tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3;
const each=(list,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of list){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<(ix??p).count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix?ix.getX(i+k):i+k));fn(...v,m);}}};
const distance=corridor(track),clear=(x,z,limit)=>distance(x,z,limit).clear;
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]],name=r=>MODELS[r[0]][0];

test('GLB: 4MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  assert.ok(statSync(url(FILE)).size<=4e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.extensionsRequired??[],['KHR_mesh_quantization']);
  for(const [a,b,small] of MODELS){assert.ok(models[a].near.length,a);if(b)assert.ok(models[a].far.length,b);else assert.ok(small||/^range[abc]$/.test(a),a);}
  assert.throws(()=>readSaltModels(new T.Group()),/Missing Salt Run model/);
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/salt-models/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
test('다섯 구간마다 대표물이 있고, 도로 옆 25m 안이 비지 않으며 간격이 고르지 않다',()=>{
  const inside=(s,a,b)=>a<b?s>=a&&s<b:s>=a||s<b,has=(a,b)=>new Set(SITES.filter(r=>inside(r[1],a,b)).map(name));
  const need={camp:['garage','stand','timing','camper','silver','flag','speedboard'],record:['watchtower','dista','distb','windsock','picket'],brine:['pool','poolb','crystala','crystalb','pier'],works:['pile','conveyor','dumper','pondsa','pondsb','saltmill','windpump','pole','telescope','works'],train:['oldloco','oldbox','oldhopper','oldtank','oldflat','islanda','islandb','ministand','shruba']};
  for(const [zone,a,b] of ZONES){const h=has(a,b);for(const n of need[zone])assert.ok(h.has(n),zone+' '+n);}
  assert.equal(SITES.filter(r=>name(r)==='telescope').length,1);
  // 벽(1m)보다 높이 솟아 실제로 보이는 것만 센다
  const top=Object.fromEntries(MODELS.map(([n])=>[n,Math.max(...models[n].near.map(p=>{let h=0;for(let i=1;i<p.pos.length;i+=3)h=Math.max(h,p.pos[i]);return h;}))]));
  // 코너 안쪽은 앞차와 정점이 보이도록 일부러 비운다. 직선과 코너 바깥쪽만 잰다
  const INNER=[[542,988,1],[2084,2326,1],[2340,2400,-1],[2410,2554,1]];
  const out=[];for(const side of [-1,1]){
    const at=SITES.filter(r=>r[2]*side>0&&Math.abs(r[2])<16.2+25&&r[3]+top[name(r)]*r[5]>1.25).map(r=>r[1]).sort((a,b)=>a-b),all=at.map((s,i)=>[s,(at[i+1]??at[0]+track.length)-s]),gaps=all.filter(([s,g])=>!INNER.some(([a,b,k])=>k===side&&s<b&&s+g>a)).map(x=>x[1]),mean=gaps.reduce((a,b)=>a+b)/gaps.length,dev=Math.sqrt(gaps.reduce((a,g)=>a+(g-mean)**2,0)/gaps.length);
    out.push([at.length,mean.toFixed(1),Math.max(...gaps).toFixed(1)]);assert.ok(Math.max(...gaps)<=28,'빈 간격 '+Math.max(...gaps));assert.ok(dev>mean*.4,'간격이 너무 고르다');
  }
  console.log('도로 옆 25m 안 [개수, 평균 간격, 최대 간격] 왼쪽·오른쪽',JSON.stringify(out));
});
test('갓길: 도로 쪽은 어두운 모래, 벽 쪽은 흰 소금. 먼 평원은 낮게 시작해 천천히 오른다',()=>{
  const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
  for(let i=0;i<track.count;i+=7)for(const side of [-1,1]){const road=lum(shoulderTone(track,i,side,false)),wall=lum(shoulderTone(track,i,side,true));assert.ok(road<.5&&wall>road*1.7,`${i} ${road.toFixed(2)} ${wall.toFixed(2)}`);}
  assert.ok(plainHeight(track,0,120)<-.6);const h=d=>plainHeight(track,0,250+d);assert.ok(h(60)<-.6&&h(400)>4&&h(1000)<34);
  const a=crackSheet(),n=SHEET.size;let dark=0;for(let i=0;i<n*n;i++)if(a[i*4]<205)dark++;assert.ok(dark/n/n>.02&&dark/n/n<.2,'균열 비율 '+dark/n/n);
  for(let i=0;i<n;i+=5)for(const [p,q] of [[i*n,i*n+n-1],[i,(n-1)*n+i]])assert.ok(Math.abs(a[p*4]-a[q*4])<60||i%n<30,'이음매 '+i);
});
test('새 모델이 도로·벽 안으로 들어오지 않는다',()=>{
  let where='',min=Infinity;
  each(all,(a,b,c,m)=>{
    const X0=(a.x+b.x+c.x)/3,Z0=(a.z+b.z+c.z)/3,R=Math.max(...[a,b,c].map(q=>Math.hypot(q.x-X0,q.z-Z0)));if(clear(X0,Z0,R+3)>R+1)return;   // 벽에서 먼 삼각형
    for(const [x,y,z] of GRID){
    const h=a.y*x+b.y*y+c.y*z,X=a.x*x+b.x*y+c.x*z,Z=a.z*x+b.z*y+c.z*z,q=distance(X,Z,6);
    if(q.clear>1)continue;
    if(q.clear<min){min=q.clear;where=[m.name,q.s.toFixed(0),h.toFixed(2)].join(' ');}
    assert.ok(q.clear>.1,`${m.name} s=${q.s.toFixed(0)} h=${h.toFixed(2)} 벽 ${q.clear.toFixed(2)}m`);
  }});
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',where);
});
test('T-Cam·콕핏에서 앞 도로 150m, 공식 거리판을 가리지 않는다',()=>{
  // 광선 7만 개: 8m 칸에 나눠 담은 삼각형만 비교한다
  const rays=saltSightRays(track),size=8,grid=new Map(),tris=[],v=()=>new T.Vector3();
  const top=4;assert.ok(rays.reduce((a,r)=>Math.max(a,r[1],r[1]+r[4]),0)<top);
  each(all,(a,b,c,m)=>{if(Math.min(a.y,b.y,c.y)>top||clear((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3,95)>90)return;const n=tris.push([a.clone(),b.clone(),c.clone(),m.name])-1;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
  const ray=new T.Ray(),hit=v(),blocked=[];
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
test('구역마다 가까운 모델·먼 모델, 95m 안에서는 바뀌지 않고 그림자·투명이 없다',()=>{
  assert.equal(lods.length,DISTRICTS);assert.ok(NEAR_MARGIN>=90);
  for(const m of [...all,...group('distance')])assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.transparent,m.name);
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
test('울타리는 벽 바로 뒤, 코너 안쪽은 비운다. 하늘은 파랑에 흰 구름이다',()=>{
  assert.ok(FENCE.gap>0&&FENCE.gap<.6&&FENCES.length>=6);
  for(const [a,b,side] of FENCES)for(let k=a;k<=b;k++)assert.ok(track.curvature[k%track.count]*side<.0046,'코너 안쪽 '+k);
  const a=skySheet();let white=0,blue=0,n=0;for(let y=Math.round(SKY.height*.1);y<SKY.height*.45;y++)for(let x=0;x<SKY.width;x++){const k=4*(y*SKY.width+x);n++;if(a[k]>225)white++;if(a[k+2]>a[k]+60)blue++;}
  assert.ok(white/n>.04&&white/n<.45&&blue/n>.35,[white/n,blue/n].join());
});
test('파일이 없거나 깨졌거나 다른 코스면 원래 배경 그대로다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>new Response(bytes.subarray(0,90000)),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadSaltModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,4);
  for(const r of [mount(null),...Object.entries(defs).filter(([id])=>id!=='salt-run').map(([,d])=>mount(models,buildTrack(d)))]){assert.equal(r.root,undefined);assert.equal(r.scene.children.length,6);assert.deepEqual(r.look(),r.before);}
});
test('드나들기를 반복해도 형상과 재질을 한 번씩만 정리하고 원래 배경·조명을 돌려놓는다',()=>{
  for(let i=0;i<2;i++){
    const {scene,scenery,art,root,look,before}=mount(),shapes=new Set(),mats=new Set();let g=0,m=0;assert.notDeepEqual(look(),before);
    root.traverse(o=>{if(o.geometry){shapes.add(o.geometry);mats.add(o.material);}});
    shapes.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));
    art.dispose();art.dispose();assert.deepEqual([g,m],[shapes.size,2]);assert.equal(scene.children.length,6);assert.deepEqual(look(),before);
    let back=0;scenery.traverse(o=>{if(o.isMesh)back++;});assert.equal(back,1);
  }
});
test('한 바퀴 5m 간격: 앞 화면 배경이 삼각형 42만·그리기 130회 이내(차·도로·미러 몫을 뺀 목표)',()=>{
  // 차 8대·도로·미러는 변경 전 실제 화면에서 최대 약 25.6만·139회. 합계 목표 68만·270회
  let mt=0,mc=0,at=0,n=0;const share=[0,0,0];
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s),c=new T.PerspectiveCamera(66,16/9,.18,2500);let t=0,k=0;
    c.position.set(p.x,1.6,p.y);c.lookAt(p.x+Math.cos(p.heading),1.5,p.y+Math.sin(p.heading));c.updateMatrixWorld();
    const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)),add=(m,part)=>{if(F.intersectsObject(m)){t+=tri(m);k++;share[part]+=tri(m);}};
    for(const m of [...group('distance'),plain])add(m,2);for(const l of lods){l.update(c);const i=l.levels.findIndex(x=>x.object.visible);meshes(l.levels[i].object).forEach(m=>add(m,i));}
    if(t>mt){mt=t;at=s;}mc=Math.max(mc,k);n++;
  }
  const sum=share.reduce((a,b)=>a+b);console.log('배경 최대 삼각형',mt,'@'+at+'m','평균',Math.round(sum/n),'그리기 최대',mc,'배분 도로 옆/중간/먼 배경',share.map(x=>Math.round(x/sum*100)+'%').join(' '));
  assert.ok(mt<=420000&&mc<=130);
});
