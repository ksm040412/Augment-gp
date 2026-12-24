// 리지 파크 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-ridge-park-sites.js 를 만든다.
//   node tools/ridge-models/bake.mjs           # 다시 만들기
//   node tools/ridge-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 앞 도로·제동판·코너 정점 시선을 막지 않음, 기존 시설·서로와 겹치지 않음.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {LAKE,WATER,RIVER,arrowPlaces,corridor,heightAt,pins} from '../../js/render/3d/ag07-ridge-land.js';
import {parkSightRays} from './sight.mjs';
import {TINTS,FIXED,SCATTER,PEAKS,SHAFTS,VIEWS} from './plan.mjs';
const root=new URL('../../',import.meta.url),read=p=>fs.readFileSync(new URL(p,root)),open=async p=>{const b=read(p);return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const kit=await open('art/ag07/ridge-park-models.glb'),track=buildTrack(JSON.parse(read('data/ag07-courses.json')).tracks['ridge-park']);
let old;(await open('art/ag07/courses/ridge-park.glb')).traverse(o=>{if(o.isMesh)old=o.geometry;});
const src={position:old.attributes.position.array,index:old.index.array},arrows=arrowPlaces(src.position,src.index);
const near=corridor(track),list=pins(track,arrows),L=track.length,ground=(x,z)=>heightAt(x,z,near(x,z,600),L,list),names=[],size={};
const TRIM=/^(blossom|fern|crowd|bunting|barrels|tables|hay-s|bush|people|canoes)/,BACK=/^(peak|ridge-e)/;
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
const rays=parkSightRays(track,src),official=rays.length;
// 다가오는 길에서 구간 대표물이 보이게 비워 두는 시선. 대표물 자신(mark)에는 적용하지 않는다
for(const [from,to,x,z,w,h0,h1] of VIEWS.map(([a,b,s,d,...r])=>{const p=poseAt(track,s),q=offsetPointAt(track,s,Math.sign(d)*(p.halfWidth+track.grass+WALL.thickness+Math.abs(d)));return [a,b,q.x,q.y,...r];}))for(let s=from;s<=to;s+=6){
  const p=poseAt(track,(s+track.length)%track.length),dx=x-p.x,dz=z-p.y,l=Math.hypot(dx,dz);
  for(const u of [-w,-w*.6,-w*.2,w*.2,w*.6,w])for(let h=h0;h<=h1;h+=(h1-h0)/3||9)rays.push([p.x,1.5,p.y,dx-dz/l*u,h-1.5,dz+dx/l*u]);
}
const cell=40,grid=new Map();
rays.forEach(([x,y,z,dx,dy,dz],n)=>{const l=Math.hypot(dx,dz),k=Math.ceil(l/8);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)+','+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
function blocks(o,lo,hi,mark,pad=.15){
  const P=corners(o,pad),x0=Math.min(...P.map(p=>p[0])),x1=Math.max(...P.map(p=>p[0])),z0=Math.min(...P.map(p=>p[1])),z1=Math.max(...P.map(p=>p[1])),seen=new Set();
  for(let i=Math.floor(x0/cell);i<=Math.floor(x1/cell);i++)for(let j=Math.floor(z0/cell);j<=Math.floor(z1/cell);j++)for(const n of grid.get(i+','+j)??[]){
    if(seen.has(n)||mark&&n>=official)continue;seen.add(n);
    const [x,y,z,dx,dy,dz]=rays[n],fx=x-o.x,fz=z-o.z;let a=0,b=.985;
    for(const [p,d,h0,h1] of [[fx*o.c[0]+fz*o.c[1],dx*o.c[0]+dz*o.c[1],-o.hu-pad,o.hu+pad],[fx*o.s[0]+fz*o.s[1],dx*o.s[0]+dz*o.s[1],-o.hv-pad,o.hv+pad],[y,dy,lo,hi]]){
      if(Math.abs(d)<1e-9){if(p<h0||p>h1){a=2;break;}continue;}
      const l0=(h0-p)/d,l1=(h1-p)/d;a=Math.max(a,Math.min(l0,l1));b=Math.min(b,Math.max(l0,l1));if(a>b)break;
    }
    if(a<b)return true;
  }
  return false;
}
const half=[[10,1],[4.4,1],[4.4,1.1],[1.8,1.7],[1,1],[8,4],[3.2,1]],fixed=KIT['ridge-park'].rows.map(([k,s,side,o])=>{const q=offsetPointAt(track,s,side*o);return box(q.x,q.y,poseAt(track,s).heading+Math.PI/2,{u0:-half[k][0],u1:half[k][0],v0:-half[k][1],v1:half[k][1]},1,6);});
// 코너 방향 화살표 판(기존 배경 파일)도 시설처럼 비워 둔다
for(const [x,z] of arrows){const q=near(x,z,40),p=poseAt(track,q.s);fixed.push(box(x,z,p.heading+Math.PI/2,{u0:-4,u1:4,v0:-4,v1:4},1,6));}
const placed=[],rows=[],lost={},round=(x,n)=>+x.toFixed(n);let seed=20261224;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
const add=(name,s,x,z,base,yaw,scale,tint)=>rows.push([id(name),round((s+L)%L,1),round(x,2),round(z,2),round(base,2),round(Math.atan2(Math.sin(yaw),Math.cos(yaw)),3),round(scale,2),tint]);
const half2=s=>poseAt(track,((s%L)+L)%L).halfWidth+track.grass+WALL.thickness;
// d = 벽 바깥면에서 모델 앞면(origin 이면 원점)까지
function put(name,s,d,{turn=0,scale=1,tint=0,base=null,hard=false,tiny=false,over=false,origin=false,water=false,at=null,mark=false,rock=0,loose=0,sink=0,row=0,gap=.5,steep=1.1,side=Math.sign(d)||-1}={}){
  s=((s%L)+L)%L;const p=poseAt(track,s),z=size[name],lat=over?0:side*(half2(s)+Math.abs(d)+(origin?0:z.v1*scale)),q=offsetPointAt(track,s,lat),yaw=p.heading-side*Math.PI/2+turn,o=box(q.x,q.y,yaw,z,scale,z.h*scale);
  if(at){const c=near(at[0],at[1],600);add(name,c.s,at[0],at[1],base,at[2],scale,tint);placed.push(box(at[0],at[1],at[2],z,scale,z.h));return '';}
  if(over){add(name,s,q.x,q.y,base,yaw,scale,tint);return '';}
  if(wallGap(o)<(tiny?.6:1))return 'wall';
  if(fixed.some(f=>overlap(o,f,tiny?.1:.35)))return 'kit';
  if(!hard&&!loose&&placed.some(f=>overlap(o,f,tiny?.05:gap)))return 'close';
  let y=base;
  if(y===null){                                             // 네 귀퉁이와 가운데 땅 높이: 낮은 쪽에 맞추고, 너무 기울거나 물속이면 놓지 않는다
    const at=[[o.x,o.z],...corners(o,-.12*Math.min(o.hu,o.hv))].map(([x,z])=>ground(x,z)),lo=Math.min(...at),hi=Math.max(...at);
    if(lo<WATER+.35&&!rock&&!water&&s>860&&s<1720)return 'water';
    if(!rock&&!hard&&!row&&hi-lo>(steep>2?steep:o.hu>3?1.6:1.1))return 'slope';
    y=(water?WATER:rock?lo:row?hi-.1:tiny?at[0]-.04:Math.min(at[0],lo+.35))-sink*scale;
  }
  if(y+o.h>.75&&blocks(o,y+Math.min(0,z.lo*scale)-.4,y+o.h,mark))return 'sight';
  if(!tiny&&!loose)placed.push(o);
  add(name,s,q.x,q.y,y,yaw,scale,tint);return '';
}
const tried=why=>{lost[why]=(lost[why]??0)+1;};
for(const [name,s,d,o] of FIXED){
  const {slide=0,...rest}=o??{};let why='';
  search:for(let k=0;k<=slide;k+=.5)for(const e of slide?[0,-2.5,2.5,-5,5]:[0]){why=put(name,s+e,d+Math.sign(d)*k,rest);if(!why)break search;}
  if(why)console.log('놓지 못함',name,s,d,why);
}
const report=[];
for(const {name,from,to,side,count,models,d:[d0,d1],scale=[.85,1.15],tints=[0],power=1,turn=3.1416,...more} of SCATTER){
  let made=0;
  for(let n=0;n<count;n++)for(let k=0;k<12;k++){
    const s=from+(to-from)*(n+rnd())/count,m=models[Math.floor(rnd()*models.length)],q=scale[0]+(scale[1]-scale[0])*rnd();
    const why=put(m,s,side*(d0+(d1-d0)*rnd()**power),{turn:(rnd()*2-1)*turn,scale:q,tint:tints[Math.floor(rnd()*tints.length)],gap:.2,...more});
    if(!why){made++;break;}tried(why);
  }
  report.push(name+' '+made+'/'+count);
}
console.log(report.join(' · '));
const peaks=PEAKS.map(([name,x,z,yaw,scale,base])=>[id(name),x,z,base,yaw,scale]);
const shafts=SHAFTS.map(([s,d,y,w,h,turn=0])=>{const p=poseAt(track,s),q=offsetPointAt(track,s,Math.sign(d)*(half2(s)+Math.abs(d)));return [round(q.x,1),round(q.y,1),round(ground(q.x,q.y)+y,1),round(p.heading+Math.PI+turn,3),w,h];});
// 호수 가운데에서 본 산 능선 높이(탄젠트): 물에 비치는 그림
const skyline=new Array(256).fill(.03);
for(const [m,x,z,base,yaw,k] of peaks){
  const g=kit.children.find(o=>o.name===MODELS[m][0]),P=g.geometry.attributes.position,S=g.scale.x,I=g.geometry.index.array,at=i=>{const u=P.getX(i)*S*k,v=P.getZ(i)*S*k;return [x+Math.sin(yaw)*u+Math.cos(yaw)*v-LAKE.x,base+P.getY(i)*S*k-WATER,z-Math.cos(yaw)*u+Math.sin(yaw)*v-LAKE.z];};
  for(let t=0;t<I.length;t++){const a=at(I[t]),b=at(I[t%3===2?t-2:t+1]);for(let q=0;q<6;q++){const p=a.map((v,n)=>v+(b[n]-v)*q/6),l=Math.hypot(p[0],p[2]),bin=Math.floor((Math.atan2(p[2],p[0])/(2*Math.PI)+1)*256)%256;skyline[bin]=Math.max(skyline[bin],Math.min(.95,p[1]/l));}}
}
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/ridge-models/bake.mjs from tools/ridge-models/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES [model, metres along the course, x, z, ground, yaw of the front, scale, tint];
// PEAKS [model, x, z, ground, yaw, scale]; SHAFTS [x, z, ground, yaw, width, height]; SKYLINE: height of the peaks around the lake.
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const PEAKS=${JSON.stringify(peaks)};
export const SHAFTS=${JSON.stringify(shafts)};
export const SKYLINE=${JSON.stringify(skyline.map(v=>round(v,3)))};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-ridge-park-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('리지 파크 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const used=new Set([...rows,...peaks].map(r=>r[0]));
console.log('자리',rows.length,'제외',JSON.stringify(lost),'시선',official,'+',rays.length-official,'안 쓴 모델',MODELS.filter((m,i)=>!used.has(i)).map(m=>m[0]).join());
