// Passive AG08 home portrait. No session/physics, authority, storage or input.
// The shell and offline/update controls work before Three.js is requested.
// A failed GPU/asset load leaves the real static garage image in the parent.
const STOCK = Object.freeze({liveryId:'original', helmetId:'helmet-original'});
const options = o => ({liveryId:o?.liveryId || STOCK.liveryId, helmetId:o?.helmetId || STOCK.helmetId});
const active = new WeakMap();
const lazy = () => Promise.all([
  import('../../../vendor/three/three.module.js'),
  import('./ag07-garage-scene.js'), import('./ag04-vehicles.js?v=helmet4'),
  import('./ag04-lighting.js'), import('./ag07-helmet.js'), import('./ag07-race-car.js'),
]);

// +X is the actual chassis nose. Turn the entire physical model (including the
// wheels and seat), not its texture or the screen: insignia remain readable.
// Fit the physical envelope to the space actually left by the live UI. Using
// the measured rail rather than a hardcoded phone width also honors notches,
// font scaling and rotated tablets. This runs only on a still-frame resize.
function compose(T, camera, w, h, canvas) {
  const hub = canvas.closest('.hub'), portrait = matchMedia('(orientation: portrait)').matches;
  const rail = hub?.querySelector('.hub-rail')?.getBoundingClientRect();
  const stage = canvas.getBoundingClientRect();
  const left = portrait ? .007 * w : Math.max(.27 * w, (rail?.right ?? .3*w) - stage.left + Math.max(5,.009*w));
  const right = w - Math.max(5,.016*w);
  const width = Math.min((right-left)/w, portrait ? .985 : .70);
  const cx = (left+right)/(2*w);
  const maxHeight = portrait ? .60 : .65;
  const cy = portrait ? .59 : .54;
  const dir = new T.Vector3(-.56,.197,.83).normalize(), target = new T.Vector3(0,.68,0);
  const points=[];
  for (const x of [-2.55,2.55]) for (const y of [0,1.20]) for (const z of [-.99,.99]) points.push(new T.Vector3(x,y,z));
  camera.aspect=w/h; camera.clearViewOffset(); camera.updateProjectionMatrix();
  function rect(d) {
    camera.position.copy(target).addScaledVector(dir,d); camera.lookAt(target); camera.updateMatrixWorld();
    let l=1,r=-1,t=-1,b=1;
    for (const p of points) {
      const q=p.clone().project(camera);
      l=Math.min(l,q.x);r=Math.max(r,q.x);b=Math.min(b,q.y);t=Math.max(t,q.y);
    }
    return {l,r,b,t};
  }
  let near=3.65,far=24;
  for(let i=0;i<11;i++){
    const mid=(near+far)/2, box=rect(mid);
    if(box.r-box.l>width*2 || box.t-box.b>maxHeight*2)near=mid;else far=mid;
  }
  const {l,r,b,t}=rect(far);
  // Off-axis frustum, never a stretched/mirrored bitmap or altered game FOV.
  camera.setViewOffset(w,h, ((l+r)/4-(cx-.5))*w, ((.5-cy)-(b+t)/4)*h, w,h);
}

