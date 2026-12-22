// Rendering-only plan: distance is the official centreline arclength and +lateral is driver-right.
// Local objects never enter the race, collider or augmentation lists.
import {CORNER_TARGETS} from '../../ui/academy-targets.js';
import {poseAt} from '../../sim/track.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function ease(x){const t=clamp(x,0,1);return t*t*(3-2*t);}
export function cornerLine(s,halfWidth){
  const outside=-halfWidth*.35,inside=halfWidth*.55;
  return s<980?outside+(inside-outside)*ease((s-867)/128):inside+(outside-inside)*ease((s-1025)/106);
}
// 화살표를 코너 안쪽으로 조금 붙인다: 앞뒤 12m 방향 변화에 비례 (오른쪽 코너 = +)
function cornerSide(track,s){
  const d=poseAt(track,s+12).heading-poseAt(track,s-12).heading;
  return clamp(Math.atan2(Math.sin(d),Math.cos(d))/.5,-1,1);
}
// Use only the region supplied by the lesson. Without it, show neutral guidance.
export function roadPlan(track,lesson,target=null,marks=undefined){
  const arrows=[],cones=[],boards=[],banners=[],patches=[];
  function run(a,b,spacing,offset=()=>0){for(let s=a;s<=b;s+=spacing)arrows.push({s,l:offset(s,poseAt(track,s).halfWidth)});}
  function coneRun(a,b,spacing,sides=[-1,1]){for(let s=a;s<=b;s+=spacing)for(const side of sides)cones.push({s,side});}
  function board(s,side,ink){boards.push({s,side,ink});}
  function banner(s,side){banners.push({s,side});}
  let brakeFrom=null,brakeTo=null;
  if(marks!==undefined){ // 단계표 수업: 지금 단계의 안내만 그린다. '안내 없이' 단계(null)는 비운다
    for(const [a,b,spacing,side] of marks?.run??[])run(a,b,spacing,(s,w)=>side??cornerSide(track,s)*w*.4);
    for(const [kind,start,end] of marks?.patches??[])patches.push({kind,start,end});
    for(const x of marks?.boards??[])board(...x);
    for(const x of marks?.banners??[])banner(...x);
    for(const [a,b,spacing,sides] of marks?.cones??[])coneRun(a,b,spacing,sides);
    for(const {s,l,w} of marks?.gates??[])for(const at of [l-w,l+w])cones.push({s,side:1,l:at});
    if(marks?.brake)[brakeFrom,brakeTo]=marks.brake;
    return {lesson,arrows,cones,boards,banners,patches,brakeFrom,brakeTo};
  }
  if(lesson===1){
    if(target){
      brakeFrom=target.start;brakeTo=target.end;
      run(brakeFrom-205,brakeTo+5,5.5);
      patches.push({kind:'stop',start:target.start,end:target.end});
      coneRun(brakeFrom-176,brakeTo,10);
      for(const [d,ink] of [[100,'100'],[50,'50'],[0,'0']])board(brakeFrom-d,-1,ink);
      board(brakeFrom,1,'target');board(brakeTo,1,'end');
      // Repeat the signs inside the marked length, but never show a false distance.
      const inside=brakeFrom+Math.min(29,(brakeTo-brakeFrom)*.48);
      board(inside,-1,'brake');board(inside+2.2,1,'target');
      banner(brakeTo+7,-1);banner(brakeTo+7,1);
    }else{
      // Whole loop in one draw; the shader only shows the next 125 m. Learners can take their time.
      run(0,track.length-1,6.5);
      coneRun(84,210,12);board(112,-1,'control');board(146,1,'steer');banner(170,1);banner(200,-1);
    }
  }else if(lesson===2){
    run(-12,65,8);board(19,-1,'launch');banner(52,1);
  }else if(lesson===3){
    const {braking,apex,exit}=CORNER_TARGETS;
    brakeFrom=braking.start;brakeTo=braking.end;
    run(braking.start-85,exit.end,5.8,cornerLine);
    patches.push({kind:'brake',...braking},{kind:'apex',...apex},{kind:'exit',...exit});
    for(const [d,ink] of [[100,'100'],[50,'50'],[0,'0']])board(braking.start-d,-1,ink);
    board(apex.start,1,'apex');board(exit.start,-1,'exit');banner(apex.end,1);
    coneRun(braking.start-18,braking.start+35,9,[-1]);coneRun(apex.start,apex.end,9,[1]);
  }else if(lesson===4){
    // The slower car is staged to the right. Guidance stays left during both drills;
    // no arrow ever asks the learner to cross a lapping car's path.
    run(98,540,8,(_s,w)=>-Math.min(3.6,w*.52));board(153,-1,'pass');board(215,-1,'yield');
    coneRun(118,182,13,[-1]);banner(243,1);
  }else if(lesson===5){run(-15,70,8);board(28,1,'augment');}
  else if(lesson===6){board(160,-1,'evolve');board(415,1,'evolve');banner(540,1);}
  else if(lesson===7){run(65,170,9);board(146,1,'repair');}
  // Graduation keeps the official competition view and existing chequered stripe.
  return {lesson,arrows,cones,boards,banners,patches,brakeFrom,brakeTo};
}
export function advisoryStoppingDistance(speed,brakeDecel){
  // v²/2a plus 0.32s reading/press allowance. Visual cue only, no brake input/AI action.
  const v=Math.max(0,speed);
  return v*v/(2*Math.max(1,brakeDecel))+v*.32;
}
