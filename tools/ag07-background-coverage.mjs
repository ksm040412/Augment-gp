// CPU-only structural proxy. Along the actual route, count centerline samples
// within a 40 m horizontal disk of an upright decorative surface >=0.6 m above
// its connected component's foot. NOT visibility, screen coverage or gameplay.
// Terrain/sky/ribbons/walls/boards/vehicles are not the new facility pass.
// The legacy GLBs merge scenery into one mesh so semantics cannot be recovered
// exactly. Reject wide landforms, flat sheets and terrain slopes identically in
// both versions; cliff faces or very long structures can still be misclassified.
import fs from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
import {installTracksideKit} from '../js/render/3d/ag07-trackside-kit.js';
import {installAeroFieldScenery} from '../js/render/3d/ag07-aero-field-scenery.js';
import {installAG07LumenDistrict} from '../js/render/3d/ag07-lumen-district.js';
const root=new URL('../',import.meta.url),read=p=>fs.readFileSync(new URL(p,root));
const json=p=>JSON.parse(read(p)),defs=json('data/ag07-courses.json').tracks;
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const glb=async id=>(await new GLTFLoader().parseAsync(ab(read('art/ag07/courses/'+id+'.glb')),'')).scene;
const radius=40,segmentDistance=(x,z,a,b)=>{
 const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
 return (x-a.x-t*dx)**2+(z-a.z-t*dz)**2;
};
function diskReaches(x,z,a,b,c){
 const orient=(u,v)=>((v.x-u.x)*(z-u.z)-(v.z-u.z)*(x-u.x));
 const area=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
 if(Math.abs(area)>1e-6){const v=[orient(a,b),orient(b,c),orient(c,a)];if(v.every(q=>q>=0)||v.every(q=>q<=0))return true;}
 return Math.min(segmentDistance(x,z,a,b),segmentDistance(x,z,b,c),segmentDistance(x,z,c,a))<=radius**2;
}
function surfaces(group,cb){
 group.updateMatrixWorld(true);
 group.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const pos=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index,n=idx?.count||pos.count,M=new T.Matrix4(),inst=new T.Matrix4();
  for(let rep=0;rep<(mesh.isInstancedMesh?mesh.count:1);rep++){
   if(mesh.isInstancedMesh){mesh.getMatrixAt(rep,inst);M.multiplyMatrices(mesh.matrixWorld,inst);}else M.copy(mesh.matrixWorld);
   const verts=[],ids=[],same=new Map(),par=[];
   const find=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i;};
   for(let i=0;i<pos.count;i++){
    const v=new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(M),k=[v.x,v.y,v.z].map(v=>Math.round(v*100)).join(',');
    let id=same.get(k);if(id===undefined){id=verts.length;verts.push(v);same.set(k,id);par.push(id);}ids.push(id);
   }
   const get=i=>ids[idx?idx.getX(i):i];
   for(let i=0;i<n;i+=3){const a=find(get(i));par[find(get(i+1))]=a;par[find(get(i+2))]=a;}
   const components=new Map();for(let i=0;i<verts.length;i++){const id=find(i);let bounds=components.get(id);if(!bounds){bounds=new T.Box3();components.set(id,bounds);}bounds.expandByPoint(verts[i]);}
   const ab=new T.Vector3(),ac=new T.Vector3(),norm=new T.Vector3();
   for(let i=0;i<n;i+=3){
    const ai=get(i),a=verts[ai],b=verts[get(i+1)],c=verts[get(i+2)],bounds=components.get(find(ai));
    const dx=bounds.max.x-bounds.min.x,dz=bounds.max.z-bounds.min.z;
    if((Math.max(dx,dz)>200&&Math.min(dx,dz)>65)||Math.max(a.y,b.y,c.y)<bounds.min.y+.6)continue;
    norm.crossVectors(ab.subVectors(b,a),ac.subVectors(c,a));const len=norm.length();
    // Up to 12° from vertical. A flat roof, bank, runway paint or meadow is
    // not an upright barrier/service structure, independent of world elevation.
    if(len<.00001||Math.abs(norm.y/len)>.21)continue;
    cb(a,b,c);
   }
  }
 });
}
function coverage(group,bins,hits){
 surfaces(group,(a,b,c)=>{
   const x0=Math.floor((Math.min(a.x,b.x,c.x)-radius)/radius),x1=Math.floor((Math.max(a.x,b.x,c.x)+radius)/radius);
   const z0=Math.floor((Math.min(a.z,b.z,c.z)-radius)/radius),z1=Math.floor((Math.max(a.z,b.z,c.z)+radius)/radius);
   for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)for(const p of bins.get(x+','+z)||[]){
     if(!hits[p.i]&&diskReaches(p.x,p.z,a,b,c))hits[p.i]=1;
   }
 });
}
function metrics(hits,step){
 let gap=0,longest=0,n=0;for(const v of hits)n+=v;
 for(const v of [...hits,...hits]){gap=v?0:gap+1;longest=Math.max(longest,gap);}
 return {samples:n,percent:+(100*n/hits.length).toFixed(1),longestUncoveredM:+(Math.min(longest,hits.length)*step).toFixed(1)};
}
globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>{}})})};
const courses={};
for(const c of AG07_COURSES.slice(1)){
 const t=buildTrack(defs[c.id]),n=Math.ceil(t.length),step=t.length/n,src=new T.Scene(),added=new T.Scene(),bins=new Map();
 const loaded=await glb(c.id);src.add(loaded);
 if(c.id==='glass-gate')src.add(await glb('glass-gate-district'));
 if(c.id==='lumen-city')installAG07LumenDistrict({meta:json('art/ag07/lumen-district.json'),bin:ab(read('art/ag07/lumen-district.bin'))},{scene:src,track:t});
 for(let i=0;i<n;i++){
   const p=poseAt(t,i*step),key=Math.floor(p.x/radius)+','+Math.floor(p.y/radius);
   if(!bins.has(key))bins.set(key,[]);bins.get(key).push({x:p.x,z:p.y,i});
 }
 const kit=installTracksideKit({scene:added,track:t},c),air=c.id==='aero-field'?installAeroFieldScenery({scene:added,track:t,scenery:loaded}):null;
 const initial=new Uint8Array(n);coverage(src,bins,initial);
 const result=initial.slice();coverage(added,bins,result);
 courses[c.id]={sampleCount:n,before:metrics(initial,step),after:metrics(result,step)};
 air?.dispose();kit.dispose();
}
console.log(JSON.stringify({metric:'~1m centerline sites within 40m horizontal XZ distance of an upright scenic face reaching at least 0.6m above its connected foot. Geometry proxy, not a line-of-sight test.',filters:'No runtime road/wall/boards/cars; reject wide merged components (>200m long and >65m wide), slopes and flat roofs/terrain. Legacy GLB semantic ambiguity remains; do not compare absolute figures with a different survey.',courses},null,2));
