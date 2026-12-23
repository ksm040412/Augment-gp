// AG04 Blender-authored vehicle renderer. The game still supplies every
// chassis/axle pose; this module never reads or mutates simulation sessions.
import * as T from '../../../vendor/three/three.module.js';
import { GHOST_LOOK } from './car-livery.js';

const DIR = new URL('../../../art/ag04/', import.meta.url);
const PAINT = new Set(['main','secondary','wing','ink','dark','light']);
const RUBBER = new Set(['rubber','tireBand','tireText']);
const CARBON = new Set(['carbon','halo','weave']);
const MIRROR_ROLE = new Set(['mirror-left','mirror-right']);
const PROFILES = [
  ['front','rear'],['frontNear','rearNear'],['frontFar','rearFar'],
];
const BATCH_DIST = 115;
const WHEELS=Object.freeze([
  { x:1.55,y:.33,z:.80,front:true },
  { x:1.55,y:.33,z:-.80,front:true },
  { x:-1.55,y:.35,z:.78,front:false },
  { x:-1.55,y:.35,z:-.78,front:false },
].map(Object.freeze));
export const AG04_DRIVER_EYE=Object.freeze([.025,1.08,0]);

async function readAsset(name,kind){
  const response=await fetch(new URL(name,DIR));
  if(!response.ok)throw new Error(`AG04 ${name}: HTTP ${response.status}`);
  return response[kind]();
}
export async function loadAG04Vehicles(){
  const [def,buffer,finish]=await Promise.all([readAsset('car-model.json','json'),readAsset('car-geometry.bin','arrayBuffer'),
    import('./ag07-garage-livery.js').catch(()=>null)]);
  if(def.version!==1||def.axes!=='+X nose,+Y up,+Z right'||!Array.isArray(def.parts)||
     !Array.isArray(def.teams)||def.teams.length!==8||buffer.byteLength>4_000_000)
    throw new Error('AG04 corrupt vehicle header');
  const groups=new Map();
  const required=['body','bodyFar',...PROFILES.flat(),...def.teams.flatMap((_,i)=>['team'+i,'teamFar'+i])];
  for(const g of def.parts){
    if(!required.includes(g.name)||groups.has(g.name)||!Array.isArray(g.parts))
      throw new Error('AG04 invalid vehicle groups');
    groups.set(g.name,g.parts.map(p=>{
      const {role,offset,vertices,indices,indexOffset,bounds}=p;
      if(![offset,vertices,indices,indexOffset].every(Number.isInteger)||offset<0||vertices<3||indices<3||
        vertices>80000||indices%3||offset%4||indexOffset%4||
        offset+vertices*24>buffer.byteLength||indexOffset<0||indexOffset+indices*4>buffer.byteLength||
        !(role in def.materials||role==='halo'||MIRROR_ROLE.has(role))||
        !Array.isArray(bounds)||bounds.length!==2||bounds.some(a=>a.length!==3||a.some(v=>!Number.isFinite(v)||Math.abs(v)>5)))
        throw new Error('AG04 invalid typed geometry segment');
      return {...p,data:new Float32Array(buffer,offset,vertices*6),index:new Uint32Array(buffer,indexOffset,indices)};
    }));
  }
  if(required.some(key=>!groups.has(key)))throw new Error('AG04 incomplete vehicle asset');
  for(const [i,w] of WHEELS.entries()){
    if(def.wheelPivots?.[i]?.some((n,k)=>Math.abs(n-[w.x,w.y,w.z][k])>1e-7))
      throw new Error('AG04 wheel anchors changed');
  }
  return { groups, teams:def.teams, materials:def.materials, createLivery:finish?.createAG07Livery };
}

// The Blender bake darkens ambient light fully and direct light only in deep
// recesses. No texture, no extra pass and no real-time shadow.
const BAKED_SHADE=`#include <aomap_fragment>
  float agShade=vAG04RM.z, agDirect=mix(.42,1.,smoothstep(0.,.85,agShade));
  reflectedLight.indirectDiffuse*=agShade; reflectedLight.indirectSpecular*=mix(agShade*agShade,1.,.12);
  reflectedLight.directDiffuse*=agDirect; reflectedLight.directSpecular*=agDirect;
  #ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect*=agShade*agShade; clearcoatSpecularDirect*=agDirect;
  #endif`;
