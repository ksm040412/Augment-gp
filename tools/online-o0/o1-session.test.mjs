import test from 'node:test';
import assert from 'node:assert/strict';
import {WIRE_VERSION} from '../../js/online/o1-wire.js';
import {createO1Session,validatedSocketURL} from '../../js/online/o1-session.js';
import {serverFor} from '../../js/online/o1-server.js';

const localPage='http://localhost:9100/online-o1.html';
const securePage='https://pages.example/game/online-o1.html';
const endpoint='wss://ag07.example/';
const access='fake-key',token='fake-seat';
function simulated(page=securePage){
  const sockets=[],records=[],changes=[],clock=[];let t=300;
  const socketFactory=url=>{
    const s={url,wire:[],readyState:0,bufferedAmount:0,
      open(){this.readyState=1;this.onopen();},
      receive(o){this.onmessage({data:JSON.stringify(o)})},
      send(raw){this.wire.push(JSON.parse(raw))},
      close(){this.readyState=3}};
    sockets.push(s);return s;};
  const api=createO1Session({page,socketFactory,now:()=>t,onMessage:m=>records.push(m),
    onConnection:m=>changes.push(m),onClock:(...v)=>clock.push(v)});
  const welcome=(s,p={})=>s.receive({type:'welcome',code:'FACE22FF',token,participantId:'fake-pid',
    mode:'o1',wire:WIRE_VERSION,trackId:'harbor-ring',runId:'R',aiCount:0,carId:'car-2',phase:'LOBBY',inputSeq:-1,...p});
  return {api,sockets,records,changes,welcome,clock,advance(dt){t+=dt}};
}
const drive=()=>({steer:0,throttle:1,brake:0});
test('secure host / explicit loopback endpoint only; no keys or server overrides in the URL',()=>{
  assert.equal(serverFor(localPage+'?check=1&anything=1'),'ws://localhost:9100/');
  assert.equal(serverFor(securePage),'wss://pages.example/');
  assert.equal(validatedSocketURL(endpoint,securePage),endpoint);
  assert.equal(validatedSocketURL('ws://127.0.0.1:9100',localPage),'ws://127.0.0.1:9100/');
  for(const u of ['ws://remote.example','ws://localhost:9100','wss://agent@ag07.example','wss://ag07.example/?x=any','wss://ag07.example/k','wss://ag07.example/#X']){
    assert.throws(()=>validatedSocketURL(u,securePage));
  }
  const {api}=simulated(localPage);
  assert.throws(()=>api.open({mode:'create',endpoint:'ws://localhost:9100',access}),/insecure-key/);
  assert.throws(()=>api.open({mode:'join',endpoint,code:'smaller'}),/invalid-room/);
});
test('two-seat protocol, room/credential separation and monotonic input sequence at the correct barrier',t=>{
  const {api,sockets,records,welcome,clock,advance}=simulated();
  t.after(()=>api.forget());
  api.open({mode:'join',endpoint,access,code:'FACE22FF'});
  const s=sockets[0];s.open();assert.deepEqual(s.wire,[{type:'authorize',token:access}]);
  s.receive({type:'authorized'});assert.deepEqual(s.wire[1],{type:'join',mode:'o1',wire:WIRE_VERSION,code:'FACE22FF'});
  welcome(s);assert.equal(api.state().carId,'car-2');
  assert.equal(JSON.stringify(records).includes(token),false);assert.equal(JSON.stringify(records).includes('fake-pid'),false);
  assert.equal(api.localDeadline(2500,450,300),2350);
  const p=s.wire.at(-1);advance(118);s.receive({type:'pong',id:p.id,serverNow:450});assert.deepEqual(clock,[[300,418,450]]);
  assert.equal(api.localDeadline(2450,450,418),2359); // 91 ms clock-origin offset
  assert.equal(api.ready(),true);assert.equal(api.ready(),false);assert.equal(api.input(drive()),null);
  s.receive({type:'stage',seq:1});assert.equal(api.pick({type:'pick',seq:1,slot:0,revision:0}),true);
  s.receive({type:'applied',phase:'RACING',seq:1});
  assert.equal(api.input(drive()),1);assert.deepEqual(s.wire.at(-1),{type:'input',seq:1,stageSeq:1,...drive()});
  s.receive({type:'stage',seq:2});assert.equal(api.input(drive()),null);assert.equal(api.ready(),false);
  s.receive({type:'applied',phase:'RESUME',seq:2});assert.equal(api.input(drive()),2);
  assert.equal(s.wire.at(-1).stageSeq,2);
});
test('reconnect accepts only the same O1 run/seat; previous socket events and its pending inputs are not replayed',t=>{
  const {api,sockets,records,welcome}=simulated();
  t.after(()=>api.forget());
  api.open({mode:'create',endpoint});let s=sockets[0];s.open();
  assert.deepEqual(s.wire[0],{type:'create',mode:'o1',wire:WIRE_VERSION,aiCount:0});welcome(s);
  s.receive({type:'snapshot',phase:'RACING',seq:1});assert.equal(api.input(drive()),1);
  api.disconnect('offline');assert.equal(api.state().canResume,true);assert.equal(api.input(drive()),null);
  api.resume();const resumed=sockets[1];resumed.open();assert.deepEqual(resumed.wire[0],{type:'resume',mode:'o1',wire:WIRE_VERSION,code:'FACE22FF',token});
  s.receive({type:'result',resultId:'obsolete'});assert.equal(records.some(r=>r.resultId==='obsolete'),false);
  welcome(resumed,{phase:'RACING',inputSeq:7});assert.equal(api.input(drive()),null,'cannot send before new stage boundary known');
  resumed.receive({type:'snapshot',phase:'RACING',seq:2});resumed.receive({type:'selectionState',phase:'RACING',seq:2,owned:['C01','C03'],rolls:2,active:null});
  assert.equal(records.at(-1).rolls,2);assert.equal(api.input(drive()),8);
  assert.deepEqual(resumed.wire.at(-1),{type:'input',seq:8,stageSeq:2,...drive()});
  api.disconnect();api.resume();sockets[2].open();welcome(sockets[2],{carId:'car-1'});
  assert.equal(api.state().connected,false);assert.equal(api.state().canResume,false);
  assert.equal(api.metrics().drops,2);assert.equal(JSON.stringify(api.metrics()).includes(token),false);
});
test('older O0 welcome never unlocks driving; reject backpressured input rather than queuing stale throttle',t=>{
  const {api,sockets,welcome,changes}=simulated();t.after(()=>api.forget());
  api.open({mode:'create',endpoint});sockets[0].open();welcome(sockets[0],{mode:undefined});
  assert.equal(changes.at(-1).reason,'not-o1');assert.equal(api.state().connected,false);
  api.open({mode:'create',endpoint});sockets[1].open();welcome(sockets[1]);
  sockets[1].receive({type:'snapshot',phase:'RACING',seq:1});sockets[1].bufferedAmount=40000;
  assert.equal(api.input(drive()),null);assert.equal(changes.at(-1).reason,'backpressure');
  assert.equal(sockets[1].wire.some(m=>m.type==='input'),false);assert.equal(api.state().canResume,true);
});

test('a late application timer restarts probing; healthy snapshot traffic never trips a lost pong',t=>{
  t.mock.timers.enable({apis:['setInterval']});
  const {api,sockets,welcome,advance,changes,clock}=simulated();t.after(()=>api.forget());
  api.open({mode:'create',endpoint});const s=sockets[0];s.open();welcome(s);
  const old=s.wire.at(-1);
  advance(12000);t.mock.timers.tick(1500);
  assert.equal(api.state().connected,true);
  assert.equal(api.metrics().schedulerGaps,1);
  s.receive({type:'pong',id:old.id,serverNow:123});assert.equal(clock.length,0,'stalled sample is not RTT');
  for(let n=0;n<8;n++){advance(1500);s.receive({type:'snapshot',phase:'RACING',seq:1});t.mock.timers.tick(1500);}
  assert.equal(api.state().connected,true,'ongoing snapshots prove liveness without a pong');
  for(let n=0;n<6;n++){advance(1500);t.mock.timers.tick(1500);}
  assert.equal(api.state().connected,false,'true silence with healthy scheduling still times out');
  assert.equal(changes.at(-1).reason,'heartbeat');assert.equal(api.metrics().lastDisconnect,'heartbeat');
  assert.equal(api.state().canResume,true);
});
