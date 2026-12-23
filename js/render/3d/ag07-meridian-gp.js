// Meridian GP only: the season finale in five parts (two-tier stands and glass pits at
// the start, fan festival at the first corner, facing stands and the champions' trophy,
// park with picnic hills and a fountain, team village). Blender models
// (tools/meridian-models) at the baked stations of ag07-meridian-gp-sites.js. Pictures
// only: no collision, shadow, extra pass, timer or random draw. If the model file is
// missing, silent or damaged the previous scenery and colours stay as they were.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {offsetPoint,offsetPointAt,WALL} from './track-geometry.js';
import {SOURCE,GROUND,buildYard,turfTone} from './ag07-meridian-gp-land.js';
import {paintWall,MERIDIAN_LIGHT,MERIDIAN_LOOK,KIND,meridianMaterials,skyTexture} from './ag07-meridian-gp-paint.js';
import {crowdBlocks,crowdMaterial,crowdMesh,seatsOf} from './ag07-meridian-gp-crowd.js';
import {MODELS,TEAMS,SITES,FAR,FENCES,SEATS} from './ag07-meridian-gp-sites.js';
export {MERIDIAN_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=40,NEAR_MARGIN=88;  // slices of the lap; metres beyond a slice's own radius (제안)

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('meridian-gp-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadMeridianModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readMeridianModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Meridian GP models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1].
export function readMeridianModels(scene){
  const read=name=>{
    const parts=[],node=scene.getObjectByName(name),k=node?.scale.x??1;
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color,uv}=o.geometry.attributes,index=o.geometry.index,kind=KIND[o.material.name];
      if(!position||!normal||!color||!index||!kind)throw new Error('Unexpected model part in '+name);
      const n=position.count,p={count:n,pos:new Float32Array(n*3),nor:new Float32Array(n*3),col:new Float32Array(n*3),uv:new Int16Array(n*2),index:index.array,kind,team:o.material.name==='accent'};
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
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Meridian GP model '+name);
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
      room(p.count,p.index.length);paint.set(p.team?tint:0xffffff);const at=n,q=1/scale;
      for(let i=0;i<p.count;i++,n++){
        const x=p.pos[i*3],y=p.pos[i*3+1],z=p.pos[i*3+2],a=p.nor[i*3],b=p.nor[i*3+1],c=p.nor[i*3+2];
        pos[n*3]=e[0]*x+e[8]*z+e[12];pos[n*3+1]=e[5]*y+e[13];pos[n*3+2]=e[2]*x+e[10]*z+e[14];
        nor[n*4]=127*(e[0]*a+e[8]*c)*q;nor[n*4+1]=127*b;nor[n*4+2]=127*(e[2]*a+e[10]*c)*q;
        col[n*4]=root(p.col[i*3]*paint.r);col[n*4+1]=root(p.col[i*3+1]*paint.g);col[n*4+2]=root(p.col[i*3+2]*paint.b);col[n*4+3]=255;
        mat.set(p.kind,n*4);uv[n*2]=p.uv[i*2]*scale;uv[n*2+1]=p.uv[i*2+1]*scale;
      }
      for(let i=0;i<p.index.length;i++)idx[t++]=at+p.index[i];
    },
    face(points,normal,color,kind){                // flat quad; colour as hex or linear [r,g,b]
      room(points.length,6);if(color.length)paint.setRGB(...color);else paint.set(color);const at=n;
      points.forEach((p,i)=>{pos.set(p,n*3);nor.set(normal.map(x=>x*127),n*4);col.set([root(paint.r),root(paint.g),root(paint.b),255],n*4);mat.set(KIND[kind],n*4);n++;});
      for(let i=2;i<points.length;i++){idx[t++]=at;idx[t++]=at+i-1;idx[t++]=at+i;}
    },
    build(){
      const g=new THREE.BufferGeometry(),A=(name,a,size,norm)=>g.setAttribute(name,new THREE.BufferAttribute(a.slice(0,n*size),size,norm));
      A('position',pos,3,false);A('normal',nor,4,true);A('color',col,4,true);A('finish',mat,4,true);A('pattern',uv,2,false);
      g.setIndex(new THREE.BufferAttribute(n>65535?idx.slice(0,t):Uint16Array.from(idx.subarray(0,t)),1));g.computeBoundingSphere();
      return g;
    },
  };
  return out;
}
// Navy posts and rails just behind the course wall: [first track point, last, side].
export const FENCE={gap:.4,rails:[1.34,1.8,2.26],post:2};
function fence(track,[from,to,side],out,simple){
  const at=i=>{const k=i%track.count;return {k,o:side*(track.hw[k]+track.grass+WALL.thickness+FENCE.gap),n:[side*track.ty[k],0,-side*track.tx[k]]};},P=(q,h)=>[q.x,h,q.y];
  for(let i=from,step;i<to;i=Math.min(to,i+step)){
    step=simple&&Math.abs(track.curvature[(i+2)%track.count])<.004?4:2;   // short rails in corners: a long one would cut across the wall
    const a=at(i),b=at(Math.min(to,i+step)),p=offsetPoint(track,a.k,a.o),q=offsetPoint(track,b.k,b.o);
    for(const h of simple?FENCE.rails.slice(2):FENCE.rails)out.face([P(p,h-.045),P(q,h-.045),P(q,h+.045),P(p,h+.045)],a.n,0x39434a,'paint');
  }
  if(!simple)for(let i=from;i<=to;i+=FENCE.post){
    const a=at(i),e=.05,x=track.tx[a.k]*e,z=track.ty[a.k]*e;
    for(const [o,n] of [[-.05,a.n],[.05,a.n.map(v=>-v)]]){const c=offsetPoint(track,a.k,a.o+side*o);out.face([[c.x-x,GROUND.y,c.y-z],[c.x+x,GROUND.y,c.y+z],[c.x+x,2.36,c.y+z],[c.x-x,2.36,c.y-z]],n,0x2d363c,'paint');}
    const c=offsetPoint(track,a.k,a.o);for(const s of [-1,1])out.face([[c.x+x*s+track.ty[a.k]*.05,GROUND.y,c.y+z*s-track.tx[a.k]*.05],[c.x+x*s-track.ty[a.k]*.05,GROUND.y,c.y+z*s+track.tx[a.k]*.05],[c.x+x*s-track.ty[a.k]*.05,2.36,c.y+z*s+track.tx[a.k]*.05],[c.x+x*s+track.ty[a.k]*.05,2.36,c.y+z*s-track.tx[a.k]*.05]],[track.tx[a.k]*s,0,track.ty[a.k]*s],0x2d363c,'paint');
  }
}
// People of one site: seats in model space → world, or colour blocks for the far model.
const crowdOf=(row,i)=>{const b=SEATS[MODELS[row[0]][0]];return b?seatsOf(b,TEAMS[row[6]],i):null;};
export function installMeridianGP({renderer,scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='메리디언 GP'||source.geometry.index?.count!==SOURCE.triangles*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;};
  const {venue,yard,sheet}=meridianMaterials(Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()??1)),fans=crowdMaterial();
  const slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS)),stores=()=>Array.from({length:DISTRICTS},store),near=stores(),far=stores(),trim=stores(),m=new THREE.Matrix4();
  const people=Array.from({length:DISTRICTS},()=>[[],[]]);let crowd=0;
  SITES.forEach((row,i)=>{
    const kit=models[MODELS[row[0]][0]],d=slice(row[1]),e=siteMatrix(track,row,m).elements,tint=TEAMS[row[6]],q=row[5];
    for(const p of kit.near)(kit.trim?trim:near)[d].part(e,q,tint,p);
    for(const p of kit.far)far[d].part(e,q,tint,p);
    const seats=crowdOf(row,i);if(!seats)return;crowd+=seats.length;
    const at=([u,h,v])=>[e[0]*u+e[8]*v+e[12],e[5]*h+e[13],e[2]*u+e[10]*v+e[14]],turn=Math.atan2(e[8],e[10]);
    for(const s of seats)people[d][s[8]].push([...at(s),turn+(s[3]<0?Math.PI:0)+(s[7]-.5)*.5,s[4],s[5],s[6],s[7]]);
    crowdBlocks(seats,SEATS[MODELS[row[0]][0]][0].pitch>1?1:3,(quad,dir,color)=>far[d].face(quad.map(at),[e[8]*dir/q,0,e[10]*dir/q],color,'paint'));
  });
  for(const r of FENCES)for(let a=r[0];a<r[1];){  // cut where the slices change
    const d=slice(track.cum[a%track.count]);let b=a+1;while(b<r[1]&&slice(track.cum[b%track.count])===d)b++;
    fence(track,[a,b,r[2]],near[d],false);fence(track,[a,b,r[2]],far[d],true);a=b;
  }
  const mesh=(g,material,name)=>{const o=new THREE.Mesh(keep(g),material);o.name=name;o.matrixAutoUpdate=false;return o;};
  const root=group('ag07-meridian-gp'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),venue,'ag07-meridian-near-'+i),simple=mesh(far[i].build(),venue,'ag07-meridian-far-'+i),lod=new THREE.LOD(),close=group('ag07-meridian-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-meridian-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),venue,'ag07-meridian-trim-'+i);close.add(o);ornaments.push(o);}
    people[i].forEach((list,k)=>{if(!list.length)return;const o=crowdMesh(list,k,fans,'ag07-meridian-fans-'+i+(k?'-standing':''));keep(o.geometry);close.add(o);});
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN,.03);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,people:people[i].map(p=>p.length),radius:+radius.toFixed(1)};
  });
  // Far background: city, woods and hills, in four quarters for culling.
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],quarter=(x,z)=>(x<mid[0]?0:1)+(z<mid[1]?0:2),back=Array.from({length:4},store);
  for(const [k,x,z,turn,scale] of FAR){
    const c=Math.cos(turn)*scale,s=Math.sin(turn)*scale;m.set(c,0,s,x,0,scale,0,-.2,-s,0,c,z,0,0,0,1);
    for(const p of models[MODELS[k][0]].near)back[quarter(x,z)].part(m.elements,scale,0xffffff,p);
  }
  const distance=group('ag07-meridian-distance');back.forEach((s,i)=>distance.add(mesh(s.build(),venue,'ag07-meridian-distance-'+i)));
  const land=group('ag07-meridian-yard');
  buildYard(track,DISTRICTS/2).forEach((c,i)=>{
    if(!c.idx.length)return;const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(c.pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(c.pos.map((_,k)=>k%3===1?1:0),3));g.setAttribute('color',new THREE.Float32BufferAttribute(c.col,4));
    g.setIndex(c.idx);g.computeBoundingSphere();land.add(mesh(g,yard,'ag07-meridian-yard-'+i));
  });
  // The start sign and corner arrows are untouched parts of the old file.
  const kept=[SOURCE.sign,SOURCE.arrows].map(([a,b])=>source.geometry.index.array.slice(a*3,b*3)),tail=new THREE.BufferGeometry(),ix=new kept[0].constructor(kept[0].length+kept[1].length);
  ix.set(kept[0]);ix.set(kept[1],kept[0].length);for(const k of ['position','color'])tail.setAttribute(k,source.geometry.attributes[k]);
  tail.setIndex(new THREE.BufferAttribute(ix,1));
  const signs=mesh(tail,source.material,'ag07-meridian-signs');
  root.add(distance,land);
  // Daylight, turf and wall colours; every value is put back on leaving.
  const undo=[],lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(MERIDIAN_LIGHT.sun);o.intensity=MERIDIAN_LIGHT.sunPower;o.position.set(...MERIDIAN_LIGHT.direction);}
    else{o.groundColor.setHex(MERIDIAN_LIGHT.ground);o.intensity=MERIDIAN_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  const n=track.count,recolor=(name,bands,tone)=>{
    const o=scene.getObjectByName(name);if(o?.geometry.attributes.position?.count!==n*2*bands||o.geometry.attributes.color)return;
    const g=o.geometry,M=o.material,old=[M.color.clone(),M.vertexColors],c=new Float32Array(n*bands*6);
    for(let j=0;j<n*2*bands;j++)c.set(tone((j>>1)%n,Math.floor(j/(n*2)),j%2),j*3);
    g.setAttribute('color',new THREE.BufferAttribute(c,3));M.color.setHex(0xffffff);M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.deleteAttribute('color');M.color.copy(old[0]);M.vertexColors=old[1];M.needsUpdate=true;});
  };
  recolor('grass',2,(i,band,edge)=>turfTone(track,i,band?1:-1,band?edge===1:edge===0));
  const wall=scene.getObjectByName('wall'),bare=wall?.geometry.attributes.position?.count;
  if(bare>=n*12&&!wall.geometry.attributes.mdLap){
    const g=wall.geometry,M=wall.material,before=M.onBeforeCompile,name=M.customProgramCacheKey,lap=new Float32Array(bare*2);
    for(let j=0;j<n*12;j++){const a=track.cum[(j>>1)%n]/track.length*Math.PI*2;lap[j*2]=Math.cos(a);lap[j*2+1]=Math.sin(a);}
    g.setAttribute('mdLap',new THREE.BufferAttribute(lap,2));
    M.onBeforeCompile=function(shader,r){before.call(this,shader,r);paintWall(shader,track.length,WALL.height);};M.customProgramCacheKey=()=>'ag07-meridian-wall-1';M.needsUpdate=true;
    undo.push(()=>{g.deleteAttribute('mdLap');M.onBeforeCompile=before;M.customProgramCacheKey=name;M.needsUpdate=true;});
  }
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map,sky=skyTexture();M.map=sky;undo.push(()=>{M.map=old;sky.dispose();});}
  const parent=source.parent;parent.remove(source);parent.add(signs);scene.add(root);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,fences:FENCES.length,people:crowd,trim:trimOn,distance:back.map(s=>s.triangles),slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();signs.removeFromParent();parent.add(source);for(const f of undo)f();
      for(const g of geometries)g.dispose();for(const o of [venue,yard,fans,sheet])o.dispose();
    },
  };
}