const dim=p=>p.indices/3;
function modelRole(role, wheel){
  if(['halo','mirror-left','mirror-right'].includes(role))return role;
  if(PAINT.has(role))return 'paint';
  if(CARBON.has(role))return 'carbon';
  if(wheel&&RUBBER.has(role))return 'rubber';
  return 'body';
}
const paint=(assets,role,team)=>{
  const actual=role==='halo'?'carbon':MIRROR_ROLE.has(role)?'mirror':role;
  const [color,rough,metal]=assets.materials[actual];
  return {color:new T.Color(assets.teams[team]?.[actual]??color),rough,metal};
};
function appendGeometry(assets,list){
  const hd=assets.model==='race-car';        // third component: ambient shade baked in Blender
  let count=0,ic=0;
  for(const p of list){count+=p.vertices;ic+=p.indices;}
  const pos=new Float32Array(count*3),norm=new Float32Array(count*3),uv=new Float32Array(count*2),rm=new Float32Array(count*(hd?3:2)),tags=[];
  const index=count<65536?new Uint16Array(ic):new Uint32Array(ic);
  let v=0,k=0;
  for(const p of list){
    const a=p.data,start=v,opt=MIRROR_ROLE.has(p.role),w=p.bounds[1][2]-p.bounds[0][2]||1,
      h=p.bounds[1][1]-p.bounds[0][1]||1,{rough,metal}=paint(assets,p.role,0),
      meterRepeat=CARBON.has(p.role)?(hd&&p.role!=='weave'?34:16):RUBBER.has(p.role)?4:1;
    for(let i=0;i<p.vertices;i++,v++){
      const j=i*6,x=a[j],y=a[j+1],z=a[j+2],nx=a[j+3],ny=a[j+4],nz=a[j+5];
      pos.set([x,y,z],v*3);norm.set([nx,ny,nz],v*3);if(hd)rm.set([rough,metal,p.ao[i]],v*3);else rm.set([rough,metal],v*2);
      if(opt){
        // One shared 240x80 mirrored feed. Sample opposite pre-transform
        // crops since the existing rear texture already flips X once.
        const f=(z-p.bounds[0][2])/w,g=(y-p.bounds[0][1])/h;
        uv.set([(p.role==='mirror-left'?.51:.18)+.31*f,.22+.56*g],v*2);
      }else if(Math.abs(ny)>.55)uv.set([x*meterRepeat,z*meterRepeat],v*2);
      else if(Math.abs(nx)>Math.abs(nz))uv.set([z*meterRepeat,y*meterRepeat],v*2);
      else uv.set([x*meterRepeat,y*meterRepeat],v*2);
    }
    for(let j=0;j<p.indices;j++)index[k++]=p.index[j]+start;
    tags.push({role:p.role,start,count:p.vertices});
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(index,1));geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.BufferAttribute(norm,3));geo.setAttribute('uv',new T.BufferAttribute(uv,2));
  geo.setAttribute('ag04RM',new T.BufferAttribute(rm,hd?3:2));
  geo.computeBoundingSphere();
  return {tags,geo,count,triangles:ic/3};
}
function geometryBy(assets,name){
  const wheel=/^(front|rear)/.test(name),bins=new Map();
  for(const p of assets.groups.get(name)){
    const role=modelRole(p.role,wheel);let rows=bins.get(role);
    if(!rows)bins.set(role,rows=[]);rows.push(p);
  }
  return new Map([...bins].map(([role,ps])=>[role,appendGeometry(assets,ps)]));
}
function tint(assets,group,team){
  const geo=new T.BufferGeometry();
  for(const key of ['position','normal','uv','ag04RM'])geo.setAttribute(key,group.geo.getAttribute(key));
  geo.setIndex(group.geo.index);
  geo.boundingSphere=group.geo.boundingSphere;
  const rgb=new Float32Array(group.count*3);
  for(const tag of group.tags){
    const c=paint(assets,tag.role,team).color;
    for(let j=tag.start;j<tag.start+tag.count;j++)rgb.set([c.r,c.g,c.b],j*3);
  }
  geo.setAttribute('color',new T.BufferAttribute(rgb,3));
  return geo;
}

