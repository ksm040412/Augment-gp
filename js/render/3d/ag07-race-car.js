// Blender race car (tools/race-car-models): bodies, wheels and team graphics in
// one GLB with baked ambient shade. Pictures only: chassis size, wheel pivots,
// collision and camera stay with the game. A missing, late or damaged file
// leaves the previous AG04 car in place and the race goes on.
import {loadAG04Vehicles} from './ag04-vehicles.js?v=helmet4';
import {RACE_CAR_FINISH} from './car-livery.js';

const FILE=new URL('../../../art/ag07/race-car.glb',import.meta.url);
const WAIT_MS=8000;                     // (제안)
const TEAM=['main','secondary','wing','ink','dark','light'];
const ROLES=new Set([...TEAM,...Object.keys(RACE_CAR_FINISH),'tireBand','tireText','mirror-left','mirror-right']);
export const RACE_CAR_GROUPS=['body','bodyNear','bodyFar','front','rear','frontNear','rearNear','frontFar','rearFar',
  ...Array.from({length:8},(_,i)=>['team'+i,'teamFar'+i]).flat()];

// partner: optional promise for artwork that only fits this car (the cockpit).
export async function loadRaceCar({partner=null}={}){
  const [base,groups]=await Promise.all([loadAG04Vehicles(),readFile(partner)]);
  return groups?{...base,groups,model:'race-car',materials:{...base.materials,...RACE_CAR_FINISH}}:base;
}
async function readFile(partner){
  let timer;
  try{
    const late=new Promise((_,no)=>{timer=setTimeout(()=>no(new Error('timed out')),WAIT_MS);});
    const load=async()=>{
      const {GLTFLoader}=await import('../../../vendor/three/loaders/GLTFLoader.js');
      return new GLTFLoader().loadAsync(FILE.href);
    };
    const [file,other]=await Promise.race([Promise.all([load(),partner??true]),late]);
    if(!other)return null;              // already reported by its own loader
    return readRaceCar(file.scene);
  }catch(error){
    console.warn('Blender race car unavailable; keeping the previous car.',error);
    return null;
  }finally{clearTimeout(timer);}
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
