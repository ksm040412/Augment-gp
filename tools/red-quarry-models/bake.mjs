// 레드 쿼리 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-red-quarry-sites.js 를 만든다.
//   node tools/red-quarry-models/bake.mjs           # 다시 만들기
//   node tools/red-quarry-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 앞 도로·제동판 시선을 막지 않음, 기존 시설·서로와 겹치지 않음. 높이는 게임과 같은 지형 계산을 쓴다.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {corridor,heightAt,riverAt} from '../../js/render/3d/ag07-red-quarry-land.js';
import {quarrySightRays} from './sight.mjs';
import {TINTS,ARCH,BRIDGES,FIXED,STREETS,SCATTER,RING,LONE,OPEN} from './plan.mjs';
const root=new URL('../../',import.meta.url),glb=async p=>{const b=fs.readFileSync(new URL(p,root));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks['red-quarry']),near=corridor(track);
const kit=await glb('art/ag07/red-quarry-models.glb'),names=[],size={},TRIM=/^(strawa|strawb|pebbles|crew|cones|cratesq|drumsq|pole)$/,BACK=/^(range|lone)/,ROCK=/^(cliff|lowcliff|mesa|bench|spire|lone)/;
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
const rays=quarrySightRays(track),cell=40,grid=new Map();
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
// ---- 이미 있는 것: 공용 시설 ----
const half=[[10,1],[4.4,1],[4.4,1.1],[1.8,1.7],[1,1],[8,4],[3.2,1]],pads=[],fixed=KIT['red-quarry'].rows.map(([k,s,side,o,b])=>{
  const p=poseAt(track,s),q=offsetPointAt(track,s,side*o),c=[Math.cos(p.heading),Math.sin(p.heading)];pads.push([q.x,q.y,b]);return box(q.x,q.y,c,[-c[1],c[0]],-half[k][0],half[k][0],-half[k][1],half[k][1],6);});
