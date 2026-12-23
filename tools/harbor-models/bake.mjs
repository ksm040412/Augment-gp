// 하버 링 배치 굽기 (개발용): plan.mjs 의 자리를 검사하고 js/render/3d/ag07-harbor-ring-sites.js 를 만든다.
//   node tools/harbor-models/bake.mjs [--check]     --check = 저장된 파일과 같은지만 확인
// 조건: 도로·잔디·벽 바깥, 도로와 코너 앞 시야·제동판·방향 화살표 시선을 막지 않음, 큰 것끼리 겹치지 않음.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Box3} from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {wallClearance} from '../../js/render/3d/ag07-ridge-terrain.js';
import {harborSightRays} from './sight.mjs';
import * as plan from './plan.mjs';

const root=new URL('../../',import.meta.url),PI=Math.PI,HARD=.75;
const track=buildTrack(JSON.parse(fs.readFileSync(new URL('data/tracks.json',root))).tracks['harbor-ring']),wrap=s=>(s%track.length+track.length)%track.length;
const file=fs.readFileSync(new URL('art/ag07/harbor-ring-models.glb',root)),kit=(await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'')).scene;
const names=[],box={};for(const o of kit.children){const n=o.userData.name??o.name;kit.updateMatrixWorld(true);names.push(n);box[n]=new Box3().setFromObject(o);}
const MODELS=names.filter(n=>!n.endsWith('-far')).map(n=>[n,names.includes(n+'-far')?n+'-far':plan.DECOR.includes(n)?null:n]);
const id=n=>{const i=MODELS.findIndex(m=>m[0]===n);if(i<0)throw Error('모델 없음 '+n);return i;};
const round=(x,n=2)=>+x.toFixed(n)+0;
// 겹침 검사에 쓰는 바닥 네모 [u0,u1,v0,v1]: 잎·붐·발판처럼 위나 옆으로 뻗은 것은 뺀다
const FOOT={jetty:[-1.7,1.7,-30,0],'sts-crane':[-15,15,-12,12],'yard-crane':null,lamp:[-.3,.3,-.3,.3],floodlight:[-.4,.4,-.4,.4],cypress:[-.9,.9,-.9,.9],'gantry-start':null,'gantry-ring':null};
const foot=n=>n in FOOT?FOOT[n]:n.startsWith('palm')||n.startsWith('tree')?[-.6,.6,-.6,.6]:[box[n].min.x,box[n].max.x,box[n].min.z,box[n].max.z];
// 시선 검사에 쓰는 네모: 나무는 잎이 시선보다 높아 줄기만 본다
const eyes=n=>n.startsWith('palm')||n.startsWith('tree')||n==='lamp'||n==='floodlight'?[-.35,.35,-.35,.35]:[box[n].min.x,box[n].max.x,box[n].min.z,box[n].max.z];
const to=(e,u,v)=>[e.x+Math.sin(e.yaw)*u+Math.cos(e.yaw)*v,e.z-Math.cos(e.yaw)*u+Math.sin(e.yaw)*v];
const corners=(e,[a,b,c,d],k=1)=>[[a,c],[b,c],[b,d],[a,d]].map(([u,v])=>to(e,u*k,v*k));
const nearest=(x,z)=>{let b=1e9;for(let i=0;i<track.count;i++){const d=Math.hypot(track.xs[i]-x,track.ys[i]-z)-track.hw[i]-track.grass-WALL.thickness;if(d<b)b=d;}return b;};
function overlap(p,q,gap){                                 // 돌아간 네모 둘
  for(const r of [p,q])for(let i=0;i<4;i++){
    const [a,b]=[r[i],r[(i+1)%4]],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1,n=[(b[1]-a[1])/L,-(b[0]-a[0])/L],f=s=>s.map(c=>c[0]*n[0]+c[1]*n[1]),A=f(p),B=f(q);
    if(Math.max(...A)+gap<=Math.min(...B)||Math.max(...B)+gap<=Math.min(...A))return false;
  }
  return true;
}
const arrows=plan.ARROWS.map(([s,side,w=2.6])=>{const q=offsetPointAt(track,s,side*(poseAt(track,s).halfWidth+track.grass+WALL.thickness+w));return [q.x,1.95,q.y];});
// 벽 밖으로 나갔다 벽보다 낮게 돌아오는 시선은 지금도 콘크리트 벽에 막혀 있으므로 뺀다
const clear=wallClearance(track);
const rays=harborSightRays(track,arrows).filter(([x,y,z,dx,dy,dz])=>{
  const n=Math.ceil(Math.hypot(dx,dz)/3);let out=false;
  for(let i=1;i<=n;i++){const t=i/n,now=clear(x+dx*t,z+dz*t,1)>-WALL.thickness;if(now!==out&&y+dy*t<WALL.height-.05)return false;out=now;}
  return true;
});
function blocked(e,[a,b,c,d],k,lo,hi){                     // 시선 하나라도 상자를 지나면 막힌 것
  const cs=corners(e,[a,b,c,d],k),x0=Math.min(...cs.map(q=>q[0])),x1=Math.max(...cs.map(q=>q[0])),z0=Math.min(...cs.map(q=>q[1])),z1=Math.max(...cs.map(q=>q[1])),sy=Math.sin(e.yaw),cy=Math.cos(e.yaw);
  for(const [x,y,z,dx,dy,dz] of rays){
    if(Math.max(x,x+dx)<x0||Math.min(x,x+dx)>x1||Math.max(z,z+dz)<z0||Math.min(z,z+dz)>z1)continue;
    const fx=x-e.x,fz=z-e.z;let t0=.001,t1=.985;
    for(const [p,v,l,h] of [[sy*fx-cy*fz,sy*dx-cy*dz,a*k,b*k],[cy*fx+sy*fz,cy*dx+sy*dz,c*k,d*k],[y,dy,lo,hi]]){
      if(Math.abs(v)<1e-9){if(p<l||p>h){t0=2;break;}continue;}
      const q=(l-p)/v,r=(h-p)/v;t0=Math.max(t0,Math.min(q,r));t1=Math.min(t1,Math.max(q,r));if(t0>t1)break;
    }
    if(t0<=t1)return true;
  }
  return false;
}
const SITES=[],placed=[],lost=[],SHADES=[],CASTERS=[],COAST=[];
const FACE={road:0,sea:PI,ahead:PI/2,back:-PI/2};
function site(name,s,e,{scale=1,tint=0,base=.05,water=false,near=false,gantry=false,decor=false,free=false}={}){
  const b=box[name];if(!b)throw Error('모델 없음 '+name);
  const small=decor||plan.DECOR.includes(name),f=foot(name),ground=f&&corners(e,f,scale);
  let why='';
  if(!gantry&&!free){
    const c=[b.min.x,b.max.x,b.min.z,b.max.z],edge=[];for(let i=0;i<=6;i++)for(let j=0;j<=6;j++)if(i%6===0||j%6===0)edge.push(to(e,(c[0]+(c[1]-c[0])*i/6)*scale,(c[2]+(c[3]-c[2])*j/6)*scale));
    const over=/^(palm|tree)/.test(name)&&b.max.y>4;       // 나무는 줄기로 잰다(잎은 5m 위에서 잔디 가장자리에 걸칠 뿐)
    if(over?nearest(e.x,e.z)<1.3:edge.some(([x,z])=>nearest(x,z)<HARD))why='벽';
    else if(ground&&!small)for(const p of placed)if(overlap(ground,p.c,near&&p.near?-.8:.25)){why='겹침 '+p.name+'@'+Math.round(p.s);break;}
    if(!why&&blocked(e,eyes(name),scale,base-1,base+(b.max.y)*scale))why='시선';
  }
  if(why){lost.push(name+'@'+Math.round(s)+' '+why);return false;}
  if(ground&&!small)placed.push({name,s,c:ground,near});
  SITES.push([id(name),round(wrap(s),1),round(e.x),round(e.z),round(base),round(e.yaw,3),round(scale),tint]);
  const c=to(e,(b.min.x+b.max.x)/2*scale,(b.min.z+b.max.z)/2*scale),w=(b.max.x-b.min.x)*scale,d=(b.max.z-b.min.z)*scale,yaw=e.yaw-PI/2;
  if(water){if(b.max.y>2.4&&nearest(...c)<70)COAST.push([round(c[0],1),round(c[1],1),round(Math.min(26,Math.max(5,w*.5)),1),round(e.yaw,2)]);}
  else if(!gantry&&!/^(walkers|bunting|lamp|flood|sts|yard|jetty|bench)/.test(name)){
    const tr=/^(palm|tree|cyp)/.test(name),r=tr?3.6*scale:0;
    SHADES.push(tr?[round(e.x-.8),round(e.z-1),round(base+.03),round(r),round(r),0,.42]:[round(c[0]),round(c[1]),round(base+.03),round(w+1.6),round(d+1.6),round(yaw,3),.5]);
  }
  if(!water&&!gantry&&/^(house|stand|pit-\d|cafe|clock|clubhouse|stack|warehouse|port-tower)/.test(name))CASTERS.push([round(c[0],1),round(c[1],1),round(w,1),round(d,1),round(Math.min(30,b.max.y*scale),1),round(-yaw,3),nearest(...c)]);
  return true;
}
function put(name,s,side,w,{turn=0,face='road',...o}={}){
  s=wrap(s);const p=poseAt(track,s),lat=o.gantry?0:side*(p.halfWidth+track.grass+WALL.thickness+w),q=offsetPointAt(track,s,lat);
  const inward=Math.atan2(-side*Math.cos(p.heading),side*Math.sin(p.heading)),along=p.heading;
  const e={x:q.x,z:q.y,yaw:(o.gantry?along+PI:face==='ahead'?along:face==='back'?along+PI:inward+FACE[face])+turn};
  if(!site(name,s,e,o))return null;
  return {on(child,u,v,{turn:t=0,...r}={}){const [x,z]=to(e,u,v);return site(child,s,{x,z,yaw:e.yaw-t},r);}};
}
const only=process.env.ZONES?.split(',');
for(const zone of ['port','breakwater','hairpin','marina','town','lastCorner'])if(!only||only.includes(zone)){const n=SITES.length;plan[zone](put);console.log(zone.padEnd(11),SITES.length-n);}
const SIGNS=[];
const sign=(x,y,z,yaw,w,h,t)=>SIGNS.push([round(x),round(y),round(z),round(yaw,3),w,h,t]);
for(const [s,side,w,y,W,H,text,face,lift=0,posts=0] of plan.SIGNS){
  const p=poseAt(track,wrap(s)),lat=side*(p.halfWidth+track.grass+WALL.thickness+w),q=offsetPointAt(track,wrap(s),lat),yaw=face==='road'?Math.atan2(-side*Math.cos(p.heading),side*Math.sin(p.heading)):p.heading+PI;
  sign(q.x+Math.cos(yaw)*lift,y,q.y+Math.sin(yaw)*lift,yaw,W,H,text);
  if(posts)sign(q.x-Math.cos(yaw)*.06,y,q.y-Math.sin(yaw)*.06,yaw+PI,W,H,text);
}
let shop=0;for(const row of SITES)if(MODELS[row[0]][0].startsWith('house-')){const n=MODELS[row[0]][0],b=box[n],D={a:10,b:10,c:11,d:11,e:10,f:9,g:12,h:10,i:9,j:11}[n.slice(-1)],[x,z]=to({x:row[2],z:row[3],yaw:row[5]},0,D/2+.14);sign(x,3.41+row[4],z,row[5],n==='house-g'?7:4.4,.55,n==='house-g'?15:plan.SHOP_SIGNS[(shop++)%8]);}
plan.ARROWS.forEach(([s],i)=>{const [x,y,z]=arrows[i];sign(x,y,z,poseAt(track,s).heading+PI-.25,2.5,1.5,s<1500||s>2000?16:17);sign(x+.05*Math.cos(poseAt(track,s).heading),y,z+.05*Math.sin(poseAt(track,s).heading),poseAt(track,s).heading-.25,2.5,1.5,18);});
const FENCES=plan.FENCES,BACK=plan.BACKDROP.map(([n,...r])=>[id(n),...r]);
CASTERS.sort((a,b)=>a[6]-b[6]);const cast=CASTERS.slice(0,50).map(c=>c.slice(0,6));
SITES.sort((p,q)=>p[1]-q[1]||p[0]-q[0]||p[2]-q[2]);
const list=a=>'[\n'+a.map(r=>JSON.stringify(r)).join(',\n')+'\n]';
const text=`// Generated by node tools/harbor-models/bake.mjs from tools/harbor-models/plan.mjs. Do not edit by hand.
// MODELS [near, far|null]; SITES [model, lap metre, x, z, ground, yaw of the front, scale, tint]; BACKDROP [model, side, x, z, ground, yaw, scale, tint];
// FENCES [from, to, side, beyond the wall, style]; SIGNS [x, height, z, yaw, width, height, text]; SHADES [x, z, height, width, depth, yaw, strength];
// CASTERS [x, z, width, depth, height, yaw]; COAST [x, z, radius, direction]; BANDS and PLATES: see buildGround in ag07-harbor-ground.js.
export const MODELS=${JSON.stringify(MODELS)};
export const TINTS=${JSON.stringify(plan.TINTS)};
export const DECOR=${JSON.stringify(plan.DECOR)};
export const SITES=${list(SITES)};
export const BACKDROP=${list(BACK)};
export const FENCES=${JSON.stringify(FENCES)};
export const SIGNS=${list(SIGNS)};
export const SHADES=${list(SHADES)};
export const CASTERS=${list(cast)};
export const COAST=${JSON.stringify(COAST)};
export const BANDS=${list(plan.BANDS)};
export const PLATES=${list(plan.PLATES)};
`;
const path=fileURLToPath(new URL('js/render/3d/ag07-harbor-ring-sites.js',root));
if(process.argv.includes('--check')){if(text!==fs.readFileSync(path,'utf8'))throw Error('하버 링 배치를 다시 구워야 한다');console.log('배치 최신');}
else fs.writeFileSync(path,text);
console.log('자리',SITES.length,'제외',lost.length,'시선',rays.length);if(lost.length)console.log(lost.join('\n'));
