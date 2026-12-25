// 8대 방: 완주한 사람은 기권이 아니다, 조작이 없으면 AI가 대신 몬다, 상태가 섞여도 결과는 한 번만 확정된다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BLOCKED,IDLE,RACE_GRACE_MS} from './room.mjs';
import {createRoomHost} from './room-host.mjs';
import {setDriver} from '../../js/sim/race.js';
import {speedOf} from '../../js/sim/car.js';
import {createRng,nextFloat} from '../../js/sim/rng.js';
import {T,of,rig} from './o1m-rig.mjs';
import {driver} from './o1m-lag.mjs';
import {WIRE_VERSION} from '../../js/online/o1-wire.js';
const start=(seed=73)=>{const g=rig(seed),a=g.join(),b=g.join();g.ready();return {g,a,b,car:p=>g.room.race.byId[p.seat.carId]};};
const ticks=(g,n)=>{const end=g.room.race.tick+n;g.run(()=>g.room.race.tick>=end);};
// b를 25초 늦게 출발시켜 a가 확실히 먼저 완주하게 한다.
const late=()=>{const x=start(),{g,a,b,car}=x;b.rest=true;g.run(()=>g.room.race.tick>g.room.goTick+1500);b.rest=false;g.run(()=>car(a).finished);assert.equal(car(b).finished,false);return x;};
const once=(g,a)=>{
  const r=g.room.result,ids=r.entries.map(e=>e.carId);assert.equal(g.room.counters.results,1);assert.equal(new Set(ids).size,8);
  assert.deepEqual(r.entries.map(e=>e.rank),[1,2,3,4,5,6,7,8]);assert.equal(r.entries.reduce((n,e)=>n+e.points,0),39);assert.equal(r.pointsTotal,39);
  assert.deepEqual(ids,g.room.race.finishOrder);if(a)for(const m of of(a,'result'))assert.deepEqual(m,r);return r;
};
for(const how of ['leave','detach'])test('완주한 뒤 '+how+': 기권이 아니고 순위와 기록이 그대로다',()=>{
  const {g,a,b,car}=start();g.run(()=>car(a).finished);assert.equal(g.room.phase,'RACING');
  const time=car(a).finishTime,place=g.room.race.finishOrder.indexOf('car-0');
  g.room[how](a.seat);ticks(g,5);assert.equal(b.last.seats[0].out,false,'상대 화면에도 기권으로 보이지 않는다');assert.equal(b.last.seats[0].connected,false);
  g.run();const r=once(g,b);assert.deepEqual(r.forfeits,[]);assert.equal(r.entries[place].carId,'car-0');assert.equal(r.entries[place].finishTime??car(a).finishTime,time);
});
test('완주한 뒤 15초 넘게 끊겨도 돌아와서 결과를 본다. 완주하지 못하고 15초를 넘긴 사람만 기권이다',()=>{
  const {g,a,b}=late();
  g.room.detach(a.seat);ticks(g,30);g.room.detach(b.seat);g.pass(RACE_GRACE_MS+1);
  assert.equal(g.room.phase,'RACING','완주한 사람이 돌아올 수 있으니 끝까지 계산한다');assert.equal(a.seat.out,false);assert.equal(b.seat.out,true);
  assert.ok(g.back(a),'15초가 지나도 돌아온다');assert.equal(g.back(b),null);
  g.run();assert.deepEqual(once(g,a).forfeits,['car-1']);assert.equal(of(a,'result').length,1);
  const {g:h,a:c,car:at}=start();h.run(()=>at(c).finished);h.room.detach(c.seat);h.run();h.pass(60_000);
  assert.equal(of(c,'result').length,0);assert.ok(h.back(c));assert.deepEqual(of(c,'result'),[h.room.result],'경기가 끝난 뒤에 돌아와도 결과를 받는다');
});
test('완주한 사람이 직접 나가고 다른 사람도 나가면 경기를 끝낸다',()=>{
  const {g,a,b}=late();g.room.leave(a.seat);assert.equal(g.room.phase,'RACING');
  g.room.leave(b.seat);assert.equal(g.room.phase,'ABANDONED');assert.equal(g.room.counters.results,0);
});
test('출발하지 않으면 10초 전에 알리고 60초에 AI가 몬다. 기권이 아니고, 누르면 바로 돌려준다',()=>{
  const {g,a,b,car}=start();b.rest=true;const go=g.room.goTick,said=()=>of(a,'idle').map(m=>[m.carId,m.state]);
  g.run(()=>g.room.race.tick>=go+IDLE.ticks-IDLE.warnTicks-1);assert.deepEqual(said(),[]);
  ticks(g,2);assert.deepEqual(of(b,'idle'),[{type:'idle',carId:'car-1',state:'warn',leftMs:10000}]);assert.deepEqual(said(),[['car-1','warn']]);
  ticks(g,IDLE.warnTicks-10);assert.equal(car(b).driver.type,'human');ticks(g,12);assert.equal(car(b).driver.type,'ai');assert.equal(b.seat.auto,true);
  ticks(g,600);assert.ok(speedOf(car(b).session.car)>20,'AI가 출발시켰다');assert.equal(b.last.seats[1].out,false);assert.equal(b.last.seats[1].connected,true);
  assert.equal(g.press(b),undefined);ticks(g,3);assert.equal(car(b).driver.type,'ai','손을 뗀 신호로는 돌려받지 않는다');assert.equal(b.last.cars.find(c=>c.id==='car-1').ack,b.seq,'확인 번호는 이어진다');
  assert.equal(g.press(b,{throttle:1}),undefined);assert.equal(car(b).driver.type,'human');ticks(g,3);
  assert.deepEqual(b.last.cars.find(c=>c.id==='car-1').input,{steer:0,throttle:1,brake:0});assert.equal(b.last.cars.find(c=>c.id==='car-1').ack,b.seq);
  assert.deepEqual(said(),[['car-1','warn'],['car-1','ai'],['car-1','off']]);
  b.rest=false;g.run();assert.deepEqual(once(g,b).forfeits,[]);
});
test('안내가 뜬 뒤 조작하면 처음부터 다시 센다. 달리다 멈춘 사람도 AI가 넘겨받는다',()=>{
  const {g,b,car}=start();g.run(()=>g.room.race.tick>g.room.goTick+900);b.rest=true;g.press(b);
  g.run(()=>of(b,'idle').length>0);assert.equal(of(b,'idle')[0].state,'warn');
  g.press(b,{steer:1});g.press(b);assert.equal(of(b,'idle').at(-1).state,'off');
  ticks(g,IDLE.ticks-IDLE.warnTicks-10);assert.equal(of(b,'idle').at(-1).state,'off');
  g.run(()=>b.seat.auto);assert.equal(car(b).driver.type,'ai');g.run();assert.equal(once(g,b).entries.length,8);
});
test('일부러 느리게 달리는 사람은 건드리지 않는다',()=>{
  // 시속 5km 로 코스를 따라감(가속은 계속 누름), 50초마다 살짝 누름, 브레이크만 밟고 서 있음
  for(const [name,act] of [['시속 5km',(g,p,n,c)=>{const v=p.crawl();if(v)p.steer=v.steer;if(n%3===0)g.press(p,{steer:p.steer??0,throttle:speedOf(c)<1.4?.3:.01});}],['50초마다 살짝',(g,p,n)=>n%3000===0?g.press(p,{throttle:1}):n%3000===12&&g.press(p)],['브레이크 유지',(g,p,n)=>n===0?g.press(p,{throttle:1}):n===30&&g.press(p,{brake:1})]]){
    const {g,b,car}=start();b.rest=true;g.run(()=>g.room.race.tick>g.room.goTick);
    b.crawl=driver(g.room,b.seat,5);
    for(let n=0;n<7800;n++){act(g,b,n,car(b).session.car);ticks(g,1);}
    assert.equal(b.seat.auto,false,name);assert.equal(car(b).driver.type,'human',name);assert.deepEqual(of(b,'idle'),[],name);
  }
});
// 가속을 누른 채 벽에 막힌 사람. 자동 복구로 잠깐 풀렸다가 다시 박는 되풀이도 넣는다.
test('가속을 누른 채 60초 동안 벽에서 못 벗어나면 AI가 몰고, 다시 누르면 돌려준다',()=>{
  for(const [name,v] of [['오른쪽 벽',{throttle:1,steer:1}],['왼쪽 벽',{throttle:1,steer:-1}],['직진만',{throttle:1}],['약한 가속',{throttle:.3}]]){
    const {g,b,car}=start();b.rest=true;g.run(()=>g.room.race.tick>g.room.goTick+5);let held=-1;
    g.run(()=>{if(held!==g.room.seq){held=g.room.seq;g.press(b,v);}return b.seat.auto;});
    assert.equal(car(b).driver.type,'ai',name);const warn=of(b,'idle').find(m=>m.state==='warn');assert.equal(warn.why,'blocked',name);assert.equal(warn.leftMs,10000);
    assert.ok(g.room.race.tick-g.room.goTick<BLOCKED.ticks+1800,name+' '+(g.room.race.tick-g.room.goTick));
    const from=car(b).session.dist;ticks(g,1800);assert.ok(car(b).session.dist-from>100,name+': AI가 빠져나왔다');assert.equal(b.seat.out,false);
    g.press(b);g.press(b,{throttle:1});assert.equal(car(b).driver.type,'human');assert.equal(b.seat.blocked,0);assert.equal(of(b,'idle').at(-1).state,'off');
  }
});
test('밀려서 움직인 동안은 세지 않지만, 이미 센 시간은 지우지 않는다',()=>{
  const {g,b,car}=start();b.rest=true;g.run(()=>g.room.race.tick>=g.room.goTick+1200);const counted=b.seat.idle;
  const c=car(b).session.car;c.vx=6*Math.cos(c.heading);c.vy=6*Math.sin(c.heading);ticks(g,20);assert.ok(speedOf(c)>IDLE.speed);assert.equal(b.seat.idle,counted);
  g.run(()=>b.seat.auto);assert.ok(g.room.race.tick-g.room.goTick>IDLE.ticks);
});
test('둘 다 가만히 있어도 AI가 끝까지 몰아 결과가 나온다. AI가 몰던 중 끊기면 돌아올 때 직접 몬다',()=>{
  const {g,a,b,car}=start();a.rest=b.rest=true;g.run(()=>a.seat.auto&&b.seat.auto);
  g.room.detach(a.seat);assert.equal(a.seat.auto,false);ticks(g,60);assert.ok(g.back(a));assert.equal(car(a).driver.type,'human');
  assert.deepEqual(of(a,'idle').at(-1),{type:'idle',carId:'car-1',state:'ai'},'돌아온 사람도 상대 상태를 안다');
  g.run();assert.deepEqual(once(g,b).forfeits,[]);
  for(const p of [a,b])g.room.handle(p.seat,{type:'again'});g.ready();g.stage();assert.equal(g.room.phase,'RACING');assert.equal(a.seat.auto||b.seat.auto,false);assert.equal(car(a).driver.type,'human','다시 경기는 직접 출발한다');
});
for(const seed of [73,59,1,11,41,7])test('끊김·기권·나가기·대신 운전이 섞여도 결과는 한 번만 확정된다 · 시드 '+seed,t=>{
  const {g,a,b,car}=start(seed),rng=createRng(seed*31+7),dice=n=>Math.floor(nextFloat(rng)*n),done=new Map(),seen={};
  const note=k=>{seen[k]=(seen[k]??0)+1;};
  let at=g.room.goTick+dice(600);
  // 한 사람은 끝까지 남는다. 다른 사람과 남은 사람 모두 끊겼다 돌아오고, 쉬고, 다시 잡는다.
  const mix=()=>{
    for(const c of g.room.race.cars)if(c.finished){const k=c.finishTime;if(done.has(c.id))assert.equal(done.get(c.id),k,'완주 기록이 바뀌지 않는다');else done.set(c.id,k);}
    if(g.room.race.tick<at)return false;
    at=g.room.race.tick+120+dice(2400);const away=[a,b].find(p=>!p.seat.send&&!p.seat.out),p=away??(dice(3)?b:a),other=p===a?b:a;
    if(p.seat.out)return false;
    if(!p.seat.send){if(g.back(p)){note('돌아옴');p.rest=false;}}
    else if(p.rest){p.rest=false;note(p.seat.auto?'AI에게서 돌려받음':'쉬다 다시 조작');g.press(p,{throttle:1});}
    else if(p===b&&a.seat.send&&!dice(5)){g.room.leave(b.seat);note(car(b).finished?'완주 뒤 나감':'나감');}
    else if(dice(2)&&other.seat.send){g.room.detach(p.seat);at=g.room.race.tick+60+dice(1200);note(car(p).finished?'완주 뒤 끊김':'끊김');}
    else{p.rest=true;g.press(p);note('손 뗌');at+=dice(2)*4200;}
    return false;
  };
  g.run(()=>mix(),90000);assert.equal(g.room.phase,'FINISHED');const r=once(g),text=JSON.stringify(r);
  assert.deepEqual(r.forfeits,[a,b].filter(p=>p.seat.forfeit).map(p=>p.seat.carId));for(const [id,time] of done)assert.equal(g.room.race.byId[id].finishTime,time);
  // 확정 뒤에는 무엇을 해도 결과가 바뀌거나 다시 만들어지지 않는다.
  const owned=g.room.race.finishOrder.join();
  for(const p of [a,b]){if(!p.seat.send)g.back(p);if(p.seat.send){g.press(p,{throttle:1});g.room.detach(p.seat);g.back(p);}}
  g.pass(120_000);for(let i=0;i<300;i++)g.room.step();g.room.leave(a.seat);
  assert.equal(JSON.stringify(once(g)),text);assert.equal(g.room.race.finishOrder.join(),owned);
  for(const p of [a,b])for(const m of of(p,'result'))assert.equal(JSON.stringify(m),text);
  t.diagnostic(JSON.stringify({forfeits:r.forfeits,...seen}));
});
test('결과가 나온 뒤에도 완주한 사람을 3분 기다린다. 두 사람이 모두 봤으면 1분 뒤 닫는다',()=>{
  function hosted(){
    let now=0;const host=createRoomHost({seed:73,now:()=>now,wireOnly:true,purgeEmpty:true});
    const open=()=>{const got=[];let up=true;const link={isOpen:()=>up,buffered:()=>0,send:v=>{if(typeof v==='string')got.push(JSON.parse(v));},close(code){if(up){up=false;c.closed(code);}},terminate(){link.close(1006);}};
      const c=host.connect(link);return {got,say:m=>c.message(JSON.stringify({mode:'o1',wire:WIRE_VERSION,...m})),drop:()=>link.close(1006),last:t=>got.findLast(m=>m.type===t)};};
    const go=ms=>{for(let left=ms;left>0;left-=1000){now+=Math.min(1000,left);host.poll();}};
    const a=open();a.say({type:'create',aiCount:6});const {code,token}=a.last('welcome'),b=open();b.say({type:'join',code});for(const p of [a,b]){p.say({type:'loaded',rev:0});p.say({type:'ready',rev:0});}
    const room=host.rooms.get(code),choose=()=>{for(const s of room.seats)if(room.phase==='PICK'&&!room.decisions.has(s.carId))room.decisions.set(s.carId,room.deck.cars[s.carId].offer.candidates[0]);if(room.phase==='PICK')room.commit(now);};choose();for(const s of room.seats)setDriver(room.race,s.carId,room.ais.get(s.carId),{log:false});
    // 방의 반복 대신 직접 계산해 빨리 끝낸다. 시계는 결과 뒤부터 쓴다.
    const run=until=>{for(let i=0;i<45000&&!until?.();i++){choose();if(room.phase==='RESUME')room.deadline=now;if(room.phase==='FINISHED')break;room.step(now);}};
    return {host,open,go,a,b,room,run,resume(){const p=open();p.say({type:'resume',code,token});return p;}};
  }
  const h=hosted();h.run(()=>h.room.race.byId['car-0'].finished);h.a.drop();h.run();assert.equal(h.room.phase,'FINISHED');
  h.go(170_000);assert.equal(h.host.rooms.size,1);const back=h.resume();assert.deepEqual(back.last('result').forfeits,[]);
  h.go(50_000);assert.equal(h.host.rooms.size,1,'돌아온 뒤에도 볼 시간이 있다');h.go(12_000);assert.equal(h.host.rooms.size,0);
  const k=hosted();k.run(()=>k.room.race.byId['car-0'].finished);k.a.drop();k.run();k.go(182_000);assert.equal(k.host.rooms.size,0,'오지 않으면 3분 뒤 닫는다');
  const w=hosted();w.run();w.a.drop();w.b.drop();w.go(62_000);assert.equal(w.host.rooms.size,0,'둘 다 결과를 봤으면 예전처럼 1분');
  const x=hosted();x.run(()=>x.room.race.byId['car-0'].finished);x.a.say({type:'leave'});assert.equal(x.resume().last('error').reason,'room-ended','완주 뒤 나간 사람에게 기권이라고 하지 않는다');
});
