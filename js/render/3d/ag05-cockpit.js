// AG05-F: enlarged Blender cockpit, linked sleeves and liner only in the
// experimental AG05 style. Physics, interpolation, touch and HUD stay outside.
import * as THREE from '../../../vendor/three/three.module.js';
import { COCKPIT } from './cockpit.js';
import { TCAM } from './tcam.js';

// Fixed AG05-only driver lens. Eye clearance keeps the carbon arch below
// nearby rivals while the wider view includes both side housings. Preserve
// the common near plane and 25% central post (and never animate this camera).
const OPTICS=Object.freeze({...COCKPIT,pitch:-16,vfov:71});
const EYE=Object.freeze([-.36,1.24,0]);
export const cockpitView=Object.freeze({optics:OPTICS,eye:EYE,driverEye:EYE});
// Compact, fixed view nearer the driver; no speed-conditioned zoom. Preserve
// the base 50° lens, aspect accommodation and stock near plane.
export const tcamView=Object.freeze({optics:Object.freeze({...TCAM,back:1.38,up:1.53,lookUp:-2.55})});
const DATA_DIR=new URL('../../../art/ag05/',import.meta.url);
// AG06's approved Blender gloves use the same local grip coordinates as AG05.
// The payload is just the exact interleaved wheel/cloth group, not another rig.
const GLOVE_DIR=new URL('../../../art/ag06/',import.meta.url);
const GLOVES=Object.freeze({part:'wheel',material:'cloth',offset:0,
  vertices:1892,count:10020,indexOffset:1892*44,triangles:3340});
const GLOVE_WRIST=Object.freeze([-.02100000000000002,-.10345659813168417,.24302932414629505]);

async function loadAG06Gloves(){
  if(typeof AbortController!=='function')return null;
  const abort=new AbortController();
  let timer;
  const deadline=new Promise(resolve=>{
    timer=setTimeout(()=>{resolve(null);abort.abort();},2500);
  });
  const read=async()=>{
    const response=await fetch(new URL('ag06-gloves.bin',GLOVE_DIR),{signal:abort.signal});
    if(!response.ok)return null;
    const bin=await response.arrayBuffer();
    if(bin.byteLength!==GLOVES.indexOffset+2*GLOVES.count)return null;
    // Check accidental asset corruption without requiring a secure origin/Web Crypto.
    let hash=2166136261;
    for(const byte of new Uint8Array(bin))hash=Math.imul(hash^byte,16777619);
    return (hash>>>0)===0xdf31e337 ? bin : null;
  };
  try { return await Promise.race([read(),deadline]); }
  catch { return null; }
  finally { clearTimeout(timer); }
}

const materialSets=Object.freeze({
  carbon:{roughness:.40,metalness:.22},
  solid:{roughness:.48,metalness:.20},
  rubber:{roughness:.82,metalness:.02},
  cloth:{roughness:.85,metalness:0},
});
const ATLAS=Object.freeze({w:512,h:256,face:156,digit:164,cell:50});

