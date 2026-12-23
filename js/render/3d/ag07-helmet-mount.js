// Art only. The AG04 body uses +X forward, unlike the helmet's +Z.
import * as THREE from '../../../vendor/three/three.module.js';
export const AG07_HELMET_SEAT=Object.freeze({x:-.025,y:.885,z:0,heading:Math.PI/2});
// Seat-local metres, face +Z. A padded collar stands behind the nape, two legs run
// forward over the shoulders and short tethers reach the posts on the helmet.
function neckProtector(){
  const pos=[],col=[],idx=[],tint=h=>new THREE.Color(h);
  const skin=(rows,cols,at,color)=>{const base=pos.length/3;
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){pos.push(...at(i/rows,j/cols));const c=tint(typeof color==='function'?color(i/rows,j/cols):color);col.push(c.r,c.g,c.b);}
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){const a=base+i*(cols+1)+j,b=a+1,d=a+cols+1,e=d+1;idx.push(a,e,b,a,d,e);}};
  const TAU=2*Math.PI,ball=(c,r,rows,cols,color)=>skin(rows,cols,(u,v)=>{const p=(u-.5)*Math.PI,t=v*TAU,k=Math.cos(p);return [c[0]+r[0]*k*Math.sin(t),c[1]+r[1]*Math.sin(p),c[2]+r[2]*k*Math.cos(t)];},color);
  ball([0,-.126,-.021],[.177,.150,.115],7,18,'#171e24');                       // suit shoulders
  ball([0,-.030,-.010],[.083,.075,.092],5,14,'#0f1316');                       // balaclava neck
  const path=new THREE.CatmullRomCurve3([[.118,-.030,.070],[.128,-.004,.005],[.112,.006,-.062],[.062,.010,-.122],[0,.012,-.142],[-.062,.010,-.122],[-.112,.006,-.062],[-.128,-.004,.005],[-.118,-.030,.070]].map(p=>new THREE.Vector3(...p)));
  const up=new THREE.Vector3(0,1,0),section=t=>{const q=Math.abs(2*t-1);return [.0105+.010*q,.026-.013*q];};
  skin(34,10,(u,v)=>{const p=path.getPoint(u),t=path.getTangent(u),s=new THREE.Vector3().crossVectors(t,up).normalize(),[w,h]=section(u),a=v*TAU,c=Math.cos(a),d=Math.sin(a);
    return p.addScaledVector(s,-w*Math.sign(c)*Math.abs(c)**.6).addScaledVector(up,h*Math.sign(d)*Math.abs(d)**.6).toArray();},(u,v)=>Math.abs(v-.25)<.08?'#3b464d':'#20272c');
  for(const s of [-1,1]){                                                       // tethers
    const a=new THREE.Vector3(s*.113,.079,-.092),b=new THREE.Vector3(s*.104,.018,-.082),m=a.clone().lerp(b,.5).add(new THREE.Vector3(s*.012,0,-.006));
    skin(4,1,(u,v)=>a.clone().multiplyScalar((1-u)*(1-u)).addScaledVector(m,2*u*(1-u)).addScaledVector(b,u*u).add(new THREE.Vector3(0,0,s*(v-.5)*.013)).toArray(),'#59656c');
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
  return g;
}
export function mountAG07Helmet(object,root){
  const seat=new THREE.Group();
  seat.name='ag07-owned-driver';
  seat.position.set(AG07_HELMET_SEAT.x,AG07_HELMET_SEAT.y,AG07_HELMET_SEAT.z);
  seat.rotation.y=AG07_HELMET_SEAT.heading;
  // Neck, suit shoulders and the yoke of the neck protector: one mesh, one draw.
  // The cockpit steering hands are still rendered by the AG07 cockpit rig.
  const geometry=neckProtector(), material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:.06,side:THREE.DoubleSide});
  const collar=new THREE.Mesh(geometry,material);
  collar.name='ag07-driver-collar';
  seat.add(collar,object);
  root.add(seat);
  return {object:seat,dispose(){seat.removeFromParent();seat.remove(object,collar);geometry.dispose();material.dispose();}};
}
