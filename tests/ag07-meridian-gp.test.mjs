// 메리디언 GP 결승 배경: 파일 규격, 배치 안전, 시선, 관중, 가까움·멂 전환, 장식 끄기, 실패 처리, 정리, 한 바퀴 예산 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {SOURCE,corridor} from '../js/render/3d/ag07-meridian-gp-land.js';
import {SKY,skySheet} from '../js/render/3d/ag07-meridian-gp-paint.js';
import {seatsOf} from '../js/render/3d/ag07-meridian-gp-crowd.js';
import {DISTRICTS,NEAR_MARGIN,FENCE,siteMatrix,installMeridianGP,loadMeridianModels,readMeridianModels} from '../js/render/3d/ag07-meridian-gp.js';
import {MODELS,FENCES,SITES,SEATS,TEAMS} from '../js/render/3d/ag07-meridian-gp-sites.js';
import {meridianSightRays} from '../tools/meridian-models/sight.mjs';
const FILE='art/ag07/meridian-gp-models.glb',url=p=>new URL('../'+p,import.meta.url),defs=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(defs['meridian-gp']);
const glb=async p=>{const b=readFileSync(url(p));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const bytes=readFileSync(url(FILE)),models=readMeridianModels(await glb(FILE)),backdrop=await glb('art/ag07/courses/meridian-gp.glb');
let source;backdrop.traverse(o=>{if(o.isMesh)source=o;});
const mount=(m=models,t=track)=>{const scene=new T.Scene(),scenery=backdrop.clone(),sun=new T.DirectionalLight(0x123456,.7),fill=new T.HemisphereLight(0x111111,0x222222,.3);for(const [name,k] of [['grass',4],['wall',12]]){const o=new T.Mesh(new T.BufferGeometry(),new T.MeshLambertMaterial({color:0x445566}));o.name=name;o.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array((t.count*k+(k>4?24:0))*3),3));scene.add(o);}scene.add(scenery,sun,fill);const art=installMeridianGP({scene,track:t,scenery,models:m});scene.updateMatrixWorld(true);return {scene,scenery,art,sun,fill,root:scene.getObjectByName('ag07-meridian-gp')};};
const main=mount(),lods=main.root.children.filter(o=>o.isLOD),group=n=>main.root.getObjectByName('ag07-meridian-'+n).children,meshes=o=>o.isMesh?[o]:o.children;
const close=lods.map(l=>meshes(l.levels[0].object)),near=close.map(m=>m[0]),fans=close.map(m=>m.filter(o=>/-fans-/.test(o.name))),trim=close.flatMap(m=>m.filter(o=>/-trim-/.test(o.name))),far=lods.map(l=>l.levels[1].object),all=[...near,...trim,...far],tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3*(m.geometry.instanceCount<Infinity?m.geometry.instanceCount:1);
const each=(list,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of list){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<(ix??p).count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix?ix.getX(i+k):i+k));fn(...v,m);}}};
const distance=corridor(track),clear=(x,z,limit)=>distance(x,z,limit).clear;
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]],name=r=>MODELS[r[0]][0];
// 앉거나 선 사람: [x, 발 높이, z, 키, 모델 이름]
const people=SITES.flatMap((r,i)=>{const b=SEATS[name(r)];if(!b)return [];const e=siteMatrix(track,r);return seatsOf(b,TEAMS[r[6]],i).map(q=>{const v=new T.Vector3(q[0],q[1],q[2]).applyMatrix4(e);return [v.x,v.y,v.z,q[8]?1.98:1.5,name(r)];});});

