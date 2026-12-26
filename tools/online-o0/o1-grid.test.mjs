// M1: 2명 + AI 6대 방의 규칙. 끊김·기권·다시 경기·대기실·버전 거절.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LOBBY_GRACE_MS,LOBBY_WAIT_MS,RACE_GRACE_MS} from './room.mjs';
import {createRoomHost} from './room-host.mjs';
import {T,of,rig} from './o1m-rig.mjs';
import {checkResult} from './o1m-result.mjs';
import {WIRE_VERSION} from '../../js/online/o1-wire.js';
const LOBBY_MS=5*60_000;
test('클라이언트가 보낸 위치·순위·결과는 쓰지 않는다',()=>{
  const g=rig(),a=g.join();g.join();g.ready();g.run(()=>g.room.race.tick>400);
  const before=JSON.stringify(g.room.snapshot());
  assert.equal(g.room.handle(a.seat,{type:'result',entries:[{carId:'car-0',rank:1}]}),'unknown-command');
  assert.equal(g.room.handle(a.seat,{type:'snapshot',cars:[]}),'unknown-command');
  assert.equal(g.room.handle(a.seat,{type:'pick',seq:1,slot:0}),'stale-stage');
  assert.equal(JSON.stringify(g.room.snapshot()),before);
  g.room.handle(a.seat,{type:'input',seq:++a.seq,stageSeq:1,steer:0,throttle:1,brake:0,x:9e5,lap:10,rank:1,carId:'car-1'});
  assert.equal(JSON.stringify(g.room.snapshot().cars.map(c=>[c.id,c.x,c.lap,c.rank])),JSON.stringify(JSON.parse(before).cars.map(c=>[c.id,c.x,c.lap,c.rank])));
});
test('주행 중 끊기면 15초 동안 AI가 몰고, 돌아오면 이어받는다. 15초가 지나면 기권하고 AI가 완주한다',()=>{
  const g=rig(),a=g.join(),b=g.join();g.ready();g.run(()=>g.room.race.tick>1500);
  const car=g.room.race.byId[b.seat.carId],from=car.session.s,lap=car.session.lap;
  g.room.detach(b.seat);assert.equal(car.driver.type,'ai');
  let n=0;g.run(()=>++n>600);assert.equal(b.seat.out,false);assert.equal(a.last.seats[1].connected,false);
  assert.ok(car.session.s!==from||car.session.lap!==lap);
  assert.ok(g.back(b));assert.equal(car.driver.type,'human');assert.equal(b.welcomes.at(-1).runId,b.welcomes[0].runId);
  n=0;const sent=b.sent;g.run(()=>++n>300);assert.ok(b.sent>sent,'돌아온 뒤 다시 직접 운전');
  g.room.detach(b.seat);n=0;g.run(()=>++n>RACE_GRACE_MS/T+5);
  assert.equal(b.seat.out,true);assert.equal(g.back(b),null,'기권한 뒤에는 돌아오지 못한다');assert.equal(a.last.seats[1].out,true);
  g.run();assert.equal(g.room.phase,'FINISHED');const [r]=of(a,'result');
  assert.deepEqual(r.forfeits,['car-1']);assert.equal(r.pointsTotal,39);assert.equal(car.driver.type,'ai');
});
test('둘 다 나가면 경기가 끝난다: 직접 나가기와 둘 다 끊김',()=>{
  const g=rig(),a=g.join(),b=g.join();g.ready();g.run(()=>g.room.race.tick>300);
  g.room.leave(a.seat);assert.equal(a.seat.out,true);assert.equal(g.room.phase,'RACING');g.room.leave(b.seat);assert.equal(g.room.phase,'ABANDONED');
  const h=rig(),c=h.join(),d=h.join();h.ready();h.run(()=>h.room.race.tick>300);
  h.room.detach(c.seat);h.room.detach(d.seat);let n=0;h.run(()=>++n>1200);assert.equal(h.room.phase,'ABANDONED');
});
test('친구가 있는 대기실에서는 2분까지 기다리고, 지나면 자리만 비운다. 아무도 없으면 방을 닫는다',()=>{
  const g=rig(),a=g.join(),b=g.join();g.room.detach(a.seat);g.pass(LOBBY_GRACE_MS-1000);assert.ok(g.back(a),'1분 59초 뒤에 돌아왔다');
  g.room.detach(b.seat);g.pass(LOBBY_GRACE_MS+1);
  assert.equal(g.room.phase,'LOBBY');assert.equal(g.back(b),null);assert.deepEqual(a.last.seats.map(s=>s.carId),['car-0']);
  assert.equal(g.join().seat.carId,'car-1','빈 자리에 다시 들어온다');
  g.room.leave(a.seat);g.room.leave(g.players.at(-1).seat);assert.equal(g.room.phase,'ABANDONED');
});
test('다시 경기: 두 사람이 모두 눌러야 시작하고, 결과와 순번이 새 경기로 바뀐다',()=>{
  const g=rig(5),a=g.join(),b=g.join();g.ready();
  assert.equal(g.room.handle(a.seat,{type:'again'}),'not-finished');
  g.run();const first=of(a,'result')[0],run=g.room.runId;
  g.room.handle(a.seat,{type:'again'});assert.equal(g.room.phase,'FINISHED');assert.equal(of(b,'again').at(-1).seats[0].again,true);
  g.room.handle(b.seat,{type:'again'});assert.equal(g.room.phase,'LOBBY','다시 경기는 대기실부터');
  g.ready();assert.equal(g.room.phase,'RACING');assert.notEqual(g.room.runId,run);assert.equal(g.room.race.tick,0);
  assert.equal(a.welcomes.at(-1).race,1);assert.equal(a.welcomes.at(-1).token,a.welcomes[0].token);
  g.run();assert.equal(g.room.phase,'FINISHED');const [x,y]=[a,b].map(p=>of(p,'result').at(-1));
  assert.deepEqual(x,y);assert.notEqual(x.resultId,first.resultId);checkResult(g.room,x);assert.notDeepEqual(x.entries,first.entries);
  g.room.leave(b.seat);g.room.handle(a.seat,{type:'again'});assert.equal(g.room.phase,'FINISHED');assert.equal(of(a,'again').at(-1).seats[1].out,true);
});
function hosted(options={}){
  let now=0;const host=createRoomHost({seed:73,now:()=>now,wireOnly:true,lobbyMs:LOBBY_MS,...options});
  const open=()=>{
    const got=[],bin=[];let up=true,closed=null;const link={isOpen:()=>up,buffered:()=>0,send:v=>typeof v==='string'?got.push(JSON.parse(v)):bin.push(v),close(code,reason){if(up){up=false;closed={code,reason};c.closed(code);}},terminate(){link.close(1006);}};
    const c=host.connect(link);return {got,bin,closed:()=>closed,drop:()=>link.close(1006),say:m=>c.message(JSON.stringify(m)),last:t=>got.findLast(m=>m.type===t)};
  };
  return {host,open,go(ms,step=1000){for(let left=ms;left>0;left-=step){now+=Math.min(step,left);host.poll();}}};
}
test('형식 버전이 다르거나 없으면 이유를 말하고 접속을 거절한다',()=>{
  const h=hosted();
  for(const wire of [undefined,0,WIRE_VERSION+1,'1']){const p=h.open();p.say({type:'create',mode:'o1',aiCount:6,wire});assert.equal(p.last('error').reason,'wire-version');}
  assert.equal(h.host.rooms.size,0);
  const p=h.open();p.say({type:'create',mode:'o1',aiCount:6,wire:WIRE_VERSION});const code=p.last('welcome').code;
  assert.equal(p.bin.length>0&&!p.last('snapshot'),true,'스냅샷은 이진으로만 간다');
  const q=h.open();q.say({type:'join',mode:'o1',code,wire:WIRE_VERSION+1});assert.equal(q.last('error').reason,'wire-version');
  assert.equal([...h.host.rooms.values()][0].seats.length,1);
});
test('방 처리: 나가기는 바로 닫고, 기권한 표는 거절하고, 두 사람이 있는 대기실은 5분, 혼자 기다리는 방은 10분이다',()=>{
  const h=hosted(),a=h.open();a.say({type:'create',mode:'o1',aiCount:6,wire:WIRE_VERSION});const {code}=a.last('welcome'),b=h.open();
  b.say({type:'join',mode:'o1',code,wire:WIRE_VERSION});for(const p of [a,b]){p.say({type:'loaded',rev:0});p.say({type:'ready',rev:0});}h.go(3000,16);
  b.say({type:'leave'});assert.deepEqual(b.closed(),{code:1000,reason:'left'});
  const again=h.open();again.say({type:'resume',mode:'o1',code,token:b.last('welcome').token,wire:WIRE_VERSION});assert.equal(again.last('error').reason,'forfeited');
  a.say({type:'leave'});h.go(61000);assert.equal(h.host.rooms.size,0);
  const c=h.open();c.say({type:'create',mode:'o1',aiCount:6,wire:WIRE_VERSION});h.go(LOBBY_WAIT_MS-1000);assert.equal(h.host.rooms.size,1);h.go(2000);assert.equal(c.last('expired').reason,'lobby-idle');assert.equal(h.host.rooms.size,0);
  const d=h.open(),e=h.open();d.say({type:'create',mode:'o1',aiCount:6,wire:WIRE_VERSION});e.say({type:'join',mode:'o1',code:d.last('welcome').code,wire:WIRE_VERSION});h.go(LOBBY_MS-1000);assert.equal(h.host.rooms.size,1);h.go(2000);assert.equal(e.last('expired').reason,'lobby-idle');
});
test('남은 방 시간이 1대1은 10분, 8대는 가장 짧은 경기보다 적으면 다시 경기를 받지 않는다',()=>{
  for(const [ttlMs,aiCount,want] of [[9*60_000,0,'time-short'],[4*60_000,6,'time-short'],[9*60_000,6,'not-finished']]){
    const h=hosted({ttlMs}),a=h.open();a.say({type:'create',mode:'o1',aiCount,wire:WIRE_VERSION});a.say({type:'again'});
    assert.equal(a.last('error').reason,want);
  }
});
