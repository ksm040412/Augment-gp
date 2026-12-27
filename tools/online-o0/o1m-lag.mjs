// M1 지연 재현. 실제 방(room.mjs), 실제 이진 형식, 실제 화면 예측·보간을 가짜 시계로 이어 붙인다.
// 순서가 보장되는 지연 관을 흉내 낸 로컬 계산이다. 실제 인터넷·실기기·FPS 결과가 아니다.
import {fileURLToPath} from 'node:url';
import {O0Room} from './room.mjs';
import {createSnapshotEncoder,createSnapshotDecoder} from '../../js/online/o1-wire.js';
import {createO1Motion} from '../../js/online/o1-motion.js';
import {createAiDriver} from '../../js/sim/ai.js';
import {createSession,sessionView} from '../../js/sim/session.js';
import {carAhead,nearbyTraffic,overlapAxes} from '../../js/sim/contact.js';
import {createRng,nextFloat} from '../../js/sim/rng.js';
// 화면에 그린 두 차가 겹친 깊이(m). 실제 충돌 계산과 같은 크기를 쓴다.
const box=c=>{const fx=Math.cos(c.heading),fy=Math.sin(c.heading);return {x:c.x,y:c.y,fx,fy,rx:-fy,ry:fx};};
const depth=(a,b)=>{const axes=Math.hypot(a.x-b.x,a.y-b.y)<6?overlapAxes(box(a),box(b)):null;return axes?Math.min(...axes.map(k=>k.depth)):0;};
const T=1000/60,SUB=4,round=(n,k=3)=>n===null?null:Number(n.toFixed(k));
export const quantile=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.ceil(p*a.length)-1]:null;
export const LINKS=Object.freeze({
  '0':{base:0,spread:0},'60':{base:60,spread:0},'120':{base:120,spread:0},'200':{base:200,spread:0},
  '60~흔들림':{base:50,spread:25},'120~흔들림':{base:105,spread:35},'200~흔들림':{base:180,spread:45},
  '실측':{base:56,spread:27}, // 왕복 평균 약 90ms, p95 약 130ms
});
// 사람처럼 켜고 끄는 키로만 운전한다. 판단은 기본 AI의 것을 빌리고 반 왕복 늦게 서버에 닿는다.
// careless면 앞차를 보지 않아 두 사람이 실제로 부딪힌다.
export function driver(room,seat,seed,careless){
  const ai=createAiDriver(seat.carId,room.race.track,{pace:careless?.9+.1*(seed%2):.97}),rng=createRng(seed);let last={steer:0,throttle:0,brake:0},goAt=null,next=0,over=0;
  return ()=>{
    const race=room.race,c=race.byId[seat.carId],tick=race.tick+1;
    if(!room.snapshot().go)return null;goAt??=race.tick;
    const f=ai.peek({carId:c.id,tick,state:sessionView(c.session),lead:careless?null:carAhead(race,c),traffic:careless?null:nearbyTraffic(race,c)});ai.commit();
    if(race.tick-goAt<14||tick<next)return null;
    over+=f.steer;const steer=over>.5?1:over<-.5?-1:0;over-=steer;over=Math.max(-1,Math.min(1,over));
    const v={steer,throttle:f.throttle>.3?1:0,brake:f.brake>.3?1:0};
    if(v.steer===last.steer&&v.throttle===last.throttle&&v.brake===last.brake)return null;
    next=tick+3+Math.floor(nextFloat(rng)*2);last=v;return v;
  };
}
export function lagRun({link,cars=8,seconds=60,seed=73,motionOf=createO1Motion,contacts=true,careless=false,stage=null,rest=null,trace=null,prepick=null,afterStep=null,onCorrection=null,stall=null,draw=null,rules}){
  const {base,spread}=typeof link==='string'?LINKS[link]:link,rng=createRng(seed+17);
  let wall=0;const room=new O0Room('LAG',{seed,mode:'o1',aiCount:cars-2,settings:cars===8?{trackId:'harbor-ring',laps:10}:null,rules,now:()=>wall}),track=room.race.track;
  if(!contacts)room.race.contacts=false;
  const oneWay=()=>base/2+(spread?-Math.log(1-nextFloat(rng)*.999)*spread/2:0);
  // stall {first,every,ms}: 이 동안 닿을 자료는 모두 끝날 때 한꺼번에 닿는다(순서 보장 연결이 잠깐 막힌 모습)
  const reach=(last,t=wall+oneWay())=>{const k=stall&&t>=stall.first?(t-stall.first)%stall.every:Infinity;return Math.max(last,stall&&k<stall.ms?t-k+stall.ms:t);};
  const links=[0,1].map(i=>{
    const l={i,up:[],down:[],ut:0,dt:0,seq:0,corrections:[],hops:new Map(),overlap:0,overlapFrames:0,prev:null,bytes:0};
    l.seat=room.add(m=>{
      if(m.type==='welcome')return;
      if(m.type==='pick')return;
      if(m.type!=='snapshot')return;
      l.enc??=createSnapshotEncoder(l.seat.carId);l.dec??=createSnapshotDecoder();
      const b=l.enc(m);l.bytes+=b.length;l.dt=reach(l.dt);l.down.push({at:l.dt,m:l.dec(b)});
    });
    l.motion=motionOf({track,selfId:l.seat.carId,now:()=>wall});l.drive=driver(room,l.seat,seed*7+i,careless);return l;
  });
  for(const l of links){if(room.grid)room.handle(l.seat,{type:'loaded',rev:room.rev});room.handle(l.seat,{type:'ready',rev:room.rev});}
  if(cars===2)for(const l of links)room.handle(l.seat,{type:'pick',seq:1,slot:0,revision:0});
  // draw(순번): 다음 장까지의 ms. 주지 않으면 계산 한 번에 한 장(60FPS)씩 그린다. 사람마다 같은 시각에 그린다.
  let drawAt=0,drawn=0;const drawTo=end=>{while(draw&&drawAt<end){for(const l of links)show(l,drawAt);drawAt+=draw(drawn++);}};
  const rtts=[];let recent=new Map(),wallTouch=new Map(),surface=new Map();
  const total=Math.round(seconds*60);
  for(let n=0;n<total&&room.phase!=='ABANDONED';n++){
    if(room.phase==='PICK')prepick?.(room,links);
    if(room.phase==='PICK')for(const l of links)room.handle(l.seat,{type:'pick',seq:room.seq,slot:0,revision:0});
    for(let q=0;q<SUB;q++){
      wall=(n+q/SUB)*T;
      for(const l of links){
        while(l.up.length&&l.up[0].at<=wall)l.up.shift().run();
        while(l.down.length&&l.down[0].at<=wall){
          const {m}=l.down.shift(),before=l.motion.metrics().corrections;l.motion.snapshot(m,wall);
          const k=l.motion.metrics(),me=m.cars.find(c=>c.id===l.seat.carId);
          if(k.corrections>before&&!(n<l.settle)){l.corrections.push({m:k.lastCorrectionM,tick:m.tick,speed:me.speed,
            hitAgo:me.impactTick?m.tick-me.impactTick:null,wallAgo:m.tick-(wallTouch.get(me.id)??-1e9),grass:m.tick-(surface.get(me.id)??-1e9),recovered:m.tick-(recent.get(me.id)??-1e9),spinning:me.spinning});onCorrection?.(l,l.corrections.at(-1));}
          if(m.phase!=='RACING')l.prev=null;
        }
      }
      if(q<SUB-1)drawTo(wall+T/SUB-1e-6);
    }
    if(n%90===0)for(const l of links){const sent=wall;l.ut=reach(l.ut);
      l.up.push({at:l.ut,run(){const at=wall;l.dt=reach(l.dt);const back=l.dt;l.down.push({at:back,m:null,pong:true});l.down.pop();l.pongs??=[];l.pongs.push({at:back,sent,server:at});}});}
    for(const l of links)while(l.pongs?.length&&l.pongs[0].at<=wall){const p=l.pongs.shift();rtts.push(wall-p.sent);l.motion.pong(p.sent,wall,p.server);}
    // 앞차를 stage.closing만큼 느리게 두고 뒤에서 부딪히게 한다. 자리만 옮기고 충돌 계산은 그대로다.
    if(stage&&room.race.tick===room.goTick+90)links.forEach((l,i)=>{
      const e=room.race.byId[l.seat.carId],c=createSession(track,{carId:e.id,start:{s:450+i*(8+stage.closing),lateral:i*(stage.offset??0)}});
      const v=stage.speed-i*stage.closing;Object.assign(c,{tick:room.race.tick,started:true,wallContact:Infinity});
      c.car.vx=v*Math.cos(c.car.heading);c.car.vy=v*Math.sin(c.car.heading);e.session=c;l.corrections.length=0;l.hops.clear();l.prev=null;l.settle=n+45;
    });
    const rec=room.race.cars.map(c=>c.session.recoveries);
    room.step(wall);afterStep?.(room,links,wall);
    room.race.cars.forEach((c,i)=>{if(c.session.recoveries!==rec[i])recent.set(c.id,room.race.tick);if(c.session.wallContact===0)wallTouch.set(c.id,room.race.tick);if(c.session.surface==='grass')surface.set(c.id,room.race.tick);});
    for(const l of links){
      // rest: 첫 사람이 출발 신호 뒤 이 구간(초)에는 손을 떼고 아무것도 하지 않는다.
      const since=(room.race.tick-room.goTick)/60,resting=rest&&l===links[0]&&since>=rest.from&&since<rest.to;
      if(resting&&!l.rested){l.rested=true;l.wasPressing=true;}
      const v=room.phase!=='RACING'?null:resting?(l.wasPressing?(l.wasPressing=false,{steer:0,throttle:0,brake:0}):null):!stage?l.drive():room.snapshot().go&&room.race.tick===room.goTick+20?{steer:0,throttle:1,brake:0}:
        // brake: 앞차가 갑자기 끝까지 밟아 선다
        stage.brake&&l.i===1&&room.race.tick===room.goTick+120?{steer:0,throttle:0,brake:1}:null;
      if(v){const m={type:'input',seq:++l.seq,stageSeq:room.seq,...v};if(l.motion.input(m,wall)){l.ut=reach(l.ut);l.up.push({at:l.ut,run:()=>room.handle(l.seat,m)});}}
      if(!draw)show(l,wall);
    }
    drawTo((n+1)*T-1e-6);
  }
  function show(l,at){
      const f=l.motion.frame(at),dt=l.prev?at-l.shownAt:0;if(Math.floor(at/T)<l.settle||!f.self||f.phase!=='RACING'){l.prev=null;return;}
      const now=new Map([f.self,...f.others].map(c=>[c.id,c]));
      if(l.prev)for(const [id,c] of now){
        const p=l.prev.get(id);if(!p||c.recoveries!==p.recoveries)continue;
        // 화면에서 한 장 사이에 움직인 거리 − 그 차의 속도로 갔어야 할 거리
        const hop=Math.hypot(c.x-p.x-(c.vx+p.vx)/2*dt/1000,c.y-p.y-(c.vy+p.vy)/2*dt/1000);
        const who=id===f.self.id?'self':'other';if(!l.hops.has(who))l.hops.set(who,[]);l.hops.get(who).push(hop);
        trace?.({l,who,id,hop,tick:room.race.tick,c,p,f,at,dt});
      }
      for(const c of f.others)if(!c.done&&!f.self.done){const d=depth(f.self,c);l.overlap=Math.max(l.overlap,d);if(d>.1)l.overlapFrames++;}
      l.prev=now;l.shownAt=at;
  }
  return {room,links,rtts,summary(){
    const all=links.flatMap(l=>l.corrections),hop=w=>links.flatMap(l=>l.hops.get(w)??[]);
    const hit=all.filter(c=>c.hitAgo!==null&&c.hitAgo<=12),rest=all.filter(c=>!hit.includes(c));
    const pick=a=>({p99:round(quantile(a,.99)),max:round(a.length?a.reduce((x,y)=>Math.max(x,y),0):null),over30cm:a.filter(v=>v>.3).length,frames:a.length});
    return {link,cars,rttMeanMs:round(rtts.reduce((a,b)=>a+b,0)/rtts.length,0),rttP95Ms:round(quantile(rtts,.95),0),corrections:all.length,over10cm:all.filter(c=>c.m>.1).length,
      maxNearHitM:round(hit.length?Math.max(...hit.map(c=>c.m)):null),maxOtherM:round(rest.length?Math.max(...rest.map(c=>c.m)):null),hits:room.race.cars.reduce((n,c)=>n+c.contact.count,0),
      overlapMaxM:round(Math.max(...links.map(l=>l.overlap))),overlapFrames:links.reduce((n,l)=>n+l.overlapFrames,0),
      selfHop:pick(hop('self')),otherHop:pick(hop('other'))};
  }};
}
if(process.argv?.[1]&&process.argv[1]===fileURLToPath(import.meta.url)){
  console.log('로컬 재현. 실기기·실제 인터넷 결과가 아니다.');
  for(const cars of [2,8])for(const link of Object.keys(LINKS))console.log(JSON.stringify(lagRun({link,cars,seconds:Number(process.argv[2]??60)}).summary()));
}
