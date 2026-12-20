// Engineering fixture only: the game has no 7 km straight. Two rolling starts on
// an analytic straight portion of a real buildTrack/course object. All subsequent
// motion, contacts, acceleration and wake state go through the 60 Hz race step.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { buildTrack, project, deltaS } from '../js/sim/track.js';
import { createRace, stepRace } from '../js/sim/race.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { CONTACT } from '../js/sim/contact.js';
import { DEFAULT_CAR, DT } from '../js/sim/params.js';
import { forwardSpeed } from '../js/sim/car.js';
import { prepareSlipstream } from '../js/sim/slipstream.js';

const rates=[0,.10,.15,.20], follower='car-0', leader='car-1', front='car-2';
const rounded=x=>Math.round(x*1e6)/1e6;
const course=buildTrack({name:'controlled long straight (not a game circuit)',grass:10,checkpoints:12,
  controlPoints:[[0,0],[1000,0],[5000,0],[9000,0],[10000,0],[10000,500],[9000,500],[5000,500],[1000,500],[0,500]].map(([x,y])=>[x,y,15])});

function fixture(strength,{kmh=200,gap=22,lateral=0,solo=false,train=false,pack=false,reverseOrder=false,leadKmh=kmh,rate=1}={}) {
  const ids=pack?Array.from({length:8},(_,i)=>'car-'+i):solo?[follower]:train?[follower,leader,front]:[follower,leader];
  const drivers=Object.fromEntries(ids.map(id=>[id,createHumanDriver(id)]));
  const race=createRace(course,{seed:1,drivers,startLights:false,slipstream:strength});
  const place=(id,x,y,startKmh)=>{
    const c=race.byId[id],s=c.session,p=project(course,x,y);
    assert.equal(course.curvature[p.index],0);
    const lastCp=course.checkpoints.findLastIndex(m=>m<=p.s);
    Object.assign(s,{...p,surface:'asphalt',started:true,dist:p.s,lastCp,nextCp:(lastCp+1)%course.checkpoints.length,
      anchorS:course.checkpoints[lastCp],anchorDist:course.checkpoints[lastCp],anchorBehind:0});
    Object.assign(s.car,{x,y,heading:0,vx:startKmh/3.6,vy:0});
    drivers[id].setInput({throttle:rate});
  };
  ids.forEach((id,i)=>place(id,1250+i*(CONTACT.length+gap),i===0?lateral:0,i===0?kmh:leadKmh));
  if(reverseOrder)race.cars.reverse(); // pre-first-tick only; no active pairs
  return race;
}
function tick(r,n){ for(let i=0;i<n;i++)stepRace(r); }
function speed(r,id=follower){ return forwardSpeed(r.byId[id].session.car); }
function row(r,id=follower){ return r.slipstream?.byId?.[id]??null; }
function gapM(r,rear=follower,head=leader){return deltaS(course,r.byId[rear].session.s,r.byId[head].session.s)-CONTACT.length;}
function input(r,throttle,brake=0){for(const c of r.cars)if(c.driver.type==='human')c.driver.setInput({throttle,brake});}

// Establish wake using the real solver without moving the velocity artificially.
// Tiny positive throttle avoids the coasting branch but changes u by <1e-8 km/h.
function atSpeed(strength,kmh,pedal='full') {
  const r=fixture(strength,{kmh,gap:8,rate:1e-12}); tick(r,60);
  input(r,pedal==='full'?1:0,pedal==='brake'?1:0);
  const v=speed(r);tick(r,1);
  assert.ok(Math.abs(v*3.6-kmh)<1e-8,`speed control ${v*3.6} vs ${kmh}`);
  assert.equal(r.byId[follower].contact.count,0);
  return {a:(speed(r)-v)/DT,level:row(r)?.level??0,physDelta:row(r)?.deltaAccel??0};
}
function chase(strength,params,seconds,trace=null) {
  const r=fixture(strength,params),samples=[]; let max=0,maxLead=0,active=0,firstContactSeconds=null;
  for(let t=1;t<=Math.max(...seconds)*60;t++){
    stepRace(r);const c=r.byId[follower],v=speed(r);
    assert.ok(v<=DEFAULT_CAR.vmax+1e-10,'raw sample exceeded stock vmax');
    if(trace)trace.push([c.session.s,c.session.dist,c.session.lateral,c.session.car.x,c.session.car.y,c.session.car.vx,c.session.car.vy,c.session.car.heading]);
    max=Math.max(max,v*3.6);maxLead=Math.max(maxLead,speed(r,leader)*3.6);
    if((row(r)?.deltaAccel??0)>0)active++;
    if(firstContactSeconds===null&&c.contact.count)firstContactSeconds=t/60;
    assert.equal(c.session.surface,'asphalt');assert.equal(course.curvature[c.session.index],0);
    if(seconds.includes(t/60))samples.push({s:t/60,vKmh:rounded(3.6*v),gapM:params.solo?null:rounded(gapM(r)),
      level:rounded(row(r)?.level??0),activeTicks:active,contacts:c.contact.count,atCap:v>=DEFAULT_CAR.vmax-1e-8});
  }
  return {samples,followerMaxKmh:rounded(max),leaderMaxKmh:rounded(maxLead),contactCount:r.byId[follower].contact.count,firstContactSeconds};
}
function trainChase(strength) {
  // Three equally powered cars, no passing or braking. Measures compression, not racing AI.
  const r=fixture(strength,{kmh:200,gap:22,train:true}),out=[];
  for(let t=1;t<=600;t++){
    stepRace(r);
    if(t===300||t===600)out.push({s:t/60,rearToMiddleGapM:rounded(gapM(r,follower,leader)),
      middleToFrontGapM:rounded(gapM(r,leader,front)),speedsKmh:[follower,leader,front].map(id=>rounded(3.6*speed(r,id))),
      dragReductions:[follower,leader,front].map(id=>rounded(row(r,id)?.reduction??0)),
      contactStarts:r.contact.log.filter(x=>x.type==='start').length});
  }
  return {strength,samples:out};
}
function parts(r){return [follower,leader,front].map(id=>{const s=r.byId[id].session,st=row(r,id);
  return [id,s.car.x,s.car.y,s.car.vx,s.car.vy,...['level','reduction','targetId','gap','deltaAccel'].map(k=>st?.[k])];});}