function physical(role,transparent,opacity,materialProfile,hd=false){
  const shaderDef={
    vertexColors:true,side:T.DoubleSide,transparent,opacity,
    depthWrite:!transparent,forceSinglePass:true,
  };
  const m=role==='paint'
    ? new T.MeshPhysicalMaterial({...shaderDef,clearcoat:hd?.85:.32,clearcoatRoughness:hd?.10:.24})
    : new T.MeshStandardMaterial(shaderDef);
  const category=role==='halo'?'carbon':role;
  // Geometry owns base color and per-face material measurements. The
  // optional lighting adapter can attach normal/weave maps to these UVs.
  if(!transparent&&['paint','carbon','rubber'].includes(category))materialProfile?.(m,category);
  const before=m.onBeforeCompile.bind(m),inherited=m.customProgramCacheKey();
  m.onBeforeCompile=shader=>{
    before(shader);
    shader.vertexShader='attribute vec2 ag04RM; varying vec2 vAG04RM;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvAG04RM=ag04RM;');
    shader.fragmentShader='varying vec2 vAG04RM;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor *= vAG04RM.x;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor = vAG04RM.y;');
  };
  if(hd){
    const flat=m.onBeforeCompile;
    m.onBeforeCompile=shader=>{
      flat(shader);
      shader.vertexShader=shader.vertexShader.replace('attribute vec2 ag04RM; varying vec2 vAG04RM;','attribute vec3 ag04RM; varying vec3 vAG04RM;');
      shader.fragmentShader=shader.fragmentShader.replace('varying vec2 vAG04RM;','varying vec3 vAG04RM;')
        .replace('#include <aomap_fragment>',BAKED_SHADE);
    };
  }
  m.customProgramCacheKey=()=>`AG04-face-pbr-${hd?2:1}-${role}-${inherited}`;
  // Keep any map factor multiplicative, but don't square the authored
  // asset roughness with the adapter's palette-default roughness constant.
  m.roughness=1;
  return m;
}
const bindBatch=(scene,group,material,count,name,mirrorLayer)=>{
  const b=new T.InstancedMesh(group,material,count);
  b.name=name;b.frustumCulled=false;b.count=0;b.layers.enable(mirrorLayer);
  b.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(b);return b;
};
function shadowBatch(scene,count){
  const side=32,rgba=new Uint8Array(side*side*4);
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const dx=(i+.5-side/2)/(side/2),dy=(j+.5-side/2)/(side/2),k=(j*side+i)*4;
    rgba[k]=6;rgba[k+1]=10;rgba[k+2]=17;
    rgba[k+3]=Math.round(222*(1-Math.min(1,Math.hypot(dx,dy)))**.74);
  }
  const map=new T.DataTexture(rgba,side,side);map.colorSpace=T.SRGBColorSpace;
  map.minFilter=T.LinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  const g=new T.PlaneGeometry(6.4,2.8);g.rotateX(-Math.PI/2);g.translate(0,.011,0);
  const m=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity:.89,polygonOffset:true,polygonOffsetFactor:-1});
  const o=bindBatch(scene,g,m,count,'ag04-contact-shadows',0);
  o.renderOrder=1;return o;
}

