// Red Quarry only: desert ground, the river canyon outside the arch bend and the
// verge colours. Plain numbers, no Three.js: tools/red-quarry-models bakes with
// the same rules. Pictures only; the road, kerbs, walls and physics are untouched.
import {WALL} from './track-geometry.js';

export const GROUND={y:-.07,cell:28,split:4,reach:78,extent:620};      // metres (제안)
// Parts of the lap in metres (제안): [name, from, to, gravel share, dry grass share].
export const ZONES=[['base',2500,230,.62,.2],['benches',230,800,.7,.1],['crusher',800,1150,.85,.05],['canyon',1150,1700,.35,.5],['arch',1700,2300,.4,.42],['display',2300,2500,.66,.18]];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b);
export const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t,mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
export const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
export function noise(x,z){
  const h=(i,j)=>{let n=Math.imul(i,374761393)^Math.imul(j,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
}
// Nearest course point: metres beyond the outer face of the wall, distance along the lap, side (+1 right).
export function corridor(track){
  const cell=40,grid=new Map(),key=(i,j)=>i*4096+j;
  for(let k=0;k<track.count;k++){const c=key(Math.floor(track.xs[k]/cell),Math.floor(track.ys[k]/cell));if(!grid.has(c))grid.set(c,[]);grid.get(c).push(k);}
  // Flat copies of the segments: this runs tens of thousands of times while the course loads.
  const N=track.count,seg=new Float64Array(N*5),x0=Math.min(...track.xs),x1=Math.max(...track.xs),z0=Math.min(...track.ys),z1=Math.max(...track.ys),pad=Math.max(...track.hw)+track.grass+WALL.thickness;
  for(let k=0;k<N;k++){const n=(k+1)%N,bx=track.xs[n]-track.xs[k],bz=track.ys[n]-track.ys[k];seg.set([track.xs[k],track.ys[k],bx,bz,bx*bx+bz*bz],k*5);}
  return (x,z,limit=100)=>{
    if(Math.max(x0-x,x-x1,z0-z,z-z1)>limit+pad)return {clear:limit,s:0,side:0};
    const I=Math.floor(x/cell),J=Math.floor(z/cell),out={clear:limit,s:0,side:0};
    for(let r=0;(r-1)*cell<out.clear+20&&r<=Math.ceil(limit/cell)+1;r++)for(let i=I-r;i<=I+r;i++)for(let j=J-r;j<=J+r;j+=Math.abs(i-I)===r?1:2*r||1){
      const list=grid.get(key(i,j));if(!list)continue;
      for(const k of list){
        const q=k*5,ax=x-seg[q],az=z-seg[q+1],bx=seg[q+2],bz=seg[q+3],n=k+1===N?0:k+1;
        const t=Math.max(0,Math.min(1,(ax*bx+az*bz)/seg[q+4])),ex=ax-bx*t,ez=az-bz*t;
        const c=Math.sqrt(ex*ex+ez*ez)-mix(track.hw[k],track.hw[n],t)-track.grass-WALL.thickness;
        if(c<out.clear){out.clear=c;out.s=track.cum[k]+t*(track.cum[k+1]-track.cum[k]);out.side=bx*az-bz*ax>0?1:-1;}
      }
    }
    return out;
  };
}
// The river: [x, z, water level, half width]. It falls down a side valley in steps and
// then runs through the gorge beside the arch bend (제안).
const COURSE=[[-1040,120,66,40],[-940,205,58,36],[-860,150,51,42],[-806,176,46,34],[-797,180,39,38],[-745,240,34,34],[-680,215,28,42],[-606,262,22,32],[-598,266,16,36],[-548,268,12,42],[-505,312,8,32],[-462,318,4,38],[-454,322,-1.6,34],[-410,384,-3.4,30],[-330,462,-5,29],[-214,520,-6.4,28],[-80,560,-6.8,28],[40,588,-7,28],[150,640,-7.2,28],[230,740,-7.4,30],[260,900,-7.6,34]];
// The same course as a smooth line with uneven banks. Falls stay sharp: only the plan is rounded.
export const RIVER=COURSE.flatMap((b,i)=>{
  if(i===COURSE.length-1)return [b];
  const a=COURSE[Math.max(0,i-1)],c=COURSE[i+1],d=COURSE[Math.min(COURSE.length-1,i+2)],n=Math.max(1,Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/20));
  return Array.from({length:n},(_,k)=>{const t=k/n,q=j=>.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t*t*t);return [n>1?q(0):b[0],n>1?q(1):b[1],mix(b[2],c[2],t),mix(b[3],c[3],t)*(.84+.32*noise(i*3.7+k*.9,2.5))];});
});
export function riverAt(x,z){
  let near=1e18,at=1,u=0;
  for(let i=1;i<RIVER.length;i++){
    const a=RIVER[i-1],b=RIVER[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz))),ex=x-a[0]-dx*t,ez=z-a[1]-dz*t,d=ex*ex+ez*ez;
    if(d<near){near=d;at=i;u=t;}
  }
  const a=RIVER[at-1],b=RIVER[at];return {d:Math.sqrt(near),level:mix(a[2],b[2],u),half:mix(a[3],b[3],u)};
}
// Height of the ground at a world point. q = corridor(x, z), pads = [x, z, base] of the shared facilities.
export function heightAt(x,z,q,pads=[]){
  const c=q.clear,far=smooth(16,90,c),hill=(noise(x/95+5,z/95)-.38)*16+(noise(x/31,z/31+7)-.5)*3.4,west=smooth(-250,-480,x)*smooth(620,420,z)*smooth(-160,60,z);
  let h=GROUND.y+far*mix(hill*smooth(20,240,c),hill*.5+smooth(-330,-900,x)*62,west);
  const r=riverAt(x,z),cut=smooth(r.half+44,r.half+3,r.d)*smooth(7,15,c);
  h=mix(h,Math.min(h,r.level-1.3),cut);
  for(const [px,pz,base] of pads){const w=smooth(21,11,Math.hypot(x-px,z-pz))*smooth(.5,3,c);if(w)h=mix(h,Math.max(-1.7,base)+.1,w);}
  return h;
}
export const TONES={soil:0xb9744f,rust:0xa35e41,sand:0xcfa577,gravel:0xbfa68c,pale:0xd8c0a0,dry:0xb9a363,sage:0x93995f,far:0xc58f7d};
const T=Object.fromEntries(Object.entries(TONES).map(([k,v])=>[k,linear(v)]));
export function yardTone(x,z,s,h=0){
  const [,,,stones,grass]=zoneAt(s),big=noise(x/43+3,z/43+8),mid=noise(x/13,z/13+4),fine=noise(x/5,z/5);
  let c=mix3(T.soil,T.rust,smooth(.5,.8,big));c=mix3(c,T.sand,smooth(.52,.8,mid*.6+(1-big)*.4));
  c=mix3(c,mix3(T.gravel,T.pale,fine),smooth(1-stones*.8,1.12-stones*.62,noise(x/19+40,z/19)*.7+fine*.3));
  c=mix3(c,mix3(T.dry,T.sage,smooth(.4,.75,fine)),smooth(1.02-grass,1.2-grass,noise(x/16+20,z/16)*.75+fine*.25)*.8);
  return mix3(c,T.rust,smooth(-1,-5,h)*.6).map(v=>v*(.93+.14*fine));
}
// Flat verge: sandy beside the kerbs (never the red of the kerbs), red soil only along the wall.
export const VERGE={edge:0xcdb48e,sand:0xc7a57c,soil:0xb0704e,trap:0xd4c5ac,dry:0xb9a56c};
const E=Object.fromEntries(Object.entries(VERGE).map(([k,v])=>[k,linear(v)]));
export function vergeTone(track,i,side,atWall){
  const n=track.count,s=track.cum[i%n],near=[-16,-8,0,8,16].reduce((a,d)=>a+track.curvature[(i+d+n)%n],0)/5;
  const trap=smooth(.003,.008,-near*side),patch=noise(s/21+side*7,3.3),grass=smooth(.5,.78,noise(s/17+side*3,9.1));
  let c=atWall?mix3(E.sand,E.soil,smooth(.12,.5,patch)):mix3(E.edge,E.sand,smooth(.3,.8,patch));
  c=mix3(c,E.dry,grass*(atWall?.6:.3));
  return mix3(c,E.trap,trap*(atWall?.7:.85)).map(v=>v*(.95+.1*noise(s/6,side)));
}
// One terrain for near and far: 28 m squares, split into 7 m ones beside the course, no gaps between them.
export function buildYard(track,slices,pads=[]){
  const near=corridor(track),{cell,split,reach,extent}=GROUND,x0=Math.floor((Math.min(...track.xs)-extent)/cell)*cell,z0=Math.floor((Math.min(...track.ys)-extent)/cell)*cell;
  const nx=Math.ceil((Math.max(...track.xs)+extent-x0)/cell),nz=Math.ceil((Math.max(...track.ys)+extent-z0)/cell),step=cell/split,mid=[x0+nx*cell/2,z0+nz*cell/2];
  const info=new Map(),at=(i,j)=>{                         // i, j in 7 m steps
    const k=i*8192+j;if(info.has(k))return info.get(k);
    const x=x0+i*step,z=z0+j*step,q=near(x,z,260),h=heightAt(x,z,q,pads),foot=1-.14*smooth(5,0,Math.abs(q.clear)),c=yardTone(x,z,q.s,h);
    const p={x,z,h,s:q.s,color:mix3(c.map(v=>v*foot),T.far,smooth(120,250,q.clear)*.75)};info.set(k,p);return p;
  };
  const fine=new Uint8Array(nx*nz),isFine=(i,j)=>i>=0&&j>=0&&i<nx&&j<nz&&fine[i*nz+j]===1,where=[],q0=i=>x0+(i+.5)*cell,q1=j=>z0+(j+.5)*cell,quarter=(i,j)=>groups[slices+(q0(i)<mid[0]?0:1)+(q1(j)<mid[1]?0:2)];
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){const q=near(q0(i),q1(j),reach+1);const r=riverAt(q0(i),q1(j));where[i*nz+j]=q;if(q.clear<reach||r.d<r.half+24)fine[i*nz+j]=1;}
  const groups=Array.from({length:slices+4},()=>({pos:[],col:[],idx:[],ids:new Map()}));
  const put=(g,i,j,lerp)=>{
    const k=i*8192+j;let id=g.ids.get(k);if(id!==undefined)return id;let p=at(i,j);
    if(lerp){const [a,b,t]=lerp,A=at(...a),B=at(...b);p={...p,h:mix(A.h,B.h,t),color:mix3(A.color,B.color,t)};}
    id=g.pos.length/3;g.ids.set(k,id);g.pos.push(p.x,p.h,p.z);g.col.push(...p.color);return id;
  };
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const I=i*split,J=j*split;
    if(!isFine(i,j)){
      const g=quarter(i,j),a=put(g,I,J),b=put(g,I,J+split),c=put(g,I+split,J+split),d=put(g,I+split,J);
      g.idx.push(a,b,c,a,c,d);continue;
    }
    for(let u=0;u<split;u++)for(let v=0;v<split;v++){
      const q=near(x0+(I+u+.5)*step,z0+(J+v+.5)*step,reach+40);if(q.clear<-step)continue;
      const g=where[i*nz+j].clear<reach?groups[Math.min(slices-1,Math.floor(q.s/track.length*slices))]:quarter(i,j);
      const id=[[u,v],[u,v+1],[u+1,v+1],[u+1,v]].map(([a,b])=>{
        let lerp=null;                                     // on an edge shared with a 28 m square: lie on its straight edge
        if(b%split&&((a===0&&!isFine(i-1,j))||(a===split&&!isFine(i+1,j))))lerp=[[I+a,J],[I+a,J+split],b/split];
        if(a%split&&((b===0&&!isFine(i,j-1))||(b===split&&!isFine(i,j+1))))lerp=[[I,J+b],[I+split,J+b],a/split];
        return put(g,I+a,J+b,lerp);
      });
      g.idx.push(id[0],id[1],id[2],id[0],id[2],id[3]);
    }
  }
  return groups;
}
// Water ribbon with pale edges and white water at the falls: {points, colour} quads.
export function buildRiver(quad){
  const deep=linear(0x138f9b),mid=linear(0x2fb5b0),shallow=linear(0x7fd8c6),white=linear(0xffffff),N=RIVER.length,across=[-1.12,-.86,-.55,-.2,.12,.5,.88,1.12];
  const row=RIVER.map((p,i)=>{const a=RIVER[Math.max(0,i-1)],b=RIVER[Math.min(N-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);return across.map((k,j)=>{const e=k*p[3]*(1+(j===1||j===6?.1:0)*(noise(i*1.3,j)-.5)*4);return [p[0]-dz/l*e,p[2],p[1]+dx/l*e];});});
  for(let i=1;i<N;i++){
    const drop=RIVER[i-1][2]-RIVER[i][2],fall=drop>3.5,run=!fall&&(i<2||i>N-3?0:Math.max(RIVER[i-2][2]-RIVER[i-1][2]>3.5?1:0,noise(i*2.1,7)>.72?.45:0));
    for(let k=0;k<7;k++){
      const n=noise(i*1.7+k*2.3,k+4),base=k===0||k===6?mix3(shallow,white,.25):k===1||k===5?mix3(mid,shallow,n*.7):mix3(deep,mid,n*.8);
      quad([row[i-1][k],row[i][k],row[i][k+1],row[i-1][k+1]],fall?mix3(white,mid,k%2?.3+.2*n:.14+.2*n):mix3(base,white,run*(.35+.5*n)),fall);
    }
  }
}
