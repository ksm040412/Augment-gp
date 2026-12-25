// 통신이 흔들리거나 잠깐 막혔다 몰려올 때 상대 차 그림을 비교한다. 로컬 재현이고 실제 인터넷·실기기 결과가 아니다.
//   node tools/online-o0/o1m-rough.mjs [비교할 옛 o1-motion.js] [상황 이름 일부]
// 튐 = 한 장 사이에 속도로 설명되지 않는 이동. 늦음 = 서버의 지금보다 얼마나 과거를 보여 주는가.
// 간격 오차 = 45m 안 상대와의 앞뒤 간격(그림 − 서버). 순서 다름 = 20m 안에서 앞뒤가 서버와 다르게 보인 장.
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createO1Motion} from '../../js/online/o1-motion.js';
import {recover} from '../../js/sim/session.js';
import {lagRun,quantile} from './o1m-lag.mjs';
const seconds=60,run=(name,o)=>({name,o:{seconds,...o}});
const stall=ms=>({first:9000,every:7000,ms}),good={base:56,spread:0},real={base:56,spread:27};
export const CASES=[
  ...[[60,0],[120,0],[200,0],[56,27],[105,35],[180,45],[80,70],[100,130]].map(([base,spread])=>run('흔들림 '+base+'~'+spread,{link:{base,spread}})),
  ...[300,500,1000].map(ms=>run('막힘 '+ms+'ms',{link:real,stall:stall(ms)})),
  ...[[good,'좋음'],[{base:100,spread:130},'나쁨']].flatMap(([link,q])=>[
    run('충돌 '+q,{link,seconds:14,contacts:true,stage:{speed:70,closing:8}}),
    run('급정지 '+q,{link,seconds:14,stage:{speed:70,closing:2,brake:true}}),
    run('부딪히며 달리기 '+q,{link,careless:true}),
    run('복구 '+q,{link,seconds:40,recoverAt:[600,1100,1600]})]),
];
export function measure({recoverAt=null,...o},motionOf=createO1Motion){
  const gaps=[],late=[];let near=0,wrong=0,wrongRun=0,longest=0;const runs=new Map();
  const r=lagRun({...o,motionOf,afterStep:recoverAt&&((room,links)=>{
    if(recoverAt.includes(room.race.tick-room.goTick))recover(room.race.byId[links[1].seat.carId].session);
  }),trace:({l,who,id,c,p,f})=>{
    if(who==='self')return;
    const room=l.room,me=room.race.byId[l.seat.carId].session.car,real=room.race.byId[id].session.car;
    const co=Math.cos(me.heading),si=Math.sin(me.heading),truth=(real.x-me.x)*co+(real.y-me.y)*si,side=Math.hypot(real.x-me.x,real.y-me.y);
    const v=Math.hypot(real.vx,real.vy);
    if(v>20)late.push(((real.x-c.x)*real.vx+(real.y-c.y)*real.vy)/v/v*1000);
    if(side<45){const sc=Math.cos(f.self.heading),ss=Math.sin(f.self.heading),drawn=(c.x-f.self.x)*sc+(c.y-f.self.y)*ss;gaps.push(Math.abs(drawn-truth));
      if(side<20){near++;const key=l.i+id;if(Math.sign(drawn)!==Math.sign(truth)&&Math.abs(truth)>.5){wrong++;runs.set(key,(runs.get(key)??0)+1);longest=Math.max(longest,runs.get(key));}else runs.set(key,0);}}
  },prepick:(room,links)=>{for(const l of links)l.room=room;}});
  const s=r.summary(),q=(a,p)=>a.length?Number(quantile(a,p).toFixed(2)):null;
  return {hop30:s.otherHop.over30cm,hopMax:s.otherHop.max,hopP99:s.otherHop.p99,lateP50:q(late,.5),lateP95:q(late,.95),gapP50:q(gaps,.5),gapP95:q(gaps,.95),wrong,near,wrongLongMs:Math.round(longest*1000/60),
    overlapMax:s.overlapMaxM,overlapFrames:s.overlapFrames,hits:s.hits,selfMax:s.selfHop.max,selfCorrMax:Math.max(s.maxNearHitM??0,s.maxOtherM??0),stops:r.links.reduce((n,l)=>n+l.motion.metrics().interpolationStops,0),resets:r.links.reduce((n,l)=>n+l.motion.metrics().hardResets,0)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [,,old,only='']=process.argv,sets=[['지금',createO1Motion]];
  if(old&&old!=='-')sets.unshift(['전',(await import(pathToFileURL(resolve(old)))).createO1Motion]);
  console.log('로컬 재현. 실기기·실제 인터넷 결과가 아니다.');
  for(const c of CASES)if(c.name.includes(only))for(const [tag,m] of sets)console.log(c.name+' | '+tag+' | '+JSON.stringify(measure(c.o,m)));
}
