// 루멘 시티 배치 굽기 (개발용): 구간 계획으로 자리를 고르고 js/render/3d/ag07-lumen-city-sites.js 를 만든다.
//   node tools/lumen-models/bake.mjs           # 다시 만들기
//   node tools/lumen-models/bake.mjs --check   # 저장된 파일과 같은지 확인
// 고르는 조건: 벽 바깥, 강 밖, 앞 도로·제동판·방향 화살표 시선을 막지 않음, 기존 시설·서로와 겹치지 않음, 노란·청록 불빛은 표지와 떨어짐.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {SITES as KIT} from '../../js/render/3d/ag07-trackside-sites.js';
import {SOURCE,GROUND,RIVER,zoneAt,DISTRICT_KEEP,corridor,riverTest,waterHeight,linear} from '../../js/render/3d/ag07-lumen-city-land.js';
import {lumenSightRays,lightMarks} from './sight.mjs';
import {TINTS,TOWER,FIXED,AFLOAT,RAIL,STREETS,SCATTER,RING,HOT,POOL} from './plan.mjs';
const root=new URL('../../',import.meta.url),glb=async p=>{const b=fs.readFileSync(new URL(p,root));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;};
const DISTRICTS=26,track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks['lumen-city']),near=corridor(track),wet=riverTest(track),slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS));
let mesh;(await glb('art/ag07/courses/lumen-city.glb')).traverse(o=>{if(o.isMesh)mesh=o;});
const src={position:mesh.geometry.attributes.position.array,index:mesh.geometry.index.array,color:mesh.geometry.attributes.color};
const kit=await glb('art/ag07/lumen-city-models.glb'),names=[],size={},TRIM=/^(petals|parkbench|walkers.|vending|planter|lamp(gold|warm|rose|lilac))$/,BACK=/^(river[abc]|skyline.)$/;
for(const o of kit.children){const b=new Box3().setFromObject(o),n=o.userData.name??o.name;names.push(n);size[n]={u:Math.max(-b.min.x,b.max.x),v0:b.min.z,v1:b.max.z,h:b.max.y};}
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>[n,TRIM.test(n)||BACK.test(n)?null:n+'-far',TRIM.test(n)?1:0]),id=n=>{const i=MODELS.findIndex(m=>m[0]===n);if(i<0)throw Error('모델 없음 '+n);return i;};
for(const [n,f] of MODELS)if(f&&!names.includes(f))throw Error('먼 모델 없음 '+n);
// ---- 바닥 네모(OBB). yaw = 정면(+v)이 보는 방향 ----
const box=(x,z,c,s,u0,u1,v0,v1,h)=>({x:x+c[0]*(u0+u1)/2+s[0]*(v0+v1)/2,z:z+c[1]*(u0+u1)/2+s[1]*(v0+v1)/2,c,s,hu:(u1-u0)/2,hv:(v1-v0)/2,h});
const seat=(name,x,z,yaw,scale)=>{const b=size[name],c=Math.cos(yaw),s=Math.sin(yaw);return box(x,z,[s,-c],[c,s],-b.u*scale,b.u*scale,b.v0*scale,b.v1*scale,b.h*scale);};
const wrap=s=>(s%track.length+track.length)%track.length,edge=s=>poseAt(track,s).halfWidth+track.grass+WALL.thickness;
const spot=(s,lat,turn)=>{const p=poseAt(track,s),q=offsetPointAt(track,s,lat);return [q.x,q.y,p.heading+turn-(lat>0?1:-1)*Math.PI/2];};
const corners=(o,g=0)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[o.x+o.c[0]*(o.hu+g)*i+o.s[0]*(o.hv+g)*j,o.z+o.c[1]*(o.hu+g)*i+o.s[1]*(o.hv+g)*j]);
function overlap(a,b,gap){
  if(Math.hypot(a.x-b.x,a.z-b.z)>Math.hypot(a.hu,a.hv)+Math.hypot(b.hu,b.hv)+gap)return false;
  const P=corners(a,gap/2),Q=corners(b,gap/2);
  for(const n of [a.c,a.s,b.c,b.s]){const f=p=>p[0]*n[0]+p[1]*n[1],p=P.map(f),q=Q.map(f);if(Math.max(...p)<Math.min(...q)||Math.max(...q)<Math.min(...p))return false;}
  return true;
}
function rim(o,f){const e=[[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]];for(const [i,j,k,l] of e){const n=Math.ceil(2*(i===k?o.hv:o.hu)/1.5)||1;for(let t=0;t<=n;t++){const u=(i+(k-i)*t/n)*o.hu,v=(j+(l-j)*t/n)*o.hv;f(o.x+o.c[0]*u+o.s[0]*v,o.z+o.c[1]*u+o.s[1]*v);}}}
const wallGap=o=>{let best=99;rim(o,(x,z)=>{best=Math.min(best,near(x,z,40).clear);});return best;},inRiver=o=>{let hit=wet(o.x,o.z)>=0;rim(o,(x,z)=>{hit||=wet(x,z)>=0;});return hit;};
// ---- 시선: 14m 칸에 나눠 담아 네모 기둥과 비교 ----
const rays=lumenSightRays(track,src),cell=14,grid=new Map();
rays.forEach(([x,y,z,dx,dy,dz],n)=>{const L=Math.hypot(dx,dz),k=Math.ceil(L/3);let last;for(let i=0;i<=k;i++){const c=Math.floor((x+dx*i/k)/cell)+','+Math.floor((z+dz*i/k)/cell);if(c!==last){if(!grid.has(c))grid.set(c,[]);grid.get(c).push(n);last=c;}}});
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
// ---- 이미 있는 것: 공용 시설, 남기는 옛 그림(문·표지·화살표·간판 탑) ----
const half=[[10,1],[4.4,1],[4.4,1.1],[1.8,1.7],[1,1],[8,4],[3.2,1]],fixed=KIT['lumen-city'].rows.map(([k,s,side,o])=>{
  const p=poseAt(track,s),q=offsetPointAt(track,s,side*o),c=[Math.cos(p.heading),Math.sin(p.heading)];return box(q.x,q.y,c,[-c[1],c[0]],-half[k][0],half[k][0],-half[k][1],half[k][1],6);});