export function mountAG04Vehicles(assets,{scene, roots, mirrorLayer=1, materialProfile=null, liveryId='original'}){
  const common=new Map(),shapes=new Map(),tiles=new Map();
  const mat=(role,high=true,ghost=false,solid=true)=>{
    const key=[role,high,ghost,solid].join(':');
    if(!common.has(key)){
      if(MIRROR_ROLE.has(role)){
        common.set(key,new T.MeshStandardMaterial({color:0x4b6170,roughness:.32,metalness:.43,side:T.DoubleSide,depthWrite:!ghost,transparent:ghost,opacity:ghost ? .4 : 1}));
      }else{
        const opacity=ghost?GHOST_LOOK.opacity:solid?1:.25;
        common.set(key,physical(role,ghost||!solid,opacity,high?materialProfile:null,assets.model==='race-car'));
      }
    }
    return common.get(key);
  };
  const mirrorSurface=new T.MeshBasicMaterial({color:0x93abb7,side:T.DoubleSide,toneMapped:false});
  let texture=null;
  const template=name=>{
    if(!shapes.has(name))shapes.set(name,geometryBy(assets,name));
    return shapes.get(name);
  };
  const nameIsOverlay=shape=>shape.startsWith('team');
  const aligned=(shape,team)=>[...template(shape)].map(([role,geo])=>[role,tint(assets,geo,team),geo.tags,nameIsOverlay(shape)]);
  const cars=roots.map((r,i)=>{
    const team=Number(r.id.slice(4));
    if(!Number.isInteger(team)||team<0||team>7)throw new Error('AG04 invalid mounted car ID');
    const live=new T.Group(),far=new T.Group();
    live.name='ag04-car-'+r.id;far.name='ag04-far-car-'+r.id;
    const nodes=[];
    for(const [group,detail] of [[live,true],[far,false]]){
      for(const [role,geometry,tags,overlay] of [...aligned(detail?(!r.own&&assets.groups.has('bodyNear')?'bodyNear':'body'):'bodyFar',team),...aligned((detail?'team':'teamFar')+team,team)]){
        const m=new T.Mesh(geometry,mat(role,r.own&&detail));
        m.name=`ag04-${role}-${r.id}${detail?'':'-far'}`;
        if(!r.own)m.layers.enable(mirrorLayer);
        if(role==='halo')m.renderOrder=10;
        group.add(m);nodes.push({role,m,detail,tags,overlay});
      }
    }
    r.root.add(live,far);far.visible=false;
    return {...r,live,far,nodes};
  });
  const byId=new Map(cars.map(c=>[c.id,c]));
  const buildWheel=(name,hd)=>aligned(name,0).map(([role,g])=>
    bindBatch(scene,g,mat(role,hd),cars.length*2,'ag04-'+name+'-'+role,mirrorLayer));
  for(const [i,row] of PROFILES.entries()){
    for(const name of row)tiles.set(name,buildWheel(name,i===0));
  }
  const all=[...tiles.values()].flat();
  const shade=shadowBatch(scene,cars.length);
  const loc=new T.Vector3(),scale=new T.Vector3(1,1,1),baseMatrix=new T.Matrix4(),
        matrix=new T.Matrix4(),wheelQ=new T.Quaternion(),wheelE=new T.Euler(0,0,0,'YXZ');
  const own=cars.find(c=>c.own);
  const paintKit=assets.createLivery?.(own?.nodes??[])??{
    set:()=>'original', current:()=>'original', material:base=>base, dispose:()=>{}
  };
  function setLivery(id){
    const result=paintKit.set(id);
    // The renderer may be paused in the showroom; update without a physics tick.
    for(const node of own?.nodes??[]){
      if(node.role!=='paint')continue;
      node.m.material=paintKit.material(mat(node.role,node.detail,!!own.ghost?.(),true),node);
    }
    return result;
  }
  if(liveryId!=='original')setLivery(liveryId);
  let mounted=0,shadow=0,high=0,near=0,far=0,mirrorMeshes=0;

  function setMirrorTexture(map){
    if(map===texture)return;
    const changed=Boolean(map)!==Boolean(texture);
    texture=map;
    mirrorSurface.map=map;
    mirrorSurface.color.set(map?0xffffff:0x93abb7);
    if(changed)mirrorSurface.needsUpdate=true;
  }
  function update({wheelOwners,cockpitOwn,pillarOpacity=.25,camera=null}){
    for(const mesh of all)mesh.count=0;
    high=near=far=shadow=mounted=mirrorMeshes=0;
    const camX=camera?.position.x??own?.root.position.x??0, camZ=camera?.position.z??own?.root.position.z??0;
    for(const owner of wheelOwners){
      const car=byId.get(owner.id);
      if(!car||!car.root.visible)continue;
      const distance=Math.hypot(car.root.position.x-camX,car.root.position.z-camZ),
        farLOD=!car.own&&distance>BATCH_DIST, detail=!farLOD, phase=car.own&&cockpitOwn&&pillarOpacity<1,
        ghost=!!car.ghost?.();
      car.live.visible=detail;car.far.visible=!detail;
      mounted++;
      for(const node of car.nodes)if(node.detail===detail){
        const liveMirror=car.own&&!ghost&&texture&&MIRROR_ROLE.has(node.role);
        if(liveMirror){ node.m.material=mirrorSurface;mirrorMeshes++;continue; }
        const base=mat(node.role,car.own&&detail,ghost,!phase||node.role!=='halo');
        node.m.material=car.own&&node.role==='paint'?paintKit.material(base,node):base;
        if(node.role==='halo'&&phase&&!ghost)node.m.material.opacity=pillarOpacity;
      }
      if(ghost)continue;
      car.root.updateMatrix();
      if(distance<160)shade.setMatrixAt(shadow++,car.root.matrix);
      for(const w of WHEELS){
        const profile=PROFILES[farLOD?2:car.own?0:1][w.front?0:1],
          spin=w.front?owner.spinF?.angle:owner.spinR?.angle,
          steer=w.front?(owner.lastSteer||0):0;
        wheelE.set(0,-steer-(w.z<0?Math.PI:0),(w.z<0?1:-1)*(spin||0),'YXZ');
        wheelQ.setFromEuler(wheelE);
        baseMatrix.compose(loc.set(w.x,w.y,w.z),wheelQ,scale);
        matrix.multiplyMatrices(car.root.matrix,baseMatrix);
        for(const b of tiles.get(profile))b.setMatrixAt(b.count++,matrix);
        if(farLOD)far++;else if(car.own)high++;else near++;
      }
    }
    for(const b of all)if(b.count)b.instanceMatrix.needsUpdate=true;
    shade.count=shadow;if(shadow)shade.instanceMatrix.needsUpdate=true;
  }
  const tris=key=>assets.groups.get(key).reduce((a,p)=>a+dim(p),0);
  return {
    update,setMirrorTexture,setLivery,disposeLivery:paintKit.dispose,
    get liveryId(){return paintKit.current();},
    stats:()=>({mounted,liveryId:paintKit.current(),highWheels:high,nearWheels:near,farWheels:far,contactShadows:shadow,liveMirrors:mirrorMeshes,
      authorship:'AG04-Blender', model:assets.model??'ag04', sourceMeshTris:tris('body'), farMeshTris:tris('bodyFar'),
      frontWheelTris:tris('front'), rearWheelTris:tris('rear')}),
  };
}
