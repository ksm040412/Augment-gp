// 온라인 30초 리타이어: 사람 중 먼저 직접 완주한 사람부터 계산 1800번. 실제 방 코드에 차 자리만 옮겨 넣어 빠르게 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {of,rig} from './o1m-rig.mjs';
import {place} from './o1m-place.mjs';
import {checkResult} from './o1m-result.mjs';
import {IDLE,RACE_GRACE_MS} from './room.mjs';
import {cleanFinishClock,finishPanel} from '../../js/online/o1-finish-clock.js';
const LAPS=4,ticks=(g,n)=>{const end=g.room.race.tick+n;g.run(()=>g.room.race.tick>=end);};
const go=(g,id)=>place(g.room,id,.3,35);
// 모두 마지막 랩 결승선 앞에 세워 두고 선택 단계를 모두 넘긴 경기. held 의 차는 풀어 줄 때까지 서 있다.
function start({seed=73,aiCount=6}={}){
  const g=rig(seed,aiCount?{settings:{trackId:'harbor-ring',laps:LAPS}}:{settings:null,aiCount}),a=g.join(),b=g.join();a.rest=b.rest=true;
  if(aiCount)g.ready();else{for(const p of [a,b])g.room.handle(p.seat,{type:'ready',rev:g.room.rev});g.choose();}
  const ids=g.room.order,held=new Set(ids),hold=()=>{for(const id of held)place(g.room,id,30+12*ids.indexOf(id));};
  const x={g,a,b,held,hold,race:()=>g.room.race,car:p=>g.room.race.byId[p.seat.carId],step(n=1){for(let i=0;i<n&&g.room.phase!=='FINISHED'&&g.room.phase!=='ABANDONED';i++){hold();ticks(g,1);}},
    cross(...list){for(const id of list){held.delete(id);}hold();for(const id of list)go(g,id);ticks(g,1);for(const id of list)assert.ok(g.room.race.byId[id].finished,id);}};
  g.run(()=>g.room.race.tick>g.room.goTick+5);x.step(5);assert.equal(g.room.seq,g.room.laps.length,'선택이 모두 끝났다');
  for(const p of [a,b])g.press(p,{brake:1});return x;
}
const rest=['car-2','car-3','car-4','car-5','car-6','car-7'];
for(const [name,offset] of [['29.9초',-6],['정확히 30초',0],['30.1초',6]])test(name+': 남은 사람의 차',()=>{
  const x=start(),{g,a,b,car}=x;x.cross('car-0',...rest);const from=car(a).finishTick;
  assert.deepEqual(g.room.race.finishClock,{carId:'car-0',from,until:from+1800});
  x.step(1800+offset-1-(g.room.race.tick-from));if(g.room.phase==='RACING'){x.cross('car-1');assert.equal(car(b).finishTick,from+1800+offset);}
  assert.equal(g.room.phase,'FINISHED');const r=checkResult(g.room),mine=r.entries.at(-1);assert.equal(mine.carId,'car-1');
  assert.deepEqual([!!mine.retired,mine.points,r.pointsTotal,g.room.race.tick],offset>0?[true,1,39,from+1800]:[false,1,39,from+1800+offset]);
  if(offset>0)assert.ok(mine.bestLap>0,'끝낸 랩의 최고 랩');
  for(const p of [a,b]){assert.deepEqual(of(p,'result'),[r]);assert.deepEqual(of(p,'finishClock'),[{type:'finishClock',carId:'car-0',from,until:from+1800,tick:from}]);}
});
test('여러 대 리타이어: 사람과 AI에 같은 규칙, 진행 거리 순, 두 화면 결과 일치',()=>{
  const x=start(),{g,a,b}=x;x.cross('car-3','car-1');x.step(300);x.cross('car-5');x.step(2000);
  assert.equal(g.room.phase,'FINISHED');const r=checkResult(g.room);assert.deepEqual(r.entries.map(e=>e.points),[10,8,6,5,4,3,2,1]);
  assert.deepEqual(r.entries.slice(3).map(e=>e.carId),g.room.order.filter(id=>!['car-1','car-3','car-5'].includes(id)),'결승선에 가까운 순');
  assert.deepEqual(of(a,'result'),of(b,'result'));assert.deepEqual(r.forfeits,[],'리타이어는 기권이 아니다');
  assert.ok(r.entries.every(e=>e.augments.length===g.room.laps.length),'리타이어한 차의 카드도 남는다');assert.equal(Object.keys(r.builds).length,8);
  assert.equal(a.last.phase,'FINISHED');assert.equal(a.last.cars.find(c=>c.id==='car-0').done,false);
});
test('AI의 완주와 AI가 대신 몬 차의 완주로는 시작하지 않는다. 나중에 직접 완주한 사람부터 센다',()=>{
  const x=start(),{g,a,b,car}=x;x.cross('car-2','car-3');x.step(5);assert.equal(g.room.race.finishClock,undefined);
  g.press(a);a.seat.idle=IDLE.ticks-1;x.step(2);assert.equal(a.seat.auto,true);x.cross('car-0');x.step(1900);assert.equal(g.room.race.finishClock,undefined);assert.equal(g.room.phase,'RACING');assert.deepEqual(of(b,'finishClock'),[]);
  x.cross('car-1');assert.equal(g.room.race.finishClock.carId,'car-1');assert.equal(g.room.race.finishClock.from,car(b).finishTick);x.step(1800);assert.equal(checkResult(g.room).entries.filter(e=>e.retired).length,4);
});
test('끊긴 사람의 차를 AI가 몰아 들어와도 시작하지 않는다. 직접 완주한 사람이 없으면 모두 들어올 때까지 달린다',()=>{
  const x=start(),{g,a,b}=x;g.room.detach(a.seat);x.cross('car-0');assert.equal(g.room.race.finishClock,undefined);assert.ok(g.back(a));x.step(3);assert.deepEqual(of(a,'finishClock'),[]);
  g.room.leave(b.seat);x.cross('car-1');x.cross(...rest.slice(0,5));x.step(2500);assert.equal(g.room.phase,'RACING');x.cross('car-7');
  const r=checkResult(g.room);assert.equal(r.pointsTotal,39);assert.deepEqual(r.forfeits,['car-1']);
});
test('같은 계산에 두 사람이 들어오면 먼저 선을 넘은 사람이 기준이고, 모두 들어오면 바로 끝난다',()=>{
  const x=start(),{g}=x;x.held.delete('car-0');x.held.delete('car-1');x.hold();place(g.room,'car-0',.4,35);place(g.room,'car-1',.2,35);ticks(g,1);
  assert.equal(g.room.race.finishClock.carId,'car-1');x.step(60);x.cross(...rest);assert.equal(g.room.phase,'FINISHED');assert.equal(g.room.race.tick,g.room.race.finishClock.from+61);assert.equal(checkResult(g.room).pointsTotal,39);
});
test('카운트다운 중 끊김과 복귀: 남은 시간은 이어지고 돌아온 화면도 같은 시계를 받는다',()=>{
  const x=start(),{g,a,b,car}=x;x.cross('car-0');const clock=g.room.race.finishClock;x.step(300);
  for(const p of [b,a]){const n=of(p,'finishClock').length;g.room.detach(p.seat);x.step(120);assert.ok(g.back(p));const m=of(p,'finishClock');assert.equal(m.length,n+1);
    assert.deepEqual([m.at(-1).from,m.at(-1).until,m.at(-1).tick],[clock.from,clock.until,g.room.race.tick]);}
  assert.equal(car(b).driver.type,'human');assert.strictEqual(g.room.race.finishClock,clock);
  x.step(2000);assert.equal(g.room.race.tick,clock.until);const r=checkResult(g.room);assert.deepEqual(r.forfeits,[]);assert.deepEqual(of(a,'result').at(-1),of(b,'result').at(-1));
  // 새로 고친 화면처럼 끝난 뒤 돌아와도 같은 결과를 받는다
  g.room.detach(b.seat);assert.ok(g.back(b));assert.deepEqual(of(b,'result').at(-1),r);
});
test('카운트다운 중 기권: 차는 AI가 이어 몰고 30초 안에 못 오면 리타이어다. 먼저 들어온 사람이 나가도 시계는 그대로다',()=>{
  const x=start(),{g,a,b,car}=x;x.cross('car-0');g.room.leave(b.seat);assert.equal(car(b).driver.type,'ai');x.step(2000);
  let r=checkResult(g.room);assert.deepEqual(r.forfeits,['car-1']);assert.equal(r.entries.find(e=>e.carId==='car-1').retired,true);assert.deepEqual(of(a,'result'),[r]);
  const y=start();y.cross('car-0');y.g.room.leave(y.a.seat);y.step(100);y.cross('car-1');y.step(2000);r=checkResult(y.g.room);
  assert.equal(y.g.room.race.finishClock.carId,'car-0');assert.deepEqual(r.forfeits,[]);assert.deepEqual(of(y.b,'result'),[r]);
  // 15초 넘게 끊겨 기권한 차도 30초 안에 AI가 들어오면 완주다
  const z=start();z.cross('car-0');z.g.room.detach(z.b.seat);z.g.pass(RACE_GRACE_MS+1);z.step(1);assert.equal(z.b.seat.out,true);z.cross('car-1');z.step(2000);
  r=checkResult(z.g.room);assert.deepEqual(r.forfeits,['car-1']);assert.equal(r.entries[1].carId,'car-1');assert.equal('retired' in r.entries[1],false);
});
test('경기가 멈춘 실제 시간은 세지 않고, 다시 경기는 시계 없이 새로 시작한다',()=>{
  const x=start(),{g,a,b}=x;x.cross('car-0');const at=g.room.race.tick;g.pass(9000);assert.equal(g.room.race.tick,at);x.step(1799);assert.equal(g.room.phase,'RACING');x.step(1);assert.equal(g.room.phase,'FINISHED');
  for(const p of [a,b])g.room.handle(p.seat,{type:'again'});g.ready();assert.equal(g.room.phase,'RACING');assert.equal(g.room.race.finishClock,undefined);assert.equal(g.room.race.retired,undefined);assert.equal(a.last.cars.every(c=>!c.done),true);
});
test('1대1도 같은 규칙이다',()=>{
  const x=start({aiCount:0}),{g,a,b}=x,[one,two]=g.room.order;x.cross(one);const clock=g.room.race.finishClock;assert.equal(clock.until-clock.from,1800);x.step(1799);assert.equal(g.room.phase,'RACING');x.step(1);
  assert.equal(g.room.phase,'FINISHED');const [r]=of(a,'result');assert.deepEqual(of(b,'result'),[r]);
  assert.deepEqual(r.entries.map(e=>[e.carId,e.rank,!!e.retired,e.finishTime===null,e.elapsedTime===null,e.bestLap>0]),[[one,1,false,false,false,true],[two,2,true,true,true,true]]);
});
test('화면: 들어온 사람은 크게 완주!, 달리는 사람은 크게 남은 초와 이유',()=>{
  const clock=cleanFinishClock({type:'finishClock',carId:'car-0',from:1000,until:2800,tick:1000}),run=tick=>finishPanel(clock,{tick,name:'하늘',rank:5});
  assert.deepEqual(run(1000),{kind:'count',big:'30',small:'하늘 완주 · 못 들어오면 리타이어',urgent:false});
  assert.deepEqual([980,1060,1061,2199,2200,2740,2799,2800,9999].map(t=>[run(t).big,run(t).urgent]),[['30',false],['29',false],['29',false],['11',false],['10',true],['1',true],['1',true],['0',true],['0',true]]);
  assert.deepEqual(finishPanel(clock,{tick:2200,done:true,rank:1}),{kind:'done',big:'완주! 1위',small:'남은 차 10초',urgent:false});
  assert.deepEqual(finishPanel(null,{tick:5,done:true,rank:3}),{kind:'done',big:'완주! 3위',small:'다른 차를 기다리는 중',urgent:false},'시계가 없어도 완주는 보인다');
  assert.equal(finishPanel(null,{tick:5}),null);assert.equal(finishPanel(clock,{}),null);
  for(const bad of [null,{carId:'x',from:1,until:2},{carId:'car-0',from:5,until:5},{carId:'car-0',from:'1',until:9}])assert.equal(cleanFinishClock(bad),null);
});
