// M2-2: 방장의 서킷·길이 선택. 거부, 준비 해제, 방장 넘기기, 불러오기 확인, 남은 시간, 재접속.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {of,rig,T} from './o1m-rig.mjs';
import {checkResult} from './o1m-result.mjs';
import {LOBBY_GRACE_MS} from './room.mjs';
import {createRoomHost} from './room-host.mjs';
import {ONLINE_COURSES,neededMs,settingsFault} from '../../js/online/o1-settings.js';
import {CHAMPIONSHIP_SCHEDULE} from '../../js/sim/championship.js';
import {WIRE_VERSION} from '../../js/online/o1-wire.js';
const change=(g,p,trackId,laps)=>g.room.handle(p.seat,{type:'settings',trackId,laps});
const fresh=(options={})=>{const g=rig(73,{settings:null,...options}),a=g.join(),b=g.join();return {g,a,b};};
const seats=p=>p.last.seats.map(s=>[s.carId,s.loaded,s.ready]);

test('공식 서킷 10곳과 세 길이만 고를 수 있고 기본은 하버 링 7랩이다',()=>{
  assert.deepEqual(ONLINE_COURSES.map(c=>c.id),[...CHAMPIONSHIP_SCHEDULE]);
  const {g,a,b}=fresh();
  for(const p of [a,b])assert.deepEqual([p.welcomes[0].trackId,p.welcomes[0].laps,p.welcomes[0].host,p.welcomes[0].rev],['harbor-ring',7,'car-0',0]);
  assert.equal(g.room.race.laps,7);
});
test('방장이 바꾸면 상대에게 바로 보이고 두 사람의 준비가 모두 풀린다',()=>{
  const {g,a,b}=fresh();assert.equal(g.prepare(b),undefined);g.room.lobbyPresence();assert.deepEqual(seats(a),[['car-0',false,false],['car-1',true,true]]);
  const run=g.room.runId;
  for(const [id,laps] of [['glass-gate',7],['glass-gate',4]]){
    assert.equal(g.prepare(b),undefined);assert.equal(change(g,a,id,laps),undefined);g.room.lobbyPresence();
    const m=of(b,'settings').at(-1);assert.deepEqual([m.trackId,m.laps,m.host],[id,laps,'car-0']);assert.deepEqual(of(a,'settings').at(-1),m);
    assert.deepEqual(seats(a),[['car-0',false,false],['car-1',false,false]]);assert.equal(g.room.phase,'LOBBY');
  }
  assert.equal(g.room.runId,run,'같은 대기실의 재접속이 막히지 않게 경기 번호는 그대로다');
  assert.equal(change(g,a,'glass-gate',4),undefined);assert.equal(of(b,'settings').length,2,'같은 값은 준비를 풀지 않는다');
});
test('방장이 아닌 사람, 없는 서킷, 틀린 랩 수는 거부하고 아무것도 바꾸지 않는다',()=>{
  const {g,a,b}=fresh();for(const p of [b])g.prepare(p);const before=JSON.stringify([g.room.settings,g.room.rev,g.room.seats.map(s=>s.ready)]);
  assert.equal(change(g,b,'salt-run',4),'not-host');
  for(const id of [undefined,null,'','monza','Harbor-Ring','__proto__','constructor',['harbor-ring'],{},0])assert.equal(change(g,a,id,7),'invalid-course',String(id));
  for(const laps of [undefined,null,0,1,5,10.5,'7',-7,NaN,1e9,[7],{}])assert.equal(change(g,a,'salt-run',laps),'invalid-laps',String(laps));
  assert.equal(JSON.stringify([g.room.settings,g.room.rev,g.room.seats.map(s=>s.ready)]),before);assert.equal(of(a,'settings').length,0);
});
test('다 불러오지 않았거나 옛 설정을 본 사람은 준비할 수 없고, 둘 다 불러온 뒤에만 출발한다',()=>{
  const {g,a,b}=fresh(),say=(p,type,rev=g.room.rev)=>g.room.handle(p.seat,{type,rev});
  assert.equal(say(a,'ready'),'not-loaded');say(a,'loaded');assert.equal(say(a,'ready'),undefined);assert.equal(say(b,'ready'),'not-loaded');assert.equal(g.room.phase,'LOBBY');
  change(g,a,'red-quarry',4);
  assert.equal(say(a,'loaded',0),undefined);assert.equal(say(a,'ready'),'not-loaded','옛 서킷을 불러왔다는 늦은 알림은 세지 않는다');
  assert.equal(say(a,'ready',0),'stale-settings');assert.equal(say(a,'ready',undefined),'not-loaded');
  assert.equal(g.prepare(a),undefined);assert.equal(g.room.phase,'LOBBY');
  // 준비한 사람이 끊기면 돌아와서 다시 불러와야 한다
  g.room.detach(a.seat);assert.ok(g.back(a));assert.deepEqual([a.welcomes.at(-1).trackId,a.welcomes.at(-1).laps],['red-quarry',4]);assert.equal(say(a,'ready'),'not-loaded');
  assert.equal(g.prepare(b),undefined);assert.equal(g.room.phase,'LOBBY');assert.equal(g.prepare(a),undefined);assert.equal(g.room.phase,'PICK');
});
test('출발 뒤에는 바꿀 수 없다: 선택 중, 주행 중, 결과 화면',()=>{
  const {g,a}=fresh();change(g,a,'crescent-bay',4);for(const p of g.players)g.prepare(p);
  assert.equal(g.room.phase,'PICK');assert.equal(change(g,a,'harbor-ring',4),'race-started');
  g.stage();g.run(()=>g.room.race.tick>400);assert.equal(change(g,a,'harbor-ring',4),'race-started');
  g.run();assert.equal(g.room.phase,'FINISHED');assert.equal(change(g,a,'harbor-ring',4),'race-started');assert.deepEqual(g.room.settings,{trackId:'crescent-bay',laps:4});
});
test('방장이 나가면 남은 사람이 방장이다. 잠깐 끊긴 동안에는 그대로다',()=>{
  const {g,a,b}=fresh();change(g,a,'salt-run',10);
  g.room.detach(a.seat);assert.equal(change(g,b,'harbor-ring',4),'not-host');assert.ok(g.back(a));assert.equal(a.welcomes.at(-1).host,'car-0');
  g.room.leave(a.seat);const m=of(b,'settings').at(-1);assert.deepEqual([m.host,m.trackId,m.laps],['car-1','salt-run',10]);
  assert.equal(change(g,b,'aero-field',4),undefined);
  const c=g.join();assert.equal(c.seat.carId,'car-0');assert.equal(c.welcomes[0].host,'car-1','새로 들어온 사람은 참가자');assert.equal(change(g,c,'harbor-ring',4),'not-host');
  // 2분이 지나 자리가 비어도 넘어간다
  g.room.detach(b.seat);g.pass(LOBBY_GRACE_MS+1);assert.equal(of(c,'settings').at(-1).host,'car-0');assert.equal(change(g,c,'harbor-ring',4),undefined);
  // 경기 중 기권해도 넘어간다
  const h=fresh();for(const p of h.g.players)h.g.prepare(p);h.g.stage();h.g.room.leave(h.a.seat);assert.equal(of(h.b,'settings').at(-1).host,'car-1');
});
test('경기 중과 선택 중에 재접속해도 같은 서킷과 길이를 받는다',()=>{
  const {g,a,b}=fresh();change(g,a,'lumen-city',7);for(const p of g.players)g.prepare(p);
  const back=p=>{g.room.detach(p.seat);g.pass(4000);assert.ok(g.back(p));const w=p.welcomes.at(-1);assert.deepEqual([w.trackId,w.laps,w.phase,w.runId],['lumen-city',7,g.room.phase,g.room.runId]);return w;};
  const offer=of(b,'stage').at(-1).view;assert.equal(back(b).phase,'PICK');assert.deepEqual(of(b,'stage').at(-1).view,offer);assert.equal(offer.totalLaps,7);
  g.stage();g.run(()=>g.room.race.tick>900);assert.equal(back(a).phase,'RACING');
  g.auto=false;g.run(()=>g.room.phase==='PICK');assert.equal(g.room.seq,2);assert.equal(back(a).phase,'PICK');
  g.auto=true;g.stage();g.run();assert.equal(g.room.phase,'FINISHED');checkResult(g.room,of(a,'result').at(-1));assert.deepEqual(of(a,'result').at(-1).forfeits,[]);
});
test('다시 경기는 설정을 유지한 채 대기실로 가고, 거기서 바꿀 수 있다',()=>{
  const {g,a,b}=fresh();change(g,a,'crescent-bay',4);for(const p of g.players)g.prepare(p);g.stage();g.run();
  const {token,runId}=a.welcomes.at(-1);
  g.room.handle(b.seat,{type:'again'});assert.equal(g.room.phase,'FINISHED');g.room.handle(a.seat,{type:'again'});
  assert.equal(g.room.phase,'LOBBY');const w=a.welcomes.at(-1);assert.deepEqual([w.trackId,w.laps,w.race,w.token,w.host,w.phase],['crescent-bay',4,1,token,'car-0','LOBBY']);assert.notEqual(w.runId,runId);
  g.room.lobbyPresence();assert.deepEqual(seats(b),[['car-0',false,false],['car-1',false,false]]);
  assert.equal(change(g,a,'aero-field',7),undefined);for(const p of g.players)g.prepare(p);
  assert.equal(of(a,'stage').at(-1).view.remainingRerolls,3);g.stage();g.run();assert.equal(g.room.phase,'FINISHED');
  const r=of(b,'result').at(-1);assert.equal(r.pointsTotal,39);assert.ok(r.entries.every(e=>e.augments.length===3));
});
test('남은 방 시간 안에 못 끝낼 경기는 고르거나 출발할 수 없다',()=>{
  const ttlMs=15*60_000,{g,a}=fresh({ttlMs});assert.equal(a.welcomes[0].leftMs,ttlMs);
  assert.equal(change(g,a,'glass-gate',10),'time-short');assert.deepEqual(g.room.settings,{trackId:'harbor-ring',laps:7});assert.equal(change(g,a,'glass-gate',4),undefined);
  g.pass(ttlMs-neededMs({trackId:'glass-gate',laps:4})+1);for(const p of g.players)g.room.handle(p.seat,{type:'loaded',rev:g.room.rev});
  assert.equal(g.room.handle(a.seat,{type:'ready',rev:g.room.rev}),'time-short');assert.equal(g.room.phase,'LOBBY');
  for(const c of ONLINE_COURSES)for(const laps of [10,7,4])assert.ok(neededMs({trackId:c.id,laps})<20*60_000,'친구를 10분 기다려도 첫 경기는 시작할 수 있다 '+c.id);
});
test('실제 메시지 경로: 이전 버전 화면은 거절하고, 다시 경기의 대기실도 5분을 새로 센다',()=>{
  let now=0;const host=createRoomHost({seed:73,now:()=>now,wireOnly:true,lobbyMs:5*60_000}),open=()=>{const got=[];let up=true;const c=host.connect({isOpen:()=>up,buffered:()=>0,send:v=>typeof v==='string'&&got.push(JSON.parse(v)),close(){if(up){up=false;c.closed(1000);}},terminate(){this.close();}});
    return {got,say:m=>c.message(JSON.stringify(m)),last:t=>got.findLast(m=>m.type===t)};};
  const go=(ms,step=T)=>{for(let left=ms;left>0;left-=step){now+=step;host.poll();}};
  const old=open();old.say({type:'create',mode:'o1',aiCount:6,wire:WIRE_VERSION-1});assert.equal(old.last('error').reason,'wire-version');
  const a=open(),b=open();a.say({type:'create',mode:'o1',aiCount:6,wire:WIRE_VERSION});b.say({type:'join',mode:'o1',code:a.last('welcome').code,wire:WIRE_VERSION});
  b.say({type:'settings',trackId:'salt-run',laps:4});assert.equal(b.last('error').reason,'not-host');
  a.say({type:'settings',trackId:'crescent-bay',laps:4});assert.equal(b.last('settings').trackId,'crescent-bay');
  const start=()=>{const rev=a.last('settings')?.rev??0,r=Math.max(rev,a.last('welcome').rev);for(const p of [a,b]){p.say({type:'loaded',rev:r});p.say({type:'ready',rev:r});}};
  start();const room=[...host.rooms.values()][0];assert.equal(room.phase,'PICK');for(;room.phase!=='FINISHED';)go(1000);
  a.say({type:'again'});b.say({type:'again'});assert.equal(room.phase,'LOBBY');go(4*60_000,1000);assert.equal(host.rooms.size,1);assert.equal(a.last('expired'),undefined);
  go(61_000,1000);assert.equal(a.last('expired').reason,'lobby-idle');assert.equal(host.rooms.size,0);
});
test('1대1 방은 예전처럼 하버 링 10랩이고 설정을 바꿀 수 없다',()=>{
  const {g,a,b}=fresh({aiCount:0});assert.deepEqual([a.welcomes[0].trackId,a.welcomes[0].laps],['harbor-ring',10]);
  assert.equal(change(g,a,'salt-run',4),'unknown-command');for(const p of [a,b])g.room.handle(p.seat,{type:'ready'});assert.equal(g.room.phase,'PICK');
  assert.equal(settingsFault({trackId:'salt-run',laps:4}),null);
});
