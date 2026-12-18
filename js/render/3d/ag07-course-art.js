// Optional AG07 environments. These are exact original Blender scenic-only
// meshes. Track ribbons/walls/checkpoints always come from canonical buildTrack.
import * as THREE from '../../../vendor/three/three.module.js';
import {createAG04MaterialMaps} from './ag04-lighting.js';
import {ag07CourseFor} from '../../ui/ag07-courses.js';

const local=id=>new URL('../../../art/ag07/courses/'+id+'.glb',import.meta.url);
const tuning=Object.freeze({
 'aero-field':[0xe9f7fa,0xc6bbb0,1.85,1.26,[43,76,-23]],
 'ridge-park':[0xe3f6ff,0xc9bea0,1.64,1.21,[56,71,-30]],
 'copper-works':[0xffdec1,0xbca6a3,1.64,1.15,[62,58,-40]],
 'salt-run':[0xfff1cd,0xc5c5c9,1.50,1.20,[52,72,27]],
 'crescent-bay':[0xe6f8fb,0xbdc9a5,1.67,1.21,[54,72,-40]],
 'red-quarry':[0xffdab8,0xe5a98b,1.54,1.15,[61,63,-41]],
 'lumen-city':[0xb5cffc,0x687295,1.32,1.30,[61,49,-28]],
 'glass-gate':[0xf5fcf2,0xc0caaf,1.63,1.13,[57,67,-36]],
 'meridian-gp':[0xf1f9ff,0xa1b7b5,1.78,1.20,[44,70,-33]],
});

function skyTexture(palette,night){
  const c=document.createElement('canvas');c.width=8;c.height=256;
  const g=c.getContext('2d'),gradient=g.createLinearGradient(0,0,0,256);
  gradient.addColorStop(0,palette.sky);
  gradient.addColorStop(night ? .56 : .65,palette.sky);
  gradient.addColorStop(.98,palette.haze);
  g.fillStyle=gradient;g.fillRect(0,0,c.width,c.height);
  const tex=new THREE.CanvasTexture(c);
  tex.name='AG07 course sky '+palette.sky;
  tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}
function decorateAsphalt(mesh,renderer,night){
  const pos=mesh.geometry.attributes.position,uv=new Float32Array(pos.count*2);
  for(let j=0;j<pos.count;j++){uv[2*j]=pos.getX(j)/9.3;uv[2*j+1]=pos.getZ(j)/9.3;}
  mesh.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
  let prng=274018;
  for(let i=0;i<im.data.length;i+=4){
    prng=(Math.imul(1664525,prng)+1013904223)>>>0;
    const v=(night?224:222)+(prng>>>28)*2;
    im.data[i]=v;im.data[i+1]=v;im.data[i+2]=v;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);
  const tex=new THREE.CanvasTexture(c);
  tex.name='AG07 local tarmac aggregate';
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  mesh.material.map=tex;
  mesh.material.needsUpdate=true;
}
function recolorCurbs(markings,color){
  const attr=markings.geometry.attributes.color;
  if(!attr)return;
  const p=new THREE.Color(color);
  for(let i=0;i<attr.count;i++){
    const r=attr.getX(i),g=attr.getY(i),b=attr.getZ(i);
    // The canonical white edge and checker vertices are untouched. Only
    // red kerb vertices map to the same per-course color used by Track Test 05.
    if(r>g*1.45&&r>b*1.45&&r>.28)attr.setXYZ(i,p.r,p.g,p.b);
  }
  attr.needsUpdate=true;
}
export function installAG07CourseLandscape(course,scenery,{renderer,scene,track,meshes,ambient,sun,sea}){
  if(course?.id==='harbor-ring'||!course?.palette)throw new TypeError('AG07 alternative scenery must not replace Harbor');
  const night=course.id==='lumen-city',p=course.palette;
  const [sunTint,groundTint,sunPower,fillPower,direction]=tuning[course.id];
  scene.background=skyTexture(p,night);
  scene.fog=new THREE.Fog(p.haze,night?125:155,night?700:1150);
  renderer.toneMapping=THREE.NeutralToneMapping;
  renderer.toneMappingExposure=night?1.11:1.00;
  ambient.color.setHex(night?0xc0d4ff:0xeaf6ff);
  ambient.groundColor.setHex(groundTint);
  ambient.intensity=fillPower;
  sun.color.setHex(sunTint);sun.intensity=sunPower;sun.position.set(...direction);
  sea.material.color.set(p.sea);sea.position.y=p.floorHeight;
  meshes.asphalt.material.color.set(p.asphalt);
  meshes.grass.material.color.set(p.grass);
  meshes.wall.material.color.set(p.wall);
  decorateAsphalt(meshes.asphalt,renderer,night);
  recolorCurbs(meshes.markings,p.curbRed);
  let triangles=0,draws=0;
  if(scenery){
    scenery.name='ag07-course-scenery-'+course.id;
    scenery.traverse(o=>{
      if(!o.isMesh)return;
      triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
      draws+=Array.isArray(o.material)?o.geometry.groups.length:1;
    });
    scene.add(scenery);
  }
  const textureBudget=73728;
  return {
    course,materials:createAG04MaterialMaps(renderer),
    stats:()=>({course:course.id,courseScenery:scenery?'ready':'fallback',triangles,draws,
      trackMeters:track.length,courseTextureBaseBytes:textureBudget,
      extraFramePasses:0,lighting:night?'evening':'course daylight'}),
  };
}
export async function loadAG07CourseArt(id){
  const course=ag07CourseFor(id);
  if(!course||!tuning[id])throw new RangeError('AG07 unknown or non-alternate course '+id);
  let source=null;
  try {
    const {GLTFLoader}=await import('../../../vendor/three/loaders/GLTFLoader.js');
    source=(await new GLTFLoader().loadAsync(local(id).href)).scene;
  } catch (error) {
    console.warn('AG07 backdrop unavailable for '+id+'; canonical route is still playable.',error);
  }
  return {
    id,title:course.en,course,ready:!!source,
    landscape(context){return installAG07CourseLandscape(course,source,context);},
  };
}
