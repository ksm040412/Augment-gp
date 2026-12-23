// 에어로 필드 에어쇼 배경: 파일 규격, 배치 안전, 시선, 가까움·멂 전환, 장식 끄기, 실패 처리, 정리, 한 바퀴 예산 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {RUNWAYS,ZONES,landField,pavedStrips} from '../js/render/3d/ag07-aero-field-land.js';
import {SKY,skySheet} from '../js/render/3d/ag07-aero-field-paint.js';
import {DISTRICTS,NEAR_MARGIN,HOLD,installAeroShow,loadShowModels,readShowModels} from '../js/render/3d/ag07-aero-field-show.js';
import {MODELS,FENCES,SITES,FAR} from '../js/render/3d/ag07-aero-field-sites.js';
import {aeroSightRays} from '../tools/aero-show/sight.mjs';
const FILE='art/ag07/aero-field-show.glb',url=p=>new URL('../'+p,import.meta.url),defs=JSON.parse(readFileSync(url('data/ag07-courses.json'))).tracks,track=buildTrack(defs['aero-field']);
const glb=async p=>{const b=readFileSync(url(p));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const bytes=readFileSync(url(FILE)),models=readShowModels(await glb(FILE)),backdrop=await glb('art/ag07/courses/aero-field.glb');
const mount=(m=models,t=track,plain=false)=>{
  const scene=new T.Scene(),scenery=backdrop.clone(),sun=new T.DirectionalLight(0x123456,.7),fill=new T.HemisphereLight(0x111111,0x222222,.3),grass=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:0x345678})),dome=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({map:new T.Texture()}));
  grass.name='grass';grass.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(t.count*12),3));dome.name='ag07-cloud-dome';scene.fog=new T.Fog(0xffffff,155,1150);scene.add(scenery,sun,fill,grass,dome);
  const map=dome.material.map,art=installAeroShow({scene,track:t,scenery,models:m});scene.updateMatrixWorld(true);return {scene,scenery,art,sun,fill,grass,dome,map,root:scene.getObjectByName('ag07-aero-field-landmarks')};
};
const main=mount(),lods=main.root.children.filter(o=>o.isLOD),group=n=>main.root.getObjectByName('ag07-aero-'+n).children,parts=o=>o.isMesh?[o]:o.children;
const close=lods.map(l=>parts(l.levels[0].object)),near=close.map(m=>m[0]),trim=close.flatMap(m=>m.slice(1)),far=lods.map(l=>l.levels[1].object),ground=group('land'),all=[...near,...trim,...far],tri=m=>(m.geometry.index??m.geometry.attributes.position).count/3;
const each=(list,fn)=>{const v=[0,1,2].map(()=>new T.Vector3());for(const m of list){const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<(ix??p).count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,ix?ix.getX(i+k):i+k));fn(...v,m);}}};
const field=landField(track),where=(x,z)=>field.where(x,z),clear=(x,z)=>where(x,z).clear;
const GRID=[[1,0,0],[0,1,0],[0,0,1],[.5,.5,0],[0,.5,.5],[.5,0,.5],[1/3,1/3,1/3]],name=r=>MODELS[r[0]][0];

