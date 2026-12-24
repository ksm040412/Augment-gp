// Actual 8-car race, optional art only. Do not fetch AG04 cockpit GLB
// buffers when AG05 can reuse the same chassis with a different driver rig.
import { loadAG03Landscape, installAG03Landscape } from './ag03-landscape.js';
import { loadAG04Vehicles, mountAG04Vehicles } from './ag04-vehicles.js?v=helmet4';
import { installAG04Landscape } from './ag04-landscape.js';
import { applyAG04Lighting, applyAG04MaterialProfile } from './ag04-lighting.js';
import { installAG05Surface } from './ag05-surface.js';
import { installAG05Districts } from './ag05-districts.js';
import { installAG05Atmosphere } from './ag05-atmosphere.js';
import { loadAG05CockpitAssets, createAG05Cockpit, cockpitView, tcamView } from './ag05-cockpit.js';

const diag=x=>typeof x?.stats==='function'?x.stats():x?.stats??null;

// Same resident camera target and distinct AG04 UV crops; no independent
// camera or render pass. Just a subtle optical edge tint on the live glass.
function finishMirrorGlass(vehicles,roots){
  const own=roots.find(x=>x.own);
  const plates=['left','right'].map(side=>own?.root.getObjectByName(`ag04-mirror-${side}-${own.id}`)).filter(Boolean);
  const seen=new WeakSet();
  return {
    ...vehicles,
    update(frame){
      vehicles.update(frame);
      for(const {material:m} of plates){
        if(seen.has(m))continue;
        if(m.isMeshStandardMaterial){
          m.envMapIntensity=1.30;
        } else if(m.isMeshBasicMaterial&&m.map?.isRenderTargetTexture){
          const original=m.onBeforeCompile.bind(m);
          m.onBeforeCompile=shader=>{
            original(shader);
            shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
              #include <map_fragment>
              #ifdef USE_MAP
              // UV's vertical 0.22..0.78 belongs to the existing target crop.
              float glassRim = smoothstep(.69,.78,vMapUv.y);
              diffuseColor.rgb = diffuseColor.rgb * vec3(.994,1.0,1.018) + glassRim * vec3(.016,.023,.028);
              #endif
            `);
          };
          m.customProgramCacheKey=()=> 'ag05-real-rear-glass-v1';
          m.needsUpdate=true;
        } else continue;
        seen.add(m);
      }
    },
  };
}

// The near start fence is inherited geometry. Drop its hard alpha test
// in AG05 and fade its mipped coverage before the links become subpixel.
function softenStartFence(scene){
  const handled=new WeakSet();
  scene.traverse(object=>{
    const m=object.material;
    if(object.name!=='ag04-harbor-wire-fence'||!m?.map||handled.has(m))return;
    handled.add(m);
    m.alphaTest=0;
    m.depthWrite=false;
    m.transparent=true;
    m.forceSinglePass=true;
    m.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>',`#include <common>
varying float inheritedNetDepth;`)
        .replace('#include <project_vertex>',`#include <project_vertex>
inheritedNetDepth=-mvPosition.z;`);
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>',`#include <common>
varying float inheritedNetDepth;`)
        .replace('#include <map_fragment>',`#include <map_fragment>
diffuseColor.a*=1.0-smoothstep(35.,115.,inheritedNetDepth);
if(diffuseColor.a<0.028) discard;`);
    };
    m.customProgramCacheKey=()=> 'ag05-inherited-fence-coverage-v1';
    m.needsUpdate=true;
  });
}

export async function loadAG05({approvedGloves=false,loadCockpit,loadVehicles=loadAG04Vehicles,daylight=null}={}) {
  const cockpitAssets=loadCockpit??(async()=>({
    assets:await loadAG05CockpitAssets({approvedGloves}),create:createAG05Cockpit,
  }));
  let [land, car, cockpit]=await Promise.all([loadAG03Landscape(),loadVehicles(),cockpitAssets()]);
  return {
    id:'ag05',
    landscape(context) {
      const source=land;land=null;
      const original=installAG03Landscape(source,context);
      const previous=installAG04Landscape(context);
      softenStartFence(context.scene);
      const lighting=applyAG04Lighting({...context,landscape:previous});
      const surface=installAG05Surface({...context,ag04Landscape:previous});
      const districts=installAG05Districts({...context,ag04Landscape:previous});
      return {
        materials:lighting?.materials??lighting?.maps,
        shadeCasters:districts?.shadeCasters??[],
        coastPoints:districts?.coastPoints??[],
        stats:()=>({previous:diag(original)??original,harbor:diag(previous),surface:diag(surface),districts:diag(districts)}),
      };
    },
    vehicles(context) {
      const payload=car;car=null;
      return finishMirrorGlass(mountAG04Vehicles(payload,{...context,daylight,materialProfile:(material,role)=>applyAG04MaterialProfile(material,role,context.materials)}),context.roots);
    },
    cockpit(context) {
      const payload=cockpit;cockpit=null;
      return payload.create({...context,assets:payload.assets,materialMaps:context.materials,applyMaterialProfile:applyAG04MaterialProfile});
    },
    atmosphere(context) {
      return installAG05Atmosphere({...context,shadeCasters:context.landscape?.shadeCasters});
    },
    cockpitView:{...cockpitView,eye:cockpitView.eye??cockpitView.driverEye},
    tcamView,
  };
}
