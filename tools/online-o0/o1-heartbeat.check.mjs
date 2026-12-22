// Optional real-wall check (~10s). Native WS network heartbeat only. The app
// watchdog's virtual-time tests live in o1-session.test.mjs.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import WebSocket from 'ws';
import {startO0Server} from './server.mjs';
import {connectProbe} from './probe-client.mjs';
const s=await startO0Server({manual:true});let host,guest;
try{
  host=await connectProbe(s.url);host.send({type:'create',mode:'o1'});
  const seat=await host.wait(m=>m.type==='welcome');
  guest=new WebSocket(s.url,{autoPong:false});await once(guest,'open',{signal:AbortSignal.timeout(5000)});
  guest.send(JSON.stringify({type:'join',mode:'o1',code:seat.code}));
  await host.wait(m=>m.type==='snapshot'&&m.seats?.length===2);
  const closed=once(guest,'close',{signal:AbortSignal.timeout(15000)});
  host.send({type:'ready'});guest.send(JSON.stringify({type:'ready'}));await host.wait(m=>m.type==='stage');
  const [code]=await closed;assert.equal(code,1006);
  const after=host.messages.length;host.send({type:'telemetry'});
  const d=(await host.wait(m=>m.type==='telemetry',{after})).disconnects;
  assert.equal(d.count,1);assert.equal(d.lastCloseReason,'native-heartbeat');
  console.log('PASS loopback: missing native pong causes 1006 / native-heartbeat; healthy peer receives telemetry');
}finally{guest?.terminate();await host?.close();await s.close();}
