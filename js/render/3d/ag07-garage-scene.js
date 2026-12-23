// Display-only inspection bay: the very same AG07 race vehicle rig, its wheel transforms
// and the local lighting/material adapter. No game/session, input recording or storage.
import * as T from '../../../vendor/three/three.module.js';
import {mountAG04Vehicles} from './ag04-vehicles.js?v=helmet4';
import {loadRaceCar} from './ag07-race-car.js';
import {createAG07Helmet} from './ag07-helmet.js';
import {mountAG07Helmet,AG07_HELMET_SEAT} from './ag07-helmet-mount.js';
import {createAG04MaterialMaps,applyAG04MaterialProfile} from './ag04-lighting.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const DEG=Math.PI/180;
export const GARAGE_PRESETS=Object.freeze({
  'front-quarter':[51,14], 'rear-quarter':[136,16], front:[0,9],
  side:[90,8], rear:[180,9], top:[90,87], driver:[54,22],
});
const HELMET_PRESETS=Object.freeze({'front-quarter':[40,12],front:[0,7],
  'left-side':[-90,8],'right-side':[90,8],rear:[180,9],top:[0,87],
  // Retain this inspection angle for independent front/rear catalogue captures.
  'rear-quarter':[143,12]});
const STAND_TOP=1.20;
const live={scenes:0,listeners:0,loops:0,observers:0};
export const garageSceneResources=()=>({...live});

function canvasTexture(w,h,draw){
  const el=document.createElement('canvas');el.width=w;el.height=h;
  draw(el.getContext('2d'),w,h);
  const tex=new T.CanvasTexture(el);tex.colorSpace=T.SRGBColorSpace;return tex;
}
function floorTexture(){
  const tex=canvasTexture(512,512,(g,w,h)=>{
    let seed=1747;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const img=g.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4,v=78+rand()*7+Math.sin(y*.033+x*.008)*1.2;
      img.data[i]=v-3;img.data[i+1]=v+3;img.data[i+2]=v+8;img.data[i+3]=255;
    }
    g.putImageData(img,0,0);
    g.strokeStyle='rgba(184,198,203,.10)';g.lineWidth=1;
    for(let i=0;i<31;i++){const x=rand()*w,y=rand()*h;g.beginPath();g.moveTo(x,y);g.lineTo(x+rand()*46,y+rand()*4);g.stroke();}
    g.fillStyle='#353e43';g.fillRect(0,0,2,h);g.fillRect(0,0,w,2);
    for(const x of [11,w-11])for(const y of [11,h-11]){g.fillStyle='#363f45';g.beginPath();g.arc(x,y,2.2,0,Math.PI*2);g.fill();g.fillStyle='#708086';g.fillRect(x-1,y,2,1);}
  });
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(7,5);return tex;
}
// A single stable environment for paint/metal: dark walls plus broad rectangular
// softboxes. No extra camera, cube rendering or reflection pass during interaction.
function studioReflection(){
  const w=128,h=64,a=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const nx=x/w,ny=y/h,i=(y*w+x)*4, bands=ny>.56&&ny<.78&&((nx>.04&&nx<.25)||(nx>.60&&nx<.77));
    const bottom=ny<.48,v=bottom?38+ny*28:54+ny*34;
    a[i]=bands?246:v-10;a[i+1]=bands?250:v+1;a[i+2]=bands?255:v+9;a[i+3]=255;
  }
  const t=new T.DataTexture(a,w,h);t.colorSpace=T.SRGBColorSpace;t.mapping=T.EquirectangularReflectionMapping;
  t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;return t;
}

