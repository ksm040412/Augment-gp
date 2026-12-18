// AG03 presentation only. Vehicle-local coordinates are [forward, up, right].
// The existing cockpit camera, body, steering interpolation and physical speed
// stay in charge. The cockpit unit is hidden from both T-Cam and the rear pass.
import * as THREE from '../../../vendor/three/three.module.js';
import { WHEEL } from './cockpit-wheel.js';

const INSTRUMENT = Object.freeze({
  w: .196, h: .077, v: .042, f: .105,
  digitW: .024, digitH: .041, digitCenter: .059,
});
const COLOURS = Object.freeze({
  carbon: 0x111721, edge: 0x25313d, grip: 0x171c23, glove: 0xf0f1e9,
  thumb: 0xefefe7, knuckle: 0xdde3e4, sleeve: 0xe8eef0, seam: 0x162739,
  teal: 0x00ccca, cuff: 0x00bcb9,
  buttons: Object.freeze([0xf33040, 0x5462fb, 0x00dacc, 0xff9224]),
});
const ATLAS = Object.freeze({ w: 512, h: 256, face: 168, digitStart: 176, cell: 50 });

function housing() {
  const shape = new THREE.Shape();
  // Shape basis: right then up. Extrusion maps back along forward on assembly.
  shape.moveTo(-.132,.071);
  shape.lineTo(.132,.071); shape.quadraticCurveTo(.148,.071,.155,.055);
  shape.lineTo(.165,.018); shape.quadraticCurveTo(.167,-.003,.156,-.025);
  shape.lineTo(.140,-.061); shape.quadraticCurveTo(.134,-.071,.116,-.071);
  shape.lineTo(-.116,-.071); shape.quadraticCurveTo(-.134,-.071,-.140,-.061);
  shape.lineTo(-.156,-.025); shape.quadraticCurveTo(-.167,-.003,-.165,.018);
  shape.lineTo(-.155,.055); shape.quadraticCurveTo(-.148,.071,-.132,.071);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: .035, bevelEnabled: true, bevelThickness: .003, bevelSize: .004,
    bevelSegments: 1, curveSegments: 3,
  });
  return g.translate(0,0,-.0175).rotateY(-Math.PI / 2);
}

