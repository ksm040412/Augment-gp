// Real UI E2E: two separate Chromium processes, real loopback WebSockets, trusted keyboard and
// multi-touch input. No scripted drivers, local simulation monkey patches, or authority writes.
// A bounded in-order downlink hold is used once to prove prediction, not to estimate WAN quality.
import {createFrameReader} from './o1-frames.mjs';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {createRequire} from 'node:module';
import WebSocket,{WebSocketServer} from 'ws';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const capture=process.env.AGP_O1_CAPTURES,record=!!capture&&process.env.AGP_O1_SCREENCAST==='1';
const state=page=>page.evaluate(()=>window.__agpO1?.snapshot());
const until=async(pred,label,ms=20000)=>{
  const end=performance.now()+ms;
  while(performance.now()<end){const value=await pred();if(value)return value;await sleep(20);}
  throw Error('Timed out: '+label);
};
const car=(msg,id)=>msg?.cars?.find(c=>c.id===id);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const forward=c=>c.vx*Math.cos(c.heading)+c.vy*Math.sin(c.heading);
async function gatedProxy(upstream){
  const fixed=new URL(upstream);assert.equal(fixed.protocol,'ws:');assert.equal(fixed.hostname,'127.0.0.1');
  const httpOrigin=upstream.replace('ws:','http:');
  const h=http.createServer((req,res)=>{
    const f=http.request({host:'127.0.0.1',port:fixed.port,path:req.url,method:req.method,
      headers:req.method==='POST'?{origin:httpOrigin,'content-length':req.headers['content-length']}:{}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});req.pipe(f);
    f.on('error',()=>res.writeHead(502).end());
  });
  const w=new WebSocketServer({server:h});const connections=new Set();
  let holding=false,armed=false,queued=[];
  const health={opens:0,closes:0,tick:null,lastFrameAt:null,errors:0,holdOverflow:false};
  function deliver(socket,data){if(socket.readyState===WebSocket.OPEN)socket.send(data,{binary:data[0]!==123});}
  w.on('connection',(back,req)=>{
    health.opens++;
    const front=new WebSocket(new URL(req.url,upstream),{origin:new URL(httpOrigin).origin});
    connections.add(back);connections.add(front);const pending=[],read=createFrameReader();
    back.on('message',data=>{
      if(armed){const m=JSON.parse(data);if(m.type==='input'&&m.throttle>0){holding=true;armed=false;}}
      if(front.readyState===WebSocket.CONNECTING)pending.push(data);else deliver(front,data);
    });
    front.on('open',()=>{for(const data of pending)deliver(front,data)});
    front.on('message',data=>{
      const m=read(data);if(m.type==='snapshot'){health.tick=m.tick;health.lastFrameAt=performance.now();}
      if(holding&&queued.length>=160){
        // Do not throw in a ws callback and bypass diagnostics on stalled Chromium.
        health.holdOverflow=true;holding=false;for(const [s,d] of queued)deliver(s,d);queued=[];
      }
      if(holding)queued.push([back,data]);
      else deliver(back,data);
    });
    back.on('error',()=>{health.errors++;front.terminate()});front.on('error',()=>{health.errors++;back.terminate()});
    back.on('close',()=>{health.closes++;connections.delete(back);if(front.readyState<=1)front.close()});
    front.on('close',()=>{connections.delete(front);if(back.readyState<=1)back.close()});
  });
  h.listen(0,'127.0.0.1');await once(h,'listening');
  return {url:'http://127.0.0.1:'+h.address().port,health,queuedCount(){return queued.length},arm(){armed=true},
    release(){holding=false;armed=false;const n=queued.length;for(const [s,d] of queued)deliver(s,d);queued=[];return n;},
    drop(){for(const p of connections)p.terminate();},
    async close(){for(const p of connections)p.terminate();await new Promise(r=>w.close(r));h.closeAllConnections();await new Promise(r=>h.close(r));}};
}
async function recordFrames(cdp,where){
  await mkdir(where,{recursive:true});let enabled=false;const frames=[],writes=[];
  cdp.on('Page.screencastFrame',async m=>{
    const stamp=performance.now();await cdp.send('Page.screencastFrameAck',{sessionId:m.sessionId}).catch(()=>{});
    if(!enabled||frames.length>300||stamp-(frames.at(-1)?.timeMs??-Infinity)<70)return;
    const name=String(frames.length).padStart(4,'0')+'.jpg';
    frames.push({timeMs:stamp,name});writes.push(writeFile(join(where,name),Buffer.from(m.data,'base64')));
  });
  return {async start(){enabled=true;await cdp.send('Page.startScreencast',{format:'jpeg',quality:72,maxWidth:960,maxHeight:540})},
    async stop(){enabled=false;await cdp.send('Page.stopScreencast').catch(()=>{});await Promise.all(writes);await writeFile(join(where,'frames.json'),JSON.stringify(frames));return frames.length;}};
}

