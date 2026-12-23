// 에어로 필드 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-aero-field-sites.js 를 만든다.
//   node tools/aero-show/bake.mjs           # 다시 만들기
//   node tools/aero-show/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 앞 도로·제동판 시선을 막지 않음, 공용 시설·서로와 겹치지 않음, 활주로·유도로 위에 건물 없음.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {landField,pavedStrips} from '../../js/render/3d/ag07-aero-field-land.js';
import {aeroSightRays} from './sight.mjs';
import {TINTS,ACCENTS,FIXED,WORLD,TAXI,SCATTER,SKYWARD,RING} from './plan.mjs';
const root=new URL('../../',import.meta.url),glb=async p=>{const b=fs.readFileSync(new URL(p,root));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks['aero-field']),land=landField(track),strips=pavedStrips(track),L=track.length;
const kit=await glb('art/ag07/aero-field-show.glb'),names=[],size={},TRIM=/^(edgelight|bluelight|papi|power|barrier|crew|flower[abc]|tuft)$/,BACK=/^(flight|balloon.|ridge.|peak.|woods|farm)$/;
for(const o of kit.children){const b=new Box3().setFromObject(o),n=o.userData.name??o.name;names.push(n);size[n]={u:Math.max(-b.min.x,b.max.x),v0:b.min.z,v1:b.max.z,h:b.max.y};}
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>[n,TRIM.test(n)||BACK.test(n)?null:n+'-far',TRIM.test(n)?1:0]),id=n=>{const i=MODELS.findIndex(m=>m[0]===n);if(i<0)throw Error('모델 없음 '+n);return i;};
for(const [n,f] of MODELS)if(f&&!names.includes(f))throw Error('먼 모델 없음 '+n);
const PLANE=/^(airliner|twinprop|light|warbird.?|biplane|jet|heli)$/,VEHICLE=/^(fueltruck|baggage|stairs|catering|pushback|bus|firetruck)$/,GREEN=/^(tree|pine|flower.|tuft)$/,GROUNDED=/^(hangarc?|shed|pit|stand|terminal|concourse|office|firehouse|tanks|tower|radar|tent|stall|bleacher|monument|flood)$/;
// ---- 바닥 네모(OBB): 도로 옆 가운데가 아니라 세계 좌표와 앞면 방향 a 로 ----
const box=(name,x,z,a,k=1)=>{const b=size[name],s=[Math.cos(a),Math.sin(a)],c=[s[1],-s[0]],m=(b.v0+b.v1)/2*k;return {x:x+s[0]*m,z:z+s[1]*m,c,s,hu:b.u*k,hv:(b.v1-b.v0)/2*k,h:b.h*k};};
const plain=(x,z,c,hu,hv,h)=>({x,z,c,s:[-c[1],c[0]],hu,hv,h});
const corners=(o,g=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[o.x+o.c[0]*(o.hu+g)*i+o.s[0]*(o.hv+g)*j,o.z+o.c[1]*(o.hu+g)*i+o.s[1]*(o.hv+g)*j]);
function overlap(a,b,gap){
  if(Math.hypot(a.x-b.x,a.z-b.z)>Math.hypot(a.hu,a.hv)+Math.hypot(b.hu,b.hv)+gap)return false;
  const P=corners(a,gap/2),Q=corners(b,gap/2);
  for(const n of [a.c,a.s,b.c,b.s]){const f=p=>p[0]*n[0]+p[1]*n[1],p=P.map(f),q=Q.map(f);if(Math.max(...p)<Math.min(...q)||Math.max(...q)<Math.min(...p))return false;}
  return true;
}
const edges=(o,f)=>{for(const [i,j,k,l] of [[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]]){const n=Math.ceil(2*(i===k?o.hv:o.hu)/1.5)||1;for(let t=0;t<=n;t++){const u=(i+(k-i)*t/n)*o.hu,v=(j+(l-j)*t/n)*o.hv;f(o.x+o.c[0]*u+o.s[0]*v,o.z+o.c[1]*u+o.s[1]*v);}}};
const wallGap=o=>{let best=999;edges(o,(x,z)=>{best=Math.min(best,land.where(x,z).clear);});return best;};
function paved(x,z,grow=0){let kind='';for(const {kind:k,mid,width} of strips)for(let i=1;i<mid.length;i++){const p=mid[i-1],q=mid[i],l=Math.hypot(q[0]-p[0],q[1]-p[1]),t=((x-p[0])*(q[0]-p[0])+(z-p[1])*(q[1]-p[1]))/l;if(t>=-grow&&t<=l+grow&&Math.abs((x-p[0])*(q[1]-p[1])-(z-p[1])*(q[0]-p[0]))/l<width/2+grow)kind=k==='runway'?k:kind||k;}return kind;}
// ---- 시선: 40m 칸에 나눠 담아 네모 기둥과 비교 ----
const rays=aeroSightRays(track),cell=40,grid=new Map();
rays.forEach(([x,,z,dx,,dz],n)=>{const D=Math.hypot(dx,dz),k=Math.ceil(D/8);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)+','+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
function blocks(o,lo,hi,pad=.12){
  const P=corners(o,pad),X=P.map(p=>p[0]),Z=P.map(p=>p[1]),seen=new Set();
  for(let i=Math.floor(Math.min(...X)/cell);i<=Math.floor(Math.max(...X)/cell);i++)for(let j=Math.floor(Math.min(...Z)/cell);j<=Math.floor(Math.max(...Z)/cell);j++)for(const n of grid.get(i+','+j)??[]){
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
const half=[[10,1],[4.4,1],[4.4,1.1],[1.8,1.7],[1,1],[8,4],[3.2,1]],fixed=KIT['aero-field'].rows.map(([k,s,side,o])=>{const p=poseAt(track,s),q=offsetPointAt(track,s,side*o);return plain(q.x,q.y,[Math.cos(p.heading),Math.sin(p.heading)],...half[k],6);});
const placed=[],rows=[],lost={},round=(x,n)=>+x.toFixed(n)||0;let seed=20261223;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
function put(name,x,z,a,{scale=1,tint=0,accent=0,tiny=false,on=false,gap=.6,hard=false}={}){
  const o=box(name,x,z,a,scale),w=land.where(x,z);
  if(wallGap(o)<(tiny?.75:1.2))return 'wall';
  if(fixed.some(f=>overlap(o,f,tiny?.1:.35)))return 'kit';
  if(!on&&placed.some(f=>(!tiny||f.h>1.2)&&overlap(o,f,tiny?.05:gap)))return 'close';
  const P=corners(o);
  if(GREEN.test(name)&&[[x,z],...P].some(p=>paved(...p,.6)))return 'paved';
  if(!PLANE.test(name)&&!TRIM.test(name)&&[[o.x,o.z],...P].some(p=>/taxi|runway/.test(paved(...p,1.5))))return 'taxi';
  // 건물은 낮은 쪽 땅에 맞춰 뜨지 않게, 비행기와 차는 가운데 높이에 세운다
  const h=GROUNDED.test(name)?Math.min(...P.map(p=>land.height(...p)))+.06:land.height(x,z)+(paved(x,z)?.1:-.02);
  if(o.h>.8&&blocks(o,h-.5,h+o.h))return 'sight';
  if(!tiny&&!on)placed.push(o);
  rows.push([id(name),round(x,2),round(z,2),round(h,2),round(((a+Math.PI)%6.28318530718+6.28318530718)%6.28318530718-Math.PI,3),round(scale,2),tint,accent,round(w.s,1)]);return '';
}
// 도로 옆 좌표 → 세계. row = 벽 바깥면에서 모델의 가장 가까운 모서리까지.
function beside(name,s,row,turn=0,scale=1){
  s=(s%L+L)%L;const side=Math.sign(row),p=poseAt(track,s),a=side>0?p.heading-Math.PI/2-turn:p.heading+Math.PI/2+turn,n=[-Math.sin(p.heading)*side,Math.cos(p.heading)*side],o=box(name,0,0,a,scale);
  const inner=Math.min(...corners(o).map(q=>q[0]*n[0]+q[1]*n[1])),lat=p.halfWidth+track.grass+WALL.thickness+Math.abs(row)-inner,q=offsetPointAt(track,s,side*lat);return [q.x,q.y,a];
}
// 터미널 탑승교 끝(u 7, v 22)에 여객기 앞문(동체 옆)을 맞춘다. 여객기가 들어갈 수 없으면 터미널도 되돌린다.
const DOCK={u:3.05,v:34.6};
function dock([x,z,a],accent){
  const body=placed.pop(),c=Math.cos(a),q=Math.sin(a),why=put('airliner',x+c*DOCK.v+q*DOCK.u,z+q*DOCK.v-c*DOCK.u,a+Math.PI,{accent});
  if(why)rows.pop();else placed.push(body);return why;
}
let missing=0;
WORLD.forEach(([name,x,z,a,o])=>{const why=put(name,x,z,a,{...o,tiny:TRIM.test(name)});if(why&&!TRIM.test(name)){missing++;console.log('놓지 못함',name,round(x,0),round(z,0),why);}});
// 큰 것부터 자리를 잡는다
const area=n=>size[n].u*(size[n].v1-size[n].v0),order=FIXED.map((f,i)=>[f,i]).sort(([p,i],[q,j])=>(q[3]?.on?0:area(q[0])>250?2:1)-(p[3]?.on?0:area(p[0])>250?2:1)||i-j);
for(const [[name,s,row,{slide=0,turn=0,...o}={}]] of order){
  let why='';const k0=Math.sign(row);
  search:for(let k=0;k<=slide;k+=1)for(const d of [0,-3,3,-6,6])for(const t of PLANE.test(name)&&k%3===2?[turn,turn-.35,turn+.35]:[turn]){const at=beside(name,s+d,row+k0*k,t);why=put(name,...at,o)||(o.dock===undefined?'':dock(at,o.dock));if(!why)break search;}
  if(why){missing++;console.log('놓지 못함',name,round(s,0),row,why);}
}
console.log('못 놓은 큰 자리',missing,'/',FIXED.length+WORLD.length);
for(const [,s0,s1,lat,width] of TAXI)for(let s=s0+5;s<s1;s+=20)for(const k of [-1,1]){const q=offsetPointAt(track,s,lat+k*(width/2+.9));const why=put('bluelight',q.x,q.y,poseAt(track,s).heading,{tiny:true});if(why)lost['bluelight '+why]=(lost['bluelight '+why]??0)+1;}
for(const {name,from,to,count,models,lat:[l0,l1],scale=[.85,1.15],tints=[0],power=1.2,turn=3.1416,tiny=false,paved:need=false} of SCATTER){
  let made=0;
  for(let n=0;n<count;n++)for(let k=0;k<14;k++){
    const s=from+(to-from)*(n+rnd())/count,side=rnd()<.5?-1:1,m=models[Math.floor(rnd()*models.length)],q=scale[0]+(scale[1]-scale[0])*rnd(),[x,z,a]=beside(m,s,side*(l0+(l1-l0)*rnd()**power),(rnd()*2-1)*turn,q);
    if(need&&!paved(x,z))continue;if(land.where(x,z).clear<l0-.3)continue;
    const why=put(m,x,z,a,{scale:q,tint:tints[Math.floor(rnd()*tints.length)],accent:Math.floor(rnd()*7),tiny,gap:.25});
    if(!why){made++;break;}lost[name+' '+why]=(lost[name+' '+why]??0)+1;
  }
  console.log(name.padEnd(8),made+'/'+count);
}
// ---- 벽 뒤 흰 울타리: 코너 안쪽, 시선, 다른 물건이 있는 자리는 비운다 ----
const FENCES=[];
for(const side of [-1,1]){
  const N=Math.floor(L/6),free=Array.from({length:N+1},(_,k)=>{const s=k*6%L,p=poseAt(track,s),lat=side*(p.halfWidth+track.grass+WALL.thickness+1.5),q=offsetPointAt(track,s,lat),o=plain(q.x,q.y,[Math.cos(p.heading),Math.sin(p.heading)],3.2,.12,2),h=land.height(q.x,q.y);
    return !(blocks(o,h+.3,h+1.5)||fixed.some(f=>overlap(o,f,.1))||placed.some(f=>overlap(o,f,.1)))&&[q.x,q.y,s];});
  let run=[];for(let k=0;k<=N;k++){if(free[k])run.push(free[k]);if(!free[k]||k===N||run.length===12){if(run.length>3)FENCES.push([round(run[0][2],1),...run.flatMap(p=>[round(p[0],2),round(p[1],2)])]);run=free[k]&&k<N?[free[k]]:[];}}
}
const FAR=[],mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2];
RING.forEach(([name,r,n,scale,phase,y],j)=>{for(let i=0;i<n;i++){const a=(i+phase)*Math.PI*2/n+.1*Math.sin(i*5+j),at=R=>[mid[0]+Math.cos(a)*R*1.14,mid[1]+Math.sin(a)*R*.88];let R=r*(1+.05*Math.sin(i*2.7+j));while(land.where(...at(R)).clear<215)R+=15;const [x,z]=at(R);
  FAR.push([id(name),round(x,1),round(z,1),y,round(Math.atan2(mid[1]-z,mid[0]-x),3),round(scale*(.92+.2*((i*7%5)/5)),2),0,i%7]);}});
for(const [name,x,z,y,a,k] of SKYWARD)FAR.push([id(name),x,z,y,a,k,0,0]);
rows.sort((p,q)=>p[8]-q[8]||p[0]-q[0]||p[1]-q[1]);
const text=`// Generated by node tools/aero-show/bake.mjs from tools/aero-show/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES [model, x, z, ground, direction, scale, tint, accent, metres along the course];
// FAR [model, x, z, height, direction, scale, tint, accent]; FENCES [metres along the course, x, z, x, z, …].
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const ACCENTS=${JSON.stringify(ACCENTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const FAR=${JSON.stringify(FAR)};
export const FENCES=${JSON.stringify(FENCES)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-aero-field-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('에어로 필드 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const count={};for(const r of rows){const n=MODELS[r[0]][0];count[n]=(count[n]??0)+1;}
console.log('자리',rows.length,JSON.stringify(count),'제외',JSON.stringify(lost),'시선',rays.length,'울타리',FENCES.length,'안 쓴 모델',MODELS.filter((m,i)=>!count[m[0]]&&!FAR.some(f=>f[0]===i)).map(m=>m[0]).join());
