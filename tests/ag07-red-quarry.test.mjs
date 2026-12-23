// 레드 쿼리 채석장 배경: 파일 규격, 배치 안전, 시선, 가까움·멂 전환, 장식 끄기, 실패 처리, 정리, 한 바퀴 예산 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {AG07_BRAKING_PLAN} from '../js/render/3d/ag07-board-plan.js';
import {GROUND,RIVER,VERGE,corridor,heightAt,riverAt} from '../js/render/3d/ag07-red-quarry-land.js';
import {QUARRY_LOOK,SKY,skySheet} from '../js/render/3d/ag07-red-quarry-paint.js';
import {DISTRICTS,NEAR_MARGIN,installRedQuarry,loadQuarryModels,readQuarryModels} from '../js/render/3d/ag07-red-quarry.js';
import {MODELS,SITES} from '../js/render/3d/ag07-red-quarry-sites.js';
import {quarrySightRays} from '../tools/red-quarry-models/sight.mjs';
const FILE='art/ag07/red-quarry-models.glb',url=p=>new URL('../'+p,import.meta.url),defs=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(defs['red-quarry']);
const glb=async p=>{const b=readFileSync(url(p));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const bytes=readFileSync(url(FILE)),models=readQuarryModels(await glb(FILE)),backdrop=await glb('art/ag07/courses/red-quarry.glb');
let source;backdrop.traverse(o=>{if(o.isMesh)source=o;});
const mount=(m=models,t=track)=>{const scene=new T.Scene(),scenery=backdrop.clone(),sun=new T.DirectionalLight(0x123456,.7),fill=new T.HemisphereLight(0x111111,0x222222,.3);scene.add(scenery,sun,fill);const art=installRedQuarry({scene,track:t,scenery,models:m});scene.updateMatrixWorld(true);return {scene,scenery,art,sun,fill,root:scene.getObjectByName('ag07-red-quarry')};};
const main=mount(),lods=main.root.children.filter(o=>o.isLOD),group=n=>main.root.getObjectByName('ag07-quarry-'+n).children,meshes=o=>o.isMesh?[o]:o.children;
const close=lods.map(l=>meshes(l.levels[0].object)),near=close.map(m=>m[0]),trim=close.flatMap(m=>m.slice(1)),far=lods.map(l=>l.levels[1].object),all=[...near,...trim,...far],tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3;
const each=(list,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of list){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<(ix??p).count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix?ix.getX(i+k):i+k));fn(...v,m);}}};
const distance=corridor(track),clear=(x,z,limit)=>distance(x,z,limit).clear;
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]],name=r=>MODELS[r[0]][0];