export function measure(){
  const speeds=[119.9,150,200,250,280,299,300],samples=[],pedals=[];
  for(const kmh of speeds) {
    const zero=atSpeed(0,kmh);
    for(const strength of rates){
      const p=atSpeed(strength,kmh),delta=p.a-zero.a;
      assert.ok(Math.abs(delta-p.physDelta)<1e-7,'telemetry vs actual acceleration');
      assert.ok(kmh<120||kmh===300||!strength||delta>0,'expected extra eligible acceleration');
      assert.ok(kmh>=120||delta===0,'speed threshold');
      samples.push({kmh,strength,totalMS2:rounded(p.a),extraMS2:rounded(delta),level:rounded(p.level)});
    }
  }
  for(const pedal of ['coast','brake'])for(const kmh of [150,250]){
    const z=atSpeed(0,kmh,pedal),p=atSpeed(.15,kmh,pedal);
    assert.ok(pedal==='brake'?p.a===z.a:p.a>z.a,'brake intact, coasting aerodynamic loss reduced');
    pedals.push({pedal,kmh,offMS2:rounded(z.a),s2MS2:rounded(p.a),deltaMS2:rounded(p.a-z.a)});
  }
  const chase200=rates.map(strength=>({strength,...chase(strength,{kmh:200,gap:22},[5,10])}));
  // Deliberately do not discard a faster-but-crashed approach. Flag its timestamp in the output.
  const nearCap=rates.map(strength=>({strength,...chase(strength,{kmh:295,gap:12,lateral:2.15},[5,10,60])}));
  assert.ok(nearCap.every(x=>x.contactCount===0&&x.followerMaxKmh<=300.000001),'Existing speed limit must hold');
  const trace0=[],trace3=[];
  const solo0=chase(0,{solo:true,kmh:150},[5,10,60],trace0),solo3=chase(.20,{solo:true,kmh:150},[5,10,60],trace3);
  assert.deepEqual(solo0,solo3);assert.deepEqual(trace0,trace3);
  const train=fixture(.15,{kmh:200,gap:8,train:true}),permuted=fixture(.15,{kmh:200,gap:8,train:true,reverseOrder:true});
  for(let t=0;t<120;t++){stepRace(train);stepRace(permuted);assert.deepEqual(parts(train),parts(permuted),'one snapshot, no per-car iteration bias');}
  assert.equal(row(train,follower).targetId,leader);assert.equal(row(train,leader).targetId,front);assert.equal(row(train,front).level,0);
  assert.ok(row(train,follower).reduction<=.15&&row(train,leader).reduction<=.15);
  return {base:'PR129 0db9807',units:'metres, seconds, km/h, m/s²; 60Hz fixed',method:'Synthetic straight; production race, car, track, contact solvers. Rolling, unaugmented equal cars at x=1250m. 6 or 7 other grid cars stationary far away. No teleport/reposition after initial setup.',
    acceleration:samples,otherPedals:pedals,chase200,nearCap,solo:{s0:solo0,s3:solo3,identical:true,exactPositionVelocityProgressTicks:trace0.length},
    trainChase:[trainChase(0),trainChase(.15)],
    train:{ticks:120,permutedStatesExact:true,records:[follower,leader,front].map(id=>({id,level:rounded(row(train,id).level),target:row(train,id).targetId??null,reduction:rounded(row(train,id).reduction)}))}};
}
// Kernel-only rear-to-front snapshot; excludes car movement, AI and rendering.
// Five paired samples, alternating order; thread CPU excludes time descheduled.
// Not phone/iPad FPS, nor a substitute for whole-frame profiling on hardware.
function kernelCost(){
  const r=fixture(.15,{pack:true,kmh:250,gap:8}),frames=r.cars.map(()=>({recover:0}));
  const count=20000, rows=[];
  let guard=0;
  function run(on,n){
    const prev=process.threadCpuUsage();
    for(let i=0;i<n;i++){
      if(on)prepareSlipstream(r,frames,false); // OFF path has no wake computation
      guard+=r.cars.length;
    }
    const cost=process.threadCpuUsage(prev);return (cost.user+cost.system)/n;
  }
  run(true,4000);run(false,4000);
  for(let i=0;i<5;i++){
    const a=i%2?[false,true]:[true,false],out={};
    for(const on of a)out[on?'on':'off']=run(on,count);
    rows.push({onUs:rounded(out.on),offUs:rounded(out.off),deltaUs:rounded(out.on-out.off)});
  }
  assert.ok(row(r,follower).level>0&&guard>0);
  return {method:'8 eligible aligned cars on a stationary-geometry straight, 250 km/h, 8m bumper gaps; Node main-thread CPU per 8-car snapshot, not frame time or device FPS.',iterationsPerSidePerPair:count,pairs:rows,medianDeltaUs:rows.map(x=>x.deltaUs).sort((a,b)=>a-b)[2],runtime:process.version};
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)
  console.log(JSON.stringify(process.argv.includes('--cpu')?kernelCost():measure(),null,2));