function wallArt(mark){
  return canvasTexture(1536,432,g=>{
    const grad=g.createLinearGradient(0,0,1536,432);grad.addColorStop(0,'#18252d');grad.addColorStop(1,'#101920');
    g.fillStyle=grad;g.fillRect(0,0,1536,432);
    g.strokeStyle='#24343b';g.lineWidth=2;for(let x=910;x<1810;x+=24){g.beginPath();g.moveTo(x,0);g.lineTo(x-226,432);g.stroke();}
    g.fillStyle='#00c8c7';g.fillRect(0,0,19,432);g.fillRect(88,336,60,5);
    g.fillStyle='#85979f';g.font='bold 27px sans-serif';g.fillText('AG07   /   COMPETITION ENGINEERING',88,83);
    if(mark)g.drawImage(mark,84,125,205,139);
    g.fillStyle='#eef5f7';g.font='italic 900 95px sans-serif';g.fillText('AUGMENT GP',mark?324:88,236);
    g.fillStyle='#93a6ad';g.font='bold 23px monospace';g.fillText('CHASSIS LABORATORY     /     WORKS DIVISION',169,348);
    g.textAlign='right';g.fillStyle='#abc1c5';g.font='bold 22px monospace';g.fillText('BAY  01',1450,83);
    for(let j=0;j<8;j++){g.fillStyle=j<3?'#00abae':'#40525a';g.fillRect(1300+j*17,328,8,21);}
  });
}
function wallNo(){
  return canvasTexture(512,512,g=>{
    g.fillStyle='#202d35';g.fillRect(0,0,512,512);
    g.fillStyle='#00bec1';g.fillRect(30,39,66,7);g.font='bold 35px monospace';g.fillText('AUGMENT  /  GP',31,101);
    g.fillStyle='#b3c2c7';g.font='italic 900 202px sans-serif';g.fillText('01',27,322);
    g.fillStyle='#72878f';g.font='bold 30px monospace';g.fillText('ASSEMBLY BAY',32,414);
  });
}
function buildRoom(scene,mark){
  const box=new T.BoxGeometry(),tire=new T.TorusGeometry(.25,.08,8,28);
  const flat=color=>new T.MeshBasicMaterial({color,toneMapped:false});
  const metal=(color,roughness=.72,metalness=.12)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const mats={wall:metal(0x26333c),seam:metal(0x141d23),beam:metal(0x364750),edge:metal(0x526570,.52,.36),
    cab:metal(0x24353e,.57,.27),black:metal(0x10191d,.83),rubber:metal(0x1c2428,.93,.03),
    white:flat(0xe1efef),paint:metal(0xa0b0b4),teal:flat(0x00adaf),tealDim:metal(0x237e81),warn:metal(0xc49544)};
  const pools=new Map();const dummy=new T.Object3D();
  function add(geo,mat,x,y,z,sx,sy,sz,ry=0,rz=0,rx=0){
    let pool=pools.get(geo);if(!pool)pools.set(geo,pool=new Map());
    let list=pool.get(mat);if(!list)pool.set(mat,list=[]);
    dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();list.push(dummy.matrix.clone());
  }
  const b=(mat,x,y,z,sx,sy,sz,ry=0,rz=0)=>add(box,mats[mat],x,y,z,sx,sy,sz,ry,rz);
  const panel=(tex,x,y,z,w,h,ry=0)=>{
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,toneMapped:false}));
    m.position.set(x,y,z);m.rotation.y=ry;scene.add(m);
  };
  const floor=new T.Mesh(new T.PlaneGeometry(24,18),new T.MeshStandardMaterial({map:floorTexture(),roughness:.5,metalness:.16}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.006;scene.add(floor);
  // The viewing wall is open (like a garage with a roller door lifted); the
  // backdrop wraps round the other sides of the bay, not a billboard behind the car.
  b('wall',0,2.9,-5.5,20,5.8,.13);
  for(const x of [-9.7,9.7])b('wall',x,2.9,0,.13,5.8,13.5);
  for(let j=-4;j<=4;j++){
    const x=j*2.10;b('seam',x,2.8,-5.4,.052,5.6,.065);
    b('edge',x+.026,2.8,-5.37,.015,5.6,.025);
    b('beam',x,1.0,-5.31,1.99,1.58,.12);
  }
  for(const y of [.17,1.94,4.65])b('seam',0,y,-5.35,19.6,y===1.94?.11:.20,.14);
  b('tealDim',0,1.98,-5.26,19.5,.026,.035);
  for(const x of [-9.51,9.51]){
    for(let z=-5;z<6;z+=2.12)b('seam',x,2.8,z,.05,5.6,.055);
    b('beam',x,1.80,0,.11,.17,13);b('tealDim',x*.998,1.91,0,.06,.025,13);
  }
  panel(wallArt(mark),-3.15,2.43,-5.24,5.65,1.59);
  panel(wallNo(),-9.57,2.50,-.54,1.8,1.8,Math.PI/2);
  panel(wallNo(),9.57,2.50,.05,1.65,1.65,-Math.PI/2);
  // Roof hardware confined to the perimeter so a high inspection camera never
  // clips through a fixture on its way down to the car.
  for(const x of [-6.4,-3.4,0,3.4,6.4]){
    b('beam',x,3.91,-4,.075,.11,2.65);b('seam',x,3.80,-4.16,1.85,.065,.40);
    b('white',x,3.76,-4.16,1.74,.026,.31);
  }
  // Horizontal service rails across the back, compact roller-door bay at the right.
  b('beam',0,3.98,-5.12,19.0,.14,.14);
  b('edge',0,3.87,-5.1,19.0,.030,.07);
  b('cab',7.50,1.74,-5.19,2.84,3.22,.14);
  for(let j=0;j<17;j++){const y=.30+j*.175;b('edge',7.50,y,-5.096,2.74,.021,.035);}
  for(const x of [6.04,8.96])b('beam',x,1.70,-5.06,.12,3.40,.12);
  for(const x of [-6.3,6.3]){
    b('beam',x,4.55,.40,.20,.14,8.8);for(const z of [-1.6,1.65,4.35])b('white',x,4.43,z,.10,.04,2.6);
  }
  // Floor registration marks and loading bay lines, in paint not geometry that
  // changes the car's mount or the shape of the chassis.
  for(const s of [-1,1]){
    b('paint',0,.004,s*1.45,6.56,.004,.040);
    b('tealDim',2.46,.005,s*1.52,1.55,.004,.035);
    for(const x of [-3.26,3.26])b('paint',x,.004,s*1.26,.043,.004,.35);
    for(let j=-7;j<8;j++)b('edge',j*.37,.004,s*1.63,.018,.004,(j%3===0?.11:.055));
  }
  // Two workstations, wall power rails and wheeled cabinets. Small fixtures
  // are batched by material so they need no individual draw per drawer/handle.
  for(const x of [-7.2,2.30,4.22]){
    b('cab',x,.70,-4.56,1.73,1.0,.73);b('edge',x,1.25,-4.56,1.87,.075,.84);
    for(let j=0;j<4;j++){const y=.39+.225*j;b('seam',x,y,-4.174,1.57,.028,.029);b('edge',x,y+.125,-4.146,.91,.027,.045);}
    for(const dx of [-.65,.65])for(const dz of [-.23,.23])b('black',x+dx,.15,-4.56+dz,.17,.20,.12);
    b('cab',x,2.0,-5.10,1.70,.91,.24);b('white',x,1.52,-4.94,1.55,.026,.035);
    for(const dx of [-.43,.43]){
      b('beam',x+dx,2.01,-4.967,.815,.80,.035);
      b('edge',x+dx+(dx<0?.32:-.32),1.92,-4.937,.025,.20,.03);
    }
    b('tealDim',x-.53,1.13,-4.153,.26,.042,.035);
    b('black',x+.44,1.32,-4.6,.51,.075,.27);b('warn',x+.24,1.37,-4.59,.14,.02,.17);
    b('edge',x-.54,1.33,-4.62,.37,.072,.25);
    b('seam',x-.53,1.46,-4.64,.28,.20,.12);
    // Overhead task light shining down onto the bench, not an emissive substitute for a lamp.
    b('black',x,2.58,-5.00,1.82,.073,.15);b('white',x,2.54,-4.93,1.6,.028,.055);
  }
  // Stacked unbranded slicks in a tubular rack, correctly separate from the
  // player's own four rotating wheels.
  const rx=-5.35,rz=-2.90;
  for(const dx of [-.86,.86])for(const dz of [-.37,.37])b('edge',rx+dx,.82,rz+dz,.055,1.60,.055);
  for(const yy of [.22,1.00])for(const dz of [-.36,.36])b('beam',rx,yy,rz+dz,1.83,.055,.065);
  for(const yy of [.54,1.32])for(let i=0;i<5;i++){
    const x=rx-.60+i*.30;add(tire,mats.rubber,x,yy,rz,1.1,1.1,2.2,Math.PI/2);
  }
  for(const [geo,map] of pools)for(const [mat,rows] of map){
    const mesh=new T.InstancedMesh(geo,mat,rows.length);rows.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.computeBoundingSphere();scene.add(mesh);
  }
  // Per-wheel penumbra concentrates contact exactly at the real wheel anchors;
  // the race rig's existing body shadow is retained. No realtime shadow map.
  const sh=canvasTexture(64,64,(g,w,h)=>{
    const grad=g.createRadialGradient(w/2,h/2,2,w/2,h/2,w/2);grad.addColorStop(0,'rgba(4,10,14,.85)');
    grad.addColorStop(.4,'rgba(4,10,14,.47)');grad.addColorStop(1,'rgba(4,10,14,0)');g.fillStyle=grad;g.fillRect(0,0,w,h);
  });
  const shGeo=new T.PlaneGeometry(.98,.62),shMat=new T.MeshBasicMaterial({map:sh,transparent:true,depthWrite:false});
  for(const x of [-1.55,1.55])for(const z of [-.8,.8]){const s=new T.Mesh(shGeo,shMat);s.rotation.x=-Math.PI/2;s.position.set(x,.015,z);s.renderOrder=2;scene.add(s);}
  // Muted floor sheen under the light strips. Only one instanced blended pass.
  const sheen=canvasTexture(64,64,(g,w,h)=>{let v=g.createRadialGradient(w/2,h/2,1,w/2,h/2,w/2);v.addColorStop(0,'rgba(183,210,219,.19)');v.addColorStop(1,'rgba(183,210,219,0)');g.fillStyle=v;g.fillRect(0,0,w,h);});
  const refl=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:sheen,transparent:true,depthWrite:false}),4);
  [[-2.9,-2.8,3.3,.75],[2.8,-2.7,2.8,.48],[-4.4,.8,1.0,4.6],[4.4,.8,.5,4.2]].forEach(([x,z,w,h],i)=>{
    dummy.position.set(x,.002,z);dummy.rotation.set(-Math.PI/2,0,0);dummy.scale.set(w,h,1);dummy.updateMatrix();refl.setMatrixAt(i,dummy.matrix);
  });scene.add(refl);
}

