// Copper Works only: a working factory lap in six parts (brick works at the start,
// storage tanks, pipe bridge, smelter, freight yard, striped chimneys). Blender models
// (tools/copper-models) at the baked stations of ag07-copper-works-sites.js. Pictures
// only: no collision, shadow, extra pass, timer or random draw. If the model file is
// missing, silent or damaged the previous scenery and colours stay as they were.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {offsetPoint,offsetPointAt,WALL} from './track-geometry.js';
import {SOURCE,GROUND,buildYard,repaintOld,shoulderTone} from './ag07-copper-works-land.js';
import {COPPER_LIGHT,COPPER_LOOK,KIND,copperMaterials,skyTexture} from './ag07-copper-works-paint.js';
import {MODELS,TINTS,SITES,FAR,FENCES,OLD} from './ag07-copper-works-sites.js';
export {COPPER_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=28,NEAR_MARGIN=95;  // slices of the lap; metres beyond a slice's own radius (제안)

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('copper-works-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadCopperModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readCopperModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Copper Works models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1].
export function readCopperModels(scene){
  const read=name=>{
    const parts=[],node=scene.getObjectByName(name),k=node?.scale.x??1;
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color,uv}=o.geometry.attributes,index=o.geometry.index,kind=KIND[name.startsWith('smoke')?'smoke':o.material.name];
      if(!position||!normal||!color||!index||!kind)throw new Error('Unexpected model part in '+name);
      const n=position.count,p={count:n,pos:new Float32Array(n*3),nor:new Float32Array(n*3),col:new Float32Array(n*3),uv:new Int16Array(n*2),index:index.array,kind};
      for(let i=0;i<n;i++){
        p.pos.set([position.getX(i)*k,position.getY(i)*k,position.getZ(i)*k],i*3);p.nor.set([normal.getX(i),normal.getY(i),normal.getZ(i)],i*3);
        p.col.set([color.getX(i),color.getY(i),color.getZ(i)],i*3);if(uv)p.uv.set([uv.getX(i),uv.getY(i)],i*2);
      }
      parts.push(p);
    });
    return parts;
  };
  return Object.fromEntries(MODELS.map(([name,far,trim])=>{
    const near=read(name),simple=far===null?[]:far===name?near:read(far);
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Copper Works model '+name);
    return [name,{near,far:simple,trim:!!trim}];
  }));
}
// Model space (u along the wall, h up, v towards the road) → world, for one site row.
export function siteMatrix(track,[,s,lat,base,turn,scale],m=new THREE.Matrix4()){
  const p=poseAt(track,s),q=offsetPointAt(track,s,lat),a=p.heading+turn,k=lat>0?1:-1,dx=k*Math.sin(a),dz=-k*Math.cos(a);
  return m.set(dz*scale,0,dx*scale,q.x,0,scale,0,base,-dx*scale,0,dz*scale,q.y,0,0,0,1);
}
const byte=x=>Math.max(0,Math.min(255,Math.round(x))),root=x=>byte(255*Math.sqrt(Math.max(0,Math.min(1,x))));
// Growing typed buffers: 28 bytes per vertex once they reach the GPU.
function store(){
  let V=4096,I=8192,n=0,t=0,pos=new Float32Array(V*3),nor=new Int8Array(V*4),col=new Uint8Array(V*4),mat=new Uint8Array(V*4),uv=new Int16Array(V*2),idx=new Uint32Array(I);
  const grow=(a,size)=>{const b=new a.constructor(size);b.set(a);return b;};
  const room=(v,i)=>{
    if(n+v>V){while(n+v>V)V*=2;pos=grow(pos,V*3);nor=grow(nor,V*4);col=grow(col,V*4);mat=grow(mat,V*4);uv=grow(uv,V*2);}
    if(t+i>I){while(t+i>I)I*=2;idx=grow(idx,I);}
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
        mat.set(p.kind,n*4);uv[n*2]=p.uv[i*2]*scale;uv[n*2+1]=p.uv[i*2+1]*scale;
      }
      for(let i=0;i<p.index.length;i++)idx[t++]=at+p.index[i];
    },
    face(points,normal,color,kind,pattern=null){  // flat triangle or quad
      room(points.length,6);paint.set(color);const at=n;
      points.forEach((p,i)=>{pos.set(p,n*3);nor.set(normal.map(x=>x*127),n*4);col.set([root(paint.r),root(paint.g),root(paint.b),255],n*4);mat.set(KIND[kind],n*4);if(pattern)uv.set(pattern[i],n*2);n++;});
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
// Dark posts and rails just behind the course wall: [first track point, last, side].
export const FENCE={gap:.4,rails:[1.34,1.8,2.26],post:2};
function fence(track,[from,to,side],out,simple){
  const at=i=>{const k=i%track.count;return {k,o:side*(track.hw[k]+track.grass+WALL.thickness+FENCE.gap),n:[side*track.ty[k],0,-side*track.tx[k]]};},P=(q,h)=>[q.x,h,q.y];
  for(let i=from,step=simple?4:2;i<to;i=Math.min(to,i+step)){
    const a=at(i),b=at(Math.min(to,i+step)),p=offsetPoint(track,a.k,a.o),q=offsetPoint(track,b.k,b.o);
    for(const h of simple?FENCE.rails.slice(2):FENCE.rails)out.face([P(p,h-.045),P(q,h-.045),P(q,h+.045),P(p,h+.045)],a.n,0x39434a,'paint');
  }
  if(!simple)for(let i=from;i<=to;i+=FENCE.post){
    const a=at(i),e=.05,x=track.tx[a.k]*e,z=track.ty[a.k]*e;
    for(const [o,n] of [[-.05,a.n],[.05,a.n.map(v=>-v)]]){const c=offsetPoint(track,a.k,a.o+side*o);out.face([[c.x-x,GROUND.y,c.y-z],[c.x+x,GROUND.y,c.y+z],[c.x+x,2.36,c.y+z],[c.x-x,2.36,c.y-z]],n,0x2d363c,'paint');}
    const c=offsetPoint(track,a.k,a.o);for(const s of [-1,1])out.face([[c.x+x*s+track.ty[a.k]*.05,GROUND.y,c.y+z*s-track.tx[a.k]*.05],[c.x+x*s-track.ty[a.k]*.05,GROUND.y,c.y+z*s+track.tx[a.k]*.05],[c.x+x*s-track.ty[a.k]*.05,2.36,c.y+z*s+track.tx[a.k]*.05],[c.x+x*s+track.ty[a.k]*.05,2.36,c.y+z*s-track.tx[a.k]*.05]],[track.tx[a.k]*s,0,track.ty[a.k]*s],0x2d363c,'paint');
  }
}
export function installCopperWorks({renderer,scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='코퍼 웍스'||source.geometry.index?.count!==SOURCE.triangles*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;};
  const {works,yard,sheet}=copperMaterials(Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()??1));
  const slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS)),stores=()=>Array.from({length:DISTRICTS},store),near=stores(),far=stores(),trim=stores(),m=new THREE.Matrix4();
  for(const row of SITES){
    const kit=models[MODELS[row[0]][0]],d=slice(row[1]),e=siteMatrix(track,row,m).elements,tint=TINTS[row[6]];
    for(const p of kit.near)(kit.trim?trim:near)[d].part(e,row[5],tint,p);
    for(const p of kit.far)far[d].part(e,row[5],tint,p);
  }
  for(const r of FENCES)for(let a=r[0];a<r[1];){  // cut where the slices change
    const d=slice(track.cum[a%track.count]);let b=a+1;while(b<r[1]&&slice(track.cum[b%track.count])===d)b++;
    fence(track,[a,b,r[2]],near[d],false);fence(track,[a,b,r[2]],far[d],true);a=b;
  }
  const mesh=(g,material,name)=>{const o=new THREE.Mesh(keep(g),material);o.name=name;o.matrixAutoUpdate=false;return o;};
  const root=group('ag07-copper-works'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),works,'ag07-copper-near-'+i),simple=mesh(far[i].build(),works,'ag07-copper-far-'+i),lod=new THREE.LOD(),close=group('ag07-copper-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-copper-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),works,'ag07-copper-trim-'+i);close.add(o);ornaments.push(o);}
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,radius:+radius.toFixed(1)};
  });
  // Far background: skyline, hills and the repainted distant buildings, in four quarters for culling.
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],quarter=(x,z)=>(x<mid[0]?0:1)+(z<mid[1]?0:2),back=Array.from({length:4},store);
  for(const [k,x,z,turn,scale,tint] of FAR){
    const c=Math.cos(turn)*scale,s=Math.sin(turn)*scale;m.set(c,0,s,x,0,scale,0,-.2,-s,0,c,z,0,0,0,1);
    for(const p of models[MODELS[k][0]].near)back[quarter(x,z)].part(m.elements,scale,TINTS[tint],p);
  }
  const {position,color}=source.geometry.attributes;
  repaintOld({position:position.array,color:color.array,index:source.geometry.index.array,colorSize:color.itemSize},OLD,(v,n,c,kind)=>{
    const flat=Math.abs(n[1])>.97,l=Math.hypot(n[0],n[2])||1,a=flat?[1,0,0]:[n[2]/l,0,-n[0]/l],b=[n[1]*a[2]-n[2]*a[1],n[2]*a[0]-n[0]*a[2],n[0]*a[1]-n[1]*a[0]];
    const on=(p,q)=>Math.max(-32000,Math.min(32000,(p[0]*q[0]+p[1]*q[1]+p[2]*q[2])%200*128));
    back[quarter(v[0][0],v[0][2])].face(v,n,c,kind,v.map(p=>[on(p,a),on(p,b)]));
  });
  const distance=group('ag07-copper-distance');back.forEach((s,i)=>distance.add(mesh(s.build(),works,'ag07-copper-distance-'+i)));
  const land=group('ag07-copper-yard');
  buildYard(track,DISTRICTS/2).forEach((c,i)=>{
    if(!c.idx.length)return;const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(c.pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(c.pos.map((_,k)=>k%3===1?1:0),3));g.setAttribute('color',new THREE.Float32BufferAttribute(c.col,4));
    g.setIndex(c.idx);g.computeBoundingSphere();land.add(mesh(g,yard,'ag07-copper-yard-'+i));
  });
  // The start sign and corner arrows are the untouched tail of the old file.
  const tail=new THREE.BufferGeometry();for(const k of ['position','color'])tail.setAttribute(k,source.geometry.attributes[k]);
  tail.setIndex(new THREE.BufferAttribute(source.geometry.index.array.slice(SOURCE.signs*3),1));
  const signs=mesh(tail,source.material,'ag07-copper-signs');
  root.add(distance,land);
  // Daylight and run-off colours; every value is put back on leaving.
  const undo=[],lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(COPPER_LIGHT.sun);o.intensity=COPPER_LIGHT.sunPower;o.position.set(...COPPER_LIGHT.direction);}
    else{o.groundColor.setHex(COPPER_LIGHT.ground);o.intensity=COPPER_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  const strip=scene.getObjectByName('grass');
  if(strip?.geometry.attributes.position.count===track.count*4){
    const g=strip.geometry,M=strip.material,old=[M.color.clone(),M.vertexColors],n=track.count,c=new Float32Array(n*12);
    for(let j=0;j<n*4;j++){const left=j<n*2;c.set(shoulderTone(track,(j>>1)%n,left?-1:1,left?j%2===0:j%2===1),j*3);}
    g.setAttribute('color',new THREE.BufferAttribute(c,3));M.color.setHex(0xffffff);M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.deleteAttribute('color');M.color.copy(old[0]);M.vertexColors=old[1];M.needsUpdate=true;});
  }
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map,sky=skyTexture();M.map=sky;undo.push(()=>{M.map=old;sky.dispose();});}
  const parent=source.parent;parent.remove(source);parent.add(signs);scene.add(root);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,fences:FENCES.length,trim:trimOn,distance:back.map(s=>s.triangles),slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();signs.removeFromParent();parent.add(source);for(const f of undo)f();
      for(const g of geometries)g.dispose();works.dispose();yard.dispose();sheet.dispose();
    },
  };
}
