// Geometry setup/lock regression, supplementary to full moving browser path.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import * as T from '../vendor/three/three.module.js';
import {scenerySources,createSceneryLoad} from '../js/gpu-test/load.js';
import {MAP_TARGETS,within} from '../js/gpu-test/metrics.js';
const nativeFetch=globalThis.fetch;
globalThis.fetch=async input=>{
  const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
  if(url.startsWith('file:'))return new Response(await readFile(fileURLToPath(url)));
  if(url==='./data/ag07-courses.json')return new Response(await readFile(new URL('../data/ag07-courses.json',import.meta.url)));
  return nativeFetch(input);
};
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,props){Object.assign(this,props,{type});}};
for(const t of MAP_TARGETS){
 const camera=new T.PerspectiveCamera(60,932/320,.5,4000);camera.position.set(0,1.5,0);camera.updateMatrixWorld(true);
 const l=createSceneryLoad(await scenerySources(),'combined'),target={tris:t.tris,calls:t.calls};
 l.configure(camera,{tris:409268,calls:275},target);l.prepareUpload();l.begin();for(const m of l.group.children)if(m.visible)m.onBeforeRender();l.finishUpload();l.lock();
 const bytes=l.counts(true).geometryBytes;
 for(const base of [{tris:409268,calls:275},{tris:360726,calls:241},{tris:289041,calls:178},{tris:223597,calls:119}]){
  l.configure(camera,base,target);l.begin();for(const m of l.group.children)if(m.visible)m.onBeforeRender();
  const e=l.counts(true),actual={tris:e.tris+base.tris,calls:e.calls+base.calls};console.log(JSON.stringify({tier:t.level,target,base,actual,bytes:e.geometryBytes,unique:e.unique}));
  assert.ok(within(actual.tris,t.tris),JSON.stringify(actual));assert.equal(actual.calls,t.calls);assert.equal(e.geometryBytes,bytes);
 }
 l.dispose();
}