// Bake all screen housing, wheel, sleeves and gloves into one indexed PBR
// vertex-colour mesh. All of them share one steering transform.
function wheelGeometry() {
  const box = new THREE.BoxGeometry(1,1,1);
  const sphere = new THREE.SphereGeometry(1,12,8);
  const detail = new THREE.SphereGeometry(1,8,5);
  const arm = new THREE.CylinderGeometry(.032,.050,.145,12,1);
  const shell = housing(), pieces = [];
  const add = (g,c,p,s=[1,1,1],rx=0,ry=0,rz=0) =>
    pieces.push({g, c:new THREE.Color(c), p, s, rx, ry, rz});
  const b = (p,s,c) => add(box,c,p,s);
  const o = (p,s,c,rx=0) => add(sphere,c,p,s,rx);
  const d = (p,s,c,rx=0) => add(detail,c,p,s,rx);

  add(shell,COLOURS.carbon,[.070,0,0]);
  b([.073,.056,0],[.041,.095,.205],COLOURS.edge);
  b([.112,-.027,0],[.061,.055,.120],COLOURS.grip);
  for (const side of [-1,1]) {
    const p = (f,v,r) => [f,v,side*r];
    o(p(.074,-.018,.146),[.027,.058,.029],COLOURS.grip,side*.15);
    for (let i=0;i<4;i++) {
      d(p(.044,.048-i*.026,.113),[.008,.0085,.0085],COLOURS.buttons[i]);
    }
    // An ivory sleeve enters from below the driver view, with the palm,
    // tucked thumb, knuckle pads and teal wrist trim of the AG03 still.
    add(arm,COLOURS.sleeve,p(.044,-.128,.174),[1,1,1],side*.25,0,-.31);
    o(p(.045,-.066,.156),[.026,.022,.043],COLOURS.cuff,side*.17);
    o(p(.043,-.009,.154),[.031,.059,.038],COLOURS.glove,side*.14);
    o(p(.025,-.012,.129),[.023,.031,.019],COLOURS.thumb,-side*.26);
    for(let i=0;i<4;i++) {
      d(p(.030,.038-i*.013,.173),[.015,.009,.020],COLOURS.knuckle,side*.12);
    }
    o(p(.015,-.039,.154),[.008,.023,.025],COLOURS.seam,side*.16);
    for(let i=0;i<3;i++) {
      d(p(.007,-.031-i*.007,.155),[.0025,.0026,.016],COLOURS.teal,side*.20);
    }
  }
  for (const [i,c] of [0xff5641,0x00ced3,0xffcf25,0xffcf25,0x00ced3,0xff5641].entries()) {
    d([.044,-.047,(i-2.5)*.024],[.007,.007,.007],c);
  }

  const count = pieces.reduce((n,{g})=>n+g.attributes.position.count,0);
  const elements = pieces.reduce((n,{g})=>n+(g.index?.count??g.attributes.position.count),0);
  const positions=new Float32Array(count*3), normals=new Float32Array(count*3);
  const colors=new Float32Array(count*3), indices=new Uint16Array(elements);
  const q=new THREE.Quaternion(), rot=new THREE.Euler();
  const m=new THREE.Matrix4(), nm=new THREE.Matrix3();
  const move=new THREE.Vector3(), scale=new THREE.Vector3(), v=new THREE.Vector3();
  let cursor=0, off=0;
  for(const {g,c,p,s,rx,ry,rz} of pieces){
    rot.set(rx,ry,rz); q.setFromEuler(rot);
    // Set the hardware modestly ahead of the official steering pivot so that
    // the physical numerals sit above the existing HUD on short screens.
    move.set(p[0]+.058,p[1]-.016,p[2]);
    m.compose(move,q,scale.fromArray(s)); nm.getNormalMatrix(m);
    const at=g.attributes;
    for(let i=0;i<at.position.count;i++){
      const j=3*(cursor+i);
      v.fromBufferAttribute(at.position,i).applyMatrix4(m).toArray(positions,j);
      v.fromBufferAttribute(at.normal,i).applyNormalMatrix(nm).toArray(normals,j);
      c.toArray(colors,j);
    }
    for(let i=0,n=g.index?.count??at.position.count;i<n;i++){
      indices[off++]=cursor+(g.index?g.index.getX(i):i);
    }
    cursor+=at.position.count;
  }
  box.dispose(); sphere.dispose(); detail.dispose(); arm.dispose(); shell.dispose();
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(positions,3));
  g.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  g.setAttribute('color',new THREE.BufferAttribute(colors,3));
  g.setIndex(new THREE.BufferAttribute(indices,1));
  g.computeBoundingSphere();
  return g;
}

