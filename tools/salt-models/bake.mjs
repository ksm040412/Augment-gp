// 솔트 런 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-salt-run-sites.js 를 만든다.
//   node tools/salt-models/bake.mjs           # 다시 만들기
//   node tools/salt-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 앞 도로·제동판 시선을 막지 않음, 기존 시설·서로와 겹치지 않음.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {GROUND,plainHeight} from '../../js/render/3d/ag07-salt-run-land.js';
import {corridor} from '../../js/render/3d/ag07-copper-works-land.js';
import {saltSightRays} from './sight.mjs';
import {TINTS,FIXED,POLES,LINES,CLEAR,OPEN,SCATTER,FILL,RING} from './plan.mjs';
const root=new URL('../../',import.meta.url),raw=fs.readFileSync(new URL('art/ag07/salt-run-models.glb',root)),kit=(await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')).scene;
const track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks['salt-run']),near=corridor(track),len=(a,b)=>((b-a)%track.length+track.length)%track.length||track.length;
const names=[],size={},BACK=/^range/;
for(const o of kit.children){const b=new Box3().setFromObject(o),n=o.userData.name??o.name;names.push(n);size[n]={u:Math.max(-b.min.x,b.max.x),v0:b.min.z,v1:b.max.z,h:b.max.y};}
for(const n of ['pole','pole-far'])size[n].u=.3;                                  // 전선은 6.9m 위라 어떤 시선도 지나지 않는다. 기둥만 잰다
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>names.includes(n+'-far')?[n,n+'-far',0]:[n,null,BACK.test(n)?0:1]),id=n=>{const i=MODELS.findIndex(m=>m[0]===n);if(i<0)throw Error('모델 없음 '+n);return i;},isTrim=n=>MODELS[id(n)][2]===1;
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
  let best=99;
  for(const [i,j,k,l] of [[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]]){const n=Math.ceil(2*(i===k?o.hv:o.hu)/1.5)||1;for(let t=0;t<=n;t++){const u=(i+(k-i)*t/n)*o.hu,v=(j+(l-j)*t/n)*o.hv;best=Math.min(best,near(o.x+o.c[0]*u+o.s[0]*v,o.z+o.c[1]*u+o.s[1]*v,40).clear);}}
  return best;
}
// ---- 시선: 40m 칸에 나눠 담아 네모 기둥과 비교 ----
const rays=saltSightRays(track),cell=40,grid=new Map();
rays.forEach(([x,,z,dx,,dz],n)=>{const k=Math.ceil(Math.hypot(dx,dz)/8);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)+','+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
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
// ---- 이미 있는 공용 시설 ----
const half=[[10,1],[4.4,1],[4.4,1.1],[1.8,1.7],[1,1],[8,4],[3.2,1]],fixed=KIT['salt-run'].rows.map(([k,s,side,o])=>{
  const p=poseAt(track,s),q=offsetPointAt(track,s,side*o),c=[Math.cos(p.heading),Math.sin(p.heading)];return box(q.x,q.y,c,[-c[1],c[0]],-half[k][0],half[k][0],-half[k][1],half[k][1],6);});
const placed=[],small=[],rows=[],lost={},round=(x,n)=>+x.toFixed(n);let seed=20261223;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;},pick=a=>a[Math.floor(rnd()*a.length)],within=([a,b])=>a+(b-a)*rnd();
const GROUNDS=/^(flat|pool|ponds)/;                                              // 낮은 바닥 모델: 작은 것은 그 위에 놓지 않는다
function put(name,s,side,row,{turn=0,face=0,scale=1,tint=0,gap=.5}={}){
  s=(s%track.length+track.length)%track.length;if(face)turn=-side*face;
  const tiny=isTrim(name)||/^(lump|shrub|rock|picket)/.test(name),lat=side*(poseAt(track,s).halfWidth+track.grass+WALL.thickness+row+Math.max(size[name].v1,turn?size[name].u*Math.abs(Math.sin(turn)):0)*scale),o=place(name,s,lat,turn,scale);
  if(wallGap(o)<.75)return 'wall';
  if(fixed.some(f=>overlap(o,f,.2)))return 'kit';
  if(placed.some(f=>overlap(o,f,tiny?.05:gap))||small.some(f=>overlap(o,f,tiny?.02:0)))return 'close';
  if(name!=='polend'&&o.h>.8&&blocks(o,GROUND.y-.3,GROUND.y+o.h))return 'sight';
  (tiny?small:placed).push(o);
  rows.push([id(name),round(s,1),round(lat,2),GROUND.y,round(turn,3),round(scale,2),tint]);return '';
}
const report=(name,made,all)=>console.log(name.padEnd(8),made+'/'+all);
for(const [s,n,side,row] of POLES){                                                // 전선은 +u 쪽: 왼쪽은 앞으로, 오른쪽은 뒤로 뻗는다
  let ok=false;for(let d=0;d<36&&!ok;d+=2){const at=[placed.length,small.length,rows.length];ok=true;
    for(let i=0;i<n&&ok;i++)ok=!put((side<0?i===n-1:i===0)?'polend':'pole',s+d+i*40,side,row,{gap:0});
    if(!ok){placed.length=at[0];small.length=at[1];rows.length=at[2];}}
  if(!ok)console.log('전신주 줄 못 놓음',s);
}
for(const [name,s,side,row,o] of FIXED){
  const {slide=0,...rest}=o??{};let why='';
  search:for(let k=0;k<=slide;k+=1)for(const d of slide?[0,-3,3,-6,6]:[0]){why=put(name,s+d,side,row+k,rest);if(!why)break search;}
  if(why)console.log('놓지 못함',name,s,side,row,why);
}
for(const {name,from,to,side,set,gap,row,turn=0,scale=[1,1],tints=[0]} of LINES){
  let made=0,all=0;for(let at=gap[0]*rnd(),n=0;at<len(from,to);at+=within(gap),n++){const q=(from+at)%track.length;if(CLEAR.some(c=>c[2]===side&&q>c[0]&&q<c[1]))continue;all++;for(let k=0;k<4;k++){const why=put(set[n%set.length],from+at+k*2.5,side,within(row)+k*.6,{turn:(rnd()*2-1)*turn,scale:within(scale),tint:/^(flag|feather)$/.test(set[n%set.length])?pick(tints):0});if(!why){made++;at+=k*2.5;break;}lost[why]=(lost[why]??0)+1;}}
  report(name,made,all);
}
for(const {name,from,to,count,models,row,scale=[.85,1.15],tints=[0],power=1.6,turn=3.1416} of SCATTER){
  let made=0;for(let n=0;n<count;n++)for(let k=0;k<14;k++){
    const why=put(pick(models),from+len(from,to)*(n+rnd())/count,rnd()<.5?-1:1,row[0]+(row[1]-row[0])*rnd()**power,{turn:(rnd()*2-1)*turn,scale:within(scale),tint:pick(tints),gap:.25});
    if(!why){made++;break;}lost[why]=(lost[why]??0)+1;
  }
  report(name,made,count);
}
let filled=0;for(const side of [-1,1]){
  const at=()=>rows.filter(r=>r[2]*side>0&&Math.abs(r[2])<41&&GROUND.y+size[MODELS[r[0]][0]].h*r[5]>1.25).map(r=>r[1]).sort((a,b)=>a-b);
  for(let pass=0;pass<3;pass++){const a=at();a.forEach((s,i)=>{const g=(a[i+1]??a[0]+track.length)-s;if(g<=FILL.gap)return;
    for(let k=0;k<30;k++){const m=pick(FILL.models);if(!put(m,s+g*(.35+.3*rnd()),side,within(FILL.row),{turn:isTrim(m)?0:rnd()*6,scale:isTrim(m)?1:within(FILL.scale),tint:m==='feather'?3+Math.floor(rnd()*4):0,gap:.2})){filled++;break;}}});}
}
console.log('메운 곳',filled);
// ---- 벽 뒤 낮은 울타리: 코너 안쪽과 시선이 지나가는 자리는 비운다 ----
const FENCES=[];
for(const side of [-1,1]){
  const shut=new Set();
  for(let k=0;k<track.count;k++){const lat=side*(track.hw[k]+track.grass+WALL.thickness+.4),x=track.xs[k]-track.ty[k]*lat,z=track.ys[k]+track.tx[k]*lat,o=box(x,z,[track.tx[k],track.ty[k]],[-track.ty[k],track.tx[k]],-1.1,1.1,-.2,.2,2);
    if(OPEN.some(c=>c[2]===side&&track.cum[k]>c[0]&&track.cum[k]<c[1])||track.curvature[k]*side>.0045||blocks(o,1.0,1.85)||fixed.some(f=>overlap(o,f,.1)))for(let d=-1;d<=1;d++)shut.add((k+d+track.count)%track.count);}
  let at=null;for(let k=0;k<=track.count;k++){if(k<track.count&&!shut.has(k)){at??=k;}else if(at!==null){if(k-1-at>=6)FENCES.push([at,k-1,side]);at=null;}}
}
const FAR=[],mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2];
RING.forEach(([name,r,n,scale,phase],j)=>{for(let i=0;i<n;i++){const a=(i+phase+.24*Math.sin(i*3.1+j))*Math.PI*2/n,at=R=>[mid[0]+Math.cos(a)*(R+500),mid[1]+Math.sin(a)*R];const R=r*(1+.06*Math.sin(i*2.7+j));const [x,z]=at(R);FAR.push([id(name),round(x,1),round(z,1),round(plainHeight(track,x,z),1),round(-a-Math.PI/2,3),round(scale*(.85+.3*((i*7%5)/5)),2),i%3]);}});
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/salt-models/bake.mjs from tools/salt-models/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES [model, metres along the course, lateral, ground, turn, scale, tint];
// FAR [model, x, z, height, turn, scale, tint]; FENCES [first point, last point, side].
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const FAR=${JSON.stringify(FAR)};
export const FENCES=${JSON.stringify(FENCES)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-salt-run-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('솔트 런 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const count={};for(const r of rows){const n=MODELS[r[0]][0];count[n]=(count[n]??0)+1;}
console.log('자리',rows.length,JSON.stringify(count),'제외',JSON.stringify(lost),'시선',rays.length,'울타리',FENCES.length,'안 쓴 모델',MODELS.filter((m,i)=>!count[m[0]]&&!FAR.some(f=>f[0]===i)).map(m=>m[0]).join());
