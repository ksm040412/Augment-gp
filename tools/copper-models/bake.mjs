// 코퍼 웍스 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-copper-works-sites.js 를 만든다.
//   node tools/copper-models/bake.mjs           # 다시 만들기
//   node tools/copper-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 앞 도로·제동판·방향 화살표 시선을 막지 않음, 기존 시설·서로와 겹치지 않음.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {SOURCE,GROUND,corridor} from '../../js/render/3d/ag07-copper-works-land.js';
import {copperSightRays} from './sight.mjs';
import {TINTS,WIND,FIXED,STREETS,SCATTER,RING} from './plan.mjs';
const root=new URL('../../',import.meta.url),glb=async p=>{const b=fs.readFileSync(new URL(p,root));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks['copper-works']),near=corridor(track);
let mesh;(await glb('art/ag07/courses/copper-works.glb')).traverse(o=>{if(o.isMesh)mesh=o;});
const src={position:mesh.geometry.attributes.position.array,index:mesh.geometry.index.array};
const kit=await glb('art/ag07/copper-works-models.glb'),names=[],size={},TRIM=/^(barrels|pallets|crates|bollards|lamp|weeda|weedb|forklift|crew)$/,BACK=/^(skyline|hills)$/;
for(const o of kit.children){const b=new Box3().setFromObject(o),n=o.userData.name??o.name;names.push(n);size[n]={u:Math.max(-b.min.x,b.max.x),v0:b.min.z,v1:b.max.z,h:b.max.y};}
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>[n,TRIM.test(n)||BACK.test(n)?null:n+'-far',TRIM.test(n)?1:0]),id=n=>{const i=MODELS.findIndex(m=>m[0]===n);if(i<0)throw Error('모델 없음 '+n);return i;};
for(const [n,f] of MODELS)if(f&&!names.includes(f))throw Error('먼 모델 없음 '+n);
// ---- 바닥 네모(OBB) ----
const box=(x,z,c,s,u0,u1,v0,v1,h)=>({x:x+c[0]*(u0+u1)/2+s[0]*(v0+v1)/2,z:z+c[1]*(u0+u1)/2+s[1]*(v0+v1)/2,c,s,hu:(u1-u0)/2,hv:(v1-v0)/2,h});
function place(name,s,lat,turn,scale){
  const b=size[name],p=poseAt(track,s),q=offsetPointAt(track,s,lat),a=p.heading+turn,k=lat>0?1:-1,dx=k*Math.sin(a),dz=-k*Math.cos(a);
  return box(q.x,q.y,[dz,-dx],[dx,dz],-b.u*scale,b.u*scale,b.v0*scale,b.v1*scale,b.h*scale);
}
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
const rays=copperSightRays(track,src),cell=40,grid=new Map();
rays.forEach(([x,y,z,dx,dy,dz],n)=>{const L=Math.hypot(dx,dz),k=Math.ceil(L/8);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)+','+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
function blocks(o,lo,hi,pad=.12){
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
// ---- 이미 있는 것: 공용 시설, 출발 간판 다리, 방향 화살표 ----
const half=[[10,1],[4.4,1],[4.4,1.1],[1.8,1.7],[1,1],[8,4],[3.2,1]],fixed=KIT['copper-works'].rows.map(([k,s,side,o])=>{
  const p=poseAt(track,s),q=offsetPointAt(track,s,side*o),c=[Math.cos(p.heading),Math.sin(p.heading)];return box(q.x,q.y,c,[-c[1],c[0]],-half[k][0],half[k][0],-half[k][1],half[k][1],6);});
for(const lat of [-16.8,16.8]){const q=offsetPointAt(track,19,lat);fixed.push(box(q.x,q.y,[1,0],[0,1],-1.6,1.6,-1.4,1.4,10));}
for(let t=SOURCE.arrows;t<SOURCE.triangles;t++){const q=src.index[t*3]*3;const x=src.position[q],z=src.position[q+2];if(!fixed.some(f=>f.sign&&Math.hypot(f.x-x,f.z-z)<1.2))fixed.push({...box(x,z,[1,0],[0,1],-.7,.7,-.7,.7,3),sign:1});}
const MAIN=/^(hall|mill|sawtooth|boiler|smelter|silos|bigtank|freight|substation|column|furnace)$/;   // 바로 이어서 되풀이하지 않는 것
const placed=[],rows=[],lost={},round=(x,n)=>+x.toFixed(n);let seed=20261223;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
const add=(name,s,lat,base,turn,scale,tint)=>rows.push([id(name),round((s+track.length)%track.length,1),round(lat,2),round(base,2),round(turn,3),round(scale,2),tint]);
function put(name,s,lat,{turn=0,scale=1,tint=0,base=GROUND.y,join=false,hard=false,tiny=false,gap=.5,smoke=0,bridge=false,on=false}={}){
  s=(s+track.length)%track.length;
  if(bridge){                                              // 다리 기둥 자리만 막아 둔다. 실제 시선은 검사가 삼각형으로 잰다
    const p=poseAt(track,s),c=[Math.cos(p.heading),Math.sin(p.heading)];for(const k of [-1,1]){const q=offsetPointAt(track,s,k*21.6);placed.push(box(q.x,q.y,c,[-c[1],c[0]],-4,4,-4.2,5.4,14));}
    add(name,s,0,base,turn,scale,tint);return '';
  }
  const o=place(name,s,lat,turn,scale);
  if(wallGap(o)<(tiny?.75:hard?1.2:.95))return 'wall';
  if(fixed.some(f=>overlap(o,f,tiny?.1:.35)))return 'kit';
  if(!hard&&!on&&placed.some(f=>overlap(o,f,join?-1.3:tiny?.05:gap)))return 'close';
  if(!smoke&&MAIN.test(name)&&Math.abs(lat)<36&&rows.some(r=>r[2]*lat>0&&Math.abs(r[2])<36&&MODELS[r[0]][0]===name&&Math.abs((r[1]-s+track.length*1.5)%track.length-track.length/2)<34+size[name].u))return 'same';
  if(o.h>.8&&blocks(o,base-.5,base+o.h))return 'sight';
  if(!tiny&&!on)placed.push(o);
  add(name,s,lat,base,turn,scale,tint);
  if(smoke){                                               // 연기는 세계 좌표의 바람 방향으로 흐른다
    const h=size[name].h*scale-3,heading=poseAt(track,s).heading,a=lat>0?WIND+Math.PI:WIND;
    const b=place('smoke',s,lat,a-heading,smoke);if(b)add('smoke',s,lat,h+base+(name==='chimney'?1.6:3),((a-heading)%6.283+6.283)%6.283,smoke,0);
  }
  return '';
}
const tried=(name,s,lat,why)=>{lost[why]=(lost[why]??0)+1;};
for(const [name,s,lat,o] of FIXED){
  const {slide=0,...rest}=o??{};let why='';
  search:for(let k=0;k<=slide;k+=.5)for(const d of slide?[0,-3,3,-6,6]:[0]){why=put(name,s+d,lat+Math.sign(lat)*k,rest);if(!why)break search;}
  if(why)console.log('놓지 못함',name,s,lat,why);
}
let streets=0;
for(const {from,to,side,row,set} of STREETS){
  const len=(to-from+track.length)%track.length;let n=0,last='';
  for(let at=0;at<len;){
    let done=0;
    for(let k=0;k<set.length&&!done;k++){
      const name=set[(n+k)%set.length],b=size[name];if(name===last)continue;
      const s=from+at+b.u,turn=0;if(at+b.u*2>len+6)continue;
      for(let q=0;q<=9&&!done;q+=1.5){
        const lat=side*(poseAt(track,s%track.length).halfWidth+track.grass+WALL.thickness+row+q+b.v1);
        const why=put(name,s,lat,{turn,tint:Math.floor(rnd()*TINTS.length),gap:1.4});
        if(!why){done=b.u*2+2+rnd()*3;last=name;n=(n+k+1)%set.length;streets++;}else tried(name,s,lat,why);
      }
    }
    at+=done||4;
  }
}
console.log('줄지은 건물',streets);
for(const {name,from,to,count,models,lat:[l0,l1],scale=[.85,1.15],tints=[0],power=1.2,turn=3.1416,tiny=false} of SCATTER){
  const len=(to-from+track.length)%track.length;let made=0;
  for(let n=0;n<count;n++)for(let k=0;k<14;k++){
    const s=from+len*(n+rnd())/count,side=rnd()<.5?-1:1,hw=poseAt(track,s%track.length).halfWidth,m=models[Math.floor(rnd()*models.length)],q=scale[0]+(scale[1]-scale[0])*rnd();
    const why=put(m,s,side*(hw+track.grass+WALL.thickness+l0+(l1-l0)*rnd()**power+size[m].v1*q),{turn:(rnd()*2-1)*turn,scale:q,tint:tints[Math.floor(rnd()*tints.length)],tiny,gap:.25});
    if(!why){made++;break;}tried(m,s,0,why);
  }
  console.log(name.padEnd(8),made+'/'+count);
}
// ---- 벽 뒤 검은 울타리: 코너 안쪽과 시선이 지나가는 자리는 비운다 ----
const FENCES=[];
for(const side of [-1,1]){
  const shut=new Set();
  for(let k=0;k<track.count;k++){const lat=side*(track.hw[k]+track.grass+WALL.thickness+.4),x=track.xs[k]-track.ty[k]*lat,z=track.ys[k]+track.tx[k]*lat,o=box(x,z,[track.tx[k],track.ty[k]],[-track.ty[k],track.tx[k]],-1.1,1.1,-.12,.12,2);
    if(track.curvature[k]*side>.0045||blocks(o,1.25,2.42)||fixed.some(f=>overlap(o,f,.1)))for(let d=-1;d<=1;d++)shut.add((k+d+track.count)%track.count);}
  let at=null;for(let k=0;k<=track.count;k++){if(k<track.count&&!shut.has(k)){at??=k;}else if(at!==null){if(k-1-at>=6)FENCES.push([at,k-1,side]);at=null;}}
}
// ---- 옛 배경 파일의 먼 건물: 새 모델이 닿지 않는 바깥 것만 다시 칠해 쓴다 ----
const OLD=[];
{
  const {position:p,index:ix}=src,n=SOURCE.gantries,par=Array.from({length:n},(_,i)=>i),f=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i;},seen=new Map();
  for(let i=0;i<n;i++)for(let k=0;k<3;k++){const q=ix[i*3+k]*3,key=[p[q],p[q+1],p[q+2]].map(x=>x.toFixed(2)).join();if(seen.has(key))par[f(i)]=f(seen.get(key));else seen.set(key,i);}
  const count=new Map(),lo=new Map(),hi=new Map();for(let i=0;i<n;i++){const r=f(i);count.set(r,(count.get(r)??0)+1);for(let k=0;k<3;k++){const q=ix[i*3+k]*3,a=lo.get(r)??[1e9,1e9],b=hi.get(r)??[-1e9,-1e9];lo.set(r,[Math.min(a[0],p[q]),Math.min(a[1],p[q+2])]);hi.set(r,[Math.max(b[0],p[q]),Math.max(b[1],p[q+2])]);}}
  const starts=[];let last=-1;for(let i=0;i<n;i++){const r=f(i);if(r!==last&&count.get(r)===10&&hi.get(r)[0]-lo.get(r)[0]>9&&hi.get(r)[1]-lo.get(r)[1]>9)starts.push(i);last=r;}
  let kept=0;starts.forEach((a,i)=>{
    const b=starts[i+1]??n,r=f(a),[x0,z0]=lo.get(r),[x1,z1]=hi.get(r);let c=200;
    for(let i=0;i<=4;i++)for(let j=0;j<=4;j++)c=Math.min(c,near(x0+(x1-x0)*i/4,z0+(z1-z0)*j/4,200).clear);
    const o=box((x0+x1)/2,(z0+z1)/2,[1,0],[0,1],-(x1-x0)/2,(x1-x0)/2,-(z1-z0)/2,(z1-z0)/2,20);
    if(c>150&&!placed.some(q=>overlap(o,q,4))){OLD.push([a,b,(i*5+(i>>2))%6]);kept+=b-a;}
  });
  console.log('옛 건물',starts.length,'중',OLD.length,'개, 삼각형',kept);
}
const FAR=[],mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2];
RING.forEach(([name,r,n,scale,phase],j)=>{for(let i=0;i<n;i++){const a=(i+phase)*Math.PI*2/n,at=R=>[mid[0]+Math.cos(a)*R*1.16,mid[1]+Math.sin(a)*R*.86];let R=r*(1+.05*Math.sin(i*2.7+j));while(near(...at(R),240).clear<230)R+=15;const [x,z]=at(R);FAR.push([id(name),round(x,1),round(z,1),round(-a-Math.PI/2,3),round(scale*(.92+.16*((i*7%5)/5)),2),i*3%TINTS.length]);}});
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/copper-models/bake.mjs from tools/copper-models/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES [model, metres along the course, lateral, ground, turn, scale, tint];
// FAR [model, x, z, turn, scale, tint]; FENCES [first point, last point, side]; OLD [first triangle, end, wall paint] in copper-works.glb.
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const FAR=${JSON.stringify(FAR)};
export const FENCES=${JSON.stringify(FENCES)};
export const OLD=${JSON.stringify(OLD)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-copper-works-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('코퍼 웍스 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const count={};for(const r of rows){const n=MODELS[r[0]][0];count[n]=(count[n]??0)+1;}
console.log('자리',rows.length,JSON.stringify(count),'제외',JSON.stringify(lost),'시선',rays.length,'울타리',FENCES.length,'안 쓴 모델',MODELS.filter((m,i)=>!count[m[0]]&&!FAR.some(f=>f[0]===i)).map(m=>m[0]).join());
