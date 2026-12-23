// Glass Gate only: ground around the course and the numbers of the glasshouse over
// the road. Plain numbers, no Three.js, so tools/glass-models can use the same rules.
import {poseAt} from '../../sim/track.js';
import {WALL} from './track-geometry.js';
import {noise} from './ag07-copper-works-land.js';

// Triangle ranges of the canonical glass-gate.glb; `triangles` guards them. Kept: the
// GLASS GATE arch, the corner arrows and the chicane posts. Not kept: arches 01 and 02.
export const SOURCE={triangles:26032,keep:[[8726,8898],[9092,11172]]};
export const GROUND={y:-.07,cell:7,reach:74};      // metres (제안)
// [name, from, to, bank height, lawn, second green, path or bare soil, share of it] (제안)
export const ZONES=[
  ['start',3300,300,1.0,0x7fae45,0x94c052,0xe3d7bd,.46],
  ['house',300,900,1.7,0x669a40,0x7eb24c,0x9c7a50,.36],
  ['flowers',900,1500,2.5,0x86bb48,0xa0cc58,0xe8d5a6,.30],
  ['pond',1500,2100,1.9,0x5a9c4d,0x74b257,0xa9a86c,.16],
  ['desert',2100,2470,2.3,0xe2bd7a,0xd3a562,0xc98a55,.34],
  ['forest',2470,2700,2.1,0x4f8038,0x679944,0x8d6f49,.28],
  ['gallery',2700,3300,1.5,0x93b54b,0xaac45a,0xd9a878,.42],
];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b);
export const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t,mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
const TONE=new Map(ZONES.map(z=>[z[0],z.slice(4,7).map(linear)])),OUTER=linear(0x7fa957);
// Value of zone column k at s, eased over 40 m where two parts meet.
function blend(track,s,k){
  const wrap=x=>(x%track.length+track.length)%track.length,a=zoneAt(wrap(s-20)),b=zoneAt(wrap(s+20));
  if(a===b)return k(a);
  const t=smooth(-20,20,(s-b[1]+track.length*1.5)%track.length-track.length/2),p=k(a),q=k(b);
  return Array.isArray(p)?mix3(p,q,t):mix(p,q,t);
}
// Nearest course point: metres beyond the outer face of the wall, distance along the lap, side (+1 right).
export function corridor(track){
  const cell=40,grid=new Map(),key=(i,j)=>i*4096+j,slack=Math.max(...track.hw)+track.grass+WALL.thickness+4;
  for(let k=0;k<track.count;k++){const c=key(Math.floor(track.xs[k]/cell),Math.floor(track.ys[k]/cell));if(!grid.has(c))grid.set(c,[]);grid.get(c).push(k);}
  return (x,z,limit=100)=>{
    const I=Math.floor(x/cell),J=Math.floor(z/cell),out={clear:limit,s:0,side:1};
    for(let r=0;(r-1)*cell<out.clear+20&&r<=Math.ceil(limit/cell)+1;r++)for(let i=I-r;i<=I+r;i++)for(let j=J-r;j<=J+r;j+=Math.abs(i-I)===r?1:2*r||1){
      for(const k of grid.get(key(i,j))??[]){
        const ax=track.xs[k],az=track.ys[k],far=out.clear+slack;if((x-ax)*(x-ax)+(z-az)*(z-az)>far*far)continue;   // cannot be nearer
        const n=(k+1)%track.count,bx=track.xs[n]-ax,bz=track.ys[n]-az;
        const t=Math.max(0,Math.min(1,((x-ax)*bx+(z-az)*bz)/(bx*bx+bz*bz))),dx=x-ax-bx*t,dz=z-az-bz*t;
        const c=Math.hypot(dx,dz)-mix(track.hw[k],track.hw[n],t)-track.grass-WALL.thickness;
        if(c<out.clear){out.clear=c;out.s=track.cum[k]+t*(track.cum[k+1]-track.cum[k]);out.side=bx*dz-bz*dx>=0?1:-1;}
      }
    }
    return out;
  };
}
// Planted banks rise away from the wall so that beds and ponds show over it. BANK is
// the baked share kept per side and 40 m of lap, lowered where a sight line needs it.
export function groundHeight(track,q,BANK){
  const row=BANK[q.side>0?1:0],p=q.s/track.length*row.length-.5,i=Math.floor(p),at=k=>row[(k%row.length+row.length)%row.length],keep=mix(at(i),at(i+1),smooth(0,1,p-i));
  return GROUND.y+blend(track,q.s,z=>z[3])*keep*smooth(1.2,20,q.clear)*(1-smooth(GROUND.reach-26,GROUND.reach-4,q.clear));
}
export function yardTone(track,x,z,s){
  const share=blend(track,s,z=>z[7]),big=noise(x/27+3,z/27+8),mid=noise(x/10,z/10+4),w=smooth(1-share-.1,1-share+.1,big*.7+mid*.3);
  const [a,b,c]=[0,1,2].map(k=>blend(track,s,q=>TONE.get(q[0])[k])),k=.93+.14*noise(x/5,z/5);
  return {color:mix3(mix3(a,b,smooth(.38,.62,noise(x/15+20,z/15))),c,w).map(v=>v*k),paved:w};
}
// Flat verge beside the asphalt: mown bands, drier or mossier with the part of the lap.
export function vergeTone(track,i,side,atWall){
  const s=track.cum[i%track.count],name=zoneAt(s)[0],[a,b,c]=[0,1,2].map(k=>blend(track,s,q=>TONE.get(q[0])[k]));
  const mown=/start|flowers|gallery/.test(name)?(Math.floor(s/12)%2?1:0):noise(s/17,side*5+9),bare=name==='desert'?.5:name==='house'?.3:.12;
  const tone=mix3(mix3(a,b,mown),c,smooth(1-bare-.15,1-bare+.15,noise(s/11+side*7,3.3))*(atWall?1:.35));
  return tone.map(v=>v*.86*(atWall?.9:1)*houseShade(track,s,side*(track.hw[i%track.count]+(atWall?track.grass:0))));
}
// Square cells between the wall and the far floor, cut into slices of the lap.
export function buildYard(track,slices,BANK){
  const near=corridor(track),{cell,reach}=GROUND,xs=[...track.xs],zs=[...track.ys],x0=Math.min(...xs)-reach-20,z0=Math.min(...zs)-reach-20;
  const nx=Math.ceil((Math.max(...xs)+reach+20-x0)/cell),nz=Math.ceil((Math.max(...zs)+reach+20-z0)/cell),pts=new Map(),lift=new Map();
  const height=(i,j)=>{const k=i*4096+j;if(!lift.has(k))lift.set(k,groundHeight(track,near(x0+i*cell,z0+j*cell,reach+20),BANK));return lift.get(k);};
  const point=(i,j)=>{
    const k=i*4096+j;if(pts.has(k))return pts.get(k);
    const x=x0+i*cell,z=z0+j*cell,q=near(x,z,reach+20),t=yardTone(track,x,z,q.s),edge=smooth(reach-24,reach,q.clear),n=[height(i-1,j)-height(i+1,j),2*cell,height(i,j-1)-height(i,j+1)],l=Math.hypot(...n);
    const p={x,y:height(i,j),z,n:n.map(v=>v/l),color:mix3(t.color.map(c=>c*(1-.16*smooth(5,0,Math.abs(q.clear)))),OUTER,edge),paved:t.paved*(1-edge)};
    pts.set(k,p);return p;
  };
  const out=Array.from({length:slices},()=>({pos:[],nor:[],col:[],idx:[],ids:new Map()}));
  // Only cells that can lie inside `reach` are measured.
  const wide=reach+track.grass+WALL.thickness+Math.max(...track.hw)+cell,seen=new Uint8Array(nx*nz);
  for(let k=0;k<track.count;k+=4)for(let i=Math.max(0,Math.floor((track.xs[k]-wide-x0)/cell)-1);i<=Math.min(nx-1,Math.floor((track.xs[k]+wide-x0)/cell)+1);i++){
    const a=Math.max(0,Math.floor((track.ys[k]-wide-z0)/cell)-1),b=Math.min(nz-1,Math.floor((track.ys[k]+wide-z0)/cell)+1);seen.fill(1,i*nz+a,i*nz+b+1);
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    if(!seen[i*nz+j])continue;
    const c=near(x0+(i+.5)*cell,z0+(j+.5)*cell,reach+20);if(c.clear>=reach||c.clear<-cell)continue;
    const g=out[Math.min(slices-1,Math.floor(c.s/track.length*slices))],id=[[i,j],[i,j+1],[i+1,j+1],[i+1,j]].map(([a,b])=>{
      const k=a*4096+b;if(!g.ids.has(k)){const p=point(a,b);g.ids.set(k,g.pos.length/3);g.pos.push(p.x,p.y,p.z);g.nor.push(...p.n);g.col.push(...p.color,p.paved);}return g.ids.get(k);
    });
    g.idx.push(id[0],id[1],id[2],id[0],id[2],id[3]);
  }
  return out;
}
// ---- the glasshouse over the road (제안) ----
// Main ribs every `main` metres, thin ribs halfway. Feet stand `reach` metres beyond the wall.
// `eave`: along this part of the right side (inside of turn 4) the drivers look across the bend, so
// the shell ends in an eave about 5 m up instead of standing on feet.
export const HOUSE={from:336,to:896,main:16,rise:21,reach:19,steps:18,eave:760,portal:{half:4.5,rise:12.5}};
export const houseSteps=(s,portal=false)=>s<HOUSE.eave?HOUSE.steps:HOUSE.steps-(portal?2:1);   // last step that is built
export const SHADE={rib:.13,thin:.07,bar:.06,all:.04,skew:.55,gap:5.2};   // darker by at most a fifth, no bright lines
// Point of the shell: t 0 (left foot) → 1 (right foot). `inset` moves the inner chord in.
export function shellPoint(track,s,t,inset=0,portal=false){
  const p=poseAt(track,s),foot=p.halfWidth+track.grass+WALL.thickness+(portal?HOUSE.portal.half:HOUSE.reach)-inset,rise=(portal?HOUSE.portal.rise:HOUSE.rise)-inset,a=Math.PI*(1-t);
  const u=foot*Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**.86,h=GROUND.y+rise*Math.sin(a)**.8;
  return [p.x-Math.sin(p.heading)*u,h,p.y+Math.cos(p.heading)*u];
}
const line=(x,step,width)=>{const d=Math.abs(x/step-Math.round(x/step))*step;return 1-smooth(width*.35,width,d);};
// Fixed pale roof pattern: 1 = no shade. The asphalt shader in ag07-glass-gate.js repeats this rule.
export function houseShade(track,s,u){
  const e=smooth(HOUSE.from-2,HOUSE.from+6,s)*(1-smooth(HOUSE.to-6,HOUSE.to+2,s));if(!e)return 1;
  const p=s-HOUSE.from+u*SHADE.skew;return 1-e*(SHADE.all+Math.max(SHADE.rib*line(p,HOUSE.main,1.1),SHADE.thin*line(p+HOUSE.main/2,HOUSE.main,.8)));
}
