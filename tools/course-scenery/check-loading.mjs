// Node 24: fresh ES-module loader + local files, no network/rendering. Checks
// what the real pack actually imports, not regexes against the source tree.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {registerHooks} from 'node:module';
const loaded=new Set();
registerHooks({load(url,context,next){
  const name=url.split('/').pop();
  if(/ag07-(course-art|race-surfaces|trackside-(kit|sites)|aero-field-scenery)\.js$/.test(name))loaded.add(name);
  return next(url,context);
}});
globalThis.ProgressEvent??=class extends Event{constructor(type,options){super(type);Object.assign(this,options);}};
let block=false;
globalThis.fetch=async q=>{
  const url=new URL(q.url??q);assert.equal(url.protocol,'file:');
  if(block&&url.pathname.endsWith('/aero-field.glb'))return new Response(null,{status:404});
  return new Response(fs.readFileSync(url));
};
const {loadAG07Pack}=await import('../../js/render/3d/ag07-pack.js');
assert.equal((await loadAG07Pack('harbor-ring')).sceneryReady,true);assert.equal(loaded.size,0);
assert.equal((await loadAG07Pack('ridge-park')).sceneryReady,true);
assert.equal(loaded.size,4);assert.ok(!loaded.has('ag07-aero-field-scenery.js'));
block=true;assert.equal((await loadAG07Pack('aero-field')).sceneryReady,false);assert.equal(loaded.size,4);
block=false;assert.equal((await loadAG07Pack('aero-field')).sceneryReady,true);assert.equal(loaded.size,5);
assert.ok(loaded.has('ag07-aero-field-scenery.js'));
console.log('PASS: Harbor 0 alternative modules; Ridge 4 common only; absent Aero GLB keeps route/no add-on; Aero ready loads its landmark kit.');