// Uploads the compact indexed geometry baked locally by Blender. It is not a
// temporary renderer-built approximation of the .blend source shapes.
export async function loadAG05CockpitAssets({approvedGloves=false}={}){
  const gloves=approvedGloves?loadAG06Gloves():null;
  const [desc,raw]=await Promise.all([
    fetch(new URL('ag05-cockpit.json',DATA_DIR)),
    fetch(new URL('ag05-cockpit.bin',DATA_DIR)),
  ]);
  if(!desc.ok||!raw.ok)throw new Error('AG05 cockpit assets could not be loaded');
  const [meta,bin]=await Promise.all([desc.json(),raw.arrayBuffer()]);
  if(meta.version!==1||!Array.isArray(meta.elbow)||meta.elbow.length!==3||meta.elbow.some(v=>!Number.isFinite(v))||meta.armLength<=0||meta.cuffOverlap<0||meta.format!=='ag05-cockpit-interleaved-f32-u16index'
    || !Array.isArray(meta.groups) ||meta.groups.length!==6 || bin.byteLength>2_000_000){
    throw new Error('Invalid AG05 cockpit asset metadata');
  }
  for(const group of meta.groups){
    if(!['wheel','arm','liner'].includes(group.part)||!Object.hasOwn(materialSets,group.material)
      ||group.vertices<1||group.vertices>=65536||group.count<3||group.count%3
      ||group.indexOffset!==group.offset+group.vertices*44||group.offset%4
      ||group.offset<0||group.indexOffset+group.count*2>bin.byteLength){
      throw new Error('Invalid AG05 cockpit geometry member');
    }
  }
  return Object.freeze({meta,bin,gloves:await gloves});
}
function cockpitGeometry(bin,g){
  const vs=new THREE.InterleavedBuffer(new Float32Array(bin,g.offset,g.vertices*11),11);
  const idx=new Uint16Array(bin,g.indexOffset,g.count);
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.InterleavedBufferAttribute(vs,3,0));
  mesh.setAttribute('normal',new THREE.InterleavedBufferAttribute(vs,3,3));
  mesh.setAttribute('uv',new THREE.InterleavedBufferAttribute(vs,2,6));
  mesh.setAttribute('color',new THREE.InterleavedBufferAttribute(vs,3,8));
  mesh.setIndex(new THREE.BufferAttribute(idx,1));
  mesh.computeBoundingSphere();
  return mesh;
}
// Standalone fallback grain for isolated validation if the wider AG05 material
// profile hasn't been passed. Shared profile, if given, owns these PBR maps.
function cockpitGrain(name,renderer){
  if(name==='solid')return{};
  const c=document.createElement('canvas'), size=128;
  c.width=c.height=size;
  const d=c.getContext('2d');
  if(!d)return{};
  const cells= d.createImageData(size,size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=4*(y*size+x);
    if(name==='carbon'){
      const sx=x%16,sy=y%16;
      const warp=((x>>4)+(y>>4))%4<2;
      const weave=warp?124+16*Math.sin((sx/16)*Math.PI)+2*(sy%3):105+19*Math.sin((sy/16)*Math.PI)+3*(sx%3);
      cells.data.set([weave,weave,weave,255],i);
    } else {
      const bump=127+4*(sin4(x*2.356)+sin4(y*2.356)) + (((x*13+y*9)>>>2)%7)-3;
      cells.data.set([bump,bump,bump,255],i);
    }
  }
  d.putImageData(cells,0,0);
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.anisotropy=Math.min(4,renderer?.capabilities.getMaxAnisotropy()??1);
  if(name==='carbon'){
    t.colorSpace=THREE.NoColorSpace;
    t.repeat.set(1,1);
    return{map:t};
  }
  t.repeat.set(1,1);
  return{bumpMap:t,bumpScale:name==='cloth'?.00035:.00045};
}
function sin4(x){return .65*Math.sin(x)+.35*Math.sin(3*x);}
function createMaterials(renderer,materialMaps,applyMaterialProfile){
  const out={};
  for(const [name,params] of Object.entries(materialSets)){
    const m=new THREE.MeshStandardMaterial({
      vertexColors:true,...params,...(applyMaterialProfile?{}:cockpitGrain(name,renderer)),
    });
    if(applyMaterialProfile&&name!=='solid'){
      applyMaterialProfile(m,name,materialMaps);
    }
    out[name]=m;
  }
  return out;
}
function makeAtlas(renderer){
  const c=document.createElement('canvas');c.width=ATLAS.w;c.height=ATLAS.h;
  const ctx=c.getContext('2d');
  if(!ctx)throw new Error('AG05 cockpit instrument unavailable');
  const g=ctx.createLinearGradient(0,0,0,ATLAS.face);
  g.addColorStop(0,'#123242');g.addColorStop(1,'#081621');
  ctx.fillStyle=g;ctx.fillRect(0,0,ATLAS.w,ATLAS.face);
  ctx.fillStyle='#28566a';ctx.fillRect(8,5,496,2);
  ctx.fillStyle='#00ccca';ctx.fillRect(16,17,31,5);ctx.fillRect(465,17,31,5);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#65e4d8';ctx.font='700 38px system-ui,sans-serif';
  ctx.fillText('KM/H',ATLAS.w/2,117);
  // The optical atlas carries only canonical speed. There's no fixed gear,
  // fake RPM, or synthetic shift cue behind the physical decorative bulbs.
  ctx.fillStyle='#fbfdff';ctx.font='800 82px system-ui,sans-serif';
  for(let i=0;i<10;i++)ctx.fillText(String(i),ATLAS.cell*i+ATLAS.cell/2,ATLAS.digit+43);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  t.anisotropy=Math.min(4,renderer?.capabilities.getMaxAnisotropy()??1);
  return t;
}
function makeScreen(spec,renderer){
  const g=new THREE.BufferGeometry();
  const p=new Float32Array(5*12),t=new Float32Array(5*8),idx=new Uint16Array(5*6);
  const pa=new THREE.BufferAttribute(p,3).setUsage(THREE.DynamicDrawUsage);
  const ta=new THREE.BufferAttribute(t,2).setUsage(THREE.DynamicDrawUsage);
  for(let i=0;i<5;i++){const j=i*4;idx.set([j,j+1,j+2,j,j+2,j+3],i*6);}
  g.setAttribute('position',pa);g.setAttribute('uv',ta);g.setIndex(new THREE.BufferAttribute(idx,1));
  const quad=(k,f,b,u,l,r,u0,u1,v0,v1)=>{
    p.set([f,b,l,f,b,r,f,u,r,f,u,l],k*12);
    t.set([u0,v0,u1,v0,u1,v1,u0,v1],k*8);
  };
  const f=spec.forward, y=spec.up, w=spec.width, h=spec.height;
  quad(0,f,y-h/2,y+h/2,-w/2,w/2,1/ATLAS.w,1-1/ATLAS.w,1-(ATLAS.face-1)/ATLAS.h,1-1/ATLAS.h);
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3(f,y,0),Math.hypot(w,h)*.55);
  const face=new THREE.Mesh(g,new THREE.MeshBasicMaterial({
    map:makeAtlas(renderer),toneMapped:false,alphaTest:.16,depthWrite:true,
  }));
  face.name='AG05 driver instrument — genuine km/h';
  return {
    face,
    setSpeed(kmh){
      const s=String(kmh),dy=h*.645,dw=w*(s.length>3?.226:.256),cy=y+h*.147;
      for(let i=0;i<s.length;i++){
        const d=Number(s[i]),r=(i-.5*s.length)*dw;
        quad(i+1,f-.0008,cy-dy/2,cy+dy/2,r,r+dw,
          (d*ATLAS.cell+1)/ATLAS.w,((d+1)*ATLAS.cell-1)/ATLAS.w,
          1-(ATLAS.h-1)/ATLAS.h,1-(ATLAS.digit+1)/ATLAS.h);
      }
      g.setDrawRange(0,(s.length+1)*6);
      pa.needsUpdate=ta.needsUpdate=true;
    },
  };
}

