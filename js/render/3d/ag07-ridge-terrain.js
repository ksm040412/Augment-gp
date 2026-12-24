// Ridge Park only: reshapes the hill mesh inside ridge-park.glb for drawing. The
// file joins terrain, distant trees and buildings into one list of flat triangles;
// this module softens the big facets (shared normals and colours, rounder hills
// beside the course) and leaves out what the new models replace. Plain numbers, no
// Three.js: the placement baker in tools/ridge-models reads the same hill heights.
import {WALL,offsetPointAt} from './track-geometry.js';
import {poseAt} from '../../sim/track.js';

// Triangle ranges of the canonical file. SOURCE guards them.
export const SOURCE={triangles:24616,terrain:7410,lake:7500,trees:22300,buildings:23560};
export const OLD_TREE_CLEAR=62;            // metres from the course where new trees take over (제안)
const NEAR=105,ROUND=.92,CELL=420,SPARSE=1500; // subdivided band, hill softness, culling cell, small-cell limit (제안)
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
function noise(x,z){
  const h=(i,j)=>{let n=Math.imul(i,374761393)^Math.imul(j,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
}
// Distance from the course centre line minus the outer face of its wall.
export function wallClearance(track){
  const step=2,cell=40,grid=new Map(),key=(i,j)=>i*4096+j;
  for(let k=0;k<track.count;k+=step){const c=key(Math.floor(track.xs[k]/cell),Math.floor(track.ys[k]/cell));if(!grid.has(c))grid.set(c,[]);grid.get(c).push(k);}
  return (x,z,limit=200)=>{
    const I=Math.floor(x/cell),J=Math.floor(z/cell);let best=limit;
    for(let r=0;r<=Math.ceil(limit/cell)+1&&(r-1)*cell<best+20;r++)for(let i=I-r;i<=I+r;i++)for(let j=J-r;j<=J+r;j++){
      if(Math.max(Math.abs(i-I),Math.abs(j-J))!==r)continue;
      for(const k of grid.get(key(i,j))??[]){
        // nearest point of the two segments that meet at k
        for(const n of [k-step,k+step]){
          const m=(n+track.count)%track.count,ax=track.xs[k],az=track.ys[k],bx=track.xs[m]-ax,bz=track.ys[m]-az;
          const t=Math.max(0,Math.min(1,((x-ax)*bx+(z-az)*bz)/(bx*bx+bz*bz||1)));
          best=Math.min(best,Math.hypot(x-ax-bx*t,z-az-bz*t)-mix(track.hw[k],track.hw[m],t)-track.grass-WALL.thickness);
        }
      }
    }
    return best;
  };
}
// Geometry matches the Blender lake's local axes and radii (metres).
export const VALLEY_LAKE=Object.freeze({s:1315,lat:46,turn:0,rx:50,rz:18,base:.92});
export function lakeDistance(track){
  const l=VALLEY_LAKE,p=poseAt(track,l.s),q=offsetPointAt(track,l.s,l.lat),a=p.heading+l.turn,k=Math.sign(l.lat),dx=k*Math.sin(a),dz=-k*Math.cos(a);
  return (x,z)=>Math.hypot(((x-q.x)*dz-(z-q.y)*dx)/l.rx,((x-q.x)*dx+(z-q.y)*dz)/l.rz);
}
export function reshapeRidge({position,normal,color,index,colorSize=3},track,{valley=true}={}){
  if(index.length!==SOURCE.triangles*3)throw new Error('Unexpected Ridge Park scenery file');
  const clear=wallClearance(track),ids=new Map(),V=[],vertex=(x,y,z)=>{
    const k=Math.round(x*50)+','+Math.round(y*50)+','+Math.round(z*50);
    if(!ids.has(k)){ids.set(k,V.length);V.push([x,y,z]);}return ids.get(k);
  };
  let faces=[];
  for(let t=0;t<SOURCE.terrain;t++){
    const v=[0,1,2].map(i=>{const q=index[t*3+i]*3;return vertex(position[q],position[q+1],position[q+2]);}),c=index[t*3]*colorSize;
    if(v[0]===v[1]||v[1]===v[2]||v[0]===v[2])continue;
    faces.push({v,c:[color[c],color[c+1],color[c+2]]});
  }
  const cross=f=>{const [a,b,c]=f.v.map(i=>V[i]),u=[0,1,2].map(i=>b[i]-a[i]),w=[0,1,2].map(i=>c[i]-a[i]);return [u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];};
  const unit=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l);};
  const normals=()=>{const N=V.map(()=>[0,0,0]);for(const f of faces){f.n=cross(f);for(const i of f.v)for(let k=0;k<3;k++)N[i][k]+=f.n[k];}return N.map(unit);};
  let N=normals();
  // One split beside the course. A new middle point follows the curve of its two
  // ends; along the edge of the band, and next to the wall, it stays on the line.
  const near=f=>clear(...[0,2].map(k=>(V[f.v[0]][k]+V[f.v[1]][k]+V[f.v[2]][k])/3))<NEAR,edges=new Map(),ek=(a,b)=>a<b?a+'_'+b:b+'_'+a;
  for(const f of faces)if(f.near=near(f))for(let i=0;i<3;i++){const k=ek(f.v[i],f.v[(i+1)%3]);edges.set(k,(edges.get(k)??0)+1);}
  const mids=new Map(),middle=(a,b)=>{
    const k=ek(a,b);if(mids.has(k))return mids.get(k);
    const A=V[a],B=V[b],p=[0,1,2].map(i=>(A[i]+B[i])/2),free=clear(p[0],p[2]);
    if(edges.get(k)===2&&free>3&&p[1]>-1){
      const wa=[0,1,2].reduce((s,i)=>s+(B[i]-A[i])*N[a][i],0),wb=[0,1,2].reduce((s,i)=>s+(A[i]-B[i])*N[b][i],0),q=smooth(3,14,free);
      p[1]+=q*(Math.max(-5,Math.min(5,-(wa*N[a][1]+wb*N[b][1])/8*1.35))+(noise(p[0]/17,p[2]/17)-.5)*1.5);
    }
    V.push(p);mids.set(k,V.length-1);return V.length-1;
  };
  faces=faces.flatMap(f=>{
    if(!f.near)return [f];
    const [a,b,c]=f.v,ab=middle(a,b),bc=middle(b,c),ca=middle(c,a);
    return [[a,ab,ca],[ab,b,bc],[ca,bc,c],[ab,bc,ca]].map(v=>({v,c:f.c,near:true}));
  });
  // Refine only the lake basin so the water never intersects coarse grass
  // facets. Outside its soft bank all midpoint vertices remain on the
  // original triangles; track corridor vertices are never moved.
  const lake=lakeDistance(track);
  if(valley){
    const nearLake=f=>Math.min(...f.v.map(i=>lake(V[i][0],V[i][2])),lake(...[0,2].map(k=>f.v.reduce((s,i)=>s+V[i][k],0)/3)))<1.85;
    for(let pass=0;pass<1;pass++){
      const mids=new Map(),mid=(a,b)=>{const key=ek(a,b);if(!mids.has(key)){mids.set(key,V.length);V.push(V[a].map((x,k)=>(x+V[b][k])/2));}return mids.get(key);};
      faces=faces.flatMap(f=>{
        if(!nearLake(f))return [f];
        const [a,b,c]=f.v,ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
        return [[a,ab,ca],[ab,b,bc],[ca,bc,c],[ab,bc,ca]].map(v=>({...f,v}));
      });
    }
    for(const p of V){const d=lake(p[0],p[2]);if(d>=1.46||clear(p[0],p[2])<3)continue;
      const bed=VALLEY_LAKE.base+(d<1.06?-1.0:mix(-1.0,.32,smooth(1.06,1.17,d)));
      p[1]=mix(p[1],bed,1-smooth(1.13,1.46,d));
    }
  }
  N=normals();
  // Shared colours stay within one kind of ground, so meadow does not smear into rock.
  const kind=c=>Math.min(...c)>.55?2:c[1]>Math.max(c[0],c[2])*1.12?0:1,C=[0,1,2].map(()=>V.map(()=>[0,0,0,0]));
  for(const f of faces){const area=Math.sqrt(Math.hypot(...f.n));f.kind=kind(f.c);for(const i of f.v){const q=C[f.kind][i];for(let k=0;k<3;k++)q[k]+=f.c[k]*area;q[3]+=area;}}
  // Output buffers per culling cell: position, normal, colour.
  const cells=new Map(),cellOf=(x,z)=>{const k=Math.floor(x/CELL)+','+Math.floor(z/CELL);if(!cells.has(k))cells.set(k,{pos:[],nor:[],col:[]});return cells.get(k);};
  for(const f of faces){
    const m=[0,1,2].map(k=>(V[f.v[0]][k]+V[f.v[1]][k]+V[f.v[2]][k])/3),out=cellOf(m[0],m[2]),n=unit(f.n);
    const snow=f.kind===2,green=f.kind===0?1:0,w=green?ROUND:.22,blend=green?.9:.35;
    for(const i of f.v){
      const p=V[i],s=N[i],a=C[f.kind][i],q=unit([0,1,2].map(k=>mix(n[k],s[k],w))),c=[0,1,2].map(k=>mix(f.c[k],a[k]/a[3],blend));
      if(!snow){                              // meadow bands, bare earth where it is steep
        const g=noise(p[0]/46+9,p[2]/46)-.5,h=noise(p[0]/13,p[2]/13+5)-.5,steep=green*smooth(.84,.6,s[1])*.4,lift=1+(green?.34:.16)*g+(green?.18:.1)*h;
        const earth=[.24,.205,.12];for(let k=0;k<3;k++)c[k]=mix(c[k]*lift*(k===0?1+.22*g:1),earth[k]*lift,steep);
        if(green&&p[1]<38){
          // Low valleys transition from fresh meadow to dark pine litter
          // and exposed earth, without cell-aligned hard boundaries.
          const damp=smooth(.34,.73,noise(p[0]/67+18,p[2]/53-2)),bare=smooth(.63,.90,noise(p[0]/21-7,p[2]/17+3));
          const shade=[.09,.145,.045],duff=[.26,.21,.105];
          for(let k=0;k<3;k++)c[k]=mix(mix(c[k],shade[k],damp*.30),duff[k],bare*.27);
        }
      }
      if(p[1]>112){
        // Snow line follows altitude and exposure with irregular ridges rather
        // than a horizontal painted band. Preserve all authored white peaks.
        const line=137+17*(noise(p[0]/82,p[2]/68)-.5)+12*(1-s[1]);
        const cover=smooth(line-9,line+17,p[1])*(.72+.28*smooth(.12,.84,s[1]));
        const ice=[.73,.84,.88],sunlit=[.91,.94,.945],facing=smooth(-.35,.5,s[0]*.5-s[2]*.28+s[1]*.45);
        for(let k=0;k<3;k++)c[k]=mix(c[k],mix(ice[k],sunlit[k],facing),cover*(snow?.28:.96));
      }
      out.pos.push(...p);out.nor.push(...q);out.col.push(...c);
    }
  }
  // Untouched lake, distant trees and corner arrows, as they are in the file.
  const connected=(t,n)=>{let e=t+1;const has=new Set(),key=i=>{const q=index[i]*3;return position[q].toFixed(2)+position[q+1].toFixed(2)+position[q+2].toFixed(2);};
    for(let i=0;i<3;i++)has.add(key(t*3+i));while(e<n&&[0,1,2].some(i=>has.has(key(e*3+i)))){for(let i=0;i<3;i++)has.add(key(e*3+i));e++;}return e;};
  for(const [from,to,trees] of [[SOURCE.terrain,SOURCE.lake,false],[SOURCE.lake,SOURCE.trees,true],[SOURCE.buildings,SOURCE.triangles,false]])for(let t=from;t<to;){
    const e=trees?connected(t,to):to,q0=index[t*3]*3;
    if(!trees||clear(position[q0],position[q0+2])>OLD_TREE_CLEAR)for(let i=t*3;i<e*3;i++){
      const q=index[i]*3,c=index[i]*colorSize,o=trees?cellOf(position[q0],position[q0+2]):cellOf(position[index[i-i%3]*3],position[index[i-i%3]*3+2]);
      for(let k=0;k<3;k++){o.pos.push(position[q+k]);o.nor.push(normal[q+k]);o.col.push(color[c+k]);}
    }
    t=e;
  }
  // Sparse outer cells share one draw; the busy ones beside the course stay cullable.
  const all=[...cells.values()],small=all.filter(c=>c.pos.length/9<SPARSE),rest={pos:[],nor:[],col:[]};
  for(const c of small)for(const k of ['pos','nor','col'])for(const v of c[k])rest[k].push(v);
  return {cells:[...all.filter(c=>!small.includes(c)),rest],faces,vertices:V};
}
// Highest hill surface at (x, z), or null outside the mesh.
export function hillHeight({faces,vertices}){
  const size=24,grid=new Map();
  faces.forEach((f,n)=>{
    const p=f.v.map(i=>vertices[i]),lo=k=>Math.floor(Math.min(...p.map(q=>q[k]))/size),hi=k=>Math.floor(Math.max(...p.map(q=>q[k]))/size);
    for(let i=lo(0);i<=hi(0);i++)for(let j=lo(2);j<=hi(2);j++){const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}
  });
  return (x,z)=>{
    let best=null;
    for(const n of grid.get(Math.floor(x/size)+','+Math.floor(z/size))??[]){
      const [a,b,c]=faces[n].v.map(i=>vertices[i]),d=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(d)<1e-9)continue;
      const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/d,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/d,w=1-u-v;
      if(u<-1e-6||v<-1e-6||w<-1e-6)continue;
      const y=u*a[1]+v*b[1]+w*c[1];if(best===null||y>best)best=y;
    }
    return best;
  };
}
