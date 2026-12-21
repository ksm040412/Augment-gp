import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { createServer, get } from 'node:https';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { createO0TransportConfig, readO0Env, O0_PROTOCOL } from './config.mjs';
import { startO0Server } from './server.mjs';
import { joinPair, readyPair } from './probe-client.mjs';

const authority='https://configured.test';
const operatorKey='test-only-not-for-hosted-accounts';
test('default loopback, explicit secure host configuration and PORT precedence',()=>{
  assert.equal(readO0Env({}).port,'8787');
  assert.equal(readO0Env({PORT:'9012',O0_PORT:'8123'}).port,'9012');
  assert.equal(readO0Env({O0_PORT:'8123'}).port,'8123');
  assert.throws(()=>readO0Env({PORT:'70000'}),/Invalid PORT/);
  assert.throws(()=>readO0Env({O0_BIND_HOST:'0.0.0.0'}),/PUBLIC_ORIGIN/);
  assert.throws(()=>readO0Env({O0_PUBLIC_ORIGIN:'http://configured.test',O0_ACCESS_TOKEN:operatorKey}),/HTTPS/);
  assert.throws(()=>readO0Env({O0_PUBLIC_ORIGIN:authority}),/ACCESS_TOKEN/);
  const policy=createO0TransportConfig({publicOrigin:authority,accessToken:operatorKey,
    allowedOrigins:['https://approved-page.test/']});
  assert.equal(policy.mode,'external');
  assert.equal(policy.acceptsOrigin('https://approved-page.test',8080),true);
  assert.equal(policy.acceptsOrigin('https://unlisted-page.test',8080),false);
  assert.equal(policy.verifyAccess(operatorKey),true);
  assert.equal(policy.verifyAccess(operatorKey+'x'),false);
});

test('local health and joined-room telemetry report active ticks, snapshots, bytes and socket closure',async t=>{
  const s=await startO0Server({seed:19,aiCount:6});
  t.after(()=>s.close());
  const h=await fetch(s.url.replace('ws:','http:')+'/healthz');
  assert.equal(h.status,200);assert.deepEqual(await h.json(),{status:'ok',mode:'local',protocol:O0_PROTOCOL});
  const {host,guest,room}=await joinPair(s,{aiCount:6});
  t.after(()=>Promise.all([host.close(),guest.close()]));
  const stages=await readyPair(host,guest);
  host.send({type:'pick',seq:stages[0].seq,revision:stages[0].revision,slot:0});
  guest.send({type:'pick',seq:stages[1].seq,revision:stages[1].revision,slot:0});
  const report=await host.wait(m=>m.type==='telemetry'&&m.total.physicsTicks>5&&m.total.snapshots>0,{timeout:7000});
  assert.equal(report.runId,room.runId);assert.equal(report.phase,'RACING');
  assert.equal(report.targets.physicsHz,60);assert.equal(report.targets.snapshotHz,20);
  assert.ok(report.total.physicsHz>0&&report.total.snapshotHz>0&&report.total.raceMs>0);
  assert.ok(report.traffic.inBytes>0&&report.traffic.outBytes>0);
  await guest.close();
  const drop=await host.wait(m=>m.type==='telemetry'&&m.disconnects.count===1,{timeout:7000});
  assert.equal(drop.disconnects.recentAtMs.length,1);
});

function socketClient(url,opts){
  const ws=new WebSocket(url,opts),messages=[];
  ws.on('message',data=>messages.push(JSON.parse(data)));
  return {ws,messages,send:m=>ws.send(JSON.stringify(m)),wait:async(predicate)=>{
    for(let i=0;i<100;i++){
      const found=messages.find(predicate);if(found)return found;
      await delay(10);
    }
    assert.fail('expected WebSocket response was not received');
  }};
}

