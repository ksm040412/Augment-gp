import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {buildTrack,project} from '../js/sim/track.js';
import {WALL} from '../js/render/3d/track-geometry.js';
import {SITES} from '../js/render/3d/ag07-trackside-sites.js';
import {installAeroFieldScenery} from '../js/render/3d/ag07-aero-field-scenery.js';
import {AIRSIDE_FENCES,AIRSIDE_STATIONS} from '../js/render/3d/ag07-aero-field-phase2.js';
import {officialSightRays} from '../tools/course-scenery/sightlines.mjs';
const defs=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;
const track=buildTrack(defs['aero-field']);
const scene=new T.Scene(),art=installAeroFieldScenery({scene,track,scenery:new T.Group()});
const root=scene.getObjectByName('ag07-aero-field-phase2');
root.updateMatrixWorld(true);
test('Airfield chapters are separate static spatial batches, no extra texture or actual shadow/light',()=>{
  assert.equal(root.children.length,8);
  let tris=0;
  for(const m of root.children){
    assert.ok(m.isMesh&&m.frustumCulled&&!m.castShadow&&!m.receiveShadow&&!m.material.map);
    assert.strictEqual(m.material,root.children[0].material);
    tris+=m.geometry.attributes.position.count/3;
    assert.ok(m.geometry.boundingSphere.radius>0);
  }
  assert.ok(tris<20000,'two simultaneous views must stay below 40k new triangles');
  assert.equal(AIRSIDE_STATIONS.filter(x=>x[0]==='airliner').length,4);
  for(const [id,def] of Object.entries(defs))if(id!=='aero-field'){
    const other=new T.Scene();installAeroFieldScenery({scene:other,track:buildTrack(def),scenery:new T.Group()});
    assert.equal(other.children.length,0);
  }
  const missing=new T.Scene();installAeroFieldScenery({scene:missing,track,scenery:null});assert.equal(missing.children.length,0);
});
test('All new geometry vertices and face centroids lie outside immutable road/wall corridor',()=>{
  let points=0,min=Infinity;
  for(const m of root.children){const p=m.geometry.attributes.position;
    for(let i=0;i<p.count;i+=3){
      const v=[0,1,2].map(j=>[p.getX(i+j),p.getZ(i+j)]);v.push([v.reduce((n,q)=>n+q[0],0)/3,v.reduce((n,q)=>n+q[1],0)/3]);
      for(const [x,z] of v){const q=project(track,x,z),clear=Math.abs(q.lateral)-q.halfWidth-track.grass-WALL.thickness;
        min=Math.min(min,clear);points++;assert.ok(clear>0,m.name+' at '+q.s);}
    }
  }
  assert.ok(points>50000);console.log('airside sampled point clearance',min,points);
});
test('New trackside stations close the empty intervals without moving original common scenery',()=>{
  const closeStations=[...SITES['aero-field'].rows.filter(r=>r[3]<=40).map(r=>r[1]),...AIRSIDE_FENCES.map(r=>r[0]),...AIRSIDE_STATIONS.filter(r=>Math.abs(r[2])<=40).map(r=>r[1])].sort((a,b)=>a-b);
  const gaps=closeStations.map((s,i)=>(closeStations[(i+1)%closeStations.length]-s+track.length)%track.length);
  assert.ok(Math.max(...gaps)<=200,JSON.stringify(gaps));console.log('max station gap',Math.max(...gaps));
});
test('Aero official braking plate approach rays remain clear in both game cameras',()=>{
  const rays=officialSightRays(track,'aero-field'),ray=new T.Raycaster(),dir=new T.Vector3();
  for(const [x,y,z,dx,dy,dz] of rays){dir.set(dx,dy,dz);ray.far=dir.length()-.10;ray.near=.05;ray.set(new T.Vector3(x,y,z),dir.normalize());assert.equal(ray.intersectObjects(root.children,false).length,0);}
  assert.ok(rays.length>2000);
});
test('Repeated navigation disposes every new geometry and the shared material exactly once',()=>{
  for(let i=0;i<3;i++){const s=new T.Scene(),a=installAeroFieldScenery({scene:s,track,scenery:new T.Group()}),r=s.getObjectByName(root.name);let n=0,m=0;
    r.children.forEach(o=>o.geometry.addEventListener('dispose',()=>n++));r.children[0].material.addEventListener('dispose',()=>m++);
    a.dispose();a.dispose();assert.deepEqual([s.children.length,n,m],[0,8,1]);}
});
test.after(()=>art.dispose());
