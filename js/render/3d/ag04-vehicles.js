// AG04 Blender-authored vehicle renderer. The game still supplies every
// chassis/axle pose; this module never reads or mutates simulation sessions.
import * as T from '../../../vendor/three/three.module.js';
import { GHOST_LOOK } from './car-livery.js';
import { MIRROR } from './rear-mirror.js';

const DIR = new URL('../../../art/ag04/', import.meta.url);
const PAINT = new Set(['main','secondary','wing','ink','dark','light']);
const RUBBER = new Set(['rubber','tireBand','tireText','tireWear','tireScrub']);
const CARBON = new Set(['carbon','halo','weave']);
const MIRROR_ROLE = new Set(['mirror-left','mirror-right']);
const PROFILES = [
  ['front','rear'],['frontNear','rearNear'],['frontFar','rearFar'],['frontClose','rearClose'],
];
const BATCH_DIST = 115, BATCH_SLACK = 3;
// The two rivals right ahead get the full rear end (race car only, 제안). A car
// keeps its place until another is clearly nearer, so models never swap back and forth.
export const CLOSE_CARS=Object.freeze({count:2,enter:36,leave:42,ahead:-3,behind:-7,edge:5});
export function pickCloseCars(cars,held,limit=CLOSE_CARS){
  return cars.filter(c=>held.has(c.id)?c.distance<limit.leave&&c.forward>limit.behind:c.distance<limit.enter&&c.forward>limit.ahead)
    .map(c=>[c.distance-(held.has(c.id)?limit.edge:0),c.id]).sort((a,b)=>a[0]-b[0]).slice(0,limit.count).map(c=>c[1]);
}
// The rear view is 240x80 pixels: from this far behind a car gets the distant wheels
// there (제안). Its body stays the same one: the distant body has no accent paint on
// the nose and front wing, and that shows. The main view is not affected.
export const REAR_CARS=Object.freeze({simple:14,slack:1});
const REAR_WIDTH=Math.tan(MIRROR.vfov*Math.PI/360)*MIRROR.width/MIRROR.height, WHEEL_REACH=.6;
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
  const required=['body','bodyFar',...PROFILES.slice(0,3).flat(),...def.teams.flatMap((_,i)=>['team'+i,'teamFar'+i])];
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
// Turning wheels: sidewall letters melt into the rubber and the spokes are covered
// by their averaged disc, so nothing on a fast wheel can flicker or run backwards.
const WHEEL_PART={tireText:1,spinDisc:2};
const SPIN_VERTEX=`#include <begin_vertex>
  #ifdef USE_INSTANCING
    vAgSpin=vec2(agPart,agSpin); if(agPart>1.5&&agSpin<.01)transformed*=0.;
  #else
    vAgSpin=vec2(0.);
  #endif`;
// three.js defines USE_INSTANCING for the vertex stage only, so no #ifdef here.
const SPIN_FRAGMENT=`#include <color_fragment>
    if(vAgSpin.x>1.5){ if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>vAgSpin.y)discard; }
    else if(vAgSpin.x>.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.0125),vAgSpin.y*.94);`;
