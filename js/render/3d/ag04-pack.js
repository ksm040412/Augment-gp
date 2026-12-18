// An opt-in, local, render-only experiment for the official eight-car scene.
import { loadAG03Landscape, installAG03Landscape } from './ag03-landscape.js';
import { loadAG04Vehicles, mountAG04Vehicles } from './ag04-vehicles.js';
import { loadAG04CockpitAssets, createAG04Cockpit, cockpitView } from './ag04-cockpit.js';
import { installAG04Landscape } from './ag04-landscape.js';
import { applyAG04Lighting, applyAG04MaterialProfile } from './ag04-lighting.js';

const statsOf = x => typeof x?.stats === 'function' ? x.stats() : x?.stats ?? x ?? null;

export async function loadAG04() {
  let [land, car, cockpit] = await Promise.all([loadAG03Landscape(), loadAG04Vehicles(), loadAG04CockpitAssets()]);
  return {
    id: 'ag04',
    landscape(context) {
      const source = land; land = null;
      const ag03 = installAG03Landscape(source,context);
      const harbor = installAG04Landscape(context);
      const lighting = applyAG04Lighting({...context, landscape:harbor});
      return {
        materials: lighting?.materials ?? lighting?.maps,
        stats: () => ({ previous:statsOf(ag03), harbor:statsOf(harbor), lighting:statsOf(lighting) }),
      };
    },
    vehicles(context) {
      const source = car; car = null;
      return mountAG04Vehicles(source,{...context,materialProfile:(material,role)=>applyAG04MaterialProfile(material,role,context.materials)});
    },
    cockpit(context) {
      const assets = cockpit; cockpit = null;
      return createAG04Cockpit({...context,assets,materialMaps:context.materials,applyMaterialProfile:applyAG04MaterialProfile});
    },
    cockpitView: {...cockpitView,eye:cockpitView.eye ?? cockpitView.driverEye},
  };
}