// Deform only 333 source sleeve vertices per side, and only on a real visual
// steering change. A shared rest buffer+UVs remains immutable. The shoulder
// anchors never move, and the authored firing suit overlaps the glove cuff by
// 21 mm in the steering tangent rather than relying on an edge-to-edge seam.
function makeSleeve(armGeometry,material,side,meta) {
  const geo=armGeometry.clone(),position=armGeometry.attributes.position,normal=armGeometry.attributes.normal;
  const p=new THREE.BufferAttribute(new Float32Array(position.count*3),3).setUsage(THREE.DynamicDrawUsage);
  const n=new THREE.BufferAttribute(new Float32Array(normal.count*3),3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position',p);geo.setAttribute('normal',n);
  const arm=new THREE.Mesh(geo,material);
  // Vertices are car-local and their two endpoint frames change with steering.
  // A bespoke dynamic bounds pass would cost more than culling these two draws.
  arm.frustumCulled=false;arm.visible=false;
  arm.name=side<0?'AG05 articulated continuous left sleeve':'AG05 articulated continuous right sleeve';
  const elbow=new THREE.Vector3(meta.elbow[0],meta.elbow[1],side*meta.elbow[2]);
  const wrist=new THREE.Vector3(meta.wrist[0],meta.wrist[1],side*meta.wrist[2]);
  const end=new THREE.Vector3(),chord=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0),frame=new THREE.Quaternion();
  const tvec=new THREE.Vector3(),point=new THREE.Vector3(),gradient=new THREE.Vector3();
  const bend=new THREE.Vector3(-.008,-.038,side*.021);
  // Cache the sleeve shape coefficients; no object allocation in each update.
  const age=new Float32Array(position.count),sine=new Float32Array(position.count),cosine=new Float32Array(position.count);
  for(let i=0;i<position.count;i++){
    const t=Math.max(0,Math.min(1,position.getY(i)/meta.armLength));
    age[i]=t;sine[i]=Math.sin(Math.PI*t);cosine[i]=Math.PI*Math.cos(Math.PI*t);
  }
  function pose(wheels,tilt) {
    end.copy(wrist).applyQuaternion(wheels.quaternion).applyQuaternion(tilt.quaternion).add(tilt.position);
    chord.subVectors(end,elbow);
    const length=chord.length();
    if(length<1e-6)return;
    chord.multiplyScalar((length+meta.cuffOverlap)/length);
    for(let i=0;i<position.count;i++){
      gradient.copy(chord).addScaledVector(bend,cosine[i]).normalize();
      frame.setFromUnitVectors(axis,gradient);
      point.set(position.getX(i),0,position.getZ(i)).applyQuaternion(frame)
        .add(elbow).addScaledVector(chord,age[i]).addScaledVector(bend,sine[i]);
      tvec.set(normal.getX(i),normal.getY(i),normal.getZ(i)).applyQuaternion(frame).normalize();
      p.setXYZ(i,point.x,point.y,point.z);n.setXYZ(i,tvec.x,tvec.y,tvec.z);
    }
    p.needsUpdate=n.needsUpdate=true;
  }
  return {arm,pose};
}

