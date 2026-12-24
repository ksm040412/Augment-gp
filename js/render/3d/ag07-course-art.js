// Optional AG07 environments. These are exact original Blender scenic-only
// meshes. Track ribbons/walls/checkpoints always come from canonical buildTrack.
import * as THREE from '../../../vendor/three/three.module.js';
import {createAG04MaterialMaps} from './ag04-lighting.js';
import {installRaceSurfaces} from './ag07-race-surfaces.js';
import {installTracksideKit} from './ag07-trackside-kit.js';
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
export function installAG07CourseLandscape(course,scenery,{renderer,scene,track,meshes,ambient,sun,sea},mountDetails=null){
  if(course?.id==='harbor-ring'||!course?.palette)throw new TypeError('AG07 alternative scenery must not replace Harbor');
  const night=course.id==='lumen-city',p=course.palette;
  const [sunTint,groundTint,sunPower,fillPower,direction]=tuning[course.id];
  const previousBackground=scene.background;
  scene.background=skyTexture(p,night);
  scene.fog=new THREE.Fog(p.haze,night?125:155,night?700:course.id==='ridge-park'?1450:1150);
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
  const surfaces=installRaceSurfaces({renderer,scene,track,meshes,sea},course,scenery);
  const facilities=scenery?installTracksideKit({scene,track},course):null;
  const details=mountDetails?.({scene,track,renderer,scenery})??null;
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
  const backdrop=scene.background;
  const textureBudget=8192+surfaces.stats.textureBaseBytes+(facilities?(512*256+64*64)*4:0);
  let disposed=false;
  return {
    disposeCourseArt(){if(disposed)return;disposed=true;details?.dispose();surfaces.dispose();facilities?.dispose();
      if(scene.background===backdrop)scene.background=previousBackground;backdrop.dispose();},
    course,materials:createAG04MaterialMaps(renderer),
    stats:()=>({course:course.id,courseScenery:scenery?'ready':'fallback',triangles,draws,
      trackMeters:track.length,courseTextureBaseBytes:textureBudget,
      ...(details?{[{'aero-field':'airfield','copper-works':'works','crescent-bay':'coast','meridian-gp':'venue','lumen-city':'city','red-quarry':'quarry','salt-run':'salt','glass-gate':'glasshouse'}[course.id]??'ridge']:details.stats()}:{}),
      commonArt:{surfaces:surfaces.stats,facilities:facilities?.stats??null},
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
  // Optional local code is fetched only for an existing Aero art substrate;
  // a failed add-on can never remove the canonical route or common scenery.
  let mountDetails=null,look=null;
  if(source&&id==='aero-field'){
    try{
      const show=await import('./ag07-aero-field-show.js').catch(error=>{console.warn('AG07 air show unavailable.',error);return null;});
      const kit=await show?.loadShowModels(); // null: the previous airfield below, exactly as before
      if(kit){look={...course,palette:show.AERO_LOOK};mountDetails=context=>show.installAeroShow({...context,models:kit});}
      else{
        const airfield=await import('./ag07-aero-field-scenery.js');
        const models=await airfield.loadAeroModels(); // null: the simple models stay
        mountDetails=context=>airfield.installAeroFieldScenery({...context,models});
      }
    }
    catch(error){console.warn('AG07 airfield details unavailable; keeping the original airfield.',error);}
  }
  if(source&&id==='ridge-park'){
    try{
      const ridge=await import('./ag07-ridge-park.js');
      const models=await ridge.loadRidgeModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:ridge.RIDGE_LOOK};mountDetails=context=>ridge.installRidgePark({...context,models});}
    }
    catch(error){console.warn('AG07 mountain details unavailable; keeping the original hills.',error);}
  }
  if(source&&id==='copper-works'){
    try{
      const works=await import('./ag07-copper-works.js');
      const models=await works.loadCopperModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:works.COPPER_LOOK};mountDetails=context=>works.installCopperWorks({...context,models});}
    }
    catch(error){console.warn('AG07 factory details unavailable; keeping the original buildings.',error);}
  }
  if(source&&id==='crescent-bay'){
    try{
      const bay=await import('./ag07-crescent-bay.js');
      const models=await bay.loadCrescentModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:bay.CRESCENT_LOOK};mountDetails=context=>bay.installCrescentBay({...context,models});}
    }
    catch(error){console.warn('AG07 cliff coast details unavailable; keeping the original coast.',error);}
  }
  if(source&&id==='meridian-gp'){
    try{
      const venue=await import('./ag07-meridian-gp.js');
      const models=await venue.loadMeridianModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:venue.MERIDIAN_LOOK};mountDetails=context=>venue.installMeridianGP({...context,models});}
    }
    catch(error){console.warn('AG07 venue details unavailable; keeping the original scenery.',error);}
  }
  if(source&&id==='lumen-city'){
    try{
      const city=await import('./ag07-lumen-city.js');
      const models=await city.loadLumenModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:city.LUMEN_LOOK};mountDetails=context=>city.installLumenCity({...context,models});}
    }
    catch(error){console.warn('AG07 night city details unavailable; keeping the original buildings.',error);}
  }
  if(source&&id==='red-quarry'){
    try{
      const quarry=await import('./ag07-red-quarry.js');
      const models=await quarry.loadQuarryModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:quarry.QUARRY_LOOK};mountDetails=context=>quarry.installRedQuarry({...context,models});}
    }
    catch(error){console.warn('AG07 quarry details unavailable; keeping the original hills.',error);}
  }
  if(source&&id==='salt-run'){
    try{
      const salt=await import('./ag07-salt-run.js');
      const models=await salt.loadSaltModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:salt.SALT_LOOK};mountDetails=context=>salt.installSaltRun({...context,models});}
    }
    catch(error){console.warn('AG07 salt plain details unavailable; keeping the original scenery.',error);}
  }
  if(source&&id==='glass-gate'){
    try{
      const glass=await import('./ag07-glass-gate.js');
      const models=await glass.loadGlassModels(); // null: the previous scenery and colours stay
      if(models){look={...course,palette:glass.GLASS_LOOK};mountDetails=context=>glass.installGlassGate({...context,models});}
    }
    catch(error){console.warn('AG07 glasshouse garden unavailable; keeping the original domes.',error);}
  }
  return {
    id,title:course.en,course,ready:!!source,
    landscape(context){return installAG07CourseLandscape(look??course,source,context,mountDetails);},
  };
}
