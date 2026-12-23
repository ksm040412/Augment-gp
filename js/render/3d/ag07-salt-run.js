// Salt Run only: a white salt plain in five parts (record-run camp, watchtower straight,
// brine pools, salt works, buried freight train). Blender models (tools/salt-models) at
// the baked stations of ag07-salt-run-sites.js. Pictures only: no collision, shadow,
// extra pass, timer or random draw. If the model file is missing, silent or damaged
// the previous scenery and colours stay as they were.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {offsetPoint,offsetPointAt,WALL} from './track-geometry.js';
import {SOURCE,buildPlain,shoulderTone} from './ag07-salt-run-land.js';
import {KIND,SALT_LIGHT,SALT_LOOK,SHEET,crackTexture,saltMaterial,skyTexture} from './ag07-salt-run-paint.js';
import {MODELS,TINTS,SITES,FAR,FENCES} from './ag07-salt-run-sites.js';
export {SALT_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=28,NEAR_MARGIN=95;  // slices of the lap; metres beyond a slice's own radius (제안)
const PLATE={shoulder:3.4,plain:9};        // width of one salt plate in metres (제안)

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('salt-run-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadSaltModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readSaltModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Salt Run models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1].
export function readSaltModels(scene){
  const read=name=>{
    const parts=[],node=scene.getObjectByName(name),k=node?.scale.x??1;
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color,uv}=o.geometry.attributes,index=o.geometry.index,kind=KIND[o.material.name];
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
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Salt Run model '+name);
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
// Low pale posts and two rails behind the course wall: [first track point, last, side].
export const FENCE={gap:.4,rails:[1.32,1.66],top:1.8,post:2};
function fence(track,[from,to,side],out,simple){
  const at=i=>{const k=i%track.count;return {k,o:side*(track.hw[k]+track.grass+WALL.thickness+FENCE.gap),n:[side*track.ty[k],0,-side*track.tx[k]]};},P=(q,h)=>[q.x,h,q.y];
  for(let i=from,step=simple?4:2;i<to;i=Math.min(to,i+step)){
    const a=at(i),b=at(Math.min(to,i+step)),p=offsetPoint(track,a.k,a.o),q=offsetPoint(track,b.k,b.o);
    for(const h of simple?FENCE.rails.slice(1):FENCE.rails)out.face([P(p,h-.05),P(q,h-.05),P(q,h+.05),P(p,h+.05)],a.n,0x8d959a,'paint');
  }
  for(let i=from;i<=to;i+=FENCE.post){
    const a=at(i),x=track.tx[a.k]*.08,z=track.ty[a.k]*.08,o=a.o-side*.05,c=offsetPoint(track,a.k,o),d=offsetPoint(track,a.k,o+side*.16),tone=i%10<2?0xd8412f:0x767f85;
    out.face([[c.x-x,.6,c.y-z],[c.x+x,.6,c.y+z],[c.x+x,FENCE.top,c.y+z],[c.x-x,FENCE.top,c.y-z]],a.n,tone,'paint');
    if(!simple)for(const s of [-1,1])out.face([[c.x+x*s,.6,c.y+z*s],[d.x+x*s,.6,d.y+z*s],[d.x+x*s,FENCE.top,d.y+z*s],[c.x+x*s,FENCE.top,c.y+z*s]],[track.tx[a.k]*s,0,track.ty[a.k]*s],tone,'paint');
  }
}
export function installSaltRun({renderer,scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='솔트 런'||source.geometry.index?.count!==SOURCE.triangles*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;};
  const cracks=crackTexture(Math.min(8,renderer?.capabilities?.getMaxAnisotropy?.()??1)),sky=skyTexture(),works=saltMaterial(cracks,sky),undo=[()=>{works.dispose();cracks.dispose();sky.dispose();}];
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
  const mesh=(g,name)=>{const o=new THREE.Mesh(keep(g),works);o.name=name;o.matrixAutoUpdate=false;return o;};
  const root=group('ag07-salt-run'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),'ag07-salt-near-'+i),simple=mesh(far[i].build(),'ag07-salt-far-'+i),lod=new THREE.LOD(),close=group('ag07-salt-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-salt-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),'ag07-salt-trim-'+i);close.add(o);ornaments.push(o);}
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,radius:+radius.toFixed(1)};
  });
  // Hills on the rim of the plain, in four quarters for culling.
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],back=Array.from({length:4},store);
  for(const [k,x,z,h,turn,scale,tint] of FAR){
    const c=Math.cos(turn)*scale,s=Math.sin(turn)*scale;m.set(c,0,s,x,0,scale,0,h,-s,0,c,z,0,0,0,1);
    for(const p of models[MODELS[k][0]].near)back[(x<mid[0]?0:1)+(z<mid[1]?0:2)].part(m.elements,scale,TINTS[tint],p);
  }
  const distance=group('ag07-salt-distance');back.forEach((s,i)=>distance.add(mesh(s.build(),'ag07-salt-distance-'+i)));root.add(distance);
  // Daylight, clear desert air, sky and ground colours; every value is put back on leaving.
  const lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(SALT_LIGHT.sun);o.intensity=SALT_LIGHT.sunPower;o.position.set(...SALT_LIGHT.direction);}
    else{o.groundColor.setHex(SALT_LIGHT.ground);o.intensity=SALT_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  if(scene.fog?.isFog){const f=scene.fog,old=[f.near,f.far];[f.near,f.far]=SALT_LIGHT.fog;undo.push(()=>{[f.near,f.far]=old;});}
  // The shared surface code lays both floors out at 12 m per unit; only the picture and its size change here.
  const plates=(mesh,width)=>{
    if(!mesh?.material?.map)return;const M=mesh.material,old=M.map,t=cracks.clone(),k=12/(SHEET.across*width);t.repeat.set(k,k);t.needsUpdate=true;M.map=t;
    undo.push(()=>{M.map=old;t.dispose();});
  };
  const strip=scene.getObjectByName('grass'),floor=scene.getObjectByName('sea');plates(strip,PLATE.shoulder);plates(floor,PLATE.plain);
  if(floor){                                // the plain climbs towards the hills with a tinted copy of the floor's material
    const {pos,uv,idx,col}=buildPlain(track),g=keep(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();
    const M=floor.material.clone(),o=new THREE.Mesh(g,M);M.vertexColors=true;M.color.setHex(0xffffff);undo.push(()=>M.dispose());
    const old=floor.material.color.clone();floor.material.color.multiplyScalar(1.2);undo.push(()=>floor.material.color.copy(old));o.name='ag07-salt-plain';o.matrixAutoUpdate=false;root.add(o);
  }
  if(strip?.geometry.attributes.position.count===track.count*4){
    const g=strip.geometry,M=strip.material,old=[M.color.clone(),M.vertexColors],n=track.count,c=new Float32Array(n*12);
    for(let j=0;j<n*4;j++){const left=j<n*2;c.set(shoulderTone(track,(j>>1)%n,left?-1:1,left?j%2===0:j%2===1),j*3);}
    g.setAttribute('color',new THREE.BufferAttribute(c,3));M.color.setHex(0xffffff);M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.deleteAttribute('color');M.color.copy(old[0]);M.vertexColors=old[1];M.needsUpdate=true;});
  }
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map;M.map=sky;undo.push(()=>{M.map=old;});}
  const parent=source.parent;parent.remove(source);scene.add(root);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,fences:FENCES.length,trim:trimOn,distance:back.map(s=>s.triangles),slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();parent.add(source);while(undo.length)undo.pop()();
      for(const g of geometries)g.dispose();
    },
  };
}
