// GPU lab only. Use a closed, eight-face rock from the existing Red Quarry
// Blender scenery (triangles 11717–11724). No replacement asset, no new shader,
// no hidden geometry. Tessellation subdivides each actual face without changing
// the outline: workload comes from visible rock geometry, not stacked faces.
import * as T from '../../vendor/three/three.module.js';
import {GLTFLoader} from '../../vendor/three/loaders/GLTFLoader.js';
const ROCK_FIRST=11717,ROCK_FACES=8,MAX_ROCKS=480;
export async function rockSource(){
  const model=(await new GLTFLoader().loadAsync(new URL('../../art/ag07/courses/red-quarry.glb',import.meta.url).href)).scene;
  let mesh;model.traverse(o=>{if(!mesh&&o.isMesh)mesh=o;});
  if(!mesh||mesh.geometry.index.count<(ROCK_FIRST+ROCK_FACES)*3)throw Error('부하용 기존 바위 모델을 읽을 수 없습니다.');
  const g=mesh.geometry,a=g.attributes,ix=g.index;
  const faces=[];
  for(let f=ROCK_FIRST;f<ROCK_FIRST+ROCK_FACES;f++){
    const vs=[];for(let k=0;k<3;k++){
      const i=ix.getX(f*3+k);
      vs.push({p:new T.Vector3().fromBufferAttribute(a.position,i),n:new T.Vector3().fromBufferAttribute(a.normal,i),c:new T.Vector3().fromBufferAttribute(a.color,i)});
    }faces.push(vs);
  }
  const bounds=new T.Box3().setFromPoints(faces.flatMap(f=>f.map(v=>v.p))),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
  if(size.x<2||size.x>5||size.y<1||size.y>3||size.z<2||size.z>5)throw Error('바위 모델 버전이 달라졌습니다.');
  for(const f of faces)for(const v of f){v.p.x=(v.p.x-center.x)*.82;v.p.y=(v.p.y-bounds.min.y)*1.5;v.p.z=(v.p.z-center.z)*.82;}
  const material=mesh.material.clone();mesh.geometry.dispose();mesh.material.dispose();
  return {faces,material};
}
function tessellate(faces,n){
  const positions=[],normals=[],colors=[],indices=[];
  for(const f of faces){
    const base=positions.length/3,rows=[];
    for(let u=0;u<=n;u++){
      rows.push(positions.length/3);
      for(let v=0;v<=n-u;v++){
        const x=u/n,y=v/n,z=1-x-y;
        for(const [key,arr] of [['p',positions],['n',normals],['c',colors]]){
          const p=f[0][key],q=f[1][key],r=f[2][key];arr.push(p.x*z+q.x*x+r.x*y,p.y*z+q.y*x+r.y*y,p.z*z+q.z*x+r.z*y);
        }
      }
    }
    for(let u=0;u<n;u++)for(let v=0;v<n-u;v++){
      const a=rows[u]+v,b=rows[u+1]+v,c=a+1;indices.push(a,b,c);
      if(v<n-u-1)indices.push(c,b,b+1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeBoundingSphere();return g;
}
export const trianglesFor=n=>ROCK_FACES*n*n;
// The camera-relative *world* arrangement is deterministic and distributed
// over both sides of its forward frustum. Objects have 2.6m–3m width and real
// height, are spaced rather than piled up, retain ordinary fog/depth/culling,
// and the centre corridor remains clear. A moving artificial stress fixture,
// not proposed scenery. Only the main pass receives the additional load.
function rockSlots(camera){
  const tan=Math.tan(camera.fov*Math.PI/360)*camera.aspect,slots=[];
  for(let d=18;d<=178;d+=4.1){
    const max=d*tan*.86,min=Math.max(5,d*tan*.16);
    for(let x=min+1.5;x<=max;x+=3.5)for(const sign of [-1,1])slots.push({x:sign*x,z:-d,angle:(slots.length*2.399963)%6.28});
  }
  // Low-discrepancy sample across all rows, not a clump nearest the camera.
  return slots.map((v,i)=>({...v,order:(i*.618033988749895)%1})).sort((a,b)=>a.order-b.order);
}
export function createRockLoad(source,kind){
  const group=new T.Group();group.name='gpu-test-visible-rocks';
  const geos=new Map(),meshes=[],dummy=new T.Object3D(),dir=new T.Vector3();
  let addedCalls=0,addedTriangles=0,slots=[],lastAspect=0,planned=0,lastKey='',density=0;
  const geometry=n=>{if(!geos.has(n))geos.set(n,tessellate(source.faces,n));return geos.get(n);};
  const countOf=m=>m.isInstancedMesh?m.count:1;
  const record=function(){addedCalls++;addedTriangles+=this.geometry.index.count/3*countOf(this);};
  // Prebuild all variants potentially used by calibration before sampling.
  // Bounded 1..48; the browser's renderer uploads only selected variants.
  if(kind==='draw')for(let n=1;n<=48;n++)geometry(n);
  const max=kind==='draw'?MAX_ROCKS:8;
  for(let i=0;i<max;i++){
    const o=kind==='draw'?new T.Mesh(geometry(1),source.material):new T.InstancedMesh(geometry(1),source.material,MAX_ROCKS);
    o.visible=false;o.onBeforeRender=record;group.add(o);meshes.push(o);
  }
  function position(camera){
    if(lastAspect!==camera.aspect){slots=rockSlots(camera);lastAspect=camera.aspect;lastKey='';}
    camera.getWorldDirection(dir);group.position.set(camera.position.x,0,camera.position.z);
    group.rotation.y=Math.atan2(-dir.x,-dir.z);
    // Keep the additional rocks in the actual camera's layer 0. The rear
    // mirror still executes exactly its ordinary render/update cadence.
  }
  function prepareDraw(camera){
    if(kind!=='draw')return;
    position(camera);
    // One real, visible calibration frame uploads every shared density.
    // This is before the timed 3s warm-up, never part of the sample.
    for(let i=0;i<meshes.length;i++){
      const o=meshes[i],v=slots[Math.floor(i*slots.length/48)];
      o.visible=i<48;if(o.visible){o.geometry=geometry(i+1);o.position.set(v.x,0,v.z);o.rotation.y=v.angle;}
    }
    planned=48;lastKey='';
  }
  function configure(camera,base,target){
    position(camera);
    const maxSlots=Math.min(MAX_ROCKS,slots.length);
    let delta=Math.max(0,target.tris-base.tris),count,lo,hi,mix;
    if(kind==='draw'){
      count=Math.min(maxSlots,Math.max(0,Math.round(target.calls-base.calls)));
      if(!count){for(const o of meshes)o.visible=false;planned=0;lastKey='';return;}
      lo=Math.max(1,Math.min(48,Math.floor(Math.sqrt(delta/(ROCK_FACES*count)))));
      hi=Math.min(48,lo+1);
      mix=hi===lo?0:Math.max(0,Math.min(count,Math.round((delta-trianglesFor(lo)*count)/(trianglesFor(hi)-trianglesFor(lo)))));
      const key=count+':'+lo+':'+mix;
      if(lastKey===key)return;lastKey=key;
      for(const o of meshes)o.visible=false;
      // Interleave high-density versions across the whole field.
      for(let i=0;i<count;i++){
        const o=meshes[i],v=slots[Math.floor(i*slots.length/count)];
        o.geometry=geometry(Math.floor((i+1)*mix/count)>Math.floor(i*mix/count)?hi:lo);o.position.set(v.x,0,v.z);o.rotation.y=v.angle;o.visible=true;
      }
      planned=count;
    }else{
      if(!delta){for(const o of meshes)o.visible=false;planned=0;lastKey='';return;}
      // Exactly eight added draw batches at every triangle level if feasible.
      // Change instance count and subdivision density, not the footprint scale.
      const desired=Math.min(maxSlots,240);
      density ||= Math.max(1,Math.min(48,Math.ceil(Math.sqrt(target.tris/(ROCK_FACES*desired)))));
      const n=density;
      count=Math.min(maxSlots,Math.max(8,Math.round(delta/trianglesFor(n))));
      const key=count+':'+n;if(lastKey===key)return;lastKey=key;
      let k=0;
      for(let i=0;i<8;i++){
        const o=meshes[i];o.geometry=geometry(n);o.count=Math.floor(count/8)+(i<count%8?1:0);o.visible=o.count>0;
        for(let j=0;j<o.count;j++,k++){
          const v=slots[Math.floor(k*slots.length/count)];
          dummy.position.set(v.x,0,v.z);dummy.rotation.y=v.angle;dummy.updateMatrix();o.setMatrixAt(j,dummy.matrix);
        }
        o.instanceMatrix.needsUpdate=true;o.computeBoundingSphere();
      }
      planned=count;
    }
  }
  return {group,configure,prepareDraw,begin(){addedCalls=addedTriangles=0;},counts:()=>({calls:addedCalls,tris:addedTriangles,rocks:planned}),dispose(){
    group.removeFromParent();for(const m of meshes)if(m.isInstancedMesh)m.dispose();for(const g of geos.values())g.dispose();source.material.dispose();
  }};
}
