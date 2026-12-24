// 막으면 안 되는 시선: T-Cam·콕핏 → 앞 도로(가운데·양 끝)와 코너 방향 화살표.
import {poseAt} from '../../js/sim/track.js';
import {offsetPointAt} from '../../js/render/3d/track-geometry.js';
import {cockpitView,tcamView} from '../../js/render/3d/ag05-cockpit.js';
import {cockpitPose} from '../../js/render/3d/cockpit.js';
import {tcamPose} from '../../js/render/3d/tcam.js';
import {officialSightRays} from '../course-scenery/sightlines.mjs';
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
export const OLD={triangles:24616,buildings:23560};       // 옛 파일의 방향 화살표 삼각형 범위
export const parkSightRays=(track,src)=>[...officialSightRays(track,'ridge-park').map(r=>r.slice(0,6)),...ridgeSightRays(track,src,OLD),...apexRays(track)];
