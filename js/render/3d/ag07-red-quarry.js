// Red Quarry only: a vast quarry in a red canyon, in six parts (mine head office,
// cut benches at the hairpins, crushing plant, canyon, natural rock arch over the
// road with a river gorge, machine show). Blender models (tools/red-quarry-models)
// at the baked stations of ag07-red-quarry-sites.js. Pictures only: no collision,
// shadow, extra pass, timer or random draw. If the model file is missing, silent or
// damaged the previous scenery and colours stay as they were.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {offsetPointAt} from './track-geometry.js';
import {SITES as KIT} from './ag07-trackside-sites.js';
import {buildRiver,buildYard,vergeTone} from './ag07-red-quarry-land.js';
import {KIND,QUARRY_LIGHT,QUARRY_LOOK,VERGE_SHEET,quarryMaterials,skyTexture,vergeTexture} from './ag07-red-quarry-paint.js';
import {MODELS,TINTS,SITES,FAR} from './ag07-red-quarry-sites.js';
export {QUARRY_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=28,NEAR_MARGIN=95;  // slices of the lap; metres beyond a slice's own radius (제안)
const ROCK_TILE=7,NAME='레드 쿼리',TRIANGLES=13410;  // metres per rock pattern; the old scenery file this replaces

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('red-quarry-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadQuarryModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readQuarryModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Red Quarry models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1].
export function readQuarryModels(scene){
  const read=name=>{
    const parts=[],node=scene.getObjectByName(name),k=node?.scale.x??1;
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color}=o.geometry.attributes,index=o.geometry.index,kind=KIND[o.material.name];
      if(!position||!normal||!color||!index||!kind)throw new Error('Unexpected model part in '+name);
      const n=position.count,p={count:n,pos:new Float32Array(n*3),nor:new Float32Array(n*3),col:new Float32Array(n*3),index:index.array,kind};
      for(let i=0;i<n;i++){
        p.pos.set([position.getX(i)*k,position.getY(i)*k,position.getZ(i)*k],i*3);p.nor.set([normal.getX(i),normal.getY(i),normal.getZ(i)],i*3);p.col.set([color.getX(i),color.getY(i),color.getZ(i)],i*3);
      }
      parts.push(p);
    });
    return parts;
  };
  return Object.fromEntries(MODELS.map(([name,far,trim])=>{
    const near=read(name),simple=far===null?[]:read(far);
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Red Quarry model '+name);
    return [name,{near,far:simple,trim:!!trim}];
  }));
}
// Model space (u along the wall, h up, v towards the road) → world, for one site row.
export function siteMatrix(track,[,s,lat,base,turn,scale],m=new THREE.Matrix4()){
  const p=poseAt(track,s),q=offsetPointAt(track,s,lat),a=p.heading+turn,k=lat>0?1:-1,dx=k*Math.sin(a),dz=-k*Math.cos(a);
  return m.set(dz*scale,0,dx*scale,q.x,0,scale,0,base,-dx*scale,0,dz*scale,q.y,0,0,0,1);
}
// Ground under the shared facilities follows their own baked base: [x, z, base].
export const facilityPads=track=>KIT['red-quarry'].rows.map(([,s,side,o,base])=>{const q=offsetPointAt(track,s,side*o);return [q.x,q.y,base];});
const byte=x=>Math.max(0,Math.min(255,Math.round(x))),root=x=>byte(255*Math.sqrt(Math.max(0,Math.min(1,x))));
// Growing typed buffers: 28 bytes per vertex once they reach the GPU.
function store(){
  let V=4096,I=8192,n=0,t=0,pos=new Float32Array(V*3),nor=new Int8Array(V*4),col=new Uint8Array(V*4),mat=new Uint8Array(V*4),uv=new Int16Array(V*2),idx=new Uint32Array(I);
  const grow=(a,size)=>{const b=new a.constructor(size);b.set(a);return b;};
  const room=(v,i)=>{
    if(n+v>V){while(n+v>V)V*=2;pos=grow(pos,V*3);nor=grow(nor,V*4);col=grow(col,V*4);mat=grow(mat,V*4);uv=grow(uv,V*2);}
    if(t+i>I){while(t+i>I)I*=2;idx=grow(idx,I);}
  };
  // Rock pattern from the world position, so the strata run on from one model to the next.
  const rockUV=i=>{
    const a=nor[i*4]/127,b=nor[i*4+1]/127,c=nor[i*4+2]/127,l=Math.hypot(a,c),flat=Math.abs(b)>.75||l<.05,x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2],put=v=>Math.max(-32000,Math.min(32000,v*128/ROCK_TILE));
    uv[i*2]=put(flat?x:(c*x-a*z)/l);uv[i*2+1]=put(flat?z:y);
  };
  const paint=new THREE.Color(),out={
    get triangles(){return t/3;},
    part(e,scale,tint,p){                  // e: site matrix elements
      room(p.count,p.index.length);paint.set(tint);const at=n,q=1/scale;
      for(let i=0;i<p.count;i++,n++){
        const x=p.pos[i*3],y=p.pos[i*3+1],z=p.pos[i*3+2],a=p.nor[i*3],b=p.nor[i*3+1],c=p.nor[i*3+2];
        pos[n*3]=e[0]*x+e[8]*z+e[12];pos[n*3+1]=e[5]*y+e[13];pos[n*3+2]=e[2]*x+e[10]*z+e[14];
        nor[n*4]=127*(e[0]*a+e[8]*c)*q;nor[n*4+1]=127*b;nor[n*4+2]=127*(e[2]*a+e[10]*c)*q;
        col[n*4]=root(p.col[i*3]*paint.r);col[n*4+1]=root(p.col[i*3+1]*paint.g);col[n*4+2]=root(p.col[i*3+2]*paint.b);col[n*4+3]=255;
        mat.set(p.kind,n*4);if(p.kind[2])rockUV(n);
      }
      for(let i=0;i<p.index.length;i++)idx[t++]=at+p.index[i];
    },
    face(points,normal,color,kind){  // flat triangle or quad
      room(points.length,6);paint.setRGB(...color);const at=n;
      points.forEach((p,i)=>{pos.set(p,n*3);nor.set(normal.map(x=>x*127),n*4);col.set([root(paint.r),root(paint.g),root(paint.b),255],n*4);mat.set(KIND[kind],n*4);n++;});
      for(let i=2;i<points.length;i++){idx[t++]=at;idx[t++]=at+i-1;idx[t++]=at+i;}
    },
    build(){
      const g=new THREE.BufferGeometry(),A=(name,a,size,norm)=>g.setAttribute(name,new THREE.BufferAttribute(a.slice(0,n*size),size,norm));
      A('position',pos,3,false);A('normal',nor,4,true);A('color',col,4,true);A('works',mat,4,true);A('pattern',uv,2,false);
      g.setIndex(new THREE.BufferAttribute(n>65535?idx.slice(0,t):Uint16Array.from(idx.subarray(0,t)),1));g.computeBoundingSphere();
      return g;
    },
  };
  return out;
}
export function installRedQuarry({renderer,scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!==NAME||source.geometry.index?.count!==TRIANGLES*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;},sharp=Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()??1);
  const {works,yard,sheet}=quarryMaterials(sharp);
  const slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS)),stores=()=>Array.from({length:DISTRICTS},store),near=stores(),far=stores(),trim=stores(),m=new THREE.Matrix4();
  for(const row of SITES){
    const kit=models[MODELS[row[0]][0]],d=slice(row[1]),e=siteMatrix(track,row,m).elements,tint=TINTS[row[6]];
    for(const p of kit.near)(kit.trim?trim:near)[d].part(e,row[5],tint,p);
    for(const p of kit.far)far[d].part(e,row[5],tint,p);
  }
  const mesh=(g,material,name)=>{const o=new THREE.Mesh(keep(g),material);o.name=name;o.matrixAutoUpdate=false;return o;};
  const root=group('ag07-red-quarry'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),works,'ag07-quarry-near-'+i),simple=mesh(far[i].build(),works,'ag07-quarry-far-'+i),lod=new THREE.LOD(),close=group('ag07-quarry-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-quarry-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),works,'ag07-quarry-trim-'+i);close.add(o);ornaments.push(o);}
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,radius:+radius.toFixed(1)};
  });
  // Far background: lilac ranges, lone mesas and the river, in four quarters for culling.
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],quarter=(x,z)=>(x<mid[0]?0:1)+(z<mid[1]?0:2),back=Array.from({length:4},store);
  for(const [k,x,y,z,turn,scale,tint] of FAR){
    const c=Math.cos(turn)*scale,s=Math.sin(turn)*scale,kit=models[MODELS[k][0]];m.set(c,0,s,x,0,scale,0,y,-s,0,c,z,0,0,0,1);
    for(const p of kit.far.length?kit.far:kit.near)back[quarter(x,z)].part(m.elements,scale,TINTS[tint],p);
  }
  buildRiver((points,color,fall)=>back[quarter(points[0][0],points[0][2])].face(points,[0,1,0],color,fall?'fall':'water'));
  const distance=group('ag07-quarry-distance');back.forEach((s,i)=>distance.add(mesh(s.build(),works,'ag07-quarry-distance-'+i)));
  const land=group('ag07-quarry-yard');
  buildYard(track,DISTRICTS/2,facilityPads(track)).forEach((c,i)=>{
    if(!c.idx.length)return;const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(c.pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c.col,3));
    g.setIndex(c.idx);g.computeVertexNormals();g.computeBoundingSphere();land.add(mesh(g,yard,'ag07-quarry-yard-'+i));
  });
  root.add(distance,land);
  // Daylight, sky and verge colours; every value is put back on leaving.
  const undo=[],lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(QUARRY_LIGHT.sun);o.intensity=QUARRY_LIGHT.sunPower;o.position.set(...QUARRY_LIGHT.direction);}
    else{o.groundColor.setHex(QUARRY_LIGHT.ground);o.intensity=QUARRY_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  const strip=scene.getObjectByName('grass');
  if(strip?.geometry.attributes.position.count===track.count*4){
    const g=strip.geometry,M=strip.material,old=[M.color.clone(),M.vertexColors,M.map],n=track.count,c=new Float32Array(n*12),uv=new Float32Array(n*8),oldUV=g.getAttribute('uv'),ink=vergeTexture(sharp);
    for(let j=0;j<n*4;j++){
      const left=j<n*2,k=(j>>1)%n,wall=left?j%2===0:j%2===1;c.set(vergeTone(track,k,left?-1:1,wall),j*3);
      // There and back along the lap, so the pattern also meets itself at the start line.
      uv[j*2]=Math.min(track.cum[k],track.length-track.cum[k])/VERGE_SHEET.metres+(left?0:.37);uv[j*2+1]=wall?.985:.015;
    }
    g.setAttribute('color',new THREE.BufferAttribute(c,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));M.color.setHex(0xffffff).multiplyScalar(1.275);M.map=ink;M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.dispose();g.deleteAttribute('color');if(oldUV)g.setAttribute('uv',oldUV);else g.deleteAttribute('uv');M.color.copy(old[0]);M.vertexColors=old[1];M.map=old[2];M.needsUpdate=true;ink.dispose();});
  }
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map,sky=skyTexture();M.map=sky;undo.push(()=>{M.map=old;sky.dispose();});}
  const parent=source.parent;parent.remove(source);scene.add(root);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,trim:trimOn,distance:back.map(s=>s.triangles),slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();parent.add(source);for(const f of undo)f();
      for(const g of geometries)g.dispose();works.dispose();yard.dispose();sheet.dispose();
    },
  };
}
