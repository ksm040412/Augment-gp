// Ridge Park only: the alpine valley around the course in six parts (festival, deep
// forest, waterfall canyon, glacier lake, golden larches, chalet village). Plain
// numbers, no Three.js: tools/ridge-models bakes with the same rules. Pictures only;
// the road, kerbs, run-off, walls and physics are untouched.
import {poseAt} from '../../sim/track.js';
import {offsetPoint,offsetPointAt,WALL} from './track-geometry.js';
import {corridor,linear,noise,smooth} from './ag07-red-quarry-land.js';
import {KITS,SITES as KIT} from './ag07-trackside-sites.js';
export {corridor,noise,smooth};
export const mix=(a,b,t)=>a+(b-a)*t,mix3=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
// Parts of the lap in metres (제안).
export const ZONES=[['festival',2560,220],['forest',220,770],['canyon',770,1200],['lake',1200,1660],['larch',1660,2130],['village',2130,2560]];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b)[0];
export const WATER=-.7;                   // lake and river, below the road (제안)
export const LAKE=Object.freeze({x:430,z:440,rx:190,rz:200});
// Second arm of the lake on the outside of the long left bend: straight ahead of the cars (제안).
export const BAY=Object.freeze({from:1358,to:1606,near:4.5,far:96});
const bayIn=(x,z,q)=>q.side>0?Math.min(q.clear-BAY.near,BAY.far-q.clear+(noise(x/24+5,z/24)-.5)*22,(q.s-BAY.from)*.7,(BAY.to-q.s)*.7):-99;
export const RIVER=Object.freeze({from:872,to:1232,near:3.4,far:14.2});     // left of the canyon road
// Falls: foot of the water beyond the wall, turned to face the cars that arrive, [out, height] steps.
export const FALLS=[
  {name:'main',s:886,d:37,turn:.62,width:25,steps:[[-18,47],[-16,46.4],[-14.8,30],[-9.6,28.8],[-8.4,14],[-1.4,12.8],[0,WATER+.1]]},
  {name:'veil',s:1084,d:27,turn:.86,width:11,steps:[[-11,35],[-9.6,34.4],[-8.4,17.6],[-3.6,16.6],[-2.2,WATER+.1]]},
];
export function fallsAt(track,f){
  const p=poseAt(track,f.s),off=p.halfWidth+track.grass+WALL.thickness+f.d,q=offsetPointAt(track,f.s,-off),yaw=p.heading+Math.PI/2+f.turn;
  return {x:q.x,z:q.y,yaw,at:(u,h,v)=>[q.x+Math.sin(yaw)*u+Math.cos(yaw)*v,h,q.y-Math.cos(yaw)*u+Math.sin(yaw)*v]};
}
const SOFT=22,NAMES=ZONES.map(z=>z[0]);
// Share of each part at lap metre s: always adds up to one.
export function shares(s,length){
  const out={};let sum=0;
  for(const [name,a,b] of ZONES){
    const m=a<b?(a+b)/2:((a+b+length)/2)%length,half=(a<b?b-a:b+length-a)/2;let d=Math.abs(s-m);d=Math.min(d,length-d);
    sum+=out[name]=smooth(half+SOFT,half-SOFT,d);
  }
  for(const n of NAMES)out[n]/=sum;return out;
}
// Low meadow on the inside of the corners, so the ground never hides a board, an arrow or an apex:
// [from, to, side, metres deep, greatest height] (제안).
export const LOW=[[330,520,-1,34,.3],[470,690,1,24,.3],[752,930,1,26,.3],[1500,1970,1,70,.3],[2150,2350,1,32,.3]];
const lakeIn=(x,z,q)=>Math.max(bayIn(x,z,q),Math.min((1-Math.hypot((x-LAKE.x)/LAKE.rx,(z-LAKE.z)/LAKE.rz))*180,q.side<0||q.clear>60?q.clear-3.2:-9));
const ramp=(d,...steps)=>steps.reduce((h,[at,rise,run])=>h+rise*smooth(at,at+run,d),0);
// Height at a world point. q = corridor(x, z): metres beyond the wall, lap metre, side (+1 right, inside).
export function heightAt(x,z,q,length,list=[]){
  const d=Math.max(0,q.clear),w=shares(q.s,length),left=q.side<0,big=noise(x/46+9,z/46+4)-.5,mid=noise(x/15+2,z/15+7)-.5;
  let h=0;
  if(w.festival)h+=w.festival*(left?ramp(d,[39,3.2,8],[62,16,60]):ramp(d,[44,2,8],[66,6,30]));
  if(w.forest)h+=w.forest*(left?ramp(d,[3,2.6,9],[17,4.4,12],[34,9,26],[62,18,50]):ramp(d,[4,1.8,10],[20,3.6,14],[40,7,30]));
  if(w.canyon)h+=w.canyon*(left?ramp(d,[29,22,7],[37,12,14],[60,26,50]):ramp(d,[10,2,8],[30,7,12],[48,12,16],[70,14,30]));
  if(w.lake)h+=w.lake*(left?ramp(d,[60,3,60]):ramp(d,[8,1.6,12],[26,4,18],[48,8,30]));
  if(w.larch)h+=w.larch*(left?ramp(d,[5,1.8,16],[26,4,20],[54,14,60]):ramp(d,[6,1.4,14],[26,2.6,20]));
  if(w.village)h+=w.village*(left?ramp(d,[4,1.6,6],[20,4.4,5],[38,5,6],[58,12,40]):ramp(d,[5,1.2,8],[24,2.6,8],[46,4,20]));
  h+=smooth(2,18,d)*(1-.85*w.festival*smooth(60,40,d))*(big*(2.6+5*smooth(40,120,d))+mid*(.9+1.6*w.canyon));
  const far=left?smooth(90,420,d):smooth(60,150,d);   // foothills outside, a wooded rise inside
  h+=far*(left?34+big*34:20+big*16);
  for(const [a,b,side,deep,top] of LOW)if(q.side===side)h=Math.min(h,top+.4*Math.max(0,d-deep)+.15*Math.max(0,a-q.s,q.s-b));
  if(w.canyon>.02&&left){                  // river bed beside the road, held back at both ends
    const bed=smooth(RIVER.near-1.6,RIVER.near+.6,d)*smooth(RIVER.far+1.6,RIVER.far-.6,d)*smooth(RIVER.from-6,RIVER.from+6,q.s);
    h=mix(h,-3,bed);
  }
  if(w.canyon>.02&&left)for(const f of list.falls??[]){     // basin in front of the falls, low ground under their rock
    const dx=x-f.x,dz=z-f.z,u=Math.abs(dx*f.sin-dz*f.cos),v=dx*f.cos+dz*f.sin,out=smooth(RIVER.near-1.6,RIVER.near+.6,d);
    h=mix(h,Math.min(h,1),smooth(f.half+16,f.half+8,u)*smooth(-24,-19,v)*smooth(30,22,v));
    h=mix(h,-3,smooth(f.half+7,f.half+1,u)*smooth(-3,0,v)*smooth(34,24,v)*out);
  }
  const lake=lakeIn(x,z,q);if(lake>-44)h=lake>0?mix(Math.min(h,.1),-4.2,smooth(0,9,lake)):mix(h,Math.min(h,.1),smooth(-44,0,lake));
  for(const p of list){                    // level ground under the shared facilities and the corner arrows
    const dx=x-p.x,dz=z-p.z,u=Math.max(0,Math.abs(dx*p.c+dz*p.s)-p.half),v=dz*p.c-dx*p.s,k=smooth(p.r+(p.soft??4.5),p.r,Math.hypot(u,v))*(p.soft?smooth(.4,3,d):1);
    if(k>0)h=mix(h,p.y,k);
  }
  return h-.07;
}
// Levelled ground for the big buildings: [lap metre, metres beyond the wall, radius, height] (제안).
export const PADS=[[318,-41,31,1.6],[258,-22,13,.7],[414,23,20,.5],[552,-22,9,1.8],[1806,-32,20,1.2],[2064,30,20,1],[2238,-20,13,1.4],[2150,22,17,.7],[2436,22,14,.7],[2392,56,17,.6]];
export const SOURCE={triangles:24616,arrows:23560};   // the canonical ridge-park.glb; its corner arrows stay
export function pins(track,arrows=[]){
  const list=[...KIT['ridge-park'].rows.map(([k,s,side,off,base])=>{const q=offsetPointAt(track,s,side*off),a=poseAt(track,s).heading;return {x:q.x,z:q.y,y:Math.min(0,base+.05),c:Math.cos(a),s:Math.sin(a),half:({fence:10,stand:8}[KITS[k]]??3.5),r:4.5};}),
    ...arrows.map(([x,z])=>({x,z,y:0,c:1,s:0,half:0,r:4}))];
  for(const [s,d,r,y] of PADS){const p=poseAt(track,s),q=offsetPointAt(track,s,Math.sign(d)*(p.halfWidth+track.grass+WALL.thickness+Math.abs(d)));list.push({x:q.x,z:q.y,y,c:1,s:0,half:0,r,soft:12});}
  list.falls=FALLS.map(f=>{const o=fallsAt(track,f);return {x:o.x,z:o.z,sin:Math.sin(o.yaw),cos:Math.cos(o.yaw),half:f.width/2};});return list;
}
// Places of the corner arrows in the old file.
export function arrowPlaces(position,index){
  const out=[];
  for(let i=SOURCE.arrows*3;i<index.length;i++){const x=position[index[i]*3],z=position[index[i]*3+2],p=out.find(p=>Math.hypot(p.x/p.n-x,p.z/p.n-z)<8);if(p){p.x+=x;p.z+=z;p.n++;}else out.push({x,z,n:1});}
  return out.map(p=>[p.x/p.n,p.z/p.n]);
}
export const TONES=Object.fromEntries(Object.entries({
  lawn:0x86bd45,lawn2:0x6fa83a,gravel:0xd3cbb8,moss:0x5d8432,moss2:0x436b2c,litter:0x7a6238,slate:0xa2a69a,slate2:0x7f8a86,wet:0x4e5b60,lichen:0x93ab58,
  meadow:0x9cc553,meadow2:0x7fb04a,shore:0xd9d3c0,shore2:0xbab6a6,gold:0xdcb04c,gold2:0xc98d38,leaf:0xb9662c,straw:0xe3c777,lush:0x74b340,lush2:0x5a9a38,flower:0xe8d868,
  rock:0xa3a5a4,rock2:0x858a8e,warm:0xb1a48f,wood:0x3f6e3b,wood2:0x2f5a37,snow:0xf5f9fc,snow2:0xd3e4f2}).map(([k,v])=>[k,linear(v)]));
