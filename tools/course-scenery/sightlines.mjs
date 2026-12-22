// Authoring only. Open a sight corridor from both real game lenses to an
// upcoming brake plate, including the side of a hairpin that a distance-only
// board exclusion misses. No runtime raycasts or changes to official signage.
import {poseAt} from '../../js/sim/track.js';
import {ag07BoardPose,ag07BoardPoint,ag07BoardVolumes} from '../../js/render/3d/ag07-distance-boards.js';
import {cockpitView,tcamView} from '../../js/render/3d/ag05-cockpit.js';
import {cockpitPose,cockpitFov} from '../../js/render/3d/cockpit.js';
import {tcamPose,tcamFov,projectTcam} from '../../js/render/3d/tcam.js';
import {AG07_BRAKING_PLAN} from '../../js/render/3d/ag07-board-plan.js';
const aspect=16/9;
// Conservative kit envelopes above the surveyed base. Low tyre walls must
// not veto a ray that passes safely overhead. A fence is treated as solid.
const height={fence:3.5,ad:2.39,tyres:.96,marshal:2.92,lamp:10,stand:5.87,start:5.34};
export function officialSightRays(track,id){
  const targets=[];
  for(const z of AG07_BRAKING_PLAN[id]?.zones??[])for(const [d,side,off,b0,b1] of z.boards){
    const s=z.s-d,p=ag07BoardPose(track,s,side,off),[, ,lo,hi,b,h]=ag07BoardVolumes(b0,b1,z.faceScale)[0];
    for(const r of [lo,0,hi])targets.push({s,p:ag07BoardPoint(p,0,r,(b+h)/2),front:p.a});
  }
  // Opposite edges of the Crescent Bay switchbacks are visible across
  // infield. Protect the actual near-side apex at both bends, not a raster
  // pixel, hard-coded camera station or the AG07 course appearance.
  if(id==='crescent-bay')for(let k=1;k<track.count-1;k++){
    const s=track.cum[k],a=track.curvature[k],b=Math.abs(a);
    if(!((s>=940&&s<=975)||(s>=2148&&s<=2195))||b<.006||b<Math.abs(track.curvature[k-1])||b<=Math.abs(track.curvature[k+1]))continue;
    const u=Math.sign(a)*track.hw[k]*.88;targets.push({s,p:[track.xs[k]-track.ty[k]*u,.10,track.ys[k]+track.tx[k]*u]});
  }
  const rays=[];
  // Sample full canonical approaches at ~4 m, not the six screenshot poses.
  for(let k=0;k<track.count;k+=2){
    const s=track.cum[k],car=poseAt(track,s);
    const eyes=[[cockpitPose(car,cockpitView.eye,cockpitView.optics),cockpitFov(aspect,cockpitView.optics)],
      [tcamPose(car,tcamView.optics),tcamFov(aspect,tcamView.optics)]];
    for(const t of targets){
      const ahead=(t.s-s+track.length)%track.length;if(ahead<4||ahead>340)continue;
      const [x,y,z]=t.p;
      for(const [eye,fov] of eyes){
        const dx=x-eye.x,dz=z-eye.y,dy=y-eye.height;if(dx*dx+dz*dz>246*246)continue;
        if(t.front!==undefined&&dx*Math.cos(t.front)+dz*Math.sin(t.front)<=0)continue;
        const q=projectTcam(eye,fov,aspect,{x,y:z,h:y});
        if(q.z<=0||q.u<-.01||q.u>1.01||q.v<0||q.v>1)continue;
        rays.push([eye.x,eye.height,eye.y,dx,dy,dz,Math.min(x,eye.x),Math.max(x,eye.x),Math.min(z,eye.y),Math.max(z,eye.y)]);
      }
    }
  }
  return rays;
}
export function sightlineSurvey(track,id){
  const rays=officialSightRays(track,id);
  return r=>{
    const c=Math.cos(r.heading),s=Math.sin(r.heading),radius=Math.hypot(r.length,r.width)/2+.55;
    const l=r.length/2+.18,w=r.width/2+.18,h=Math.max(0,-r.base)+height[r.kind]+.14;
    for(const [x,y,z,dx,dy,dz,x0,x1,z0,z1] of rays){
      if(r.x+radius<x0||r.x-radius>x1||r.z+radius<z0||r.z-radius>z1)continue;
      const fx=x-r.x,fz=z-r.z,p=[fx*c+fz*s,y-r.base,-fx*s+fz*c],v=[dx*c+dz*s,dy,-dx*s+dz*c];
      let a=.0001,b=.9999;
      for(const [i,lo,hi] of [[0,-l,l],[1,0,h],[2,-w,w]]){
        if(Math.abs(v[i])<1e-8){if(p[i]<lo||p[i]>hi){a=2;break;}continue;}
        const l0=(lo-p[i])/v[i],l1=(hi-p[i])/v[i];
        a=Math.max(a,Math.min(l0,l1));b=Math.min(b,Math.max(l0,l1));if(a>b)break;
      }
      if(a<=b)return false;
    }
    return true;
  };
}
