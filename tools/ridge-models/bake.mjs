// 리지 파크 배치 굽기 (개발용): 구간별 규칙으로 자리를 고르고 js/render/3d/ag07-ridge-park-sites.js 를 만든다.
//   node tools/ridge-models/bake.mjs           # 다시 만들기
//   node tools/ridge-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 도로·벽 바깥, 도로와 코너 앞 시야·거리판·방향 화살표 시선을 막지 않음, 기존 시설과 떨어짐.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {reshapeRidge,hillHeight,wallClearance,SOURCE,lakeDistance} from '../../js/render/3d/ag07-ridge-terrain.js';
import {officialSightRays} from '../course-scenery/sightlines.mjs';
import {ridgeSightRays} from './sight.mjs';
import {siteMatrix,RAIL} from '../../js/render/3d/ag07-ridge-park.js';
import {PLAN,SCATTER,FIXED,TINTS,DETAIL_FIXED,DETAIL_SCATTER,CLIFF_REPLACEMENTS} from './plan.mjs';
const root=new URL('../../',import.meta.url),glb=async p=>{const b=fs.readFileSync(new URL(p,root));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks['ridge-park']);
let mesh;(await glb('art/ag07/courses/ridge-park.glb')).traverse(o=>{if(o.isMesh)mesh=o;});
const a=mesh.geometry.attributes,src={position:a.position.array,normal:a.normal.array,color:a.color.array,index:mesh.geometry.index.array,colorSize:a.color.itemSize};
let height=hillHeight(reshapeRidge(src,track,{valley:false}));const clear=wallClearance(track);
const kit=await glb('art/ag07/ridge-park-models.glb'),names=[],bounds={};
for(const o of kit.children){const b=new Box3().setFromObject(o),n=o.userData.name??o.name;bounds[n]={r:Math.max(-b.min.x,b.max.x,-b.min.z,b.max.z),w:Math.max(-b.min.x,b.max.x),d0:b.min.z,d1:b.max.z,h:b.max.y,u:Math.max(-b.min.x,b.max.x)};names.push(n);}
const FAR=n=>n.startsWith('bush')?'bush-far':n.startsWith('flower')?null:names.includes(n+'-far')?n+'-far':n;
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>[n,FAR(n)]);
const rays=[...officialSightRays(track,'ridge-park').map(r=>r.slice(0,6)),...ridgeSightRays(track,src,SOURCE)];
// 광선을 40m 칸에 나눠 담아 원기둥과 비교한다
const cell=40,grid=new Map();
rays.forEach(([x,y,z,dx,dy,dz],n)=>{const L=Math.hypot(dx,dz),k=Math.ceil(L/10);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)+','+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
function blocks(x,z,r,lo,hi){
  const seen=new Set();
  for(let i=Math.floor((x-r)/cell);i<=Math.floor((x+r)/cell);i++)for(let j=Math.floor((z-r)/cell);j<=Math.floor((z+r)/cell);j++)for(const n of grid.get(i+','+j)??[]){
    if(seen.has(n))continue;seen.add(n);
    const [ex,ey,ez,dx,dy,dz]=rays[n],A=dx*dx+dz*dz,B=(ex-x)*dx+(ez-z)*dz,C=(ex-x)**2+(ez-z)**2-r*r,D=B*B-A*C;if(D<=0)continue;
    const q=Math.sqrt(D),t0=Math.max(0,(-B-q)/A),t1=Math.min(.985,(-B+q)/A);if(t0>=t1)continue;
    const y0=ey+dy*t0,y1=ey+dy*t1;if(Math.max(y0,y1)>lo&&Math.min(y0,y1)<hi)return true;
  }
  return false;
}
const facilities=KIT['ridge-park'].rows.map(([k,s,side,o])=>{const q=offsetPointAt(track,s,side*o);return {x:q.x,z:q.y,r:[10.5,5,5,2.6,1,9.5,4][k],s,lat:side*o};});
let placed=[],rows=[];let seed=20261223;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
const round=(x,n)=>+x.toFixed(n);
function put(name,s,lat,{turn=0,scale=1,tint=0,base=null,sink=0,free=false,gap=0,near=.75,surface=false}={}){
  s=(s+track.length)%track.length;const q=offsetPointAt(track,s,lat),b=bounds[name],r=b.r*scale,x=q.x,z=q.y;
  if(!b)throw Error(name);
  if(!free){                                               // 실제로 돌려 놓은 바닥 네모의 가장자리 전부
    const e=siteMatrix(track,[0,s,lat,0,turn,scale]).elements;
    for(let i=0;i<=8;i++)for(const v of [b.d0,(b.d0+b.d1)/2,b.d1]){const u=b.u*(i/4-1);if(clear(e[0]*u+e[8]*v+e[12],e[2]*u+e[10]*v+e[14])<RAIL.gap+.55)return 'wall';}
  }
  if(!free&&x>-45&&x<264&&z>77&&z<292&&(height(x,z)??-9)<-.7)return 'lake';
  const y=base??height(x,z);if(y===null)return 'off';
  const flower=name.startsWith('flower');
  if(!flower&&!free&&!surface){
    for(const p of placed)if(Math.hypot(p.x-x,p.z-z)<(p.r+r)*near+gap)return 'close';
    for(const f of facilities){if(Math.hypot(f.x-x,f.z-z)<f.r+r*.8)return 'kit';if(Math.sign(f.lat)===Math.sign(lat)&&Math.abs(f.s-s)<f.r+r&&Math.abs(lat)<Math.abs(f.lat)&&b.h*scale>1.2)return 'kit';}
    if(blocks(x,z,r*.95,y-1,y+b.h*scale-sink))return 'sight';
  }
  if(!flower&&!surface)placed.push({x,z,r:name==='station'?14:r,name});
  rows.push([MODELS.findIndex(m=>m[0]===name),round(s,1),round(lat,2),round(y-sink,2),round(turn,2),round(scale,2),tint]);return null;
}
const lost={};
for(const [name,s,lat,o] of FIXED){
  const {slide=0,...rest}=o??{};let why='';
  for(let k=0;k<=slide;k+=1){why=put(name,s,lat+Math.sign(lat)*k,rest);if(!why)break;}
  if(why)console.log('놓지 못함',name,s,lat,why);
}
function scatter(zones){for(const zone of zones){
  const {from,to,side,count,models,lat:[l0,l1],scale=[.8,1.2],tints=[0],sink=.15,power=1.5,slope=99,...rest}=zone;let made=0;
  const len=(to-from+track.length)%track.length;
  for(let n=0;n<count;n++)for(let k=0;k<12;k++){
    const s=from+len*(n+rnd())/count,u=side||(rnd()<.5?-1:1),hw=poseAt(track,s).halfWidth,at=hw+track.grass+l0+(l1-l0)*rnd()**power;
    const name=models[Math.floor(rnd()*models.length)],why=put(name,s,u*at,{turn:rnd()*6.283,scale:scale[0]+(scale[1]-scale[0])*rnd(),tint:tints[Math.floor(rnd()*tints.length)],sink,base:zone.base??null,...rest});
    if(!why){made++;break;}lost[why]=(lost[why]??0)+1;
  }
  console.log((zone.name??'').padEnd(14),made+'/'+count);
}}
scatter(SCATTER);
// Preserve original seed and positions away from the carved shoreline.
const lake=lakeDistance(track),inBasin=(x,z)=>lake(x,z)<1.22;
rows=rows.filter(r=>{const q=offsetPointAt(track,r[1],r[2]);return !inBasin(q.x,q.y);});
placed=placed.filter(p=>!inBasin(p.x,p.z));
height=hillHeight(reshapeRidge(src,track));
for(const [name,s,lat,o] of DETAIL_FIXED){
  const {slide=0,...rest}=o??{};let why='';
  for(let k=0;k<=slide;k++){why=put(name,s,lat+Math.sign(lat)*k,rest);if(!why)break;}
  if(why)console.log('보강 놓지 못함',name,s,lat,why);
}
scatter(DETAIL_SCATTER);
for(const row of rows){
  const n=MODELS[row[0]][0],replacement=CLIFF_REPLACEMENTS[Math.round(row[1])];
  if(n.startsWith('cliff-')&&replacement){
    row[0]=MODELS.findIndex(m=>m[0]===replacement);
    if(row[0]<0)throw Error('Missing cliff replacement '+replacement);
  }
}
// 흰 가드레일: 직선과 코너 바깥쪽만. 코너 안쪽과 시선이 레일 높이로 지나가는 자리는 비운다
const view={'-1':new Set(),1:new Set()};
for(const side of [-1,1])for(let k=0;k<track.count;k++){
  const o=side*(track.hw[k]+track.grass+.6+RAIL.gap+.1),x=track.xs[k]-track.ty[k]*o,z=track.ys[k]+track.tx[k]*o;
  if(blocks(x,z,1.6,RAIL.low-.12,RAIL.high+.12))for(let d=-2;d<=2;d++)view[side].add((k+d+track.count)%track.count);
}
const RAILS=[];
for(const side of [-1,1]){
  let at=null;const ok=k=>{const i=k%track.count,s=track.cum[i];return !view[side].has(i)&&track.curvature[i]*side<.0045&&!PLAN.noRail.some(([a,b,q])=>(!q||q===side)&&(a<b?s>=a&&s<=b:s>=a||s<=b));};
  for(let k=0;k<=track.count;k++){if(k<track.count&&ok(k)){at??=k;}else if(at!==null){if(k-1-at>=8)RAILS.push([at,k-1,side]);at=null;}}
}
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/ridge-models/bake.mjs from tools/ridge-models/plan.mjs. Do not edit by hand.
// MODELS [near, far]; SITES [model, metres along the course, lateral, ground, turn, scale, tint]; RAILS [first point, last point, side].
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const RAILS=${JSON.stringify(RAILS)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-ridge-park-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('리지 파크 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const count={};for(const r of rows){const n=MODELS[r[0]][0];count[n]=(count[n]??0)+1;}
console.log('자리',rows.length,JSON.stringify(count),'제외',JSON.stringify(lost),'시선',rays.length);