for(let t=SOURCE.kept;t<SOURCE.triangles;t++)for(let k=0;k<3;k++){const q=src.index[t*3+k]*3,x=src.position[q],z=src.position[q+2];if(src.position[q+1]<4.5&&near(x,z,8).clear>-.6&&!fixed.some(f=>f.sign&&Math.hypot(f.x-x,f.z-z)<1))fixed.push({...box(x,z,[1,0],[0,1],-.6,.6,-.6,.6,3),sign:1});}
{
  const meta=JSON.parse(fs.readFileSync(new URL('art/ag07/lumen-district.json',root))),b=fs.readFileSync(new URL('art/ag07/lumen-district.bin',root)),bin=b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
  for(const [g,from,to] of DISTRICT_KEEP){const m=meta.groups[g],p=new Float32Array(bin,m.offset,m.vertices*3),ix=new Uint16Array(bin,m.offset+m.vertices*16,m.indices);
    for(let i=from*3;i<to*3;i++){const x=p[ix[i]*3],z=p[ix[i]*3+2];if(!fixed.some(f=>f.old&&Math.hypot(f.x-x,f.z-z)<2.2))fixed.push({...box(x,z,[1,0],[0,1],-1.6,1.6,-1.6,1.6,9),old:1});}}
}
const marks=lightMarks(src,near),apart=(a,b)=>Math.abs((a-b+track.length*1.5)%track.length-track.length/2);
const MAIN=/^(tower.|block.|parking)$/;                     // 바로 이어서 되풀이하지 않는 것
const placed=[],rows=[],lap=[],lost={},pools=[],round=(x,n)=>+x.toFixed(n);let seed=20261224;
const rnd=()=>{seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0;let t=Math.imul(seed^seed>>>13,3266489917);return ((t^t>>>16)>>>0)/4294967296;};
function add(name,d,x,z,y,yaw,scale,tint){
  rows.push([id(name),d,round(x,2),round(z,2),round(y,2),round(((yaw%6.28319)+6.28319)%6.28319,3),round(scale,2),tint,zoneAt(near(x,z,400).s)]);
  const p=POOL[name];if(p){const b=size[name],f=b.v1>3?b.v1+1:.6,[r,g,l]=linear(p[0]);pools.push([round(x+Math.cos(yaw)*f,1),round(z+Math.sin(yaw)*f,1),...[r,g,l].map(v=>round(v*p[2],3)),p[1]]);}
}
function put(name,s,lat,{turn=0,scale=1,tint=0,join=false,tiny=false,gap=.5,over=false}={}){
  s=wrap(s);const [x,z,yaw]=spot(s,lat,turn),o=seat(name,x,z,yaw,scale),g=wallGap(o);
  if(g<(tiny?.8:.95))return 'wall';
  if(HOT.test(name)&&g<7&&marks.some(m=>apart(m.s,s)<(name==='quayseat'||name==='riverlamp'?22:30)))return 'mark';
  if(inRiver(o))return 'river';
  if(fixed.some(f=>overlap(o,f,tiny?.1:.35)))return 'kit';
  if(!over&&placed.some(f=>overlap(o,f,join?-1.6:tiny?.05:gap)))return 'close';
  if(MAIN.test(name)&&lap.some(r=>r[2]*lat>0&&r[0]===name&&apart(r[1],s)<30+size[name].u&&Math.abs(r[2]-lat)<22))return 'same';
  if(o.h>.8&&blocks(o,-.5,o.h))return 'sight';
  if(!tiny&&!over)placed.push(o);
  lap.push([name,s,lat]);add(name,slice(s),x,z,GROUND.y,yaw,scale,tint);return '';
}
const LAMPS=[];for(let t=SOURCE.lamps;t<SOURCE.marks;t++){const q=src.index[t*3]*3,x=src.position[q],z=src.position[q+2];if(src.position[q+1]>6.5&&!LAMPS.some(l=>Math.hypot(l[0]-x,l[1]-z)<1))LAMPS.push([x,z]);}
const tried=why=>{lost[why]=(lost[why]??0)+1;};
// 고가 철도를 먼저 놓아 자리를 잡는다
function free(name,x,z,y,yaw,{scale=1,block=true,tint=0}={}){const o=seat(name,x,z,yaw,scale),q=near(x,z,400);if(block&&wallGap(o)<3){console.log('고가 자리 막힘',name,x);return;}if(block)placed.push(o);add(name,slice(q.s),x,z,y,yaw,scale,tint);}
for(let x=RAIL.from;x>=RAIL.to;x-=RAIL.step)if(Math.abs(x-RAIL.station)>18)free('viaduct',x,RAIL.z,GROUND.y,-Math.PI/2);
free('station',RAIL.station,RAIL.z,GROUND.y,-Math.PI/2);
// 도로 위를 두 번 건너는 지선: 가로등과 6m 넘게 떨어진 자리를 찾는다. 벽 가까이는 기둥 없는 칸을 쓴다
{
  let best=null;
  for(let s=RAIL.branch.from;s<=RAIL.branch.to;s+=1){const p=poseAt(track,s),d=[-Math.sin(p.heading),Math.cos(p.heading)],gap=Math.min(...LAMPS.map(([x,z])=>{const a=(x-p.x)*d[0]+(z-p.y)*d[1];return a>-60&&a<RAIL.branch.ahead?Math.abs((x-p.x)*d[1]-(z-p.y)*d[0]):99;}));if(!best||gap>best.gap)best={s,gap,p,d};}
  const {p,d,gap,s}=best,yaw=Math.atan2(d[1],d[0])-Math.PI/2;if(gap<5.2)throw Error('지선과 가로등이 가깝다 '+gap);
  const at=[];for(let a=-RAIL.branch.back;a<=RAIL.branch.ahead;a+=RAIL.step)at.push(a);let spans=0;
  for(const a of at){const x=p.x+d[0]*a,z=p.y+d[1]*a,o=seat('viaduct',x,z,yaw,1),post=box(x,z,o.c,o.s,-1.3,1.3,-1.6,1.6,7),open=wallGap(post)<1.5||wet(x,z)>=0||fixed.some(f=>overlap(post,f,.4))||blocks(post,-.5,7);
    if(!open)placed.push(post);if(open)spans++;add(open?'viaspan':'viaduct',slice(near(x,z,400).s),x,z,GROUND.y,yaw,1,0);if(wallGap(o)>1)placed.push({...o,rail:1});}
  for(let i=0;i<4;i++){const a=RAIL.branch.train+i*18;add(i?'traincar':'trainhead',slice(s),p.x+d[0]*a+d[1]*2,p.y+d[1]*a-d[0]*2,8.75,Math.atan2(-d[1],-d[0])+Math.PI/2+Math.PI*0,1,0);}
  console.log('지선',s+'m','가로등과',gap.toFixed(1)+'m','기둥 없는 칸',spans);
}
for(const [x0,n] of RAIL.trains)for(let i=0;i<n;i++)free(i?'traincar':'trainhead',x0+i*18,RAIL.z-2,8.75,Math.PI*1.5,{block:false});
for(const [name,s,lat,o] of FIXED){
  const {slide=0,...rest}=o??{};let why='';const side=Math.sign(lat);
  search:for(let k=0;k<=slide;k+=1)for(const d of slide?[0,-3,3,-6,6,-10,10]:[0]){why=put(name,s+d,side*(edge(wrap(s+d))+Math.abs(lat)+k),rest);if(!why)break search;}
  if(why){tried(why);if(!rest.join)console.log('놓지 못함',name,s,lat,why);}
}
let streets=0;
for(const {from,to,side,row,set} of STREETS){
  const len=wrap(to-from);let n=0,last='';
  for(let at=0;at<len;){
    let done=0;
    for(let k=0;k<set.length&&!done;k++){
      const name=set[(n+k)%set.length],b=size[name];if(name===last)continue;
      const s=from+at+b.u;if(at+b.u*2>len+6)continue;
      for(let q=0;q<=12&&!done;q+=1.5){
        const why=put(name,s,side*(edge(wrap(s))+row+q+b.v1),{tint:Math.floor(rnd()*TINTS.length),gap:1});
        if(!why){done=b.u*2+1+rnd()*2.5;last=name;n=(n+k+1)%set.length;streets++;}else tried(why);
      }
    }
    at+=done||4;
  }
}
console.log('줄지은 건물',streets);
for(const {name,from,to,count,models,lat:[l0,l1],scale=[.85,1.15],tints=[0],power=1.2,turn=3.1416,tiny=false,side:only=0} of SCATTER){
  const len=wrap(to-from)||track.length;let made=0;
  for(let n=0;n<count;n++)for(let k=0;k<14;k++){
    const s=from+len*(n+rnd())/count,side=only||(rnd()<.5?-1:1),m=models[Math.floor(rnd()*models.length)],q=scale[0]+(scale[1]-scale[0])*rnd();
    const why=put(m,s,side*(edge(wrap(s))+l0+(l1-l0)*rnd()**power+size[m].v1*q),{turn:(rnd()*2-1)*turn,scale:q,tint:tints[Math.floor(rnd()*tints.length)],tiny,gap:.25});
    if(!why){made++;break;}tried(why);
  }
  console.log(name.padEnd(8),made+'/'+count);
}
for(const [name,x,z,t,yaw,scale,part] of AFLOAT)add(name,DISTRICTS+part,x,z,waterHeight(t)+(name==='bridge'?1.2:0),yaw,scale,0);
// ---- 벽 뒤 난간: 코너 안쪽, 시선이 지나가는 자리, 표지 가까이는 비운다 ----
const FENCES=[];
for(const side of [-1,1]){
  const shut=new Set();
  for(let k=0;k<track.count;k++){const lat=side*(track.hw[k]+track.grass+WALL.thickness+.45),x=track.xs[k]-track.ty[k]*lat,z=track.ys[k]+track.tx[k]*lat,o=box(x,z,[track.tx[k],track.ty[k]],[-track.ty[k],track.tx[k]],-1.1,1.1,-.12,.12,1.7);
    if(track.curvature[k]*side>.0045||marks.some(m=>apart(m.s,track.cum[k])<14)||blocks(o,1.1,1.7)||fixed.some(f=>overlap(o,f,.1)))for(let d=-1;d<=1;d++)shut.add((k+d+track.count)%track.count);}
  let at=null;for(let k=0;k<=track.count;k++){if(k<track.count&&!shut.has(k)){at??=k;}else if(at!==null){if(k-1-at>=8)FENCES.push([at,k-1,side]);at=null;}}
}
// ---- 먼 배경 ----
const FAR=[],top=RIVER.y+RIVER.rise+1.45,back=(name,x,z,y,yaw,scale,tint)=>FAR.push([id(name),0,round(x,1),round(z,1),round(y,2),round(yaw,3),round(scale,2),tint%TINTS.length]);
const tower=near(...TOWER,200);if(tower.clear<60)throw Error('탑이 코스와 가깝다 '+tower.clear);
back('lumentower',...TOWER,GROUND.y,.4,1,0);
const front=['rivera','riverb','riverc'];
for(let i=0,x=466;x<1100;x+=65,i++)back(front[i%3],x,RIVER.farZ+12,top,-Math.PI/2,1,i);
for(let i=0,z=440;z<980;z+=65,i++)back(front[(i+1)%3],RIVER.farX+12,z,top,Math.PI,1,i+2);
for(let i=0;i<5;i++)back(i%2?'skylinea':'skylineb',520+i*150,480+(i%2)*40,top,-Math.PI/2,.85+.1*(i%3),i);
for(let i=0;i<4;i++)back(i%2?'skylineb':'skylinea',500+(i%2)*30,520+i*140,top,Math.PI,.9+.1*(i%2),i);
const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2];
RING.forEach(([name,r,n,scale,phase],j)=>{for(let i=0;i<n;i++){const a=(i+phase)*Math.PI*2/n,at=R=>[mid[0]+Math.cos(a)*R*1.16,mid[1]+Math.sin(a)*R*.9];let R=r*(1+.05*Math.sin(i*2.7+j));while(near(...at(R),240).clear<215)R+=15;const [x,z]=at(R);if(wet(x,z)>=0||(x>RIVER.farX-90&&z>RIVER.farZ-60)||(x>180&&z>620))continue;back(name,x,z,-.2,a+Math.PI,scale*(.92+.16*((i*7%5)/5)),i*3);}});
rows.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const text=`// Generated by node tools/lumen-models/bake.mjs from tools/lumen-models/plan.mjs. Do not edit by hand.
// MODELS [near, far, small decoration]; SITES [model, slice of the lap, x, z, ground, yaw of the front, scale, tint, part of the lap 0~4];
// FAR like SITES; FENCES [first point, last point, side]; POOLS [x, z, r, g, b, radius] light on the ground.
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(TINTS)};
export const SITES=[
${rows.map(r=>JSON.stringify(r)).join(',\n')}
];
export const FAR=${JSON.stringify(FAR)};
export const FENCES=${JSON.stringify(FENCES)};
export const POOLS=${JSON.stringify(pools)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-lumen-city-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('루멘 시티 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
const count={};for(const r of rows){const n=MODELS[r[0]][0];count[n]=(count[n]??0)+1;}
console.log('자리',rows.length,JSON.stringify(count),'제외',JSON.stringify(lost),'시선',rays.length,'난간',FENCES.length,'먼 배경',FAR.length,'안 쓴 모델',MODELS.filter((m,i)=>!count[m[0]]&&!FAR.some(f=>f[0]===i)).map(m=>m[0]).join());