const REFLECT={paint:.65,carbon:.85,body:.95,rubber:.22};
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
  if(hd&&list.some(p=>WHEEL_PART[p.role])){
    const part=new Uint8Array(count);
    for(const tag of tags)part.fill(WHEEL_PART[tag.role]??0,tag.start,tag.start+tag.count);
    geo.setAttribute('agPart',new T.BufferAttribute(part,1));
  }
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
// Colours, directions and finish values are stored as 16-bit fractions (finer than the
// 8-bit picture), so merging does not cost more graphics memory than separate panels.
function compact(geo,keys){
  for(const key of keys){
    const {array,count,itemSize}=geo.getAttribute(key),top=key==='normal'?32767:65535,out=new (key==='normal'?Int16Array:Uint16Array)(count*4);
    for(let i=0;i<count;i++)for(let k=0;k<itemSize;k++)out[i*4+k]=Math.round(array[i*itemSize+k]*top);
    geo.setAttribute(key,new T.InterleavedBufferAttribute(new T.InterleavedBuffer(out,4),itemSize,0,true));   // 8 bytes, still 3 numbers
  }
  return geo;
}
// Rivals only: everything that already shares one material becomes one mesh. The
// team graphics stay after the body panels, the order they were drawn in before.
const MERGED={halo:'carbon','mirror-right':'mirror-left'};
function tint(assets,group,team){
  const geo=new T.BufferGeometry();
  for(const key of ['position','normal','uv','ag04RM','agPart'])if(group.geo.getAttribute(key))geo.setAttribute(key,group.geo.getAttribute(key));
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
      shader.vertexShader=shader.vertexShader.replace('attribute vec2 ag04RM; varying vec2 vAG04RM;','attribute vec3 ag04RM; varying vec3 vAG04RM;')
        .replace('#include <begin_vertex>',SPIN_VERTEX);
      const spin='\nvarying vec2 vAgSpin;\n';
      shader.vertexShader='#ifdef USE_INSTANCING\nattribute float agPart; attribute float agSpin;\n#endif'+spin+shader.vertexShader;
      shader.fragmentShader=spin+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('varying vec2 vAG04RM;','varying vec3 vAG04RM;')
        .replace('#include <aomap_fragment>',BAKED_SHADE).replace('#include <color_fragment>',SPIN_FRAGMENT);
    };
  }
  m.customProgramCacheKey=()=>`AG04-face-pbr-${hd?3:1}-${role}-${inherited}`;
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