// A turntable insert typical of a helmet fitting station; all parts are local
// display geometry, not a car accessory or a reflection/second renderer.
function buildHelmetStation(){
  const g=new T.Group();g.name='AG07 driver equipment workbench';
  const m=(color,r=.50,metal=.22)=>new T.MeshStandardMaterial({color,roughness:r,metalness:metal});
  const top=m(0x283941,.62),graphite=m(0x19282f,.69),metal=m(0x627781,.35,.58),rubber=m(0x171e21,.91,.04),aqua=m(0x22bfba,.39,.30);
  const add=(geo,mat,x,y,z)=>{const n=new T.Mesh(geo,mat);n.position.set(x,y,z);g.add(n);return n;};
  const box=(x,y,z,wx,wy,wz,mat)=>add(new T.BoxGeometry(wx,wy,wz),mat,x,y,z);
  // Lower plinth, chamfered octagonal bench, inset indexing ring and collar.
  add(new T.CylinderGeometry(.37,.41,.14,8),graphite,0,.07,0);
  add(new T.CylinderGeometry(.24,.32,.83,8),metal,0,.555,0);
  add(new T.CylinderGeometry(.55,.47,.095,8),graphite,0,1.0175,0);
  add(new T.CylinderGeometry(.55,.55,.015,8),metal,0,1.0725,0);
  add(new T.CylinderGeometry(.54,.55,.024,8),top,0,1.092,0);
  add(new T.CylinderGeometry(.25,.26,.032,48),graphite,0,1.120,0);
  add(new T.CylinderGeometry(.253,.255,.006,48),aqua,0,1.139,0);
  add(new T.CylinderGeometry(.246,.25,.015,48),rubber,0,1.1495,0);
  add(new T.CylinderGeometry(.094,.148,.043,32),rubber,0,STAND_TOP-.0215,0);
  // One instanced draw for the engraved inspection scale.
  const tickGeo=new T.BoxGeometry(.009,.001,.002),ticks=new T.InstancedMesh(tickGeo,metal,48);
  const tmp=new T.Object3D();for(let i=0;i<48;i++){const a=i*Math.PI/24;tmp.position.set(.235*Math.cos(a),1.1578,.235*Math.sin(a));tmp.rotation.y=-a;tmp.scale.x=i%4?1:1.65;tmp.updateMatrix();ticks.setMatrixAt(i,tmp.matrix);}g.add(ticks);
  const plate=canvasTexture(768,128,(c,w,h)=>{c.fillStyle='#23343a';c.fillRect(0,0,w,h);
    c.fillStyle='#53cbc1';c.fillRect(0,0,9,h);c.font='bold 43px sans-serif';c.fillStyle='#edf1ed';c.fillText('AG07  /  DRIVER EQUIPMENT',24,59);
    c.fillStyle='#acbfbd';c.font='24px monospace';c.fillText('HELMET  FITTING  STATION    •    02',24,99);});
  const name=add(new T.PlaneGeometry(.32,.054),new T.MeshBasicMaterial({map:plate,toneMapped:false}),.508,1.025,.0);
  name.rotation.y=Math.PI/2;box(.204,1.107,-.30,.11,.004,.015,aqua);
  return g;
}

