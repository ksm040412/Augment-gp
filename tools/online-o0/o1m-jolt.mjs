// 상대 차의 작은 덜컥임을 잰다. 30cm 넘는 튐(o1m-rough)으로는 보이지 않는 것이다. 로컬 재현이고 실제 인터넷·실기기 결과가 아니다.
//   node tools/online-o0/o1m-jolt.mjs [비교할 옛 o1-motion.js] [시드]
// 덜컥임 = 연속한 세 장에서 갑자기 바뀐 속도를 60FPS 한 장의 거리로 적은 값(cm). 60FPS에서는 |p2−2·p1+p0| 이다(5cm = 초속 3m 변화).
// 이렇게 재야 30·120FPS와 불규칙한 화면을 같은 눈금으로 비교할 수 있다. 방향 덜컥임 = 같은 방법으로 잰 방향(°).
// 기준 = 서버의 60Hz 자리를 같은 시각에 이어 그렸을 때. 내 차 기준 = 상대 자리에서 내 차 자리를 뺀 값(내 차를 따라가는 카메라가 보는 것).
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createO1Motion} from '../../js/online/o1-motion.js';
import {createRng,nextFloat} from '../../js/sim/rng.js';
import {lagRun,quantile} from './o1m-lag.mjs';
import {SAME_RACE} from './o1m-rough.mjs';
export const BANDS=Object.freeze({'0~12m':[0,12],'12~45m':[12,45],'45~120m':[45,120]});
// 화면이 그려지는 간격(ms). 불규칙은 60Hz 화면이 가끔 한두 장을 거르는 모습이다.
export const DRAWS=Object.freeze({
  '60':()=>1000/60,'30':()=>1000/30,'120':()=>1000/120,
  '불규칙':()=>{const rng=createRng(5);return ()=>{const u=nextFloat(rng);return 1000/60*(u<.7?1:u<.92?2:3)+(nextFloat(rng)-.5)*3;};},
});
const drawOf=name=>name==='불규칙'?DRAWS[name]():DRAWS[name];
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export function jolts({link={base:56,spread:27},seconds=75,seed=73,fps='60',motionOf=createO1Motion,rules=SAME_RACE,...rest}={}){
  const real=new Map(),last=new Map(),late=[],out=Object.fromEntries(Object.keys(BANDS).map(k=>[k,{drawn:[],truth:[],mine:[],turnDrawn:[],turnTruth:[]}]));
  const truthAt=(id,t)=>{const [a,b]=real.get(id);if(a.n!==b.n)return b;const u=Math.max(0,Math.min(1,(t-b.at)/(1000/60)));return {n:b.n,x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,heading:a.heading+turn(a.heading,b.heading)*u};};
  const F=1000/60,step=(p0,p1,p2,d1,d2)=>[100*F*Math.hypot((p2.x-p1.x)/d2-(p1.x-p0.x)/d1,(p2.y-p1.y)/d2-(p1.y-p0.y)/d1),180/Math.PI*F*Math.abs(turn(p1.heading,p2.heading)/d2-turn(p0.heading,p1.heading)/d1)];
  const run=lagRun({link,seconds,seed,rules,motionOf,draw:drawOf(fps),...rest,
    afterStep:(room,links,wall)=>{for(const l of links)l.room=room;for(const c of room.race.cars){const {x,y,heading}=c.session.car,now={x,y,heading,at:wall,n:c.session.recoveries};real.set(c.id,[real.get(c.id)?.[1]??now,now]);}},
    trace:({l,who,id,c,p,f,dt,at})=>{
      if(who==='self'||!real.has(id))return;
      const key=l.i+id,t=truthAt(id,at),me=truthAt(l.seat.carId,at),q=last.get(key),car=l.room.race.byId[id].session.car,v=Math.hypot(car.vx,car.vy);
      if(v>20)late.push(((t.x-c.x)*car.vx+(t.y-c.y)*car.vy)/v/v*1000);
      const from=(a,b)=>({x:a.x-b.x,y:a.y-b.y,heading:0}),self={x:f.self.x,y:f.self.y};
      if(q&&q.c===p&&q.t.n===t.n&&q.first){
        const far=Math.hypot(t.x-me.x,t.y-me.y);
        for(const [k,[lo,hi]] of Object.entries(BANDS))if(far>=lo&&far<hi){
          const [m,h]=step(q.p,p,c,q.dt,dt),[tm,th]=step(q.before,q.t,t,q.dt,dt),b=out[k];b.drawn.push(m);b.mine.push(step(from(q.p,q.self0),from(p,q.self),from(c,self),q.dt,dt)[0]);b.turnDrawn.push(h);b.truth.push(tm);b.turnTruth.push(th);
        }
      }
      last.set(key,{p,c,dt,t,self,self0:q&&q.c===p?q.self:self,before:q&&q.c===p?q.t:t,first:Boolean(q&&q.c===p)});
    }});
  const r=n=>n===null?null:Number(n.toFixed(2)),part=a=>({p95:r(quantile(a,.95)),p99:r(quantile(a,.99)),max:r(a.length?a.reduce((x,y)=>Math.max(x,y),0):null),over5:a.length?r(100*a.filter(v=>v>5).length/a.length):null});
  return {lateP50:r(quantile(late,.5)),hits:run.summary().hits,hop30:run.summary().otherHop.over30cm,hopMax:run.summary().otherHop.max,overlapMax:run.summary().overlapMaxM,shown:run.links.map(l=>l.motion.metrics()),
    ...Object.fromEntries(Object.entries(out).map(([k,b])=>[k,{frames:b.drawn.length,drawn:part(b.drawn),mine:part(b.mine),truth:part(b.truth),turn:part(b.turnDrawn),turnTruth:part(b.turnTruth)}]))};
}
export const line=m=>Object.keys(BANDS).map(k=>{const b=m[k];return k+' p95 '+b.drawn.p95+'cm(기준 '+b.truth.p95+', 내 차 기준 '+b.mine.p95+') 5cm초과 '+b.drawn.over5+'%('+b.truth.over5+') 방향 p95 '+b.turn.p95+'°('+b.turnTruth.p95+')';}).join(' | ')+' | 늦음 '+m.lateP50+'ms 30cm튐 '+m.hop30+' 최대 '+m.hopMax;
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [,,old,seed='73']=process.argv,sets=[['지금',createO1Motion]];
  if(old&&old!=='-')sets.unshift(['전',(await import(pathToFileURL(resolve(old)))).createO1Motion]);
  console.log('로컬 재현. 실기기·실제 인터넷 결과가 아니다.');
  for(const [base,spread] of [[56,27],[60,0]])for(const fps of Object.keys(DRAWS))for(const [tag,motionOf] of sets)console.log(base+'~'+spread+' '+fps+'FPS '+tag+' | '+line(jolts({link:{base,spread},fps,motionOf,seed:Number(seed)})));
}
