// Ridge Park only: a wooded mountain lap in five parts (start chalets, pine wood,
// rock face, open view, lodge village). Blender models (tools/ridge-models) at the
// baked stations of ag07-ridge-park-sites.js, plus a softer hill mesh. Pictures
// only: no collision, light, shadow, texture, timer or random draw. If the model
// file is missing, silent or damaged the previous scenery stays as it was.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {offsetPoint,offsetPointAt,WALL} from './track-geometry.js';
import {reshapeRidge} from './ag07-ridge-terrain.js';
import {MODELS,TINTS,SITES,RAILS} from './ag07-ridge-park-sites.js';

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=16,NEAR_MARGIN=98;  // slices of the lap; metres beyond a slice's own radius (제안)
const LOD_BAND=3;                       // far→near threshold; mirror cannot alter main LOD history
const MIRROR_FAR=200;                      // only the small rear mirror sees less far than this

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('ridge-park-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadRidgeModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readRidgeModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Ridge Park models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near: parts, far: parts}}; a model without its own far shape uses the near one.
export function readRidgeModels(scene){
  const read=name=>{
    const parts=[];
    scene.getObjectByName(name)?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color}=o.geometry.attributes,index=o.geometry.index;
      if(!position||!normal||!color||!index)throw new Error('Unexpected model part in '+name);
      parts.push({position,normal,color,index,accent:o.material.name==='accent'});
    });
    return parts;
  };
  return Object.fromEntries(MODELS.map(([name,far])=>{
    const near=read(name),simple=far===null?[]:read(far);
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Ridge Park model '+name);
    return [name,{near,far:simple}];
  }));
}
// Model space (u along the wall, h up, v towards the road) → world, for one site row.
export function siteMatrix(track,[,s,lat,base,turn,scale],m=new THREE.Matrix4()){
  const p=poseAt(track,s),q=offsetPointAt(track,s,lat),a=p.heading+turn,k=lat>0?1:-1,dx=k*Math.sin(a),dz=-k*Math.cos(a);
  return m.set(dz*scale,0,dx*scale,q.x,0,scale,0,base,-dx*scale,0,dz*scale,q.y,0,0,0,1);
}
function store(){
  const pos=[],nor=[],col=[],idx=[],m=new THREE.Matrix4(),n=new THREE.Matrix3(),v=new THREE.Vector3(),paint=new THREE.Color();
  return {
    site(track,row,parts){
      siteMatrix(track,row,m);n.getNormalMatrix(m);paint.set(TINTS[row[6]]);
      for(const part of parts){
        const at=pos.length/3;
        for(let i=0;i<part.position.count;i++){
          v.fromBufferAttribute(part.position,i).applyMatrix4(m);pos.push(v.x,v.y,v.z);
          v.fromBufferAttribute(part.normal,i).applyMatrix3(n).normalize();nor.push(v.x,v.y,v.z);
          col.push(part.color.getX(i)*paint.r,part.color.getY(i)*paint.g,part.color.getZ(i)*paint.b);
        }
        for(let i=0;i<part.index.count;i++)idx.push(at+part.index.getX(i));
      }
    },
    strip(points,normal,tint){             // quads along a list of [low, high] pairs
      paint.set(tint);const at=pos.length/3;
      points.forEach(([a,b],i)=>{for(const p of [a,b]){pos.push(...p);nor.push(...normal[i]);col.push(paint.r,paint.g,paint.b);}
        if(i){const k=at+i*2;idx.push(k-2,k,k+1,k-2,k+1,k-1);}});
    },
    build(){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      g.setIndex(pos.length/3>65535?new THREE.Uint32BufferAttribute(idx,1):new THREE.Uint16BufferAttribute(idx,1));g.computeBoundingSphere();
      return g;
    },
  };
}
// White guard rail just behind the course wall: [first track point, last, side].
export const RAIL={gap:.28,low:1.04,high:1.42,post:5};
function rail(track,[from,to,side],out,simple){
  const step=simple?4:2,face=[],top=[],back=[],nf=[],nt=[],nb=[];
  for(let i=from;;i=Math.min(to,i+step)){
    const k=i%track.count,o=side*(track.hw[k]+track.grass+WALL.thickness+RAIL.gap),a=offsetPoint(track,k,o),b=offsetPoint(track,k,o+side*.14),n=[side*track.ty[k],0,-side*track.tx[k]];
    face.push([[a.x,RAIL.low,a.y],[a.x,RAIL.high,a.y]]);top.push([[a.x,RAIL.high,a.y],[b.x,RAIL.high,b.y]]);back.push([[b.x,RAIL.low,b.y],[b.x,RAIL.high,b.y]]);
    nf.push(n);nt.push([0,1,0]);nb.push(n.map(x=>-x));
    if(!simple&&(i-from)%RAIL.post===0||!simple&&i===to){
      const e=.07,t=[track.tx[k]*e,track.ty[k]*e],c=offsetPoint(track,k,o+side*.2),P=(q,s,h)=>[q.x+t[0]*s,h,q.y+t[1]*s];
      out.strip([[P(c,-1,-.5),P(c,-1,RAIL.high-.04)],[P(c,1,-.5),P(c,1,RAIL.high-.04)]],[n,n],0x9aa5a6);
    }
    if(i===to)break;
  }
  out.strip(face,nf,0xf2f4f0);out.strip(top,nt,0xffffff);if(!simple)out.strip(back,nb,0xb9c1c1);
}
class DistrictLOD extends THREE.LOD{
  update(camera){
    if(camera.far>=MIRROR_FAR){
      const a=camera.matrixWorld.elements,b=this.matrixWorld.elements;
      const d=Math.hypot(a[12]-b[12],a[13]-b[13],a[14]-b[14])/camera.zoom;
      const edge=this.levels[1].distance-(this.mainFar?LOD_BAND:0);
      this.mainFar=d>=edge;
      this._currentLevel=this.mainFar?1:0;
    }
    const far=camera.far<MIRROR_FAR||this.mainFar;
    this.levels[0].object.visible=!far;this.levels[1].object.visible=far;
  }
}
export function installRidgePark({scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='리지 파크')return nothing;
  const {position,normal,color}=source.geometry.attributes,geometries=[];
  // Everything is built before the old mesh leaves the scene.
  const land=reshapeRidge({position:position.array,normal:normal.array,color:color.array,index:source.geometry.index.array,colorSize:color.itemSize},track);
  const ground=new THREE.MeshLambertMaterial({vertexColors:true}),painted=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  ground.name='AG07 Ridge hills';painted.name='AG07 Ridge painted models';
  const root=new THREE.Group();root.name='ag07-ridge-park';
  const hills=new THREE.Group();hills.name='ag07-ridge-hills';
  land.cells.forEach((c,i)=>{
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(c.pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(c.nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c.col,3));
    g.computeBoundingSphere();geometries.push(g);const m=new THREE.Mesh(g,ground);m.name='ag07-ridge-hills-'+i;m.matrixAutoUpdate=false;hills.add(m);
  });
  const near=Array.from({length:DISTRICTS},store),far=Array.from({length:DISTRICTS},store),slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS));
  for(const row of SITES){
    const kit=models[MODELS[row[0]][0]],d=slice(row[1]);
    near[d].site(track,row,kit.near);if(kit.far.length)far[d].site(track,row,kit.far);
  }
  for(const r of RAILS)for(let a=r[0];a<r[1];){  // cut where the slices change
    const d=slice(track.cum[a%track.count]);let b=a+1;while(b<r[1]&&slice(track.cum[b%track.count])===d)b++;
    rail(track,[a,b,r[2]],near[d],false);rail(track,[a,b,r[2]],far[d],true);a=b;
  }
  const districts=near.map((s,i)=>{
    const detail=new THREE.Mesh(s.build(),painted),simple=new THREE.Mesh(far[i].build(),painted),lod=new DistrictLOD(),{center,radius}=detail.geometry.boundingSphere;
    geometries.push(detail.geometry,simple.geometry);detail.name='ag07-ridge-near-'+i;simple.name='ag07-ridge-far-'+i;lod.name='ag07-ridge-district-'+i;
    lod.position.copy(center);
    for(const m of [detail,simple]){m.position.copy(center).negate();m.updateMatrix();m.matrixAutoUpdate=false;}
    lod.addLevel(detail,0);lod.addLevel(simple,radius+NEAR_MARGIN);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:detail.geometry.index.count/3,far:simple.geometry.index.count/3,radius:+radius.toFixed(1)};
  });
  const parent=source.parent;parent.remove(source);parent.add(hills);scene.add(root);
  let disposed=false;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,rails:RAILS.length,hillCells:land.cells.length,hillTriangles:land.cells.reduce((n,c)=>n+c.pos.length/9,0),slices:districts}),
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();hills.removeFromParent();parent.add(source);
      for(const g of geometries)g.dispose();ground.dispose();painted.dispose();
    },
  };
}
