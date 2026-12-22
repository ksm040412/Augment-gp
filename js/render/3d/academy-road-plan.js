// Rendering-only plan: distance is the official centreline arclength and +lateral is driver-right.
// Local objects never enter the race, collider or augmentation lists.
import {poseAt} from '../../sim/track.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// 화살표를 코너 안쪽으로 조금 붙인다: 앞뒤 12m 방향 변화에 비례 (오른쪽 코너 = +)
function cornerSide(track,s){
  const d=poseAt(track,s+12).heading-poseAt(track,s-12).heading;
  return clamp(Math.atan2(Math.sin(d),Math.cos(d))/.5,-1,1);
}
// 지금 단계(marks)의 안내만 그린다. '안내 없이' 단계(null)는 아무것도 그리지 않는다.
export function roadPlan(track,lesson,marks=null){
  const arrows=[],cones=[],boards=[],banners=[],patches=[];
  function run(a,b,spacing,offset=()=>0){for(let s=a;s<=b;s+=spacing)arrows.push({s,l:offset(s,poseAt(track,s).halfWidth)});}
  function coneRun(a,b,spacing,sides=[-1,1]){for(let s=a;s<=b;s+=spacing)for(const side of sides)cones.push({s,side});}
  function board(s,side,ink){boards.push({s,side,ink});}
  function banner(s,side){banners.push({s,side});}
  let brakeFrom=null,brakeTo=null;
  for(const [a,b,spacing,side] of marks?.run??[])run(a,b,spacing,(s,w)=>side??cornerSide(track,s)*w*.4);
  for(const [kind,start,end] of marks?.patches??[])patches.push({kind,start,end});
  for(const x of marks?.boards??[])board(...x);
  for(const x of marks?.banners??[])banner(...x);
  for(const [a,b,spacing,sides] of marks?.cones??[])coneRun(a,b,spacing,sides);
  for(const {s,l,w} of marks?.gates??[])for(const at of [l-w,l+w])cones.push({s,side:1,l:at,scale:1.9}); // 멀리서도 보이게 크게
  if(marks?.brake)[brakeFrom,brakeTo]=marks.brake;
  return {lesson,arrows,cones,boards,banners,patches,brakeFrom,brakeTo};
}
export function advisoryStoppingDistance(speed,brakeDecel){
  // v²/2a plus 0.32s reading/press allowance. Visual cue only, no brake input/AI action.
  const v=Math.max(0,speed);
  return v*v/(2*Math.max(1,brakeDecel))+v*.32;
}
