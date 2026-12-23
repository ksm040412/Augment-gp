// Meridian GP only: ground around the course, turf colours, and what is kept
// of the old scenery file. Plain numbers, no Three.js, so tools/meridian-models can use
// the same rules. Colours only: the asphalt and turf keep their vertices.
import {WALL} from './track-geometry.js';

// Triangle ranges of the canonical meridian-gp.glb; `triangles` guards them. Kept: start sign, corner arrows.
export const SOURCE={triangles:27104,sign:[7980,8198],arrows:[10118,11714]};
export const GROUND={y:-.07,cell:7,reach:74};      // metres (제안)
// Parts of the lap in metres: how much is paved, and the paving (제안).
export const ZONES=[['start',2900,400,.86,'slab'],['festival',400,950,.6,'plaza'],['stadium',950,1500,.62,'plaza'],['park',1500,2150,.1,'plaza'],['village',2150,2900,.72,'slab']];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b);
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t,mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
export const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
export function noise(x,z){
  const h=(i,j)=>{let n=Math.imul(i,374761393)^Math.imul(j,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
}
// Nearest course point: metres beyond the outer face of the wall, and distance along the lap.
export function corridor(track){
  const cell=40,grid=new Map(),key=(i,j)=>i*4096+j;
  for(let k=0;k<track.count;k++){const c=key(Math.floor(track.xs[k]/cell),Math.floor(track.ys[k]/cell));if(!grid.has(c))grid.set(c,[]);grid.get(c).push(k);}
  return (x,z,limit=100)=>{
    const I=Math.floor(x/cell),J=Math.floor(z/cell),out={clear:limit,s:0};
    for(let r=0;(r-1)*cell<out.clear+20&&r<=Math.ceil(limit/cell)+1;r++)for(let i=I-r;i<=I+r;i++)for(let j=J-r;j<=J+r;j+=Math.abs(i-I)===r?1:2*r||1){
      for(const k of grid.get(key(i,j))??[]){
        const n=(k+1)%track.count,ax=track.xs[k],az=track.ys[k],bx=track.xs[n]-ax,bz=track.ys[n]-az;
        const t=Math.max(0,Math.min(1,((x-ax)*bx+(z-az)*bz)/(bx*bx+bz*bz)));
        const c=Math.hypot(x-ax-bx*t,z-az-bz*t)-mix(track.hw[k],track.hw[n],t)-track.grass-WALL.thickness;
        if(c<out.clear){out.clear=c;out.s=track.cum[k]+t*(track.cum[k+1]-track.cum[k]);}
      }
    }
    return out;
  };
}
export const TONES={slab:0xb4b8ba,plaza:0xd6cdb8,lawn:0x6fb046,lawn2:0x5b9b3d,floor:0x68a546};
const T=Object.fromEntries(Object.entries(TONES).map(([k,v])=>[k,linear(v)]));
// Colour and how paved it is, at a world point.
export function yardTone(x,z,s){
  const [,,,paved,kind]=zoneAt(s),big=noise(x/31+3,z/31+8),mid=noise(x/11,z/11+4),w=smooth(1-paved-.08,1-paved+.08,big*.72+mid*.28);
  const k=.95+.1*noise(x/5,z/5);
  return {color:mix3(mix3(T.lawn,T.lawn2,smooth(.35,.65,mid)),T[kind],w).map(c=>c*k),paved:w};
}
// Mown turf beside the asphalt: light and dark bands across the strip.
export function turfTone(track,i,side,atWall){
  const s=track.cum[i%track.count],band=smooth(.35,.65,Math.sin(s/12*Math.PI)*.5+.5);
  return mix3(T.lawn2,T.lawn,band).map(c=>c*(atWall?.86:1.04)*(.97+.06*noise(s/4,side)));
}
// Square cells between the wall and the far floor, cut into slices of the lap.
export function buildYard(track,slices){
  const near=corridor(track),{cell,reach,y}=GROUND,xs=[...track.xs],zs=[...track.ys],x0=Math.min(...xs)-reach-20,z0=Math.min(...zs)-reach-20;
  const nx=Math.ceil((Math.max(...xs)+reach+20-x0)/cell),nz=Math.ceil((Math.max(...zs)+reach+20-z0)/cell),pts=new Map();
  const point=(i,j)=>{
    const k=i*4096+j;if(pts.has(k))return pts.get(k);
    const x=x0+i*cell,z=z0+j*cell,q=near(x,z,reach+20),t=yardTone(x,z,q.s),edge=smooth(reach-24,reach,q.clear),foot=1-.14*smooth(5,0,Math.abs(q.clear));
    const p={x,z,...q,color:mix3(t.color.map(c=>c*foot),T.floor,edge),paved:t.paved*(1-edge)};pts.set(k,p);return p;
  };
  const out=Array.from({length:slices},()=>({pos:[],col:[],idx:[],ids:new Map()}));
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const c=near(x0+(i+.5)*cell,z0+(j+.5)*cell,reach+20);if(c.clear>=reach||c.clear<-cell)continue;
    const g=out[Math.min(slices-1,Math.floor(c.s/track.length*slices))],id=[[i,j],[i,j+1],[i+1,j+1],[i+1,j]].map(([a,b])=>{
      const k=a*4096+b;if(!g.ids.has(k)){const p=point(a,b);g.ids.set(k,g.pos.length/3);g.pos.push(p.x,y,p.z);g.col.push(...p.color,p.paved);}return g.ids.get(k);
    });
    g.idx.push(id[0],id[1],id[2],id[0],id[2],id[3]);
  }
  return out;
}
