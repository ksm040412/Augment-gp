// Deterministic ordered delivery fixture, not WebSocket timing, a human test, or actual device FPS.
// Server uses the real 2-human O1 room and AG07 Harbor Ring. Sample truth at the same tick
// as the presented frame (including the actual planar car pose, not a target/speed proxy).
import {readFileSync} from 'node:fs';
import {O0Room} from './room.mjs';
import {createO1Motion} from '../../js/online/o1-motion.js';
import {buildTrack} from '../../js/sim/track.js';
const track=buildTrack(JSON.parse(readFileSync(new URL('../../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const ms=1000/60;
function run(rtt){
  const half=rtt/2,jitter=rtt>=140?10:0,stall=rtt>=250?200:0;
  let wall=0,tick=0,inSeq=0,upTail=-1,downTail=-1,started=null,firstMove=null;
  const up=[],down=[],truth=[],errors=[],simultaneous=[];let maxBehindTicks=0;
  const room=new O0Room('DEADBEEF',{mode:'o1',seed:59,now:()=>wall});
  const host=room.add(msg=>{
    if(msg.type!=='snapshot')return;
    const j=jitter*Math.sin((room.race.tick+2)*0.55);
    const inStall=stall&&started!==null&&wall>=started+2000&&wall<started+2000+stall;
    downTail=Math.max(downTail+0.00001,wall+Math.max(0,half+j),inStall?started+2000+stall+half:0);
    down.push({at:downTail,msg});
  }), guest=room.add(()=>{});
  const motion=createO1Motion({track,selfId:host.carId});
  const press=(seat,cmd)=>{
    const m={seq:++inSeq,type:'input',stageSeq:1,steer:0,throttle:0,brake:0,...cmd};
    if(seat===host)motion.input(m,wall);
    upTail=Math.max(upTail+0.00001,wall+Math.max(0,half+jitter*Math.sin(inSeq)));
    up.push({at:upTail,m,seat});
  };
  const events=[[0,host,{throttle:1}],[35,guest,{throttle:1}],[652,guest,{throttle:1,steer:-.5}],
    [770,guest,{throttle:1}],[1063,host,{throttle:1,steer:.6}],[1210,host,{throttle:1}],
    [2590,host,{brake:1}],[2830,host,{throttle:1}],[3530,host,{throttle:1,steer:-.6}],
    [3745,host,{throttle:1}],[4500,guest,{brake:1}],[5150,host,{brake:1}],
    [5450,host,{throttle:1}],[6170,host,{throttle:1,steer:.4}],[6430,host,{throttle:1}]];
  room.handle(host,{type:'ready'});room.handle(guest,{type:'ready'});
  for(const s of [host,guest])room.handle(s,{type:'pick',seq:1,slot:0,revision:0});
  let i=0,expectedTick=1,maxSpeed=0;
  const origin={...room.race.byId[host.carId].session.car};
  for(wall=0;wall<22000;wall++){
    if(wall%1500===0)motion.pong(wall-rtt,wall,wall-half);
    if(started!==null)while(i<events.length&&wall>=started+events[i][0]){
      const [,seat,cmd]=events[i++];press(seat,cmd);
    }
    while(up.length&&up[0].at<=wall){const {m,seat}=up.shift();const e=room.handle(seat,m);if(e)throw Error(e);}
    const step=wall+1e-6>=expectedTick*ms;
    if(step){
      room.step(wall);tick=room.race.tick;expectedTick++;
      const c=room.race.byId[host.carId].session.car;
      truth[tick]={x:c.x,y:c.y};maxSpeed=Math.max(maxSpeed,Math.hypot(c.vx,c.vy));
    }
    while(down.length&&down[0].at<=wall){
      const {msg}=down.shift();motion.snapshot(msg,wall);
      if(msg.go&&started===null)started=wall+106; // same post-observed-GO interval in each group
    }
    if(step){
      const f=motion.frame(wall);
      if(f.self&&started!==null&&wall>=started){
        if(f.self.speed>.001&&firstMove===null)firstMove=wall-started;
        maxBehindTicks=Math.max(maxBehindTicks,tick-f.tick);
        simultaneous.push(Math.hypot(f.self.x-truth[tick].x,f.self.y-truth[tick].y));
        if(truth[f.tick])errors.push(Math.hypot(f.self.x-truth[f.tick].x,f.self.y-truth[f.tick].y));
        if(wall-started>7000)break;
      }
    }
  }
  const sorted=[...errors].sort((a,b)=>a-b);simultaneous.sort((a,b)=>a-b);
  if(firstMove===null||sorted.length<400||maxSpeed<10)throw Error('incomplete drive: '+maxSpeed);
  const metrics=motion.metrics(),round=n=>Number(n.toFixed(4));
  return {rttMs:rtt,jitterEachWayMs:jitter,oneOrderedStallMs:stall,samples:sorted.length,
    keyToFrameMs:firstMove,authorityMaxSpeedKmh:round(maxSpeed*3.6),authorityDisplacementM:round(Math.hypot(truth.at(-1).x-origin.x,truth.at(-1).y-origin.y)),presentationErrorMeanM:round(sorted.reduce((a,b)=>a+b,0)/sorted.length),
    presentationErrorP95M:round(sorted[Math.ceil(.95*sorted.length)-1]),maxCorrectionM:round(metrics.maxCorrectionM),
    maxBehindTicks,wallTimeErrorP95M:round(simultaneous[Math.ceil(.95*simultaneous.length)-1]),wallTimeErrorMaxM:round(simultaneous.at(-1)),
    forcedResets:metrics.hardResets,interpolationStops:metrics.interpolationStops};
}
console.log(JSON.stringify({method:'local deterministic ordered delivery; real O1 room seed 59; 2 human seats driven by scripted controls; first 7 seconds after launch; fixed 60 Hz display clock; no WAN/GPU/FPS claims',
  rows:[0,50,100,140,170,200,250].map(run)},null,2));