// The same working garage, with a freestanding staging rack brought forward
// for the home shot. Pressed steel rails and unbranded stacked slicks use two
// instanced draws. This never changes the interactive showroom or the car.
function dressBay(T, scene) {
  const steel=new T.MeshStandardMaterial({color:0x34464e,metalness:.42,roughness:.56});
  const rubber=new T.MeshStandardMaterial({color:0x25292c,metalness:.025,roughness:.86});
  const profile=[[.20,-.118],[.335,-.114],[.365,-.088],[.37,-.058],[.37,.058],
    [.365,.088],[.335,.114],[.20,.118],[.20,-.118]];
  const tire=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),20);
  const tyres=new T.InstancedMesh(tire,rubber,12);
  const box=new T.BoxGeometry(),frame=[];
  const temp=new T.Object3D(), col=new T.Color();
  const x=.17,z=-3.86;
  for(const side of [-1,1]){
    for(const end of [-1,1])frame.push([x+.79*side,1.32,z+.43*end,.043,2.60,.043]);
    for(const y of [.22,1.26,2.51]){
      frame.push([x,y,z+.43*side,1.61,.052,.047]);
      frame.push([x+.79*side,y,z,.047,.052,.88]);
    }
  }
  // A slim fixture above the rack: the emissive inset is rendered in the
  // same frame, not another light, shadow map or animated reflection.
  frame.push([x,2.58,z,1.64,.065,.96]);
  for(const y of [.22,1.264])for(const rail of [-.19,.19])frame.push([x,y,z+rail,1.60,.038,.07]);
  const hardware=new T.InstancedMesh(box,steel,frame.length);
  frame.forEach(([x,y,z,a,b,c],i)=>{temp.position.set(x,y,z);temp.scale.set(a,b,c);temp.updateMatrix();hardware.setMatrixAt(i,temp.matrix);});
  let n=0;temp.scale.set(1,1,1);
  for(const y of [.232,1.277]) for(const side of [-1,1]) for(let level=0;level<3;level++){
    temp.position.set(x+side*.377+.007*level,y+.124+level*.247,z+(level%2)*.014);
    temp.updateMatrix();tyres.setMatrixAt(n,temp.matrix);tyres.setColorAt(n++,col.setScalar(.83+level*.08));
  }
  scene.add(hardware,tyres);
}
async function prepare(wanted, isCurrent) {
  const [T,{buildAG07GarageRoom,garageReflection,mountGarageDriver,disposeGarageTree},vehicles,lighting,{createAG07Helmet},{loadRaceCar}]=await lazy();
  if(!isCurrent())return null;
  const mark=new Image();mark.src=new URL('../../../art/ag07/ui/championship-mark.svg',import.meta.url).href;
  const [assets,logo]=await Promise.all([loadRaceCar(),mark.decode().then(()=>mark,()=>null)]);
  if(!isCurrent())return null;

  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText='display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden;';
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,1,.06,100);
  const chassis=new T.Group();scene.add(chassis);chassis.rotation.y=Math.PI;
  let helmet,driver,renderer,maps,rig,released=false;
  function dispose(){
    if(released)return;released=true;
    driver?.dispose();helmet?.dispose();rig?.disposeLivery?.();
    disposeGarageTree(scene);maps?.dispose();
    if(renderer){renderer.dispose();renderer.forceContextLoss();}
    canvas.remove();
  }
  try {
    helmet=createAG07Helmet({id:wanted.helmetId,detail:'race'});
    driver=await mountGarageDriver(helmet.object,chassis);
    if(!isCurrent()){dispose();return null;}
    renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.14;
    maps=lighting.createAG04MaterialMaps(renderer);
    scene.background=new T.Color(0x25313a);scene.fog=new T.FogExp2(0x25313a,.035);
    scene.environment=garageReflection();scene.environmentIntensity=.85;
    scene.add(new T.HemisphereLight(0xe1effa,0x84929b,1.24));
    const key=new T.DirectionalLight(0xfff7e8,2.42);key.position.set(-3.5,7,4.1);scene.add(key);
    const rim=new T.DirectionalLight(0xd4efff,1.7);rim.position.set(4.0,4.8,-4);scene.add(rim);
    const bay=new T.Group();scene.add(bay);buildAG07GarageRoom(bay,logo);
    // The floor is the shared textured garage slab; only the still's exposure
    // is graded for the dark telemetry shell, never the race or showroom.
    bay.traverse(o=>{if(o.material?.map?.repeat.x===7)o.material.color.multiplyScalar(.68);});
    dressBay(T,scene);
    const owners=[{id:'car-0',own:true,root:chassis}];
    rig=vehicles.mountAG04Vehicles(assets,{scene,roots:owners,mirrorLayer:1,liveryId:wanted.liveryId,
      materialProfile:(m,r)=>lighting.applyAG04MaterialProfile(m,r,maps)});
    rig.update({wheelOwners:owners,cockpitOwn:false,camera});
    let width=0,height=0,pixelRatio=0;
    function render(w,h) {
      // A still frame gains little from driving a Retina screen at native DPR.
      // No real-time shadow/reflection pass. No scheduler after this frame.
      const dpr=Math.min(window.devicePixelRatio||1,1.35,1600/w,1000/h);
      if(w!==width||h!==height||pixelRatio!==dpr){
        width=w;height=h;pixelRatio=dpr;
        renderer.setDrawingBufferSize(w,h,dpr);compose(T,camera,w,h,canvas);
      }
      renderer.render(scene,camera);
      return !renderer.getContext().isContextLost();
    }
    return {canvas,render,dispose,change(next){
      if(rig.liveryId!==next.liveryId)rig.setLivery(next.liveryId);
      if(helmet.id!==next.helmetId)helmet.setDesign(next.helmetId);
    },metrics:()=>({liveryId:rig.liveryId,helmetId:helmet.id,driver:driver.metrics().detail,
      width,height,pixelRatio,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries})};
  }catch(e){dispose();throw e;}
}

