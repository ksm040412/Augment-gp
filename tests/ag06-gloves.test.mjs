import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as THREE from '../vendor/three/three.module.js';
import {loadAG05CockpitAssets,createAG05Cockpit} from '../js/render/3d/ag05-cockpit.js';

const files={
  'ag05-cockpit.json':readFileSync(new URL('../art/ag05/ag05-cockpit.json',import.meta.url)),
  'ag05-cockpit.bin':readFileSync(new URL('../art/ag05/ag05-cockpit.bin',import.meta.url)),
  'ag06-gloves.bin':readFileSync(new URL('../art/ag06/ag06-gloves.bin',import.meta.url)),
};
const originalHands=JSON.parse(files['ag05-cockpit.json']).stats.visibleTriangles;
const updatedHands=originalHands-6852+3340;
const payload='ag06-gloves.bin';
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const success=b=>({ok:true,json:async()=>JSON.parse(b),arrayBuffer:async()=>ab(b)});
function serve(t,optional=b=>success(b)){
  const requests=[];
  t.mock.method(globalThis,'fetch',async (address,options)=>{
    const name=address.pathname.split('/').at(-1);
    assert.ok(Object.hasOwn(files,name),name);
    requests.push(name);
    return name===payload?optional(files[name],options):success(files[name]);
  });
  return requests;
}
function makeCockpit(t,assets){
  const document={createElement:()=>({getContext:()=>({
    fillRect(){},fillText(){},createLinearGradient(){return {addColorStop(){}};},
  })})};
  const existing=globalThis.document;
  globalThis.document=document;
  t.after(()=>{if(existing===undefined)delete globalThis.document;else globalThis.document=existing;});
  const root=new THREE.Group();
  const rig=createAG05Cockpit({root,assets,applyMaterialProfile(){}});
  return {root,rig};
}

test('approved glove asset matches the exact Blender cloth bytes and not another cockpit',()=>{
  const b=files[payload];
  assert.equal(b.byteLength,103288);
  assert.equal(createHash('sha256').update(b).digest('hex'),'95dff8f425db4ac158a5011fd6ff42deb3b6bd32186def607e48670903c002ff');
  let max=0;
  for(const i of new Uint16Array(ab(b),1892*44,10020))max=Math.max(max,i);
  assert.equal(max,1891);
});

test('legacy AG05 does not request the AG06 hands',async t=>{
  const requests=serve(t);
  const a=await loadAG05CockpitAssets();
  assert.deepEqual(requests,['ag05-cockpit.json','ag05-cockpit.bin']);
  assert.equal(a.gloves,null);
  assert.equal(makeCockpit(t,a).rig.stats().triangles,originalHands);
});

test('AG06 uses the approved cloth and wrist while preserving the official wheel, LCD and pose contract',async t=>{
  const requests=serve(t);
  const a=await loadAG05CockpitAssets({approvedGloves:true});
  assert.deepEqual(new Set(requests),new Set(Object.keys(files)));
  assert.deepEqual(a.meta,JSON.parse(files['ag05-cockpit.json']));
  assert.deepEqual(Buffer.from(a.bin),files['ag05-cockpit.bin']);
  assert.deepEqual(Buffer.from(a.gloves),files[payload]);
  const {root,rig}=makeCockpit(t,a);
  const cloth=root.getObjectByName('AG05 Blender wheel cloth');
  const rubber=root.getObjectByName('AG05 Blender wheel rubber');
  const sleeve=root.getObjectByName('AG05 articulated continuous right sleeve');
  const nativeGloves=new Uint8Array(cloth.geometry.attributes.position.data.array.buffer);
  assert.deepEqual(Buffer.from(nativeGloves.subarray(0,1892*44)),files[payload].subarray(0,1892*44));
  assert.equal(cloth.geometry.index.count,10020);
  assert.equal(rubber.geometry.index.count,3696);
  const snap=()=>Array.from(sleeve.geometry.attributes.position.array);
  let prior=snap();
  for(const angle of [-40,0,40]){
    rig.update({visible:true,steerAngle:angle*Math.PI/180,speed:33/3.6});
    assert.equal(rig.speedKmh,33);
    assert.equal(rig.stats().triangles,updatedHands);
    assert.notDeepEqual(snap(),prior);
    prior=snap();
  }
  rig.update({visible:false,steerAngle:0,speed:33/3.6});
  assert.ok(root.children.every(o=>!o.visible));
});

for (const [name,response] of [
  ['missing',()=>({ok:false})],
  ['network error',()=>{throw new Error('optional fetch failed');}],
  ['truncated',b=>success(b.subarray(0,-1))],
  ['corrupt with original length',b=>{const wrong=Buffer.from(b);wrong[128]^=255;return success(wrong);}],
])test('AG06 hands '+name+' → unchanged shared cockpit',async t=>{
  serve(t,response);
  const a=await loadAG05CockpitAssets({approvedGloves:true});
  assert.equal(a.gloves,null);
  const {rig}=makeCockpit(t,a);
  assert.equal(rig.stats().triangles,originalHands);
});

test('slow optional mesh deadline aborts only the hand fetch',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let signal;
  serve(t,(_b,opts)=>new Promise((_resolve,reject)=>{
    signal=opts.signal;
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  }));
  const p=loadAG05CockpitAssets({approvedGloves:true});
  assert.equal(signal.aborted,false);
  t.mock.timers.tick(2500);
  assert.equal(signal.aborted,true);
  assert.equal((await p).gloves,null);
});


test('deadline does not depend on an abort-aware transport',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  serve(t,()=>new Promise(()=>{}));
  const p=loadAG05CockpitAssets({approvedGloves:true});
  t.mock.timers.tick(2500);
  assert.equal((await p).gloves,null);
});
