// Garage only: verify the actual local exported model and its offline footprint.
// Visual fit and lifecycle are independently checked in garage-driver.check.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {collectAppFiles} from '../tools/app-files.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const path='art/ag07/garage-driver.glb',glb=read(path);
assert.equal(glb.subarray(0,4).toString(),'glTF');
assert.equal(glb.readUInt32LE(4),2);assert.equal(glb.readUInt32LE(8),glb.length);
assert.equal(glb.subarray(16,20).toString(),'JSON');
const asset=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
test('seated driver GLB is self-contained, static, vertex-painted and split into editable finish materials',()=>{
  assert.equal(asset.asset.version,'2.0');
  assert.equal(asset.buffers.length,1);assert.equal(asset.buffers[0].uri,undefined);
  for(const key of ['textures','images','skins','animations','cameras'])assert.equal(asset[key]?.length??0,0,key);
  assert.deepEqual(asset.materials.map(m=>m.name).sort(),['Hardware','Harness and chassis kit','Suit textiles']);
  let triangles=0,primitives=0;
  for(const m of asset.meshes)for(const p of m.primitives){
    assert.equal(p.mode??4,4);assert.ok(Number.isInteger(p.attributes.NORMAL));assert.ok(Number.isInteger(p.attributes.COLOR_0));
    assert.ok(Number.isInteger(p.material));assert.ok(Number.isInteger(p.indices));assert.equal(asset.accessors[p.indices].count%3,0);
    triangles+=asset.accessors[p.indices].count/3;primitives++;
  }
  assert.equal(primitives,3,'three static batches; no per-detail draw explosion');
  assert.ok(triangles>3000&&triangles<15000,'detailed but bounded static model');
  assert.ok(glb.length<600000,'local art size budget');
});
test('driver shell fits the existing helmet-local cockpit envelope, without animation or mount offsets',()=>{
  const coords=[];
  for(const n of asset.nodes){
    assert.ok(n.matrix===undefined&&n.translation===undefined&&n.rotation===undefined&&n.scale===undefined,'mesh authored in seat-local metres');
    if(n.mesh===undefined)continue;
    for(const p of asset.meshes[n.mesh].primitives)coords.push(asset.accessors[p.attributes.POSITION]);
  }
  assert.ok(coords.length===3);
  const min=[0,1,2].map(i=>Math.min(...coords.map(a=>a.min[i]))),max=[0,1,2].map(i=>Math.max(...coords.map(a=>a.max[i])));
  assert.ok(min[0]>=-.265&&max[0]<=.265,'cockpit lateral envelope');
  assert.ok(min[1]>=-.49&&max[1]<=.075,'seat-local helmet connection');
  assert.ok(min[2]>=-.25&&max[2]<=.63,'reclined torso/forward steering reach');
  assert.ok(max[0]-min[0]>.4&&max[2]-min[2]>.55,'real shoulder and reach, not a collar sphere');
  assert.ok(statSync(new URL('../tools/garage-driver/ag07-driver.blend',import.meta.url)).size>10000);
});
test('PWA collects the garage-only model and loader, not Blender source; race module does not reference garage art',()=>{
  const files=collectAppFiles();
  for(const p of [path,'js/render/3d/ag07-garage-driver.js'])assert.ok(files.includes(p),p);
  assert.ok(!files.some(p=>p.startsWith('tools/garage-driver/')));
  for(const p of ['js/render/3d/ag07-pack.js','js/render/3d/harbor-scene.js','js/render/3d/ag07-helmet-mount.js','js/ui/view3d.js','js/online/o1-view.js'])assert.doesNotMatch(read(p).toString(),/garage-driver\.glb|ag07-garage-driver\.js/);
});
