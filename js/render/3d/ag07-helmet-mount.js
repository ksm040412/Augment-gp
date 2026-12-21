// Art only. The AG04 body uses +X forward, unlike the helmet's +Z.
import * as THREE from '../../../vendor/three/three.module.js';
export const AG07_HELMET_SEAT=Object.freeze({x:-.025,y:.885,z:0,heading:Math.PI/2});
export function mountAG07Helmet(object,root){
  const seat=new THREE.Group();
  seat.name='ag07-owned-driver';
  seat.position.set(AG07_HELMET_SEAT.x,AG07_HELMET_SEAT.y,AG07_HELMET_SEAT.z);
  seat.rotation.y=AG07_HELMET_SEAT.heading;
  // A dark shoulder/neck fairing joins the shell to the seat. The original
  // cockpit steering hands are still rendered by the AG07 cockpit rig.
  const geometry=new THREE.SphereGeometry(1,10,6), material=new THREE.MeshStandardMaterial({color:0x171e24,roughness:.92});
  const collar=new THREE.Mesh(geometry,material);
  collar.name='ag07-driver-collar';
  collar.scale.set(.177,.155,.115);
  collar.position.set(0,-.126,-.021);
  seat.add(collar,object);
  root.add(seat);
  return {object:seat,dispose(){seat.removeFromParent();seat.remove(object,collar);geometry.dispose();material.dispose();}};
}