const T=TONES;
// Ground colour of a world point: patches change slowly, so there is nothing to flicker.
export function toneAt(x,z,q,h,up,length){
  const w=shares(q.s,length),a=smooth(.32,.68,noise(x/19+3,z/19+8)),b=noise(x/7+30,z/7),d=q.clear,left=q.side<0,c=[0,0,0];
  const add=(k,t)=>{if(k)for(let i=0;i<3;i++)c[i]+=k*t[i];};
  if(w.festival)add(w.festival,mix3(mix3(T.lawn,T.lawn2,a),T.gravel,smooth(left?31:47,left?27:43,d)*(.72+.28*b)));
  if(w.forest)add(w.forest,mix3(mix3(T.moss,T.moss2,a),T.litter,smooth(.45,.75,b*.6+(1-a)*.4)*.75));
  if(w.canyon)add(w.canyon,mix3(mix3(T.slate,T.slate2,a),T.lichen,smooth(.5,.8,b)*.6));
  if(w.lake)add(w.lake,left?mix3(T.shore,T.shore2,b):mix3(mix3(T.meadow,T.meadow2,a),T.shore,Math.max(smooth(7,1,d)*.7,smooth(.5,-.1,h))));
  if(w.larch)add(w.larch,mix3(mix3(T.gold,T.straw,a),mix3(T.gold2,T.leaf,b),smooth(.42,.72,noise(x/12+70,z/12))*.75));
  if(w.village)add(w.village,mix3(mix3(T.lush,T.lush2,a),T.flower,smooth(.62,.8,noise(x/9+11,z/9))*.4));
  let out=c;
  out=mix3(out,mix3(mix3(T.wood,T.wood2,b),T.meadow2,smooth(.55,.8,a)*.5),smooth(70,150,d)*(left?1:.8)*(1-.55*w.larch));
  out=mix3(out,mix3(mix3(T.rock,T.rock2,a),w.canyon>.4?T.slate:T.warm,.4*b),smooth(.86,.68,up));
  if(h<-.6)out=mix3(out,w.canyon>.5?T.wet:T.shore2,smooth(-.6,-1.2,h));
  return out.map(v=>v*(.92+.16*b));
}
const ACROSS=[0,2.2,4.2,7,10,13,15,17.6,20.6,24.4,29,35,42];
const cross=(a,b,c)=>[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
const unit=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
// Smooth sheet between rows of points {p,q}: put(slice key, three corners of {p,n,c}).
function sheet(rows,length,up,emit){
  const N=rows.map((r,i)=>r.map((_,j)=>{
    const a=rows[Math.max(0,i-1)][j].p,b=rows[Math.min(rows.length-1,i+1)][j].p,c=r[Math.max(0,j-1)].p,d=r[Math.min(r.length-1,j+1)].p,n=unit(cross([0,0,0],b.map((v,k)=>v-a[k]),d.map((v,k)=>v-c[k])));
    return n[1]<0?n.map(v=>-v):n;}));
  rows.forEach((r,i)=>r.forEach((o,j)=>{o.n=N[i][j];o.c=toneAt(o.p[0],o.p[2],o.q,o.p[1],o.n[1],length);}));
  for(let i=0;i+1<rows.length;i++)for(let j=0;j+1<rows[i].length;j++){
    const a=rows[i][j],b=rows[i+1][j],c=rows[i+1][j+1],d=rows[i][j+1];
    for(const t of (i+j)%2?[[a,b,c],[a,c,d]]:[[a,b,d],[b,c,d]])emit(a.q.s,cross(...t.map(o=>o.p))[1]<0?[t[0],t[2],t[1]]:t);
  }
}
// Strips beside the course: a row every two course points (4 m), 42 m wide on both sides.
export function buildLand(track,emit,list=pins(track)){
  const n=track.count,L=track.length;
  for(const side of [-1,1]){
    const rows=[];
    for(let i=0;i<=n+1;i+=2){
      const j=i>=n?0:i,s=track.cum[j],base=track.hw[j]+track.grass+WALL.thickness;
      rows.push(ACROSS.map((d0,a)=>{const wob=a>7&&a<ACROSS.length-1?(noise(s/8+a*7,a)-.5)*2:0,d=d0+wob,p=offsetPoint(track,j,side*(base+d)),q={clear:d,s,side};
        return {p:[p.x,heightAt(p.x,p.y,q,L,list)-(a===ACROSS.length-1?4:0),p.y],q};}));
    }
    sheet(rows,L,1,emit);
  }
}
export const FAR=Object.freeze({cell:48,split:4,reach:130,extent:430});      // metres (제안)
// Everything beyond the strips: 12 m squares near the course and the lake, 48 m ones further out, no gaps.
export function buildFar(track,emit,list=pins(track)){
  const near=corridor(track),{cell,split,reach,extent}=FAR,L=track.length,x0=Math.min(...track.xs)-extent,z0=Math.min(...track.ys)-extent,step=cell/split;
  const nx=Math.ceil((Math.max(...track.xs)+extent-x0)/cell),nz=Math.ceil((Math.max(...track.ys)+extent-z0)/cell),memo=new Map();
  const at=(i,j)=>{const k=i*4096+j;let o=memo.get(k);if(!o){const x=x0+i*step,z=z0+j*step,q=near(x,z,600);o={p:[x,heightAt(x,z,q,L,list)-7*smooth(41,35,q.clear),z],q};memo.set(k,o);}return o;};
  const fine=new Uint8Array(nx*nz),isFine=(i,j)=>i>=0&&j>=0&&i<nx&&j<nz&&fine[i*nz+j]===1;
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){const x=x0+(i+.5)*cell,z=z0+(j+.5)*cell,r=Math.hypot((x-LAKE.x)/LAKE.rx,(z-LAKE.z)/LAKE.rz);if(near(x,z,reach+1).clear<reach||r<1.25||bayIn(x,z,near(x,z,600))>-24)fine[i*nz+j]=1;}
  const done=new Map(),corner=(i,j,lerp)=>{
    const k=i*4096+j;if(done.has(k))return done.get(k);
    const o=at(i,j),n=unit([at(Math.max(0,i-1),j).p[1]-at(i+1,j).p[1],2*step,at(i,Math.max(0,j-1)).p[1]-at(i,j+1).p[1]]);let p=o.p;
    if(lerp){const [a,b,t]=lerp;p=[p[0],mix(at(...a).p[1],at(...b).p[1],t),p[2]];}
    const v={p,n,q:o.q,c:toneAt(p[0],p[2],o.q,p[1],n[1],L)};done.set(k,v);return v;
  };
  const face=(a,b,c,d,odd)=>{for(const t of odd?[[a,b,c],[a,c,d]]:[[a,b,d],[b,c,d]])if(t.some(o=>o.q.clear>33))emit(t[0].p,t);};
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const I=i*split,J=j*split;
    if(!isFine(i,j)){face(corner(I,J),corner(I,J+split),corner(I+split,J+split),corner(I+split,J),(i+j)%2);continue;}
    for(let u=0;u<split;u++)for(let v=0;v<split;v++){
      const pick=([a,b])=>{let lerp=null;
        if(b%split&&((a===0&&!isFine(i-1,j))||(a===split&&!isFine(i+1,j))))lerp=[[I+a,J],[I+a,J+split],b/split];
        if(a%split&&((b===0&&!isFine(i,j-1))||(b===split&&!isFine(i,j+1))))lerp=[[I,J+b],[I+split,J+b],a/split];
        return corner(I+a,J+b,lerp);};
      const c=[[u,v],[u,v+1],[u+1,v+1],[u+1,v]].map(pick);if(c.every(o=>o.q.clear<33))continue;
      face(...c,(I+u+J+v)%2);
    }
  }
}
// Water: quads of {p, f:[across, along or height, kind]}. kind 0 still, 1 river, 2 falls.
export function buildWater(track,emit){
  const {x,z,rx,rz}=LAKE,N=48,near=corridor(track),m=(k,i)=>{const a=i/N*2*Math.PI;return {p:[x+Math.cos(a)*rx*1.07*k,WATER,z+Math.sin(a)*rz*1.07*k],f:[0,0,0]};};
  for(let i=0;i<N;i++)for(let k=0;k<6;k++){const q=[m(k/6,i),m(k/6,i+1),m((k+1)/6,i+1),m((k+1)/6,i)];if(q.some(o=>{const c=near(o.p[0],o.p[2],60);return c.clear>-8&&(c.side<0||c.clear>50);}))emit(q);}
  let arm=null;for(let j=0;j<track.count;j+=4){const s=track.cum[j];if(s<BAY.from-2||s>BAY.to+4)continue;   // the bay, in rows beside the course
    const base=track.hw[j]+track.grass+WALL.thickness,r=[BAY.near-1.8,16,34,56,80,BAY.far+13].map(d=>{const p=offsetPoint(track,j,base+d);return {p:[p.x,WATER,p.y],f:[0,0,0]};});
    if(arm)for(let k=0;k<5;k++)emit([arm[k],r[k],r[k+1],arm[k+1]]);arm=r;}
  const n=track.count,row=j=>{const base=track.hw[j]+track.grass+WALL.thickness,s=track.cum[j];return [RIVER.near-1.8,6,10.5,RIVER.far+3].map(d=>{const p=offsetPoint(track,j,-base-d);return {p:[p.x,WATER+.02,p.y],f:[d,s,1]};});};
  let last=null;for(let j=0;j<n;j+=2){const s=track.cum[j];if(s<RIVER.from-6||s>RIVER.to)continue;const r=row(j);if(last)for(let k=0;k<3;k++)emit([last[k],r[k],r[k+1],last[k+1]]);last=r;}
  for(const f of FALLS){
    const {at}=fallsAt(track,f),W=f.width/2,top=f.steps.length-1,wide=i=>W*(.62+.44*i/top)*(i%2?.94:1),run=[0];
    f.steps.forEach((p,i)=>{if(i)run[i]=run[i-1]+Math.hypot(p[0]-f.steps[i-1][0],p[1]-f.steps[i-1][1]);});
    for(let i=1;i<f.steps.length;i++)for(let k=0;k<6;k++){
      const pt=(a,b)=>{const u=(b/3-1)*wide(a)+(b%6?0:Math.sin(a*2.4+b)*W*.07),bow=.9*Math.cos((b/3-1)*1.4)+.35*Math.sin(b*2.3+a);return {p:at(u,f.steps[a][1],f.steps[a][0]+bow),f:[u,run[a],2]};};
      emit([pt(i-1,k),pt(i,k),pt(i,k+1),pt(i-1,k+1)]);
    }
    const pool=(k,i)=>{const a=i/18*2*Math.PI;return {p:at(Math.cos(a)*W*1.5*k,WATER+.05,9+Math.sin(a)*13*k),f:[k,0,3]};};
    for(let i=0;i<18;i++)for(const [a,b] of [[0,.5],[.5,1]])emit([pool(a,i),pool(a,i+1),pool(b,i+1),pool(b,i)]);
  }
}
// The low wall is drawn as an open guard rail where the water lies right behind it.
export const openWall=(s,side)=>side<0&&((s>868&&s<1184)||(s>1214&&s<1652))||(side>0&&s>1372&&s<1594);
// Run-off beside the asphalt, by part of the lap.
export function shoulderTone(track,i,side,atWall){
  const L=track.length,s=track.cum[i%track.count],w=shares((s+(noise(s/9,side+4)-.5)*14+L)%L,L),a=noise(s/14+side*9,1.7),b=noise(s/5+side*5,atWall?6:2),c=[0,0,0];
  const two={festival:[T.lawn,T.lawn2],forest:[T.moss,atWall?mix3(T.moss2,T.litter,.3):T.moss2],canyon:[mix3(T.slate,T.lichen,.35),mix3(T.slate,T.lichen,.75)],lake:atWall&&(side<0||openWall(s,side))?[T.shore,T.shore2]:[T.meadow,T.meadow2],larch:[T.gold,atWall?T.gold2:T.straw],village:[T.lush,T.lush2]};
  for(const n of NAMES)if(w[n]){const t=mix3(two[n][0],two[n][1],smooth(.3,.7,atWall?b*.5+a*.5:a));for(let k=0;k<3;k++)c[k]+=w[n]*t[k];}
  return c.map(v=>v*(.92+.14*b));
}
