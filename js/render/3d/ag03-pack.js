// Opt-in rendering assets. This module is not imported for the classic route.
import { loadAG03Landscape, installAG03Landscape } from './ag03-landscape.js';
import { loadAG03Vehicles, mountAG03Vehicles } from './ag03-vehicles.js';
import { createAG03Cockpit } from './ag03-cockpit.js';
import { COCKPIT } from './cockpit.js';

// The kit body/halo is taller than the stock one. Match its stationary
// driver's eye and framing, but use the official interpolated heading.
const cockpitView = Object.freeze({
  eye: Object.freeze([-.125, 1.145, 0]),
  optics: Object.freeze({ ...COCKPIT, vfov: 80, maxVfov: 80, pitch: -Math.atan(.205)*180/Math.PI }),
});

export async function loadAG03() {
  let [landscape, vehicles] = await Promise.all([loadAG03Landscape(), loadAG03Vehicles()]);
  return {
    landscape: context => { const payload=landscape; landscape=null; return installAG03Landscape(payload,context); },
    vehicles: context => { const payload=vehicles; vehicles=null; return mountAG03Vehicles(payload,context); },
    cockpit: createAG03Cockpit,
    cockpitView,
  };
}