test('GLB: 4MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  assert.ok(statSync(url(FILE)).size<=4e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.extensionsRequired??[],['KHR_mesh_quantization']);
  for(const [a,b,small] of MODELS){assert.ok(models[a].near.length,a);if(b)assert.ok(models[a].far.length,b);else assert.ok(small||/^(cityline|hills|mountains|woods)$/.test(a),a);}
  assert.throws(()=>readMeridianModels(new T.Group()),/Missing Meridian GP model/);
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/meridian-models/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
test('다섯 구간마다 대표물이 있고 트로피는 하나, 보행교는 둘이다',()=>{
  const has=(a,b)=>new Set(SITES.filter(r=>a<b?r[1]>=a&&r[1]<b:r[1]>=a||r[1]<b).map(name));
  for(const [a,b,names] of [[2900,400,['grand','pit','tower','podium','screena','flags']],[400,950,['bowl','bigtop','marquee','burger','balloon','stage']],[950,1500,['arena','trophy','screena']],[1500,2150,['hill','camper','lake','fountain','oak']],[2150,2900,['hauler','paddocktent','obvan','mast','heli','footbridge','motorhome']]]){
    const h=has(a,b);for(const n of names)assert.ok(h.has(n),a+'~'+b+' '+n);
  }
  const count=n=>SITES.filter(r=>name(r)===n).length;assert.equal(count('trophy'),1);assert.equal(count('footbridge'),2);
  // 스타디움: 같은 거리의 양쪽에 관중석이 있다
  for(const s of [1250,1300])for(const side of [-1,1])assert.ok(SITES.some(r=>name(r)==='arena'&&r[2]*side>0&&Math.abs(r[1]-s)<16),s+' '+side);
});
test('벽 옆 90m 안에 무엇이든 있어, 빈 땅이 이어지는 구간이 없다(코너 안쪽 포함)',()=>{
  const wide=Object.fromEntries(MODELS.map(([n])=>[n,Math.max(...models[n].near.map(p=>{let u=0;for(let i=0;i<p.pos.length;i+=3)u=Math.max(u,Math.abs(p.pos[i]));return u;}))])),worst={};
  for(const side of [-1,1]){   // 대상물 끝에서 다음 대상물 시작까지, 코스를 따라 잰 거리
    const v=SITES.filter(r=>r[2]*side>0&&Math.abs(r[2])<100&&!/balloon|lamp|floodlight/.test(name(r))).map(r=>[r[1]-wide[name(r)],r[1]+wide[name(r)]]).sort((a,b)=>a[0]-b[0]);
    let gap=0,at=0,end=Math.max(...v.map(q=>q[1]))-track.length;for(const [a,b] of v){if(a-end>gap){gap=a-end;at=end;}end=Math.max(end,b);}
    worst[side<0?'왼쪽':'오른쪽']=gap.toFixed(1)+'m @'+at.toFixed(0);assert.ok(gap<=25,side+' '+gap+' @'+at);
  }
  console.log('대상물 사이 가장 먼 간격',JSON.stringify(worst));
});
test('만원 관중: 좌석 90% 이상이 차 있고, 사람은 벽 바깥이나 보행교 위에만 있다',()=>{
  let seats=0,sat=0;for(const [i,r] of SITES.entries())if(/^(grand|arena|bowl)$/.test(name(r)))for(const b of SEATS[name(r)]){const w=b.w-(b.aisles?.length??0)*1.24;seats+=Math.floor(w/(b.pitch??.6))*b.rows;}
  for(const p of people)if(/^(grand|arena|bowl)$/.test(p[4]))sat++;
  console.log('관중',people.length,'좌석 채움',(sat/seats*100).toFixed(1)+'%');assert.ok(sat/seats>.9);assert.equal(people.length,main.art.stats().people);assert.equal(people.length,fans.flat().reduce((n,m)=>n+m.geometry.instanceCount,0));
  for(const [x,y,z,,n] of people)assert.ok(n==='footbridge'?y>7:clear(x,z,5)>.6,n+' '+[x,y,z].map(q=>q.toFixed(1)));
});
test('새 모델이 도로·벽 안으로 들어오지 않는다(보행교는 차 위 6m 이상)',()=>{
  let where='',min=Infinity,bridge=Infinity;
  each(all,(a,b,c,m)=>{
    const X0=(a.x+b.x+c.x)/3,Z0=(a.z+b.z+c.z)/3,R=Math.max(...[a,b,c].map(q=>Math.hypot(q.x-X0,q.z-Z0)));if(clear(X0,Z0,R+3)>R+1)return;   // 벽에서 먼 삼각형
    for(const [x,y,z] of GRID){
    const h=a.y*x+b.y*y+c.y*z,X=a.x*x+b.x*y+c.x*z,Z=a.z*x+b.z*y+c.z*z,q=distance(X,Z,6);
    if(q.clear>1)continue;
    if(h>6&&SITES.some(r=>name(r)==='footbridge'&&Math.abs(r[1]-q.s)<8)){bridge=Math.min(bridge,h);continue;}
    if(q.clear<min){min=q.clear;where=[m.name,q.s.toFixed(0),h.toFixed(2)].join(' ');}
    assert.ok(q.clear>.1,`${m.name} s=${q.s.toFixed(0)} h=${h.toFixed(2)} 벽 ${q.clear.toFixed(2)}m`);
  }});
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',where,'· 보행교 최저',bridge.toFixed(1)+'m');assert.ok(bridge<20,'다리가 도로 위에 있다');
});
test('T-Cam·콕핏에서 앞 도로 150m, 공식 거리판, 방향 표지판을 가리지 않는다',()=>{
  // 광선 7만 개: 8m 칸에 나눠 담은 삼각형만 비교한다
  const size=8,grid=new Map(),tris=[],v=()=>new T.Vector3();
  const top=4;assert.ok(Math.max(...meridianSightRays(track,{position:source.geometry.attributes.position.array,index:source.geometry.index.array}).map(r=>Math.max(r[1],r[1]+r[4])))<top);
  each(all,(a,b,c,m)=>{if(Math.min(a.y,b.y,c.y)>top||clear((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3,95)>90)return;const n=tris.push([a.clone(),b.clone(),c.clone(),m.name])-1;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
  // 사람은 몸 너비의 십자 판 두 장으로 본다
  for(const [x,y,z,h,n] of people){if(y>top||clear(x,z,95)>90)continue;for(const [a,b] of [[.3,0],[0,.3]]){const P=[[x-a,y,z-b],[x+a,y,z+b],[x+a,y+h,z+b],[x-a,y+h,z-b]].map(p=>new T.Vector3(...p));for(const k of [[0,1,2],[0,2,3]]){const id=tris.push([P[k[0]],P[k[1]],P[k[2]],'사람 '+n])-1,c=new Set(P.map(p=>Math.floor(p.x/size)+','+Math.floor(p.z/size)));for(const q of c){if(!grid.has(q))grid.set(q,[]);grid.get(q).push(id);}}}}
  const {position}=source.geometry.attributes,src={position:position.array,index:source.geometry.index.array};
  const rays=meridianSightRays(track,src),ray=new T.Ray(),hit=v(),blocked=[];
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
test('구역마다 가까운 모델·먼 모델, 85m 안에서는 바뀌지 않고 그림자·투명이 없다',()=>{
  assert.equal(lods.length,DISTRICTS);assert.ok(NEAR_MARGIN>=85);
  for(const m of [...all,...group('distance'),...group('yard')])assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.transparent,m.name);
  for(const [i,lod] of lods.entries()){
    for(const m of [...close[i].filter(m=>!fans[i].includes(m)),far[i]])assert.strictEqual(m.material,near[0].material);for(const m of fans[i])assert.ok(!m.material.transparent);
    const {center,radius}=near[i].geometry.boundingSphere,cam=new T.PerspectiveCamera(50,1.7,.1,2500),see=()=>{cam.updateMatrixWorld();lod.update(cam);return lod.levels.map(l=>l.object.visible);};
    const D=radius+NEAR_MARGIN,at=d=>{cam.position.set(center.x+d,center.y,center.z);return see();};
    assert.deepEqual(at(D-9),[true,false]);assert.deepEqual(at(D-1),[true,false]);assert.deepEqual(at(D+1),[false,true]);
    assert.deepEqual(at(D-1),[false,true],'경계에서 앞뒤로 조금 움직여도 깜빡이지 않는다');assert.deepEqual(at(D*.96),[true,false]);
    assert.ok(tri(far[i])<close[i].reduce((n,m)=>n+tri(m),0)*.6,'먼 모델이 가볍다 '+i);
  }
});
test('작은 장식만 한 번에 껐다 켤 수 있다',()=>{
  assert.ok(trim.length>=DISTRICTS-2);main.art.setTrim(false);assert.ok(trim.every(m=>!m.visible)&&near.every(m=>m.visible));assert.equal(main.art.stats().trim,false);
  main.art.setTrim(true);assert.ok(trim.every(m=>m.visible));
});
test('울타리는 벽 바로 뒤, 코너 안쪽은 비운다. 하늘은 파랑에 흰 구름이다',()=>{
  assert.ok(FENCE.gap>0&&FENCE.gap<.6&&FENCES.length>=8);
  for(const [a,b,side] of FENCES)for(let k=a;k<=b;k++)assert.ok(track.curvature[k%track.count]*side<.0046,'코너 안쪽 '+k);
  const a=skySheet();let white=0,blue=0,n=0;for(let y=Math.round(SKY.height*.1);y<SKY.height*.45;y++)for(let x=0;x<SKY.width;x++){const k=4*(y*SKY.width+x);n++;if(a[k]>225)white++;if(a[k+2]>a[k]+60)blue++;}
  assert.ok(white/n>.04&&white/n<.45&&blue/n>.35,[white/n,blue/n].join());
});
test('파일이 없거나 깨졌거나 다른 코스면 원래 배경 그대로다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>new Response(bytes.subarray(0,90000)),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadMeridianModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,4);
  for(const r of [mount(null),...Object.entries(defs).filter(([id])=>id!=='meridian-gp').map(([,d])=>mount(models,buildTrack(d)))]){assert.equal(r.root,undefined);assert.equal(r.scene.children.length,5);assert.equal(r.scene.getObjectByName('wall').geometry.attributes.mdLap,undefined);assert.equal(r.sun.intensity,.7);}
});
test('드나들기를 반복해도 형상과 재질을 한 번씩만 정리하고 원래 배경·조명을 돌려놓는다',()=>{
  for(let i=0;i<2;i++){
    const {scene,scenery,art,root,sun,fill}=mount(),shapes=new Set(),mats=new Set();let g=0,m=0;assert.notEqual(sun.intensity,.7);
    const grass=scene.getObjectByName('grass'),wall=scene.getObjectByName('wall'),compile=T.Material.prototype.onBeforeCompile;assert.ok(grass.geometry.attributes.color&&wall.geometry.attributes.mdLap&&wall.material.onBeforeCompile!==compile);
    root.traverse(o=>{if(o.geometry){shapes.add(o.geometry);mats.add(o.material);}});
    shapes.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));
    art.dispose();art.dispose();assert.deepEqual([g,m],[shapes.size,mats.size]);assert.deepEqual(scene.children,[grass,wall,scenery,sun,fill]);assert.deepEqual([grass.geometry.attributes.color,wall.geometry.attributes.mdLap,grass.material.vertexColors,grass.material.color.getHex(),wall.material.onBeforeCompile===compile],[undefined,undefined,false,0x445566,true]);
    assert.deepEqual([sun.color.getHex(),sun.intensity,fill.groundColor.getHex(),fill.intensity],[0x123456,.7,0x222222,.3]);let back=0;scenery.traverse(o=>{if(o.isMesh)back++;});assert.equal(back,1);
  }
});
test('한 바퀴 5m 간격: 앞 화면 배경이 삼각형 42만·그리기 125회 이내(차·도로·미러 몫을 뺀 목표)',()=>{
  // 차 8대·도로·미러는 변경 전 실제 화면에서 최대 약 26만·136회. 합계 목표 68만·270회
  let mt=0,mc=0,at=0,n=0;const share=[0,0,0];
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s),c=new T.PerspectiveCamera(66,16/9,.18,2500);let t=0,k=0;
    c.position.set(p.x,1.6,p.y);c.lookAt(p.x+Math.cos(p.heading),1.5,p.y+Math.sin(p.heading));c.updateMatrixWorld();
    const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)),add=(m,part)=>{if(F.intersectsObject(m)){t+=tri(m);k++;share[part]+=tri(m);}};
    group('distance').forEach(m=>add(m,2));group('yard').forEach(m=>add(m,0));for(const l of lods){l.update(c);const i=l.levels.findIndex(x=>x.object.visible);meshes(l.levels[i].object).forEach(m=>add(m,i));}
    if(t>mt){mt=t;at=s;}mc=Math.max(mc,k);n++;
  }
  const sum=share.reduce((a,b)=>a+b);console.log('배경 최대 삼각형',mt,'@'+at+'m','평균',Math.round(sum/n),'그리기 최대',mc,'배분 도로 옆/중간/먼 배경',share.map(x=>Math.round(x/sum*100)+'%').join(' '));
  assert.ok(mt<=420000&&mc<=125);
});
