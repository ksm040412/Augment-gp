// Aero Field only: the airfield ground around the course (grass bank, gentle rise,
// aprons, taxiways, two runways). Plain numbers, no Three.js, so tools/aero-show and
// the checks use exactly the same surface. Pictures only: the course keeps its own
// flat verge and wall; everything here starts outside the outer face of the wall.
import {poseAt} from '../../sim/track.js';
import {WALL} from './track-geometry.js';
import {SITES as KIT} from './ag07-trackside-sites.js';

export const SOURCE={triangles:7001};              // guards the canonical aero-field.glb
export const FLOOR=-1.2;                           // far floor beyond the airfield (제안)
// Metres (제안). The bank and the slight rise lift runways and taxiways above the
// wall top, so that they can be seen from the low cockpit as well.
export const GROUND={cell:8,coarse:3,reach:216,foot:-.35,bank:4,kit:13,rise:1.55,run:9,slope:.034,crest:95};
export const TILT={from:10,width:110,slope:.066};      // (제안)
// Parts of the lap in metres.
export const ZONES=[['start',2450,340],['runway',340,800],['terminal',800,1450],['service',1450,2000],['show',2000,2450]];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
export const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
export function noise(x,z){
  const h=(i,j)=>{let n=Math.imul(i,374761393)^Math.imul(j,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
}
// ---- paved areas ----
// Straight pieces [kind, x, z, X, Z, width] and pieces along the course [kind, from s, to s, lateral, width].
// One runway runs beside the first straight, outside the course; the long one lies across the infield.
export const RUNWAYS=[{x:318,z:-68,a:.17,length:520,width:32,name:['09','27']},{x:-232,z:168,a:.03,length:800,width:40,name:['14','32']}];
export const STRIPS=[
  ['apron',2452,335,41,44],['apron',2500,2688,-46,20],
  ['taxi',345,770,38,13],['apron',338,420,-31,12],
  ['apron',822,1442,-54,62],['taxi',1000,1240,31,12],['apron',1010,1236,54,34],
  ['apron',1462,1985,-45,46],['apron',1475,1640,42,36],['apron',1700,1990,42,38],
  ['apron',2015,2300,-41,34],['apron',2020,2440,41,34],
];
export const LINKS=[['taxi',-196,102,560,118,14],['taxi',-180,100,-180,165,14],['taxi',70,62,70,168,14],['taxi',300,100,300,172,14],['taxi',470,112,470,176,14],['taxi',228,-42,326,-66,14],['taxi',-245,236,-120,166,14]];
const unit=(x,z,X,Z)=>{const l=Math.hypot(X-x,Z-z);return [(X-x)/l,(Z-z)/l,l];};

// Nearest course point for every grid node, then exact distances.
export function landField(track){
  const {cell,reach,foot,bank,kit,rise,run,slope,crest}=GROUND,n=track.count;
  const x0=Math.floor((Math.min(...track.xs)-reach)/cell)*cell,z0=Math.floor((Math.min(...track.ys)-reach)/cell)*cell;
  const nx=Math.ceil((Math.max(...track.xs)+reach-x0)/cell)+1,nz=Math.ceil((Math.max(...track.ys)+reach-z0)/cell)+1,near=new Int32Array(nx*nz).fill(-1),best=new Float64Array(nx*nz).fill(1e18);
  const offer=(i,j,k)=>{if(k<0||i<0||j<0||i>=nx||j>=nz)return;const q=i*nz+j,d=(x0+i*cell-track.xs[k])**2+(z0+j*cell-track.ys[k])**2;if(d<best[q]){best[q]=d;near[q]=k;}};
  for(let k=0;k<n;k++){const i=Math.round((track.xs[k]-x0)/cell),j=Math.round((track.ys[k]-z0)/cell);offer(i,j,k);}
  for(let pass=0;pass<2;pass++){
    for(let i=0;i<nx;i++){for(let j=0;j<nz;j++)for(const [a,b] of [[-1,0],[-1,-1],[-1,1],[0,-1]])if(i+a>=0&&j+b>=0&&j+b<nz)offer(i,j,near[(i+a)*nz+j+b]);for(let j=nz-2;j>=0;j--)offer(i,j,near[i*nz+j+1]);}
    for(let i=nx-1;i>=0;i--){for(let j=nz-1;j>=0;j--)for(const [a,b] of [[1,0],[1,1],[1,-1],[0,1]])if(i+a<nx&&j+b>=0&&j+b<nz)offer(i,j,near[(i+a)*nz+j+b]);for(let j=1;j<nz;j++)offer(i,j,near[i*nz+j-1]);}
  }
  // Metres beyond the outer face of the wall, distance along the lap, side (+1 right).
  const from=(x,z,seed)=>{
    let clear=1e9,s=0,side=1;
    for(let d=-9;d<=9;d++){
      const k=(seed+d+n)%n,m=(k+1)%n,ax=track.xs[k],az=track.ys[k],bx=track.xs[m]-ax,bz=track.ys[m]-az,t=clamp(((x-ax)*bx+(z-az)*bz)/(bx*bx+bz*bz));
      const px=x-ax-bx*t,pz=z-az-bz*t,c=Math.hypot(px,pz)-mix(track.hw[k],track.hw[m],t)-track.grass-WALL.thickness;
      if(c<clear){clear=c;s=track.cum[k]+t*(track.cum[k+1]-track.cum[k]);side=bx*pz-bz*px>=0?1:-1;}
    }
    return {clear,s,side};
  };
  const seedAt=(x,z)=>near[clamp(Math.round((x-x0)/cell),0,nx-1)*nz+clamp(Math.round((z-z0)/cell),0,nz-1)];
  const where=(x,z)=>from(x,z,seedAt(x,z));
  // The bank steps back where the common trackside equipment already stands.
  const rows=(KIT['aero-field']?.rows??[]).map(r=>[r[1],r[2]]);
  const start=(s,side)=>{let w=0;for(const [q,e] of rows)if(e===side){const d=Math.abs((s-q+track.length*1.5)%track.length-track.length/2);w=Math.max(w,1-smooth(17,40,d));}return mix(bank,kit,w);};
  const profile=(c,b)=>foot+rise*smooth(b,b+run,c)+slope*Math.max(0,Math.min(crest,c)-b-run*.6)+.009*Math.max(0,c-crest);
  const level=({clear:c,s,side})=>{
    if(c<=bank)return foot;const plain=profile(c,bank),w=smooth(26,60,c);
    let h=w<1?mix(profile(c,start(s,side)),plain,w):plain;
    // Beside the outer runway the ground leans towards the course, so that its markings are seen.
    if(side<0)h+=TILT.slope*Math.max(0,Math.min(TILT.width,c-TILT.from))*smooth(190,350,s)*(1-smooth(700,830,s));
    return mix(h,FLOOR-.3,smooth(reach-52,reach-6,c));
  };
  const nodes=new Array(nx*nz),node=(i,j)=>nodes[i*nz+j]??=(()=>{const x=x0+i*cell,z=z0+j*cell,q=from(x,z,near[i*nz+j]);return {x,z,...q,y:level(q)};})();
  // Height on the drawn triangles (each cell is split from its low corner to its high corner).
  const height=(x,z)=>{
    const u=clamp((x-x0)/cell,0,nx-1.001),v=clamp((z-z0)/cell,0,nz-1.001),i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,A=node(i,j).y,B=node(i,j+1).y,C=node(i+1,j+1).y,D=node(i+1,j).y;
    return b>=a?A+(B-A)*b+(C-B)*a:A+(D-A)*a+(C-D)*b;
  };
  return {x0,z0,nx,nz,cell,node,where,height};
}
// All paved strips as rows of cross-sections [x, z] left → right, in drawing order.
export function pavedStrips(track){
  const out=[],step=8;
  const add=(kind,mid,width)=>out.push({kind,width,mid});       // mid: [x, z, nx, nz] every few metres, n = to the right
  const straight=(kind,x,z,X,Z,width)=>{const [a,b,l]=unit(x,z,X,Z),n=Math.ceil(l/step);add(kind,Array.from({length:n+1},(_,i)=>[x+a*l*i/n,z+b*l*i/n,-b,a]),width);};
  for(const [kind,s0,s1,lat,width] of STRIPS){
    const len=(s1-s0+track.length)%track.length,n=Math.ceil(len/step);
    add(kind,Array.from({length:n+1},(_,i)=>{const p=poseAt(track,(s0+len*i/n)%track.length),c=Math.cos(p.heading),q=Math.sin(p.heading);return [p.x-q*lat,p.y+c*lat,-q,c];}),width);
  }
  for(const [kind,...r] of LINKS)straight(kind,...r);
  for(const r of RUNWAYS)straight('runway',r.x,r.z,r.x+Math.cos(r.a)*r.length,r.z+Math.sin(r.a)*r.length,r.width);
  const rank={apron:0,taxi:1,runway:2};return out.sort((a,b)=>rank[a.kind]-rank[b.kind]);
}
export const TONES={concrete:0xc3c1b6,taxi:0x8d9191,runway:0x7d8387,line:0xf4f4ee,yellow:0xf0bd2c,light:0x86bb3e,grass:0x6fa832,deep:0x528a2b,straw:0xb9b552,earth:0x9a8a62,field:0xd6c155,far:0x6d9f45};
const T=Object.fromEntries(Object.entries(TONES).map(([k,v])=>[k,linear(v)]));
export function turfTone({x,z,clear:c}){
  const big=noise(x/46+3,z/46+8),mid=noise(x/15,z/15+4),t=mix3(mix3(T.deep,T.grass,smooth(.2,.62,big*.6+mid*.4)),T.light,smooth(.58,.86,mid));
  const dry=mix3(t,T.straw,.45*smooth(.66,.88,noise(x/27+40,z/27))),out=smooth(120,150,c),patch=noise(Math.round(x/58)+.5,Math.round(z/74)+.5);
  const land=patch>.7?T.field:patch>.48?T.light:T.far,k=.93+.14*noise(x/5,z/5);
  // Dirt and a little shade gather along the foot of the wall.
  return mix3(mix3(dry,land,out*.75),T.earth,.55*smooth(3,0,Math.abs(c))).map(v=>v*k);
}
// Flat verge beside the asphalt: mown in light and dark lengths, unlike the plain old green.
export function vergeTone(track,i,side,atWall){
  const s=track.cum[i%track.count],band=Math.floor(s/12)%2?1.1:.9,k=(atWall?.93:1.03)*band*(.95+.1*noise(s/5,side*3));
  return mix3(T.grass,T.light,.35+.3*noise(s/19,side*7+2)).map(v=>v*k);
}
// Land cells: 8 m near the course and under paving, 24 m elsewhere. `slices` along the lap.
export function buildLand(track,slices,field=landField(track),strips=pavedStrips(track)){
  const {nx,nz,node,cell}=field,{coarse:K,reach}=GROUND,out=Array.from({length:slices},()=>({pos:[],col:[],idx:[],ids:new Map()}));
  const fine=new Set();for(const {mid,width} of strips)for(const [x,z,a,b] of mid)for(let q=-width/2-6;q<=width/2+6;q+=6)fine.add(Math.floor((x+a*q-field.x0)/cell/K)*4096+Math.floor((z+b*q-field.z0)/cell/K));
  const tone=new Map(),put=(g,i,j)=>{
    const k=i*4096+j;if(g.ids.has(k))return g.ids.get(k);const p=node(i,j),id=g.pos.length/3;if(!tone.has(k))tone.set(k,turfTone(p));
    g.ids.set(k,id);g.pos.push(p.x,p.y,p.z);g.col.push(...tone.get(k),.5*smooth(6,14,p.clear)*(1-smooth(110,140,p.clear)));return id;
  };
  const quad=(i,j,d)=>{
    const m=node(i+(d>>1),j+(d>>1)),g=out[Math.min(slices-1,Math.floor(m.s/track.length*slices))],[a,b,c,e]=[[i,j],[i,j+d],[i+d,j+d],[i+d,j]].map(q=>put(g,...q));g.idx.push(a,b,c,a,c,e);
  };
  // Cells touched by the wall are cut along a line just outside its outer face.
  const EDGE=.5,cut=(p,q)=>{let a=0,b=1;for(let k=0;k<9;k++){const m=(a+b)/2;if(field.where(mix(p.x,q.x,m),mix(p.z,q.z,m)).clear<EDGE)a=m;else b=m;}const x=mix(p.x,q.x,b),z=mix(p.z,q.z,b);return {x,z,y:mix(p.y,q.y,b),...field.where(x,z)};};
  const trimmed=(i,j)=>{
    const [a,b,c,e]=[node(i,j),node(i,j+1),node(i+1,j+1),node(i+1,j)];
    for(const t of [[a,b,c],[a,c,e]]){
      const poly=[];t.forEach((p,k)=>{const q=t[(k+1)%3],u=p.clear>=EDGE,v=q.clear>=EDGE;if(u)poly.push(p);if(u!==v)poly.push(u?cut(q,p):cut(p,q));});
      if(poly.length<3)continue;const g=out[Math.min(slices-1,Math.floor(poly[0].s/track.length*slices))],at=g.pos.length/3;
      for(const p of poly){g.pos.push(p.x,p.y,p.z);g.col.push(...turfTone(p),0);}for(let k=2;k<poly.length;k++)g.idx.push(at,at+k-1,at+k);
    }
  };
  for(let i=0;i+K<nx;i+=K)for(let j=0;j+K<nz;j+=K){
    let lo=1e9,hi=-1e9;for(let a=0;a<=K;a++)for(let b=0;b<=K;b++){const c=node(i+a,j+b).clear;lo=Math.min(lo,c);hi=Math.max(hi,c);}
    if(lo>=reach||hi<-6)continue;
    if(lo>64&&!fine.has((i/K)*4096+j/K)){quad(i,j,K);continue;}
    for(let a=0;a<K;a++)for(let b=0;b<K;b++){
      const q=[node(i+a,j+b),node(i+a+1,j+b),node(i+a,j+b+1),node(i+a+1,j+b+1)].map(n=>n.clear);
      if(Math.min(...q)>=EDGE)quad(i+a,j+b,1);else if(Math.max(...q)>=EDGE)trimmed(i+a,j+b);
    }
  }
  return out;
}
const DIGIT={0:'111101101101111',1:'010110010010111',2:'111001111100111',3:'111001111001111',4:'101101111001001',7:'111001010010010',9:'111101111001111'};
// Paving and painted lines, draped on the land. Nothing is laid within `gap` metres of the wall.
export function buildPaving(track,slices,field=landField(track),strips=pavedStrips(track)){
  const out=Array.from({length:slices},()=>({pos:[],col:[],idx:[]})),gap=5;
  const face=(pts,lift,tone,alpha)=>{                           // convex, any winding → faces up
    let cx=0,cz=0;for(const p of pts){cx+=p[0]/pts.length;cz+=p[1]/pts.length;}
    const q=field.where(cx,cz);if(q.clear<gap||pts.some(p=>field.where(p[0],p[1]).clear<gap))return;
    const g=out[Math.min(slices-1,Math.floor(q.s/track.length*slices))],at=g.pos.length/3,up=(pts[1][1]-pts[0][1])*(pts[2][0]-pts[0][0])-(pts[1][0]-pts[0][0])*(pts[2][1]-pts[0][1])>0,k=.95+.1*noise(cx/13,cz/13);
    for(const p of up?pts:[...pts].reverse()){g.pos.push(p[0],field.height(p[0],p[1])+lift,p[1]);g.col.push(...tone.map(v=>v*k),alpha);}
    for(let i=2;i<pts.length;i++)g.idx.push(at,at+i-1,at+i);
  };
  const lifts={apron:.05,taxi:.09,runway:.13},line=.19;
  const inside=(x,z,kinds)=>strips.some(s=>kinds.includes(s.kind)&&s.mid.some(([a,b,n,m])=>{const u=(x-a)*n+(z-b)*m,v=(x-a)*m-(z-b)*n;return Math.abs(u)<s.width/2&&Math.abs(v)<4.6;}));
  for(const {kind,width,mid} of strips){
    const cols=Math.max(1,Math.ceil(width/8)),tone=T[kind==='apron'?'concrete':kind],alpha=kind==='runway'?.9:1,at=(p,q)=>[p[0]+p[2]*q,p[1]+p[3]*q];
    const bar=(p,P,q,w,color)=>face([at(p,q-w/2),at(P,q-w/2),at(P,q+w/2),at(p,q+w/2)],line,T[color],0);
    for(let i=0;i+1<mid.length;i++){
      const p=mid[i],P=mid[i+1];
      for(let c=0;c<cols;c++){const a=-width/2+width*c/cols,b=-width/2+width*(c+1)/cols;face([at(p,a),at(P,a),at(P,b),at(p,b)],lifts[kind],tone,alpha);}
      if(kind==='taxi'){
        const x=(p[0]+P[0])/2,z=(p[1]+P[1])/2;if(inside(x,z,['runway']))continue;
        bar(p,P,0,.42,'yellow');if(!inside(x,z,['apron']))for(const e of [-1,1])bar(p,P,e*(width/2-.6),.3,'yellow');
      }
      if(kind==='apron'&&i%4===1&&width>30)bar(p,P,width*.18,.3,'yellow');
    }
  }
  for(const r of RUNWAYS){                                      // white edge lines, dashes, keys and numbers
    const c=Math.cos(r.a),s=Math.sin(r.a),P=(u,v)=>[r.x+c*u-s*v,r.z+s*u+c*v],box=(u,v,l,w)=>{const n=Math.ceil(l/8);for(let i=0;i<n;i++){const a=u+l*i/n,b=u+l*(i+1)/n;face([P(a,v-w/2),P(b,v-w/2),P(b,v+w/2),P(a,v+w/2)],line,T.line,0);}};
    for(const e of [-1,1])box(6,e*(r.width/2-1.2),r.length-12,.9);
    for(let u=84;u<r.length-94;u+=42)box(u,0,24,.95);
    for(const end of [0,1]){
      const flip=(u,l)=>end?r.length-u-l:u;
      for(let i=0;i<8;i++)box(flip(9,24),(i<4?i-4.1:i-2.9)*r.width*.098,24,r.width*.052);
      for(const e of [-1,1]){box(flip(150,26),e*r.width*.2,26,3.6);for(let k=0;k<3;k++)box(flip(112,16),e*(r.width*.16+k*2.3),16,1.3);}
      [...r.name[end]].forEach((d,k)=>[...DIGIT[d]].forEach((on,q)=>{if(on==='1'){const col=q%3,row=Math.floor(q/3),u=58-row*3,v=(k?1.1:-6.2)+col*1.75;box(flip(u-3,3),end?-v-.87:v+.87,3,1.78);}}));
    }
  }
  return out;
}
