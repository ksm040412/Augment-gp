// Test-only mixture of actual shipped AG07 scenery. Extract whole source
// props, not arbitrary fragments. Tessellation adds real non-overlapping
// surface triangles only when the original low-poly assets cannot reach
// the independent triangle stress target.
import * as T from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
import {buildTrack} from '../sim/track.js';
import {installAeroFieldPhase2} from '../render/3d/ag07-aero-field-phase2.js';
const MAX_OBJECTS=1800;
const courseURL=name=>new URL('../../art/ag07/courses/'+name+'.glb',import.meta.url).href;
function extract(mesh,first,count,name,width,height){
  const g=mesh.geometry,a=g.attributes,ix=g.index,faces=[];
  for(let f=first;f<first+count;f++){
    const vs=[];
    for(let k=0;k<3;k++){
      const i=ix?ix.getX(f*3+k):f*3+k;
      if(i>=a.position.count)throw Error('부하 모델 범위 오류: '+name);
      vs.push({p:new T.Vector3().fromBufferAttribute(a.position,i),n:new T.Vector3().fromBufferAttribute(a.normal,i),c:new T.Vector3().fromBufferAttribute(a.color,i)});
    }
    faces.push(vs);
  }
  const bounds=new T.Box3().setFromPoints(faces.flatMap(f=>f.map(v=>v.p))),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
  if(!size.x||!size.y||!size.z||name==='cliff'&&(size.x<80||size.y<15)||name.startsWith('tree')&&(size.y<4||size.y>40)||name==='rock'&&(size.x<2||size.x>5))throw Error('부하 모델 크기/버전 오류: '+name);
  const scale=width/Math.max(size.x,size.z),sy=height/size.y;
  for(const f of faces)for(const v of f){
    v.p.set((v.p.x-center.x)*scale,(v.p.y-bounds.min.y)*sy,(v.p.z-center.z)*scale);
    v.n.set(v.n.x/scale,v.n.y/sy,v.n.z/scale).normalize();
  }
  return {faces,material:mesh.material.clone(),name};
}
export async function scenerySources(){
  const loader=new GLTFLoader(),sources=[];
  for(const [file,defs] of [['ridge-park',[[7500,20,'tree-a',2.5,4.8],[7540,20,'tree-b',2.6,4.4]]],['red-quarry',[[11717,8,'rock',2.8,1.6],[10792,253,'cliff',3.4,2.8],[11045,36,'building',3.6,3.8]]]]){
    const root=(await loader.loadAsync(courseURL(file))).scene;
    try{let mesh;root.traverse(o=>{if(!mesh&&o.isMesh)mesh=o;});if(!mesh)throw Error(file);
      for(const def of defs)sources.push(extract(mesh,...def));
    }finally{root.traverse(o=>{o.geometry?.dispose();if(o.isMesh)o.material.dispose();});}
  }
  // Original procedural aero district already shipped with the game. Its
  // feature boundaries identify entire buildings; the first fence follows
  // the marked features in sector 0 (40m rails/posts/mesh, excluding ads).
  const def=(await (await fetch('./data/ag07-courses.json')).json()).tracks['aero-field'];
  const kit=installAeroFieldPhase2({scene:new T.Scene(),track:buildTrack(def)});
  try{
    const sector=kit.root.children[0],features=sector.userData.features;
    const first=Math.max(...features.map(f=>f.first+f.count))/3;
    sources.push(extract(sector,first,160,'fence',3.7,2.5));
    for(const kind of ['terminal','hangar']){
      const mesh=kit.root.children.find(m=>m.userData.features.some(f=>f.kind===kind));
      const f=mesh.userData.features.find(f=>f.kind===kind);
      sources.push(extract(mesh,f.first/3,f.count/3,kind,3.8,3.3));
    }
  }finally{kit.dispose();}
  return sources;
}
// Same face surface, interpolated original vertex attributes; no overlapping
// triangles or giant screen-filling polygon. Only source props are replicated.
function tessellate(faces,n){
  const positions=[],normals=[],colors=[],indices=[];
  for(const f of faces){
    const rows=[];
    for(let u=0;u<=n;u++){
      rows.push(positions.length/3);
      for(let v=0;v<=n-u;v++){
        const x=u/n,y=v/n,z=1-x-y;
        for(const [key,arr] of [['p',positions],['n',normals],['c',colors]]){
          const p=f[0][key],q=f[1][key],r=f[2][key];
          arr.push(p.x*z+q.x*x+r.x*y,p.y*z+q.y*x+r.y*y,p.z*z+q.z*x+r.z*y);
        }
      }
    }
    for(let u=0;u<n;u++)for(let v=0;v<n-u;v++){
      const a=rows[u]+v,b=rows[u+1]+v,c=a+1;indices.push(a,b,c);
      if(v<n-u-1)indices.push(c,b,b+1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeBoundingSphere();return g;
}
function slotsFor(camera){
  const tan=Math.tan(camera.fov*Math.PI/360)*camera.aspect,slots=[];
  // Rows across both sides of the field, each prop separated 4.4m. At the
  // heavy draw stages distant rows extend further, never below ground.
  for(let d=18;d<=260;d+=4.6){
    const max=d*tan*.82,min=Math.max(7,d*tan*.16);
    for(let x=min+2;x<=max;x+=4.4)for(const sign of [-1,1])slots.push({x:sign*x,z:-d,angle:(slots.length*2.399963)%6.28});
  }
  return slots.map((v,i)=>({...v,order:(i*.618033988749895)%1})).sort((a,b)=>a.order-b.order).slice(0,MAX_OBJECTS);
}
export function createSceneryLoad(sources,kind){
  const group=new T.Group();group.name='gpu-test-visible-mixed-scenery';
  const draw=kind==='draw'||kind==='combined'||kind==='heat',N=sources.length;
  const geos=new Map(),meshes=[],batches=[],unique=[],dummy=new T.Object3D(),dir=new T.Vector3();
  let fixedBudget=false;
  let addedCalls=0,addedTriangles=0,uniqueDraws=0,repeatDraws=0,objects=0,mixCounts={},slots=[],lastAspect=0,lastKey='',planned=0,prepared=false,locked=false,lockedPer=0,lastPer=0;
  const densityBySource=Array.from({length:N},()=>new Set([1])),uploaded=Array.from({length:N},()=>new Set()),warmMeshes=[],nearestCache=new Map();
  const geometry=(i,n)=>{
    if(locked){const set=uploaded[i].size?uploaded[i]:densityBySource[i];if(!set.has(n)){const k=i+':'+n;if(!nearestCache.has(k))nearestCache.set(k,[...set].sort((a,b)=>Math.abs(a-n)-Math.abs(b-n))[0]);n=nearestCache.get(k);}}
    const key=i+':'+n;
    if(!geos.has(key)){const g=tessellate(sources[i].faces,n);g.userData={density:n};geos.set(key,g);densityBySource[i].add(n);}
    return geos.get(key);
  };
  const uniqueObjects=new Map(),lockedUnique=new Map(),orderedCounts=new Map();
  let lockedShared=[];
  function uniqueGeometry(i,n,j){
    const id=i+':'+j;
    let variants=uniqueObjects.get(id);
    if(locked){
      if(!variants)return geometry(i,n);
      if(!draw)return variants.last; // preserve triangle-series fixed unique props
      // Only genuinely uploaded variants may be selected after lock.
      const available=[...variants.byDensity].filter(([,g])=>g.userData.uploadedUnique);
      if(!available.length)return geometry(i,n);
      const closest=available.sort((a,b)=>Math.abs(a[0]-n)-Math.abs(b[0]-n)||a[0]-b[0])[0];
      return closest[1];
    }
    if(!variants){variants={byDensity:new Map(),last:null,source:i};uniqueObjects.set(id,variants);}
    const makeUnique=density=>{
      const key='u:'+i+':'+density+':'+j;
      if(!geos.has(key)){
        const g=geometry(i,density).clone();
        g.scale(.87+(j%7)*.036,.88+(j%5)*.059,.89+(j%6)*.04);
        g.userData={...g.userData,unique:true};geos.set(key,g);
      }
      const g=geos.get(key);variants.byDensity.set(density,g);return g;
    };
    variants.last=makeUnique(n);
    // Draw-series props need lower densities as more become visible. Keep
    // their unique shape and prewarm two bounded lower-detail variants.
    if(draw){
      if(fixedBudget){for(const scale of [.35,.55,.75])makeUnique(Math.max(1,Math.floor(n*scale)));}
      else {makeUnique(Math.max(1,Math.floor(n*.8)));makeUnique(Math.max(1,Math.floor(n*.6)));}
    }
    return variants.last;
  }
  function record(){const count=this.isInstancedMesh?this.count:1;if(!this.geometry.userData.unique)uploaded[this.userData.source].add(this.geometry.userData.density);else this.geometry.userData.uploadedUnique=true;addedCalls++;addedTriangles+=this.geometry.index.count/3*count;objects+=count;
    if(this.geometry.userData.unique)uniqueDraws+=count;else repeatDraws+=count;
    const name=sources[this.userData.source].name;mixCounts[name]=(mixCounts[name]||0)+count;
  }
  const make=(i,instanced=false,distinct=false)=>{const m=instanced?new T.InstancedMesh(geometry(i,1),sources[i].material,MAX_OBJECTS):new T.Mesh(geometry(i,1),sources[i].material);m.visible=false;m.userData={source:i,unique:distinct};m.onBeforeRender=record;group.add(m);meshes.push(m);return m;};
  // Fixed 2 instanced batches per source and two genuinely independent
  // geometries per source; draw mode submits individual objects instead.
  if(draw){for(let j=0;j<MAX_OBJECTS;j++)unique.push(make(j%N,false,j<16||j%30===0));}
  else for(let i=0;i<N;i++){batches.push([make(i,true),make(i,true)]);unique.push(make(i,false,true),make(i,false,true));}
  function position(camera){
    if(lastAspect!==camera.aspect){slots=slotsFor(camera);lastAspect=camera.aspect;lastKey='';}
    camera.getWorldDirection(dir);group.position.set(camera.position.x,0,camera.position.z);group.rotation.y=Math.atan2(-dir.x,-dir.z);
  }
  const transform=(o,v)=>{o.position.set(v.x,0,v.z);o.rotation.y=v.angle;};
  // Deterministically assign extra triangles evenly to individual props,
  // varying density by source face count, not all from one tessellated rock.
  function levels(i,per){const faces=sources[i].faces.length,lo=Math.max(1,Math.min(96,Math.floor(Math.sqrt(per/faces)))),hi=Math.min(96,lo+1),a=faces*lo*lo,b=faces*hi*hi;return {lo,hi,fraction:b===a?0:Math.max(0,Math.min(1,(per-a)/(b-a)))};}
  // A-C map tiers can start with only a few extra draws because the fixed
  // baseline is itself near 300 calls. Later the baseline falls sharply.
  // Choose actual pre-uploaded geometry pairs, not rounded unavailable LODs.
  function balancedMap(count,delta,per){
    const candidates=[];
    let total=0;
    for(let j=0;j<count;j++){
      const m=unique[j],i=j%N;
      let options=m.userData.unique?lockedUnique.get(i+':'+j):null;
      if(!options?.length)options=lockedShared[i];
      const lo=options.findLast(g=>g.index.count/3<=per)??options[0],hi=options.find(g=>g.index.count/3>=per)??options.at(-1);
      const step=(hi.index.count-lo.index.count)/3;
      m.geometry=lo;total+=lo.index.count/3;
      candidates.push({m,hi,step});
    }
    // Distribute high LODs across the field rather than clumping them.
    let remaining=delta-total;
    const skipped=[];
    if(!orderedCounts.has(count))orderedCounts.set(count,Array.from({length:count},(_,j)=>j).sort((a,b)=>(a*.61803398875)%1-(b*.61803398875)%1));
    for(const j of orderedCounts.get(count)){
      const item=candidates[j];
      if(item.step>0&&item.step<=remaining){item.m.geometry=item.hi;remaining-=item.step;}
      else if(item.step>0)skipped.push(item);
    }
    const nearest=skipped.reduce((best,item)=>!best||Math.abs(item.step-remaining)<Math.abs(best.step-remaining)?item:best,null);
    if(nearest&&Math.abs(nearest.step-remaining)<Math.abs(remaining))nearest.m.geometry=nearest.hi;
  }
  function configure(camera,base,target){
    fixedBudget=(kind==='combined'||kind==='heat')&&[800000,1000000,1500000,2000000,3000000].includes(target.tris)&&[300,350,400,500,600].includes(target.calls);
    position(camera);const delta=Math.max(0,target.tris-base.tris);
    const count=draw?Math.min(slots.length,Math.max(0,Math.round(target.calls-base.calls))):Math.min(slots.length,locked&&lockedPer?Math.max(N*5,Math.round(delta/lockedPer)):480);
    if(!count||!delta){for(const m of meshes)m.visible=false;planned=0;lastKey='';return;}
    // Freeze density buckets at 1% load increments to reduce calibration
    // churn during driving. Actual full-frame stats remain authoritative.
    const per=Math.round(delta/count/8)*8,key=count+':'+per;
    if(lastKey===key)return;lastKey=key;planned=count;lastPer=per;
    // A terminal/hangar may have more original faces than the target
    // average per prop. Lower the density of the smaller props instead of
    // overshooting the 1m draw-series target at the upper call count.
    let lower=0,upper=per;
    for(let k=0;k<18;k++){
      const p=(lower+upper)/2;
      const avg=sources.reduce((sum,src)=>sum+Math.max(src.faces.length,p),0)/N;
      if(avg>per)upper=p;else lower=p;
    }
    const specs=sources.map((_,i)=>levels(i,(lower+upper)/2));
    if(!prepared&&!locked){
      for(let i=0;i<N;i++){
        const {lo,hi}=specs[i];
        if(fixedBudget){
          for(const n of new Set([1,...[.25,.45,.65,.8,1].map(x=>Math.max(1,Math.floor(lo*x))),hi,Math.min(96,hi+2)]))geometry(i,n);
        }else for(let n=Math.max(1,Math.floor(lo*.6));n<=Math.min(96,hi+2);n++)geometry(i,n);
      }
    }
    if(draw){
      if(fixedBudget&&locked)balancedMap(count,delta,(lower+upper)/2);
      for(let j=0;j<unique.length;j++){
        const m=unique[j];m.visible=j<count;if(!m.visible)continue;
        const i=j%N,s=specs[i],n=((j/N*.61803398875)%1)<s.fraction?s.hi:s.lo;
        if(!fixedBudget||!locked)m.geometry=m.userData.unique?uniqueGeometry(i,n,j):geometry(i,n);transform(m,slots[Math.floor(j*slots.length/count)]);
      }
    }else{
      let cursor=0;
      for(let i=0;i<N;i++){
        const total=Math.floor(count/N)+(i<count%N?1:0),s=specs[i];
        const high=Math.max(1,Math.min(total-3,Math.round(total*s.fraction))),low=total-high-2;
        for(const [k,n,c] of [[0,s.lo,low],[1,s.hi,high]]){
          const m=batches[i][k];m.geometry=geometry(i,n);m.count=c;m.visible=c>0;
          for(let j=0;j<c;j++,cursor++){const v=slots[Math.floor(cursor*slots.length/count)];dummy.position.set(v.x,0,v.z);dummy.rotation.y=v.angle;dummy.updateMatrix();m.setMatrixAt(j,dummy.matrix);}
          m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();
        }
        for(let j=0;j<2;j++,cursor++){const m=unique[i*2+j];m.geometry=uniqueGeometry(i,s.lo,j);transform(m,slots[Math.floor(cursor*slots.length/count)]);m.visible=true;}
      }
    }
    prepared=true;
  }
  return {group,configure,
    // Upload the prepared shared variants in a visible preparation-only
    // render. Afterwards no new geometry buffers are generated or selected
    // outside what was actually submitted in preparation.
    prepareUpload(){
      let j=0;
      const upload=(i,g)=>{
        const m=new T.Mesh(g,sources[i].material);m.userData.source=i;m.onBeforeRender=record;
        const v=slots[Math.floor(j++*slots.length/Math.max(64,N*8))%slots.length];transform(m,v);m.scale.setScalar(.85);group.add(m);warmMeshes.push(m);
      };
      for(let i=0;i<N;i++)for(const n of densityBySource[i])upload(i,geometry(i,n));
      // The unique geometry buffers are separate from the shared ones.
      // Render all prebuilt lower-LOD variants only during preparation.
      if(draw)for(const v of uniqueObjects.values())for(const g of v.byDensity.values())upload(v.source,g);
    },
    finishUpload(){for(const m of warmMeshes)m.removeFromParent();warmMeshes.length=0;},
    lock(){
      locked=true;lockedPer=lastPer;
      if(fixedBudget){
        const byTriangles=(a,b)=>a.index.count-b.index.count;
        lockedShared=sources.map((_,i)=>[...(uploaded[i].size?uploaded[i]:densityBySource[i])].map(n=>geos.get(i+':'+n)).filter(Boolean).sort(byTriangles));
        for(const [id,v] of uniqueObjects)lockedUnique.set(id,[...v.byDensity.values()].filter(g=>g.userData.uploadedUnique).sort(byTriangles));
      }
    },begin(){addedCalls=addedTriangles=uniqueDraws=repeatDraws=objects=0;mixCounts={};},
    counts:(detailed=false)=>({calls:addedCalls,tris:addedTriangles,rocks:planned,objects,unique:uniqueDraws,repeated:repeatDraws,mix:{...mixCounts},geometryBytes:detailed?[...geos.values()].reduce((s,g)=>s+g.index.array.byteLength+Object.values(g.attributes).reduce((a,v)=>a+v.array.byteLength,0),0):null}),dispose(){
    group.removeFromParent();for(const m of meshes)if(m.isInstancedMesh)m.dispose();for(const g of geos.values())g.dispose();for(const s of sources)s.material.dispose();
  }};
}
