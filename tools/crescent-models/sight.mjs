// 막으면 안 되는 시선: 공식 제동판과 코너 정점, T-Cam·콕핏 → 앞 도로 150m(가운데·양 끝).
import {officialSightRays} from '../course-scenery/sightlines.mjs';
import {ridgeSightRays} from '../ridge-models/sight.mjs';
import {poseAt} from '../../js/sim/track.js';
import {cockpitView,tcamView} from '../../js/render/3d/ag05-cockpit.js';
import {cockpitPose} from '../../js/render/3d/cockpit.js';
import {tcamPose} from '../../js/render/3d/tcam.js';
// 코너 정점(곡률이 가장 큰 곳의 안쪽 끝)도 바퀴마다 모두 본다: 170m 앞부터, 앞쪽 시야 안에서
export function apexRays(track){
  const n=track.count,at=[],rays=[];
  for(let k=0;k<n;k++){const a=track.curvature,b=Math.abs(a[k]);if(b<.0022||b<Math.abs(a[(k+n-1)%n])||b<=Math.abs(a[(k+1)%n]))continue;const u=Math.sign(a[k])*track.hw[k]*.88;at.push([track.cum[k],track.xs[k]-track.ty[k]*u,track.ys[k]+track.tx[k]*u]);}
  for(let k=0;k<n;k+=2){
    const s=track.cum[k],car=poseAt(track,s);
    for(const e of [cockpitPose(car,cockpitView.eye,cockpitView.optics),tcamPose(car,tcamView.optics)])for(const [t,x,z] of at){
      const ahead=(t-s+track.length)%track.length,dx=x-e.x,dz=z-e.y,L=Math.hypot(dx,dz);
      if(ahead>5&&ahead<240&&L<170&&(dx*Math.cos(car.heading)+dz*Math.sin(car.heading))/L>.7)for(const h of [.1,.9])rays.push([e.x,e.height,e.y,dx,h-e.height,dz]);
    }
  }
  return rays;
}
export const crescentSightRays=track=>[...officialSightRays(track,'crescent-bay').map(r=>r.slice(0,6)),...ridgeSightRays(track,{},{buildings:0,triangles:0}),...apexRays(track)];
