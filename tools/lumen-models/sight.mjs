// 막으면 안 되는 시선: 공식 제동판, T-Cam·콕핏 → 앞 도로 150m(가운데·양 끝), 코너 방향 화살표.
import {officialSightRays} from '../course-scenery/sightlines.mjs';
import {ridgeSightRays} from '../ridge-models/sight.mjs';
import {SOURCE} from '../../js/render/3d/ag07-lumen-city-land.js';
export const isArrow=(c,q)=>c.getX(q)>.8&&c.getY(q)>.9&&c.getZ(q)>.95;
export function lumenSightRays(track,{position,index,color}){
  const arrows=[];for(let t=SOURCE.marks;t<SOURCE.triangles;t++)if(isArrow(color,index[t*3]))arrows.push(index[t*3],index[t*3+1],index[t*3+2]);
  return [...officialSightRays(track,'lumen-city').map(r=>r.slice(0,6)),...ridgeSightRays(track,{position,index:arrows},{buildings:0,triangles:arrows.length/3})];
}
// 제동 예고(호박색)와 출구 표시(청록색)의 자리
export function lightMarks({position,index,color},where){
  const out=[];
  for(let t=SOURCE.marks;t<SOURCE.triangles;t++){
    const q=index[t*3],r=color.getX(q),g=color.getY(q),b=color.getZ(q),kind=r>.9&&g<.6&&b<.2?'amber':r<.25&&g>.8&&b>.9?'cyan':null;if(!kind)continue;
    const x=position[q*3],z=position[q*3+2];if(!out.some(m=>Math.hypot(m.x-x,m.z-z)<3))out.push({kind,x,z,s:where(x,z,12).s});
  }
  return out;
}