export function createAG05Cockpit({root,renderer,assets,materialMaps,applyMaterialProfile}){
  const {meta,bin,gloves}=assets;
  const tilt=new THREE.Group(),steering=new THREE.Group(),interior=new THREE.Group();
  tilt.name='AG05 driver — vehicle-local fixed steering axis';
  interior.name='AG05 cockpit-only carbon and suit insert';
  tilt.position.set(meta.mount.forward,meta.mount.up,0);
  tilt.rotation.z=THREE.MathUtils.degToRad(meta.mount.tiltDegrees);
  tilt.add(steering);root.add(tilt,interior);
  steering.name='AG05 Blender wheel and grip-linked hands';
  tilt.visible=false;interior.visible=false;
  const materials=createMaterials(renderer,materialMaps,applyMaterialProfile);
  let armGeo,triangles=meta.stats.visibleTriangles;
  for(const g of meta.groups){
    const replace=gloves&&g.part==='wheel'&&g.material==='cloth';
    const geo=replace?cockpitGeometry(gloves,GLOVES):cockpitGeometry(bin,g);
    if(replace)triangles+=GLOVES.triangles-g.triangles;
    if(g.part==='arm'){armGeo=geo;continue;}
    const m=new THREE.Mesh(geo,materials[g.material]);
    m.name='AG05 Blender '+g.part+' '+g.material;
    (g.part==='liner' ? interior : steering).add(m);
  }
  if(!armGeo)throw new Error('AG05 cockpit missing authored sleeve');
  const sleevePose=gloves?{...meta,wrist:GLOVE_WRIST}:meta;
  const arms=[-1,1].map(side=>makeSleeve(armGeo,materials.cloth,side,sleevePose));
  for(const a of arms){a.arm.visible=true;interior.add(a.arm);}
  const screen=makeScreen(meta.screen,renderer);
  steering.add(screen.face);
  let kmh=-1,shown=false,angle=Number.NaN;
  return{
    update({visible,steerAngle=0,speed=0}){
      if(shown!==!!visible){
        shown=!!visible;tilt.visible=interior.visible=shown;
      }
      if(!shown)return;
      const input=Number.isFinite(steerAngle)?steerAngle:0;
      if(input!==angle){
        angle=input;steering.rotation.x=input;
        for(const a of arms)a.pose(steering,tilt);
      }
      const value=Number.isFinite(speed)?Math.max(0,Math.min(9999,Math.round(Math.abs(speed)*3.6))):0;
      if(value!==kmh){kmh=value;screen.setSpeed(value);}
    },
    get speedKmh(){return kmh;},
    stats(){return {visible:shown,angle:Number.isFinite(angle)?angle:0,kmh,
      triangles,draws:steering.children.length+interior.children.length};},
  };
}
