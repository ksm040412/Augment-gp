import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import * as T from '../vendor/three/three.module.js';
import {scenerySources,createSceneryLoad} from '../js/gpu-test/load.js';
const nativeFetch=globalThis.fetch;
globalThis.fetch=async input=>{
  const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
  if(url.startsWith('file:'))return new Response(await readFile(fileURLToPath(url)));
  if(url==='./data/ag07-courses.json')return new Response(await readFile(new URL('../data/ag07-courses.json',import.meta.url)));
  return nativeFetch(input);
};
globalThis.ProgressEvent??=class ProgressEvent {constructor(type,props){Object.assign(this,props,{type});}};
const camera=new T.PerspectiveCamera(60,844/390,.5,4000);camera.position.set(0,1.5,0);camera.updateMatrixWorld(true);
const base=process.env.AGP_GPU_BASE?JSON.parse(process.env.AGP_GPU_BASE):{tris:245238,calls:186};
for(const [kind,tris,calls] of [['tri',1000000,0],['tri',2000000,0],['tri',3000000,0],['tri',4500000,0],['tri',6000000,0],['tri',8000000,0],['draw',1000000,400],['draw',1000000,600],['draw',1000000,900],['draw',1000000,1300],['combined',5600000,910]]){
  const sources=await scenerySources();
  assert.equal(sources.length,8);
  const load=createSceneryLoad(sources,kind);load.configure(camera,base,{tris,calls});load.begin();
  // Count only actual visible Three geometry objects. CPU structural check,
  // not GPU submissions/FPS; separate browser check measures actual draws.
  for(const m of load.group.children)if(m.visible)m.onBeforeRender();
  const e=load.counts(true),actual={tris:e.tris+base.tris,calls:e.calls+base.calls};
  console.log(JSON.stringify({kind,tris,calls,actual,extra:e}));
  assert.ok(Math.abs(actual.tris-tris)<=tris*.05);if(calls)assert.ok(Math.abs(actual.calls-calls)<=calls*.05);
  assert.ok(Object.keys(e.mix).length===8&&e.unique>0&&e.repeated>0);if(kind==='tri')assert.equal(e.unique,16);
  load.lock();const bytes=e.geometryBytes;load.configure(camera,{tris:base.tris+10000,calls:base.calls-10},{tris,calls});assert.equal(load.counts(true).geometryBytes,bytes);
  load.dispose();
}
// Reviewer P1: starting-grid baseline falls by ~126 draw calls after
// lock. The already uploaded lower densities must cover the extra props.
for(const aspect of [932/320,1194/702]){
  const c=new T.PerspectiveCamera(60,aspect,.5,4000);c.position.set(0,1.5,0);c.updateMatrixWorld(true);
  const sources=await scenerySources(),load=createSceneryLoad(sources,'draw'),target={tris:1000000,calls:400};
  load.configure(c,{tris:396432,calls:296},target);load.prepareUpload();load.begin();
  for(const m of load.group.children)if(m.visible)m.onBeforeRender();
  load.finishUpload();load.lock();
  const bytes=load.counts(true).geometryBytes;
  for(const b of [{tris:330000,calls:230},{tris:245238,calls:170}]){
    load.configure(c,b,target);load.begin();for(const m of load.group.children)if(m.visible)m.onBeforeRender();
    const e=load.counts(true),actual={tris:e.tris+b.tris,calls:e.calls+b.calls};
    console.log(JSON.stringify({kind:'locked-draw',aspect,base:b,actual,geometryBytes:e.geometryBytes}));
    assert.ok(Math.abs(actual.tris-target.tris)<=target.tris*.05);assert.equal(actual.calls,target.calls);assert.equal(e.geometryBytes,bytes);
  }
  load.dispose();
}