// Static display atlas: very small geometry changes at whole km/h steps,
// never a per-frame canvas copy or fake gear, RPM or race information.
function makeAtlas(renderer){
  const canvas=document.createElement('canvas');
  canvas.width=ATLAS.w; canvas.height=ATLAS.h;
  const ctx=canvas.getContext('2d');
  if(!ctx){throw new Error('AG03 cockpit: unavailable instrument canvas');}
  const face=ctx.createLinearGradient(0,0,0,ATLAS.face);
  face.addColorStop(0,'#0a1e29'); face.addColorStop(1,'#07131c');
  ctx.fillStyle=face;ctx.fillRect(0,0,ATLAS.w,ATLAS.face);
  ctx.fillStyle='#173744';ctx.fillRect(8,8,496,2);
  ctx.fillStyle='#00ccca';ctx.fillRect(20,17,38,4);ctx.fillRect(454,17,38,4);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='700 27px system-ui,sans-serif';
  ctx.fillText('KM/H',ATLAS.w/2,112);
  ctx.fillStyle='#7fcacb';ctx.font='700 16px system-ui,sans-serif';
  ctx.fillText('A U G M E N T   G P',ATLAS.w/2,147);
  ctx.fillStyle='#f7fbff';ctx.font='800 66px system-ui,sans-serif';
  for(let i=0;i<10;i++){
    ctx.fillText(String(i),ATLAS.cell*i+ATLAS.cell/2,ATLAS.digitStart+37);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=Math.min(4,renderer?.capabilities.getMaxAnisotropy()??1);
  return texture;
}

function makeInstrument(renderer){
  const geometry=new THREE.BufferGeometry();
  // Face plus four small reusable numeric quads.
  const positions=new Float32Array(5*12), uvs=new Float32Array(5*8);
  const pAttr=new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
  const tAttr=new THREE.BufferAttribute(uvs,2).setUsage(THREE.DynamicDrawUsage);
  const indices=new Uint16Array(5*6);
  for(let i=0;i<5;i++){const b=i*4;indices.set([b,b+1,b+2,b,b+2,b+3],i*6);}
  geometry.setAttribute('position',pAttr);
  geometry.setAttribute('uv',tAttr);
  geometry.setIndex(new THREE.BufferAttribute(indices,1));
  const quad=(i,f,low,high,left,right,u0,u1,v0,v1)=>{
    positions.set([f,low,left,f,low,right,f,high,right,f,high,left],i*12);
    uvs.set([u0,v0,u1,v0,u1,v1,u0,v1],i*8);
  };
  const {w,h,v,f,digitW,digitH,digitCenter}=INSTRUMENT;
  quad(0,f,v-h/2,v+h/2,-w/2,w/2,1/ATLAS.w,1-1/ATLAS.w,
    1-(ATLAS.face-1)/ATLAS.h,1-1/ATLAS.h);
  // All generated glyphs stay within the face. A fixed bound avoids observing
  // uninitialized digit corners or re-computing a sphere at each speed change.
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(f,v,0),.12);
  const material=new THREE.MeshBasicMaterial({map:makeAtlas(renderer),alphaTest:.14,toneMapped:false});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='AG03 cockpit honest speed display';
  const setKmh=(kmh)=>{
    const text=String(kmh), n=text.length;
    for(let i=0;i<n;i++){
      const d=Number(text[i]), left=(i-n/2)*digitW;
      quad(i+1,f-.0007,digitCenter-digitH/2,digitCenter+digitH/2,left,left+digitW,
        (d*ATLAS.cell+1)/ATLAS.w,((d+1)*ATLAS.cell-1)/ATLAS.w,
        1-(ATLAS.h-1)/ATLAS.h,1-(ATLAS.digitStart+1)/ATLAS.h);
    }
    geometry.setDrawRange(0,6*(n+1));
    pAttr.needsUpdate=tAttr.needsUpdate=true;
  };
  return {mesh,setKmh};
}

export function createAG03Cockpit({root,renderer}){
  const tilt=new THREE.Group(), steering=new THREE.Group();
  tilt.name='AG03 cockpit mount';
  tilt.position.set(WHEEL.center.f,WHEEL.center.u,0);
  tilt.rotation.z=THREE.MathUtils.degToRad(WHEEL.tilt);
  steering.name='AG03 cockpit wheel and gloves';
  tilt.add(steering);root.add(tilt);
  steering.scale.setScalar(1.13); // compensate for the kit's wider cockpit optics
  const outfit=new THREE.Mesh(wheelGeometry(),new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.46,metalness:.06,
  }));
  const instrument=makeInstrument(renderer);
  steering.add(outfit,instrument.mesh);
  tilt.visible=false;
  let kmh=-1;
  return {
    update({visible,steerAngle=0,speed=0}){
      tilt.visible=!!visible;
      if(!tilt.visible)return;
      steering.rotation.x=Number.isFinite(steerAngle)?steerAngle:0;
      const value=Number.isFinite(speed)?Math.max(0,Math.min(9999,Math.round(Math.abs(speed)*3.6))):0;
      if(value!==kmh){kmh=value;instrument.setKmh(kmh);}
    },
    get speedKmh(){return kmh;},
  };
}
