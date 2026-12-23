// Crescent Bay only: the cliff coast outside the course, the hills inside it, and
// where the sea is shallow. Plain numbers, no Three.js: tools/crescent-models uses the
// same rules. Pictures only; the road, run-off and wall keep their heights.
import {poseAt} from '../../sim/track.js';
import {offsetPoint,offsetPointAt,WALL} from './track-geometry.js';
import {corridor,noise} from './ag07-copper-works-land.js';
import {KITS,SITES as KIT} from './ag07-trackside-sites.js';

export {corridor,noise};
export const SOURCE={triangles:7190};      // the canonical crescent-bay.glb
export const SEA=-18;                      // metres below the road, picture only (제안)
// Parts of the lap in metres (제안).
export const ZONES=[['plaza',2200,300],['light',300,850],['bay',850,1100],['village',1100,1480],['pines',1480,1850],['arch',1850,2200]];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b)[0];
export const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export const mix=(a,b,t)=>a+(b-a)*t,mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
export const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
// Sea side, left of the course: [lap metre, width of the cliff top, its height]. Narrow = open view, wide = headland (제안).
export const COAST=[[0,31,0],[78,29,0],[98,9,-.4],[160,7,-1],[196,24,4],[232,22,5.5],[262,6,-1.4],[334,5,-1.6],[368,17,2.6],[396,6,-1.6],[528,5,-1.6],[566,26,1],[604,34,2],[642,24,1],[676,5,-1.6],[748,5,-1.6],[782,17,4.5],[812,16,4],[838,11,.2],[866,25,1.2],[930,29,1.6],[1010,28,1.5],[1078,20,1],[1104,7,-1.2],[1172,6,-1.6],[1192,13,-.1],[1222,19,3],[1262,13,-.1],[1290,6,-1.6],[1398,5,-1.6],[1436,13,-.3],[1470,7,-.6],[1500,17,.8],[1600,15,.8],[1660,17,.8],[1700,28,5],[1738,9,-.6],[1800,6,-1.4],[1905,6,-1.6],[1928,13,-.1],[1984,13,-.1],[2010,6,-1.6],[2100,5,-1.6],[2130,17,2.6],[2162,7,-1.2],[2210,9,-.4],[2246,31,0]];
export const coastAt=(s,length)=>{
  let i=COAST.length-1;while(i>0&&COAST[i][0]>s)i--;
  const a=COAST[i],b=COAST[i+1]??[length,...COAST[0].slice(1)],t=smooth(a[0],b[0],s);
  return {edge:mix(a[1],b[1],t),top:mix(a[2],b[2],t)};
};
// A narrow cliff top gets the open guard rail, so the sea below can be seen through it.
export const openWall=(s,length)=>coastAt(s,length).edge<11.5&&coastAt(s,length).top<-.2;
const weight=(s,a,b,soft=26)=>smooth(a-soft,a+soft,s)*(1-smooth(b-soft,b+soft,s));
const PEAKS=[[262,262,74,118],[428,214,52,96],[566,300,30,58],[-58,236,40,104],[96,176,46,92],[-190,262,20,58]];
const steps=(d,start,[...levels])=>levels.reduce((h,[at,rise,run])=>h+rise*smooth(start+at,start+at+run,d),0);
// Height of the land at a point right of the course: d metres beyond the wall at lap metre s.
export function hillHeight(x,z,s,d,length){
  const w={light:weight(s,300,850),bay:weight(s,850,1100),village:weight(s,1100,1480,14),pines:weight(s,1480,1850),arch:weight(s,1850,2200)};
  const plaza=Math.max(0,1-w.light-w.bay-w.village-w.pines-w.arch),big=noise(x/38+9,z/38+4),mid=noise(x/13+2,z/13+7);
  const low=plaza*steps(d,0,[[30,2,14],[46,16,50]])+w.light*steps(d,0,[[9,2.2,9],[21,6.5,4.5],[34,5,14],[50,12,40]])+w.bay*steps(d,0,[[4,1.4,8],[34,4,14],[54,12,40]])
    +w.village*steps(d,8.6,[[0,10.5,2.6],[18,9.5,2.8],[37,9.5,3],[54,8,14]])+w.pines*steps(d,0,[[7,1.4,9],[19,5.5,5],[36,4,14],[52,10,40]])+w.arch*steps(d,0,[[8,1,14],[34,4,20],[60,9,50]]);
  let peak=0;for(const [px,pz,h,r] of PEAKS)peak=Math.max(peak,h*Math.exp(-((x-px)**2+(z-pz)**2)/(r*r*1.15)));
  const far=smooth(46,108,d),flat=smooth(2,16,d);
  return -.07+mix(low,Math.max(low*.8,peak),far)+((big-.5)*(2+w.light*3)+(mid-.5)*1.5)*flat*(1-.85*w.village*(1-far))+far*(mid-.5)*7;
}
// Ground stays level under the shared trackside buildings that are already there.
export function pins(track){
  return KIT['crescent-bay'].rows.map(([k,s,side,off,base])=>{const q=offsetPointAt(track,s,side*off),a=poseAt(track,s).heading;return {x:q.x,z:q.y,y:base>.1?base+.06:-.03,c:Math.cos(a),s:Math.sin(a),half:({fence:10,stand:8}[KITS[k]]??3.5)};});
}
export function pinned(list,x,z,h){
  for(const p of list){
    const dx=x-p.x,dz=z-p.z,u=Math.max(0,Math.abs(dx*p.c+dz*p.s)-p.half),v=dz*p.c-dx*p.s,w=smooth(9,5,Math.hypot(u,v));
    if(w>0)h=mix(h,p.y,w);
  }
  return h;
}
const INLAND=[0,3.4,6.4,8.8,9.8,11.4,14,18,21,23.4,26.8,29.4,34,40,45.6,48.6,56,66,80];
// Ground under a model: right of the course (land) or on the cliff top (left).
export function groundAt(track,list){
  const near=corridor(track);
  return (x,z,s,side)=>{
    const q=near(x,z,200),d=q.clear;
    if(side>0)return pinned(list,x,z,hillHeight(x,z,q.s,d,track.length));
    const {edge,top}=coastAt(s,track.length);
    return pinned(list,x,z,shelf(d,edge,top,x,z));
  };
}
const shelf=(d,edge,top,x,z)=>-.07+top*smooth(.4,edge*.62,d)+(noise(x/7,z/7)-.5)*.9*smooth(3,9,d)*(edge>13&&Math.abs(top)>.3?1:.15);
const FACE=[[.9,-2.6],[2.1,-6.2],[3.6,-7.4],[4.3,-11.6],[6.6,-13],[7.6,-17],[9.6,-20.5]];   // beyond the edge: out, height
const C=Object.fromEntries(Object.entries({grass:0x86b43c,grass2:0x6c9d36,grass3:0x57862f,dry:0xb7b052,sand:0xecd8a4,sand2:0xd9bf86,pave:0xd8cbb2,pave2:0xc6b697,needle:0x8a7a45,rk1:0xc9cac9,rk2:0xafb1b4,rk3:0x989ba1,rk4:0x7f8288,wet:0x55595c,earth:0xa89468}).map(([k,v])=>[k,linear(v)]));
export {C as TONES};
const hash=(i,j)=>{let n=Math.imul(i+37,374761393)^Math.imul(j+91,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
// Colour of one facet from its slope, height and part of the lap.
function facet(p,q,r,zone,d,k,sea){
  const u=q.map((v,i)=>v-p[i]),w=r.map((v,i)=>v-p[i]);let n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];const l=Math.hypot(...n);if(l<1e-6)return null;
  n=n.map(v=>v/l);const h=(p[1]+q[1]+r[1])/3,g=noise(p[0]/21+5,p[2]/21+3),t=hash(k,Math.round(h*7));
  let c;
  if(Math.abs(n[1])<(sea?.8:.66)){
    c=h<SEA+2.4?C.wet:t<.3?C.rk1:t<.66?C.rk2:C.rk3;if(!sea&&zone==='village'&&t<.2)c=mix3(C.rk1,C.earth,.35);
    c=c.map(v=>v*mix(.72,1.04,smooth(SEA,0,h)));
  }else if(sea&&h<-3)c=mix3(C.rk2,C.rk3,t);
  else if(zone==='plaza'&&d<(sea?28.5:30))c=t<.5?C.pave:C.pave2;
  else if(zone==='bay'&&d<(sea?40:34))c=mix3(C.sand,g>.62&&!sea?C.dry:C.sand2,g>.62?.6:t);
  else{
    c=mix3(mix3(C.grass,C.grass2,smooth(.3,.6,g)),C.grass3,smooth(.62,.85,g)*.8);if(t<.13)c=mix3(c,C.dry,.55);
    if(zone==='pines')c=mix3(c,C.needle,.42*smooth(.35,.6,noise(p[0]/9,p[2]/9)));
    if(zone==='village'&&d<9.4)c=mix3(c,C.pave,.8);
  }
  return {n,c:c.map(v=>v*(.93+.14*hash(k,3)))};
}
// Calls triangle(slice point s, points, normal, colour). Rows every two course points (about 4 m).
export function buildLand(track,triangle){
  const list=pins(track),n=track.count,length=track.length;let k=0;
  const emit=(s,p,q,r,zone,d,sea)=>{const f=facet(p,q,r,zone,d,k++,sea);if(f)triangle(s,[p,q,r],f.n,f.c);};
  const rows=[[],[]];
  for(let i=0;i<=n;i+=2){
    const j=i%n,s=track.cum[j],base=track.hw[j]+track.grass+WALL.thickness,{edge,top}=coastAt(s,length),rough=edge+(noise(s/9,2.5)-.5)*(edge>13?5:2.4);
    rows[1].push(INLAND.map((d,a)=>{const w=a>2&&a<INLAND.length-1?(noise(s/6+a*7,a)-.5)*1.5:0,q=offsetPoint(track,j,base+d+w);let h=pinned(list,q.x,q.y,hillHeight(q.x,q.y,s,d+w,length));if(a===INLAND.length-1)h-=3;return [q.x,h,q.y,d];}));
    const flat=[0,.34,.7,1].map(t=>{const d=rough*t,q=offsetPoint(track,j,-base-d);return [q.x,pinned(list,q.x,q.y,shelf(d,edge,top,q.x,q.y)-(t===1?.35:0)),q.y,d];}),lip=flat[3][1];
    const crack=noise(s/5+40,1)*2.6,lean=noise(s/11+80,4);
    const face=FACE.map(([o,h],a)=>{const d=rough+o*(1.25+lean*.9)+(a>0?crack*(a%2?1:.6):crack*.4)+(noise(s/4+a*13,a)-.5)*1.5,q=offsetPoint(track,j,-base-d);return [q.x,a<2?mix(lip,h,a?1:.45)+(noise(s/5,a+9)-.5):h+(noise(s/5,a+9)-.5)*1.6,q.y,d];});
    rows[0].push([...flat,...face]);
  }
  for(const side of [0,1])for(let i=0;i+1<rows[side].length;i++){
    const a=rows[side][i],b=rows[side][i+1],s=track.cum[i*2%n],zone=zoneAt(s);
    for(let j=0;j+1<a.length;j++){
      const [p,q,r,t]=side?[a[j],b[j],b[j+1],a[j+1]]:[b[j],a[j],a[j+1],b[j+1]],d=(a[j][3]+a[j+1][3])/2;   // up / outwards
      if((i+j)%2){emit(s,p,r,q,zone,d,!side);emit(s,p,t,r,zone,d,!side);}else{emit(s,p,t,q,zone,d,!side);emit(s,q,t,r,zone,d,!side);}
    }
  }
  return {coast:rows[0].map(r=>r.at(-1)),rows:rows[0].length};
}
// The hills in the middle, further than the strips above reach.
export function buildCore(track,triangle){
  const near=corridor(track),cell=17,x0=Math.min(...track.xs)-10,z0=Math.min(...track.ys)-10,nx=Math.ceil((Math.max(...track.xs)-x0)/cell),nz=Math.ceil((Math.max(...track.ys)-z0)/cell),memo=new Map();let k=5000;
  const at=(i,j)=>{const key=i*999+j;if(!memo.has(key)){
    const x=x0+(i+(hash(i,j)-.5)*.5)*cell,z=z0+(j+(hash(j,i)-.5)*.5)*cell,q=near(x,z,260),p=poseAt(track,q.s),o=offsetPointAt(track,q.s,0),right=-(x-o.x)*Math.sin(p.heading)+(z-o.y)*Math.cos(p.heading)>0;
    memo.set(key,right&&q.clear>36?{p:[x,hillHeight(x,z,q.s,q.clear,track.length)-5.5*smooth(76,68,q.clear),z],s:q.s}:null);}return memo.get(key);};
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const a=at(i,j),b=at(i,j+1),c=at(i+1,j+1),d=at(i+1,j);
    for(const [p,q,r] of (i+j)%2?[[a,b,c],[a,c,d]]:[[a,b,d],[b,c,d]]){if(!p||!q||!r)continue;const f=facet(p.p,q.p,r.p,'light',99,k++,false);if(f)triangle(p.p,[p.p,q.p,r.p],f.n,f.c);}
  }
}
// Run-off beside the asphalt, by part of the lap: stone paving, turf, sand, turf with flowers, pine litter.
export function shoulderTone(track,i,side,atWall){
  const s=track.cum[i%track.count],soft=s+(noise(s/7,side+4)-.5)*22,zone=zoneAt((soft+track.length)%track.length),g=noise(s/12+side*9,1.7),t=noise(s/4+side*5,atWall?6:2);
  let c=mix3(C.grass,C.grass2,smooth(.3,.7,g));
  if(zone==='plaza')c=mix3(C.pave,C.pave2,smooth(.35,.65,t));
  if(zone==='bay')c=mix3(C.sand,C.sand2,t);
  if(zone==='village')c=atWall?mix3(C.pave,C.sand2,t*.7):c;
  if(zone==='pines')c=mix3(mix3(c,C.grass3,.5),C.needle,atWall?.62:.28*t);
  if(zone==='arch')c=mix3(c,C.dry,atWall?.55:.24*t);
  if(zone==='light'&&atWall)c=mix3(c,C.dry,.35*t);
  return c.map(v=>v*(.9+.16*t));
}
// Distance to the nearest shore, 0 on land. shoals = [x, z, radius] of the rocks standing in the water.
export const DEPTH={size:512,span:2300,x:175,z:240,reach:130};
export function shoreMap(coast,shoals){
  const {size:n,span,x:cx,z:cz,reach}=DEPTH,a=new Float32Array(n*n).fill(1e4),m=span/n,x0=cx-span/2,z0=cz-span/2;
  for(let j=0;j<n;j++){                      // fill the island row by row
    const z=z0+(j+.5)*m,cut=[];for(let i=0;i+1<coast.length;i++){const p=coast[i],q=coast[i+1];if(p[2]<=z!==q[2]<=z)cut.push(p[0]+(z-p[2])/(q[2]-p[2])*(q[0]-p[0]));}
    cut.sort((p,q)=>p-q);for(let c=0;c+1<cut.length;c+=2)for(let i=Math.max(0,Math.ceil((cut[c]-x0)/m-.5));i<Math.min(n,(cut[c+1]-x0)/m-.5);i++)a[j*n+i]=0;
  }
  const D=Math.SQRT2;
  const pull=(i,j,k,c)=>{if(i<0||j<0||i>=n||j>=n)return;const v=a[j*n+i]+c;if(v<a[k])a[k]=v;};
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=j*n+i;pull(i-1,j,k,1);pull(i,j-1,k,1);pull(i-1,j-1,k,D);pull(i+1,j-1,k,D);}
  for(let j=n-1;j>=0;j--)for(let i=n-1;i>=0;i--){const k=j*n+i;pull(i+1,j,k,1);pull(i,j+1,k,1);pull(i+1,j+1,k,D);pull(i-1,j+1,k,D);}
  for(let k=0;k<n*n;k++)a[k]*=m;
  for(const [x,z,r,sx=1,turn=0] of shoals){       // round rocks: exact distance, better than the grid
    const R=r+reach,c=Math.cos(turn),s=Math.sin(turn),i0=Math.max(0,Math.floor((x-R-x0)/m)),i1=Math.min(n-1,Math.ceil((x+R-x0)/m)),j0=Math.max(0,Math.floor((z-R-z0)/m)),j1=Math.min(n-1,Math.ceil((z+R-z0)/m));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const u=x0+(i+.5)*m-x,v=z0+(j+.5)*m-z,p=(u*c+v*s),q=(v*c-u*s)/sx,l=Math.hypot(p,q),d=Math.max(0,l-r)*(l>0?Math.hypot(u,v)/l:1);if(d<a[j*n+i])a[j*n+i]=d;}
  }
  return Uint8Array.from(a,v=>Math.min(255,Math.round(v/reach*255)));
}
