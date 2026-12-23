// Harbor Ring only: a sunny harbour town in six parts (container port, breakwater,
// lighthouse hairpin, marina, old town, last corner). Blender models
// (tools/harbor-models) at the baked places of ag07-harbor-ring-sites.js. Pictures
// only: no collision, light, shadow pass, timer or random draw. If the model file is
// missing, silent or damaged, loadHarborModels gives null and the previous scenery is used.
import * as THREE from '../../../vendor/three/three.module.js';
import {offsetPoint,WALL} from './track-geometry.js';
import {MODELS,TINTS,SITES,BACKDROP,FENCES,SIGNS,SHADES,CASTERS,COAST,BANDS,PLATES,DECOR} from './ag07-harbor-ring-sites.js';
import {installGround,pointsBetween,repaintSurfaces} from './ag07-harbor-ground.js';
import {installSigns} from './ag07-harbor-signs.js';

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=16,NEAR_MARGIN=140; // slices of the lap; metres beyond a slice's own radius (제안)
export const DECOR_MARGIN=70;              // small dressing (0.9 m and lower) ends sooner (제안)

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('harbor-ring-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadHarborModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readHarborModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Harbor Ring models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near: part, far: part|null}}. Colours are stored as square roots (tools/harbor-models/build.py).
export function readHarborModels(scene){
  const seen=new Map(),read=name=>{
    if(!seen.has(name)){
      const o=scene.getObjectByName(name),a=o?.geometry?.attributes;
      if(!a?.position||!a.normal||!a.color||!o.geometry.index)throw new Error('Missing Harbor Ring model '+name);
      const n=a.position.count,k=o.scale.x,position=new Float32Array(n*3),normal=new Float32Array(n*3),color=new Float32Array(n*3);
      for(let i=0;i<n;i++){
        position.set([a.position.getX(i)*k,a.position.getY(i)*k,a.position.getZ(i)*k],i*3);normal.set([a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i)],i*3);
        color.set([a.color.getX(i)**2,a.color.getY(i)**2,a.color.getZ(i)**2],i*3);
      }
      seen.set(name,{position,normal,color,index:o.geometry.index.array});
    }
    return seen.get(name);
  };
  return Object.fromEntries(MODELS.map(([name,far])=>[name,{near:read(name),far:far===null?null:read(far)}]));
}
// One merged mesh in the making. Site rows are [model, lap metre, x, z, ground, yaw of the front, scale, tint].
class Batch{
  constructor(vertices=0,indices=0){this.nv=vertices;this.ni=indices;this.v=0;this.i=0;}
  count(part){this.nv+=part.position.length/3;this.ni+=part.index.length;return this;}
  room(v,i){this.nv+=v;this.ni+=i;return this;}
  open(){this.pos=new Float32Array(this.nv*3);this.nor=new Int8Array(this.nv*4);this.col=new Uint16Array(this.nv*4);this.idx=this.nv>65535?new Uint32Array(this.ni):new Uint16Array(this.ni);return this;}
  put(x,y,z,nx,ny,nz,r,g,b){const v=this.v++;this.pos.set([x,y,z],v*3);this.nor.set([nx*127,ny*127,nz*127],v*4);this.col.set([Math.min(1,r)*65535,Math.min(1,g)*65535,Math.min(1,b)*65535],v*4);return v;}
  site([,,x,z,base,yaw,scale,tint],part,paint){
    const sy=Math.sin(yaw),cy=Math.cos(yaw),{position:p,normal:n,color:c,index}=part,at=this.v,a=p.length/3;
    for(let k=0,j=0;k<a;k++,j+=3){
      const u=p[j]*scale,w=p[j+2]*scale;
      this.pos[(at+k)*3]=x+sy*u+cy*w;this.pos[(at+k)*3+1]=base+p[j+1]*scale;this.pos[(at+k)*3+2]=z-cy*u+sy*w;
      this.nor[(at+k)*4]=(sy*n[j]+cy*n[j+2])*127;this.nor[(at+k)*4+1]=n[j+1]*127;this.nor[(at+k)*4+2]=(-cy*n[j]+sy*n[j+2])*127;
      this.col[(at+k)*4]=Math.min(1,c[j]*paint[0])*65535;this.col[(at+k)*4+1]=Math.min(1,c[j+1]*paint[1])*65535;this.col[(at+k)*4+2]=Math.min(1,c[j+2]*paint[2])*65535;
    }
    for(let k=0;k<index.length;k++)this.idx[this.i+k]=at+index[k];
    this.v+=a;this.i+=index.length;
  }
  tri(...q){this.idx.set(q,this.i);this.i+=q.length;}
  build(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(this.pos.subarray(0,this.v*3),3));g.setAttribute('normal',new THREE.BufferAttribute(this.nor.subarray(0,this.v*4),4,true));
    g.setAttribute('color',new THREE.BufferAttribute(this.col.subarray(0,this.v*4),4,true));
    g.setIndex(new THREE.BufferAttribute(this.idx.subarray(0,this.i),1));g.computeBoundingSphere();
    return g;
  }
}
// Railings just behind the wall: [from, to, side, metres beyond the wall, style 0 white tubes | 1 catch fence]
const FENCE=[{h:1.12,rails:[[.38,.05],[.72,.05],[1.08,.085]],gap:3,post:.09,color:[.74,.76,.75]},{h:3.3,rails:[[1.15,.05],[1.85,.04],[2.55,.04],[3.25,.07]],gap:4,post:.13,color:[.20,.29,.33]}];
function fenceRows(track){                 // split where the slices change
  const out=[];
  for(const [from,to,side,off,style] of FENCES){
    const list=pointsBetween(track,from,to);
    for(let a=0;a<list.length-1;){const d=slice(track,track.cum[list[a]]);let b=a+1;while(b<list.length-1&&slice(track,track.cum[list[b]])===d)b++;out.push({d,list:list.slice(a,b+1),side,off,style});a=b;}
  }
  return out;
}
function fence(track,{list,side,off,style},out,simple){
  const {h,rails,gap,post,color:[r,g,b]}=FENCE[style],at=(i,o=0)=>offsetPoint(track,i,side*(track.hw[i]+track.grass+WALL.thickness+off+o));
  const step=simple?3:1,pick=list.filter((_,k)=>k%step===0||k===list.length-1);
  for(const [y,t] of simple?rails.slice(-1):rails){
    let last=null;
    for(const i of pick){
      const p=at(i),q=at(i,t),n=[side*track.ty[i],0,-side*track.tx[i]];
      const row=[out.put(p.x,y-t,p.y,...n,r,g,b),out.put(p.x,y,p.y,...n,r,g,b),out.put(p.x,y,p.y,0,1,0,r,g,b),out.put(q.x,y,q.y,0,1,0,r,g,b)];
      if(last)for(const [a,c] of [[0,1],[2,3]])side>0?out.tri(last[a],last[c],row[c],last[a],row[c],row[a]):out.tri(last[a],row[c],last[c],last[a],row[a],row[c]);
      last=row;
    }
  }
  pick.forEach((i,k)=>{
    if((simple?k:k*1)%(simple?1:gap/ (style?2:1)|0||1))return;
    const c=at(i),e=post/2,t=[track.tx[i]*e,track.ty[i]*e],o=[-side*track.ty[i]*e,side*track.tx[i]*e],P=(a,d,y)=>[c.x+t[0]*a+o[0]*d,y,c.y+t[1]*a+o[1]*d];
    for(const [[a,d],[f,q],n] of [[[-1,-1],[1,-1],[-o[0],0,-o[1]]],[[1,-1],[1,1],[t[0],0,t[1]]],[[-1,1],[-1,-1],[-t[0],0,-t[1]]]]){
      const m=n.map(x=>x/e),v=[out.put(...P(a,d,-.4),...m,r,g,b),out.put(...P(f,q,-.4),...m,r,g,b),out.put(...P(f,q,h),...m,r,g,b),out.put(...P(a,d,h),...m,r,g,b)];
      side>0?out.tri(v[0],v[2],v[1],v[0],v[3],v[2]):out.tri(v[0],v[1],v[2],v[0],v[2],v[3]);
    }
  });
}
const fenceRoom=(rows,simple)=>rows.reduce(([v,i],{list,style})=>[v+list.length*(FENCE[style].rails.length*4+13)+60,i+list.length*(FENCE[style].rails.length*12+19)+90],[0,0]);
const slice=(track,s)=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS));
function shadeMesh(track){                 // soft static ground shade under the tall things: one draw, only on land
  const pos=[],col=[],idx=[];
  for(const [x,z,y,w,d,yaw,a] of SHADES){
    const c=Math.cos(yaw),s=Math.sin(yaw),at=pos.length/3;
    for(const [k,o] of [[.72,a],[1.12,0]])for(const [p,q] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const u=p*w/2*k,v=q*d/2*k;pos.push(x+u*c-v*s,y,z+u*s+v*c);col.push(.05,.09,.13,o);}
    idx.push(at,at+2,at+1,at,at+3,at+2);for(let e=0;e<4;e++){const f=(e+1)%4;idx.push(at+e,at+f,at+4+f,at+e,at+4+f,at+4+e);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,4));g.setIndex(idx);g.computeBoundingSphere();
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
  m.name='ag07-harbor-ground-shade';m.matrixAutoUpdate=false;return m;
}
export function installHarborRing({renderer,scene,track,meshes,models}){
  if(!models||track?.name!=='하버 링')throw new Error('Harbor Ring scenery belongs to Harbor Ring');
  const tints=TINTS.map(h=>new THREE.Color(h).toArray()),root=new THREE.Group(),decorRoot=new THREE.Group(),geometries=[];
  root.name='ag07-harbor-ring';decorRoot.name='ag07-harbor-decor';     // decor can be switched off alone
  const painted=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.FrontSide});painted.name='AG07 Harbor painted models';
  const small=new Set(DECOR.map(n=>MODELS.findIndex(m=>m[0]===n))),kit=row=>models[MODELS[row[0]][0]];
  const near=Array.from({length:DISTRICTS},()=>new Batch()),far=Array.from({length:DISTRICTS},()=>new Batch()),decor=Array.from({length:DISTRICTS},()=>new Batch());
  for(const row of SITES){const d=slice(track,row[1]),k=kit(row);if(small.has(row[0]))decor[d].count(k.near);else{near[d].count(k.near);far[d].count(k.far??k.near);}}
  const rows=fenceRows(track);
  for(let d=0;d<DISTRICTS;d++){const mine=rows.filter(r=>r.d===d);near[d].room(...fenceRoom(mine)).open();far[d].room(...fenceRoom(mine)).open();decor[d].open();}
  for(const row of SITES){const d=slice(track,row[1]),k=kit(row),t=tints[row[7]];if(small.has(row[0]))decor[d].site(row,k.near,t);else{near[d].site(row,k.near,t);far[d].site(row,k.far??k.near,t);}}
  for(const r of rows){fence(track,r,near[r.d],false);fence(track,r,far[r.d],true);}
  const mesh=(batch,name)=>{const g=batch.build(),m=new THREE.Mesh(g,painted);geometries.push(g);m.name=name;return m;};
  const lod=(levels,sphere,name,parent)=>{
    const l=new THREE.LOD(),{center}=sphere;l.name=name;l.position.copy(center);
    for(const [m,distance] of levels){if(m.isMesh){m.position.copy(center).negate();m.updateMatrix();m.matrixAutoUpdate=false;}l.addLevel(m,distance);}
    l.updateMatrix();l.matrixAutoUpdate=false;parent.add(l);
  };
  const districts=near.map((batch,i)=>{
    const detail=mesh(batch,'ag07-harbor-near-'+i),simple=mesh(far[i],'ag07-harbor-far-'+i),{radius}=detail.geometry.boundingSphere;
    lod([[detail,0],[simple,radius+NEAR_MARGIN]],detail.geometry.boundingSphere,'ag07-harbor-district-'+i,root);
    let extra=0;
    if(decor[i].i){const m=mesh(decor[i],'ag07-harbor-decor-'+i),s=m.geometry.boundingSphere;extra=decor[i].i/3;lod([[m,0],[new THREE.Object3D(),s.radius+DECOR_MARGIN]],s,'ag07-harbor-decor-lod-'+i,decorRoot);}
    return {near:batch.i/3,far:far[i].i/3,decor:extra,radius:+radius.toFixed(1)};
  });
  const back=new Map();                    // mountains, skyline and ships far away: one mesh per compass side
  for(const row of BACKDROP){const key=row[1];if(!back.has(key))back.set(key,[]);back.get(key).push(row);}
  let backdrop=0;
  for(const [key,list] of back){
    const b=new Batch();for(const row of list)b.count(kit(row).near);b.open();for(const row of list)b.site(row,kit(row).near,tints[row[7]]);
    const m=mesh(b,'ag07-harbor-backdrop-'+key);m.matrixAutoUpdate=false;root.add(m);backdrop+=b.i/3;
  }
  const ground=installGround({renderer,track},{BANDS,PLATES}),signs=installSigns({renderer},SIGNS),shade=shadeMesh(track);
  root.add(ground.mesh,shade);if(signs)root.add(signs.mesh);
  repaintSurfaces(meshes);scene.add(root,decorRoot);
  let disposed=false;
  return {
    shadeCasters:CASTERS.map(([x,z,width,depth,height,yaw])=>({x,z,width,depth,height,yaw})),
    coastPoints:COAST.map(([x,z,radius,longitudinal])=>({x,z,radius,longitudinal})),
    stats:()=>({districts:DISTRICTS,sites:SITES.length,backdropTriangles:backdrop,groundTriangles:ground.mesh.geometry.index.count/3,signs:SIGNS.length,slices:districts}),
    dispose(){if(disposed)return;disposed=true;root.removeFromParent();decorRoot.removeFromParent();for(const g of geometries)g.dispose();painted.dispose();ground.dispose();signs?.dispose();shade.geometry.dispose();shade.material.dispose();},
  };
}
// Pictures of the previous Harbor scenery that the new one replaces. Road paint
// (grid boxes, rubber), the soft gantry shade and the brake boards stay.
const KEEP=/^ag0[34]-(asphalt-rubber|official-grid-painted-boxes|course-aligned-skid-ghosts|static-gantry-shade)$/;
export function retirePreviousScenery(scene){
  const old=[],spare=new Set(),kept=new Set();
  for(const c of scene.children){
    if(c.name==='ag04-waterfront-details')old.push(...c.children.filter(o=>!KEEP.test(o.name)));
    else if((c.name.startsWith('ag03-')&&!KEEP.test(c.name))||c.name==='ag05-harbor-seven-districts')old.push(c);
  }
  for(const o of old){o.removeFromParent();o.traverse(m=>{if(!m.isMesh)return;spare.add(m.geometry);for(const x of [m.material].flat())spare.add(x);m.dispose?.();});}
  scene.traverse(m=>{if(m.isMesh){kept.add(m.geometry);for(const x of [m.material].flat())kept.add(x);}});
  for(const x of spare)if(!kept.has(x)){for(const v of Object.values(x))if(v?.isTexture&&![...kept].some(k=>Object.values(k).includes(v)))v.dispose();x.dispose();}
  return old.length;
}
// One steady blue for the whole bay. The old scenery file carried its own flat
// turquoise sheet 9 cm under the animated water; far away the two flickered through
// each other. That sheet is no longer drawn, so only these two tones remain.
export function calmSea(sea){
  const u=sea?.material?.uniforms;if(!u?.deep||!u?.shallow)return;
  u.deep.value.set(0x1f6d96);u.shallow.value.set(0x3aa0b4);u.haze.value.set(0x8fc0d6);
}
