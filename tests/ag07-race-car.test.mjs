// 블렌더 레이싱카·콕핏: 파일 규격, 예산, 차 크기·바퀴 위치, 거리별 모델, 도색·고스트, 예비 모델 (화면 없이 검사)
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {readFileSync,statSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {mountAG04Vehicles,pickCloseCars,CLOSE_CARS} from '../js/render/3d/ag04-vehicles.js?v=helmet4';
import {loadRaceCar,readRaceCar,carDaylight,watchDownloads,RACE_CAR_GROUPS} from '../js/render/3d/ag07-race-car.js';
import {loadRaceCockpitAssets} from '../js/render/3d/ag07-cockpit.js';
import {RACE_CAR_FINISH} from '../js/render/3d/car-livery.js';
const art=n=>new URL('../art/ag07/'+n,import.meta.url),bytes=readFileSync(art('race-car.glb'));
const parse=async()=>(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')).scene;
const groups=readRaceCar(await parse());
const tris=g=>groups.get(g).reduce((n,p)=>n+p.indices/3,0);
const box=list=>list.reduce(([a,b],p)=>[a.map((v,i)=>Math.min(v,p.bounds[0][i])),b.map((v,i)=>Math.max(v,p.bounds[1][i]))],[[9,9,9],[-9,-9,-9]]);
const local=t=>t.mock.method(globalThis,'fetch',async u=>{const data=await readFile(new URL(u.url??u));return {ok:true,json:async()=>JSON.parse(data),arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)};});
// 화면 없는 환경에서는 GLB 를 못 받으므로 loadRaceCar 는 지금 모델을 돌려준다. 그것이 곧 예비 경로다.
async function classic(t){local(t);const warn=t.mock.method(console,'warn',()=>{});const kit=await loadRaceCar({partner:async()=>null});return {kit,warn};}
const hd=base=>({...base,groups,model:'race-car',materials:{...base.materials,...RACE_CAR_FINISH}});

test('차 파일 3.2MB 이하·콕핏까지 3.9MB 이하, 텍스처·조명·애니메이션 없음, 구운 음영이 들어 있음',()=>{
  assert.ok(bytes.length<=3.2e6,'차 '+bytes.length);
  assert.ok(['race-car.glb','race-cockpit.bin','race-cockpit.json'].reduce((n,f)=>n+statSync(art(f)).size,0)<=3.9e6);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for(const k of ['images','textures','animations','skins','cameras'])assert.equal(json[k],undefined,k);
  assert.deepEqual(json.extensionsRequired,['KHR_mesh_quantization']);           // 저장소 안 GLTFLoader 가 그대로 읽는 압축만
  assert.deepEqual([...groups.keys()].sort(),[...RACE_CAR_GROUPS].sort());
  for(const g of ['body','bodyClose','bodyNear','bodyFar','front','rear','frontClose']){let lo=1,hi=0;for(const p of groups.get(g))for(const v of p.ao){lo=Math.min(lo,v);hi=Math.max(hi,v);}assert.ok(lo<.4&&hi>.9,g+' '+lo+'..'+hi);}
});
test('삼각형 예산: 내 차 5.7만(헬멧·콕핏 합쳐 8만), 바로 앞차 3만, 다른 상대 15,312·먼 차 4,652 이하(1차 모델 이하)',()=>{
  const total=(b,t,s)=>tris(b)+tris(t)+2*tris('front'+s)+2*tris('rear'+s);
  assert.ok(total('body','team0','')<=57000,'내 차 '+total('body','team0',''));
  for(let i=1;i<8;i++)assert.ok(total('bodyClose','teamClose'+i,'Close')<=30000,'바로 앞차 '+i+' '+total('bodyClose','teamClose'+i,'Close'));
  for(let i=0;i<8;i++){
    if(i)assert.ok(total('bodyNear','team'+i,'Near')<=15312,'가까운 차 '+i);
    assert.ok(total('bodyFar','teamFar'+i,'Far')<=4652,'먼 차 '+i);
  }
});
test('차 크기·바퀴 크기는 지금 차를 넘지 않는다',async t=>{
  const {kit}=await classic(t);
  for(const g of ['body','bodyClose','bodyNear','bodyFar']){
    const [a,b]=box(kit.groups.get('body')),[c,d]=box(groups.get(g));
    for(let i=0;i<3;i++){assert.ok(c[i]>=a[i]-.012,g+' 최소 '+i+' '+c[i]+' '+a[i]);assert.ok(d[i]<=b[i]+.012,g+' 최대 '+i+' '+d[i]+' '+b[i]);}
  }
  for(const g of ['front','rear','frontClose','rearClose','frontNear','rearNear','frontFar','rearFar']){
    const old=box(kit.groups.get(g.replace(/Near|Far|Close/,'')).filter(p=>p.role==='rubber')),now=box(groups.get(g).filter(p=>/^(rubber|tireWear|tireScrub)$/.test(p.role)));
    for(let i=0;i<3;i++)assert.ok(now[1][i]<=old[1][i]+.006&&now[1][i]>=old[1][i]-.02,g+' '+i+' '+now[1][i]+' '+old[1][i]);
  }
});
test('짝이 되는 콕핏이 없거나 파일이 손상되면 지금 차를 그대로 쓴다',async t=>{
  const {kit,warn}=await classic(t);
  assert.equal(kit.model,undefined);assert.ok(kit.groups.has('body')&&!kit.groups.has('bodyNear'));
  const rig=mountAG04Vehicles(kit,{scene:new T.Scene(),roots:[{id:'car-0',own:true,root:new T.Group()}]});
  assert.equal(rig.stats().model,'ag04');
  const lost=await parse();lost.getObjectByName('teamFar3|main')?.removeFromParent();
  lost.traverse(o=>{if(o.name.startsWith?.('rearFar'))o.userData.drop=true;});
  for(const o of [...lost.children].filter(o=>o.userData.drop))o.removeFromParent();
  assert.throws(()=>readRaceCar(lost),/Missing race car group rearFar/);
  const bad=await parse();let hit=false;bad.traverse(o=>{if(o.isMesh&&!hit){hit=true;o.geometry.attributes.position.setX(0,32767);}});
  assert.throws(()=>readRaceCar(bad),/Damaged/);
  t.after(()=>warn.mock.restore());
});
test('거리별 모델·바퀴 수·도색·고스트·미러 이름이 유지된다',async t=>{
  const {kit}=await classic(t),scene=new T.Scene(),ghost=new Set();
  const nativeCanvas=globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas=class{getContext(){return new Proxy({},{get:(o,k)=>o[k]??(()=>{})});}};t.after(()=>{globalThis.OffscreenCanvas=nativeCanvas;});
  const roots=Array.from({length:8},(_,i)=>{const root=new T.Group();root.position.x=i*30;scene.add(root);return {id:'car-'+i,own:i===0,root,ghost:()=>ghost.has(i)};});
  const rig=mountAG04Vehicles(hd(kit),{scene,roots}),tick=()=>rig.update({wheelOwners:roots,cockpitOwn:true,pillarOpacity:.25});
  tick();
  const s=rig.stats();assert.equal(s.model,'race-car');assert.deepEqual([s.mounted,s.highWheels,s.nearWheels,s.farWheels],[8,4,12,16]);
  const mesh=(i,role)=>roots[i].root.getObjectByName(`ag04-${role}-car-${i}`),paint=i=>{const all=[];roots[i].root.traverse(o=>{if(o.name===`ag04-paint-car-${i}`)all.push(o);});return all[0];};
  assert.ok(paint(0).geometry.index.count>paint(1).geometry.index.count*1.5,'내 차만 정밀 모델');
  assert.equal(mesh(0,'paint').geometry.getAttribute('ag04RM').itemSize,3);
  assert.equal(mesh(0,'halo').material.opacity,.25);assert.ok(mesh(0,'mirror-left')&&mesh(0,'mirror-right'));
  const before=paint(0).geometry.getAttribute('color').array.slice(),rival=paint(1).geometry.getAttribute('color').array.slice();
  rig.setLivery('crimson-edge');assert.notDeepEqual(paint(0).geometry.getAttribute('color').array,before);
  assert.deepEqual(paint(1).geometry.getAttribute('color').array,rival);
  rig.setLivery('original');assert.deepEqual(paint(0).geometry.getAttribute('color').array,before);
  ghost.add(1);tick();assert.equal(paint(1).material.opacity,.4);assert.equal(rig.stats().nearWheels,8);
  rig.disposeLivery();
});
test('바로 앞차 모델: 앞쪽 36m 안 두 대만, 경계와 비슷한 거리에서 오락가락하지 않는다',()=>{
  const car=(id,distance,forward=distance)=>({id,distance,forward}),pick=(held,...c)=>pickCloseCars(c,new Set(held));
  assert.equal(CLOSE_CARS.count,2);
  assert.deepEqual(pick([],car('a',30),car('b',12),car('c',20)),['b','c']);
  assert.deepEqual(pick([],car('a',39),car('b',10,-10)),[]);                     // 멀거나 뒤에 있으면 아니다
  assert.deepEqual(pick(['a'],car('a',39)),['a']);assert.deepEqual(pick(['a'],car('a',43)),[]);
  assert.deepEqual(pick(['a','b'],car('a',20),car('b',22),car('c',19)),['a','b']);  // 5m 넘게 가까워야 바뀐다
  assert.deepEqual(pick(['a','b'],car('a',20),car('b',22),car('c',16)).sort(),['a','c']);
  // 간격이 35~43m 를 흔들며 지나가도 한 번 들어가고 한 번 나온다.
  let held=[],changes=0;for(let i=0;i<=600;i++){const d=(i<300?48-i*.06:30+(i-300)*.06)+Math.sin(i*1.7)*1.5,next=pick(held,car('a',d));if(next.length!==held.length)changes++;held=next;}
  assert.equal(changes,2);
});
test('바로 앞차만 정밀 모델과 정밀 바퀴로 그리고, 반사 그림은 한 번 만들어 함께 쓴다',async t=>{
  const {kit}=await classic(t),scene=new T.Scene(),nativeCanvas=globalThis.OffscreenCanvas;let skies=0;
  globalThis.OffscreenCanvas=class{getContext(){return new Proxy({},{get:(o,k)=>o[k]??(()=>{})});}};t.after(()=>{globalThis.OffscreenCanvas=nativeCanvas;});
  const roots=[0,12,24,33,60,150,200,250].map((x,i)=>{const root=new T.Group();root.position.x=x;scene.add(root);return {id:'car-'+i,own:i===0,root};});
  const rig=mountAG04Vehicles(hd(kit),{scene,roots,daylight:()=>{skies++;return carDaylight('copper-works');}});
  const owners=roots.map(r=>({...r,spinF:{angle:0,blur:r.id==='car-0'},spinR:{angle:0,blur:false}}));
  for(let i=0;i<9;i++)rig.update({wheelOwners:owners,cockpitOwn:false});
  assert.equal(skies,1);assert.equal(rig.stats().closeCars,2);
  const shown=i=>roots[i].root.children.filter(o=>o.visible&&/^ag04-(close-|far-)?car/.test(o.name)).map(o=>o.name);
  assert.deepEqual([1,2,3,5].map(shown),[['ag04-close-car-car-1'],['ag04-close-car-car-2'],['ag04-car-car-3'],['ag04-far-car-car-5']]);
  const wheel=n=>scene.children.find(o=>o.name===n);
  assert.equal(wheel('ag04-frontClose-rubber').count,4);assert.equal(wheel('ag04-front-rubber').count,2);
  assert.equal(wheel('ag04-front-rubber').geometry.getAttribute('agSpin').getX(0),1);   // 빠른 바퀴만 글자·살이 흐려진다
  assert.equal(wheel('ag04-frontClose-rubber').geometry.getAttribute('agSpin').getX(0),0);
  // three.js 는 USE_INSTANCING 을 정점 셰이더에만 넣는다. 조각 셰이더가 그 표시에 기대면 글자가 흐려지지 않는다.
  const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};wheel('ag04-front-rubber').material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/mix\(diffuseColor\.rgb/);assert.doesNotMatch(shader.fragmentShader,/USE_INSTANCING/);
  let maps=new Set();scene.traverse(o=>{if(o.isMesh&&o.material.envMap)maps.add(o.material.envMap);});assert.equal(maps.size,1);
  rig.disposeLivery();
});
test('콕핏: 눈·핸들 축·화면·손목 자리는 그대로, 묶음 8개',async t=>{
  local(t);const {meta}=await loadRaceCockpitAssets(async u=>(await fetch(u)).arrayBuffer()),old=JSON.parse(readFileSync(art('ag07-cockpit.json')));
  for(const k of ['mount','screen','wrist','elbow','armLength','cuffOverlap'])assert.deepEqual(meta[k],old[k],k);
  assert.equal(meta.groups.length,8);assert.ok(meta.stats.visibleTriangles<=20000);
});
test('느린 연결: 데이터가 이어지면 끝까지 기다리고, 8초 동안 새 데이터가 없을 때만 포기한다',async t=>{
  t.mock.timers.enable({apis:['setInterval']});
  const feeds={},settle=()=>new Promise(r=>setImmediate(r));
  t.mock.method(globalThis,'fetch',async(url,{signal})=>({ok:url!=='missing',status:404,body:new ReadableStream({start(c){feeds[url]=c;signal.addEventListener('abort',()=>{try{c.error(new Error('aborted'));}catch{}});}})}));
  const run=async()=>{const w=watchDownloads();let ended=null;w.silent.catch(e=>{ended=e;});return {...w,get ended(){return ended;}};};
  const pass=async ms=>{for(let i=0;i<ms;i+=500){t.mock.timers.tick(500);await settle();}};
  // 60초에 걸쳐 두 파일이 번갈아 온다. 한 파일이 14초 동안 멈춰도 다른 파일이 오면 살아 있다.
  let w=await run();const car=w.get('car'),cockpit=w.get('cockpit');await settle();
  for(let i=0;i<4;i++){for(const f of ['car','cockpit']){await pass(7000);feeds[f].enqueue(new Uint8Array([i,i+1]));await settle();}}
  assert.equal(w.ended,null);feeds.car.close();feeds.cockpit.close();
  assert.deepEqual([...new Uint8Array(await car)],[0,1,1,2,2,3,3,4]);assert.equal((await cockpit).byteLength,8);w.stop();
  // 받다가 끊기면 마지막 데이터 뒤 8초에 포기하고, 남은 요청을 취소한다.
  w=await run();const stuck=w.get('car');stuck.catch(()=>{});await settle();await pass(5000);feeds.car.enqueue(new Uint8Array(3));await settle();
  await pass(7500);assert.equal(w.ended,null);await pass(500);assert.match(w.ended.message,/no new data/);w.stop();await assert.rejects(stuck);
  w=await run();await assert.rejects(w.get('missing'),/404/);w.stop();
});
