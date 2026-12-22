// GPU-free placement preflight. Conservative geometry, not a billboard-opacity
// simulation: even transparent openings in a fence count as a potential block.
// The independent browser checks repeat these targets with the installed game
// meshes, native view/projection and the Aero-specific art included.
import {readFileSync} from 'node:fs';
import * as T from '../vendor/three/three.module.js';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {cockpitPose,cockpitFov} from '../js/render/3d/cockpit.js';
import {tcamPose,tcamFov} from '../js/render/3d/tcam.js';
import {cockpitView,tcamView} from '../js/render/3d/ag05-cockpit.js';
import {AG07_BRAKING_PLAN} from '../js/render/3d/ag07-board-plan.js';
import {ag07BoardPose,ag07BoardPoint,ag07BoardVolumes} from '../js/render/3d/ag07-distance-boards.js';
import {installTracksideKit} from '../js/render/3d/ag07-trackside-kit.js';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>{}})})};
const trackJson=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;const out=[];let rays=0;
for(const def of AG07_COURSES.slice(1)){
 const track=buildTrack(trackJson[def.id]),scene=new T.Scene(),kit=installTracksideKit({scene,track},def);scene.updateMatrixWorld(true);
 for(let fi=0;fi<6;fi++)for(const view of ['cockpit','tcam']){
 const s=track.length*fi/6,p=poseAt(track,s),isCab=view==='cockpit',v=isCab?cockpitView:tcamView,q=isCab?cockpitPose(p,v.eye??v.driverEye,v.optics):tcamPose(p,v.optics),cam=new T.PerspectiveCamera(isCab?cockpitFov(640/360,v.optics):tcamFov(640/360,v.optics),640/360,v.optics.near,2400);
 cam.position.set(q.x,q.height,q.y);cam.lookAt(q.lookX,q.lookHeight,q.lookY);cam.updateMatrixWorld(true);
 const rc=new T.Raycaster();const probe=(tag,x,y,z)=>{const t=new T.Vector3(x,y,z),proj=t.clone().project(cam);if(Math.abs(proj.x)>1||Math.abs(proj.y)>1||proj.z<0||proj.z>1)return;const dir=t.sub(cam.position),d=dir.length();if(d>245||d<.01)return;rays++;rc.near=.06;rc.far=d-.12;rc.set(cam.position,dir.normalize());const h=rc.intersectObjects(scene.children,true)[0];if(h)out.push({track:def.id,r:fi,c:view,tag,d:+d.toFixed(1),m:h.object.name,inst:h.instanceId,hit:[h.point.x,h.point.y,h.point.z].map(v=>+v.toFixed(2)),clip:[proj.x,proj.y].map(v=>+v.toFixed(3))});};
 let n=0;for(const zone of (AG07_BRAKING_PLAN[def.id]?.zones??[]))for(const [dist,side,off,b0,b1] of zone.boards){
  const p=ag07BoardPose(track,zone.s-dist,side,off),[f0,f1,r0,r1,h0,h1]=ag07BoardVolumes(b0,b1,zone.faceScale)[0];
  probe('board:'+n++,...ag07BoardPoint(p,f0,0,(h0+h1)/2));
 }
 for(const ahead of [8,15,30,55,80,120]){const p=poseAt(track,s+ahead);for(const u of [-.88,0,.88])probe('road:'+ahead+':'+u,p.x-Math.sin(p.heading)*p.halfWidth*u,.12,p.y+Math.cos(p.heading)*p.halfWidth*u);}
 for(let k=0;k<track.count;k++){const curve=track.curvature,prev=(k-1+track.count)%track.count,next=(k+1)%track.count;if(Math.abs(curve[k])<.006||Math.abs(curve[k])<Math.abs(curve[prev])||Math.abs(curve[k])<=Math.abs(curve[next]))continue;const u=Math.sign(curve[k])*track.hw[k]*.88;probe('apex:'+k,track.xs[k]-track.ty[k]*u,.10,track.ys[k]+track.tx[k]*u);}
 const longitudinal=[19,45,79,120,-18,-41,-79],side=[-.13,.16,-.12,.15,-.11,.15,-.12];for(const [i,step] of longitudinal.entries()){const q=poseAt(track,s+step),u=q.halfWidth*side[i];probe('rival:'+i,q.x-Math.sin(q.heading)*u,.66,q.y+Math.cos(q.heading)*u);}
 }
 kit.dispose();
}
console.log(JSON.stringify({metric:'official AG05 optics vs new common trackside facility triangles; 9 courses, six lap positions, two cameras, before visible targets within 245 m',rays,obstructions:out},null,2));
if(out.length)process.exitCode=1;
