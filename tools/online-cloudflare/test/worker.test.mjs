// 배포할 묶음 그대로를 workerd에서 띄우고 바깥에서 두드린다. 입장, 키, 출처, 한도, 재접속, 재시작, 정리.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { KEY, ORIGIN, bundle, dial, door, enter, keepAlive, pair, startOnline, wire } from './helpers.mjs';
import { LIMITS, FREE, hasBudget, dayOf } from '../src/limits.mjs';
import { mayDeploy } from '../scripts/deploy.mjs';
const script=await bundle({entry:'../src/worker.mjs'});
const mf=await startOnline({entry:{script}});after(()=>mf.dispose());
const lobby=async(m=mf)=>{const ns=await m.getDurableObjectNamespace('LOBBY');return ns.get(ns.idFromName('lobby'));};
const eventually=async(f,ms=5000)=>{const end=Date.now()+ms;for(;;){const v=await f();if(v)return v;if(Date.now()>end)assert.fail('기다림 초과');await sleep(60);}};

test('상태 주소와 첫 주소. 다른 경로는 없다',async()=>{
  assert.deepEqual(await (await mf.dispatchFetch(ORIGIN+'/healthz')).json(),{status:'ok',protocol:'ag07-o0.2',host:'cloudflare'});
  const root=await mf.dispatchFetch(ORIGIN+'/',{redirect:'manual'});assert.equal(root.status,302);assert.equal(root.headers.get('location'),'/online-test.html');
  for(const p of ['/tools/online-o0/config.mjs','/.git/config','/docs/PRD.md','/online/room/','/online/room/xx'])assert.equal((await mf.dispatchFetch(ORIGIN+p)).status,404,p);
  assert.equal((await mf.dispatchFetch('http://online.test/healthz')).status,403,'암호화 안 된 접속');
});
test('허용 출처: 다른 사이트의 입장과 연결을 거절한다',async()=>{
  const r=await enter(mf,{action:'create',wire},{origin:'https://other.test'});assert.equal(r.status,403);assert.equal(r.headers.get('access-control-allow-origin'),null);
  const d=await door(mf,{action:'create'});assert.equal((await dial(mf,d.path,{origin:'https://other.test'})).status,403);
});
test('잘못된 방 코드로는 방도 객체도 생기지 않는다',async()=>{
  for(const code of ['ABCDEF23','abc','../../x','ABCDEF01'])assert.equal((await door(mf,{action:'join',code})).reason,'invalid-room',code);
  for(const path of ['/online/room/ABCDEF23','/online/room/ABCDEF01'])assert.equal((await dial(mf,path)).status,404);
});
test('요청 크기와 형식, 메시지 크기와 빈도 제한',async()=>{
  assert.equal((await enter(mf,null,{raw:JSON.stringify({action:'create',access:'x'.repeat(5000)})})).status,400);
  assert.equal((await enter(mf,null,{raw:'nope'})).status,400);
  assert.equal((await mf.dispatchFetch(ORIGIN+'/online/enter')).status,405);
  const p=await pair(mf);
  p.guest.send('{'+' '.repeat(3000)+'}');assert.equal((await p.guest.ended()).code,1009);
  for(let i=0;i<260;i++)try{p.host.send({type:'ping',id:i});}catch{break;}
  assert.equal((await p.host.ended()).code,1008);
});
test('1대1: 두 사람만 같은 방에 들어가고 남은 주행 모드는 거절한다',async()=>{
  const d=await door(mf,{action:'create'}),p=await dial(mf,d.path);
  for(const m of [{type:'create'},{type:'create',aiCount:6},{type:'create',mode:'o1',wire,aiCount:3},{type:'create',mode:'o1',aiCount:0},{type:'create',mode:'o1',wire:wire+1},{type:'create',diagnostic:true}]){const n=p.messages.length;p.send(m);await p.wait(x=>p.messages.indexOf(x)>=n&&x.type==='error');}
  assert.equal(p.messages.filter(x=>x.reason==='wire-version').length,2,'형식 버전이 없거나 다르면 거절');
  p.send({type:'create',mode:'o1',wire});const w=await p.wait(m=>m.type==='welcome');assert.equal(w.code,d.code);
  const g=await dial(mf,d.path);g.send({type:'join',mode:'o1',wire,code:'22222222'});assert.equal((await g.wait(m=>m.type==='error')).reason,'invalid-room');
  g.send({type:'join',mode:'o1',wire,code:d.code});await g.wait(m=>m.type==='welcome');
  const third=await dial(mf,d.path);third.send({type:'join',mode:'o1',wire,code:d.code});assert.equal((await third.wait(m=>m.type==='error')).reason,'room-full');
  for(const x of [p,g,third])x.close();
});
test('재접속: 15초 안에는 같은 차, 잘못된 토큰은 거절. 재접속 뒤에도 경기가 이어진다',async t=>{
  const m=await startOnline({entry:{script}});t.after(()=>m.dispose());
  const p=await pair(m);t.after(keepAlive(p.host,p.guest));
  p.host.send({type:'ready'});p.guest.send({type:'ready'});
  const [a,b]=await Promise.all([p.host,p.guest].map(o=>o.wait(x=>x.type==='stage')));
  p.host.send({type:'pick',seq:a.seq,slot:0,revision:a.revision});p.guest.send({type:'pick',seq:b.seq,slot:1,revision:b.revision});
  await p.host.wait(x=>x.type==='snapshot'&&x.tick>10);
  p.guest.close();await p.guest.ended();
  const again=await door(m,{action:'resume',code:p.code}),bad=await dial(m,again.path);
  bad.send({type:'resume',mode:'o1',wire,code:p.code,token:'nope'});assert.equal((await bad.wait(x=>x.type==='error')).reason,'invalid-seat');bad.close();
  const back=await dial(m,again.path);t.after(keepAlive(back));back.send({type:'resume',mode:'o1',wire,code:p.code,token:p.w2.token});
  const w=await back.wait(x=>x.type==='welcome');assert.equal(w.carId,p.w2.carId);assert.equal(w.runId,p.w1.runId);
  const s=await back.wait(x=>x.type==='snapshot'),next=await back.wait(x=>x.type==='snapshot'&&x.tick>s.tick+30);assert.equal(next.phase,'RACING');
  p.host.close();back.close();
  // 둘 다 떠나면 15초 뒤 방과 반복이 정리된다.
  await eventually(async()=>(await door(m,{action:'resume',code:p.code})).reason==='room-ended',20000);
});
test('8대 방: 두 사람이 첫 증강을 고르면 출발하고 이진 스냅샷이 8대를 담는다. 한 명이 나가면 기권, 둘 다 나가면 방이 닫힌다',async t=>{
  const m=await startOnline({entry:{script}});t.after(()=>m.dispose());
  const p=await pair(m,{aiCount:6});t.after(keepAlive(p.host,p.guest));assert.deepEqual([p.w1.aiCount,p.w1.carId,p.w2.carId],[6,'car-0','car-1']);
  assert.deepEqual([p.w2.trackId,p.w2.laps,p.w2.host],['harbor-ring',7,'car-0']);
  p.guest.send({type:'settings',trackId:'glass-gate',laps:10});assert.equal((await p.guest.wait(x=>x.type==='error')).reason,'not-host');
  p.host.send({type:'settings',trackId:'lumen-city',laps:10});const set=await p.guest.wait(x=>x.type==='settings');assert.deepEqual([set.trackId,set.laps,set.rev,set.host],['lumen-city',10,1,'car-0']);
  for(const x of [p.host,p.guest]){x.send({type:'loaded',rev:1});x.send({type:'ready',rev:1});}
  const offers=await Promise.all([p.host,p.guest].map(x=>x.wait(v=>v.type==='stage')));assert.equal(offers[0].view.offer.candidates.length,3);assert.equal(offers[0].view.remainingRerolls,4);
  p.host.send({type:'pick',seq:1,slot:0,revision:offers[0].revision});assert.equal((await p.guest.wait(x=>x.type==='selected')).carId,'car-0');assert.equal(p.guest.messages.some(x=>x.type==='loadouts'&&Object.keys(x.cars).length),false,'고르는 동안 상대 카드는 오지 않는다');
  p.guest.send({type:'pick',seq:1,slot:1,revision:offers[1].revision});const cards=(await p.host.wait(x=>x.type==='loadouts'&&Object.keys(x.cars).length)).cars;
  assert.deepEqual([cards['car-0'],cards['car-1']],[[offers[0].offers[0]],[offers[1].offers[1]]]);assert.equal(Object.values(cards).every(v=>v.length===1),true);assert.ok(await p.host.wait(x=>x.type==='augments'));
  const s=await p.host.wait(x=>x.type==='snapshot'&&x.tick>30);assert.equal(s.cars.length,8);assert.equal(s.phase,'RACING');
  p.guest.send({type:'leave'});assert.deepEqual(await p.guest.ended(),{code:1000,reason:'left'});
  assert.ok(await p.host.wait(x=>x.type==='snapshot'&&x.seats.some(v=>v.out)));
  const d=await door(m,{action:'resume',code:p.code}),back=await dial(m,d.path);back.send({type:'resume',mode:'o1',wire,code:p.code,token:p.w2.token});
  assert.equal((await back.wait(x=>x.type==='error')).reason,'forfeited');back.close();
  p.host.send({type:'leave'});await eventually(async()=>!!(await door(m,{action:'resume',code:p.code})).reason,20000);
});
test('서버가 다시 시작되면 멈춘 방 대신 재시작을 알리고 정리한다',async t=>{
  const persist=await mkdtemp(join(tmpdir(),'agp-do-'));t.after(()=>rm(persist,{recursive:true,force:true}));
  const one=await startOnline({entry:{script},persist}),p=await pair(one);p.host.send({type:'ready'});p.guest.send({type:'ready'});await p.host.wait(m=>m.type==='stage');
  await one.dispose();
  const two=await startOnline({entry:{script},persist});t.after(()=>two.dispose());
  const found=await door(two,{action:'resume',code:p.code});assert.equal(found.status,200,'목록에는 아직 열려 있다');
  const back=await dial(two,found.path);assert.equal((await back.wait(m=>m.type==='error')).reason,'server-restarted');assert.equal((await back.ended()).code,1012);
  await eventually(async()=>(await door(two,{action:'resume',code:p.code})).reason==='server-restarted');
  const fresh=await pair(two);assert.ok(fresh.code);fresh.host.close();fresh.guest.close();
});
// 시계와 상한만 바꾼 같은 묶음
const tuned=(limits,room='')=>bundle({contents:`import worker from '../src/worker.mjs';import {OnlineRoom as R} from '../src/room-object.mjs';import {OnlineLobby as L} from '../src/lobby-object.mjs';import {LIMITS} from '../src/limits.mjs';
  export default worker;export class OnlineRoom extends R{settings(){return {...super.settings(),${room}};}}
  export class OnlineLobby extends L{limits(){return {...LIMITS,...${JSON.stringify(limits)}};} raise(v){this.add(this.now(),v);} rows(){return this.sql.exec('SELECT code,kind,state,seconds FROM rooms').toArray();} back(ms){this.sql.exec('UPDATE rooms SET seen=seen-?',ms);}}`});
