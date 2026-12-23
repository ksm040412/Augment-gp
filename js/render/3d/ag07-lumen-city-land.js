// Lumen City only: districts, river, ground and what is kept of the old scenery.
// Plain numbers, no Three.js, so tools/lumen-models can use the same rules.
import {corridor,noise} from './ag07-copper-works-land.js';
import {offsetPoint,WALL} from './track-geometry.js';
export {corridor};

// Triangle ranges of the canonical lumen-city.glb; `triangles` guards them. From
// `kept` on: start gate, street lights over the road, braking and exit marks, arrows.
export const SOURCE={triangles:24356,kept:15806,lamps:15956,marks:21400};
// Parts of the older lumen-district file that stay: the lettered boards and the rising
// light fins of the hook (its plain towers go). [group, first triangle, end]
export const DISTRICT_KEEP=[[0,1668,1954],[1,1796,1928],[4,1142,1332],[4,1482,1682]];
export const GROUND={y:-.07,cell:6,reach:78};      // metres (제안)
// [name, from, to, light colour, rail colour] — one leading light per part of the lap (제안).
export const ZONES=[
  ['downtown',2800,400,0xffd9a0,0xb79be8],['market',400,900,0xffa860,0xc9a27e],['river',900,1500,0x8fe4ea,0x9fc6d8],
  ['park',1500,2000,0xffa3cf,0xd79abd],['transit',2000,2800,0xb99cff,0xa895e0]];
