// 증강 효과가 켜지고 꺼지는 순간 내 차 위치가 얼마나 보정되는지 카드·진화·시너지별로 잰다.
// 실제 방·이진 형식·화면 예측을 가짜 시계로 이은 로컬 계산이다. 실제 인터넷·실기기 결과가 아니다.
// node tools/online-o0/o1m2-lag.mjs [지연 0|60|120|200] [조합 번호들] → 한 줄 JSON. 조합은 o1m2-same.mjs BUILDS.
import {lagRun,quantile} from './o1m-lag.mjs';
import {BUILDS,offerCard} from './o1m2-same.mjs';
import {augmentationView} from '../../js/sim/augment.js';
import {augmentFeedbackView} from '../../js/sim/augment-feedback.js';
import {synergyRaceView} from '../../js/sim/synergy-runtime.js';
const WINDOW=6; // 스냅샷 2장. 이 안에서 바뀐 효과가 하나뿐일 때만 그 효과의 보정으로 센다
// 지금 켜진 효과의 이름 → 크기. 크기만 바뀌어도(중첩·순위) 변화로 센다
function effects(race,id){
  const out=new Map(),fb=augmentFeedbackView(race,id),v=augmentationView(race,id);
  for(const s of fb?.states??[])if(s.benefit||s.active)out.set(s.id,JSON.stringify(s.delta??null));
  for(const c of v.cards)if(c.evolution?.evolved)out.set(c.id+'◆진화',1);
  for(const c of synergyRaceView(race,id)?.completed??[])if(c.active)out.set('시너지 '+c.id+(c.stage?':'+c.stage:''),1);
  return out;
}
export function measureBuild({link,build,seed=73,seconds=460}){
  const rows=[],log=new Map(),last=new Map(),base=[];
  const pair=[build,BUILDS[(BUILDS.indexOf(build)+5)%BUILDS.length]];
  lagRun({link,seed,seconds,
    prepick(room,links){links.forEach((l,i)=>{const id=l.seat.carId,card=pair[i][room.seq-1];
      if(room.deck.cars[id].offer&&!room.deck.cars[id].owned.includes(card)&&room.deck.cars[id].offer.candidates[0]!==card)offerCard(room,id,card);});},
    afterStep(room,links){if(room.phase!=='RACING')return;for(const l of links){const id=l.seat.carId,now=effects(room.race,id),old=last.get(id);last.set(id,now);if(!old)continue;
      const a=log.get(id)??[];log.set(id,a);for(const k of new Set([...now.keys(),...old.keys()]))if(now.get(k)!==old.get(k))a.push({tick:room.race.tick,k,on:now.has(k)});
      while(a.length&&a[0].tick<room.race.tick-240)a.shift();}},
    onCorrection(l,c){
      const quiet=!(c.hitAgo!==null&&c.hitAgo<=45)&&c.wallAgo>45&&c.grass>30&&c.recovered>120&&!c.spinning;
      if(!quiet)return;const near=(log.get(l.seat.carId)??[]).filter(e=>e.tick>c.tick-WINDOW&&e.tick<=c.tick),names=[...new Set(near.map(e=>e.k))];
      if(!names.length)base.push(c.m);else if(names.length===1)rows.push([names[0],c.m]);else rows.push([names.sort().join(' + '),c.m]);
    }});
  return {link,build,rows,base};
}
if(process.argv[1]?.endsWith('o1m2-lag.mjs')){
  const link=process.argv[2]??'60',which=(process.argv[3]??'0').split(',').map(Number),by={},base=[];
  for(const i of which){const r=measureBuild({link,build:BUILDS[i]});base.push(...r.base);for(const [k,m] of r.rows)(by[k]??=[]).push(m);}
  console.log(JSON.stringify({link,which,base:{n:base.length,p99:quantile(base,.99),max:base.length?Math.max(...base):0},by}));
}