test('한도: 동시 방 수와 하루 사용량이 차면 새 방만 막고 하던 경기는 계속한다',async t=>{
  const m=await startOnline({entry:{script:await tuned({rooms:2})}});t.after(()=>m.dispose());
  const p=await pair(m);t.after(keepAlive(p.host,p.guest));
  const second=await door(m,{action:'create'});assert.ok(second.code);
  assert.deepEqual(await door(m,{action:'create'}),{status:429,reason:'room-limit'});
  const l=await lobby(m);await l.raise({requests:FREE.requestsPerDay*.8});
  assert.equal((await door(m,{action:'create'})).reason,'room-limit');
  const only=await startOnline({entry:{script:await tuned({})}});t.after(()=>only.dispose());
  const q=await pair(only);t.after(keepAlive(q.host,q.guest));await (await lobby(only)).raise({seconds:80000});
  assert.deepEqual(await door(only,{action:'create'}),{status:429,reason:'daily-limit'});assert.equal((await door(only,{action:'probe'})).reason,'daily-limit');
  q.host.send({type:'ready'});q.guest.send({type:'ready'});assert.ok(await q.guest.wait(x=>x.type==='stage'));
  q.guest.close();const re=await door(only,{action:'resume',code:q.code});assert.ok(re.path,'하던 경기 재접속은 막지 않는다');
  q.host.close();p.host.close();p.guest.close();
});
test('사용량 계산: 열려 있는 방이 끝까지 쓸 몫을 미리 뺀다. 날짜는 UTC로 바뀐다',()=>{
  const none={seconds:0,requests:0,worker:0},cap=FREE.gbSecondsPerDay*LIMITS.dailyShare/FREE.gbPerObject;
  assert.equal(hasBudget(none,0,'race'),true);assert.equal(hasBudget({...none,seconds:cap-LIMITS.roomSeconds},0,'race'),true);
  assert.equal(hasBudget({...none,seconds:cap-LIMITS.roomSeconds},1,'race'),false);assert.equal(hasBudget({...none,seconds:cap-LIMITS.roomSeconds},1,'probe'),true);
  assert.equal(hasBudget({...none,requests:80000},0,'race'),false);assert.equal(hasBudget({...none,worker:80000},0,'probe'),false);
  assert.equal(dayOf(Date.UTC(2026,0,1,23,59,59)),'2026-01-01');assert.equal(dayOf(Date.UTC(2026,0,2)),'2026-01-02');
});
test('소식이 끊긴 방은 한도 자리를 계속 차지하지 않는다',async t=>{
  const m=await startOnline({entry:{script:await tuned({rooms:1})}});t.after(()=>m.dispose());
  const d=await door(m,{action:'create'}),l=await lobby(m);assert.equal((await door(m,{action:'create'})).reason,'room-limit');
  await l.back(LIMITS.staleMs+1);assert.equal((await door(m,{action:'resume',code:d.code})).reason,'server-restarted');assert.ok((await door(m,{action:'create'})).code);
});
test('정리: 쓰지 않은 방, 방치한 대기실, 신호가 끊긴 연결, 끝난 방을 닫는다',async t=>{
  const m=await startOnline({entry:{script:await tuned({},'reserveMs:300,lobbyMs:1500,silenceMs:60000')}});t.after(()=>m.dispose());
  const unused=await door(m,{action:'create'}),p=await pair(m);
  assert.equal((await p.host.wait(x=>x.type==='expired')).reason,'lobby-idle');await p.host.ended();
  const rows=await eventually(async()=>{const r=await (await lobby(m)).rows();return r.every(x=>x.state==='finished')&&r;});assert.equal(rows.length,2);
  for(const code of [unused.code,p.code])assert.equal((await door(m,{action:'join',code})).reason,'room-ended');
  const quiet=await startOnline({entry:{script:await tuned({},'silenceMs:1200')}});t.after(()=>quiet.dispose());
  const q=await pair(quiet);t.after(keepAlive(q.host));
  assert.equal((await q.guest.ended()).code,1011);
});
test('연결 시험 방: 왕복 신호만 받고 끝내면 바로 사라진다',async()=>{
  const d=await door(mf,{action:'probe'});assert.equal((await door(mf,{action:'join',code:d.code})).reason,'invalid-room','경기 방으로 쓸 수 없다');
  const p=await dial(mf,d.path,{key:KEY});p.send({type:'ping',id:7});assert.deepEqual(await p.wait(m=>m.type==='pong'),{type:'pong',id:7});
  p.send({type:'create',mode:'o1'});assert.equal((await p.wait(m=>m.type==='error')).reason,'unknown-command');
  p.send({type:'where'});assert.ok('place' in await p.wait(m=>m.type==='where'));
  p.send({type:'done'});assert.equal((await p.ended()).code,1000);
  // 시험 방 코드는 경기 입장에서 늘 '없는 방'이다. 방 주소로만 사라진 것을 확인할 수 있다.
  assert.equal((await door(mf,{action:'resume',code:d.code})).reason,'invalid-room');
  await eventually(async()=>(await dial(mf,d.path)).status===410);
});
test('방장이 나가 아무도 연결되지 않은 방: 알람으로 깨워 두고, 9분 뒤 돌아오고, 10분이 지나거나 나가면 바로 닫는다',async t=>{
  const script=await bundle({contents:`import w from '../src/worker.mjs';import {OnlineRoom as R} from '../src/room-object.mjs';export {OnlineLobby} from '../src/lobby-object.mjs';export default w;
    export class OnlineRoom extends R{now(){return Date.now()+(this.ahead??0);} skip(ms){this.ahead=(this.ahead??0)+ms;} async alarm(){this.rang=(this.rang??0)+1;await super.alarm();}
      async look(){return {at:await this.ctx.storage.getAlarm(),wakes:this.wakes,rang:this.rang??0,rooms:this.host?.rooms.size??0};} async fire(){await this.alarm();} drop(){clearTimeout(this.timer);this.host=null;}}`});
  const m=await startOnline({entry:{script}});t.after(()=>m.dispose());
  const room=async code=>{const ns=await m.getDurableObjectNamespace('ROOMS');return ns.get(ns.idFromName(code));};
  const start=async()=>{const d=await door(m,{action:'create'}),p=await dial(m,d.path);p.send({type:'create',mode:'o1',wire,aiCount:6});const w=await p.wait(x=>x.type==='welcome');return {d,p,w,r:await room(d.code)};};
  const resume=async a=>{const e=await door(m,{action:'resume',code:a.d.code});if(e.reason)return e;const p=await dial(m,e.path);p.send({type:'resume',mode:'o1',wire,code:a.d.code,token:a.w.token});return {p,w:await p.wait(x=>x.type==='welcome'||x.type==='error')};};
  const a=await start();assert.equal((await a.r.look()).at,null,'연결되어 있으면 알람을 쓰지 않는다');a.p.close();
  const l=await eventually(async()=>{const l=await a.r.look();return l.at&&l;});assert.ok(l.at-Date.now()<=LIMITS.wakeMs&&l.at-Date.now()>LIMITS.wakeMs-5000);
  await a.r.fire();await eventually(async()=>(await a.r.look()).wakes===2);
  await a.r.skip(9*60_000);const back=await resume(a);assert.equal(back.w.carId,'car-0');back.p.close();
  await eventually(async()=>(await a.r.look()).wakes>=2);await a.r.skip(10*60_000+1000);
  await eventually(async()=>(await door(m,{action:'resume',code:a.d.code})).reason==='room-ended');assert.equal((await a.r.look()).at,null,'닫힌 방에는 알람이 남지 않는다');
  const b=await start();b.p.send({type:'leave'});await eventually(async()=>(await door(m,{action:'join',code:b.d.code})).reason==='room-ended');
  // 그래도 메모리에서 내려가면 다음 알람이 자리를 비우고, 들어온 사람에게는 이유를 알린다
  const c=await start();c.p.close();await eventually(async()=>(await c.r.look()).at);await c.r.drop();await c.r.fire();assert.equal((await door(m,{action:'join',code:c.d.code})).reason,'server-restarted');
});
test('배포는 전용 브랜치의 Cloudflare 빌드에서만 한다',()=>{
  assert.equal(mayDeploy({WORKERS_CI:'1',WORKERS_CI_BRANCH:'cloudflare-release'}),true);
  for(const e of [{},{WORKERS_CI:'1',WORKERS_CI_BRANCH:'main'},{WORKERS_CI_BRANCH:'cloudflare-release'}])assert.equal(mayDeploy(e),false);
});
