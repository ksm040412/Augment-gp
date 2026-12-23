// Crescent Bay only: a cliff-coast road in six parts (lookout plaza, lighthouse cape,
// crescent beach, cliff village, pine wood, sea arch and bridge). Blender models
// (tools/crescent-models) at the baked places of ag07-crescent-bay-sites.js on top of
// the land of ag07-crescent-bay-land.js. Pictures only: no collision, shadow, extra pass
// or random draw. If the model file is missing, silent or damaged the previous scenery
// and colours stay as they were.
import * as THREE from '../../../vendor/three/three.module.js';
import {SOURCE,buildCore,buildLand,shoreMap,shoulderTone} from './ag07-crescent-bay-land.js';
import {CRESCENT_LIGHT,CRESCENT_LOOK,landMaterial,paintWall,seaMaterial,skyTexture,wallAttribute} from './ag07-crescent-bay-paint.js';
import {MODELS,TINTS,SITES,FAR,SHOALS} from './ag07-crescent-bay-sites.js';
export {CRESCENT_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=28,NEAR_MARGIN=95;  // slices of the lap; metres beyond a slice's own radius (제안)

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('crescent-bay-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadCrescentModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readCrescentModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Crescent Bay models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1]. Colours stay square roots.
export function readCrescentModels(scene){
  const seen=new Map(),read=name=>{
    if(!seen.has(name)){
      const o=scene.getObjectByName(name),a=o?.geometry?.attributes;
      if(!a?.position||!a.normal||!a.color||!o.geometry.index)throw new Error('Missing Crescent Bay model '+name);
      const n=a.position.count,k=o.scale.x,p={count:n,pos:new Float32Array(n*3),nor:new Float32Array(n*3),col:new Float32Array(n*3),index:o.geometry.index.array};
      for(let i=0;i<n;i++){
        p.pos.set([a.position.getX(i)*k,a.position.getY(i)*k,a.position.getZ(i)*k],i*3);p.nor.set([a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i)],i*3);
        p.col.set([a.color.getX(i),a.color.getY(i),a.color.getZ(i)],i*3);
      }
      seen.set(name,p);
    }
    return seen.get(name);
  };
  return Object.fromEntries(MODELS.map(([name,far,trim])=>[name,{near:read(name),far:far===null?null:read(far),trim:!!trim}]));
}
const byte=x=>Math.max(0,Math.min(255,Math.round(x*255)));
// Growing typed buffers: 20 bytes per vertex once they reach the GPU.
function store(){
  let V=4096,I=8192,n=0,t=0,pos=new Float32Array(V*3),nor=new Int8Array(V*4),col=new Uint8Array(V*4),idx=new Uint32Array(I);
  const grow=(a,size)=>{const b=new a.constructor(size);b.set(a);return b;};
  const room=(v,i)=>{
    if(n+v>V){while(n+v>V)V*=2;pos=grow(pos,V*3);nor=grow(nor,V*4);col=grow(col,V*4);}
    if(t+i>I){while(t+i>I)I*=2;idx=grow(idx,I);}
  };
  return {
    get triangles(){return t/3;},
    // Model space (u, h, v) → world: v points along yaw.
    part(p,x,z,base,yaw,scale,tint){
      room(p.count,p.index.length);const at=n,s=Math.sin(yaw),c=Math.cos(yaw);
      for(let i=0,j=0;i<p.count;i++,j+=3,n++){
        const u=p.pos[j]*scale,v=p.pos[j+2]*scale,a=p.nor[j],b=p.nor[j+2];
        pos[n*3]=x+s*u+c*v;pos[n*3+1]=base+p.pos[j+1]*scale;pos[n*3+2]=z-c*u+s*v;
        nor[n*4]=127*(s*a+c*b);nor[n*4+1]=127*p.nor[j+1];nor[n*4+2]=127*(s*b-c*a);
        for(let k=0;k<3;k++)col[n*4+k]=byte(p.col[j+k]*tint[k]);col[n*4+3]=255;
      }
      for(let i=0;i<p.index.length;i++)idx[t++]=at+p.index[i];
    },
    face(points,normal,color){
      room(3,3);
      for(const p of points){pos.set(p,n*3);nor.set(normal.map(v=>v*127),n*4);col.set([...color.map(v=>byte(Math.sqrt(v))),255],n*4);idx[t++]=n++;}
    },
    build(){
      const g=new THREE.BufferGeometry(),A=(name,a,size,norm)=>g.setAttribute(name,new THREE.BufferAttribute(a.slice(0,n*size),size,norm));
      A('position',pos,3,false);A('normal',nor,4,true);A('color',col,4,true);
      g.setIndex(new THREE.BufferAttribute(n>65535?idx.slice(0,t):Uint16Array.from(idx.subarray(0,t)),1));g.computeBoundingSphere();
      return g;
    },
  };
}
export function installCrescentBay({scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='크레센트 베이'||source.geometry.index?.count!==SOURCE.triangles*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;},material=landMaterial();
  const slice=(s,n=DISTRICTS)=>Math.min(n-1,Math.floor(s/track.length*n)),stores=n=>Array.from({length:n},store),near=stores(DISTRICTS),far=stores(DISTRICTS),trim=stores(DISTRICTS),tints=TINTS.map(t=>new THREE.Color(t).toArray().map(Math.sqrt));
  for(const [m,s,x,z,base,yaw,scale,tint] of SITES){
    const kit=models[MODELS[m][0]],d=slice(s);
    (kit.trim?trim:near)[d].part(kit.near,x,z,base,yaw,scale,tints[tint]);
    if(kit.far)far[d].part(kit.far,x,z,base,yaw,scale,tints[tint]);
  }
  const mesh=(g,name)=>{const o=new THREE.Mesh(keep(g),material);o.name=name;o.matrixAutoUpdate=false;return o;};
  const root=group('ag07-crescent-bay'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),'ag07-crescent-near-'+i),simple=mesh(far[i].build(),'ag07-crescent-far-'+i),lod=new THREE.LOD(),close=group('ag07-crescent-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-crescent-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),'ag07-crescent-trim-'+i);close.add(o);ornaments.push(o);}
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,radius:+radius.toFixed(1)};
  });
  // Land: strips on both sides of the course in slices, the inner hills in four quarters. Never swapped.
  const land=stores(DISTRICTS/2),{coast}=buildLand(track,(s,p,n,c)=>land[slice(s,DISTRICTS/2)].face(p,n,c));
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],quarter=(x,z)=>(x<mid[0]?0:1)+(z<mid[1]?0:2),core=stores(4),back=stores(4);
  buildCore(track,(at,p,n,c)=>core[quarter(at[0],at[2])].face(p,n,c));
  for(const [m,,x,z,base,yaw,scale,tint] of FAR)back[quarter(x,z)].part(models[MODELS[m][0]].near,x,z,base,yaw,scale,tints[tint]);
  const ground=group('ag07-crescent-land'),distance=group('ag07-crescent-distance');
  land.forEach((s,i)=>ground.add(mesh(s.build(),'ag07-crescent-land-'+i)));core.forEach((s,i)=>s.triangles&&ground.add(mesh(s.build(),'ag07-crescent-hills-'+i)));
  back.forEach((s,i)=>s.triangles&&distance.add(mesh(s.build(),'ag07-crescent-distance-'+i)));
  root.add(ground,distance);
  // Daylight, sky, sea, run-off and wall; every value is put back on leaving.
  const undo=[],lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(CRESCENT_LIGHT.sun);o.intensity=CRESCENT_LIGHT.sunPower;o.position.set(...CRESCENT_LIGHT.direction);}
    else{o.groundColor.setHex(CRESCENT_LIGHT.ground);o.intensity=CRESCENT_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  if(scene.fog?.isFog){const fog=scene.fog,old=[fog.near,fog.far];[fog.near,fog.far]=CRESCENT_LIGHT.fog;undo.push(()=>{[fog.near,fog.far]=old;});}
  const strip=scene.getObjectByName('grass');
  if(strip?.geometry.attributes.position.count===track.count*4){
    const g=strip.geometry,M=strip.material,old=[M.color.clone(),M.vertexColors],n=track.count,c=new Float32Array(n*12);
    for(let j=0;j<n*4;j++){const left=j<n*2;c.set(shoulderTone(track,(j>>1)%n,left?-1:1,left?j%2===0:j%2===1),j*3);}
    g.setAttribute('color',new THREE.BufferAttribute(c,3));M.color.setHex(0xffffff);M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.dispose();g.deleteAttribute('color');M.color.copy(old[0]);M.vertexColors=old[1];M.needsUpdate=true;});
  }
  const wall=scene.getObjectByName('wall');
  if(wall?.geometry.attributes.position.count>=track.count*12&&!wall.geometry.attributes.agSurfaceMetric){
    const g=wall.geometry,back=paintWall(wall.material);g.setAttribute('agSurfaceMetric',wallAttribute(track,g.attributes.position.count));
    undo.push(()=>{g.dispose();g.deleteAttribute('agSurfaceMetric');back();});
  }
  const sea=scene.getObjectByName('sea');
  if(sea?.isMesh){
    const old=[sea.geometry,sea.material,sea.onBeforeRender],water=seaMaterial(shoreMap(coast,SHOALS));
    sea.geometry=keep(new THREE.PlaneGeometry(9000,9000));sea.material=water.material;
    sea.onBeforeRender=()=>{water.clock.value=performance.now()/1000%3600;};
    undo.push(()=>{[sea.geometry,sea.material,sea.onBeforeRender]=old;water.dispose();});
  }
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map,sky=skyTexture();M.map=sky;undo.push(()=>{M.map=old;sky.dispose();});}
  const parent=source.parent;parent.remove(source);scene.add(root);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,trim:trimOn,distance:back.map(s=>s.triangles),land:land.reduce((a,s)=>a+s.triangles,0),slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();parent.add(source);for(const f of undo.reverse())f();
      for(const g of geometries)g.dispose();material.dispose();
    },
  };
}
