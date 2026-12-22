// Test-only deterministic placement. No URL, save state, or debug bypass in game.
import {poseAt,wrapS} from '../../js/sim/track.js';
export function place(r,id,progress,lateral=0,speed=35){
  const c=r.byId[id],s=c.session,t=r.track,arc=wrapS(t,progress),p=poseAt(t,arc);
  const tx=Math.cos(p.heading),ty=Math.sin(p.heading);
  Object.assign(s.car,{x:p.x-ty*lateral,y:p.y+tx*lateral,heading:p.heading,vx:tx*speed,vy:ty*speed,yaw:0});
  const cp=t.checkpoints.findLastIndex(x=>x<=arc),lap=Math.floor(progress/t.length);
  Object.assign(s,{started:true,lap,s:arc,index:p.index,lateral,surface:'asphalt',locked:false,lastCp:cp,
    nextCp:(cp+1)%t.checkpoints.length,dist:progress,anchorDist:lap*t.length+t.checkpoints[cp],
    anchorS:t.checkpoints[cp],pushAhead:0});
  c.ghost=null;c.finished=false;c.spin.active=false;
  return c;
}
