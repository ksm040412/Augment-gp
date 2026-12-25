// 방장이 링크를 보내러 나간 사이의 대기실: 10분 유지, 친구 먼저 입장, 같은 자리 복귀, 새로 고침, 즉시 닫기.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoomHost} from './room-host.mjs';
import {LOBBY_WAIT_MS,LOBBY_GRACE_MS} from './room.mjs';
import {createO1Session} from '../../js/online/o1-session.js';
import {WIRE_VERSION} from '../../js/online/o1-wire.js';
const MIN=60_000,say={mode:'o1',wire:WIRE_VERSION},LOBBY_MS=5*MIN;
function hosted(){
  let now=0;const host=createRoomHost({seed:73,now:()=>now,wireOnly:true,driveOnly:true,lobbyMs:LOBBY_MS,purgeEmpty:true});
  const open=()=>{const got=[];let up=true;
    const c=host.connect({isOpen:()=>up,buffered:()=>0,send:v=>typeof v==='string'&&got.push(JSON.parse(v)),close(code){if(up){up=false;c.closed(code);}},terminate(){this.close(1006);}});
    return {got,up:()=>up,drop(){if(up){up=false;c.closed(1001);}},say:m=>c.message(JSON.stringify(m)),last:t=>got.findLast(m=>m.type===t)};};
  const enter=m=>{const p=open();p.say({...say,...m});p.w=p.last('welcome');return p;};
  return {host,open,room:()=>[...host.rooms.values()][0],create:()=>enter({type:'create',aiCount:6}),join:(p,x={})=>enter({type:'join',code:p.w.code,...x}),
    resume:p=>enter({type:'resume',code:p.w.code,token:p.w.token}),go(ms){for(let left=ms;left>0;left-=1000){now+=Math.min(1000,left);host.poll();}}};
}
test('방장이 9분 끊긴 뒤 같은 자리로 돌아오고, 돌아온 뒤에도 친구를 10분 더 기다린다',()=>{
  const h=hosted(),a=h.create();h.go(8*MIN);a.drop();h.go(9*MIN);
  const b=h.resume(a);assert.deepEqual([b.w?.carId,b.w?.host,b.w?.token],['car-0','car-0',a.w.token]);
  h.go(LOBBY_WAIT_MS-1000);assert.equal(h.host.rooms.size,1);assert.ok(h.join(a).w,'친구가 들어온다');
});
test('10분이 지나면 방이 닫히고 링크와 복귀를 모두 거절한다',()=>{
  const h=hosted(),a=h.create();a.drop();h.go(LOBBY_WAIT_MS-1000);assert.equal(h.host.rooms.size,1);h.go(2000);assert.equal(h.host.rooms.size,0);
  assert.equal(h.join(a).last('error').reason,'invalid-room');assert.equal(h.resume(a).last('error').reason,'invalid-room');
  const on=h.create();h.go(LOBBY_WAIT_MS+1000);assert.equal(on.last('expired').reason,'lobby-idle','화면을 켜 둬도 10분이다');
});
test('방장이 끊긴 동안 친구가 들어오면 방장의 시간을 새로 주고, 방장은 같은 자리로 돌아온다',()=>{
  const h=hosted(),a=h.create();a.drop();h.go(9*MIN);const f=h.join(a);
  assert.deepEqual([f.w.carId,f.w.host],['car-1','car-0']);assert.equal(h.room().snapshot().seats[0].connected,false);
  h.go(9*MIN);assert.equal(h.host.rooms.size,1,'대기실 5분 제한에 걸리지 않는다');
  const b=h.resume(a);assert.equal(b.w.carId,'car-0');assert.equal(h.room().snapshot().seats[0].connected,true);
  for(const p of [b,f]){p.say({type:'loaded',rev:0});p.say({type:'ready',rev:0});}assert.equal(h.room().phase,'PICK');
});
test('친구가 온 뒤 10분 안에 방장이 안 오면 친구가 방장이 되고 방은 남는다',()=>{
  const h=hosted(),a=h.create();a.drop();h.go(MIN);const f=h.join(a);h.go(LOBBY_WAIT_MS+1000);
  assert.equal(h.host.rooms.size,1);assert.equal(f.last('settings').host,'car-1');assert.equal(h.resume(a).last('error').reason,'invalid-seat');
  assert.equal(h.join(a).w.host,'car-1','링크로는 참가자로 다시 들어온다');
  // 친구가 온 뒤에 끊긴 사람은 예전처럼 2분이다
  const g=hosted(),c=g.create();g.join(c);c.drop();g.go(LOBBY_GRACE_MS+1000);assert.equal(g.room().seats.length,1);
});
test('방 나가기는 바로 닫는다. 친구가 있으면 방은 남는다',()=>{
  const h=hosted(),a=h.create();a.say({type:'leave'});h.go(1000);assert.equal(h.host.rooms.size,0);
  const b=h.create();b.drop();const f=h.join(b);h.go(1000);f.say({type:'leave'});h.go(MIN);assert.equal(h.host.rooms.size,1,'친구가 나가면 다시 방장을 기다린다');assert.ok(h.resume(b).w);
});
test('새로 고침: 끊긴 자기 자리로 돌아가고, 연결된 자리나 경기 중인 자리는 넘겨받을 수 없다',()=>{
  const h=hosted(),a=h.create();a.drop();const b=h.join(a,{seat:'car-0'});
  assert.deepEqual([b.w.carId,b.w.host],['car-0','car-0']);assert.notEqual(b.w.token,a.w.token);assert.equal(h.room().seats.length,1);
  assert.equal(h.resume(a).last('error').reason,'invalid-seat','옛 토큰은 못 쓴다');
  const f=h.join(a,{seat:'car-0'});assert.equal(f.w.carId,'car-1','연결된 자리는 빼앗지 못한다');
  for(const seat of ['car-7',7,{},'__proto__'])assert.equal(h.join(a,{seat}).last('error').reason,'room-full');
  for(const p of [b,f]){p.say({type:'loaded',rev:0});p.say({type:'ready',rev:0});}h.go(4000);b.drop();
  assert.equal(h.join(a,{seat:'car-0'}).last('error').reason,'room-full');
});
test('방 30분 제한은 그대로다',()=>{
  const h=hosted();let a=h.create();for(let i=0;i<3;i++){a.drop();h.go(9*MIN);a=h.resume(a);assert.ok(a.w);}h.go(3*MIN);assert.equal(a.last('expired').reason,'time-limit');
});
test('끊긴 채 방 나가기를 누르면 잠깐 돌아가 나간다고 알린다. 경기 중에는 하지 않는다',async()=>{
  for(const phase of ['LOBBY','RACING']){
    const links=[],turn=()=>new Promise(r=>setTimeout(r,5));
    const s=createO1Session({page:'https://game.test/',entry:async r=>({code:'ABCD2345',path:'/online/room/ABCD2345'}),socketFactory:()=>{const l={readyState:1,sent:[],send(v){this.sent.push(JSON.parse(v));},close(){this.readyState=3;}};links.push(l);return l;}});
    s.open({mode:'create',endpoint:'wss://x.test/',size:8});await turn();const tell=(l,m)=>l.onmessage({data:JSON.stringify(m)});
    links[0].onopen();tell(links[0],{type:'welcome',mode:'o1',wire:WIRE_VERSION,aiCount:6,carId:'car-0',code:'ABCD2345',token:'t',runId:'r',phase,rev:0,host:'car-0'});
    s.disconnect('hidden');s.forget();await turn();
    if(phase==='RACING'){assert.equal(links.length,1);continue;}
    links[1].onopen();assert.deepEqual([links[1].sent[0].type,links[1].sent[0].token],['resume','t']);tell(links[1],{type:'welcome'});assert.deepEqual(links[1].sent[1],{type:'leave'});links[1].onclose();
  }
});
