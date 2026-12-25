// 입장 절차(HTTPS → 방 주소 → 그 방에 연결), 서버 재시작 안내, 연결 시험 계산
import test from 'node:test';
import assert from 'node:assert/strict';
import {WIRE_VERSION} from '../../js/online/o1-wire.js';
import {createO1Session} from '../../js/online/o1-session.js';
import {requestEntry} from '../../js/online/o1-entry.js';
import {runProbe,summarize,placeName} from '../../js/online/o1-probe.js';
import {readEntry,codeOfPath,roomPath,entryStatus} from './entry.mjs';
const page='https://game.test/online-o1.html',endpoint='wss://game.test/',code='FACE22FF',access='fake-key';
const turn=()=>new Promise(r=>setTimeout(r,0));
function bench(answers){
  const sockets=[],asks=[],changes=[];let t=1000;
  const api=createO1Session({page,now:()=>t,onConnection:m=>changes.push(m),entry:async q=>{asks.push(q);const a=answers.shift();if(a.reason)throw Object.assign(Error(),a);return a;},
    socketFactory:url=>{const s={url,wire:[],readyState:0,bufferedAmount:0,open(){this.readyState=1;this.onopen();},receive(m){this.onmessage({data:JSON.stringify(m)});},
      send(v){this.wire.push(JSON.parse(v));},close(){this.readyState=3;}};sockets.push(s);return s;}});
  const welcome=s=>s.receive({type:'welcome',code,token:'seat',mode:'o1',wire:WIRE_VERSION,runId:'R',aiCount:0,carId:'car-1',phase:'LOBBY',inputSeq:-1});
  return {api,sockets,asks,changes,welcome,advance:ms=>{t+=ms;}};
}
const good={code,path:'/online/room/'+code};
test('방 주소를 먼저 받아 그 방에 바로 연결하고 키는 주소에 없다',async t=>{
  const b=bench([good]);t.after(()=>b.api.forget());
  b.api.open({mode:'create',endpoint,access});assert.throws(()=>b.api.open({mode:'create',endpoint}),/busy/);await turn();
  assert.deepEqual(b.asks,[{endpoint,action:'create',code:null,access}]);
  assert.equal(b.sockets[0].url,'wss://game.test/online/room/'+code);assert.equal(b.sockets[0].url.includes(access),false);
  b.sockets[0].open();assert.deepEqual(b.sockets[0].wire,[{type:'authorize',token:access}]);
  b.sockets[0].receive({type:'authorized'});assert.equal(b.sockets[0].wire[1].type,'create');
});
test('입장 거절 이유를 그대로 알리고 이상한 방 주소는 쓰지 않는다',async t=>{
  for(const [answer,reason] of [[{reason:'daily-limit'},'daily-limit'],[{code,path:'/elsewhere'},'no-server'],[{code,path:'//evil.test/online/room/'+code},'no-server']]){
    const b=bench([answer]);t.after(()=>b.api.forget());b.api.open({mode:'create',endpoint,access});await turn();
    assert.equal(b.changes.at(-1).status,'offline');assert.equal(b.changes.at(-1).reason,reason);assert.equal(b.sockets.length,0);
  }
});
test('재접속 때 방이 사라졌으면 멈추지 않고 서버 재시작으로 끝낸다',async t=>{
  for(const [answer,wait,ended] of [[{reason:'server-restarted'},100,'server-restarted'],[{reason:'invalid-room'},100,'server-restarted'],[{reason:'invalid-room'},70000,'room-ended'],[{reason:'room-ended'},100,'room-ended']]){
    const b=bench([good,answer]);t.after(()=>b.api.forget());
    b.api.open({mode:'create',endpoint});await turn();b.sockets[0].open();b.welcome(b.sockets[0]);
    b.sockets[0].onclose({code:1006});assert.equal(b.changes.at(-1).canResume,true);assert.equal(b.api.lostFor(),0);
    b.advance(wait);b.api.resume();await turn();
    assert.deepEqual([b.changes.at(-1).status,b.changes.at(-1).reason],['ended',ended]);assert.equal(b.api.state().canResume,false);
  }
});
test('연결된 방 객체가 재시작을 알려도 같은 안내로 끝난다',async t=>{
  const b=bench([good,good]);t.after(()=>b.api.forget());
  b.api.open({mode:'create',endpoint});await turn();b.sockets[0].open();b.welcome(b.sockets[0]);b.sockets[0].onclose({code:1012});
  b.api.resume();await turn();b.sockets[1].open();b.sockets[1].receive({type:'error',reason:'server-restarted'});
  assert.equal(b.changes.at(-1).reason,'server-restarted');assert.equal(b.changes.at(-1).status,'ended');
});
test('입장을 기다리는 동안 나가면 늦게 온 답으로 연결하지 않는다',async()=>{
  const b=bench([good]);b.api.open({mode:'create',endpoint});b.api.forget();await turn();assert.equal(b.sockets.length,0);
});
test('입장 요청: 키는 본문에만, 막힘·서버 없음·서버 이유를 구분한다',async()=>{
  let seen;const ask=res=>requestEntry({endpoint,action:'join',code,access,fetcher:async(url,o)=>{seen={url,o};return res();}});
  const reply=(status,body)=>()=>({ok:status===200,status,json:async()=>body});
  assert.deepEqual(await ask(reply(200,good)),good);
  assert.equal(seen.url,'https://game.test/online/enter');assert.equal(JSON.stringify({...seen.o,body:'',signal:0,u:seen.url}).includes(access),false);
  assert.deepEqual(JSON.parse(seen.o.body),{action:'join',wire:WIRE_VERSION,code,access});
  await assert.rejects(ask(()=>{throw TypeError('net');}),e=>e.reason==='blocked');
  await assert.rejects(ask(()=>({ok:false,status:404,json:async()=>{throw Error();}})),e=>e.reason==='no-server');
  await assert.rejects(ask(reply(403,{reason:'invalid-access'})),e=>e.reason==='invalid-access');
});
test('서버 쪽 입장 요청 검사',()=>{
  assert.deepEqual(readEntry(JSON.stringify({action:'create',wire:WIRE_VERSION,access})),{action:'create',code:null,access});
  for(const bad of ['','[]','{','{"action":"x"}','{"action":"create","code":"FACE22FF"}',JSON.stringify({action:'probe',access:'x'.repeat(2000)})])assert.ok(readEntry(bad).reason);
  for(const c of [undefined,'face22ff','FACE22F','FACE22FFF','../FACE0'])assert.equal(readEntry(JSON.stringify({action:'join',wire:WIRE_VERSION,code:c})).reason,'invalid-room');
  assert.equal(codeOfPath(roomPath(code)),code);for(const p of ['/','/online/room/','/online/room/face22ff','/online/room/FACE22FF/x'])assert.equal(codeOfPath(p),null);
  assert.equal(entryStatus('invalid-room'),404);assert.equal(entryStatus('?'),400);
});
function probeBench({pong=30,dropAt=null,open=true,errorOnAuth=null}={}){
  let t=0;const sent=[],links=[];
  const sleep=async ms=>{t+=ms;for(const s of links)s.run?.();await null;};
  const openSocket=url=>{const s={url,readyState:0,queue:[],send(v){const m=JSON.parse(v);sent.push(m);
      if(m.type==='authorize')this.queue.push({at:t,m:errorOnAuth?{type:'error',reason:errorOnAuth}:{type:'authorized'}});
      if(m.type==='where')this.queue.push({at:t,m:{type:'where',place:'NRT'}});
      if(m.type==='ping')this.queue.push({at:t+pong,m:{type:'pong',id:m.id}});},close(){this.readyState=3;},
    run(){if(this.readyState===0&&open){this.readyState=1;this.onopen();}
      if(dropAt!==null&&t>=dropAt&&this.readyState===1&&links[0]===this){this.readyState=3;this.onclose({code:1006});return;}
      if(this.readyState===1)for(const q of this.queue.splice(0))if(q.at<=t)this.onmessage({data:JSON.stringify(q.m)});else this.queue.push(q);}};links.push(s);return s;};
  return {sent,links,opts:{openSocket,now:()=>t,sleep,page,access,entry:async()=>({code,path:'/online/room/'+code,entrance:'ICN'})}};
}
test('연결 시험: 30초 동안 재고 위치와 끊김을 보고하며 키를 결과에 넣지 않는다',async()=>{
  const a=probeBench();const r=await runProbe(a.opts);
  assert.equal(r.ok,true);assert.equal(r.drops,0);assert.ok(r.count>=110&&r.count<=121);assert.equal(r.room,'도쿄 · NRT');assert.equal(r.entrance,'서울(인천) · ICN');
  assert.equal(JSON.stringify(r).includes(access),false);assert.equal(a.sent.at(-1).type,'done');
  const b=probeBench({dropAt:10000}),q=await runProbe(b.opts);assert.equal(q.drops,1);assert.equal(q.ok,true);assert.equal(b.links.length,2);
});
test('연결 시험: 막힌 단계와 잘못된 키를 구분한다',async()=>{
  assert.deepEqual(await runProbe({...probeBench().opts,entry:async()=>{throw Object.assign(Error(),{reason:'blocked'});}}),{ok:false,reason:'blocked',step:'https'});
  assert.equal((await runProbe(probeBench({open:false}).opts)).step,'live');
  assert.equal((await runProbe(probeBench({errorOnAuth:'invalid-access'}).opts)).reason,'invalid-access');
  const s=summarize([10,20,30,400]);assert.equal(s.mean,115);assert.equal(s.slow,400);assert.equal(summarize([]).mean,null);
  assert.equal(placeName('XYZ'),'XYZ');assert.equal(placeName('<b>'),null);
});