export function mountAG04Vehicles(assets,{scene, roots, mirrorLayer=1, materialProfile=null, liveryId='original', daylight=null}){
  const common=new Map(),shapes=new Map(),tiles=new Map();
  const hd=assets.model==='race-car',sky=hd?daylight?.()??null:null;
  // use: a material that alternates between two kinds of draw (body/turning wheel, main/rear
  // view) makes three.js look its program up again every time, so each kind keeps its own copy.
  const mat=(role,high=true,ghost=false,solid=true,use='')=>{
    const key=[role,high,ghost,solid,use].join(':');
    if(!common.has(key)){
      if(MIRROR_ROLE.has(role)){
        common.set(key,new T.MeshStandardMaterial({color:0x4b6170,roughness:.32,metalness:.43,side:T.DoubleSide,depthWrite:!ghost,transparent:ghost,opacity:ghost ? .4 : 1}));
      }else{
        const opacity=ghost?GHOST_LOOK.opacity:solid?1:.25;
        const m=physical(role,ghost||!solid,opacity,high?materialProfile:null,hd);
        if(sky){m.envMap=sky;m.envMapIntensity=REFLECT[role==='halo'?'carbon':role]??.8;}
        common.set(key,m);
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
  const packed=(body,sign,team)=>{
    const key='merged:'+body,rows=(name,want)=>assets.groups.get(name).filter(p=>{const role=modelRole(p.role,false);return (role==='paint')===want;});
    if(!shapes.has(key)){
      const bins=new Map();
      for(const p of rows(body,false)){const own=modelRole(p.role,false),role=MERGED[own]??own;if(!bins.has(role))bins.set(role,[]);bins.get(role).push(p);}
      shapes.set(key,new Map([...bins].map(([role,ps])=>{const part=appendGeometry(assets,ps);compact(part.geo,['normal','ag04RM']);return [role,part];})));
    }
    const coat=appendGeometry(assets,[...rows(body,true),...rows(sign,true)]);compact(coat.geo,['normal','ag04RM']);
    return [...shapes.get(key),['paint',coat]].map(([role,geo])=>[role,compact(tint(assets,geo,team),['color']),geo.tags,false]);
  };
  const nameIsOverlay=shape=>shape.startsWith('team');
  const aligned=(shape,team)=>[...template(shape)].map(([role,geo])=>[role,tint(assets,geo,team),geo.tags,nameIsOverlay(shape)]);
  const cars=roots.map((r,i)=>{
    const team=Number(r.id.slice(4));
    if(!Number.isInteger(team)||team<0||team>7)throw new Error('AG04 invalid mounted car ID');
    const live=new T.Group(),far=new T.Group(),close=!r.own&&assets.groups.has('bodyClose')?new T.Group():null,
      rear=r.own?null:new T.Group(),merge=!r.own&&!r.skin;
    live.name='ag04-car-'+r.id;far.name='ag04-far-car-'+r.id;if(close)close.name='ag04-close-car-'+r.id;if(rear)rear.name='ag04-rear-view-car-'+r.id;
    const nodes=[],shapesOf={live:[!r.own&&assets.groups.has('bodyNear')?'bodyNear':'body','team'],far:['bodyFar','teamFar'],close:['bodyClose','teamClose']};
    for(const [group,lod] of [[live,'live'],[far,'far'],[close,'close']]){
      if(!group)continue;
      const detail=lod!=='far',fine=r.own?detail:lod==='close';
      // skin(온라인 상대): 팀 색 대신 AG 원형 색에서 시작해 그 사람의 스킨을 입힌다. 싱글은 쓰지 않는다.
      const coat=r.skin?0:team,sign=shapesOf[lod][1]+(r.skin&&lod!=='close'?0:team);
      for(const [role,geometry,tags,overlay] of merge?packed(shapesOf[lod][0],sign,coat):[...aligned(shapesOf[lod][0],coat),...aligned(sign,coat)]){
        const m=new T.Mesh(geometry,mat(role,fine));
        m.name=`ag04-${role}-${r.id}${lod==='live'?'':'-'+lod}`;
        if(role==='halo')m.renderOrder=10;
        group.add(m);nodes.push({role,m,detail,lod,fine,tags,overlay,use:''});
        if(rear&&lod==='live'){                 // the same body and paint, for the rear view only
          const back=new T.Mesh(geometry,mat(role,fine,false,true,'rear'));back.name=`ag04-${role}-${r.id}-rear`;back.layers.set(mirrorLayer);
          rear.add(back);nodes.push({role,m:back,detail,lod:'rear',fine,tags,overlay,use:'rear'});
        }
      }
    }
    r.root.add(live,far);far.visible=false;
    if(close){r.root.add(close);close.visible=false;}
    if(rear){r.root.add(rear);rear.visible=false;}
    return {...r,live,far,close,rear,rearView:'none',nodes,lod:'live',spin:[0,0],kit:r.skin?assets.createLivery?.(nodes.filter(n=>n.lod!=='rear'))??null:null};
  });
  const byId=new Map(cars.map(c=>[c.id,c]));
  const buildWheel=(name,fine)=>aligned(name,0).map(([role,g])=>{
    if(hd){
      g.setAttribute('agSpin',new T.InstancedBufferAttribute(new Float32Array(cars.length*2),1).setUsage(T.DynamicDrawUsage));
      if(!g.getAttribute('agPart'))g.setAttribute('agPart',new T.BufferAttribute(new Uint8Array(g.getAttribute('position').count),1));
    }
    const b=bindBatch(scene,g,mat(role,fine,false,true,'wheel'),cars.length*2,'ag04-'+name+'-'+role,0);b.visible=false;return b;
  });
  const rearTiles=new Map();
  const buildRearWheel=name=>tiles.get(name).map(b=>{
    const g=new T.BufferGeometry(),role=b.name.slice(('ag04-'+name+'-').length);
    for(const [key,a] of Object.entries(b.geometry.attributes))g.setAttribute(key,key==='agSpin'?new T.InstancedBufferAttribute(new Float32Array(cars.length*2),1).setUsage(T.DynamicDrawUsage):a);
    g.setIndex(b.geometry.index);g.boundingSphere=b.geometry.boundingSphere;
    const m=bindBatch(scene,g,mat(role,false,false,true,'rear-wheel'),cars.length*2,b.name+'-rear',0);
    m.layers.set(mirrorLayer);m.visible=false;return m;
  });
  for(const [i,row] of PROFILES.entries()){
    for(const name of row)if(assets.groups.has(name))tiles.set(name,buildWheel(name,i===0||i===3));
  }
  if(cars.some(c=>!c.own))for(const name of [...PROFILES[1],...PROFILES[2]])rearTiles.set(name,buildRearWheel(name));
  const held=new Set(),ahead=new T.Vector3(1,0,0);
  const all=[...tiles.values(),...rearTiles.values()].flat();
  const frustum=new T.Frustum(),clip=new T.Matrix4(),ball=new T.Sphere(new T.Vector3(),WHEEL_REACH),way=new T.Vector3();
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
      node.m.material=paintKit.material(mat(node.role,node.fine,!!own.ghost?.(),true),node);
    }
    return result;
  }
  if(liveryId!=='original')setLivery(liveryId);
  let mounted=0,shadow=0,high=0,near=0,far=0,mirrorMeshes=0,drawnWheels=0,rearWheels=0;
  const place=(b,spin)=>{if(hd)b.geometry.getAttribute('agSpin').setX(b.count,spin);b.setMatrixAt(b.count++,matrix);};
  const seen=()=>{ball.center.setFromMatrixPosition(matrix);return frustum.intersectsSphere(ball);};

  function setMirrorTexture(map){
    if(map===texture)return;
    const changed=Boolean(map)!==Boolean(texture);
    texture=map;
    mirrorSurface.map=map;
    mirrorSurface.color.set(map?0xffffff:0x93abb7);
    if(changed)mirrorSurface.needsUpdate=true;
  }
  // How the rear view shows a car: none (cannot be in the picture), near, or from
  // REAR_CARS.simple metres behind simple (distant wheels, its own body materials).
  function rearView(car){
    if(!own?.root.visible)return 'none';
    way.set(1,0,0).applyQuaternion(own.root.quaternion);
    const dx=car.root.position.x-own.root.position.x,dz=car.root.position.z-own.root.position.z,
      behind=-(dx*way.x+dz*way.z)-MIRROR.back,side=Math.abs(dz*way.x-dx*way.z);
    if(behind<-3||behind>MIRROR.far+3||side>(behind+3)*REAR_WIDTH+3)return 'none';
    if(car.lod==='far')return 'near';            // the main view already uses the distant model
    return behind>REAR_CARS.simple+(car.rearView==='simple'?-REAR_CARS.slack:REAR_CARS.slack)?'simple':'near';
  }
  // cull: the camera already stands where this frame is drawn from, so wheels outside its picture are left out.
  function update({wheelOwners,cockpitOwn,pillarOpacity=.25,camera=null,cull=false}){
    for(const mesh of all)mesh.count=0;
    high=near=far=shadow=mounted=mirrorMeshes=drawnWheels=rearWheels=0;
    const crop=cull&&!!camera;
    if(crop){camera.updateMatrixWorld();frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));}
    const camX=camera?.position.x??own?.root.position.x??0, camZ=camera?.position.z??own?.root.position.z??0;
    if(hd){
      if(camera)camera.getWorldDirection(ahead);else if(own)ahead.set(1,0,0).applyQuaternion(own.root.quaternion);
      const near=cars.filter(c=>c.close&&c.root.visible&&!c.ghost?.()).map(c=>{const dx=c.root.position.x-camX,dz=c.root.position.z-camZ;
        return {id:c.id,distance:Math.hypot(dx,dz),forward:(dx*ahead.x+dz*ahead.z)/(Math.hypot(ahead.x,ahead.z)||1)};});
      const next=pickCloseCars(near,held);held.clear();for(const id of next)held.add(id);
    }
    for(const owner of wheelOwners){
      const car=byId.get(owner.id);
      if(!car||!car.root.visible)continue;
      const distance=Math.hypot(car.root.position.x-camX,car.root.position.z-camZ),
        farLOD=!car.own&&distance>BATCH_DIST+(car.lod==='far'?-BATCH_SLACK:BATCH_SLACK), detail=!farLOD, lod=farLOD?'far':held.has(car.id)?'close':'live', phase=car.own&&cockpitOwn&&pillarOpacity<1,
        ghost=!!car.ghost?.();
      car.lod=lod;car.live.visible=lod==='live';car.far.visible=farLOD;if(car.close)car.close.visible=lod==='close';
      const rear=car.rear?rearView(car):'none';
      if(rear!==car.rearView){
        car.rearView=rear;car.rear.visible=rear==='simple';
        for(const node of car.nodes)if(node.lod!=='rear')node.m.layers[rear==='near'?'enable':'disable'](mirrorLayer);
      }
      for(const [k,s] of [owner.spinF,owner.spinR].entries())car.spin[k]=Math.max(0,Math.min(1,car.spin[k]+(s?.blur?.14:-.14)));
      mounted++;
      for(const node of car.nodes)if(node.lod===lod||(node.lod==='rear'&&rear==='simple')){
        const liveMirror=car.own&&!ghost&&texture&&MIRROR_ROLE.has(node.role);
        if(liveMirror){ node.m.material=mirrorSurface;mirrorMeshes++;continue; }
        const base=mat(node.role,node.fine,ghost,!phase||node.role!=='halo',node.use);
        node.m.material=car.own&&node.role==='paint'?paintKit.material(base,node):car.kit&&node.role==='paint'?car.kit.material(base,node):base;
        if(node.role==='halo'&&phase&&!ghost)node.m.material.opacity=pillarOpacity;
      }
      if(ghost)continue;
      car.root.updateMatrix();
      if(distance<160)shade.setMatrixAt(shadow++,car.root.matrix);
      for(const w of WHEELS){
        const profile=PROFILES[farLOD?2:car.own?0:lod==='close'?3:1][w.front?0:1],
          spin=w.front?owner.spinF?.angle:owner.spinR?.angle,
          steer=w.front?(owner.lastSteer||0):0;
        wheelE.set(0,-steer-(w.z<0?Math.PI:0),(w.z<0?1:-1)*(spin||0),'YXZ');
        wheelQ.setFromEuler(wheelE);
        baseMatrix.compose(loc.set(w.x,w.y,w.z),wheelQ,scale);
        matrix.multiplyMatrices(car.root.matrix,baseMatrix);
        const melt=car.spin[w.front?0:1];
        if(!crop||seen()){drawnWheels++;for(const b of tiles.get(profile))place(b,melt);}
        if(rear!=='none'){rearWheels++;for(const b of rearTiles.get(PROFILES[farLOD||rear==='simple'?2:1][w.front?0:1]))place(b,melt);}
        if(farLOD)far++;else if(car.own)high++;else near++;
      }
    }
    for(const b of all)if((b.visible=b.count>0)){b.instanceMatrix.needsUpdate=true;if(hd)b.geometry.getAttribute('agSpin').needsUpdate=true;}
    shade.count=shadow;if(shadow)shade.instanceMatrix.needsUpdate=true;
  }
  // The finishes a race only needs later (a recovering or finished car, the other
  // camera). Building their programs then would stop one frame for a long time.
  // finish: a course that adds its own light to car materials applies it here too.
  function warm({renderer,camera,rear=false,extra=[],finish=null}){
    const group=new T.Group(),done=new Set(),add=(geometry,material)=>{if(!done.has(material)){done.add(material);finish?.(material);group.add(new T.Mesh(geometry,material));}};
    for(const car of cars)for(const node of car.nodes){
      if(rear?car.own:node.lod==='rear')continue;
      const base=mat(node.role,node.fine,true,true,node.use);
      add(node.m.geometry,car.own&&node.role==='paint'?paintKit.material(base,node):car.kit&&node.role==='paint'?car.kit.material(base,node):base);
      if(car.own&&node.role==='halo')add(node.m.geometry,mat('halo',node.fine,false,true,node.use));
    }
    renderer.compile(group,camera,scene);
    for(const o of extra)renderer.compile(o,camera,scene);
  }
  const tris=key=>assets.groups.get(key).reduce((a,p)=>a+dim(p),0);
  return {
    update,warm,setMirrorTexture,setLivery,
    // 온라인 상대의 스킨. 다음 그림부터 바뀐다. 상대가 늦게 들어와도 3D를 다시 열지 않는다.
    setRivalLivery:(id,liveryId)=>byId.get(id)?.kit?.set(liveryId)??null,
    disposeLivery(){paintKit.dispose();for(const c of cars)c.kit?.dispose();},
    get liveryId(){return paintKit.current();},
    stats:()=>({mounted,liveryId:paintKit.current(),highWheels:high,nearWheels:near,farWheels:far,closeCars:held.size,drawnWheels,rearWheels,contactShadows:shadow,liveMirrors:mirrorMeshes,
      authorship:'AG04-Blender', model:assets.model??'ag04', sourceMeshTris:tris('body'), farMeshTris:tris('bodyFar'),
      frontWheelTris:tris('front'), rearWheelTris:tris('rear')}),
  };
}
