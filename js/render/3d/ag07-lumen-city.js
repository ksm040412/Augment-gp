// Lumen City only: a night city whose neon falls on the river, in five parts (downtown,
// night market, riverside, blossom park, elevated line). Blender models
// (tools/lumen-models) at the baked places of ag07-lumen-city-sites.js. Pictures only:
// no collision, added light, shadow, extra pass, timer or random draw, nothing blinks.
// If the model file is missing, silent or damaged the previous scenery and colours stay.
import * as THREE from '../../../vendor/three/three.module.js';
import {offsetPoint,WALL} from './track-geometry.js';
import {SOURCE,GROUND,ZONES,zoneAt,linear,buildYard,buildWater,buildBanks,vergeTone,wallTone} from './ag07-lumen-city-land.js';
import {LUMEN_LIGHT,LUMEN_LOOK,KIND,lumenMaterials,skyTexture} from './ag07-lumen-city-paint.js';
import {MODELS,TINTS,SITES,FAR,FENCES,POOLS} from './ag07-lumen-city-sites.js';
export {LUMEN_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=26,NEAR_MARGIN=150;  // slices of the lap; metres beyond a slice's own radius (제안)

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('lumen-city-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadLumenModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readLumenModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Lumen City models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
const LIGHT=[0xffd9a0,0xff9a4a,0x5fdde4,0xff8cc4,0xa67dff].map(linear);   // building trim: downtown, market, river, park, transit (제안)
const root8=x=>Math.max(0,Math.min(255,Math.round(255*Math.sqrt(Math.max(0,Math.min(1,x))))));
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1].
export function readLumenModels(scene){
  const read=name=>{
    const parts=[],node=scene.getObjectByName(name),k=node?.scale.x??1;
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color,uv}=o.geometry.attributes,index=o.geometry.index,kind=KIND[o.material.name];
      if(!position||!normal||!color||!index||!kind)throw new Error('Unexpected model part in '+name);
      const n=position.count,p={count:n,pos:new Float32Array(n*3),nor:new Float32Array(n*3),col:new Float32Array(n*3),uv:new Int16Array(n*2),index:index.array,kind};
      for(let i=0,j=0;i<n;i++,j+=3){
        p.pos[j]=position.getX(i)*k;p.pos[j+1]=position.getY(i)*k;p.pos[j+2]=position.getZ(i)*k;p.nor[j]=normal.getX(i);p.nor[j+1]=normal.getY(i);p.nor[j+2]=normal.getZ(i);
        p.col[j]=color.getX(i);p.col[j+1]=color.getY(i);p.col[j+2]=color.getZ(i);if(uv){p.uv[i*2]=uv.getX(i);p.uv[i*2+1]=uv.getY(i);}
      }
      parts.push(p);
    });
    return parts;
  };
  return Object.fromEntries(MODELS.map(([name,far,trim])=>{
    const near=read(name),simple=far===null?[]:read(far);
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Lumen City model '+name);
    return [name,{near,far:simple,trim:!!trim}];
  }));
}
// Growing typed buffers: 28 bytes per vertex once they reach the GPU.
function store(){
  let V=4096,I=8192,n=0,t=0,pos=new Float32Array(V*3),nor=new Int8Array(V*4),col=new Uint8Array(V*4),mat=new Uint8Array(V*4),uv=new Int16Array(V*2),idx=new Uint32Array(I);
  const grow=(a,size)=>{const b=new a.constructor(size);b.set(a);return b;};
  const room=(v,i)=>{
    if(n+v>V){while(n+v>V)V*=2;pos=grow(pos,V*3);nor=grow(nor,V*4);col=grow(col,V*4);mat=grow(mat,V*4);uv=grow(uv,V*2);}
    if(t+i>I){while(t+i>I)I*=2;idx=grow(idx,I);}
  };
  return {
    get triangles(){return t/3;},
    // Site row: [model, slice, x, z, ground, yaw of the front, scale, tint, part of the lap]. Light leans to the colour of its part, paint takes the tint.
    part([,,x,z,base,yaw,scale,,zone],tint,p,lean=0){
      room(p.count,p.index.length);const at=n,c=Math.cos(yaw),s=Math.sin(yaw),lit=p.kind[1]||p.kind[3],[r,g,b]=lit?[1,1,1]:tint,L=p.kind[1]&&lean?LIGHT[zone]:null,mark=Math.round((zone??5)*51);
      for(let i=0,j=0;i<p.count;i++,j+=3,n++){
        const u=p.pos[j]*scale,v=p.pos[j+2]*scale,a=p.nor[j],e=p.nor[j+2],m=n*4;
        pos[n*3]=x+s*u+c*v;pos[n*3+1]=base+p.pos[j+1]*scale;pos[n*3+2]=z-c*u+s*v;
        nor[m]=127*(s*a+c*e);nor[m+1]=127*p.nor[j+1];nor[m+2]=127*(s*e-c*a);
        if(L){const w=Math.max(p.col[j],p.col[j+1],p.col[j+2])*lean,k=1-lean;col[m]=root8(p.col[j]*k+L[0]*w);col[m+1]=root8(p.col[j+1]*k+L[1]*w);col[m+2]=root8(p.col[j+2]*k+L[2]*w);}
        else{col[m]=root8(p.col[j]*r);col[m+1]=root8(p.col[j+1]*g);col[m+2]=root8(p.col[j+2]*b);}
        col[m+3]=mark;
        mat[m]=p.kind[0];mat[m+1]=p.kind[1];mat[m+2]=p.kind[2];mat[m+3]=p.kind[3];uv[n*2]=p.uv[i*2];uv[n*2+1]=p.uv[i*2+1];
      }
      for(let i=0;i<p.index.length;i++)idx[t++]=at+p.index[i];
    },
    face(points,normal,color,kind='paint'){          // flat quad, linear colour
      room(points.length,6);const at=n;
      for(const p of points){pos.set(p,n*3);nor.set(normal.map(x=>x*127),n*4);col.set([...color.map(root8),255],n*4);mat.set(KIND[kind],n*4);n++;}
      for(let i=2;i<points.length;i++){idx[t++]=at;idx[t++]=at+i-1;idx[t++]=at+i;}
    },
    build(){
      const g=new THREE.BufferGeometry(),A=(name,a,size,norm)=>g.setAttribute(name,new THREE.BufferAttribute(a.slice(0,n*size),size,norm));
      A('position',pos,3,false);A('normal',nor,4,true);A('color',col,4,true);A('works',mat,4,true);A('pattern',uv,2,false);
      g.setIndex(new THREE.BufferAttribute(n>65535?idx.slice(0,t):Uint16Array.from(idx.subarray(0,t)),1));g.computeBoundingSphere();
      return g;
    },
  };
}
// Low railing behind the course wall with one softly lit rail: [first track point, last, side].
export const FENCE={gap:.45,top:1.62,post:3};
function fence(track,[from,to,side],out,simple){
  const at=(i,o=0)=>{const k=i%track.count;return offsetPoint(track,k,side*(track.hw[k]+track.grass+WALL.thickness+FENCE.gap+o));},step=simple?4:2;
  const steel=[.12,.14,.22];
  for(let i=from;i<to;i=Math.min(to,i+step)){
    const j=Math.min(to,i+step),k=i%track.count,p=at(i),q=at(j),n=[side*track.ty[k],0,-side*track.tx[k]],glow=linear(ZONES[zoneAt(track.cum[k])][4]).map(v=>v*.8);
    out.face([[p.x,FENCE.top-.07,p.y],[q.x,FENCE.top-.07,q.y],[q.x,FENCE.top,q.y],[p.x,FENCE.top,p.y]],n,glow,'glow');
    if(!simple)out.face([[p.x,1.2,p.y],[q.x,1.2,q.y],[q.x,1.27,q.y],[p.x,1.27,p.y]],n,steel);
  }
  if(!simple)for(let i=from;i<=to;i+=FENCE.post){const k=i%track.count,c=at(i),x=track.tx[k]*.05,z=track.ty[k]*.05;out.face([[c.x-x,GROUND.y,c.y-z],[c.x+x,GROUND.y,c.y+z],[c.x+x,FENCE.top,c.y+z],[c.x-x,FENCE.top,c.y-z]],[side*track.ty[k],0,-side*track.tx[k]],steel);}
}
export function installLumenCity({renderer,scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='루멘 시티'||source.geometry.index?.count!==SOURCE.triangles*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;};
  const {city,yard,water,textures}=lumenMaterials(Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()??1));
  const slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS)),SLICES=DISTRICTS+2,stores=()=>Array.from({length:SLICES},store),near=stores(),far=stores(),trim=stores(),tints=TINTS.map(linear);
  for(const row of SITES){                 // slices DISTRICTS and DISTRICTS+1: the two reaches of the river
    const name=MODELS[row[0]][0],kit=models[name],d=row[1],tint=tints[row[7]],lean=/^(tower|block)/.test(name)?.55:0;
    for(const p of kit.near)(kit.trim?trim:near)[d].part(row,tint,p,lean);
    for(const p of kit.far)far[d].part(row,tint,p,lean);
  }
  for(const r of FENCES)for(let a=r[0];a<r[1];){  // cut where the slices change
    const d=slice(track.cum[a%track.count]);let b=a+1;while(b<r[1]&&slice(track.cum[b%track.count])===d)b++;
    fence(track,[a,b,r[2]],near[d],false);fence(track,[a,b,r[2]],far[d],true);a=b;
  }
  const mesh=(g,material,name)=>{const o=new THREE.Mesh(keep(g),material);o.name=name;o.matrixAutoUpdate=false;return o;};
  const root=group('ag07-lumen-city'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),city,'ag07-lumen-near-'+i),simple=mesh(far[i].build(),city,'ag07-lumen-far-'+i),lod=new THREE.LOD(),close=group('ag07-lumen-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-lumen-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),city,'ag07-lumen-trim-'+i);close.add(o);ornaments.push(o);}
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,radius:+radius.toFixed(1)};
  });
  // Far background: the opposite bank, the skyline and the tower, in four quarters for culling.
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],back=Array.from({length:4},store);
  for(const row of FAR)for(const p of models[MODELS[row[0]][0]].near)back[(row[2]<mid[0]?0:1)+(row[3]<mid[1]?0:2)].part(row,tints[row[7]],p);
  for(const [points,color,glow] of buildBanks(track)){
    const [a,b,c]=points,u=[0,1,2].map(k=>b[k]-a[k]),v=[0,1,2].map(k=>c[k]-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n)||1,up=n[1]<0?-1:1;
    back[(a[0]<mid[0]?0:1)+(a[2]<mid[1]?0:2)].face(points,n.map(x=>x/l*up),linear(color),glow?'glow':'paint');
  }
  const distance=group('ag07-lumen-distance');back.forEach((s,i)=>{if(s.triangles)distance.add(mesh(s.build(),city,'ag07-lumen-distance-'+i));});
  const flat=(data,extra)=>{const g=new THREE.BufferGeometry(),n=data.pos.length/3,nor=new Float32Array(n*3);for(let i=0;i<n;i++)nor[i*3+1]=1;g.setAttribute('position',new THREE.Float32BufferAttribute(data.pos,3));g.setAttribute('normal',new THREE.BufferAttribute(nor,3));for(const [k,a,size] of extra)g.setAttribute(k,new THREE.Float32BufferAttribute(a,size));g.setIndex(data.idx);g.computeBoundingSphere();return g;};
  const land=group('ag07-lumen-yard');
  buildYard(track,DISTRICTS/2,POOLS).forEach((c,i)=>{if(c.idx.length)land.add(mesh(flat(c,[['color',c.col,3],['band',c.band,4]]),yard,'ag07-lumen-yard-'+i));});
  const wave=buildWater(track),deep=linear(0x1d3a72),shore=linear(0x35568c);
  root.add(distance,land,mesh(flat(wave,[['color',wave.at.flatMap(t=>deep.map((v,k)=>v+(shore[k]-v)*Math.max(0,1-t*3))),3]]),water,'ag07-lumen-river'));
  // Start gate, street lights over the road, braking and exit marks, arrows: the untouched tail of the old file.
  const tail=new THREE.BufferGeometry();for(const k of ['position','color'])tail.setAttribute(k,source.geometry.attributes[k]);
  tail.setIndex(new THREE.BufferAttribute(source.geometry.index.array.slice(SOURCE.kept*3),1));tail.computeBoundingSphere();
  const signs=mesh(tail,source.material,'ag07-lumen-signs');
  // Night light, haze and run-off colours; every value is put back on leaving.
  const undo=[],lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(LUMEN_LIGHT.sun);o.intensity=LUMEN_LIGHT.sunPower;o.position.set(...LUMEN_LIGHT.direction);}
    else{o.color.setHex(LUMEN_LIGHT.sky);o.groundColor.setHex(LUMEN_LIGHT.ground);o.intensity=LUMEN_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  if(scene.fog){const f=scene.fog,old=[f.near,f.far];[f.near,f.far]=LUMEN_LIGHT.fog;undo.push(()=>{[f.near,f.far]=old;});}
  const n=track.count,tone=(name,count,paint)=>{
    const o=scene.getObjectByName(name),g=o?.geometry;if(!g||g.attributes.position.count!==count)return;
    const M=o.material,old=[M.color.clone(),M.vertexColors],c=new Float32Array(count*3);
    for(let j=0;j<count;j++)c.set(paint(j),j*3);
    g.setAttribute('color',new THREE.BufferAttribute(c,3));M.color.setHex(0xffffff);M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.deleteAttribute('color');M.color.copy(old[0]);M.vertexColors=old[1];M.needsUpdate=true;});
  };
  tone('grass',n*4,j=>{const left=j<n*2;return vergeTone(track,(j>>1)%n,left?j%2===0:j%2===1);});
  const wall=scene.getObjectByName('wall')?.geometry.attributes.position;
  if(wall){                                // nearest track point by order: each side is one ribbon along the lap
    const marks=[];for(let k=0;k<n;k+=6)marks.push([track.xs[k],track.ys[k],track.cum[k]]);let last=0;
    const tones=marks.map(m=>wallTone(m[2],track.length));
    tone('wall',wall.count,j=>{const x=wall.getX(j),z=wall.getZ(j),d=k=>(marks[k][0]-x)**2+(marks[k][1]-z)**2;let best=d(last);
      for(let e=1;e<=4;e++)for(const k of [(last+e)%marks.length,(last-e+marks.length)%marks.length])if(d(k)<best){best=d(k);last=k;}
      if(best>600)marks.forEach((_,k)=>{if(d(k)<best){best=d(k);last=k;}});
      return tones[last];});
  }
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map,sky=skyTexture();M.map=sky;undo.push(()=>{M.map=old;sky.dispose();});}
  const parent=source.parent;parent.remove(source);parent.add(signs);scene.add(root);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,fences:FENCES.length,trim:trimOn,distance:back.map(s=>s.triangles),river:wave.idx.length/3,slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();signs.removeFromParent();parent.add(source);for(const f of undo)f();
      for(const g of geometries)g.dispose();for(const m of [city,yard,water])m.dispose();for(const t of textures)t.dispose();
    },
  };
}
