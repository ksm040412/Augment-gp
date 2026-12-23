// Aero Field only: the airfield on the day of an air show. Five parts of the lap (hangar
// pits, runway side, terminal, maintenance, display line). Blender models (tools/aero-show)
// at the baked stations of ag07-aero-field-sites.js on the ground of ag07-aero-field-land.js.
// Pictures only: no collision, shadow, extra pass, timer or random draw. If the model file
// is missing, silent or damaged, the scenery of v0.2.80 is used exactly as before.
import * as THREE from '../../../vendor/three/three.module.js';
import {SOURCE,landField,pavedStrips,buildLand,buildPaving,vergeTone} from './ag07-aero-field-land.js';
import {AERO_LIGHT,AERO_LOOK,KIND,TINTED,aeroMaterials,skyTexture} from './ag07-aero-field-paint.js';
import {MODELS,TINTS,ACCENTS,SITES,FAR,FENCES} from './ag07-aero-field-sites.js';
export {AERO_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=28,NEAR_MARGIN=125;  // slices of the lap; metres beyond a slice's own radius (제안)
export const HOLD=.04;                     // a slice must move this share further before it changes back

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('aero-field-show.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadShowModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readShowModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Aero Field show models unavailable; keeping the previous airfield.',error);
    return null;
  }
}
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1].
export function readShowModels(scene){
  const read=name=>{
    const parts=[],node=scene.getObjectByName(name),k=node?.scale.x??1;
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color,uv}=o.geometry.attributes,index=o.geometry.index,kind=KIND[o.material.name];
      if(!position||!normal||!color||!index||!kind)throw new Error('Unexpected model part in '+name);
      const n=position.count,p={count:n,pos:new Float32Array(n*3),nor:new Float32Array(n*3),col:new Float32Array(n*3),uv:new Int16Array(n*2),index:index.array,kind,tinted:TINTED.has(o.material.name)};
      for(let i=0;i<n;i++){
        p.pos.set([position.getX(i)*k,position.getY(i)*k,position.getZ(i)*k],i*3);p.nor.set([normal.getX(i),normal.getY(i),normal.getZ(i)],i*3);
        p.col.set([color.getX(i),color.getY(i),color.getZ(i)],i*3);if(uv)p.uv.set([uv.getX(i),uv.getY(i)],i*2);
      }
      parts.push(p);
    });
    return parts;
  };
  return Object.fromEntries(MODELS.map(([name,far,trim])=>{
    const near=read(name),simple=far===null?[]:read(far);
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Aero Field model '+name);
    return [name,{near,far:simple,trim:!!trim}];
  }));
}
// Model space (u to the side, h up, v forwards) → world. `a` is the world direction of v.
export function siteMatrix([,x,z,y,a,scale],m=new THREE.Matrix4()){
  const dx=Math.cos(a)*scale,dz=Math.sin(a)*scale;return m.set(dz,0,dx,x,0,scale,0,y,-dx,0,dz,z,0,0,0,1);
}
const root=x=>Math.max(0,Math.min(255,Math.round(255*Math.sqrt(Math.max(0,Math.min(1,x))))));
// Growing typed buffers: 28 bytes per vertex once they reach the GPU.
function store(){
  let V=4096,I=8192,n=0,t=0,pos=new Float32Array(V*3),nor=new Int8Array(V*4),col=new Uint8Array(V*4),mat=new Uint8Array(V*4),uv=new Int16Array(V*2),idx=new Uint32Array(I);
  const grow=(a,size)=>{const b=new a.constructor(size);b.set(a);return b;};
  const room=(v,i)=>{
    if(n+v>V){while(n+v>V)V*=2;pos=grow(pos,V*3);nor=grow(nor,V*4);col=grow(col,V*4);mat=grow(mat,V*4);uv=grow(uv,V*2);}
    if(t+i>I){while(t+i>I)I*=2;idx=grow(idx,I);}
  };
  const paint=new THREE.Color();
  return {
    get triangles(){return t/3;},
    part(e,scale,tint,accent,p){            // e: site matrix elements
      room(p.count,p.index.length);paint.set(p.tinted?accent:tint);const at=n,q=1/scale;
      for(let i=0;i<p.count;i++,n++){
        const x=p.pos[i*3],y=p.pos[i*3+1],z=p.pos[i*3+2],a=p.nor[i*3],b=p.nor[i*3+1],c=p.nor[i*3+2];
        pos[n*3]=e[0]*x+e[8]*z+e[12];pos[n*3+1]=e[5]*y+e[13];pos[n*3+2]=e[2]*x+e[10]*z+e[14];
        nor[n*4]=127*(e[0]*a+e[8]*c)*q;nor[n*4+1]=127*b;nor[n*4+2]=127*(e[2]*a+e[10]*c)*q;
        col[n*4]=root(p.col[i*3]*paint.r);col[n*4+1]=root(p.col[i*3+1]*paint.g);col[n*4+2]=root(p.col[i*3+2]*paint.b);col[n*4+3]=255;
        mat.set(p.kind,n*4);uv[n*2]=p.uv[i*2]*scale;uv[n*2+1]=p.uv[i*2+1]*scale;
      }
      for(let i=0;i<p.index.length;i++)idx[t++]=at+p.index[i];
    },
    face(points,normal,color){              // flat painted quad
      room(points.length,6);paint.set(color);const at=n;
      for(const p of points){pos.set(p,n*3);nor.set(normal.map(x=>x*127),n*4);col.set([root(paint.r),root(paint.g),root(paint.b),255],n*4);n++;}
      for(let i=2;i<points.length;i++){idx[t++]=at;idx[t++]=at+i-1;idx[t++]=at+i;}
    },
    build(){
      const g=new THREE.BufferGeometry(),A=(name,a,size,norm)=>g.setAttribute(name,new THREE.BufferAttribute(a.slice(0,n*size),size,norm));
      A('position',pos,3,false);A('normal',nor,4,true);A('color',col,4,true);A('finish',mat,4,true);A('pattern',uv,2,false);
      g.setIndex(new THREE.BufferAttribute(n>65535?idx.slice(0,t):Uint16Array.from(idx.subarray(0,t)),1));g.computeBoundingSphere();
      return g;
    },
  };
}
// White airfield fence on the bank: posts and three rails. FENCES row: [x, z, x, z, …] every 6 m.
function fence(points,ground,out,simple){
  const P=points.map(([x,z])=>[x,ground(x,z),z]);
  for(let i=0;i+1<P.length;i+=simple?2:1){
    const a=P[i],b=P[Math.min(P.length-1,i+(simple?2:1))],l=Math.hypot(b[0]-a[0],b[2]-a[2]),n=[-(b[2]-a[2])/l,0,(b[0]-a[0])/l],up=(p,h)=>[p[0],p[1]+h,p[2]];
    for(const h of simple?[1.35]:[.5,.95,1.4])out.face([up(a,h-.05),up(b,h-.05),up(b,h+.05),up(a,h+.05)],n,0xe9ede9);
  }
  if(!simple)for(const a of P)for(const [dx,dz] of [[.07,0],[0,.07]])out.face([[a[0]-dx,a[1]-.3,a[2]-dz],[a[0]+dx,a[1]-.3,a[2]+dz],[a[0]+dx,a[1]+1.5,a[2]+dz],[a[0]-dx,a[1]+1.5,a[2]-dz]],[dz?1:0,0,dx?1:0],0xd5dbd8);
}
export function installAeroShow({renderer,scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='에어로 필드'||source.geometry.index?.count!==SOURCE.triangles*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;};
  const {field:paint,distant,turf,sheet}=aeroMaterials(Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()??1));
  const slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS)),stores=()=>Array.from({length:DISTRICTS},store),near=stores(),far=stores(),trim=stores(),m=new THREE.Matrix4();
  const land=landField(track),strips=pavedStrips(track);
  for(const row of SITES){
    const kit=models[MODELS[row[0]][0]],d=slice(row[8]),e=siteMatrix(row,m).elements,tint=TINTS[row[6]],accent=ACCENTS[row[7]];
    for(const p of kit.near)(kit.trim?trim:near)[d].part(e,row[5],tint,accent,p);
    for(const p of kit.far)far[d].part(e,row[5],tint,accent,p);
  }
  for(const [s,...flat] of FENCES){
    const points=Array.from({length:flat.length/2},(_,i)=>[flat[i*2],flat[i*2+1]]);
    fence(points,land.height,near[slice(s)],false);fence(points,land.height,far[slice(s)],true);
  }
  const mesh=(g,material,name)=>{const o=new THREE.Mesh(keep(g),material);o.name=name;o.matrixAutoUpdate=false;return o;};
  const all=group('ag07-aero-field-landmarks'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),paint,'ag07-aero-near-'+i),simple=mesh(far[i].build(),paint,'ag07-aero-far-'+i),lod=new THREE.LOD(),close=group('ag07-aero-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-aero-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),paint,'ag07-aero-trim-'+i);close.add(o);ornaments.push(o);}
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN,HOLD);lod.updateMatrix();lod.matrixAutoUpdate=false;all.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,radius:+radius.toFixed(1)};
  });
  // Mountains, woods, balloons and the display flight, in eight sectors around the course for culling.
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],back=Array.from({length:8},store),sector=(x,z)=>Math.floor((Math.atan2(z-mid[1],x-mid[0])/Math.PI+1)*4)%8;
  for(const row of FAR)for(const p of models[MODELS[row[0]][0]].near)back[sector(row[1],row[2])].part(siteMatrix(row,m).elements,row[5],TINTS[row[6]],ACCENTS[row[7]],p);
  const distance=group('ag07-aero-distance');back.forEach((s,i)=>distance.add(mesh(s.build(),distant,'ag07-aero-distance-'+i)));
  const ground=group('ag07-aero-land'),SLICES=DISTRICTS/2,paving=buildPaving(track,SLICES,land,strips);
  buildLand(track,SLICES,land,strips).forEach((c,i)=>{
    const g=new THREE.BufferGeometry(),q=paving[i],n=c.pos.length/3;
    g.setAttribute('position',new THREE.Float32BufferAttribute(c.pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c.col,4));g.setIndex(c.idx);g.computeVertexNormals();g.computeBoundingSphere();ground.add(mesh(g,turf,'ag07-aero-land-'+i));
    if(!q.idx.length)return;const f=new THREE.BufferGeometry();
    f.setAttribute('position',new THREE.Float32BufferAttribute(q.pos,3));f.setAttribute('color',new THREE.Float32BufferAttribute(q.col,4));f.setIndex(q.idx);f.computeVertexNormals();f.computeBoundingSphere();
    ground.add(mesh(f,turf,'ag07-aero-paving-'+i));
  });
  all.add(distance,ground);
  // Daylight, clear air and mown verges; every value is put back on leaving.
  const undo=[],lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(AERO_LIGHT.sun);o.intensity=AERO_LIGHT.sunPower;o.position.set(...AERO_LIGHT.direction);}
    else{o.groundColor.setHex(AERO_LIGHT.ground);o.intensity=AERO_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  if(scene.fog?.isFog){const F=scene.fog,old=[F.near,F.far];[F.near,F.far]=AERO_LIGHT.fog;undo.push(()=>{[F.near,F.far]=old;});}
  const strip=scene.getObjectByName('grass');
  if(strip?.geometry.attributes.position.count===track.count*4){
    const g=strip.geometry,M=strip.material,old=[M.color.clone(),M.vertexColors],n=track.count,c=new Float32Array(n*12);
    for(let j=0;j<n*4;j++){const left=j<n*2;c.set(vergeTone(track,(j>>1)%n,left?-1:1,left?j%2===0:j%2===1),j*3);}
    g.setAttribute('color',new THREE.BufferAttribute(c,3));M.color.setHex(0xffffff);M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.deleteAttribute('color');M.color.copy(old[0]);M.vertexColors=old[1];M.needsUpdate=true;});
  }
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map,sky=skyTexture();M.map=sky;undo.push(()=>{M.map=old;sky.dispose();});}
  const parent=source.parent;parent.remove(source);scene.add(all);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,fences:FENCES.length,trim:trimOn,distance:back.map(s=>s.triangles),slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;all.removeFromParent();parent.add(source);for(const f of undo)f();
      for(const g of geometries)g.dispose();for(const x of [paint,distant,turf,sheet])x.dispose();
    },
  };
}
