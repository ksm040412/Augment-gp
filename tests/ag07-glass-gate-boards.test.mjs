// Offline geometry and camera regression. This is not a GPU or eyesight test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {GLTFLoader} from '../vendor/three/loaders/GLTFLoader.js';
import {buildTrack,deltaS} from '../js/sim/track.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createSession,sessionView,stepSession} from '../js/sim/session.js';
import {buildTrackGeometry,findCorners} from '../js/render/3d/track-geometry.js';
import {AG07_BRAKING_PLAN} from '../js/render/3d/ag07-board-plan.js';
import {AG07_BOARD_SPEC as B,ag07BoardPoint,ag07BoardPose,ag07BoardVolumes} from '../js/render/3d/ag07-distance-boards.js';
import {ag07DistanceInk} from '../js/render/3d/ag07-distance-ink.js';
import {cockpitPose,cockpitFov} from '../js/render/3d/cockpit.js';
import {tcamPose,tcamFov,projectTcam} from '../js/render/3d/tcam.js';
import {cockpitView,tcamView} from '../js/render/3d/ag05-cockpit.js';
import {ag07CourseFor} from '../js/ui/ag07-courses.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks['glass-gate']);
const zones=AG07_BRAKING_PLAN['glass-gate'].zones;
const additions=zones.filter(z=>z.corner==='T9'||z.corner==='T13');
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

test('Glass Gate new boards follow the preceding turn, at exact canonical T9/T13 distances',()=>{
  const corners=findCorners(track);
  assert.deepEqual(zones.filter(z=>!additions.includes(z)).map(z=>[z.corner,z.boards.length]),[['T1',4],['T7',4],['T12',4]]);
  assert.deepEqual(additions.map(z=>[z.corner,z.boards.map(b=>b.slice(0,2))]),[['T9',[[100,1]]],['T13',[[50,1]]]]);
  for(const zone of additions){
    const i=corners.findIndex(c=>c.id===zone.corner);
    assert.equal(zone.s,track.cum[corners[i].turnIn]);
    const station=zone.s-zone.boards[0][0];
    assert.ok(station-track.cum[corners[i-1].turnOut]>40,'sign must not stand inside previous bend');
  }
});

function gatherTriangles(node,out){
  node.updateMatrixWorld(true);
  node.traverse(obj=>{
    if(!obj.isMesh)return;
    const {position:p}=obj.geometry.attributes,idx=obj.geometry.index;
    const vertex=i=>vec().fromBufferAttribute(p,idx?idx.getX(i):i).applyMatrix4(obj.matrixWorld);
    for(let i=0;i<(idx?.count??p.count);i+=3){
      const pts=[vertex(i),vertex(i+1),vertex(i+2)];
      out.push({tri:new T.Triangle(...pts),box:new T.Box3().setFromPoints(pts)});
    }
  });
}

function trackCameraPose(station){
  const ss=createSession(track),d=createAiDriver('car-0',track);
  let progress=-20,prev=ss.s;
  for(let tick=1;tick<=30000;tick++){
    const state=sessionView(ss);
    if(progress>=track.length+station) return {x:state.x,y:state.y,heading:state.heading};
    stepSession(ss,d.next({tick,state}));progress+=deltaS(track,prev,ss.s);prev=ss.s;
  }
  throw Error('AI never reached second-lap approach');
}
function isClear(from,to,near){
  const direction=to.clone().sub(from),limit=direction.length()-.008;
  const ray=new T.Ray(from,direction.normalize());
  return !near.some(({box,tri})=>{
    if(!ray.intersectsBox(box))return false;
    const hit=ray.intersectTriangle(tri.a,tri.b,tri.c,false,vec());
    return hit && from.distanceTo(hit)<limit;
  });
}

test('Glass Gate sign bodies and feet clear both loaded GLBs and the wall; cockpit and T-Cam see the ink',async()=>{
  const triangles=[];
  for(const name of ['glass-gate','glass-gate-district']){
    const b=readFileSync(new URL('../art/ag07/courses/'+name+'.glb',import.meta.url));
    const glb=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
    gatherTriangles(glb.scene,triangles);
  }
  const wall=buildTrackGeometry(track).wall,g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(wall.positions,3));
  g.setIndex(new T.BufferAttribute(wall.indices,1));gatherTriangles(new T.Mesh(g),triangles);

  for(const zone of additions){
    const [label,side,offset,b0,b1]=zone.boards[0],s=zone.s-label,p=ag07BoardPose(track,s,side,offset);
    const [sw,sh]=zone.faceScale,width=B.width*sw,height=B.height*sh;
    const wp=(r,h,f=0)=>vec(...ag07BoardPoint(p,f,r,h));
    const ca=Math.cos(p.a),sa=Math.sin(p.a);
    const local=t=>vec((t.x-p.x)*ca+(t.z-p.z)*sa,t.y,-(t.x-p.x)*sa+(t.z-p.z)*ca);
    const neighborhood=new T.Box3(vec(p.x-110,-12,p.z-110),vec(p.x+110,60,p.z+110));
    const near=triangles.filter(({box})=>box.intersectsBox(neighborhood));
    const floor=ag07CourseFor('glass-gate').palette.floorHeight;
    assert.ok([b0,b1].every(base=>base<=floor&&base>=floor-.04));
    for(const [f0,f1,r0,r1,h0,h1] of ag07BoardVolumes(b0,b1,zone.faceScale)){
      const solid=new T.Box3(vec(f0,Math.max(h0,floor+.01),r0),vec(f1,h1,r1));
      const close=new T.Box3(vec(p.x-4,floor+.01,p.z-4),vec(p.x+4,h1,p.z+4));
      for(const {box,tri} of near)if(close.intersectsBox(box))
        assert.ok(!solid.intersectsTriangle(new T.Triangle(local(tri.a),local(tri.b),local(tri.c))),zone.corner+' clipping');
    }

    const ink=ag07DistanceInk(label).flat(2);
    const lo=Math.min(...ink.map(q=>q[0])),hi=Math.max(...ink.map(q=>q[0]));
    const face=(u,y)=>wp(width*((u-1)/254-.5),B.bottom+height*(1-(y-2)/252),-.007);
    const hull=[face(lo,28),face(hi,28),face(hi,204),face(lo,204)];
    const targets=[.1,.5,.9].flatMap(a=>[.1,.5,.9].map(b=>face(lo+a*(hi-lo),28+176*b)));
    for(const [kind,distance] of [['cockpit',34],['tcam',44]]){
      const car=trackCameraPose(s-distance),aspect=667/320;
      const eye=kind==='cockpit'?cockpitPose(car,cockpitView.eye,cockpitView.optics):tcamPose(car,tcamView.optics);
      const vf=kind==='cockpit'?cockpitFov(aspect,cockpitView.optics):tcamFov(aspect,tcamView.optics);
      const view=hull.map(t=>projectTcam(eye,vf,aspect,{x:t.x,y:t.z,h:t.y}));
      // Conservative clear central column; excludes minimap/safe-area and right-side controls.
      assert.ok(view.every(q=>q.z>0&&q.u*667>208&&q.u*667<445&&q.v>.10&&q.v<.56),zone.corner+' outside clear view '+kind);
      assert.ok(320*(Math.max(...view.map(q=>q.v))-Math.min(...view.map(q=>q.v)))>=8);
      assert.ok(targets.every(target=>isClear(vec(eye.x,eye.height,eye.y),target,near)),zone.corner+' occluded '+kind);
    }
  }
});