const height=(x,z)=>heightAt(x,z,near(x,z,260),pads);
// 놓을 높이: 바닥 네모 안에서 가장 낮은 땅(바위는 조금 더 묻는다)
const ground=(o,rock)=>{let h=1e9;for(const i of [-1,-.5,0,.5,1])for(const j of [-1,-.5,0,.5,1])h=Math.min(h,height(o.x+o.c[0]*o.hu*i+o.s[0]*o.hv*j,o.z+o.c[1]*o.hu*i+o.s[1]*o.hv*j));return h-(rock?.25:0);};
const placed=[],rows=[],lost={},round=(x,n)=>+x.toFixed(n);let seed=20261224;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
const add=(name,s,lat,base,turn,scale,tint)=>rows.push([id(name),round((s+track.length)%track.length,1),round(lat,2),round(base,2),round((turn+6.28318)%6.28318,3),round(scale,2),tint]);
function put(name,s,lat,{turn=0,scale=1,tint=0,join=false,hard=false,tiny=false,gap=.5,show=null}={}){
  s=(s+track.length)%track.length;
  if(s>OPEN[0]&&s<OPEN[1]&&lat*OPEN[2]>0&&Math.abs(lat)<70&&size[name].h*scale>OPEN[3])return 'view';
  const rock=ROCK.test(name),o=place(name,s,lat,turn,scale);
  if(wallGap(o)<(tiny?.6:hard?1.2:.95))return 'wall';
  if(fixed.some(f=>overlap(o,f,tiny?.1:.35)))return 'kit';
  const at=ground(o,rock);
  if(!hard&&placed.some(f=>overlap(o,f,rock&&f.rock?-Math.max(0,-gap)*2:join?-1.6:tiny?.05:Math.max(.25,gap))))return 'close';
  if(!rock&&riverAt(o.x,o.z).d<riverAt(o.x,o.z).half+3)return 'river';
  if(at<-1.6&&!rock)return 'slope';
  if(o.h+at>.75&&blocks(o,at-.5,at+o.h))return 'sight';
  if(show){const q=place(show,s,lat-.4*Math.sign(lat),.5,1);if(wallGap(q)<1||blocks(q,at,at+.35+q.h))return 'sight';add(show,s,lat-.4*Math.sign(lat),at+.35,.5,1,0);}
  o.rock=rock;if(!tiny)placed.push(o);
  add(name,s,lat,at,turn,scale,tint);
  return '';
}
// ---- 도로 위를 지나는 것: 기둥 자리만 막아 둔다. 실제 시선은 검사가 삼각형으로 잰다 ----
for(const [name,s,a,b,w] of [['arch',ARCH,18.6,43,9],...BRIDGES.map(r=>[...r,3.4])]){
  const p=poseAt(track,s),c=[Math.cos(p.heading),Math.sin(p.heading)];
  for(const k of [-1,1]){const q=offsetPointAt(track,s,k*(a+b)/2);placed.push({...box(q.x,q.y,c,[-c[1],c[0]],-w,w,-(b-a)/2-1,(b-a)/2+1,16),leg:true});}
  add(name,s,0,-.07,0,1,0);
}
const tried=(name,s,lat,why)=>{lost[why]=(lost[why]??0)+1;};
for(const [name,s,lat,o] of FIXED){
  const {slide=0,step=0,...rest}=o??{};let why='';
  search:for(let k=0;k<=slide;k+=.5)for(const d of step?[0]:slide?[0,-3,3,-6,6]:[0]){why=put(name,s+d,lat+Math.sign(lat)*k,rest);if(!why)break search;}
  if(why)console.log('놓지 못함',name,s,lat,why);
}
let streets=0,tops=0;const TOP=[['diggerdig',.3],['drill',-.4],['haulerempty',.15],['digger',2.7],['lightmast',0]];
for(const {from,to,side,row,set,tight,scale:big=1,top} of STREETS){
  const len=(to-from+track.length)%track.length;let n=0,last='';
  for(let at=0;at<len;){
    let done=0;
    for(let k=0;k<set.length&&!done;k++){
      const name=set[(n+k)%set.length],b=size[name],rock=ROCK.test(name),scale=big*(rock?.88+.26*rnd():1);if(name===last&&set.length>1)continue;
      const s=from+at+b.u*scale,turn=rock&&!top?(rnd()-.5)*.24:0;if(at+b.u*scale*2>len+8)continue;
      for(let q=0;q<=12&&!done;q+=1.5){
        const lat=side*(poseAt(track,s%track.length).halfWidth+track.grass+WALL.thickness+row+q+b.v1*scale);
        const why=put(name,s,lat,{turn,scale,tint:rock?Math.floor(rnd()*4):0,gap:-tight});
        if(why){tried(name,s,lat,why);continue;}
        done=Math.max(4,b.u*scale*2-tight);last=name;n=(n+k+1)%set.length;streets++;
        if(top){                                           // 채석 벽 위의 장비
          const [m,t]=TOP[tops++%TOP.length],H=rows.at(-1)[3]+[20.4,17,23.8,10.2]['abcd'.indexOf(name.at(-1))]*scale;
          add(m,s+(rnd()-.5)*8,lat+side*(b.v1*0+15.6*scale),H,t,1,0);
        }
      }
    }
    at+=done||4;
  }
}
console.log('줄지은 바위·벽',streets,'벽 위 장비',tops);
for(const {name,from,to,count,models,lat:[l0,l1],scale=[.85,1.15],tints=[0],power=1.2,turn=3.1416,tiny=false} of SCATTER){
  const len=(to-from+track.length)%track.length;let made=0;
  for(let n=0;n<count;n++)for(let k=0;k<14;k++){
    const s=from+len*(n+rnd())/count,side=rnd()<.5?-1:1,hw=poseAt(track,s%track.length).halfWidth,m=models[Math.floor(rnd()*models.length)],q=scale[0]+(scale[1]-scale[0])*rnd();
    const why=put(m,s,side*(hw+track.grass+WALL.thickness+l0+(l1-l0)*rnd()**power+size[m].v1*q),{turn:(rnd()*2-1)*turn,scale:q,tint:tints[Math.floor(rnd()*tints.length)],tiny,gap:.25});
    if(!why){made++;break;}tried(m,s,0,why);
  }
  console.log(name.padEnd(8),made+'/'+count);
}
// ---- 먼 배경 ----
const FAR=[],mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2];
RING.forEach(([name,r,n,scale,phase],j)=>{for(let i=0;i<n;i++){const a=(i+phase)*Math.PI*2/n,at=R=>[mid[0]+Math.cos(a)*R*1.12,mid[1]+Math.sin(a)*R*.94];let R=r*(1+.06*Math.sin(i*2.7+j));while(near(...at(R),340).clear<330)R+=15;const [x,z]=at(R);FAR.push([id(name),round(x,1),round(Math.min(6,height(x,z)),1),round(z,1),round(-a-Math.PI/2,3),round(scale*(.9+.24*((i*7%5)/5)),2),0]);}});
for(const [name,x,z,turn,scale,tint] of LONE){
  const b=size[name],c=[Math.cos(turn),-Math.sin(turn)],o=box(x,z,c,[-c[1],c[0]],-b.u*scale,b.u*scale,b.v0*scale,b.v1*scale,b.h*scale),r=riverAt(o.x,o.z);
  if(wallGap(o)<8||placed.some(f=>f.rock&&overlap(o,f,-6))||r.d<r.half+Math.min(o.hu,o.hv)-4){console.log('놓지 못함',name,x,z,'벽',wallGap(o).toFixed(0),'강',(r.d-r.half).toFixed(0));continue;}
  FAR.push([id(name),x,round(ground(o,true)-1,1),z,turn,scale,tint]);
}
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/red-quarry-models/bake.mjs from tools/red-quarry-models/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES [model, metres along the course, lateral, ground, turn, scale, tint];
// FAR [model, x, ground, z, turn, scale, tint].
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const FAR=${JSON.stringify(FAR)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-red-quarry-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('레드 쿼리 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const count={};for(const r of rows){const n=MODELS[r[0]][0];count[n]=(count[n]??0)+1;}
console.log('자리',rows.length,JSON.stringify(count),'제외',JSON.stringify(lost),'시선',rays.length,'안 쓴 모델',MODELS.filter((m,i)=>!count[m[0]]&&!FAR.some(f=>f[0]===i)).map(m=>m[0]).join());
