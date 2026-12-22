// 2강 스타트: 공식 출발 신호·부정 출발·반응 시간 기록을 그대로 쓴다.
import {ag07LaunchPlan} from './ag07-launch.js';
import {formatReactionTime} from '../sim/start-reaction.js';

export const LAUNCH_METERS=50;
const launch=(i,more)=>({
  control:'throttle',clearOnBegin:true,
  // 소등까지의 시간은 공식 무작위 범위 그대로다. 시도할 때마다 달라 순서를 외울 수 없다.
  build(x){
    const seed=59+i*101+(x.tries??0)*7,plan=ag07LaunchPlan(new URLSearchParams({launchSeed:String(seed)}));
    return {lights:plan.lights,reactionSeed:seed,pole:true};
  },
  marks:{run:[[-12,75,8]],boards:[[19,-1,'launch']],banners:[[LAUNCH_METERS+2,1]]},
  step(x){
    const reaction=x.race.launchReaction,view=reaction?.view(x.id);
    if(reaction?.jumpStatus(x.id,x.race.tick)?.penalized)return {fail:'부정 출발! 빨간불이 켜져 있을 때 가속을 눌렀어요. 실제 경기라면 1초 늦게 출발해요. 다섯 개가 모두 꺼진 뒤 누르세요.'};
    if(view?.tick==null)return false;
    x.memo['launch'+i]=view.delayTicks;
    return x.moved>=LAUNCH_METERS&&x.speed>5;
  },
  info(x){
    const view=x.race.launchReaction?.view(x.id);
    if(view?.tick!=null)return '반응 '+formatReactionTime(view.delayTicks);
    const lights=x.lights();
    return lights.phase==='go'?'지금 가속!':i===2?'':lights.lit?'빨간불 '+lights.lit+'개 · 아직 기다리세요':'신호를 기다리세요';
  },
  progress:x=>Math.max(0,x.moved)/LAUNCH_METERS,
  result:x=>'반응 시간 '+formatReactionTime(x.memo['launch'+i]),
  ...more,
});
export const LESSON_2={stages:[
  launch(0,{mode:'배우기',name:'신호 배우기',goal:'다섯 불이 꺼지면 가속',hint:'빨간불이 하나씩 켜졌다가 한꺼번에 꺼집니다. 꺼지는 순간 가속을 누르세요.',
    brief:['빨간불 5개가 모두 꺼지면 가속하세요.','먼저 누르면 부정 출발이에요.']}),
  launch(1,{mode:'연습',name:'한 번 더',goal:'소등에 맞춰 다시 출발',hint:'불이 꺼지는 때는 매번 조금씩 달라요. 미리 짐작하지 마세요.',
    brief:['이번에는 안내가 줄어요.','꺼지는 때는 매번 달라요. 보고 누르세요.']}),
  launch(2,{mode:'도전',name:'실전 출발',goal:'안내 없이 출발',hint:'앞의 두 번과 같은 방법이에요.',quiet:true,
    brief:['안내 없이 혼자 출발해 보세요.']}),
],
summary:x=>{
  const all=[0,1,2].map(i=>x.memo['launch'+i]),best=Math.min(...all);
  return [...all.map((t,i)=>(i+1)+'회 '+formatReactionTime(t)),'최고 기록 '+formatReactionTime(best)];
}};
