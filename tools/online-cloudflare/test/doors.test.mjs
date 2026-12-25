// M3-1 접속 키 없는 입장 보호: 출처, 옛 화면, 반복 제한, 비상 스위치, 프로필, 꽉 찬 방, 끝난 방.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { KEY, ORIGIN, bundle, dial, door, enter, pair, startOnline, wire } from './helpers.mjs';
import { GAME_ORIGIN, acceptsOrigin, clientOf } from '../src/access.mjs';
import { LIMITS } from '../src/limits.mjs';
const lab=(limits={},room='')=>bundle({contents:`import worker from '../src/worker.mjs';import {OnlineRoom as R} from '../src/room-object.mjs';import {OnlineLobby as L} from '../src/lobby-object.mjs';import {LIMITS} from '../src/limits.mjs';
  export default worker;export class OnlineRoom extends R{settings(){return {...super.settings(),${room}};}}
  export class OnlineLobby extends L{limits(){return {...LIMITS,...${JSON.stringify(limits)}};} now(){return Date.now()+(this.ahead??0);} skip(ms){this.ahead=(this.ahead??0)+ms;}
    raw(){return {tries:this.sql.exec('SELECT * FROM tries').toArray(),rooms:this.sql.exec("SELECT code FROM rooms WHERE state='open'").toArray()};} raise(v){this.add(this.now(),v);}}`});
const lobby=async m=>{const ns=await m.getDurableObjectNamespace('LOBBY');return ns.get(ns.idFromName('lobby'));};
const plain=await lab(),mf=await startOnline({entry:{script:plain},bindings:{}});after(()=>mf.dispose());
const fresh=async(t,o={},bindings={ONLINE_ACCESS_KEY:KEY},room)=>{const m=await startOnline({entry:{script:Object.keys(o).length||room?await lab(o,room):plain},bindings});t.after(()=>m.dispose());return m;};

