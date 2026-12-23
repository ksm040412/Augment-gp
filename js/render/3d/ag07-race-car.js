// Blender race car (tools/race-car-models): bodies, wheels and team graphics in
// one GLB with baked ambient shade. Pictures only: chassis size, wheel pivots,
// collision and camera stay with the game. A missing, late or damaged file
// leaves the previous AG04 car in place and the race goes on.
import {loadAG04Vehicles} from './ag04-vehicles.js?v=helmet4';
import {RACE_CAR_FINISH} from './car-livery.js';

const FILE=new URL('../../../art/ag07/race-car.glb',import.meta.url);
const IDLE_MS=8000, STEP_MS=500;        // give up after this long without any new data (제안)
const TEAM=['main','secondary','wing','ink','dark','light'];
const ROLES=new Set([...TEAM,...Object.keys(RACE_CAR_FINISH),'tireBand','tireText','mirror-left','mirror-right']);
export const RACE_CAR_GROUPS=['body','bodyNear','bodyFar','front','rear','frontNear','rearNear','frontFar','rearFar',
  ...Array.from({length:8},(_,i)=>['team'+i,'teamFar'+i]).flat()];

// partner: optional (get)=>Promise for artwork that only fits this car (the
// cockpit). It downloads through the same watch, so either file keeps both alive.
export async function loadRaceCar({partner=null}={}){
  const [groups,base]=await Promise.all([readFile(partner),loadAG04Vehicles()]);
  return groups?{...base,groups,model:'race-car',materials:{...base.materials,...RACE_CAR_FINISH}}:base;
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
  scene.traverse(o=>{
    if(!o.isMesh)return;
    const [group,role]=(o.parent?.userData.name??o.parent?.name??'').includes('|')
      ?(o.parent.userData.name??o.parent.name).split('|'):(o.userData.name??o.name).split('|');
    const {position,normal,color}=o.geometry.attributes,index=o.geometry.index;
    if(!RACE_CAR_GROUPS.includes(group)||!ROLES.has(role)||!position||!normal||!color||!index||index.count%3)
      throw new Error('Unexpected race car part '+group+' '+role);
    const n=position.count,data=new Float32Array(n*6),ao=new Float32Array(n),lo=[9,9,9],hi=[-9,-9,-9];
    for(let i=0;i<n;i++){
      const row=[position.getX(i),position.getY(i),position.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i)];
      for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],row[k]);hi[k]=Math.max(hi[k],row[k]);}
      data.set(row,i*6);ao[i]=color.getX(i);
    }
    if(![...lo,...hi].every(v=>Math.abs(v)<=5)||data.some(Number.isNaN)||ao.some(Number.isNaN))throw new Error('Damaged race car part '+group+' '+role);
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push({role,vertices:n,indices:index.count,index:index.array,data,ao,bounds:[lo,hi]});
  });
  const missing=RACE_CAR_GROUPS.find(g=>!groups.has(g));
  if(missing)throw new Error('Missing race car group '+missing);
  return groups;
}
