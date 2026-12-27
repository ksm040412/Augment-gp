// 사람이 처음부터 끝까지 직접 몬 랩 표시. 실제 방 코드에서 끊김·조작 없음·기권·리타이어를 모두 지나가 본다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IDLE,BLOCKED,RACE_GRACE_MS} from './room.mjs';
import {of,rig} from './o1m-rig.mjs';
import {place} from './o1m-place.mjs';
import {createRng,nextFloat} from '../../js/sim/rng.js';
import {DT} from '../../js/sim/params.js';
const LAPS=4,settings={trackId:'harbor-ring',laps:LAPS};
function start(seed=73){
  const g=rig(seed,{settings}),a=g.join(),b=g.join();g.ready();
  return {g,a,b,car:p=>g.room.race.byId[p.seat.carId],lap:p=>g.room.race.byId[p.seat.carId].session.lap,
    marks:p=>g.room.humanRecord(p.seat).laps.map(l=>l.human),rec:p=>g.room.humanRecord(p.seat)};
}
const ticks=(g,n)=>{const end=g.room.race.tick+n;g.run(()=>g.room.race.tick>=end);};
const all=n=>Array(n).fill(true);
// 랩 중간(결승선에서 먼 곳)까지 달린다
const middle=(x,p,lap)=>x.g.run(()=>x.lap(p)===lap&&x.car(p).session.started&&x.car(p).session.nextCp===3);
test('처음부터 끝까지 직접 몰면 모든 랩과 완주 기록이 인정되고 서버 기록과 같다',()=>{
  const x=start(),{g,a,b}=x;g.run();assert.equal(g.room.phase,'FINISHED');
  for(const p of [a,b]){
    const r=x.rec(p),e=g.room.result.entries.find(v=>v.carId===p.seat.carId),s=x.car(p).session;assert.ok(!e.retired);
    assert.deepEqual(r.laps,s.lapTimes.map(time=>({time,human:true})));assert.equal(r.laps.length,LAPS);
    assert.equal(r.bestLap,e.bestLap);assert.equal(r.raceTime,e.elapsedTime);
    assert.equal('laps' in e||'human' in e,false);assert.equal(JSON.stringify(p.got).includes('"human"'),false,'화면에는 보내지 않는다');
  }
});
test('랩 중간에 끊겼다 돌아오면 그 랩과 완주 기록만 빠지고 상대 기록은 그대로다',()=>{
  const x=start(),{g,a,b}=x;middle(x,b,1);g.room.detach(b.seat);ticks(g,30);assert.ok(g.back(b));g.run();
  assert.deepEqual(x.marks(b),[true,false,true,true]);assert.equal(x.rec(b).raceTime,null);assert.deepEqual(x.marks(a),all(LAPS));assert.ok(x.rec(a).raceTime>0);
  const r=x.rec(b);assert.equal(r.bestLap,Math.min(...r.laps.filter(l=>l.human).map(l=>l.time)));
});
test('계산 한 번만 AI가 몰아도 표시하고, 계산이 없는 사이의 끊김은 표시하지 않는다',()=>{
  const x=start(),{g,a,b}=x;middle(x,a,1);
  g.room.detach(b.seat);assert.ok(g.back(b));ticks(g,1);assert.deepEqual([x.rec(b).laps.length,g.room.humanLaps.view(g.room.race,'car-1').laps.every(l=>l.human)],[x.lap(b),true]);
  g.room.detach(a.seat);ticks(g,1);assert.ok(g.back(a));g.run();
  assert.deepEqual(x.marks(a),[true,false,true,true]);assert.deepEqual(x.marks(b),all(LAPS));assert.ok(x.rec(b).raceTime>0);
});
test('증강을 고르는 동안 끊겼다가 출발 전에 돌아오면 인정, 재개한 뒤까지 끊겨 있으면 제외',()=>{
  for(const late of [false,true]){
    const x=start(),{g,a,b}=x;g.auto=false;g.stage();g.run(()=>g.room.phase==='PICK');assert.equal(g.room.phase,'PICK');
    const lap=x.lap(b);g.pass(12_000);g.room.detach(b.seat);g.pass(3000);
    // 선택 마감(20초)과 재개 대기(3초)를 넘겨도 끊긴 지 15초가 안 되게 늦게 끊는다
    if(late){while(g.room.phase!=='RACING')g.pass(500);assert.equal(b.seat.out,false);ticks(g,1);}
    assert.ok(g.back(b));if(!late)g.stage();
    g.auto=true;g.run();const m=x.marks(b);assert.equal(m[lap],!late);assert.equal(m.filter(v=>!v).length,late?1:0);assert.equal(x.rec(b).raceTime===null,late);assert.deepEqual(x.marks(a),all(LAPS));
  }
});
test('출발 신호 전에 끊겼다 돌아오면 인정, 신호 뒤 결승선 전에 AI가 몰면 첫 랩에서 뺀다',()=>{
  const x=start(),{g,b}=x;ticks(g,20);assert.ok(g.room.race.tick<g.room.goTick);g.room.detach(b.seat);ticks(g,20);assert.ok(g.room.race.tick<=g.room.goTick);assert.ok(g.back(b));g.run();
  assert.deepEqual(x.marks(b),all(LAPS));assert.ok(x.rec(b).raceTime>0);
  const y=start();y.g.run(()=>y.g.room.race.tick>y.g.room.goTick+30);assert.equal(y.car(y.b).session.started,false);y.g.room.detach(y.b.seat);ticks(y.g,5);assert.equal(y.car(y.b).session.started,false);y.g.back(y.b);y.g.run();
  assert.deepEqual(y.marks(y.b),[false,true,true,true]);assert.equal(y.rec(y.b).raceTime,null);
});
test('출발 신호의 경계: 차가 움직일 수 있는 첫 계산부터 센다',()=>{
  for(const [from,ok] of [[-1,true],[0,false]]){ // 계산 goTick 번까지는 잠겨 있고 goTick+1 번부터 움직일 수 있다
    const x=start(),{g,b}=x;g.run(()=>g.room.race.tick===g.room.goTick+from);g.room.detach(b.seat);ticks(g,1);g.back(b);g.run();
    assert.equal(x.marks(b)[0],ok);assert.equal(x.rec(b).raceTime!==null,ok);
  }
});
test('결승선을 넘은 계산을 AI가 몰았으면 앞뒤 두 랩이 모두 빠진다. 바로 앞·뒤 계산이면 한 랩만 빠진다',()=>{
  const seen=start();let cross=0;seen.g.run(()=>{if(!cross&&seen.lap(seen.b)===1)cross=seen.g.room.race.tick;return !!cross;});
  for(const [at,want] of [[cross-1,[false,true,true,true]],[cross,[false,false,true,true]],[cross+1,[true,false,true,true]]]){
    const x=start(),{g,b}=x;g.run(()=>g.room.race.tick===at-1);g.room.detach(b.seat);
    const lap=x.lap(b);ticks(g,1);assert.equal(g.room.race.tick,at);assert.ok(g.back(b));
    assert.equal(x.lap(b)-lap,at===cross?1:0,'그 계산에서 선을 넘었는가');g.run();assert.deepEqual(x.marks(b),want,String(at-cross));
  }
});
test('1분 조작이 없어 AI가 몰면 그 랩만 빠진다. AI가 넘겨받기 전의 멈춤은 느린 랩일 뿐이다',()=>{
  const x=start(),{g,b}=x;middle(x,b,1);b.rest=true;g.press(b);ticks(g,1200);g.press(b,{throttle:1});b.rest=false;g.run();
  assert.equal(b.seat.auto,false);assert.ok(x.marks(b).every(v=>v));
  const y=start();middle(y,y.b,1);y.b.rest=true;y.g.press(y.b);y.b.seat.idle=IDLE.ticks-1;y.g.run(()=>y.b.seat.auto);ticks(y.g,10);
  y.b.rest=false;y.g.press(y.b,{throttle:1});assert.equal(y.b.seat.auto,false);y.g.run();
  assert.equal(y.marks(y.b)[1],false);assert.equal(y.marks(y.b).filter(v=>!v).length,1);assert.equal(y.rec(y.b).raceTime,null);
});
test('가속을 눌러도 1분 동안 못 움직여 AI가 몬 랩도 빠진다',()=>{
  const x=start(),{g,b}=x;middle(x,b,1);b.seat.blocked=BLOCKED.ticks-1;b.seat.blockedAt=x.car(b).session.dist;b.rest=true;g.press(b,{throttle:1});g.run(()=>b.seat.auto);ticks(g,10);
  b.rest=false;g.press(b,{throttle:1,steer:1});g.press(b,{throttle:1});g.run();assert.equal(x.marks(b)[1],false);assert.equal(x.rec(b).raceTime,null);
});
test('기권하거나 15초 넘게 끊기면 그 전에 끝낸 랩만 남는다',()=>{
  for(const how of ['leave','timeout']){
    const x=start(),{g,b}=x;middle(x,b,2);
    if(how==='leave')g.room.leave(b.seat);else{g.room.detach(b.seat);g.pass(RACE_GRACE_MS+1);}
    assert.deepEqual(x.marks(b),[true,true],'나간 바로 그때도 읽을 수 있다');g.run();
    const m=x.marks(b);assert.deepEqual(m.slice(0,2),[true,true]);assert.ok(m.slice(2).every(v=>!v));assert.ok(x.rec(b).bestLap>0);assert.equal(x.rec(b).raceTime,null);assert.deepEqual(g.room.result.forfeits,['car-1']);
  }
});
test('완주한 뒤 끊기거나 나가도 기록은 그대로다',()=>{
  for(const how of ['detach','leave']){
    const x=start(),{g,a}=x;g.run(()=>x.car(a).finished);const before=x.rec(a);assert.ok(before.raceTime>0);g.room[how](a.seat);g.run();assert.deepEqual(x.rec(a),before);
  }
});
test('30초 리타이어: 완주 기록은 없고 직접 끝낸 랩은 남는다',()=>{
  const x=start(),{g,a,b}=x;g.run(()=>x.car(a).session.lap===LAPS-1&&g.room.seq===g.room.laps.length&&x.car(b).session.lap>=1);
  b.rest=true;g.press(b);
  g.run(()=>{if(!x.car(a).finished||g.room.phase==='RACING')place(g.room,'car-1',200);return false;});
  assert.equal(g.room.phase,'FINISHED');assert.equal(g.room.result.entries.find(e=>e.carId==='car-1').retired,true);
  const n=x.lap(b);assert.ok(n>=1&&n<LAPS);assert.deepEqual(x.marks(b),all(n));assert.equal(x.rec(b).raceTime,null);assert.ok(x.rec(b).bestLap>0);
});
test('둘 다 나가 경기가 없어져도 그 전에 끝낸 랩은 읽을 수 있다. 다시 경기는 새로 시작한다',()=>{
  const x=start(),{g,a,b}=x;middle(x,a,1);g.room.leave(a.seat);g.room.leave(b.seat);assert.equal(g.room.phase,'ABANDONED');assert.deepEqual(x.marks(a),[true]);assert.equal(x.rec(a).raceTime,null);
  const y=start();middle(y,y.b,1);y.g.room.detach(y.b.seat);ticks(y.g,5);y.g.back(y.b);y.g.run();
  for(const p of [y.a,y.b])y.g.room.handle(p.seat,{type:'again'});assert.deepEqual(y.rec(y.b),{laps:[],bestLap:null,raceTime:null});
  y.g.ready();y.g.run();assert.deepEqual(y.marks(y.b),all(LAPS));assert.ok(y.rec(y.b).raceTime>0);
});
test('1대1 방도 같은 표시를 쓴다',()=>{
  const g=rig(73,{settings:null,aiCount:0}),a=g.join(),b=g.join();for(const p of [a,b])g.room.handle(p.seat,{type:'ready',rev:g.room.rev});g.choose();
  const car=p=>g.room.race.byId[p.seat.carId];g.run(()=>car(b).session.lap===1&&car(b).session.nextCp===3);g.room.detach(b.seat);ticks(g,3);g.back(b);g.run(()=>car(a).session.lap>=2&&car(b).session.lap>=2);
  assert.deepEqual(g.room.humanRecord(b.seat).laps.map(l=>l.human),[true,false]);assert.deepEqual(g.room.humanRecord(a.seat).laps.map(l=>l.human),[true,true]);
});
// 표시 코드와 따로, 매 계산 전의 운전자를 직접 적어 두었다가 랩 시간 구간과 맞춰 본다.
for(const seed of [73,5,29])test('끊김·쉼·복귀를 섞어도 따로 센 결과와 같다 · 시드 '+seed,t=>{
  const x=start(seed),{g,a,b}=x,rng=createRng(seed+3),dice=n=>Math.floor(nextFloat(rng)*n),ai=new Map([a,b].map(p=>[p,[]]));
  const step=g.room.step.bind(g.room);g.room.step=now=>{const tick=g.room.race.tick,who=[a,b].map(p=>x.car(p).driver.type==='ai'&&!x.car(p).finished);step(now);if(g.room.race.tick>tick&&tick>=g.room.goTick)[a,b].forEach((p,i)=>{if(who[i])ai.get(p).push(tick+1);});};
  let at=g.room.goTick+200;g.run(()=>{const now=g.room.race.tick;if(now<at)return false;at=now+60+dice(1500);const p=[a,b][dice(2)];if(p.seat.send){if(!x.car(p).finished)g.room.detach(p.seat);at=now+1+dice(300);}else g.back(p);for(const q of [a,b])if(q!==p&&!q.seat.send)g.back(q);return false;});
  assert.equal(g.room.phase,'FINISHED');let off=0;
  for(const p of [a,b]){
    const s=x.car(p).session,list=ai.get(p);let end=s.lapStart;const laps=[...s.lapTimes].reverse().map(v=>{const row=[end-v,end];end-=v;return row;}).reverse();
    const want=laps.map(([from,to],i)=>!list.some(k=>k*DT>(i?from:-1)+1e-9&&(k-1)*DT<to-1e-9));
    assert.deepEqual(x.marks(p),want);assert.equal(x.rec(p).raceTime!==null,x.car(p).finished&&!list.length);off+=want.filter(v=>!v).length;
  }
  t.diagnostic('AI가 몬 랩 '+off);assert.ok(off>0);assert.equal(of(a,'result').length>0||of(b,'result').length>0,true);
});
