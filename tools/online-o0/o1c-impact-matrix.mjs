// Deterministic O1-c fixture: real two-seat Harbor room and shipped client visual motion.
// Only initial poses are staged (after a real launch); no game code, impulse, damage or
// spin is replaced. Virtual ordered pipes and a 60 Hz presentation clock are not WAN/FPS tests.
import assert from 'node:assert/strict';
import {O0Room} from './room.mjs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
const {createO1Motion}=await import(process.env.O1C_MOTION_MODULE??'../../js/online/o1-motion.js');
import {createSession} from '../../js/sim/session.js';
import {overlapAxes} from '../../js/sim/contact.js';
import {DAMAGE_PARTS,damageLog,damageOf} from '../../js/sim/damage.js';
const T=1000/60, r=n=>Math.round(n*1000)/1000, zero={steer:0,throttle:0,brake:0};
const q=(a,p)=>a.length?[...a].sort((a,b)=>a-b)[Math.ceil(p*a.length)-1]:null;
const report=(v)=>({samples:v.length,meanM:v.length?r(v.reduce((a,b)=>a+b,0)/v.length):null,
  p95M:v.length?r(q(v,.95)):null,maxM:v.length?r(Math.max(...v)):null});
const fast=[[450,55,-.3,0,.75],[482,24,0,0,.2]];
const offCenter=[[450,64,-1,0,.2],[480,16,.45,0,.1]];
function penetration(a,b){
  const box=c=>{const fx=Math.cos(c.heading),fy=Math.sin(c.heading);return {x:c.x,y:c.y,fx,fy,rx:-fy,ry:fx};};
  const axes=overlapAxes(box(a),box(b));return axes?Math.min(...axes.map(k=>k.depth)):0;
}
// Poses: centreline m, speed m/s, lateral m, heading delta radians, signed pedal.
const fixtures={
  rear:{pose:fast},headOn:{pose:[[450,45,-.1,0,.1],[486,45,0,Math.PI,.1]]},
  sideBySide:{pose:[[450,40,-1.6,.12,.1],[451,40,1.4,0,.1]]},
  cornerRam:{pose:[[840,43,0,0,1],[864,23,0,0,.15]]},
  cornerBrake:{pose:[[840,43,0,0,-1],[864,23,0,0,.15]],noContact:true},
  cleanPass:{pose:[[450,50,1.3,0,.1],[465,27,-1.3,0,.1]],noContact:true},
  cleanParallel:{pose:[[450,40,-1.35,0,.2],[451,40,1.35,0,.2]],noContact:true},
  evadePass:{pose:[[450,52,1.3,0,.3],[476,28,-.45,0,.1]],noContact:true,
    control:[[11,0,{steer:.65,throttle:.25}],[21,0,{steer:-.35,throttle:.25}],[29,0,{throttle:.25}]]},
  emergencyBrake:{pose:[[450,40,0,0,.2],[482,37,0,0,.1]],noContact:true,
    control:[[11,1,{brake:1}],[18,0,{brake:1}]]},
  countersteer:{pose:offCenter,counter:true},spinResume:{pose:offCenter,resume:'spin'},
  damageResume:{pose:fast,resume:'damage'},
  preImpactStall:{pose:fast,stall:[600,980]}
};
function msgSize(m){return Buffer.byteLength(JSON.stringify(m));}
function legacyBytes(s){return msgSize({...s,cars:s.cars.map(({impactTick,damage,repair,...row})=>row)});}
function run(name,rtts){
  const cfg=fixtures[name];
  let wall=0,epoch=null,idx=0,nextStep=0,firstHit=null,lastTruth=null,reconnectAt=0,receiveResume=null;
  const room=new O0Room('O1C',{mode:'o1',seed:59,now:()=>wall}),track=room.race.track;
  const links=[0,1].map(i=>({i,rtt:rtts[i],up:[],down:[],uTail:-Infinity,dTail:-Infinity,inSeq:0,packet:0,
    sentBytes:0,legacyBytes:0,recBytes:0,snaps:0,latest:null,metricsBefore:[],markers:new Set(),replayedMarkers:0}));
  const tx=(l,m)=>{
    if(epoch===null)return;
    if(m.type==='snapshot'){
      l.sentBytes+=msgSize(m);l.legacyBytes+=legacyBytes(m);l.snaps++;
      const start=cfg.stall&&epoch+cfg.stall[0],end=cfg.stall&&epoch+cfg.stall[1];
      const stall=end!==undefined&&end!==null&&wall>=start&&wall<end?end+l.rtt/2:0;
      const noise=l.rtt?8*Math.sin(++l.packet*1.36+l.i):0;
      l.dTail=Math.max(l.dTail,wall+Math.max(0,l.rtt/2+noise),stall);
      l.down.push({at:l.dTail,msg:JSON.parse(JSON.stringify(m))});
    }else if(l.resuming)l.recBytes+=msgSize(m);
  };
  for(const l of links){l.seat=room.add(m=>tx(l,m));l.motion=createO1Motion({track,selfId:l.seat.carId,now:()=>wall});}
  const step=()=>room.step(wall);
  const command=(l,c)=>({type:'input',stageSeq:1,seq:++l.inSeq,...zero,...c});
  for(const l of links)room.handle(l.seat,{type:'ready'});
  for(const l of links)room.handle(l.seat,{type:'pick',seq:1,slot:0,revision:0});
  while(!room.snapshot().go){wall+=T;step();}
  for(const l of links)assert.equal(room.handle(l.seat,command(l,{throttle:1})),undefined);
  wall+=T;step();
  for(const [i,[s,v,lateral,turn,p]] of cfg.pose.entries()){
    const l=links[i],e=room.race.byId[l.seat.carId],session=createSession(track,{carId:e.id,start:{s,lateral}});
    session.tick=room.race.tick;session.started=true;session.wallContact=Infinity;
    const c=session.car;c.heading+=turn;c.vx=v*Math.cos(c.heading);c.vy=v*Math.sin(c.heading);e.session=session;
    assert.equal(room.handle(l.seat,command(l,{throttle:Math.max(0,p),brake:Math.max(0,-p)})),undefined);
  }
  wall+=T;step();
  assert.ok(room.race.cars.every(c=>room.race.launchReaction.view(c.id).tick!==null));
  assert.equal(room.race.contact.pairs.size,0,'do not start inside an impact');
  const t0=room.race.tick,limit=180+(3-(t0+180)%3)%3;
  epoch=wall;nextStep=wall+T;
  const digest=createHash('sha256');
  const truth=new Map(),samples=[],minDist={n:Infinity},counters={duplicateDamage:0,duplicateStarts:0};
  let resumed=false,counterAt=null,sideFrames=0,passOrder=false,hitObservation=null;
  let calls=0,frameMs=0;
  const saveTruth=()=>{
    truth.set(room.race.tick,room.race.cars.map(e=>({heading:e.session.car.heading,x:e.session.car.x,y:e.session.car.y,speed:Math.hypot(e.session.car.vx,e.session.car.vy)})));
  };
  for(const l of links){l.motion.pong(wall-l.rtt,wall,wall-l.rtt/2);tx(l,room.snapshot());}
  saveTruth();
  function relative(a,b){
    const c=Math.cos(a.heading),s=Math.sin(a.heading),dx=b.x-a.x,dy=b.y-a.y;
    return {forward:c*dx+s*dy,right:-s*dx+c*dy};
  }
  const getInput=(l,cmd)=>{
    const m=command(l,cmd);
    assert.equal(l.motion.input(m,wall),true,'human control sampled locally');
    l.uTail=Math.max(l.uTail,wall+Math.max(0,l.rtt/2+(l.rtt?6*Math.sin(l.inSeq):0)));
    l.up.push({at:l.uTail,m});
    return m.seq;
  };
  const deliver=()=>{
    for(const l of links){
      while(l.up.length&&l.up[0].at<=wall+1e-7){const {m}=l.up.shift();assert.equal(room.handle(l.seat,m),undefined);}
      while(l.down.length&&l.down[0].at<=wall+1e-7){
        const {msg}=l.down.shift();
        assert.ok(l.motion.snapshot(msg,wall),'valid ordered snapshot');l.latest=msg;
        const row=msg.cars.find(c=>c.id===l.seat.carId);
        if(l.resuming){
          receiveResume??={sourceTick:msg.tick,spin:row.spinning,damage:[...row.damage]};l.resuming=false;
        }
        if(row.impactTick>0&&!l.markers.has(row.impactTick)){
          l.markers.add(row.impactTick);
          // Local duplicate of a received frame is an idempotence test, not a server transmission.
          const before=l.motion.metrics().impactRebases;assert.equal(l.motion.snapshot(msg,wall),false);
          const after=l.motion.metrics().impactRebases;
          assert.equal(after,before,'duplicate packet cannot apply the impact twice');l.replayedMarkers++;
        }
      }
    }
  };
  while(idx<limit){
    wall=Math.min(nextStep,wall+1);
    if(reconnectAt&&wall>=reconnectAt){
      const l=links[0];l.offline=false;l.resuming=true;reconnectAt=0;resumed=true;
      l.dTail=-Infinity;assert.equal(room.reconnect(l.seat.token,m=>tx(l,m)),l.seat);
      l.motion.pong(wall-l.rtt,wall,wall-l.rtt/2);room.synchronize(l.seat);
    }
    deliver();
    if(wall+1e-7<nextStep)continue;
    step();idx++;nextStep=epoch+(idx+1)*T;
    saveTruth();deliver();
    for(const [at,i,control] of cfg.control??[])if(idx===at)getInput(links[i],control);
    const cars=room.race.cars,c0=cars[0].session,c1=cars[1].session;
    minDist.n=Math.min(minDist.n,Math.hypot(c0.car.x-c1.car.x,c0.car.y-c1.car.y));
    if(c0.s>c1.s)passOrder=true;
    const start=room.race.contact.log.find(e=>e.type==='start'&&e.impulse>0);
    if(start){
      firstHit??=start.tick;
      if(!hitObservation){
        hitObservation={normalImpulseMps:r(start.impulse),carIds:[start.a,start.b],
          beforeKmh:truth.get(start.tick-1).map(p=>r(p.speed*3.6)),
          afterKmh:truth.get(start.tick).map(p=>r(p.speed*3.6))};
      }
      if(name==='sideBySide'&&Math.abs(c0.s-c1.s)<5&&Math.abs(c0.car.heading-c1.car.heading)<.2)sideFrames++;
    }
    if(cfg.counter&&!counterAt&&firstHit&&links[0].markers.size){
      const yaw=links[0].latest.cars.find(c=>c.id===links[0].seat.carId).yaw;
      if(Math.abs(yaw)>.05){counterAt={tick:room.race.tick,steer:-Math.sign(yaw)*.55};
        counterAt.seq=getInput(links[0],{steer:counterAt.steer,throttle:.3});}
    }
    if(cfg.resume&&!resumed&&!reconnectAt){
      const a=links[0],entry=cars[0],hit=damageOf(room.race,entry.id).hits>0;
      if(hit&&(cfg.resume!=='spin'||entry.spin.active)){
        a.offline=true;a.prevDisplay=null;a.metricsBefore.push(a.motion.metrics());a.down=[];a.up=[];a.latest=null;
        a.motion.reset();room.detach(a.seat);reconnectAt=wall+100;
      }
    }
    for(const l of links){
      if(l.offline)continue;
      const start=performance.now(),f=l.motion.frame(wall);frameMs+=performance.now()-start;calls++;
      const actual=truth.get(f.tick)?.[l.i];
      if(!f.self||!actual)continue;
      digest.update(JSON.stringify([l.i,f.tick,f.self.x,f.self.y,f.self.heading,f.self.vx,f.self.vy,f.self.yaw]));
      const diff=Math.hypot(f.self.x-actual.x,f.self.y-actual.y);
      const rel=f.others.length?relative(f.self,f.others[0]):null;
      const prev=l.prevDisplay,d=rel&&prev&&prev.tick===room.race.tick-1?
        Math.hypot(rel.forward-prev.forward,rel.right-prev.right):null;
      const seen=f.self.impactTick??0;
      const orderFlip=d!==null&&rel.forward*prev.forward<0;
      const onNotice=d!==null&&seen>0&&seen!==prev.seen;
      const oppositeTruth=rel&&truth.get(room.race.tick)?relative(...(l.i?[...truth.get(room.race.tick)].reverse():truth.get(room.race.tick))):null;
      const relError=rel&&oppositeTruth&&Math.abs(oppositeTruth.forward)<8?
        Math.hypot(rel.forward-oppositeTruth.forward,rel.right-oppositeTruth.right):null;
      l.prevDisplay=rel?{...rel,tick:room.race.tick,seen}:null;
      samples.push({d,onNotice,orderFlip,relError,atNotice:onNotice?{beforeM:r(prev.forward),afterM:r(rel.forward)}:null,side:l.i,t:f.tick,diff,renderTick:room.race.tick,
        seen:f.self.impactTick??0,depth:f.others.length?penetration(f.self,f.others[0]):0,
        simultaneousDiff:Math.hypot(f.self.x-truth.get(room.race.tick)[l.i].x,f.self.y-truth.get(room.race.tick)[l.i].y)});
    }
    if(idx===limit)lastTruth=room.snapshot();
  }
  // Drain messages already on the wire, without synthesizing a later terminal snapshot.
  while(links.some(l=>l.down.length)){wall++;deliver();}
  assert.equal(lastTruth.tick%3,0);
  const log=damageLog(room.race),starts=room.race.contact.log.filter(e=>e.type==='start');
  counters.duplicateStarts=starts.length-new Set(starts.map(e=>[e.a,e.b,e.tick].join(':'))).size;
  counters.duplicateDamage=log.length-new Set(log.map(e=>[e.carId,e.tick,e.source,e.other??''].join(':'))).size;
  assert.deepEqual(counters,{duplicateDamage:0,duplicateStarts:0});
  if(cfg.noContact)assert.equal(starts.length,0,name);else assert.ok(firstHit,name);
  if(name==='sideBySide')assert.ok(sideFrames>=6,'actual parallel running after side contact');
  if(name==='cleanPass'||name==='evadePass')assert.ok(passOrder&&minDist.n<4.5,'actual close change of order');
  if(cfg.counter)assert.ok(counterAt&&links[0].seat.appliedSeq>=counterAt.seq,'post-observation countersteer authority acknowledgment');
  if(cfg.resume){assert.ok(resumed&&receiveResume&&receiveResume.damage.some(x=>x>0));if(cfg.resume==='spin')assert.ok(receiveResume.spin);}
  for(const l of links){
    assert.deepEqual(l.latest.cars,JSON.parse(JSON.stringify(lastTruth.cars)),'latest scheduled frame contains authoritative state for both cars');
    for(const row of l.latest.cars){const entry=room.race.byId[row.id];
      const original=damageOf(room.race,row.id);assert.equal(row.spinning,entry.spin.active);
      assert.deepEqual(row.damage,DAMAGE_PARTS.map(p=>original.parts[p]));
      for(const key of ['x','y','vx','vy','heading','yaw'])assert.ok(Math.abs(row[key]-entry.session.car[key])<=.000501,key);
      assert.equal(log.filter(x=>x.carId===row.id).length,original.hits,'real damage log count');}
    const finalFrame=l.motion.frame(wall);
    for(const p of [finalFrame.self,...finalFrame.others]){const row=l.latest.cars.find(c=>c.id===p.id);
      for(const key of ['damage','spinning','impactTick'])assert.deepEqual(p[key],row[key],key);}
  }
  // Render-only regression: once a real impact is known, avoid deep visible overlap
  // from mixing delayed rival and current self. No threshold on unobservable future impacts.
  assert.ok(samples.every(s=>!s.seen||s.depth<=.10),name+' known-impact render penetration >10cm');
  const sum=(arr)=>arr.reduce((a,b)=>a+b,0);
  const metrics=links.flatMap(l=>[...l.metricsBefore,l.motion.metrics()]);
  const pre=samples.filter(s=>firstHit===null||s.t<firstHit).map(s=>s.diff);
  const post=samples.filter(s=>firstHit!==null&&s.t>=firstHit&&s.t<firstHit+60).map(s=>s.diff);
  // For each view, end of first 6 consecutive rendered ticks after seeing the authoritative
  // impact where same-tick position error <= 25cm. Null = never achieved, not 0 ms.
  function settled(l){
    if(!firstHit)return null;
    let streak=0,last=null;
    for(const s of samples.filter(s=>s.side===l.i&&s.renderTick>=firstHit)){
      if(s.seen>=firstHit&&s.diff<=.25){streak=last===s.renderTick-1?streak+1:1;}else streak=0;
      if(streak===6)return r((s.renderTick-firstHit)*T);
      last=s.renderTick;
    }
    return null;
  }
  return {scene:name,rttMs:rtts,durationMs:r(limit*T),collisionTickFromSetup:firstHit?firstHit-t0:null,
    firstContact:hitObservation,
    authoritativeContactStarts:starts.length,damageHits:log.length,spinStarts:room.race.contact.log.filter(e=>e.type==='spin').length,
    ...counters,pre:report(pre),post1s:report(post),
    wallPost1s:report(samples.filter(s=>firstHit!==null&&s.renderTick>=firstHit&&s.renderTick<firstHit+60).map(s=>s.simultaneousDiff)),
    renderOverlap:{over10cm:samples.filter(s=>s.depth>.10).length,
      over10cmAfterImpactKnown:samples.filter(s=>s.depth>.10&&s.seen>0).length,
      maxBeforeImpactKnownM:r(Math.max(0,...samples.filter(s=>!s.seen).map(s=>s.depth))),
      maxAfterImpactKnownM:r(Math.max(0,...samples.filter(s=>s.seen>0).map(s=>s.depth))),
      maxM:r(Math.max(...samples.map(s=>s.depth))),allViews:samples.length},
    selfPresentationDigest:digest.digest('hex'),
    relativeFrame:{
      maxM:r(Math.max(0,...samples.map(s=>s.d??0))),
      noticeMaxM:r(Math.max(0,...samples.filter(s=>s.onNotice).map(s=>s.d))),
      maxPreM:r(Math.max(0,...samples.filter(s=>!s.seen).map(s=>s.d??0))),
      maxPostM:r(Math.max(0,...samples.filter(s=>s.seen).map(s=>s.d??0))),
      noticeReversals:samples.filter(s=>s.onNotice&&s.orderFlip).map(s=>s.atNotice),
      overallReversals:samples.filter(s=>s.orderFlip).length,
      closeError:report(samples.filter(s=>s.relError!==null).map(s=>s.relError))
    },
    maxReconcileM:r(Math.max(...metrics.map(m=>m.maxCorrectionM))),
    maxImpactReconcileM:r(Math.max(...metrics.map(m=>m.impactMaxCorrectionM??0))),settleMs:links.map(settled),
    forcedResets:sum(metrics.map(m=>m.hardResets)),repeatSnapshotsVerified:sum(links.map(l=>l.replayedMarkers)),
    duplicateImpactRebases:0,finalAuthoritativeCarsMatch:2,
    bytes:{snapshotDeliveryBoth:sum(links.map(l=>l.sentBytes)),sameRowsWithoutO1c:sum(links.map(l=>l.legacyBytes)),
      reconnectOtherFrames:sum(links.map(l=>l.recBytes))},
    ...(cfg.resume?{resume:receiveResume}:{}),...(cfg.counter?{counterAt}:{}),
    ...(name==='sideBySide'?{parallelTicksAfterImpact:sideFrames}:{}),
    ...(cfg.noContact?{minCentreDistanceM:r(minDist.n),passed:passOrder}:{}),
    ...(process.env.O1C_FRAME_COST?{frameCost:{calls,meanUs:r(frameMs*1000/calls)}}:{})};
}
const rows=[];
for(const rtt of [0,50,100,140,170,200,250])for(const name of Object.keys(fixtures))rows.push(run(name,[rtt,rtt]));
for(const pair of [[120,170],[139,119]])for(const name of ['rear','countersteer','spinResume','preImpactStall','cornerRam','cleanPass'])rows.push(run(name,pair));
console.log(JSON.stringify({method:'Manual seeded starting poses after real launch; virtual ordered duplex, +/-8ms snapshot jitter when RTT>0; preImpactStall gates downlink 600..980ms (head of line, not loss); both clients run shipped predictor. Post = first second by displayed tick. Settle = 6 consecutive render ticks within .25m after authoritative impact seen. Final equality = both receivers vs exact same final scheduled tick, damage additionally checked against live simulation; not identical extrapolated pixels. Traffic = JSON bytes, excludes WebSocket/TCP/TLS. Virtual clocks do not measure live Hz/FPS.',rows},null,2));