// The detailed driver is a showroom-only asset. The regular race path
// continues to import the lightweight ag07-helmet-mount.js unchanged.
// Keep the exact established helmet origin, coordinate frame and independent
// helmet geometry; changing the selected helmet never reloads this body.
async function mountGarageDriver(helmet,root){
  let body=null,seat=null;
  try{
    const {createGarageDriverBody}=await import('./ag07-garage-driver.js');
    body=await createGarageDriverBody();
    seat=new T.Group();seat.name='ag07-garage-seated-driver';
    seat.position.set(AG07_HELMET_SEAT.x,AG07_HELMET_SEAT.y,AG07_HELMET_SEAT.z);
    seat.rotation.y=AG07_HELMET_SEAT.heading;
    seat.add(body.object,helmet);root.add(seat);
    let released=false;
    return {object:seat,
      metrics:()=>({detail:'garage',...(typeof body.metrics==='function'?body.metrics():body.metrics??{})}),
      dispose(){if(released)return;released=true;seat.removeFromParent();seat.remove(helmet,body.object);body.dispose();}};
  }catch{
    // An absent/corrupt optional body must not make the garage or equipped
    // helmet inaccessible. Preserve the previous low-cost seat presentation.
    seat?.removeFromParent();seat?.remove(helmet);body?.dispose();
    const legacy=mountAG07Helmet(helmet,root);
    return {...legacy,metrics:()=>({detail:'legacy-fallback'})};
  }
}

