// O0 development-only Node 24 client. Native RFC 6455 WebSocket, loopback only.
import { once } from 'node:events';

export async function connectProbe(url) {
  const addr = new URL(url);
  if (addr.protocol !== 'ws:' || addr.hostname !== '127.0.0.1') throw new Error('Loopback probe only');
  const socket = new WebSocket(addr);
  const messages = [], outbound = [], waits = new Set();
  let ended = false;
  socket.addEventListener('message', event => {
    const row = {at: performance.now(), bytes: Buffer.byteLength(event.data), msg: JSON.parse(event.data)};
    messages.push(row);
    for (const fun of [...waits]) fun(row);
  });
  const opened = once(socket,'open',{signal:AbortSignal.timeout(5000)});
  await opened;
  socket.addEventListener('close', () => { ended = true; for (const wake of [...waits]) wake(null); });
  function wait(predicate, {after=0,timeout=5000}={}) {
    const test = row => row && predicate(row.msg);
    const found = messages.slice(after).find(test);
    if(found) return Promise.resolve(found.msg);
    if(ended) return Promise.reject(new Error('WebSocket closed'));
    return new Promise((resolve,reject)=>{
      const dispose = () => {clearTimeout(timer);waits.delete(onRow);};
      const onRow = row => {
        if (!row || test(row)) {
          dispose();
          if(row) resolve(row.msg); else reject(new Error('WebSocket closed'));
        }
      };
      const timer = setTimeout(()=>{
        dispose();reject(new Error('Timed out: '+String(predicate)+'; last message types: '+messages.slice(-6).map(r=>r.msg.type).join(',')));
      },timeout);
      waits.add(onRow);
    });
  }
  return {
    socket,messages,outbound,wait,
    send(msg){
      const json = JSON.stringify(msg);
      outbound.push({at:performance.now(),type:msg.type,bytes:Buffer.byteLength(json)});
      socket.send(json);
    },
    async barrier(id){
      const after=messages.length;
      this.send({type:'ping',id});
      await wait(msg=>msg.type==='pong'&&msg.id===id,{after});
    },
    async close(){
      if(ended) return;
      const closed = once(socket,'close',{signal:AbortSignal.timeout(5000)});
      socket.close(1000,'probe complete');await closed;
    }
  };
}

export async function joinPair(server,{aiCount=0}={}) {
  const host=await connectProbe(server.url);
  const guest=await connectProbe(server.url);
  try {
    host.send({type:'create',aiCount});
    const w1=await host.wait(msg=>msg.type==='welcome');
    guest.send({type:'join',code:w1.code});
    const w2=await guest.wait(msg=>msg.type==='welcome');
    return {host,guest,w1,w2,room:server.rooms.get(w1.code)};
  } catch(e) {await Promise.all([host.close(),guest.close()]);throw e;}
}
export async function readyPair(a,b) {
  a.send({type:'ready'});b.send({type:'ready'});
  return Promise.all([a,b].map(p=>p.wait(m=>m.type==='stage'&&m.stage==='START_PICK')));
}
