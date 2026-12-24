// Blender race car (tools/race-car-models): bodies, wheels and team graphics in
// one GLB with baked ambient shade. Pictures only: chassis size, wheel pivots,
// collision and camera stay with the game. A missing, late or damaged file
// leaves the previous AG04 car in place and the race goes on.
import * as T from '../../../vendor/three/three.module.js';
import {loadAG04Vehicles} from './ag04-vehicles.js?v=helmet4';
import {RACE_CAR_FINISH} from './car-livery.js';

const FILE=new URL('../../../art/ag07/race-car.glb',import.meta.url);
const IDLE_MS=8000, STEP_MS=500;        // give up after this long without any new data (제안)
const TEAM=['main','secondary','wing','ink','dark','light'];
const ROLES=new Set([...TEAM,...Object.keys(RACE_CAR_FINISH),'tireBand','tireText','mirror-left','mirror-right']);
const DOORSTEP=Array.from({length:7},(_,i)=>'teamClose'+(i+1));   // graphics for the rival right ahead
export const RACE_CAR_GROUPS=['body','bodyClose','bodyNear','bodyFar','front','rear','frontClose','rearClose','frontNear','rearNear','frontFar','rearFar',
  ...Array.from({length:8},(_,i)=>['team'+i,'teamFar'+i]).flat(),...DOORSTEP];

// partner: optional (get)=>Promise for artwork that only fits this car (the
// cockpit). It downloads through the same watch, so either file keeps both alive.
export async function loadRaceCar({partner=null}={}){
  const [groups,base]=await Promise.all([readFile(partner),loadAG04Vehicles()]);
  return groups?{...base,groups,model:'race-car',materials:{...base.materials,...RACE_CAR_FINISH}}:base;
}
// One small painted daylight for the car's own varnish, carbon and metal. three.js
// filters it once and keeps the result; nothing around the car is filmed again.
// Courses without any reflection source used to leave every surface like plastic.
const NIGHT=new Set(['lumen-city']);
export function carDaylight(trackId){
  const night=NIGHT.has(trackId),w=128,h=64,data=new Uint8Array(w*h*4);
  const ramp=(night?[[-1,16,19,26],[-.05,34,38,50],[.02,96,104,132],[.12,52,62,96],[.5,24,32,62],[1,14,20,44]]
    :[[-1,52,55,58],[-.12,78,80,80],[-.01,112,113,110],[.02,236,241,244],[.16,206,224,238],[.45,142,174,203],[1,98,130,166]]);
  for(let y=0;y<h;y++){
    const up=Math.sin(((y+.5)/h-.5)*Math.PI);let k=1;while(k<ramp.length-1&&ramp[k][0]<up)k++;
    const a=ramp[k-1],b=ramp[k],t=Math.max(0,Math.min(1,(up-a[0])/(b[0]-a[0])));
    for(let x=0;x<w;x++){
      const lon=((x+.5)/w)*2*Math.PI,i=(y*w+x)*4;
      // Two broad bright clouds give the long panels a moving edge to reflect.
      const cloud=up>0?Math.max(0,Math.cos(lon-1.1))**6*Math.exp(-(((up-.42)/.16)**2))+Math.max(0,Math.cos(lon-4.0))**8*Math.exp(-(((up-.62)/.14)**2)):0;
      for(let c=0;c<3;c++){const v=a[c+1]+(b[c+1]-a[c+1])*t;data[i+c]=Math.round(v+((night?120:250)-v)*cloud*.75);}
      data[i+3]=255;
    }
  }
  const map=new T.DataTexture(data,w,h);
  map.name='race car daylight';map.colorSpace=T.SRGBColorSpace;map.mapping=T.EquirectangularReflectionMapping;
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// A slow connection is fine as long as data keeps arriving. Idle time is counted
// in short steps, so a busy main thread or a frozen tab is not taken for silence.
export function watchDownloads({idleMs=IDLE_MS,stepMs=STEP_MS}={}){
  let idle=0,stop;
  const abort=new AbortController(),alive=()=>{idle=0;};
  const silent=new Promise((_,no)=>{
    const timer=setInterval(()=>{if((idle+=stepMs)>=idleMs)no(new Error('no new data for '+idleMs+' ms'));},stepMs);
    stop=()=>{clearInterval(timer);abort.abort();};
  });
  silent.catch(()=>{});
  async function get(url){
    const response=await fetch(url,{signal:abort.signal});
    alive();
    if(!response.ok)throw new Error(url+': HTTP '+response.status);
    const reader=response.body?.getReader();
    if(!reader)return response.arrayBuffer();
    const parts=[];let size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if(value.length){alive();parts.push(value);size+=value.length;}
    }
    const all=new Uint8Array(size);let at=0;
    for(const part of parts){all.set(part,at);at+=part.length;}
    return all.buffer;
  }
  return {get,alive,silent,stop};
}
async function readFile(partner){
  const watch=watchDownloads();
  try{
    const other=partner?partner(watch.get).then(value=>{if(!value)throw null;watch.alive();}):null;
    const module=import('../../../vendor/three/loaders/GLTFLoader.js').then(m=>{watch.alive();return m;});
    const [bytes,{GLTFLoader}]=await Promise.race([Promise.all([watch.get(FILE.href),module,other]),watch.silent]);
    return readRaceCar((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){                        // null: the partner has already reported itself
    if(error)console.warn('Blender race car unavailable; keeping the previous car.',error);
    return null;
  }finally{watch.stop();}
}
// Meshes are named 'group|role'. Returns the group table of ag04-vehicles.js.
export function readRaceCar(scene){
  const groups=new Map();
  scene.updateMatrixWorld(true);
  scene.traverse(o=>{
    if(!o.isMesh)return;
    const [group,role]=(o.parent?.userData.name??o.parent?.name??'').includes('|')
      ?(o.parent.userData.name??o.parent.name).split('|'):(o.userData.name??o.name).split('|');
    const {position,normal,color}=o.geometry.attributes,index=o.geometry.index;
    if(!RACE_CAR_GROUPS.includes(group)||!ROLES.has(role)||!position||!normal||!color||!index||index.count%3)
      throw new Error('Unexpected race car part '+group+' '+role);
    const unit=o.matrixWorld.getMaxScaleOnAxis();   // positions are stored in tenths of a millimetre
    const n=position.count,data=new Float32Array(n*6),ao=new Float32Array(n),lo=[9,9,9],hi=[-9,-9,-9];
    for(let i=0;i<n;i++){
      const row=[position.getX(i)*unit,position.getY(i)*unit,position.getZ(i)*unit,normal.getX(i),normal.getY(i),normal.getZ(i)];
      for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],row[k]);hi[k]=Math.max(hi[k],row[k]);}
      data.set(row,i*6);ao[i]=color.getX(i);
    }
    if(![...lo,...hi].every(v=>Math.abs(v)<=3)||data.some(Number.isNaN)||ao.some(Number.isNaN))throw new Error('Damaged race car part '+group+' '+role);
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push({role,vertices:n,indices:index.count,index:index.array,data,ao,bounds:[lo,hi]});
  });
  const missing=RACE_CAR_GROUPS.find(g=>!groups.has(g));
  if(missing)throw new Error('Missing race car group '+missing);
  return groups;
}
