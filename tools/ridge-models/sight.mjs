// 막으면 안 되는 시선: T-Cam·콕핏 → 앞 도로(가운데·양 끝)와 코너 방향 화살표.
import {poseAt} from '../../js/sim/track.js';
import {offsetPointAt} from '../../js/render/3d/track-geometry.js';
import {cockpitView,tcamView} from '../../js/render/3d/ag05-cockpit.js';
import {cockpitPose} from '../../js/render/3d/cockpit.js';
import {tcamPose} from '../../js/render/3d/tcam.js';
export function ridgeSightRays(track,{position,index},range){
  const signs=[];                                          // 화살표 판 가운데(기존 배경 파일)
  for(let t=range.buildings;t<range.triangles;t++){
    const p=[0,1,2].map(i=>index[t*3+i]*3).map(q=>[position[q],position[q+1],position[q+2]]),m=[0,1,2].map(k=>(p[0][k]+p[1][k]+p[2][k])/3);
    if(m[1]>1.7&&!signs.some(s=>Math.hypot(s[0]-m[0],s[2]-m[2])<5))signs.push([m[0],2.85,m[2]]);
  }
  const rays=[];
  for(let k=0;k<track.count;k+=2){
    const s=track.cum[k],car=poseAt(track,s);
    for(const e of [cockpitPose(car,cockpitView.eye,cockpitView.optics),tcamPose(car,tcamView.optics)]){
      const add=(x,y,z)=>rays.push([e.x,e.height,e.y,x-e.x,y-e.height,z-e.y]);
      for(let d=10;d<=150;d+=10){const w=poseAt(track,(s+d)%track.length).halfWidth;for(const u of [-.95,0,.95]){const q=offsetPointAt(track,(s+d)%track.length,u*w);add(q.x,.1,q.y);}}
      for(const p of signs){const dx=p[0]-e.x,dz=p[2]-e.y,L=Math.hypot(dx,dz),f=(dx*Math.cos(car.heading)+dz*Math.sin(car.heading))/L;if(L>8&&L<170&&f>.8)for(const h of [-1,1])add(p[0],p[1]+h,p[2]);}
    }
  }
  return rays;
}
