// 글라스 게이트 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-glass-gate-sites.js 를 만든다.
//   node tools/glass-models/bake.mjs           # 다시 만들기
//   node tools/glass-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 앞 도로·제동판·방향 화살표 시선을 막지 않음, 남긴 표지·서로와 겹치지 않음.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SOURCE,GROUND,HOUSE,corridor,groundHeight,shellPoint} from '../../js/render/3d/ag07-glass-gate-land.js';
import {glassSightRays} from './sight.mjs';
import * as plan from './plan.mjs';
const root=new URL('../../',import.meta.url),glb=async p=>{const b=fs.readFileSync(new URL(p,root));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks['glass-gate']),near=corridor(track);
let mesh;(await glb('art/ag07/courses/glass-gate.glb')).traverse(o=>{if(o.isMesh)mesh=o;});
const src={position:mesh.geometry.attributes.position.array,index:mesh.geometry.index.array};
const kit=await glb('art/ag07/glass-gate-models.glb'),names=[],size={},LOW=3.7;
const TRIM=/^(fern|urn|reeds|lamp|walkersa|walkersb|bench|tufta|tuftb|tuftc|crates)$/,BACK=/^(hills|peaks|foresta|forestb|biome)$/;
const SOFT=/^(palm[abc]|banana|bigleaf|hibiscus|plume|tree[abc]|woods[abcp]|blossom|cypress|willow|fruit|lotus|rocks|redrocks|cact[ab]|agave|prickly|barrels)$/;   // 잎이 서로 겹쳐도 되는 것
for(const o of kit.children){                             // 전체 크기와, 시선 높이(3.7m) 아래 부분의 크기
  const n=o.userData.name??o.name,k=o.scale.x,b={u0:0,u1:0,v0:0,v1:0,h:0,low:[0,0,0,0]};
  o.traverse(m=>{if(!m.isMesh)return;const p=m.geometry.attributes.position,ix=m.geometry.index;for(let i=0;i<ix.count;i+=3){
    const q=[0,1,2].map(j=>[p.getX(ix.getX(i+j))*k,p.getY(ix.getX(i+j))*k,p.getZ(ix.getX(i+j))*k]),low=Math.min(...q.map(a=>a[1]))<LOW/.9;
    for(const [x,y,z] of q){b.u0=Math.min(b.u0,x);b.u1=Math.max(b.u1,x);b.v0=Math.min(b.v0,z);b.v1=Math.max(b.v1,z);b.h=Math.max(b.h,y);if(low){b.low[0]=Math.min(b.low[0],x);b.low[1]=Math.max(b.low[1],x);b.low[2]=Math.min(b.low[2],z);b.low[3]=Math.max(b.low[3],z);}}
  }});
  names.push(n);size[n]=b;
}
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>[n,TRIM.test(n)||BACK.test(n)?null:n+'-far',TRIM.test(n)?1:0]),id=n=>{const i=MODELS.findIndex(m=>m[0]===n);if(i<0)throw Error('모델 없음 '+n);return i;};
for(const [n,f] of MODELS)if(f&&!names.includes(f))throw Error('먼 모델 없음 '+n);
// ---- 바닥 네모(OBB) ----
const box=(x,z,c,s,u0,u1,v0,v1,h)=>({x:x+c[0]*(u0+u1)/2+s[0]*(v0+v1)/2,z:z+c[1]*(u0+u1)/2+s[1]*(v0+v1)/2,c,s,hu:(u1-u0)/2,hv:(v1-v0)/2,h});
function frame(s,lat,turn){const p=poseAt(track,s),q=offsetPointAt(track,s,lat),a=p.heading+turn,k=lat>0?1:-1,dx=k*Math.sin(a),dz=-k*Math.cos(a);return [q.x,q.y,[dz,-dx],[dx,dz]];}
const corners=(o,g=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[o.x+o.c[0]*(o.hu+g)*i+o.s[0]*(o.hv+g)*j,o.z+o.c[1]*(o.hu+g)*i+o.s[1]*(o.hv+g)*j]);
function overlap(a,b,gap){
  if(Math.hypot(a.x-b.x,a.z-b.z)>Math.hypot(a.hu,a.hv)+Math.hypot(b.hu,b.hv)+Math.max(0,gap))return false;
  const P=corners(a,gap/2),Q=corners(b,gap/2);
  for(const n of [a.c,a.s,b.c,b.s]){const f=p=>p[0]*n[0]+p[1]*n[1],p=P.map(f),q=Q.map(f);if(Math.max(...p)<Math.min(...q)||Math.max(...q)<Math.min(...p))return false;}
  return true;
}
function wallGap(o){
  let best=99;for(const [i,j,k,l] of [[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]]){const n=Math.ceil(2*(i===k?o.hv:o.hu)/1.5)||1;for(let t=0;t<=n;t++){const u=(i+(k-i)*t/n)*o.hu,v=(j+(l-j)*t/n)*o.hv;best=Math.min(best,near(o.x+o.c[0]*u+o.s[0]*v,o.z+o.c[1]*u+o.s[1]*v,40).clear);}}
  return best;
}
// ---- 시선: 40m 칸에 나눠 담아 네모 기둥과 비교 ----
const rays=glassSightRays(track,src),cell=40,grid=new Map();
rays.forEach(([x,y,z,dx,dy,dz],n)=>{const L=Math.hypot(dx,dz),k=Math.ceil(L/8);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)*4096+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
function blocks(o,lo,hi,pad=.12){
  const P=corners(o,pad),x0=Math.min(...P.map(p=>p[0])),x1=Math.max(...P.map(p=>p[0])),z0=Math.min(...P.map(p=>p[1])),z1=Math.max(...P.map(p=>p[1])),seen=new Set();
  for(let i=Math.floor(x0/cell);i<=Math.floor(x1/cell);i++)for(let j=Math.floor(z0/cell);j<=Math.floor(z1/cell);j++)for(const n of grid.get(i*4096+j)??[]){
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
// ---- 언덕 높이: 벽 위로 지나는 시선을 땅이 막는 곳만 낮춘다 ----
const BINS=Math.round(track.length/40),BANK=[Array(BINS).fill(1),Array(BINS).fill(1)];
{
  const map=new Map(),at=(x,z)=>{const k=Math.round(x/2)*8192+Math.round(z/2);let q=map.get(k);if(!q)map.set(k,q=near(Math.round(x/2)*2,Math.round(z/2)*2,90));return q;};
  for(let pass=0,hit=1;pass<8&&hit;pass++){
    const bad=new Set();hit=0;
    for(const [x,y,z,dx,dy,dz] of rays){
      const L=Math.hypot(dx,dz),n=Math.ceil(L/2);let walled=false;const over=[];
      for(let i=1;i<n;i++){const t=i/n,q=at(x+dx*t,z+dz*t),h=y+dy*t;if(q.clear<-2)continue;if(q.clear<1.5){if(h<WALL.height-.02)walled=true;continue;}if(h<groundHeight(track,q,BANK)+.12)over.push(q);}
      if(!walled)for(const q of over){hit++;const b=Math.floor(q.s/track.length*BINS)%BINS;for(const d of [0,1,-1])bad.add((q.side>0?1:0)*1000+(b+d+BINS)%BINS);}
    }
    for(const k of bad){const row=BANK[Math.floor(k/1000)];row[k%1000]=Math.max(0,+(row[k%1000]-.2).toFixed(1));}
    console.log('언덕 시선',pass,hit);
  }
}
// ---- 남긴 표지(출발 문 기둥, 화살표, 시케인 막대)와 온실 문 기둥 ----
const fixed=[];
for(const [a,b] of SOURCE.keep)for(let t=a;t<b;t++){const q=src.index[t*3]*3,x=src.position[q],z=src.position[q+2];if(src.position[q+1]<4&&!fixed.some(f=>Math.hypot(f.x-x,f.z-z)<1))fixed.push(box(x,z,[1,0],[0,1],-.6,.6,-.6,.6,4));}
for(const s of [HOUSE.from,HOUSE.to])for(const t of [0,1]){const [x,,z]=shellPoint(track,s,t,0,true);fixed.push(box(x,z,[1,0],[0,1],-.5,.5,-.5,.5,12));}
const placed=[],rows=[],lost={},misses=[],round=(x,n)=>+x.toFixed(n);let seed=20261223,part='';
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
const wrap=s=>(s+track.length*2)%track.length;
function attempt(name,s,side,w,{turn=0,scale=1,petal=0,on=false,lift=0,back=false}={}){
  s=wrap(s);const b=size[name],tiny=TRIM.test(name),soft=SOFT.test(name),c=Math.cos(turn),n=Math.sin(turn);
  const front=Math.max(...[[b.u0,b.v0],[b.u1,b.v0],[b.u1,b.v1],[b.u0,b.v1]].map(([u,v])=>v*c+Math.abs(u*n)))*scale,lat=side*(poseAt(track,s).halfWidth+track.grass+WALL.thickness+w+front);
  const [x,z,C,S]=frame(s,lat,turn),o=box(x,z,C,S,b.u0*scale,b.u1*scale,b.v0*scale,b.v1*scale,b.h*scale),q=near(x,z,90),k=soft?.5:1,foot={...o,hu:o.hu*k,hv:o.hv*k,soft,tiny};
  if(q.clear<Math.min(20,w)*.5||wallGap(o)<.45)return 'wall';
  if(back&&q.side!==side&&q.clear<24)return 'wall';
  if(s>HOUSE.from-14&&s<HOUSE.to+14&&!part.match(/house|trims|common/))return 'house';
  // 온실 안과 밖: 유리 지붕 뼈대에 큰 것이 걸치지 않게 한다
  if(q.s>HOUSE.from-3&&q.s<HOUSE.to+3){const far=q.clear+o.hv,close=q.clear-o.hv;if(back?close<HOUSE.reach+1.5:far>HOUSE.reach-.4&&!/cascade/.test(name))return 'shell';}
  if(fixed.some(f=>overlap(foot,f,.2)))return 'sign';
  if(!on&&placed.some(f=>(!tiny||!f.soft)&&overlap(foot,f,tiny&&f.tiny?0:soft&&f.soft?.2:-.1)))return 'close';
  const slope=[-1,1].flatMap(i=>[-1,1].map(j=>groundHeight(track,near(o.x+C[0]*o.hu*.8*i+S[0]*o.hv*.8*j,o.z+C[1]*o.hu*.8*i+S[1]*o.hv*.8*j,90),BANK))),middle=groundHeight(track,q,BANK);
  const base=(soft||tiny?middle:Math.min(middle,Math.max(Math.min(...slope),middle-1)))+lift;
  const low=box(x,z,C,S,b.low[0]*scale,b.low[1]*scale,b.low[2]*scale,b.low[3]*scale,0);
  if(blocks(low,base-.5,base+b.h*scale,.06))return 'sight';
  if(!on)placed.push(foot);
  rows.push([id(name),round(s,1),round(lat,2),round(base,2),round((turn%6.2832+6.2832)%6.2832,3),round(scale,2),petal]);
  return {s,w};
}
function put(name,s,side,w,o={}){
  const slide=o.slide??0;let why='';
  for(let k=0;k<=slide;k+=1)for(const d of slide?[0,-3,3,-7,7]:[0]){const r=attempt(name,s+d,side,w+k,o);if(typeof r==='object')return r;why=r;}
  lost[why]=(lost[why]??0)+1;if(slide>8)misses.push(name+'@'+s+(side<0?'L':'R')+' '+why);return null;
}
// 이어지는 칸(회랑·산책로): 옆 위치에서 잰 12m 간격으로 놓는다
function chain(name,from,to,side,w){
  let s=from,last=null;const L=11.9;
  while(s<to){
    const lat=side*(poseAt(track,s).halfWidth+track.grass+WALL.thickness+w+size[name].v1),p=offsetPointAt(track,s,lat);
    if(last&&Math.hypot(p.x-last.x,p.y-last.y)<L){s+=.25;continue;}
    const heading=poseAt(track,s).heading;if(!put(name,s,side,w,{turn:0,on:false}))lost.chain=(lost.chain??0)+1;last=p;s+=.25;
  }
}
for(const f of ['house','start','flowers','ponds','desert','gallery','common','trims']){part=f;const n=rows.length;plan[f](put,chain,rnd);console.log(f.padEnd(8),rows.length-n);}
if(misses.length)console.log('놓지 못한 큰 것',misses.join(', '));
// ---- 벽 뒤 흰 난간: 시선이 지나가는 자리는 비운다 ----
const FENCES=[];
for(const side of [-1,1]){
  const shut=new Set();
  for(let k=0;k<track.count;k++){const lat=side*(track.hw[k]+track.grass+WALL.thickness+.4),o=box(track.xs[k]-track.ty[k]*lat,track.ys[k]+track.tx[k]*lat,[track.tx[k],track.ty[k]],[-track.ty[k],track.tx[k]],-1.1,1.1,-.06,.06,2);
    if(track.curvature[k]*side>.0045||blocks(o,1.25,2.36,.05)||fixed.some(f=>overlap(o,f,.1)))for(let d=-1;d<=1;d++)shut.add((k+d+track.count)%track.count);}
  let at=null;for(let k=0;k<=track.count;k++){if(k<track.count&&!shut.has(k)){at??=k;}else if(at!==null){if(k-1-at>=6)FENCES.push([at,k-1,side]);at=null;}}
}
const FAR=[],mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2];
plan.RING.forEach(([name,r,n,scale,phase],j)=>{for(let i=0;i<n;i++){const a=(i+phase)*Math.PI*2/n,at=R=>[mid[0]+Math.cos(a)*R*1.12,mid[1]+Math.sin(a)*R*.9];let R=r*(1+.05*Math.sin(i*2.7+j));while(near(...at(R),200).clear<130)R+=15;const [x,z]=at(R);if(j===2&&plan.DOMES.some(d=>Math.hypot(d[0]-x,d[1]-z)<95))continue;FAR.push([id(name),round(x,1),round(z,1),round(-a-Math.PI/2,3),round(scale*(.88+.24*((i*7%5)/5)),2),-.4]);}});
for(const [x,z,scale] of plan.DOMES)FAR.push([id('biome'),x,z,round(Math.atan2(mid[0]-x,mid[1]-z),3),scale,-.4]);
for(const [x,z,scale,name] of plan.INNER){const c=near(x,z,200).clear;if(c<62*scale+8)console.log('안쪽 배경이 가깝다',name,x,z,c.toFixed(0));FAR.push([id(name),x,z,round(Math.atan2(mid[0]-x-1,-z),3),scale,-.4]);}
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/glass-models/bake.mjs from tools/glass-models/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES [model, metres along the course, lateral, ground, turn, scale, flower colour];
// FAR [model, x, z, turn, scale, ground]; FENCES [first point, last point, side]; BANK share of the planted bank kept, left and right.
export const MODELS=${JSON.stringify(MODELS)};
export const PETALS=${JSON.stringify(plan.PETALS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const FAR=${JSON.stringify(FAR)};
export const FENCES=${JSON.stringify(FENCES)};
export const BANK=${JSON.stringify(BANK)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-glass-gate-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('글라스 게이트 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const count={};for(const r of rows){const n=MODELS[r[0]][0];count[n]=(count[n]??0)+1;}
console.log('자리',rows.length,JSON.stringify(count),'제외',JSON.stringify(lost),'시선',rays.length,'난간',FENCES.length,'안 쓴 모델',MODELS.filter((m,i)=>!count[m[0]]&&!FAR.some(f=>f[0]===i)).map(m=>m[0]).join());
