// Aero Field only: Blender-built airport models (tools/aero-models) in place of
// the simple ones of phase 2. Same stations. Pictures only: no collision, light,
// shadow, texture or timer. The lap is cut into sixteen districts of one draw call
// each: near = merged detailed models, far = the simple phase 2 models. THREE.LOD
// picks per camera; the small rear mirror always takes the simple ones.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt,project} from '../../sim/track.js';
import {AIRSIDE_STATIONS,AIRSIDE_TRUCKS,station} from './ag07-aero-field-phase2.js';
import {WALL} from './track-geometry.js';

const FILE=new URL('../../../art/ag07/aero-field-models.glb',import.meta.url);
export const AERO_MODELS=['airliner','hangar-open','hangar-closed','terminal','tower','radar','radio','fuel-truck','gear-tug','gear-power','gear-floodlight'];
const WAIT_MS=8000,DISTRICTS=16;
const GROUND=-.62,PAD=.17;     // terrain top; model pads sit this far above it
export const NEAR_MARGIN=160;   // metres beyond a district's own radius (제안)
const T={mint:0x329ca1,orange:0xd37539,blue:0x406d9c,yellow:0xe7b353,white:0xe3e8e3,asphalt:0x6a7476,concrete:0x9ba19b,line:0xe0b04c,lamp:0x4f86c6,steel:0x647b83};

// Resolves to {name: {position, normal, color, index, slot}[]} or null. A missing,
// late or incomplete file only costs the detail, never the race.
export async function loadAeroModels(){
  let timer;
  try{
    const {GLTFLoader}=await import('../../../vendor/three/loaders/GLTFLoader.js');
    const late=new Promise((_,no)=>{timer=setTimeout(()=>no(new Error('timed out')),WAIT_MS);});
    return readAeroModels((await Promise.race([new GLTFLoader().loadAsync(FILE.href),late])).scene);
  }catch(error){
    console.warn('AG07 airport models unavailable; keeping the simple airfield models.',error);
    return null;
  }finally{clearTimeout(timer);}
}
export function readAeroModels(scene){
  const models={};
  for(const name of AERO_MODELS){
    const node=scene.getObjectByName(name),parts=[];
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color}=o.geometry.attributes,index=o.geometry.index,slot=o.material.name;
      if(!position||!normal||!color||!index||!['paint','accent','ground'].includes(slot))throw new Error('Unexpected model part in '+name);
      parts.push({position,normal,color,index,slot});
    });
    if(!parts.length)throw new Error('Missing airport model '+name);
    models[name]=parts;
  }
  return models;
}