const server=await startO0Server({seed:73}),proxy=await gatedProxy(server.url),guestProxy=await gatedProxy(server.url),browsers=[],devices=[],errors=[],logs=[],marks={};
const note=msg=>{logs.push(msg);console.log('O1 '+msg)};
const renderSample=s=>({frames:s.view.frames,at:s.lastFrameAt,tick:s.tick});
const softwareRun=(a,b)=>{const ms=b.at-a.at;return {frames:b.frames-a.frames,ms:Math.round(ms),
  renderedHz:ms>0?+((b.frames-a.frames)*1000/ms).toFixed(2):null,receivedTickDelta:b.tick-a.tick};};
try{
 for(const [i,viewport] of [{width:844,height:390},{width:667,height:320}].entries()){
  const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});browsers.push(browser);
  const ctx=await browser.newContext({viewport,hasTouch:i===1,deviceScaleFactor:1});
  const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page),wire={snap:null,welcomes:[],rows:new Map(),switches:[]};
  page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)});
  page.on('websocket',ws=>{
    const read=createFrameReader();ws.on('framereceived',f=>{
      const m=read(f.payload);
      if(m.type==='welcome')wire.welcomes.push({runId:m.runId,carId:m.carId,participantId:m.participantId});
      if(m.type==='snapshot'){wire.snap=m;wire.rows.set(m.tick,m);if(wire.rows.size>750)wire.rows.delete(wire.rows.keys().next().value)}
    });
    ws.on('framesent',f=>{const m=JSON.parse(f.payload);if(m.type==='input'){wire.switches.push({seq:m.seq,steer:m.steer,throttle:m.throttle,brake:m.brake});if(wire.switches.length>2000)wire.switches.shift()}});
  });
  await page.addInitScript(()=>{window.__o1Trusted=[];for(const name of ['keydown','pointerdown'])addEventListener(name,e=>{
    if(e.isTrusted)window.__o1Trusted.push({name,key:e.key,pointerType:e.pointerType,control:e.target?.closest?.('[data-control]')?.dataset.control});
  },true)});
  devices.push({page,ctx,cdp,wire,proxy:i===0?proxy:guestProxy,record:record?await recordFrames(cdp,join(capture,'device'+i)):null});
 }
 const [host,guest]=devices,[a,b]=devices.map(d=>d.page);
 await Promise.all([a.goto(proxy.url+'/online-o1.html?lab=1&check=1'),b.goto(guestProxy.url+'/online-o1.html?lab=1&check=1')]);
 await a.locator('#o1-create').click();
 const code=await until(async()=>{const t=await a.locator('#o1-room-code').innerText();return /[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}/.exec(t)?.[0].replace('-','')},'create room');
 await b.locator('#o1-code').fill(code);await b.locator('#o1-join').tap();
 await until(()=>guest.wire.welcomes.length,'guest admitted');
 const wa=host.wire.welcomes[0],wb=guest.wire.welcomes[0];assert.equal(wa.runId,wb.runId);assert.notEqual(wa.carId,wb.carId);assert.notEqual(wa.participantId,wb.participantId);
 note('two independent seats admitted; ready and choose via real UI');
 await Promise.all([a.locator('#o1-ready').click(),b.locator('#o1-ready').tap()]);
 await Promise.all([a.locator('#o1-select button[data-slot="0"]').click(),b.locator('#o1-select button[data-slot="1"]').tap()]);
 await until(()=>host.wire.snap?.go&&guest.wire.snap?.go,'real starting lights reached GO',35000);
 const h0=car(host.wire.snap,wa.carId),g0=car(guest.wire.snap,wb.carId);
 assert.equal(h0.speed,0);assert.equal(g0.speed,0);
 assert.equal((await state(a)).owned.length,1);assert.equal((await state(b)).owned.length,1);
 await until(async()=>!!(await state(a))?.frame?.self&&!!(await state(b))?.frame?.self,'actual render loop initialized',45000);
 for(const p of [a,b])assert.equal(await p.locator('#o1-stage').getAttribute('data-rendered'),'ag07');
 const renderStart=await Promise.all([a,b].map(async p=>renderSample(await state(p))));
 note('GO observed on both; live AG07 stages rendered');
 // Buffer only host downlink, never its inputs. The car must move in the displayed
 // predicted frame while its last authoritative pose is still exactly the grid pose.
 await until(async()=>{const x=await state(a);return x.authority?.go&&x.frame?.self&&!x.frame.self.launched},'client processed original GO before pressing gas');
 // Install an in-page observer BEFORE keyboard dispatch. A slow compositor
 // can delay the CDP command response past the first qualifying rendered frame.
 await a.evaluate(({x,y})=>{window.addEventListener('keydown',function onKey(e){
   if(!e.isTrusted||e.code!=='ArrowUp')return;
   window.removeEventListener('keydown',onKey,true);
   const start=performance.now(),observe=()=>{
     const s=window.__agpO1.snapshot(),p=s.frame?.self,ref=s.authority?.cars.find(c=>c.id===s.carId);
     if(!ref||!p||performance.now()-start>4400)return;
     const moved=Math.hypot(p.x-x,p.y-y);
     if(s.input.throttle&&s.lastSeq>s.ack&&moved>.002&&Math.hypot(ref.x-x,ref.y-y)<.001){
       window.__o1PredictedM=moved;return;
     }
     requestAnimationFrame(observe);
   };requestAnimationFrame(observe);
 },true)}, {x:h0.x,y:h0.y});
 proxy.arm();
 try{
   await a.keyboard.down('ArrowUp');
   // This is a bounded diagnostic hold, NOT an input latency or FPS pass threshold.
   const m=await until(()=>a.evaluate(()=>window.__o1PredictedM),'rendered prediction before authoritative input ACK',4500);
   marks.predictedBeforeAuthorityM=+m.toFixed(4);
   await until(()=>proxy.queuedCount()>0,'one real authority frame held by test relay',1000);
 }finally{marks.heldDownlinkMessages=proxy.release()}
 assert.equal(proxy.health.holdOverflow,false,'rendered prediction did not arrive within the bounded relay hold');
 assert.ok(marks.heldDownlinkMessages>0);
 note('prediction observed before any authoritative movement');
 await until(()=>car(host.wire.snap,wa.carId)?.speed>3,'host accelerates');
 assert.ok(dist(car(host.wire.snap,wb.carId),g0)<.02,'other seat remains parked without input');
 await a.keyboard.down('ArrowRight');
 await until(()=>host.wire.switches.some(x=>x.steer>0&&x.throttle>0),'host sends keyboard steer and gas');
 await until(()=>car(host.wire.snap,wa.carId).steer>.03,'server applies steering');
 await a.keyboard.up('ArrowRight');note('host keyboard: acceleration and steering confirmed by authority');
 // Change camera before collecting the two live views; click does not edit sim state.
 await b.locator('#o1-camera').tap();
 await until(async()=>await b.locator('#o1-stage').getAttribute('data-view')==='tcam','guest T-Cam');
 const center=async control=>{const p=await b.locator('[data-control="'+control+'"]').boundingBox();assert.ok(p);return {x:p.x+p.width/2,y:p.y+p.height/2}};
 const gas={...await center('throttle'),id:21},left={...await center('left'),id:22},brake={...await center('brake'),id:23};
 const touch=(type,touchPoints=[])=>guest.cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 note('guest T-Cam and touch targets ready');
 if(record)await Promise.all(devices.map(d=>d.record.start()));
 await touch('touchStart',[gas]);
 // Brake on the grid straight *before* the steering exercise. DOM/compositor
 // latency in software WebGL can otherwise leave the car stopped against a wall.
 const clean=c=>c?.launched&&c.surface==='asphalt'&&!c.spinning&&Math.abs(c.steer)<.02;
 // 입력 확인 번호(ack)와 후진 대기(reverseHold)는 자기 차에만 실려 오므로 같은 틱의 상대 본인 화면에서 읽는다.
 const ackAt=tick=>car(guest.wire.rows.get(tick),wb.carId)?.ack;
 const approach=await until(()=>{const c=car(host.wire.snap,wb.carId);return clean(c)&&Number.isInteger(ackAt(host.wire.snap.tick))&&c.input.throttle>0&&
   !c.input.brake&&forward(c)>=8&&{tick:host.wire.snap.tick,seq:ackAt(host.wire.snap.tick)};},'guest reaches 8 m/s forward under its own throttle');
 // A second physical finger presses the brake without a scheduler-dependent
 // coast interval. The game's normal simultaneous-pedal rule prioritizes brake.
 await touch('touchStart',[gas,brake]);
 const brakeSeq=(await until(()=>guest.wire.switches.find(x=>x.seq>approach.seq&&x.brake>0),'guest brake input sequence sent')).seq;
 const rows=()=>[...host.wire.rows.values()].filter(s=>guest.wire.rows.has(s.tick)).map(s=>{const own=car(guest.wire.rows.get(s.tick),wb.carId);
   return {tick:s.tick,c:{...car(s,wb.carId),ack:own.ack,reverseHold:own.reverseHold}};});
 const underBrake=row=>row.c.ack===brakeSeq&&row.c.input.brake>0;
 const braking=await until(()=>{
   const history=rows(),i=history.findIndex(underBrake);
   if(i<1)return false;
   const pre=history[i-1],applied=history[i];
   assert.ok(pre.tick>=approach.tick&&pre.c.ack===approach.seq&&pre.c.input.throttle>0&&!pre.c.input.brake&&
     clean(pre.c)&&forward(pre.c)>=8,'not a service-brake trial: no forward speed immediately before brake ACK');
   const cleanFromPre=r=>clean(r.c)&&r.c.recoveries===pre.c.recoveries&&r.c.contacts===pre.c.contacts;
   assert.ok(applied.tick-pre.tick===3&&cleanFromPre(applied)&&forward(applied.c)>1,'invalid first acknowledged brake frame');
   for(let j=i+1;j<history.length;j++){
     const r=history[j];
     assert.ok(r.tick-history[j-1].tick===3&&underBrake(r)&&cleanFromPre(r)&&forward(r.c)>1,
       'brake evidence interrupted before positive-speed deceleration');
     if(forward(r.c)<=forward(applied.c)-1&&forward(r.c)<=forward(pre.c)-1)
       return {seq:brakeSeq,preTick:pre.tick,ackTick:applied.tick,afterTick:r.tick,
         preMps:+forward(pre.c).toFixed(3),ackMps:+forward(applied.c).toFixed(3),afterMps:+forward(r.c).toFixed(3)};
   }
   return false;
 },'host sees forward speed decrease after guest brake ACK, while still moving forward');
 marks.guestServiceBrake=braking;
 // Separate observation: legal reverse requires a stopped sample, positive
 // reverseHold and then actual negative signed speed. Never counts as braking.
 const reverse=await until(()=>{
   const h=rows().filter(r=>r.tick>braking.afterTick&&underBrake(r));
   const stopped=h.find(r=>Math.abs(forward(r.c))<.05&&r.c.reverseHold>0);
   const back=stopped&&h.find(r=>r.tick>stopped.tick&&forward(r.c)<-.5&&r.c.reverseHold>=.5&&
     r.c.contacts===stopped.c.contacts&&r.c.recoveries===stopped.c.recoveries);
   return back&&{stopTick:stopped.tick,reverseTick:back.tick,reverseMps:+forward(back.c).toFixed(3)};
 },'separate check: held service brake permits reverse only after standstill');
 marks.guestReverse=reverse;note('positive-speed service braking and subsequent legal reverse independently verified');

 await touch('touchEnd');
 await touch('touchStart',[gas]);
 await until(()=>forward(car(host.wire.snap,wb.carId))>3,'guest drives forward again');
 await touch('touchStart',[gas,left]);
 await until(()=>guest.wire.switches.some(x=>x.steer<0&&x.throttle>0),'guest trusted multi-touch steer plus gas');
 await until(()=>car(host.wire.snap,wb.carId).steer<-.03,'guest left steering visible on host authority');
 note('guest simultaneous steering and gas confirmed by host');
 await touch('touchEnd',[left]); // CDP releases the listed finger; keep gas held.
 await until(()=>guest.wire.switches.at(-1)?.throttle>0&&guest.wire.switches.at(-1).steer===0,'release turn without releasing gas');
 await touch('touchEnd');await a.keyboard.up('ArrowUp');
 await a.keyboard.down('ArrowDown');await until(()=>host.wire.switches.at(-1)?.brake>0,'host brake sent');await a.keyboard.up('ArrowDown');
 if(record){await sleep(450);marks.recordedFrames=await Promise.all(devices.map(d=>d.record.stop()));}
 const common=[...host.wire.rows.keys()].reverse().find(t=>t>0&&guest.wire.rows.has(t)&&car(host.wire.rows.get(t),wb.carId).launched);
 assert.ok(common,'two peers received same moving server tick');
 assert.deepEqual(host.wire.rows.get(common).cars.map(x=>[x.id,x.x,x.y,x.heading]),guest.wire.rows.get(common).cars.map(x=>[x.id,x.x,x.y,x.heading]));
 const sA=await state(a),sB=await state(b);assert.equal(sA.frame.self.id,wa.carId);assert.equal(sB.frame.self.id,wb.carId);
 assert.ok(sA.frame.others.some(c=>c.id===wb.carId));assert.ok(sB.frame.others.some(c=>c.id===wa.carId));
 marks.softwareRender=[sA,sB].map((s,i)=>softwareRun(renderStart[i],renderSample(s)));
 const touches=await b.evaluate(()=>window.__o1Trusted);assert.ok(touches.some(e=>e.pointerType==='touch'&&e.control==='left'));assert.ok(touches.some(e=>e.control==='brake'));
 assert.ok(await a.evaluate(()=>window.__o1Trusted.some(e=>e.key==='ArrowUp')));
 marks.sameTick=common;marks.hostAdvanceM=+dist(car(host.wire.snap,wa.carId),h0).toFixed(2);marks.guestAdvanceM=+dist(car(guest.wire.snap,wb.carId),g0).toFixed(2);
 assert.ok(marks.hostAdvanceM>1&&marks.guestAdvanceM>1);
 note('trusted distinct keyboard/multitouch, prediction before server echo, authoritative two-car frame and brakes verified');
 // Simulate a real WebSocket drop via browser networking (not manual mutation of seats).
 guestProxy.drop();await until(async()=>!(await state(b)).connected,'guest notices disconnection',13000);
 // 버튼을 누르지 않아도 유예 안에서 같은 차로 돌아와야 한다.
 await until(()=>guest.wire.welcomes.length>=2,'same-seat reconnect',12000);
 const revived=guest.wire.welcomes.at(-1);assert.deepEqual(revived,wb);
 await until(async()=>{const x=await state(b);return x.connected&&x.owned?.length===1&&x.frame?.self?.id===wb.carId},'guest selection/scene restored');
 assert.equal(server.rooms.get(code).receipts.length,2);
 for(const p of [a,b])assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 if(capture){
  await mkdir(capture,{recursive:true});const manifest=[];
  // Post-test WebGL framebuffer readback only, not a screenshot of DOM HUD and not
  // an FPS sample. Taking it after rejoin cannot affect the input or authority tests.
  await Promise.all(devices.map(async(d,i)=>{
    const result=await d.page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const c=document.querySelector('#o1-canvas'),img=document.createElement('canvas');img.width=c.width;img.height=c.height;
      img.getContext('2d').drawImage(c,0,0);const s=window.__agpO1.snapshot();
      resolve({jpeg:img.toDataURL('image/jpeg',.89),view:s.view.view,tick:s.view.tick,carId:s.carId,speedKmh:s.view.self.speed*3.6});
    })));
    const {jpeg,...facts}=result,name='race-3d-'+i+'-'+facts.view+'.jpg';
    await writeFile(join(capture,name),Buffer.from(jpeg.split(',')[1],'base64'));manifest[i]={...facts,name};
  }));
  await writeFile(join(capture,'race-3d.json'),JSON.stringify(manifest,null,2));
 }
 console.log('PASS O1 real browser-native UI (automated, not two human drivers): '+JSON.stringify(marks));
}catch(error){
 console.error('FAIL',error.message);
 // Independent paths: Node relay receives authority even if SwiftShader or
 // the renderer's main thread stalls. Never treat a healthy wire as a UI pass.
 await Promise.all(devices.map(async d=>{
   const mark=()=>({at:performance.now(),...d.proxy.health,browserTick:d.wire.snap?.tick??null});
   const sample=async()=>{let timer;try{return await Promise.race([state(d.page).catch(()=>null),
     new Promise(r=>{timer=setTimeout(()=>r(null),1200)})]);}finally{clearTimeout(timer)}};
   const before=mark(),ui1=await sample();await sleep(500);const ui=await sample(),after=mark();
   const live=after.tick!==null&&after.tick>before.tick&&after.at-after.lastFrameAt<750;
   const diagnostics=!after.opens?'not connected':after.opens===after.closes?'disconnected':
     live&&(!ui||ui.view?.frames===ui1?.view?.frames)?'authority advancing / UI frames stalled or unresponsive':
     live?'authority advancing / check client or assertion':'no observed tick progress / inspect phase and transport';
   console.error(JSON.stringify({diagnostics,phase:d.wire.snap?.phase,relayTicks:[before.tick,after.tick],
     receivedTicks:[before.browserTick,after.browserTick],relayOpens:after.opens,relayCloses:after.closes,
     relayErrors:after.errors,holdOverflow:after.holdOverflow,frames:[ui1?.view?.frames??null,ui?.view?.frames??null],connected:ui?.connected,
     rendered:!!ui?.frame?.self,inputSeq:ui?.lastSeq,lastAck:ui?.ack,errors}));
 }));
 throw error;
}finally{
 await Promise.allSettled(browsers.map(x=>x.close()));proxy.release();await Promise.all([proxy.close(),guestProxy.close()]);await server.close();
}
