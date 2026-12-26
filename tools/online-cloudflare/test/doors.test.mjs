// M3-1 접속 키 없는 입장 보호: 출처, 옛 화면, 반복 제한, 비상 스위치, 프로필, 꽉 찬 방, 끝난 방.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { KEY, ORIGIN, bundle, dial, door, enter, pair, startOnline, wire } from './helpers.mjs';
import { GAME_ORIGIN, acceptsOrigin, clientOf } from '../src/access.mjs';
import { createGate } from '../src/gate.mjs';
import { GATE, LIMITS } from '../src/limits.mjs';
const lab=(limits={},room='')=>bundle({contents:`import worker from '../src/worker.mjs';import {OnlineRoom as R} from '../src/room-object.mjs';import {OnlineLobby as L} from '../src/lobby-object.mjs';import {LIMITS} from '../src/limits.mjs';import {clock} from '../src/gate.mjs';
  export default worker;export class OnlineRoom extends R{settings(){return {...super.settings(),${room}};}}
  export class OnlineLobby extends L{limits(){return {...LIMITS,...${JSON.stringify(limits)}};} now(){return Date.now()+(this.ahead??0);} skip(ms){this.ahead=(this.ahead??0)+ms;clock.now=()=>Date.now()+this.ahead;}
    raw(){return {tries:this.sql.exec('SELECT * FROM tries').toArray(),rooms:this.sql.exec("SELECT code FROM rooms WHERE state='open'").toArray()};} raise(v){this.add(this.now(),v);} used(){return this.usage();}}`});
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
test('같은 곳에서 코드를 계속 두드려도 막힌 요청은 하루 사용량에 더해지지 않는다 (맞는 코드·틀린 코드·바로 연결)',async t=>{
  const m=await fresh(t),p=await pair(m),l=await lobby(m),K=GATE.kinds,count=async f=>{const a=(await l.used()).requests;await f();return (await l.used()).requests-a;};
  const times=(n,f)=>async()=>{for(let i=0;i<n;i++)await f(i);},last={};
  const join=(ip,code)=>async()=>{last[ip]=await door(m,{action:'join',code},{ip});},dash=(ip,path)=>async()=>{const w=await dial(m,path,{ip});last[ip]=w.status;w.close?.();};
  // 고치기 전에는 맞는 코드 40번과 틀린 코드 40번이 각각 +80이었다
  assert.equal(await count(times(40,join('192.0.2.1',p.code))),K.join.window*2);assert.deepEqual(last['192.0.2.1'],{status:429,reason:'too-many-tries'});
  assert.equal(await count(times(40,join('192.0.2.1',p.code))),0,'막힌 뒤에는 0');
  assert.equal(await count(times(40,join('192.0.2.2','22222222'))),(LIMITS.wrongCodes+1)*2);assert.deepEqual(last['192.0.2.2'],{status:429,reason:'too-many-tries'});
  assert.equal(await count(times(40,dash('192.0.2.3','/online/room/22222222'))),(LIMITS.wrongCodes+1)*2);assert.equal(last['192.0.2.3'],429);
  // 막힌 곳에서도 하던 경기로는 돌아오고, 다른 곳은 그대로다
  assert.ok((await door(m,{action:'resume',code:p.code},{ip:'192.0.2.1'})).path);assert.ok((await door(m,{action:'join',code:p.code},{ip:'192.0.2.9'})).path);
  // 시간이 지나면 풀린다
  await l.skip(GATE.windowMs+1);for(const ip of ['192.0.2.1','192.0.2.2'])assert.equal((await door(m,{action:'join',code:'33333333'},{ip})).reason,'invalid-room');assert.equal((await door(m,{action:'join',code:'22222222'},{ip:'192.0.2.2'})).reason,'invalid-room');
  p.host.close();p.guest.close();
});
test('같은 인터넷의 8명이 한꺼번에 들어오고 두 번씩 끊겨도 막히지 않는다',async t=>{
  const m=await fresh(t),ip='192.0.2.50',codes=[];
  for(let i=0;i<LIMITS.rooms;i++)codes.push(await door(m,{action:'create'},i<LIMITS.ownRooms?{ip}:undefined));
  const link=async d=>{const w=await dial(m,d.path,{ip});assert.equal(w.status,101);w.close();}; // 방 하나의 동시 연결 수와 섞이지 않게 바로 닫는다
  for(const d of codes){assert.ok((await door(m,{action:'join',code:d.code},{ip})).path);for(let i=0;i<2;i++)await link(d);}
  // 15초 유예 안의 자동 재접속은 0.3초 뒤와 그 뒤 2초마다, 많아야 8번이다
  for(let cut=0;cut<2;cut++)for(const d of codes)for(let who=0;who<2;who++)for(let i=0;i<7;i++){assert.ok((await door(m,{action:'resume',code:d.code},{ip})).path,cut+' '+i);await link(d);}
});
test('worker의 문: 종류마다 따로 세고, 하루 합계에 닿으면 다음 날 풀린다. 막힌 요청은 막힌 시간을 늘리지 않고 기억은 커지지 않는다',()=>{
  let t=1e12;const g=createGate({now:()=>t,limits:{windowMs:1000,places:3,kinds:{join:{window:2,day:5},resume:{window:2,day:5}}}});
  assert.deepEqual([g.pass('가','join'),g.pass('가','join'),g.pass('가','join'),g.pass('가','resume'),g.pass('나','join')],[true,true,false,true,true]);
  t+=999;assert.equal(g.pass('가','join'),false);t+=1;assert.equal(g.pass('가','join'),true);
  g.hold('가','join',400);assert.equal(g.pass('가','join'),false);t+=400;assert.equal(g.pass('가','join'),true);
  g.hold('가','join',1e9);t+=1000;assert.equal(g.pass('가','join'),true,'막아 두는 시간은 10분을 넘지 않는다');t+=1000;assert.equal(g.pass('가','join'),false,'하루 합계 5번');
  t+=86400_000;assert.equal(g.pass('가','join'),true);
  for(let i=0;i<20;i++)g.pass('곳'+i,'join');assert.equal(g.size(),3);
  const all=Object.values(GATE.kinds);assert.ok(all.reduce((s,k)=>s+(k===GATE.kinds.key?0:k.day),0)*2<=80000*.1);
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