// [model, s, lateral, turn, [scale u,h,v], accent, ground tint]
function placements(){
  const list=[],put=(name,s,lat,turn=0,scale=[1,1,1],accent=T.mint,ground=T.concrete)=>list.push({name,s,lat,turn,scale,accent,ground});
  for(const [kind,s,lat] of AIRSIDE_STATIONS){
    if(kind==='airliner'){const k=s===345?1.23:1;put('airliner',s,lat,s===345?-.3:s===1285?.42:s===1560?-.42:.15,[k,k,k],s===1285?T.orange:s===1560?T.blue:T.mint,s===345?T.asphalt:T.concrete);}
    else if(kind==='terminal')put('terminal',s,lat,Math.PI,[s===930?1:1.2,1,1],s===930?T.mint:T.blue);
    else if(kind==='hangar'){
      if(s===1805){put('hangar-open',s,lat,Math.PI*.86,[1.08,1.05,1.03],T.mint);put('airliner',s,lat,Math.PI*.86,[.62,.62,.62],T.orange,null);}
      else put('hangar-closed',s,lat,Math.PI*.86,[.95,1,1.03],T.orange);
    }
    else if(kind==='workshop')put('hangar-closed',s,lat,Math.PI,[.72,.84,.72],T.blue);
    else if(kind==='tower'||kind==='radar'||kind==='radio')put(kind,s,lat,kind==='tower'?0:.5,[1,1,1],kind==='tower'?T.mint:T.orange);
  }
  for(const [s,lat] of AIRSIDE_TRUCKS)put('fuel-truck',s,lat,Math.PI*.32,[1,1,1],s%2?T.orange:T.mint);
  for(const [name,s,lat,turn,accent] of AIRSIDE_GEAR)put('gear-'+name,s,lat,turn,[1,1,1],accent??T.mint);
  return list;
}
export const REPLACED=new Set(['airliner','terminal','hangar','workshop','tower','radar','radio','truck']);
// Small equipment between the big pieces (제안).
export const AIRSIDE_GEAR=[
 ['power',318,-45,.6],['tug',372,-47,-.2,T.orange],['floodlight',410,-58,1.2],['power',462,-44,.2],
 ['tug',700,-45,.2],['power',655,-44,0],['floodlight',905,-66,1.4],
 ['tug',965,-40,.1,T.orange],['power',985,-44,.5],['tug',1030,-46,0],['floodlight',1052,-64,1.4],['power',1110,-41,1],
 ['floodlight',1258,66,-1.4],['tug',1318,45,.2],['power',1340,48,.5],['tug',1385,46,.1,T.orange],['floodlight',1455,68,-1.5],['power',1470,47,.3],['tug',1520,46,.2],['power',1592,48,.8],
 ['tug',1712,-41,.1],['power',1766,-42,.4],['floodlight',1780,-64,1.4],['tug',1846,-40,.3,T.orange],['power',1870,-46,.4],['floodlight',1900,-64,1.4],['tug',1975,-41,.1],['power',2030,-45,.2],
 ['tug',2110,-42,.1,T.orange],['floodlight',2150,-56,1.4],['power',2300,-42,.4],['tug',2385,-41,.2],['power',2430,-42,.3],['floodlight',2445,-54,1.4],
];
// Paved links [from s, to s, lateral from, lateral to, width] and cross spurs [s, lateral from, to, width].
export const AIRSIDE_LINKS=[[392,552,-40,-60,16],[698,905,-60,-50,16],[905,1125,-50,-46,18],[1225,1640,54,54,20],[1640,2240,-46,-46,18],[2240,2490,-46,-42,16],[1228,1524,-36,-36,9]];
export const AIRSIDE_SPURS=[[1095,-26,-46,9],[1770,-26,-46,9],[2075,-26,-46,9],[2260,-26,-46,9]];

