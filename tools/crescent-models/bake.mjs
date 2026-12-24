// 크레센트 베이 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-crescent-bay-sites.js 를 만든다.
//   node tools/crescent-models/bake.mjs           # 다시 만들기
//   node tools/crescent-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 앞 도로·제동판·코너 정점 시선을 막지 않음, 기존 시설·서로와 겹치지 않음.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {SEA,coastAt,corridor,groundAt,pins} from '../../js/render/3d/ag07-crescent-bay-land.js';
import {crescentSightRays} from './sight.mjs';
import {TINTS,FIXED,SCATTER,FAR,ARCH,GULLS} from './plan.mjs';
const root=new URL('../../',import.meta.url),read=p=>fs.readFileSync(new URL(p,root)),b=read('art/ag07/crescent-bay-models.glb');
const kit=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene,track=buildTrack(JSON.parse(read('data/ag07-courses.json')).tracks['crescent-bay']);
const near=corridor(track),ground=groundAt(track,pins(track)),L=track.length,names=[],size={};
const TRIM=/^(flower|tuft|viewer|crowd|beach|parasols|broom|bush|picnic|gulls)/,BACK=/^(isle|bay-arm|bridge)/,SELF=/^(stack|islet|head|boulder|bluff|yacht|dinghy|flags|kiosk|pergola)/;
for(const o of kit.children){const q=new Box3().setFromObject(o),n=o.name;names.push(n);size[n]={u0:q.min.x,u1:q.max.x,v0:q.min.z,v1:q.max.z,h:q.max.y,lo:q.min.y};}
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>[n,TRIM.test(n)||BACK.test(n)?null:names.includes(n+'-far')?n+'-far':n,TRIM.test(n)?1:0]),id=n=>{const i=MODELS.findIndex(m=>m[0]===n);if(i<0)throw Error('모델 없음 '+n);return i;};
// ---- 바닥 네모(OBB): u 방향 c, 앞(v) 방향 s ----
const box=(x,z,yaw,q,k,h)=>{const s=[Math.cos(yaw),Math.sin(yaw)],c=[s[1],-s[0]],u=(q.u0+q.u1)/2*k,v=(q.v0+q.v1)/2*k;return {x:x+c[0]*u+s[0]*v,z:z+c[1]*u+s[1]*v,c,s,hu:(q.u1-q.u0)/2*k,hv:(q.v1-q.v0)/2*k,h};};
const corners=(o,g=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[o.x+o.c[0]*(o.hu+g)*i+o.s[0]*(o.hv+g)*j,o.z+o.c[1]*(o.hu+g)*i+o.s[1]*(o.hv+g)*j]);
function overlap(a,b,gap){
  if(Math.hypot(a.x-b.x,a.z-b.z)>Math.hypot(a.hu,a.hv)+Math.hypot(b.hu,b.hv)+gap)return false;
  const P=corners(a,gap/2),Q=corners(b,gap/2);
  for(const n of [a.c,a.s,b.c,b.s]){const f=p=>p[0]*n[0]+p[1]*n[1],p=P.map(f),q=Q.map(f);if(Math.max(...p)<Math.min(...q)||Math.max(...q)<Math.min(...p))return false;}
  return true;
}
function wallGap(o){
  let best=99;const e=[[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]];
  for(const [i,j,k,l] of e){const n=Math.ceil(2*(i===k?o.hv:o.hu)/1.5)||1;for(let t=0;t<=n;t++){const u=(i+(k-i)*t/n)*o.hu,v=(j+(l-j)*t/n)*o.hv;best=Math.min(best,near(o.x+o.c[0]*u+o.s[0]*v,o.z+o.c[1]*u+o.s[1]*v,40).clear);}}
  return best;
}
// ---- 시선: 40m 칸에 나눠 담아 네모 기둥과 비교 ----
const rays=crescentSightRays(track),cell=40,grid=new Map();
rays.forEach(([x,y,z,dx,dy,dz],n)=>{const l=Math.hypot(dx,dz),k=Math.ceil(l/8);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)+','+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
function blocks(o,lo,hi,pad=.15){
  const P=corners(o,pad),x0=Math.min(...P.map(p=>p[0])),x1=Math.max(...P.map(p=>p[0])),z0=Math.min(...P.map(p=>p[1])),z1=Math.max(...P.map(p=>p[1])),seen=new Set();
  for(let i=Math.floor(x0/cell);i<=Math.floor(x1/cell);i++)for(let j=Math.floor(z0/cell);j<=Math.floor(z1/cell);j++)for(const n of grid.get(i+','+j)??[]){
    if(seen.has(n))continue;seen.add(n);
    const [x,y,z,dx,dy,dz]=rays[n],fx=x-o.x,fz=z-o.z;let a=0,b=.985;
    for(const [p,d,h0,h1] of [[fx*o.c[0]+fz*o.c[1],dx*o.c[0]+dz*o.c[1],-o.hu-pad,o.hu+pad],[fx*o.s[0]+fz*o.s[1],dx*o.s[0]+dz*o.s[1],-o.hv-pad,o.hv+pad],[y,dy,lo,hi]]){
      if(Math.abs(d)<1e-9){if(p<h0||p>h1){a=2;break;}continue;}
      const l0=(h0-p)/d,l1=(h1-p)/d;a=Math.max(a,Math.min(l0,l1));b=Math.min(b,Math.max(l0,l1));if(a>b)break;
    }
    if(a<b)return true;
  }
  return false;
}
const half=[[10,1],[4.4,1],[4.4,1.1],[1.8,1.7],[1,1],[8,4],[3.2,1]],fixed=KIT['crescent-bay'].rows.map(([k,s,side,o])=>{const q=offsetPointAt(track,s,side*o);return box(q.x,q.y,poseAt(track,s).heading+Math.PI/2,{u0:-half[k][0],u1:half[k][0],v0:-half[k][1],v1:half[k][1]},1,6);});
const placed=[],rows=[],shoals=[],lost={},round=(x,n)=>+x.toFixed(n);let seed=20261224;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
const add=(name,s,x,z,base,yaw,scale,tint)=>rows.push([id(name),round((s+L)%L,1),round(x,2),round(z,2),round(base,2),round(Math.atan2(Math.sin(yaw),Math.cos(yaw)),3),round(scale,2),tint]);
function put(name,s,lat,{turn=0,scale=1,tint=0,base=null,hard=false,tiny=false,sea=false,water=false,rock=0,loose=0,sink=0,drop=0,row=0,gap=.5,steep=1.1}={}){
  s=((s%L)+L)%L;const p=poseAt(track,s),q=offsetPointAt(track,s,lat),side=lat>0?1:-1,yaw=p.heading-side*Math.PI/2+turn,z=size[name],o=box(q.x,q.y,yaw,z,scale,z.h*scale);
  if(sea||water){
    if(sea&&wallGap(o)<4)return 'wall';
    add(name,s,q.x,q.y,sea?SEA-2:SEA,yaw,scale,tint);if(sea)shoals.push([round(o.x,1),round(o.z,1),round(o.hu*.92,1),round(o.hv/o.hu,2),round(yaw-Math.PI/2,2)]);return '';
  }
  if(wallGap(o)<(tiny?.6:1))return 'wall';
  if(fixed.some(f=>overlap(o,f,tiny?.1:.35)))return 'kit';
  if(!hard&&!loose&&placed.some(f=>overlap(o,f,tiny?.05:gap)))return 'close';
  let y=base;
  if(y===null){                                             // 네 귀퉁이와 가운데 땅 높이: 낮은 쪽에 맞추고, 너무 기울면 놓지 않는다
    const at=[[o.x,o.z],...corners(o,-.12*Math.min(o.hu,o.hv))].map(([x,z])=>ground(x,z,s,side)),lo=Math.min(...at),hi=Math.max(...at);
    if(side<0&&corners(o).some(([x,z])=>{const c=near(x,z,60);return c.clear>coastAt(c.s,L).edge-(hard?0:1.1);}))return 'cliff';
    if(!rock&&!hard&&!row&&hi-lo>(steep>2?steep:o.hu>3?1.5:1.1))return 'slope';
    y=(rock?lo:row?hi-.1:tiny?at[0]-.04:Math.min(at[0],lo+.35))-sink*scale-drop;
  }
  if(y+o.h>.75&&blocks(o,y-.4,y+o.h))return 'sight';
  if(!tiny&&!loose)placed.push(o);
  add(name,s,q.x,q.y,y,yaw,scale,tint);return '';
}
const tried=why=>{lost[why]=(lost[why]??0)+1;};
for(const [name,s,lat,o] of FIXED){
  const {slide=0,...rest}=o??{};let why='';
  search:for(let k=0;k<=slide;k+=.5)for(const d of slide?[0,-2.5,2.5,-5,5]:[0]){why=put(name,s+d,lat+Math.sign(lat)*k,rest);if(!why)break search;}
  if(why)console.log('놓지 못함',name,s,lat,why);
}
{const {x,z,yaw,scale}=ARCH,q=near(x,z,300),o=box(x,z,yaw,size.arch,scale,40);if(wallGap(o)<6)throw Error('돌 아치가 벽에 가깝다');add('arch',q.s,x,z,SEA-2,yaw,scale,0);for(const k of [-29,26,-41,40]){const c=[Math.sin(yaw),-Math.cos(yaw)];shoals.push([round(x+c[0]*k*scale,1),round(z+c[1]*k*scale,1),12,1,0]);}}
GULLS.forEach(([s,lat,h],i)=>{const q=offsetPointAt(track,s,lat);add('gulls-'+'ab'[i%2],s,q.x,q.y,h,i*1.9,1.15,0);});
const report=[];
for(const {name,from,to,side,count,models,d:[d0,d1],scale=[.85,1.15],tints=[0],power=1,turn=3.1416,...more} of SCATTER){
  let made=0;
  for(let n=0;n<count;n++)for(let k=0;k<12;k++){
    const s=from+(to-from)*(n+rnd())/count,m=models[Math.floor(rnd()*models.length)],q=scale[0]+(scale[1]-scale[0])*rnd(),t=(s%L+L)%L;
    const why=put(m,s,side*(poseAt(track,t).halfWidth+track.grass+WALL.thickness+d0+(d1-d0)*rnd()**power),{turn:(rnd()*2-1)*turn,scale:q,tint:tints[Math.floor(rnd()*tints.length)],gap:.2,...more});
    if(!why){made++;break;}tried(why);
  }
  report.push(name+' '+made+'/'+count);
}
console.log(report.join(' · '));
const far=FAR.map(([name,x,z,yaw,scale])=>{
  const base=name==='bay-arm'?SEA:name==='bridge'?SEA:SEA-1;
  if(name.startsWith('isle'))shoals.push([x,z,round(size[name].u1*scale*.94,1),round(size[name].v1/size[name].u1,2),round(yaw-Math.PI/2,2)]);
  return [id(name),0,x,z,base,yaw,scale,0];});
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/crescent-models/bake.mjs from tools/crescent-models/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES and FAR [model, metres along the course, x, z, ground, yaw of the front, scale, tint];
// SHOALS [x, z, radius, narrower side, turn]: rocks and islands standing in the sea, for shallow water and foam.
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const FAR=${JSON.stringify(far)};
export const SHOALS=${JSON.stringify(shoals)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-crescent-bay-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('크레센트 베이 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const used=new Set([...rows,...far].map(r=>r[0]));
console.log('자리',rows.length,'제외',JSON.stringify(lost),'시선',rays.length,'안 쓴 모델',MODELS.filter((m,i)=>!used.has(i)).map(m=>m[0]).join());