export const zoneAt=s=>ZONES.findIndex(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b);
const mix=(a,b,t)=>a+(b-a)*t,mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t)),smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
// Weights of the five parts at a lap distance, blended over 60 m so no colour jumps.
export function zoneMix(s,length,blend=30){
  const w=ZONES.map(()=>0);
  for(let i=-2;i<=2;i++)w[zoneAt(((s+i*blend/2)%length+length)%length)]+=.2;
  return w;
}
// ---- river: left of the course from 905 m to 1520 m, then away to the horizon ----
// The sheet climbs a little towards the far bank; at driver height a flat one is a hairline.
export const RIVER={from:905,to:1520,bank:9.5,farZ:372,farX:398,round:32,rise:8,y:-.05,across:7,out:[1150,1000]};
export function riverRows(track){
  const {from,to,bank,farZ,farX,round,out}=RIVER,near=[];
  let first=null,last=null;
  for(let k=0;k<track.count;k+=2){
    const s=track.cum[k];if(s<from||s>to)continue;
    const p=offsetPoint(track,k,-(track.hw[k]+track.grass+WALL.thickness+bank));near.push({x:p.x,z:p.y,s});first??=p;last=p;
  }
  const rows=[];
  for(let i=8;i>0;i--)rows.push({x:mix(first.x,out[0],i/8),z:first.y,s:from});
  rows.push(...near);
  for(let i=1;i<=9;i++)rows.push({x:mix(last.x,last.x-20,i/9),z:mix(last.y,out[1],i/9),s:to});
  const a=1236,b=1352;                             // the bend of the course: the far bank turns with it
  return rows.map(p=>{
    const t=smooth(a,b,p.s),q=t<=0?[Math.max(p.x,farX+round),farZ]:t>=1?[farX,Math.max(p.z,farZ+round)]:[farX+round-round*Math.sin(t*Math.PI/2),farZ+round-round*Math.cos(t*Math.PI/2)];
    return {x:p.x,z:p.z,s:p.s,far:q};
  });
}
export const waterHeight=t=>RIVER.y+RIVER.rise*t*t*(3-2*t)*.5+RIVER.rise*t*.5;
// Inside the river (margin > 0 shrinks it) → how far across, 0 near bank … 1 far bank; else −1.
export function riverTest(track){
  const rows=riverRows(track),all=rows.flatMap(r=>[[r.x,r.z],r.far]),range=k=>[Math.min(...all.map(p=>p[k])),Math.max(...all.map(p=>p[k]))],[x0,x1]=range(0),[z0,z1]=range(1);
  return (x,z,margin=0)=>{
    if(x<x0-margin||x>x1+margin||z<z0-margin||z>z1+margin)return -1;
    let hit=-1;
    for(let i=0;i<rows.length-1&&hit<0;i++){
      const a=rows[i],b=rows[i+1],P=[[a.x,a.z],a.far,b.far,[b.x,b.z]];let inside=true,sign=0;
      for(let k=0;k<4&&inside;k++){const p=P[k],q=P[(k+1)%4],L=Math.hypot(q[0]-p[0],q[1]-p[1]);if(L<1e-6)continue;const c=(q[0]-p[0])*(z-p[1])-(q[1]-p[1])*(x-p[0]);if(Math.abs(c)<1e-9)continue;if(sign&&Math.sign(c)!==sign)inside=false;sign=sign||Math.sign(c);}
      if(!inside)continue;
      const d=(p,q)=>{const vx=q[0]-p[0],vz=q[1]-p[1],L=vx*vx+vz*vz,t=L?Math.max(0,Math.min(1,((x-p[0])*vx+(z-p[1])*vz)/L)):0;return Math.hypot(x-p[0]-vx*t,z-p[1]-vz*t);};
      const n=d(P[0],P[3]),f=d(P[1],P[2]);hit=n/(n+f);if(margin&&Math.min(n,f)<margin)return -1;
    }
    return hit;
  };
}
export function buildWater(track){
  const rows=riverRows(track),{across}=RIVER,pos=[],idx=[],at=[];
  for(const r of rows)for(let j=0;j<=across;j++){const t=j/across;pos.push(mix(r.x,r.far[0],t),waterHeight(t),mix(r.z,r.far[1],t));at.push(t);}
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<across;j++){const a=i*(across+1)+j,b=a+across+1;idx.push(a,b,b+1,a,b+1,a+1);}
  return {pos,idx,at};
}
// Stone kerbs of both banks and the raised land of the far city, as quads [points, colour, glow].
export function buildBanks(track){
  const rows=riverRows(track),out=[],top=.34,far=RIVER.y+RIVER.rise,w=.7;
  for(let i=0;i<rows.length-1;i++){
    const a=rows[i],b=rows[i+1],n=p=>{const q=rows[Math.min(rows.length-1,rows.indexOf(p)+1)],r=rows[Math.max(0,rows.indexOf(p)-1)],L=Math.hypot(q.x-r.x,q.z-r.z)||1;return [-(q.z-r.z)/L,(q.x-r.x)/L];},na=n(a),nb=n(b);
    const s=na[0]*(a.far[0]-a.x)+na[1]*(a.far[1]-a.z)>0?1:-1,P=(p,m,d,y)=>[p.x+m[0]*s*d,y,p.z+m[1]*s*d];
    out.push([[P(a,na,-w,top),P(b,nb,-w,top),P(b,nb,0,top),P(a,na,0,top)],0x9aa3ba,0]);
    out.push([[P(a,na,-w,-.1),P(b,nb,-w,-.1),P(b,nb,-w,top),P(a,na,-w,top)],0x7f88a2,0]);
    out.push([[P(a,na,-w-.02,top-.13),P(b,nb,-w-.02,top-.13),P(b,nb,-w-.02,top-.03),P(a,na,-w-.02,top-.03)],0xa6ecf2,1]);
    if(Math.hypot(a.far[0]-b.far[0],a.far[1]-b.far[1])>.1){const A=a.far,B=b.far;out.push([[[A[0],far-.4,A[1]],[B[0],far-.4,B[1]],[B[0],far+1.5,B[1]],[A[0],far+1.5,A[1]]],0x5d6785,0],[[[A[0],far+1.5,A[1]],[B[0],far+1.5,B[1]],[B[0],far+1.8,B[1]],[A[0],far+1.8,A[1]]],0xffdc9a,1]);}
  }
  const {farX:x,farZ:z,round:r}=RIVER,y=far+1.45;
  out.push([[[x+r*.3,y,z+r*.3],[1300,y,z],[1300,y,1150],[x,y,1150]],0x394364,0]);
  return out;
}
// ---- ground ----
export const TONES={slab:0x737b94,tile:0x7b7a93,warm:0x8a7a78,wood:0x8b7167,lawn:0x467a63,moss:0x3a6a5c,floor:0x323c5a};
const T=Object.fromEntries(Object.entries(TONES).map(([k,v])=>[k,linear(v)])),LIGHT=ZONES.map(z=>linear(z[3]));
export const lightAt=(s,length)=>zoneMix(s,length).reduce((c,w,i)=>c.map((v,k)=>v+w*LIGHT[i][k]),[0,0,0]);
// Colour and [paving, lawn, road] of the ground at a world point; clear = metres beyond the wall.
export function yardTone(x,z,s,clear,length){
  const w=zoneMix(s,length),n=noise(x/15,z/15),big=noise(x/41+9,z/41+3);
  const base=[T.slab,T.warm,T.tile,T.lawn,T.slab].reduce((c,t,i)=>c.map((v,k)=>v+w[i]*t[k]),[0,0,0]);
  const green=Math.min(1,w[3]*1.2+(1-w[3])*smooth(.62,.74,big)*smooth(2,7,clear)),grass=mix3(T.lawn,T.moss,n);
  return {color:mix3(base,grass,green).map(c=>c*(.92+.16*n)),paved:1-green,lawn:green,road:(1-w[3])*(1-w[2]*.5)};
}
// Turf inside the wall: a little brighter than before everywhere, tinted by the light of each part.
export function vergeTone(track,i,atWall){
  const n=track.count,s=track.cum[i%n],l=lightAt(s,track.length),k=(atWall?.42:.2)+.12*noise(s/11,4),p=.96+.1*noise(s/6,2);
  return [0,1,2].map(j=>(T.lawn[j]*1.02+l[j]*.09*k)*p);
}
export function wallTone(s,length){const l=lightAt(s,length),w=linear(0x7f89a8);return w.map((v,k)=>v*.8+l[k]*.17);}
// Square cells between the wall and the far floor, cut into slices of the lap. pools: [x, z, r, g, b, radius].
export function buildYard(track,slices,pools=[]){
  const near=corridor(track),wet=riverTest(track),{cell,reach,y}=GROUND,xs=[...track.xs],zs=[...track.ys],x0=Math.min(...xs)-reach-20,z0=Math.min(...zs)-reach-20;
  const nx=Math.ceil((Math.max(...xs)+reach+20-x0)/cell),nz=Math.ceil((Math.max(...zs)+reach+20-z0)/cell),grid=new Map(),key=(i,j)=>i*4096+j,B=24;
  for(const p of pools){const R=p[5];for(let i=Math.floor((p[0]-R)/B);i<=Math.floor((p[0]+R)/B);i++)for(let j=Math.floor((p[1]-R)/B);j<=Math.floor((p[1]+R)/B);j++){const k=key(i+200,j+200);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(p);}}
  const pts=new Map(),point=(i,j)=>{
    const k=key(i,j);if(pts.has(k))return pts.get(k);
    const x=x0+i*cell,z=z0+j*cell,q=near(x,z,reach+20),t=yardTone(x,z,q.s,q.clear,track.length),edge=smooth(reach-26,reach,q.clear),glow=[0,0,0];
    for(const [a,b,r,g,l,R] of grid.get(key(Math.floor(x/B)+200,Math.floor(z/B)+200))??[]){const f=1-Math.hypot(x-a,z-b)/R;if(f>0){glow[0]+=r*f*f;glow[1]+=g*f*f;glow[2]+=l*f*f;}}
    const L=lightAt(q.s,track.length),haze=(1-edge)*.03;
    const p={x,z,color:mix3(t.color,T.floor,edge).map((c,k)=>c+Math.min(.34,glow[k]*.22)+L[k]*haze),band:[Math.max(0,Math.min(1,q.clear/64)),t.paved*(1-edge),t.lawn*(1-edge),t.road*(1-edge)]};
    pts.set(k,p);return p;
  };
  const out=Array.from({length:slices},()=>({pos:[],col:[],band:[],idx:[],ids:new Map()}));
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const X=x0+(i+.5)*cell,Z=z0+(j+.5)*cell,c=near(X,Z,reach+20);if(c.clear>=reach||c.clear<-cell||wet(X,Z,cell)>=0)continue;
    const g=out[Math.min(slices-1,Math.floor(c.s/track.length*slices))],id=[[i,j],[i,j+1],[i+1,j+1],[i+1,j]].map(([a,b])=>{
      const k=key(a,b);if(!g.ids.has(k)){const p=point(a,b);g.ids.set(k,g.pos.length/3);g.pos.push(p.x,y,p.z);g.col.push(...p.color);g.band.push(...p.band);}return g.ids.get(k);
    });
    g.idx.push(id[0],id[1],id[2],id[0],id[2],id[3]);
  }
  return out;
}