function disposeTree(scene){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  scene.traverse(o=>{
    if(o.isInstancedMesh)o.dispose();
    if(o.geometry)geometries.add(o.geometry);
    if(o.material)for(const m of [].concat(o.material)){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}
  });
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
  scene.environment?.dispose();scene.clear();
}

export async function createGarageScene({canvas,initialLivery='original',initialHelmet='helmet-original',onStatus=()=>{}}={}){
  if(!canvas?.getContext)throw Error('차고 캔버스를 사용할 수 없습니다.');
  const started=performance.now(),mark=new Image();
  mark.src=new URL('../../../art/ag07/ui/championship-mark.svg',import.meta.url).href;
  const [assets,logo]=await Promise.all([loadRaceCar(),mark.decode().then(()=>mark).catch(()=>null)]);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,1,.065,90),maps=createAG04MaterialMaps(renderer);
  let rig,observer,active=false,lost=false,suspended=document.hidden,pending=0,lastTime=0,frames=0,disposed=false,w=1,h=1;
  let yaw=0,pitch=0,zoom=1,distance=6,preset='',autoRotate=false,livery='original';
  let driverFocus=false,mode='car',seated=null,seatMount=null,display=null,stand=null,carLayer=null,seatedId=initialHelmet,previewId=initialHelmet;
  const cameras={car:null,helmet:null};
  const pointers=new Map(),offs=[],target=new T.Vector3(0,.59,0),originalTouchAction=canvas.style.touchAction;
  const info={loadMs:0};
  function listen(el,name,fn,opts){
    el.addEventListener(name,fn,opts);live.listeners++;
    offs.push(()=>{el.removeEventListener(name,fn,opts);live.listeners--;});
  }
  function request(){
    if(disposed||lost||suspended||pending)return;
    pending=requestAnimationFrame(draw);live.loops++;
  }
  function stop(){if(pending){cancelAnimationFrame(pending);pending=0;live.loops--;}lastTime=0;}
  function position(){
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    // Fit the projected real chassis bounding volume instead of arbitrarily
    // cropping a long formula car on narrow phone viewports.
    const tanV=Math.tan(camera.fov*DEG/2),tanH=tanV*camera.aspect;
    if(mode==='helmet'){
      target.set(0,STAND_TOP+.151,0);
      // Both silhouette and stand stay above the near plane. A tighter
      // distance is set by the actual projected width in portrait layouts.
      const fit=Math.max(.65,.232/tanV,.240/tanH);
      distance=clamp(fit*zoom,Math.max(.44,.19/tanH),2.3);
      camera.position.set(distance*cp*cy,target.y+distance*sp,distance*cp*sy);
      camera.lookAt(target);camera.updateMatrixWorld();return distance;
    }
    if(driverFocus){
      // A display-only inspection orbit around the seated driver. The race
      // cockpit and T-Cam lenses are untouched; the full-vehicle presets remain.
      target.set(AG07_HELMET_SEAT.x,AG07_HELMET_SEAT.y+.10,0);
      distance=Math.max(.78,Math.min(2.7,Math.max(1.18,.46/tanH)*zoom));
      camera.position.set(target.x+distance*cp*cy,target.y+distance*sp,target.z+distance*cp*sy);
      camera.lookAt(target);camera.updateMatrixWorld();return distance;
    }
    target.set(0,.59,0);
    let fit=4.2;
    for(const x of [-2.50,2.50])for(const z of [-1.0,1.0])for(const dy of [-.59,.78]){
      const depth=(x*cy+z*sy)*cp+dy*sp;
      fit=Math.max(fit,depth+Math.abs(-x*sy+z*cy)/(tanH*.81),
        depth+Math.abs(-(x*cy+z*sy)*sp+dy*cp)/(tanV*.72));
    }
    // A low orbit must remain on the viewing side of the side walls and work
    // benches. Otherwise a full rearward drag plus zoom-out can position the
    // camera on the far side of the scenery, hiding the entire vehicle. The
    // central viewing bay is convex; its corners clear the tyre trolley too.
    const dx=cp*cy,dz=cp*sy;
    let boundary=14;
    if(Math.abs(dx)>.001)boundary=Math.min(boundary,(dx<0?5.92:8.8)/Math.abs(dx));
    if(dz<-.001){
      boundary=Math.min(boundary,3.90/-dz);
      if(dx<-.001)boundary=Math.min(boundary,6.65/(-dx-dz));
    }
    distance=Math.min(clamp(fit*.90*zoom,3.45,14),boundary);
    camera.position.set(target.x+distance*cp*cy,target.y+distance*sp,target.z+distance*cp*sy);
    camera.lookAt(target);camera.updateMatrixWorld();return distance;
  }
  function draw(t){
    pending=0;live.loops--;if(disposed||lost||suspended)return;
    if(autoRotate&&!pointers.size&&lastTime)yaw+=(Math.min(t-lastTime,50)/1000)*.19;
    lastTime=t;position();renderer.render(scene,camera);frames++;if(autoRotate)request();
  }
  function resize(){if(disposed)return;const r=canvas.getBoundingClientRect();w=Math.max(1,Math.round(r.width));h=Math.max(1,Math.round(r.height));
    camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);position();request();}
  function setPreset(id){
    const poses=mode==='helmet'?HELMET_PRESETS:GARAGE_PRESETS;
    if(!Object.hasOwn(poses,id))return false;
    preset=id;driverFocus=mode==='car'&&id==='driver';[yaw,pitch]=poses[id].map(n=>n*DEG);zoom=1;position();request();return true;
  }
  function zoomBy(factor){if(!Number.isFinite(factor)||factor<=0||disposed)return;zoom=clamp(zoom*factor,.72,1.50);position();request();}
  function setLivery(id){
    if(disposed)return false;
    const outcome=rig.setLivery?.(id);
    livery=typeof outcome==='string'?outcome:rig.stats().liveryId??'original';
    request();return livery===id;
  }
  function setSeat(id){
    if(disposed||!seated)return false;
    if(id!==seatedId)seated.setDesign(id);seatedId=id;request();return true;
  }
  function setHelmet(id){
    if(disposed)return false;
    if(display&&previewId!==id)display.setDesign(id);previewId=id;request();return true;
  }
  function setMode(next){
    if(disposed||!['car','helmet'].includes(next))return false;
    if(next===mode)return true;
    // Only one context and one scheduler. Near model/stand allocated lazily.
    if(next==='helmet'&&!stand){
      stand=buildHelmetStation();scene.add(stand);
      display=createAG07Helmet({id:previewId,detail:'display'});
      display.object.rotation.y=Math.PI/2;display.object.position.y=STAND_TOP;stand.add(display.object);
    }
    cameras[mode]={yaw,pitch,zoom,preset,driverFocus};mode=next;clear();lastTime=0;
    carLayer.visible=mode==='car';stand.visible=mode==='helmet';
    if(cameras[mode])({yaw,pitch,zoom,preset,driverFocus}=cameras[mode]);else setPreset('front-quarter');
    position();request();return true;
  }
  const dist=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);};
  function release(e){pointers.delete(e.pointerId);if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId);}
  function clear(){for(const id of [...pointers.keys()])release({pointerId:id});}
  function dispose(){
    if(disposed)return;disposed=true;stop();clear();
    for(const off of offs.splice(0))off();
    if(observer){observer.disconnect();live.observers--;observer=null;}
    canvas.style.touchAction=originalTouchAction;
    // Helmet geometry is shared by LOD/design. Its own disposer releases it.
    seatMount?.dispose();
    for(const owned of [display,seated]){owned?.object.removeFromParent();owned?.dispose();}
    rig?.disposeLivery?.();disposeTree(scene);maps.dispose();renderer.dispose();
    // Returning immediately frees a limited iOS WebGL slot instead of waiting for GC.
    renderer.forceContextLoss();if(active){active=false;live.scenes--;}
  }
  try{
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.17;
    scene.background=new T.Color(0x25313a);scene.fog=new T.FogExp2(0x25313a,.037);
    scene.environment=studioReflection();scene.environmentIntensity=.86;
    scene.add(new T.HemisphereLight(0xe0edfa,0x8896a2,1.28));
    const key=new T.DirectionalLight(0xfff5e2,2.48);key.position.set(3.3,7,4.0);scene.add(key);
    const rim=new T.DirectionalLight(0xd1f1ff,1.75);rim.position.set(-3.7,4.8,-4.5);scene.add(rim);
    buildRoom(scene,logo);
    carLayer=new T.Group();scene.add(carLayer);
    const root=new T.Group();carLayer.add(root);
    seated=createAG07Helmet({id:seatedId,detail:'race'});seatMount=await mountGarageDriver(seated.object,root);
    const roots=[{id:'car-0',own:true,root}];
    rig=mountAG04Vehicles(assets,{scene:carLayer,roots,mirrorLayer:1,materialProfile:(m,r)=>applyAG04MaterialProfile(m,r,maps)});
    rig.update({wheelOwners:roots,cockpitOwn:false,camera});if(initialLivery&&initialLivery!=='original')setLivery(initialLivery);
    canvas.style.touchAction='none';
    listen(canvas,'pointerdown',e=>{
      if(e.button!==0||pointers.size>=2)return;e.preventDefault();canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});lastTime=0;
    });
    listen(canvas,'pointermove',e=>{
      const p=pointers.get(e.pointerId);if(!p)return;e.preventDefault();
      if(pointers.size===2){const before=dist();p.x=e.clientX;p.y=e.clientY;const after=dist();if(before>3&&after>3)zoomBy(before/after);}
      else{const unit=Math.PI/Math.max(220,Math.min(w,h));yaw-=(e.clientX-p.x)*unit*1.3;pitch=clamp(pitch+(e.clientY-p.y)*unit*.65,4*DEG,87*DEG);
        p.x=e.clientX;p.y=e.clientY;preset='custom';position();request();}
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])listen(canvas,ev,release);
    listen(canvas,'wheel',e=>{e.preventDefault();zoomBy(Math.exp(clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?h:1),-280,280)*.0011));},{passive:false});
    listen(window,'blur',clear);listen(window,'orientationchange',clear);
    listen(document,'visibilitychange',()=>{suspended=document.hidden;clear();if(suspended)stop();else {lastTime=0;resize();}});
    listen(canvas,'webglcontextlost',e=>{e.preventDefault();lost=true;clear();stop();onStatus('lost');});
    listen(canvas,'webglcontextrestored',()=>{lost=false;lastTime=0;resize();onStatus('restored');});
    if(typeof ResizeObserver==='function'){observer=new ResizeObserver(resize);observer.observe(canvas);live.observers++;}
    else listen(window,'resize',resize);
    live.scenes++;active=true;setPreset('front-quarter');resize();info.loadMs=performance.now()-started;
    return {setLivery,setHelmet,setSeat,setMode,setPreset,zoomBy,reset:()=>setPreset('front-quarter'),setAutoRotate(v){autoRotate=!!v;lastTime=0;request();},
      dispose,metrics:()=>({camera:{yaw,pitch,distance,preset,zoom},livery,mode,helmet:previewId,seatedHelmet:seatedId,autoRotate,disposed,contextLost:lost,width:w,height:h,
        frames,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,textures:renderer.info.memory.textures,
        geometries:renderer.info.memory.geometries,loadMs:info.loadMs,model:rig.stats(),driver:seatMount?.metrics(),resources:garageSceneResources()})};
  }catch(error){dispose();throw error;}
}

// The passive home portrait uses the actual inspection bay and seat, not a
// second interpretation of the AG07 assets. The interactive garage is unchanged.
export {buildRoom as buildAG07GarageRoom, studioReflection as garageReflection,
  mountGarageDriver, disposeTree as disposeGarageTree};