test('trusted loopback TLS edge forwards real WSS, enforces the exact host/origin and operator key',async t=>{
  // Detached test key/cert, trusted ONLY by these test clients; no system trust changes.
  const dir=await mkdtemp(join(tmpdir(),'ag07-o0-tls-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const keyPath=join(dir,'key.pem'),certPath=join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',keyPath,'-out',certPath],{stdio:'ignore'});
  const [key,cert]=await Promise.all([readFile(keyPath),readFile(certPath)]);
  let upstreamPort, edgeHost;
  const edgeSockets=new Set();
  const pass=(req,extra)=>{
    const headers={...req.headers,'x-forwarded-proto':'https',...extra};
    return request({hostname:'127.0.0.1',port:upstreamPort,method:req.method,path:req.url,headers});
  };
  const edge=createServer({key,cert},(req,res)=>{
    const f=pass(req,{});
    f.on('response',r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});
    f.on('error',()=>res.writeHead(502).end());f.end();
  });
  edge.on('connection',socket=>{edgeSockets.add(socket);socket.on('close',()=>edgeSockets.delete(socket));});
  edge.on('upgrade',(req,client,data)=>{
    const f=pass(req,{});
    f.on('upgrade',(up,server,head)=>{
      client.write('HTTP/1.1 101 Switching Protocols\r\n'+up.rawHeaders.map((v,i,a)=>i%2?'':v+': '+a[i+1]+'\r\n').join('')+'\r\n');
      if(head.length)client.write(head);
      if(data.length)server.write(data);
      client.pipe(server);server.pipe(client);
      client.on('close',()=>server.destroy());server.on('close',()=>client.destroy());
      client.on('error',()=>server.destroy());server.on('error',()=>client.destroy());
    });
    f.on('response',up=>{up.resume();client.end('HTTP/1.1 '+up.statusCode+' Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');});
    f.on('error',()=>client.destroy());f.end();
  });
  edge.listen(0,'127.0.0.1');await once(edge,'listening');
  edgeHost='127.0.0.1:'+edge.address().port;
  const wsUrl='wss://'+edgeHost, publicOrigin='https://'+edgeHost;
  const s=await startO0Server({publicOrigin,accessToken:operatorKey,allowedOrigins:['https://approved-page.test']});
  upstreamPort=Number(new URL(s.url).port);
  t.after(async()=>{for(const peer of edgeSockets)peer.destroy();await new Promise(resolve=>edge.close(resolve));await s.close();});
  const health=origin=>new Promise((resolve,reject)=>{
    get(publicOrigin+'/healthz',{ca:cert,headers:{origin}},r=>{let text='';r.setEncoding('utf8');r.on('data',c=>text+=c);r.on('end',()=>resolve({r,text}));}).on('error',reject);
  });
  const ok=await health('https://approved-page.test');
  assert.equal(ok.r.statusCode,200);assert.equal(ok.r.headers['access-control-allow-origin'],'https://approved-page.test');
  assert.deepEqual(JSON.parse(ok.text),{status:'ok',mode:'external',protocol:O0_PROTOCOL});
  assert.equal((await health('https://unlisted-page.test')).r.headers['access-control-allow-origin'],undefined);

  const connect=(origin)=>socketClient(wsUrl,{ca:cert,origin});
  const unlisted=connect('https://unlisted-page.test');
  await assert.rejects(once(unlisted.ws,'open'),/403/);
  const wrongHost=socketClient(wsUrl,{ca:cert,origin:publicOrigin,headers:{Host:'unlisted.test'}});
  await assert.rejects(once(wrongHost.ws,'open'),/403/);
  const plain=socketClient(s.url,{origin:publicOrigin,headers:{Host:edgeHost}});
  await assert.rejects(once(plain.ws,'open'),/403/);

  const noKey=connect(publicOrigin);await once(noKey.ws,'open');
  noKey.send({type:'ping',id:1});
  await noKey.wait(m=>m.reason==='authorization-required');
  assert.equal(noKey.messages.some(m=>m.type==='pong'),false);

  const client=connect('https://approved-page.test');await once(client.ws,'open');
  client.send({type:'authorize',token:operatorKey});
  await client.wait(m=>m.type==='authorized');
  client.send({type:'ping',id:8});assert.equal((await client.wait(m=>m.type==='pong')).id,8);
  client.send({type:'create',aiCount:6});
  const welcome=await client.wait(m=>m.type==='welcome');
  assert.notEqual(welcome.token,operatorKey);assert.ok(welcome.code);assert.equal(s.rooms.size,1);
  assert.equal(JSON.stringify(client.messages).includes(operatorKey),false);
  client.ws.close();
});