test('접속 키 없이 방을 만들고 들어간다. 서버에 키가 없어도 경기는 열리고 연결 시험·스위치만 닫힌다',async()=>{
  const p=await pair(mf);assert.match(p.code,/^[2-9A-HJKMNP-TV-Z]{8}$/);p.host.close();p.guest.close();
  for(const action of ['probe','switch'])assert.deepEqual(await door(mf,{action}),{status:503,reason:'not-configured'});
});
test('공식 게임 주소와 서버 자신의 주소만 받는다. 출처가 없거나 비슷한 주소는 거절한다',async()=>{
  const ok=await enter(mf,{action:'join',code:'22222222',wire},{origin:GAME_ORIGIN});
  assert.equal(ok.headers.get('access-control-allow-origin'),GAME_ORIGIN);assert.deepEqual(await ok.json(),{reason:'invalid-room'});
  const d=await door(mf,{action:'create'});
  for(const origin of [null,'null','https://ksm040412.github.io.evil.test','http://ksm040412.github.io','https://other.github.io','https://ksm040412.github.io:444']){
    const r=await enter(mf,{action:'create',wire},{origin});assert.equal(r.status,403,origin);assert.equal(r.headers.get('access-control-allow-origin'),null);assert.deepEqual(await r.json(),{reason:'forbidden-origin'});
    assert.equal((await dial(mf,d.path,{origin})).status,403);
  }
  assert.equal(acceptsOrigin(ORIGIN,ORIGIN),true);
  const w=await dial(mf,d.path,{origin:GAME_ORIGIN});assert.equal(w.status,101);w.close();
});
test('옛 화면은 방을 차지하기 전에 새로 고침 안내를 받는다',async t=>{
  const m=await fresh(t);
  for(const old of [undefined,3,wire+1,'4'])for(const body of [{action:'create'},{action:'join',code:'22222222'},{action:'resume',code:'22222222'}])
    assert.deepEqual(await door(m,{...body,wire:old}),{status:409,reason:'wire-version'});
  const left=await (await lobby(m)).raw();assert.deepEqual([left.tries.length,left.rooms.length],[0,0]);
});
test('틀린 코드 반복: 한도를 넘으면 맞는 코드에도 같은 답을 한다. 다른 사람과 재접속은 막지 않고 시간이 지나면 풀린다',async t=>{
  const m=await fresh(t),me={ip:'203.0.113.7'},p=await pair(m);
  for(let i=0;i<LIMITS.wrongCodes;i++)assert.equal((await door(m,{action:'join',code:'2222222'+'23456789ABCD'[i]},me)).reason,'invalid-room');
  for(const code of [p.code,'22222222'])assert.deepEqual(await door(m,{action:'join',code},me),{status:429,reason:'too-many-tries'});
  assert.ok((await door(m,{action:'resume',code:p.code},me)).path,'하던 경기로는 돌아온다');
  assert.ok((await door(m,{action:'join',code:p.code},{ip:'203.0.113.8'})).path,'다른 사람은 그대로');
  // 방 주소로 바로 두드려도 같은 제한이 걸린다
  for(let i=0;i<LIMITS.wrongCodes;i++)assert.equal((await dial(m,'/online/room/2222222'+'23456789ABCD'[i],me)).status,404);
  assert.equal((await dial(m,p.path,me)).status,429);
  const l=await lobby(m),{tries}=await l.raw();assert.equal(tries.length,LIMITS.wrongCodes*2+1);assert.equal(JSON.stringify(tries).includes('203.0.113'),false,'인터넷 주소를 저장하지 않는다');
  await l.skip(LIMITS.tryWindowMs+1);assert.equal((await door(m,{action:'join',code:'22222222'},me)).reason,'invalid-room');
  await l.skip(LIMITS.tryKeepMs+1);await door(m,{action:'join',code:'22222222'},me);assert.equal((await l.raw()).tries.length,1,'한 시간 지난 기록은 지운다');
  p.host.close();p.guest.close();
});
test('방 만들기 반복: 한 곳에서 동시에 3개, 10분에 8개까지',async t=>{
  const me={ip:'2001:db8:1:2::9'},same={ip:'2001:db8:1:2:ffff::1'},m=await fresh(t,{rooms:50});
  for(let i=0;i<LIMITS.ownRooms;i++)assert.ok((await door(m,{action:'create'},me)).code);
  for(const who of [me,same])assert.deepEqual(await door(m,{action:'create'},who),{status:429,reason:'too-many-rooms'},'같은 집의 다른 기기도 같은 사람이다');
  assert.ok((await door(m,{action:'create'},{ip:'2001:db8:1:3::9'})).code);
  const quick=await fresh(t,{rooms:50,ownRooms:50});
  for(let i=0;i<LIMITS.creates;i++)assert.ok((await door(quick,{action:'create'},me)).code);
  assert.equal((await door(quick,{action:'create'},me)).reason,'too-many-rooms');
  await (await lobby(quick)).skip(LIMITS.tryWindowMs+1);assert.ok((await door(quick,{action:'create'},me)).code);
});
test('비상 스위치: 키가 있어야 바뀌고, 새 방만 막고, 하던 경기·참가·재접속은 그대로다',async t=>{
  const m=await fresh(t),p=await pair(m),lone=await door(m,{action:'create'});
  assert.equal((await door(m,{action:'switch',closed:true,access:undefined})).reason,'invalid-access');assert.equal((await door(m,{action:'switch',closed:'1'})).reason,'invalid-message');
  assert.deepEqual(await door(m,{action:'switch'}),{status:200,closed:false,rooms:2});
  assert.deepEqual(await door(m,{action:'switch',closed:true}),{status:200,closed:true,rooms:2});
  assert.deepEqual(await door(m,{action:'create'}),{status:503,reason:'rooms-closed'});
  assert.ok((await door(m,{action:'join',code:lone.code})).path);assert.ok((await door(m,{action:'resume',code:p.code})).path);assert.ok((await door(m,{action:'probe'})).path,'연결 시험은 된다');
  p.host.send({type:'ready'});p.guest.send({type:'ready'});assert.ok(await p.guest.wait(x=>x.type==='stage'));
  assert.equal((await door(m,{action:'switch',closed:false})).closed,false);assert.ok((await door(m,{action:'create'})).code);
  p.host.close();p.guest.close();
});
test('접속 키를 되풀이해 틀리면 맞는 키도 잠시 받지 않는다',async t=>{
  const m=await fresh(t),me={ip:'198.51.100.1'};
  for(let i=0;i<LIMITS.wrongCodes;i++)assert.equal((await door(m,{action:'switch',access:'x'.repeat(30)},me)).reason,'invalid-access');
  for(const action of ['switch','probe'])assert.equal((await door(m,{action},me)).reason,'too-many-tries');
  assert.equal((await door(m,{action:'switch'})).status,200);
});
test('하루 한도에 닿아도 이미 있는 방에는 들어갈 수 있다',async t=>{
  const m=await fresh(t),d=await door(m,{action:'create'});await (await lobby(m)).raise({seconds:80000});
  assert.equal((await door(m,{action:'create'})).reason,'daily-limit');assert.ok((await door(m,{action:'join',code:d.code})).path);
});
test('프로필은 세 칸만 받고 틀린 칸만 기본값으로 바꾼다. 꽉 찬 방은 room-full이다',async t=>{
  const m=await fresh(t),d=await door(m,{action:'create'}),a=await dial(m,d.path),b=await dial(m,d.path),c=await dial(m,d.path);
  const name='가나다라마바사아자차카타파하거너더러머버서어저처'; // 24자
  a.send({type:'create',mode:'o1',wire,aiCount:6,profile:{nickname:name,livery:'no-such-skin',helmet:'helmet-original',email:'x@example.test',xp:9}});await a.wait(x=>x.type==='welcome');
  b.send({type:'join',mode:'o1',wire,code:d.code,profile:{nickname:'<b>이름</b>',livery:'original',helmet:7}});await b.wait(x=>x.type==='welcome');
  const people=await a.wait(x=>x.type==='people'&&x.cars['car-1']);
  assert.deepEqual(people.cars,{'car-0':{nickname:name,livery:'original',helmet:'helmet-original'},'car-1':{nickname:'루키 드라이버',livery:'original',helmet:'helmet-original'}});
  assert.equal(JSON.stringify([...a.messages,...b.messages]).includes('example.test'),false);
  c.send({type:'join',mode:'o1',wire,code:d.code});assert.equal((await c.wait(x=>x.type==='error')).reason,'room-full');
  for(const x of [a,b,c])x.close();
});
test('같은 사람을 세는 기준: IPv4는 그대로, IPv6는 앞 64비트',()=>{
  const of=ip=>clientOf(new Request('https://x.test',{headers:ip===null?{}:{'CF-Connecting-IP':ip}}));
  assert.equal(of(null),'unknown');assert.equal(of('192.0.2.1'),'192.0.2.1');assert.equal(of('::ffff:192.0.2.1'),'192.0.2.1');
  assert.equal(of('2001:DB8:0:1::5'),of('2001:db8:0000:0001:ffff:1:2:3'));assert.notEqual(of('2001:db8:0:1::5'),of('2001:db8:0:2::5'));
  assert.equal(of('::1'),'0:0:0:0::/64');assert.equal(of('2001:db8::1'),'2001:db8:0:0::/64');
});
