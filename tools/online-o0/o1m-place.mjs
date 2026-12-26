// 검사 도우미: 실제 방의 차를 결승선 앞에 옮겨 놓아 완주 직전 상황을 바로 만든다. 게임은 쓰지 않는다.
import {poseAt,project} from '../../js/sim/track.js';
// 결승선 d m 앞, 마지막 랩에 세우거나(v=0) 달리게 한다.
export function place(room,id,d,v=0,lap=room.race.laps-1){
  const t=room.circuit,s=room.race.byId[id].session,p=poseAt(t,t.length-d),q=project(t,p.x,p.y,p.index),last=t.checkpoints.length-1,cp=t.checkpoints[last];
  Object.assign(s.car,{x:p.x,y:p.y,heading:p.heading,vx:Math.cos(p.heading)*v,vy:Math.sin(p.heading)*v,yaw:0});
  Object.assign(s,{...q,lap,started:true,lastCp:last,nextCp:0,anchorS:cp,anchorDist:t.length*lap+cp,dist:t.length*lap+q.s,surface:'asphalt',pushAhead:0});
  if(s.lapTimes.length!==lap){s.lapTimes=Array.from({length:lap},(_,i)=>40+i+s.car.x%1);s.bestLap=lap?Math.min(...s.lapTimes):null;}
}