test('GLB: 새 파일과 예비 파일을 합쳐 4MB 이하, 텍스처·조명·애니메이션 없음, 배치표의 모델이 모두 들어 있다',()=>{
  const total=statSync(url(FILE)).size+statSync(url('art/ag07/aero-field-models.glb')).size;console.log('모델 파일 합계',total);assert.ok(total<=4e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.extensionsRequired??[],['KHR_mesh_quantization']);
  for(const [a,b,small] of MODELS){assert.ok(models[a].near.length,a);if(b)assert.ok(models[a].far.length,b);else assert.ok(small||/^(flight|balloon.|ridge.|peak.|woods|farm)$/.test(a),a);}
  assert.throws(()=>readShowModels(new T.Group()),/Missing Aero Field model/);
});
test('배치표가 도구로 다시 구운 결과와 같다',()=>{assert.match(execFileSync(process.execPath,['tools/aero-show/bake.mjs','--check'],{cwd:url('.')}).toString(),/배치 최신/);});
test('다섯 구간마다 약속한 볼거리가 있고, 도로 양쪽 어디에도 넓은 빈 잔디가 없다',()=>{
  const want={start:['hangar','pit','tower','stand','feather','crowd','bunting'],runway:['edgelight','papi','windsock','airliner','twinprop','light','signb','bluelight'],terminal:['terminal','airliner','baggage','fueltruck','stairs','bus'],service:['hangar','enginestand','tanks'],show:['warbird','biplane','heli','jet','monument','crowd']};
  for(const [zone,a,b] of ZONES){const has=new Set(SITES.filter(r=>a<b?r[8]>=a&&r[8]<b:r[8]>=a||r[8]<b).map(name));for(const n of want[zone])assert.ok(has.has(n),zone+' '+n);}
  assert.ok(FAR.filter(r=>name(r)==='flight').length>=2&&FAR.filter(r=>/^balloon/.test(name(r))).length>=5);
  const solid=SITES.filter(r=>!MODELS[r[0]][2]&&!/^(tree|pine|feather|bunting|sign.|windsock)$/.test(name(r))).map(r=>({...where(r[1],r[2]),r}));
  for(const side of [-1,1]){
    const at=solid.filter(q=>q.side===side&&q.clear<75).map(q=>q.s).sort((a,b)=>a-b);let gap=at[0]+track.length-at.at(-1),spot=at.at(-1);at.forEach((s,i)=>{if(i&&s-at[i-1]>gap){gap=s-at[i-1];spot=at[i-1];}});
    console.log(side<0?'왼쪽':'오른쪽','물건 가운데 사이 최대',gap.toFixed(0)+'m @'+spot.toFixed(0));assert.ok(gap<=70,side+' '+gap+' @'+spot);
  }
});
test('새 모델이 도로·벽 안으로 들어오지 않고, 땅은 벽 안에서 도로보다 낮다',()=>{
  let at='',min=Infinity;
  const near3=(a,b,c)=>{const X=(a.x+b.x+c.x)/3,Z=(a.z+b.z+c.z)/3,R=Math.max(...[a,b,c].map(q=>Math.hypot(q.x-X,q.z-Z)));return clear(X,Z)<=R+1;};
  each(all,(a,b,c,m)=>{if(!near3(a,b,c))return;for(const [x,y,z] of GRID){const q=where(a.x*x+b.x*y+c.x*z,a.z*x+b.z*y+c.z*z);if(q.clear<min){min=q.clear;at=m.name+' '+q.s.toFixed(0);}assert.ok(q.clear>.1,`${m.name} s=${q.s.toFixed(0)} 벽 ${q.clear.toFixed(2)}m`);}});
  each(ground,(a,b,c,m)=>{if(!near3(a,b,c))return;for(const [x,y,z] of GRID)if(clear(a.x*x+b.x*y+c.x*z,a.z*x+b.z*y+c.z*z)<-WALL.thickness)assert.ok(a.y*x+b.y*y+c.y*z<-.15,m.name);});
  console.log('벽 바깥 여유 최소',min.toFixed(2)+'m',at);
});
test('활주로·유도로는 경기 도로와 만나지 않고, 높이와 색으로 구분된다',()=>{
  for(const {kind,mid,width} of pavedStrips(track))for(const [x,z,nx,nz] of mid)for(const u of [-.5,0,.5])assert.ok(clear(x+nx*width*u,z+nz*width*u)>(kind==='runway'?15:1.5),kind+' '+x.toFixed(0)+','+z.toFixed(0));
  for(const r of RUNWAYS)for(let d=0;d<=r.length;d+=20)assert.ok(field.height(r.x+Math.cos(r.a)*d,r.z+Math.sin(r.a)*d)>1,'도로보다 1m 이상 높다');
});
test('T-Cam·콕핏에서 앞 도로 150m와 공식 거리판을 가리지 않는다',()=>{
  const size=8,grid=new Map(),tris=[],top=4,rays=aeroSightRays(track);assert.ok(rays.length>50000&&Math.max(...rays.map(r=>Math.max(r[1],r[1]+r[4])))<top);
  each([...all,...ground],(a,b,c,m)=>{if(Math.min(a.y,b.y,c.y)>top||clear((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3)>100)return;const n=tris.push([a.clone(),b.clone(),c.clone(),m.name])-1;
    for(let i=Math.floor(Math.min(a.x,b.x,c.x)/size);i<=Math.floor(Math.max(a.x,b.x,c.x)/size);i++)for(let j=Math.floor(Math.min(a.z,b.z,c.z)/size);j<=Math.floor(Math.max(a.z,b.z,c.z)/size);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
  const ray=new T.Ray(),hit=new T.Vector3(),blocked=[];
  // 원래 벽(높이 1m)에 이미 막히던 시선은 새 배경이 가린 것이 아니다
  const walled=([x,y,z,dx,dy,dz],L)=>{for(let q=0;q<L*.985;q+=.25)if(y+dy*q/L<WALL.height&&Math.abs(clear(x+dx*q/L,z+dz*q/L)+WALL.thickness/2)<.3)return true;return false;};
  for(const r of rays){
    const [x,y,z,dx,dy,dz]=r,L=Math.hypot(dx,dy,dz);ray.origin.set(x,y,z);ray.direction.set(dx/L,dy/L,dz/L);const seen=new Set(),n=Math.ceil(L/2);
    for(let i=0;i<=n;i++)for(const t of grid.get(Math.floor((x+dx*i/n)/size)+','+Math.floor((z+dz*i/n)/size))??[]){
      if(seen.has(t))continue;seen.add(t);const d=ray.intersectTriangle(tris[t][0],tris[t][1],tris[t][2],false,hit)?.distanceTo(ray.origin);if(d!==undefined&&d<L*.985&&!walled(r,L))blocked.push([tris[t][3],...[x,z,d,where(hit.x,hit.z).s].map(q=>+q.toFixed(1))]);
    }
  }
  assert.equal(blocked.length,0,JSON.stringify(blocked.slice(0,5)));
});
test('구역마다 가까운 모델·먼 모델, 125m 안에서는 바뀌지 않고 경계에서 깜빡이지 않으며 그림자·투명이 없다',()=>{
  assert.equal(lods.length,DISTRICTS);assert.ok(NEAR_MARGIN>=120&&HOLD>0);
  for(const m of [...all,...group('distance'),...ground])assert.ok(m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.transparent,m.name);
  for(const [i,lod] of lods.entries()){
    for(const m of [...close[i],far[i]])assert.strictEqual(m.material,near[0].material);
    const {center,radius}=near[i].geometry.boundingSphere,cam=new T.PerspectiveCamera(50,1.7,.1,2500),edge=radius+NEAR_MARGIN,see=d=>{cam.position.set(center.x+d,center.y,center.z);cam.updateMatrixWorld();lod.update(cam);return lod.levels[0].object.visible;};see(0);
    assert.equal(see(edge-1),true);assert.equal(see(edge+2),false);assert.equal(see(edge-1),false,'경계에서 바로 되돌아오지 않는다');assert.equal(see(edge*(1-HOLD)-1),true);
    assert.ok(tri(far[i])<tri(near[i])*.6,'먼 모델이 가볍다 '+i);
  }
});
test('작은 장식만 한 번에 껐다 켤 수 있다',()=>{
  assert.ok(trim.length>=DISTRICTS-2);main.art.setTrim(false);assert.ok(trim.every(m=>!m.visible)&&near.every(m=>m.visible));assert.equal(main.art.stats().trim,false);
  main.art.setTrim(true);assert.ok(trim.every(m=>m.visible));
});
test('울타리는 벽 바깥, 하늘은 선명한 파랑에 흰 구름이다',()=>{
  for(const [,...p] of FENCES)for(let i=0;i<p.length;i+=2)assert.ok(clear(p[i],p[i+1])>1);
  const a=skySheet();let white=0,blue=0,n=0;for(let y=Math.round(SKY.height*.1);y<SKY.height*.45;y++)for(let x=0;x<SKY.width;x++){const k=4*(y*SKY.width+x);n++;if(a[k]>225)white++;if(a[k+2]>a[k]+60)blue++;}
  assert.ok(white/n>.04&&white/n<.45&&blue/n>.35,[white/n,blue/n].join());
});
test('파일이 없거나 깨졌거나 다른 코스면 이전 배경 그대로다',async()=>{
  const warn=console.warn,get=globalThis.fetch,said=[];console.warn=(...a)=>said.push(a);
  try{for(const reply of [()=>new Response('',{status:404}),()=>new Response('nope'),()=>new Response(bytes.subarray(0,90000)),()=>Promise.reject(new Error('offline'))]){globalThis.fetch=async()=>reply();assert.equal(await loadShowModels(),null);}}
  finally{console.warn=warn;globalThis.fetch=get;}
  assert.equal(said.length,4);
  for(const r of [mount(null),...Object.entries(defs).filter(([id])=>id!=='aero-field').map(([,d])=>mount(models,buildTrack(d)))]){assert.equal(r.root,undefined);assert.equal(r.scene.children.length,5);assert.equal(r.sun.intensity,.7);}
});
test('드나들기를 반복해도 형상·재질을 한 번씩만 정리하고 하늘·조명·안개·땅 색을 돌려놓는다',()=>{
  for(let i=0;i<2;i++){
    const {scene,scenery,art,root,sun,fill,grass,dome,map}=mount(),shapes=new Set(),mats=new Set();let g=0,m=0;
    assert.notEqual(sun.intensity,.7);assert.notEqual(dome.material.map,map);assert.ok(grass.geometry.attributes.color&&scene.fog.far>1150);
    root.traverse(o=>{if(o.geometry){shapes.add(o.geometry);mats.add(o.material);}});
    shapes.forEach(o=>o.addEventListener('dispose',()=>g++));mats.forEach(o=>o.addEventListener('dispose',()=>m++));
    art.dispose();art.dispose();assert.deepEqual([g,m],[shapes.size,3]);assert.deepEqual(scene.children,[scenery,sun,fill,grass,dome]);
    assert.deepEqual([sun.color.getHex(),sun.intensity,...sun.position.toArray(),fill.groundColor.getHex(),fill.intensity],[0x123456,.7,0,1,0,0x222222,.3]);
    assert.deepEqual([scene.fog.near,scene.fog.far,dome.material.map===map,grass.geometry.attributes.color,grass.material.color.getHex(),grass.material.vertexColors],[155,1150,true,undefined,0x345678,false]);
    let back=0;scenery.traverse(o=>{if(o.isMesh)back++;});assert.equal(back,1);
  }
});
test('한 바퀴 5m 간격: 앞 화면 배경이 삼각형 42만·그리기 132회 이내, 도로 옆·중간·먼 배경 비율',()=>{
  // 차 8대·도로·미러는 변경 전 실제 화면에서 최대 약 26만·138회. 합계 한도 68만·270회
  let mt=0,mc=0,at=0,n=0;const share=[0,0,0];
  for(let s=0;s<track.length;s+=5){
    const p=poseAt(track,s),c=new T.PerspectiveCamera(66,16/9,.18,4000);let t=0,k=0;
    c.position.set(p.x,1.6,p.y);c.lookAt(p.x+Math.cos(p.heading),1.5,p.y+Math.sin(p.heading));c.updateMatrixWorld();
    const F=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)),add=(m,part)=>{if(F.intersectsObject(m)){t+=tri(m);k++;share[part]+=tri(m);}};
    group('distance').forEach(m=>add(m,2));ground.forEach(m=>add(m,0));for(const l of lods){l.update(c);const i=l.levels.findIndex(x=>x.object.visible);parts(l.levels[i].object).forEach(m=>add(m,i));}
    if(t>mt){mt=t;at=s;}mc=Math.max(mc,k);n++;
  }
  const sum=share.reduce((a,b)=>a+b);console.log('배경 최대 삼각형',mt,'@'+at+'m','평균',Math.round(sum/n),'그리기 최대',mc,'배분 도로 옆/중간/먼 배경',share.map(x=>Math.round(x/sum*100)+'%').join(' '),'전체 형상',all.concat(ground,group('distance')).reduce((a,m)=>a+tri(m),0));
  assert.ok(mt<=420000&&mc<=132);
});
