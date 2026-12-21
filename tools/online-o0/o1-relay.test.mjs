import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startO0Server} from './server.mjs';
import {connectProbe} from './probe-client.mjs';
import {startO1OrderRelay} from './o1-order-relay.mjs';

test('ordered loopback delay preserves message order, measures bytes, and rejects remote targets',async()=>{
  await assert.rejects(startO1OrderRelay('ws://example.test/'),/loopback/);
  const server=await startO0Server();
  let relay,probe;
  try{
    relay=await startO1OrderRelay(server.url,{rtt:100,jitter:10});
    const health=await fetch(relay.url+'/healthz');assert.equal(health.status,200);
    probe=await connectProbe(relay.url.replace('http:','ws:'));
    const start=performance.now();
    for(let id=0;id<8;id++)probe.send({type:'ping',id});
    await probe.wait(m=>m.type==='pong'&&m.id===7);
    assert.ok(performance.now()-start>=70);
    assert.deepEqual(probe.messages.map(r=>r.msg).filter(m=>m.type==='pong').map(m=>m.id),[0,1,2,3,4,5,6,7]);
    assert.ok(relay.bytes.clientToServer>0&&relay.bytes.serverToClient>0);
  }finally{await probe?.close();await relay?.close();await server.close();}
});
