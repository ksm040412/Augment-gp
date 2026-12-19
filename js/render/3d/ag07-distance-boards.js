// AG07 only: distance signs, not brake advice or world geometry. All centers
// lie at the canonical arclength named in the actual corner sample; never
// alter the legacy Harbor signs or synthesize a chicane on a simple sweeper.
import * as THREE from '../../../vendor/three/three.module.js';
import { poseAt, wrapS } from '../../sim/track.js';
import { offsetPointAt } from './track-geometry.js';
import { AG07_BRAKING_PLAN } from './ag07-board-plan.js';
import { paintAG07DistanceInk } from './ag07-distance-ink.js';

export const AG07_BOARD_SPEC=Object.freeze({width:2.18,height:1.21,bottom:1.47,thickness:.124,
  legs:0.62,postWidth:.115,depth:.14,yaw:.092});
const B=AG07_BOARD_SPEC;
const labels=[150,100,50];
const cache=new WeakMap();
const planFor=id=>Object.hasOwn(AG07_BRAKING_PLAN,id)?AG07_BRAKING_PLAN[id]:null;
export function ag07LegacyDistanceBoards(trackId,legacy){
  const overlap=legacy&&planFor(trackId)?.zones.some(zone=>Math.abs(zone.s-legacy.cornerS)<=6);
  return overlap?null:legacy;
}
function texture(renderer){
  const cached=cache.get(renderer);
  if(cached)return cached;
  const c=document.createElement('canvas');c.width=1024;c.height=256;
  const g=c.getContext('2d'),W=256,H=256;
  for(let i=0;i<labels.length;i++){
    const x=i*W;
    g.fillStyle='#212d34';g.fillRect(x,0,W,H);
    const paper=g.createLinearGradient(0,0,0,H);
    paper.addColorStop(0,'#fffdf3');paper.addColorStop(1,'#e5eae4');
    g.fillStyle=paper;g.fillRect(x+7,8,W-14,H-16);
    g.fillStyle='#00aaa8';g.fillRect(x+12,12,5,H-24);
    g.fillStyle='#22323a';g.fillRect(x+24,215,W-48,2);
    paintAG07DistanceInk(g,labels[i],x);
    g.textAlign='center';g.textBaseline='alphabetic';
    g.font='850 19px system-ui,sans-serif';
    g.fillText('m',x+131,238,24);
  }
  const t=new THREE.CanvasTexture(c);
  t.name='AG07 150 / 100 / 50 m sign faces';
  t.colorSpace=THREE.SRGBColorSpace;
  t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  cache.set(renderer,t);
  return t;
}

// Shared by the native renderer and offline audit. Positive side is driver
// right. Plate outward normal looks against the direction of travel and is
// canted 5.3 degrees toward the middle of the route.
export function ag07BoardPose(track,s,side,offset){
  const p=poseAt(track,s),u=side*(p.halfWidth+track.grass+offset);
  const q=offsetPointAt(track,s,u);
  return {x:q.x,z:q.y,a:p.heading+side*B.yaw};
}
export function ag07BoardPoint(p,f,r,h){
  const ca=Math.cos(p.a),sa=Math.sin(p.a);
  return [p.x+ca*f-sa*r,h,p.z+sa*f+ca*r];
}
export function ag07BoardVolumes(base0,base1,[scaleW,scaleH]=[1,1]){
  const half=B.width*scaleW/2, leg=B.legs*scaleW;
  return [[0,B.thickness,-half,half,B.bottom,B.bottom+B.height*scaleH],
    [.03,.03+B.depth,-leg-B.postWidth/2,-leg+B.postWidth/2,base0,B.bottom],
    [.03,.03+B.depth,leg-B.postWidth/2,leg+B.postWidth/2,base1,B.bottom]];
}
function quad(g,p,order,uv){
  const at=g.p.length/3;
  for(const j of order){g.p.push(...p[j]);if(uv)g.uv.push(...uv[j]);}
  g.i.push(at,at+1,at+2,at,at+2,at+3);
}
function cuboid(g,p,v,omitFront=false){
  const [f0,f1,r0,r1,h0,h1]=v;
  const P=(f,r,h)=>ag07BoardPoint(p,f,r,h);
  const pts=[P(f0,r0,h0),P(f0,r1,h0),P(f0,r1,h1),P(f0,r0,h1),P(f1,r0,h0),P(f1,r1,h0),P(f1,r1,h1),P(f1,r0,h1)];
  if(!omitFront)quad(g,pts,[0,1,2,3]);
  for(const ids of [[4,7,6,5],[0,3,7,4],[1,5,6,2],[3,2,6,7],[0,4,5,1]])quad(g,pts,ids);
  return pts;
}
function buffer(g){
  const a=new THREE.BufferGeometry();
  a.setAttribute('position',new THREE.Float32BufferAttribute(g.p,3));
  a.setIndex(g.i);
  if(g.uv.length)a.setAttribute('uv',new THREE.Float32BufferAttribute(g.uv,2));
  a.computeVertexNormals();a.computeBoundingSphere();
  return a;
}
export function installAG07DistanceBoards({renderer,scene,track,trackId}){
  const plan=planFor(trackId);
  if(!plan)return null; // unknown-track no-op
  if(Math.abs(track.length-plan.length)>.02||track.count!==plan.count)
    throw new Error('AG07 board plan does not match canonical '+trackId);
  const group=new THREE.Group();group.name='ag07-braking-distance-boards';
  const body={p:[],uv:[],i:[]},face={p:[],uv:[],i:[]};
  let n=0;
  for(const {s:cornerS,boards,faceScale} of plan.zones){
    for(const [dist,side,offset,b0,b1] of boards){
      const s=wrapS(track,cornerS-dist),p=ag07BoardPose(track,s,side,offset);
      const [panel,left,right]=ag07BoardVolumes(b0,b1,faceScale);
      const pts=cuboid(body,p,panel,true);
      const slice=labels.indexOf(dist)/4,edge=1/1024,lower=2/256,upper=1-lower;
      const uv=[[slice+edge,lower],[slice+.25-edge,lower],[slice+.25-edge,upper],[slice+edge,upper]];
      quad(face,pts,[0,1,2,3],uv);
      cuboid(body,p,left);cuboid(body,p,right);n++;
    }
  }
  if(!n)return null;
  const fs=new THREE.Mesh(buffer(face),new THREE.MeshBasicMaterial({map:texture(renderer),side:THREE.FrontSide}));
  const shell=new THREE.Mesh(buffer(body),new THREE.MeshLambertMaterial({color:0x667d83,side:THREE.FrontSide}));
  shell.name='ag07-distance-board-steel';fs.name='ag07-distance-board-numbers';
  group.add(shell,fs);scene.add(group);
  return {group,stats:Object.freeze({course:trackId,zones:plan.zones.length,boards:n,draws:2,
    triangles:(face.i.length+body.i.length)/3,extraFramePasses:0})};
}