export const readAG08HomeSceneMetrics=container=>active.get(container)?.metrics()??null;

export function mountAG08HomeScene(container, appearance={}) {
  if(!container)throw Error('AG08 showroom container required');
  if(active.has(container)){const same=active.get(container);if(arguments.length>1)same.setAppearance(appearance);return same;}
  let wanted=options(appearance),stage=null,observer=null,idle=null,raf=0,epoch=0,away=false,closed=false,loading=false,frames=0,builds=0,lost=false;
  let last=null,closedContexts=0;
  const visible=()=>!closed&&!away&&!document.hidden&&container.isConnected;
  const status=s=>{container.dataset.sceneStatus=s;};
  function unschedule(){
    if(idle!==null){if(window.cancelIdleCallback)cancelIdleCallback(idle);else clearTimeout(idle);idle=null;}
    if(raf)cancelAnimationFrame(raf);raf=0;
  }
  function draw(){
    if(!visible()||!stage||raf||lost)return;
    raf=requestAnimationFrame(()=>{
      raf=0;if(!visible()||!stage||lost)return;
      const w=Math.round(container.clientWidth),h=Math.round(container.clientHeight);if(!w||!h)return;
      try{
        if(!stage.render(w,h))return;
        frames++;last=stage.metrics();stage.canvas.style.visibility='visible';status('ready');
      }catch{unload();status('fallback');}
    });
  }
  function loss(e){e.preventDefault();lost=true;if(raf)cancelAnimationFrame(raf);raf=0;stage.canvas.style.visibility='hidden';status('lost');}
  function restore(){lost=false;draw();}
  function unload(){
    ++epoch;loading=false;lost=false;unschedule();
    if(stage){
      stage.canvas.removeEventListener('webglcontextlost',loss);stage.canvas.removeEventListener('webglcontextrestored',restore);
      stage.dispose();stage=null;closedContexts++;
    }
  }
  function start(){
    if(!visible()||stage||loading||idle!==null)return;
    // Save-Data and very low-memory hardware can use the real local static
    // garage plate without ever importing Three or fetching the chassis.
    if(navigator.connection?.saveData||navigator.deviceMemory>0&&navigator.deviceMemory<=2){status('fallback');return;}
    status('loading');
    const n=++epoch;
    const begin=async()=>{
      idle=null;if(n!==epoch||!visible())return;
      loading=true;
      try{
        const pending=await prepare(wanted,()=>n===epoch&&visible());
        if(n!==epoch||!visible()){pending?.dispose();return;}
        if(!pending)return;
        stage=pending;builds++;stage.change(wanted);
        stage.canvas.addEventListener('webglcontextlost',loss);
        stage.canvas.addEventListener('webglcontextrestored',restore);
        container.append(stage.canvas);draw();
      }catch{if(n===epoch){unload();status('fallback');}}
      finally{if(n===epoch)loading=false;}
    };
    idle=window.requestIdleCallback?requestIdleCallback(begin,{timeout:800}):setTimeout(begin,80);
  }
  function sync(){if(visible())start();else {unload();status('hidden');}}
  function pageHide(){away=true;sync();}
  function pageShow(){away=false;sync();}
  document.addEventListener('visibilitychange',sync);window.addEventListener('pagehide',pageHide);window.addEventListener('pageshow',pageShow);
  if(typeof ResizeObserver==='function'){observer=new ResizeObserver(draw);observer.observe(container);}
  else window.addEventListener('resize',draw);
  const controller={setAppearance(next){
    const clean=options(next);if(clean.liveryId===wanted.liveryId&&clean.helmetId===wanted.helmetId)return;
    wanted=clean;if(stage){stage.change(wanted);draw();}
  },metrics:()=>({status:container.dataset.sceneStatus,frames,builds,closedContexts,liveContexts:stage?1:0,scheduled:!!raf||idle!==null,...(stage?last:null)}),
  dispose(){if(closed)return;closed=true;unload();status('closed');active.delete(container);
    observer?.disconnect();if(!observer)window.removeEventListener('resize',draw);
    document.removeEventListener('visibilitychange',sync);window.removeEventListener('pagehide',pageHide);window.removeEventListener('pageshow',pageShow);}};
  active.set(container,controller);sync();return controller;
}
