import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {buildTrack,poseAt,project} from '../js/sim/track.js';
import {findCorners} from '../js/render/3d/track-geometry.js';
import {AG07_BRAKING_PLAN} from '../js/render/3d/ag07-board-plan.js';
import {ag07DistanceInk,BOARD_DIGIT_HEIGHT,paintAG07DistanceInk} from '../js/render/3d/ag07-distance-ink.js';
import {installAG07DistanceBoards,ag07LegacyDistanceBoards,ag07BoardPose,ag07BoardPoint,ag07BoardVolumes} from '../js/render/3d/ag07-distance-boards.js';
const stock=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks;
const tracks=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;

test('Large, distinct 150 / 100 / 50 faces fit their atlas tile and keep the 0 counter',()=>{
  for(const [label,offset] of [[150,0],[100,256],[50,512]]) {
    const ink=ag07DistanceInk(label,offset);
    assert.equal(ink.length,String(label).length);
    const glyphs=ink.flatMap(r=>r.flat());
    assert.ok(glyphs.every(([x,y])=>x>=offset+20&&x<=offset+241&&y>=28&&y<=204));
    for(let i=1;i<ink.length;i++)assert.ok(Math.min(...ink[i].flat().map(p=>p[0]))-Math.max(...ink[i-1].flat().map(p=>p[0]))>=12);
    assert.equal(ink.at(-1).length,2);
  }
  assert.ok(BOARD_DIGIT_HEIGHT>=170);
  assert.notDeepEqual(ag07DistanceInk(150).map(g=>g.map(r=>r.length)),ag07DistanceInk(100).map(g=>g.map(r=>r.length)));
  assert.throws(()=>ag07DistanceInk(200),RangeError);
});

test('Repeated sign faces paint opaque geometry with consistent counter fill',()=>{
  const events=[], mark=k=>(...x)=>events.push([k,...x]);
  const mock={beginPath:mark('begin'),closePath:mark('close'),moveTo:mark('move'),lineTo:mark('line'),fill:mark('fill')};
  paintAG07DistanceInk(mock,150);
  assert.equal(events.filter(e=>e[0]==='begin').length,3);
  assert.equal(events.filter(e=>e[0]==='close').length,4);
  assert.deepEqual(events.filter(e=>e[0]==='fill'),Array(3).fill(['fill','evenodd']));
});

test('All ten board plans use two batches and no extra pass; legacy Harbor signs are preserved',()=>{
  const saved=globalThis.document;
  const gradient={addColorStop(){}},noop=()=>{};
  const ctx=new Proxy({createLinearGradient:()=>gradient},{get:(t,p)=>t[p]??noop});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const renderer={capabilities:{getMaxAnisotropy:()=>8}};
  let total=0;const atlases=new Set();
  try{
    for(const [id,{zones}]of Object.entries(AG07_BRAKING_PLAN)){
      const track=buildTrack(id==='harbor-ring'?stock[id]:tracks[id]),scene=new T.Scene();
      const p=installAG07DistanceBoards({renderer,scene,track,trackId:id});
      const n=zones.flatMap(z=>z.boards).length;total+=n;
      assert.equal(p.stats.draws,2,id);
      assert.equal(p.stats.extraFramePasses,0,id);
      assert.equal(p.stats.boards,n,id);
      assert.equal(p.group.children.length,2);
      const atlas=p.group.getObjectByName('ag07-distance-board-numbers').material.map;
      assert.equal(atlas.image.width,1024);
      assert.equal(atlas.image.height,256);
      atlases.add(atlas);
    }
    assert.equal(Object.keys(AG07_BRAKING_PLAN).length,10);
    assert.equal(total,153);
    assert.equal(atlases.size,1,'reuse the atlas for the same renderer');
    const harborBoardDef=stock['harbor-ring'].brakeBoards;
    assert.equal(ag07LegacyDistanceBoards('harbor-ring',harborBoardDef),harborBoardDef);
    assert.equal(installAG07DistanceBoards({renderer,scene:new T.Scene(),track:null,trackId:'unknown'}),null);
  }finally{globalThis.document=saved;}
});

test('Harbor T4 boards measure from canonical turn-in and stay outside the safety wall',()=>{
  const def=stock['harbor-ring'],track=buildTrack(def);
  const [zone]=AG07_BRAKING_PLAN['harbor-ring'].zones;
  const t4=findCorners(track).find(c=>c.id==='T4');
  assert.equal(zone.corner,t4.id);
  assert.equal(zone.s,track.cum[t4.turnIn]);
  assert.deepEqual(zone.boards.map(([m])=>m),[150,100,50]);
  for(const [m,side,offset,base0,base1] of zone.boards){
    assert.equal(side,-1);
    const s=zone.s-m, board=ag07BoardPose(track,s,side,offset);
    for(const [f0,f1,r0,r1,h] of ag07BoardVolumes(base0,base1,zone.faceScale)){
      for(const f of [f0,f1])for(const r of [r0,r1]){
        const [x,,z]=ag07BoardPoint(board,f,r,h);
        const p=project(track,x,z);
        assert.ok(-p.lateral>poseAt(track,p.s).halfWidth+track.grass+0.4);
      }
    }
  }
});

test('AG07 Harbor pack mounts its return signs without replacing AG05 scenery or legacy signs',async()=>{
  const saved={document:globalThis.document,fetch:globalThis.fetch};
  const gradient={addColorStop(){}},noop=()=>{};
  const ctx=new Proxy({
    createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),measureText:()=>({width:50}),
  },{get:(t,p)=>t[p]??noop});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  globalThis.fetch=async url=>{
    assert.equal(url.protocol,'file:');
    return new Response(readFileSync(url));
  };
  try{
    const {loadAG07Pack}=await import('../js/render/3d/ag07-pack.js');
    const {buildTrackGeometry}=await import('../js/render/3d/track-geometry.js');
    const pack=await loadAG07Pack('harbor-ring');
    assert.equal(pack.id,'ag07');
    assert.equal(pack.filterBrakeBoards,undefined,'Harbor keeps the canonical legacy signs');
    const track=buildTrack(stock['harbor-ring']),scene=new T.Scene(),meshes={};
    for(const [name,{positions,indices}] of Object.entries(buildTrackGeometry(track))){
      if(!positions)continue;
      const g=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(positions,3));
      g.setIndex(new T.BufferAttribute(indices,1));g.computeVertexNormals();
      meshes[name]=new T.Mesh(g,new T.MeshBasicMaterial());scene.add(meshes[name]);
    }
    meshes.markings=meshes.lines;
    const data=pack.landscape({renderer:{capabilities:{getMaxAnisotropy:()=>1}},
      track,scene,meshes,ambient:new T.HemisphereLight(),sun:new T.DirectionalLight(),
      sea:new T.Mesh(new T.PlaneGeometry(2,2))});
    assert.deepEqual(data.stats().brakingDistance,{
      course:'harbor-ring',zones:1,boards:3,draws:2,triangles:108,extraFramePasses:0,
    });
    assert.ok(data.stats().districts,'retain AG05 districts');
    assert.equal(scene.getObjectByName('ag07-braking-distance-boards').children.length,2);
  }finally{
    globalThis.document=saved.document;globalThis.fetch=saved.fetch;
  }
});