const MIRROR_FAR=200;          // only the 240x80 rear mirror sees less far than this
class DistrictLOD extends THREE.LOD{
  update(camera){
    if(camera.far>=MIRROR_FAR)return super.update(camera);
    this.levels[0].object.visible=false;this.levels[1].object.visible=true;
  }
}
// Growing vertex store for one near district: flat phase 2 pieces, paving, models.
function store(){
  const pos=[],nor=[],col=[],idx=[],colour=new THREE.Color(),m=new THREE.Matrix4(),n=new THREE.Matrix3(),v=new THREE.Vector3();
  return {
    flat({pos:p,col:c}){                      // unindexed triangles of the phase 2 painter
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.computeVertexNormals();
      const a=g.attributes.normal.array,at=pos.length/3;for(let i=0;i<p.length;i++){pos.push(p[i]);nor.push(a[i]);col.push(c[i]);}
      for(let i=0;i<p.length/3;i++)idx.push(at+i);
    },
    paving(corners,tint){                     // horizontal quad facing up on either side of the course
      const [a,b,c]=corners;if((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])<0)corners=[...corners].reverse();
      colour.set(tint);const at=pos.length/3;
      for(const p of corners){pos.push(...p);nor.push(0,1,0);col.push(colour.r,colour.g,colour.b);}
      idx.push(at,at+1,at+2,at,at+2,at+3);
    },
    model(parts,f,scale,accent,ground){
      const o=f(0,PAD,0),e=[f(1,PAD,0),f(0,PAD+1,0),f(0,PAD,1)].map((p,i)=>p.map((x,j)=>(x-o[j])*scale[i]));
      m.set(e[0][0],e[1][0],e[2][0],o[0],e[0][1],e[1][1],e[2][1],o[1],e[0][2],e[1][2],e[2][2],o[2],0,0,0,1);n.getNormalMatrix(m);
      for(const part of parts){
        if(part.slot==='ground'&&ground===null)continue;
        colour.set(part.slot==='accent'?accent:part.slot==='ground'?ground:0xffffff);const at=pos.length/3;
        for(let i=0;i<part.position.count;i++){
          v.fromBufferAttribute(part.position,i).applyMatrix4(m);pos.push(v.x,v.y,v.z);
          v.fromBufferAttribute(part.normal,i).applyMatrix3(n).normalize();nor.push(v.x,v.y,v.z);
          col.push(part.color.getX(i)*colour.r,part.color.getY(i)*colour.g,part.color.getZ(i)*colour.b);
        }
        for(let i=0;i<part.index.count;i++)idx.push(at+part.index.getX(i));
      }
    },
    build(){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      g.setIndex(pos.length/3>65535?new THREE.Uint32BufferAttribute(idx,1):new THREE.Uint16BufferAttribute(idx,1));g.computeBoundingSphere();
      return g;
    },
  };
}
// Taxiway pieces follow the course line, and stop wherever they would come near any part of it.
function pave(track,at){
  const point=(s,lat,h)=>{const p=poseAt(track,s);return [p.x-Math.sin(p.heading)*lat,GROUND+h,p.y+Math.cos(p.heading)*lat];};
  const free=([x,,z])=>{const q=project(track,x,z);return Math.abs(q.lateral)>q.halfWidth+track.grass+WALL.thickness+1.5;};
  const strip=(s,S,a,A,w,W,h,tint)=>{                  // quad from (s,a) to (S,A), half widths w, W
    const c=[point(s,a-w,h),point(S,A-W,h),point(S,A+W,h),point(s,a+w,h)],mid=[0,1,2].map(i=>(c[0][i]+c[2][i])/2);
    const turn=(p,q,r)=>(q[0]-p[0])*(r[2]-p[2])-(q[2]-p[2])*(r[0]-p[0]);
    if([...c,mid].every(free)&&turn(...c.slice(0,3))*turn(c[2],c[3],c[0])>0)at(s).paving(c,tint);
  };
  for(const [from,to,a,A,width] of AIRSIDE_LINKS){
    const n=Math.ceil((to-from)/12),S=i=>from+(to-from)*i/n,L=i=>a+(A-a)*i/n;
    for(let i=0;i<n;i++){
      strip(S(i),S(i+1),L(i),L(i+1),width/2,width/2,.10,T.asphalt);
      strip(S(i),S(i+1),L(i),L(i+1),.16,.16,.14,T.line);
      for(const e of [-1,1])strip(S(i),S(i+1),L(i)+e*(width/2-.7),L(i+1)+e*(width/2-.7),.1,.1,.14,T.white);
    }
  }
  for(const [s,a,A,width] of AIRSIDE_SPURS){
    const lo=Math.min(a,A),hi=Math.max(a,A);if(hi-lo<1)continue;
    strip(s-width/2,s+width/2,(lo+hi)/2,(lo+hi)/2,(hi-lo)/2,(hi-lo)/2,.12,T.asphalt);
    strip(s-.16,s+.16,(lo+hi)/2,(lo+hi)/2,(hi-lo)/2,(hi-lo)/2,.15,T.line);
  }
}
export function installAeroModels({root,material,track,models,dress}){
  const far=dress(track,undefined,DISTRICTS,true),kept=dress(track,kind=>REPLACED.has(kind),DISTRICTS),near=kept.map(p=>{const s=store();s.flat(p.raw);return s;});
  const at=s=>near[Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS))];
  pave(track,at);
  for(const p of placements())at(p.s).model(models[p.name],station(track,p.s,p.lat,p.turn),p.scale,p.accent,p.ground);
  near.forEach((s,i)=>{
    const detail=new THREE.Mesh(s.build(),material),simple=far[i].build('district-'+i,material),lod=new DistrictLOD(),{center,radius}=detail.geometry.boundingSphere;
    detail.name='ag07-aero3-district-'+i;lod.name='ag07-aero3-lod-'+i;
    lod.position.copy(center);
    for(const m of [detail,simple]){m.position.copy(center).negate();m.updateMatrix();m.matrixAutoUpdate=false;}
    lod.addLevel(detail,0);lod.addLevel(simple,radius+NEAR_MARGIN);
    lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
  });
}
