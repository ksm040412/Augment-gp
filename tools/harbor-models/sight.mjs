// 막으면 안 되는 시선: T-Cam·콕핏 → 앞 도로(가운데·양 끝), 제동판, 방향 화살표.
import {poseAt} from '../../js/sim/track.js';
import {offsetPointAt} from '../../js/render/3d/track-geometry.js';
import {cockpitView,tcamView} from '../../js/render/3d/ag05-cockpit.js';
import {cockpitPose} from '../../js/render/3d/cockpit.js';
import {tcamPose} from '../../js/render/3d/tcam.js';
import {officialSightRays} from '../course-scenery/sightlines.mjs';
export function harborSightRays(track,arrows){
  const boards=[600,700,800].flatMap(s=>[-1,1].map(side=>{const q=offsetPointAt(track,s,side*(poseAt(track,s).halfWidth+track.grass-1.2));return [q.x,1.4,q.y];}));   // 잔디 위 300·200·100
  const rays=officialSightRays(track,'harbor-ring').map(r=>r.slice(0,6));
  for(let k=0;k<track.count;k+=2){
    const s=track.cum[k],car=poseAt(track,s);
    for(const e of [cockpitPose(car,cockpitView.eye,cockpitView.optics),tcamPose(car,tcamView.optics)]){
      const add=(x,y,z)=>rays.push([e.x,e.height,e.y,x-e.x,y-e.height,z-e.y]);
      for(let d=10;d<=150;d+=10){const t=(s+d)%track.length,w=poseAt(track,t).halfWidth;for(const u of [-.95,0,.95]){const q=offsetPointAt(track,t,u*w);add(q.x,.1,q.y);}}
      for(const p of [...boards,...arrows]){const dx=p[0]-e.x,dz=p[2]-e.y,L=Math.hypot(dx,dz),f=(dx*Math.cos(car.heading)+dz*Math.sin(car.heading))/L;if(L>8&&L<150&&f>.8)for(const h of [-.6,.6])add(p[0],p[1]+h,p[2]);}
    }
  }
  return rays;
}
