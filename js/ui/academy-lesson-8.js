// 8강 졸업 경기: 하버 링 1랩 실제 경기. 합격 조건은 처음 만든 때와 같다 (정상 출발·첫 헤어핀 무접촉·증강 효과·완주). 순위는 보지 않는다.
import {ag07LaunchPlan} from './ag07-launch.js';
import {augmentFeedbackView} from '../sim/augment-feedback.js';

const launched=x=>{const r=x.race.launchReaction;return r?.view(x.id)?.tick!=null&&!r.jumpStatus?.(x.id,x.race.tick)?.penalized;};
const list=x=>[['정상 출발',launched(x)],['첫 헤어핀 무접촉',x.data.corner===true],['증강 효과 발동',!!x.data.card],['1랩 완주',x.race.byId[x.id].finished&&x.session.lapTimes.length===1]];
export const LESSON_8={stages:[
  {mode:'도전',name:'졸업 경기',goal:'하버 링 1랩 완주',hint:'순위는 상관없어요. 정상 출발하고 첫 헤어핀을 접촉 없이 돌아 완주하세요.',control:'throttle',marks:null,
    build:()=>({offer:{seed:28},lights:ag07LaunchPlan(new URLSearchParams({launchSeed:'59'})).lights,reactionSeed:59,laps:1}),
    pickerNote:'정상 출발 · 헤어핀 무접촉 · 증강 효과 · 완주가 졸업 조건',
    hands:false,
    enter(x){x.data={prev:x.s,corner:null,open:null};},
    step(x){
      const d=x.data,s=x.s,me=x.race.byId[x.id],prev=d.prev;d.prev=s;
      if(augmentFeedbackView(x.race,x.id)?.states.some(c=>c.active||c.passive))d.card=true;
      const clean=o=>x.session.surface==='asphalt'&&me.contact.count===o.contacts&&x.session.recoveries===o.recoveries&&x.session.wallContact!==0;
      if(prev<900&&s>=900&&s<950)d.open={contacts:me.contact.count,recoveries:x.session.recoveries,ok:x.session.surface==='asphalt'&&!me.contact.active.length};
      else if(d.open&&!clean(d.open))d.open.ok=false;
      if(d.open&&s>=1080&&s<1150){d.corner=d.open.ok;d.open=null;}
      if(!me.finished)return false;
      const missing=list(x).filter(([,ok])=>!ok).map(([name])=>name);
      if(missing.length)return {fail:'완주! 아직 통과하지 못한 항목: '+missing.join(', ')+'. 다시 도전해 보세요.'};
      x.memo.list=list(x);x.memo.time=x.session.lapTimes[0];return true;
    },
    info(x){
      if(!x.data.card&&x.race.tick===0)return '증강을 고르세요';
      return list(x).map(([name,ok],i)=>(ok?'✓':i===1&&x.data.corner===false?'✗':'○')+['출발','헤어핀','증강','완주'][i]).join(' ');
    },
    progress:x=>Math.max(0,x.session.dist)/x.track.length},
],
summary:x=>[...x.memo.list.map(([name])=>'✓ '+name),'랩 타임 '+x.memo.time.toFixed(3)+'초']};
