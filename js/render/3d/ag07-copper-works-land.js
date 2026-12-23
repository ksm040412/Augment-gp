// Copper Works only: ground around the course and what is kept of the old scenery
// file. Plain numbers, no Three.js, so tools/copper-models can use the same rules.
import {WALL} from './track-geometry.js';

// Triangle ranges of the canonical copper-works.glb; `triangles` guards them.
export const SOURCE={triangles:23878,gantries:20604,signs:22392,arrows:22654};
export const GROUND={y:-.07,cell:7,reach:74};      // metres (제안)
// Parts of the lap in metres. The paved share of the yard differs per part (제안).
export const ZONES=[['start',2620,300,.86],['storage',300,760,.62],['pipes',760,1390,.55],['smelter',1390,1925,.7],['cargo',1925,2390,.5],['stacks',2390,2620,.66]];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b);
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t,mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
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
export const TONES={concrete:0xb9b8b0,slab:0xa6a69f,gravel:0xab9d84,dry:0xb09f58,green:0x8d9450,earth:0x9c8f77};
const T=Object.fromEntries(Object.entries(TONES).map(([k,v])=>[k,linear(v)]));
// Yard colour and how paved it is, at a world point.
export function yardTone(x,z,s){
  const paved=zoneAt(s)[3],big=noise(x/31+3,z/31+8),mid=noise(x/11,z/11+4),w=smooth(1-paved-.13,1-paved+.13,big*.72+mid*.28);
  const soft=mix3(mix3(T.gravel,T.dry,smooth(.42,.62,mid)),T.green,smooth(.6,.82,noise(x/17+20,z/17)));
  const hard=mix3(T.concrete,T.slab,smooth(.35,.65,noise(x/23,z/23+40))),k=.93+.14*noise(x/5,z/5);
  return {color:mix3(soft,hard,w).map(c=>c*k),paved:w};
}
// Flat run-off beside the asphalt: gravel outside corners, concrete with dry grass at the wall on straights.
export function shoulderTone(track,i,side,atWall){
  const n=track.count,s=track.cum[i%n],near=[-16,-8,0,8,16].reduce((a,d)=>a+track.curvature[(i+d+n)%n],0)/5;
  const trap=smooth(.003,.008,-near*side),patch=noise(s/9+side*7,3.3),grass=smooth(.45,.7,patch)*(atWall?1:.25);
  const plain=mix3(T.concrete,mix3(T.dry,T.green,smooth(.3,.7,noise(s/14,side*5+9))),grass);
  return mix3(plain,T.gravel,trap*(atWall?.9:1)).map(c=>c*(.95+.1*noise(s/4,side)));
}
// Square cells between the wall and the far floor, cut into slices of the lap.
export function buildYard(track,slices){
  const near=corridor(track),{cell,reach,y}=GROUND,xs=[...track.xs],zs=[...track.ys],x0=Math.min(...xs)-reach-20,z0=Math.min(...zs)-reach-20;
  const nx=Math.ceil((Math.max(...xs)+reach+20-x0)/cell),nz=Math.ceil((Math.max(...zs)+reach+20-z0)/cell),floor=T.earth;
  const pts=new Map(),point=(i,j)=>{
    const k=i*4096+j;if(pts.has(k))return pts.get(k);
    const x=x0+i*cell,z=z0+j*cell,q=near(x,z,reach+20),t=yardTone(x,z,q.s),edge=smooth(reach-24,reach,q.clear);
    // Dirt and a little shade gather along the foot of the wall.
    const foot=1-.16*smooth(5,0,Math.abs(q.clear)),p={x,z,...q,color:mix3(t.color.map(c=>c*foot),floor,edge),paved:t.paved*(1-edge)};
    pts.set(k,p);return p;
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
// ---- distant buildings of the old file, repainted ----
const code=(r,g,b)=>Math.round(r*100)*10000+Math.round(g*100)*100+Math.round(b*100);
const PART=new Map([
  ...[[.18,.12,.10],[.09,.08,.07],[.12,.11,.09]].map(c=>[code(...c),'glass']),
  ...[[.17,.10,.06],[.14,.10,.07],[.08,.07,.05],[.19,.11,.06]].map(c=>[code(...c),'iron']),
  ...[[.47,.29,.14],[.51,.29,.13]].map(c=>[code(...c),'stone']),
  ...[[.56,.25,.10],[.38,.14,.05],[.40,.22,.06],[.30,.17,.09],[.44,.18,.06],[.33,.09,.03],[.14,.08,.06]].map(c=>[code(...c),'roof']),
  ...[[.30,.09,.03],[.41,.17,.06],[.46,.17,.06],[.14,.08,.05]].map(c=>[code(...c),'stack']),
]);
export const OLD_WALLS=[[0xb5533b,'brick'],[0x99533b,'brick'],[0xbdbbb2,'paint'],[0x9fb0b8,'sheet'],[0xcb7350,'brick'],[0xd9cfbc,'paint']];
const FIXED={glass:[0x4b6d84,'glass'],iron:[0x4a555c,'paint'],stone:[0xd3cabb,'paint'],stack:[0xa9503a,'brick']},ROOFS=[0x59646b,0x7d8a90,0x8f5644];
// kept: [first triangle, end, wall paint]. Calls triangle(points, normal, colour, kind) for each.
export function repaintOld({position,color,index,colorSize},kept,triangle){
  for(const [from,to,paint] of kept)for(let t=from;t<to;t++){
    const v=[0,1,2].map(i=>{const q=index[t*3+i]*3;return [position[q],position[q+1],position[q+2]];}),c=index[t*3]*colorSize;
    const u=[0,1,2].map(i=>v[1][i]-v[0][i]),w=[0,1,2].map(i=>v[2][i]-v[0][i]),n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n);if(l<1e-6)continue;
    const part=PART.get(code(color[c],color[c+1],color[c+2])),look=part==='roof'?[ROOFS[paint%3],'sheet']:part?FIXED[part]:OLD_WALLS[paint];
    triangle(v,n.map(x=>x/l),look[0],look[1]);
  }
}