test('GLB: 4MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  assert.ok(statSync(url(FILE)).size<=4e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.extensionsRequired??[],['KHR_mesh_quantization']);
  for(const [a,b,small] of MODELS){assert.ok(models[a].near.length,a);if(b)assert.ok(models[a].far.length,b);else assert.ok(small||/^(range|mesac)/.test(a),a);}
  assert.throws(()=>readQuarryModels(new T.Group()),/Missing Red Quarry model/);
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/red-quarry-models/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
test('여섯 구간마다 대표물이 있고, 1720~2300m 를 포함해 양옆에 30m 넘는 빈 곳이 없다',()=>{
  const has=(a,b)=>new Set(SITES.filter(r=>a<b?r[1]>=a&&r[1]<b:r[1]>=a||r[1]<b).map(name));
  for(const [a,b,names] of [[2500,230,['stand','pit','office','workshop','watertower','hauler','pickupw']],[230,800,['bencha','benchb','benchc','diggerdig','blockpile','scaffold','blast']],[800,1150,['conveyorbridge','conveyor','conveyorup','crusher','silos','heapc']],[1150,1700,['cliffa','cliffb','cliffc','cliffd','woodbridge','cactusa','busha']],[1700,2300,['arch','spirea','spireb','lookout','juniper']],[2300,2500,['showpad','hauler','shovel','dozer','digger']]]){
    const h=has(a,b);for(const n of names)assert.ok(h.has(n),a+'~'+b+' '+n);
  }
  assert.ok(!MODELS.some(([n])=>/chimney|brick|pipe/.test(n)),'코퍼 웍스와 겹치는 소재 없음');
  const half=n=>Math.max(...models[n].near.map(p=>{let u=0;for(let i=0;i<p.pos.length;i+=3)u=Math.max(u,Math.abs(p.pos[i]));return u;})),wide=Object.fromEntries(MODELS.map(([n])=>[n,half(n)]));
  const big=SITES.filter(r=>!MODELS[r[0]][2]&&!/^(busha|bushb|agavea|pear|rockb)$/.test(name(r))).map(r=>[r[1]-wide[name(r)]*r[5],r[1]+wide[name(r)]*r[5]]).sort((a,b)=>a[0]-b[0]);
  let gap=0,end=big.at(-1)[1]-track.length;for(const [a,b] of big){gap=Math.max(gap,a-end);end=Math.max(end,b);}
  console.log('빈 간격 최대',gap.toFixed(1)+'m');assert.ok(gap<=30);
  // 같은 절벽이 같은 줄에서 바로 이어지지 않는다
  const rowOf=side=>SITES.filter(r=>/^(cliff|bench)/.test(name(r))&&r[2]*side>0&&Math.abs(r[2])<34);
  for(const side of [-1,1])rowOf(side).forEach((r,i,a)=>{const q=a[i+1];if(q&&q[1]-r[1]<wide[name(r)]*1.6)assert.notEqual(name(q),name(r),r[1]+'m');});
});
test('돌 아치: 기둥은 벽 바깥, 도로 위 15m 이상, 제동 구간과 코너 정점 앞이 아니다',()=>{
  const row=SITES.find(r=>name(r)==='arch'),s=row[1];assert.ok(s>1700&&s<2300);
  let low=Infinity,leg=Infinity;for(const p of models.arch.near)for(let i=0;i<p.pos.length;i+=3){const h=p.pos[i+1],v=Math.abs(p.pos[i+2]);if(v<7.6)low=Math.min(low,h);if(h<3)leg=Math.min(leg,v);}
  const k=Math.round(s/2),wall=track.hw[k]+track.grass+WALL.thickness;console.log('아치 아래 높이',low.toFixed(1)+'m','기둥 안쪽',leg.toFixed(1)+'m','벽 바깥면',wall.toFixed(1)+'m');
  assert.ok(low>=15&&leg>wall+1);
  for(const n of ['arch','conveyorbridge','woodbridge']){
    const at=SITES.find(r=>name(r)===n)[1];
    for(const z of AG07_BRAKING_PLAN['red-quarry'].zones)assert.ok(!(at>z.s-165&&at<z.s+20),n+' 제동 구간 '+z.corner);
    let c=0;for(let d=0;d<60;d+=2)c=Math.max(c,Math.abs(track.curvature[Math.round((at+d)/track.length*track.count)%track.count]));assert.ok(c<.006,n+' 바로 뒤 코너 '+c);
  }
});
test('지형은 벽 둘레에서 평평하고, 강은 도로에서 떨어진 협곡 안에 있다',()=>{
  for(let k=0;k<track.count;k+=3)for(const side of [-1,1]){const o=side*(track.hw[k]+track.grass+WALL.thickness+.3),x=track.xs[k]-track.ty[k]*o,z=track.ys[k]+track.tx[k]*o,h=heightAt(x,z,distance(x,z,60));assert.ok(Math.abs(h-GROUND.y)<.02,'벽 옆 '+track.cum[k]);}
  for(const [x,z,level,half] of RIVER){assert.ok(clear(x,z,300)>half+18,x+','+z);assert.ok(heightAt(x,z,distance(x,z,260))<level,'물 아래 땅 '+x+','+z);assert.ok(riverAt(x,z).d<1);}
});
test('도로 옆 땅은 연석보다 훨씬 밝고 덜 붉다. 연석·땅·하늘·먼 산 색이 갈린다',()=>{
  const rgb=h=>[h>>16&255,h>>8&255,h&255],curb=rgb(parseInt(QUARRY_LOOK.curbRed.slice(1),16)),sat=c=>(c[0]-(c[1]+c[2])/2)/c[0];
  for(const k of ['edge','sand','trap','dry']){const c=rgb(VERGE[k]);assert.ok(sat(c)<.42&&sat(curb)>.85,k);assert.ok(Math.hypot(...c.map((v,i)=>v-curb[i]))>150,k);}
  assert.ok(QUARRY_LOOK.sky.startsWith('#3f97'));
});
test('새 모델이 도로·벽 안으로 들어오지 않는다(도로 위 아치·다리는 차 위 6m 이상)',()=>{
  let where='',min=Infinity,bridge=Infinity;
  each(all,(a,b,c,m)=>{
    const X0=(a.x+b.x+c.x)/3,Z0=(a.z+b.z+c.z)/3,R=Math.max(...[a,b,c].map(q=>Math.hypot(q.x-X0,q.z-Z0)));if(clear(X0,Z0,R+3)>R+1)return;   // 벽에서 먼 삼각형
    for(const [x,y,z] of GRID){
    const h=a.y*x+b.y*y+c.y*z,X=a.x*x+b.x*y+c.x*z,Z=a.z*x+b.z*y+c.z*z,q=distance(X,Z,6);
    if(q.clear>1)continue;
    if(h>6&&SITES.some(r=>/^(arch|conveyorbridge|woodbridge)$/.test(name(r))&&Math.abs(r[1]-q.s)<12)){bridge=Math.min(bridge,h);continue;}
    if(q.clear<min){min=q.clear;where=[m.name,q.s.toFixed(0),h.toFixed(2)].join(' ');}
    assert.ok(q.clear>.1,`${m.name} s=${q.s.toFixed(0)} h=${h.toFixed(2)} 벽 ${q.clear.toFixed(2)}m`);
  }});
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',where,'· 도로 위 구조물 최저',bridge.toFixed(1)+'m');assert.ok(bridge<20,'다리가 도로 위에 있다');
});
test('T-Cam·콕핏에서 앞 도로 150m, 공식 거리판, 방향 표지판을 가리지 않는다',()=>{
  // 광선 7만 개: 8m 칸에 나눠 담은 삼각형만 비교한다
  const size=8,grid=new Map(),tris=[],v=()=>new T.Vector3();
  const top=4,rays=quarrySightRays(track),ray=new T.Ray(),hit=v(),blocked=[];assert.ok(rays.every(r=>Math.max(r[1],r[1]+r[4])<top));
  each(all,(a,b,c,m)=>{if(Math.min(a.y,b.y,c.y)>top||clear((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3,95)>90)return;const n=tris.push([a.clone(),b.clone(),c.clone(),m.name])-1;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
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
test('하늘은 파랑에 흰 구름이다',()=>{
  const a=skySheet();let white=0,blue=0,n=0;for(let y=Math.round(SKY.height*.1);y<SKY.height*.45;y++)for(let x=0;x<SKY.width;x++){const k=4*(y*SKY.width+x);n++;if(a[k]>225)white++;if(a[k+2]>a[k]+60)blue++;}
  assert.ok(white/n>.04&&white/n<.45&&blue/n>.35,[white/n,blue/n].join());
});
test('파일이 없거나 깨졌거나 다른 코스면 원래 배경 그대로다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>new Response(bytes.subarray(0,90000)),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadQuarryModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,4);
  for(const r of [mount(null),...Object.entries(defs).filter(([id])=>id!=='red-quarry').map(([,d])=>mount(models,buildTrack(d)))]){assert.equal(r.root,undefined);assert.equal(r.scene.children.length,3);assert.equal(r.sun.intensity,.7);}
});
test('드나들기를 반복해도 형상과 재질을 한 번씩만 정리하고 원래 배경·조명을 돌려놓는다',()=>{
  for(let i=0;i<2;i++){
    const {scene,scenery,art,root,sun,fill}=mount(),shapes=new Set(),mats=new Set();let g=0,m=0;assert.notEqual(sun.intensity,.7);
    root.traverse(o=>{if(o.geometry){shapes.add(o.geometry);mats.add(o.material);}});
    shapes.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));
    art.dispose();art.dispose();assert.deepEqual([g,m],[shapes.size,2]);assert.deepEqual(scene.children,[scenery,sun,fill]);
    assert.deepEqual([sun.color.getHex(),sun.intensity,fill.groundColor.getHex(),fill.intensity],[0x123456,.7,0x222222,.3]);let back=0;scenery.traverse(o=>{if(o.isMesh)back++;});assert.equal(back,1);
  }
});
test('한 바퀴 5m 간격: 앞 화면 배경이 삼각형 41만·그리기 125회 이내(차·도로·미러 몫을 뺀 목표)',()=>{
  // 차 8대·도로·미러는 변경 전 실제 화면에서 최대 약 26만·138회. 합계 목표 68만·270회
  let mt=0,mc=0,at=0,n=0;const share=[0,0,0];
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s),c=new T.PerspectiveCamera(66,16/9,.18,2500);let t=0,k=0;
    c.position.set(p.x,1.6,p.y);c.lookAt(p.x+Math.cos(p.heading),1.5,p.y+Math.sin(p.heading));c.updateMatrixWorld();
    const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)),add=(m,part)=>{if(F.intersectsObject(m)){t+=tri(m);k++;share[part]+=tri(m);}};
    group('distance').forEach(m=>add(m,2));group('yard').forEach(m=>add(m,0));for(const l of lods){l.update(c);const i=l.levels.findIndex(x=>x.object.visible);meshes(l.levels[i].object).forEach(m=>add(m,i));}
    if(t>mt){mt=t;at=s;}mc=Math.max(mc,k);n++;
  }
  const sum=share.reduce((a,b)=>a+b);console.log('배경 최대 삼각형',mt,'@'+at+'m','평균',Math.round(sum/n),'그리기 최대',mc,'배분 도로 옆/중간/먼 배경',share.map(x=>Math.round(x/sum*100)+'%').join(' '));
  assert.ok(mt<=410000&&mc<=125);
});
