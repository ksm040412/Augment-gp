// Structural and resource assertions; use the separate browser captures for pixels.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import * as T from '../vendor/three/three.module.js';
import {buildTrack} from '../js/sim/track.js';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
import {installTracksideKit} from '../js/render/3d/ag07-trackside-kit.js';
import {KITS,SITES} from '../js/render/3d/ag07-trackside-sites.js';
import {roadInk} from '../js/render/3d/ag07-race-surfaces.js';
const defs=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;
const canvasStub=()=>({width:0,height:0,getContext:()=>new Proxy({},{get:()=>()=>{}})});
test('placement atlas reproduces exactly from nine original GLBs, including the two supplemental districts',()=>{
  execFileSync(process.execPath,['tools/course-scenery/bake.mjs','--check'],{cwd:new URL('../',import.meta.url)});
  assert.equal(SITES['harbor-ring'],undefined);assert.equal(Object.keys(SITES).length,9);
});
for(const course of AG07_COURSES.slice(1))test(course.en+': facilities remain track-relative, static, bounded and releasable',()=>{
  const t=buildTrack(defs[course.id]),scene=new T.Scene(),prior=globalThis.document;
  try{
    globalThis.document={createElement:canvasStub};
    const {stats,dispose}=installTracksideKit({track:t,scene},course);
    for(const k of KITS)assert.ok(stats.counts[k]>0);
    assert.ok(stats.draws<=5&&stats.triangles<22_000);
    const root=scene.getObjectByName('ag07-common-trackside'),disposed=new Map(),all=new Set();
    for(const o of root.children){
      assert.equal(o.layers.mask,1);assert.equal(o.castShadow,false);
      for(const resource of [o.geometry,o.material,o.material.map,...(o.isInstancedMesh?[o]:[])]){
        if(!resource||all.has(resource))continue;
        all.add(resource);resource.addEventListener('dispose',()=>disposed.set(resource,(disposed.get(resource)??0)+1));
      }
    }
    dispose();dispose();assert.equal(scene.children.length,0);assert.deepEqual([...disposed.values()],Array(all.size).fill(1));
  }finally{if(prior)globalThis.document=prior;else delete globalThis.document;}
});
test('road map has course-specific deterministic linework, remains matte and is not a copied/painted route',()=>{
  const b=id=>roadInk(buildTrack(defs[id])).data,a=b('aero-field');
  assert.deepEqual(a,b('aero-field'));assert.notDeepEqual(a,b('ridge-park'));
  let lo=255,hi=0;for(let i=0;i<a.length;i+=4){assert.equal(a[i],a[i+2]);lo=Math.min(a[i],lo);hi=Math.max(a[i],hi);}
  assert.ok(lo>=190&&hi<=252&&hi-lo>18);
});
