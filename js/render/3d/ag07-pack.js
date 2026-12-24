// AG07 presentation: compose the existing AG05 Harbor renderer or the
// proven alternative scenery with the same AG04 bodies/AG05 driver optics.
import { loadAG05 } from './ag05-pack.js?v=helmet4';
import { mountAG04Vehicles } from './ag04-vehicles.js?v=helmet4';
import { loadRaceCar, carDaylight } from './ag07-race-car.js';
import { applyAG04MaterialProfile } from './ag04-lighting.js';
import { loadAG05CockpitAssets, createAG05Cockpit, cockpitView, tcamView } from './ag05-cockpit.js';

// The Blender car and its driver view were shaped together, so they arrive
// together: if either is missing, both stay with the previous models.
function carSet(){
  let view=null;
  const cars=loadRaceCar({partner:get=>view=import('./ag07-cockpit.js').then(m=>m.loadRaceCockpitAssets(get).then(assets=>({assets,create:m.createAG07Cockpit})))
    .catch(error=>{console.warn('Blender cockpit unavailable; keeping the previous car and cockpit.',error);return null;})});
  return {vehicles:()=>cars,cockpit:async()=>(await cars).model==='race-car'?view:loadCockpit()};
}
async function loadCockpit(){
  try{
    const {loadAG07CockpitAssets,createAG07Cockpit}=await import('./ag07-cockpit.js');
    return {assets:await loadAG07CockpitAssets(),create:createAG07Cockpit};
  }catch(error){
    console.warn('AG07 cockpit unavailable; keeping the working AG05 rig.',error);
    return {assets:await loadAG05CockpitAssets({approvedGloves:true}),create:createAG05Cockpit};
  }
}

// These local decorative packages never choose the route, replace its
// track geometry or load in any other course. Optional failures keep the
// original art and all of the physical race intact.
async function loadDistrict(trackId){
  try{
    if(trackId==='glass-gate'){
      const {loadAG07GlassDistrict}=await import('./ag07-glass-district.js');
      const x=await loadAG07GlassDistrict();
      return x.ready?context=>x.install(context)?.stats?.():null;
    }
    if(trackId==='lumen-city'){
      const {loadAG07LumenDistrict,installAG07LumenDistrict}=await import('./ag07-lumen-district.js');
      const x=await loadAG07LumenDistrict();
      return x?context=>installAG07LumenDistrict(x,context):null;
    }
  }catch(error){console.warn('Optional AG07 district unavailable for '+trackId,error);}
  return null;
}

// Harbor Ring's Blender scenery. Everything is built before the previous scenery
// leaves, so any failure keeps the picture that was already there.
async function loadHarborTown(){
  try{
    const {loadHarborModels,installHarborRing,retirePreviousScenery,calmSea}=await import('./ag07-harbor-ring.js');
    const models=await loadHarborModels();if(!models)return null;
    let ready=false;
    const install=context=>{
      try{const x=installHarborRing({...context,models});retirePreviousScenery(context.scene);ready=true;return x;}
      catch(error){console.warn('AG07 Harbor Ring scenery could not be mounted; keeping the previous one.',error);return null;}
    };
    return Object.assign(install,{settle:context=>{if(ready)calmSea(context.sea);}});
  }catch(error){console.warn('AG07 Harbor Ring scenery unavailable; keeping the previous one.',error);return null;}
}

async function loadDriverAppearance(){
  try {
    const [{createAG07Helmet},{mountAG07Helmet}]=await Promise.all([
      import('./ag07-helmet.js?v=helmet4'),import('./ag07-helmet-mount.js?v=helmet4')]);
    return (root,id)=>{
      let helmet;
      try{helmet=createAG07Helmet({id,detail:'race'});}
      catch(error){
        if(id==='helmet-original')throw error;
        helmet=createAG07Helmet({id:'helmet-original',detail:'race'});
      }
      try{return {helmet,mount:mountAG07Helmet(helmet.object,root)};}
      catch(error){helmet.dispose();throw error;}
    };
  }catch(error){console.warn('Optional AG07 driver model unavailable.',error);return null;}
}
export async function loadAG07Pack(trackId) {
  const cars=carSet();
  if (trackId==='harbor-ring') {
    const [harbor, boards, mountDriverHelmet, town] = await Promise.all([
      loadAG05({loadCockpit:cars.cockpit,loadVehicles:cars.vehicles,daylight:()=>carDaylight(trackId)}), import('./ag07-distance-boards.js').catch(()=>null),loadDriverAppearance(),loadHarborTown(),
    ]);
    return {
      ...harbor,id:'ag07',sceneryReady:true,mountDriverHelmet,
      landscape(context) {
        const data=harbor.landscape(context),scenery=town?.(context)??null;
        let marks=null;
        try{marks=boards?.installAG07DistanceBoards({...context,trackId});}
        catch(error){console.warn('Optional AG07 Harbor distance boards unavailable.',error);}
        return {...data,...(scenery&&{shadeCasters:scenery.shadeCasters,coastPoints:scenery.coastPoints}),
          stats:()=>({...data.stats(),brakingDistance:marks?.stats??null,...(scenery&&{harborRing:scenery.stats()})})};
      },
      atmosphere(context) {
        const air=harbor.atmosphere(context);
        town?.settle(context);
        return air;
      },
    };
  }
  let [course, vehicles, cockpit, boards, district, mountDriverHelmet]=await Promise.all([
    // Harbor returned above: do not download the optional nine-course surfaces,
    // props or survey table for the original Harbor renderer.
    import('./ag07-course-art.js').then(({loadAG07CourseArt})=>loadAG07CourseArt(trackId)),
    cars.vehicles(),cars.cockpit(),
    import('./ag07-distance-boards.js').catch(()=>null),loadDistrict(trackId),loadDriverAppearance(),
  ]);
  return {
    id:'ag07',sceneryReady:course.ready,mountDriverHelmet,
    filterBrakeBoards(legacy){return boards?boards.ag07LegacyDistanceBoards(trackId,legacy):legacy;},
    landscape(context){
      const data=course.landscape(context);
      const marks=boards?.installAG07DistanceBoards({...context,trackId});
      let ornament=null;
      try{ornament=context.scene.getObjectByName('ag07-glass-gate')?null:district?.(context)??null;} // the new garden replaces the old domes
      catch(error){console.warn('Optional AG07 district could not be mounted for '+trackId,error);}
      return {...data,stats:()=>({...data.stats(),brakingDistance:marks?.stats??null,
        ...(ornament?{privateDistrict:ornament}:{})})};
    },
    vehicles(context) {
      const source=vehicles;vehicles=null;
      return mountAG04Vehicles(source,{...context,daylight:()=>carDaylight(trackId),materialProfile:(material,role)=>
        applyAG04MaterialProfile(material,role,context.materials)});
    },
    cockpit(context) {
      const source=cockpit;cockpit=null;
      return source.create({...context,assets:source.assets,materialMaps:context.materials,applyMaterialProfile:applyAG04MaterialProfile});
    },
    cockpitView:{...cockpitView,eye:cockpitView.eye??cockpitView.driverEye},
    tcamView,
  };
}
