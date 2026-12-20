// Real standalone race entry, except explicitly labelled static-geometry tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createRace, stepRace } from '../js/sim/race.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { prepareSlipstream, enableSlipstream } from '../js/sim/slipstream.js';
import { CONTACT } from '../js/sim/contact.js';
import { stepCar } from '../js/sim/car.js';
import { DEFAULT_CAR as P, DT } from '../js/sim/params.js';
const track=buildTrack({name:'seam in middle of straight',grass:10,checkpoints:16,
 controlPoints:[[0,0],[350,0],[700,0],[850,75],[850,250],[600,330],[0,330],[-600,330],[-850,250],[-850,75],[-700,0],[-350,0]].map(p=>[...p,15])});
const F='car-0',L='car-1',Q='car-2';
const eq=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<=eps,`${a} ≠ ${b}`);
function place(c,station,lateral=0,v=60,lap=0){
 const p=poseAt(track,station),h=p.heading,cs=Math.cos(h),sn=Math.sin(h);
 const x=p.x-sn*lateral,y=p.y+cs*lateral,s=c.session,q=project(track,x,y,p.index);
 const i=track.checkpoints.findLastIndex(cp=>cp<=q.s);
 Object.assign(s,{...q,surface:'asphalt',started:true,lap,lastCp:i,nextCp:(i+1)%track.checkpoints.length,
   dist:q.s,anchorDist:track.checkpoints[i],anchorS:track.checkpoints[i]});
 Object.assign(s.car,{x,y,heading:h,vx:cs*v,vy:sn*v});return c;
}
function scene(strength=.15){
 const drivers=Object.fromEntries([F,L,Q].map(id=>[id,createHumanDriver(id)]));
 const race=createRace(track,{seed:1,startLights:false,drivers,...(strength==null?{}:{slipstream:strength})});
 place(race.byId[F],100);place(race.byId[L],100+CONTACT.length+9);
 for(const d of Object.values(drivers))d.setInput({throttle:1});return race;
}
const row=(r,id=F)=>r.slipstream.byId[id];
const sample=(r,n=1,locked=false)=>{for(let t=0;t<n;t++)prepareSlipstream(r,[],locked);};
const snap=r=>r.cars.map(c=>[c.id,c.session.car,c.session.dist,c.session.lap,c.contact.count,c.session.recoveries]);
test('actual 60Hz race entry: OFF leaves old state shape, live wake moves follower but not leader',()=>{
 const a=scene(null),off=scene(0),on=scene();
 assert.ok(!('slipstream' in off));
 for(let t=0;t<45;t++){stepRace(a);stepRace(off);stepRace(on);}
 assert.deepEqual(snap(a),snap(off));assert.deepEqual(a.byId[L].session.car,on.byId[L].session.car);
 assert.ok(on.byId[F].session.car.x>off.byId[F].session.car.x);
 assert.equal(row(on).targetId,L);assert.ok(row(on).deltaAccel>0);
});
test('static lane envelope: 30 tick rise; 42 tick fade on departure, no invented new source',()=>{
 const r=scene();sample(r,15);eq(row(r).level,.5);eq(row(r).gap,9);sample(r,15);eq(row(r).reduction,.15);
 place(r.byId[L],100+CONTACT.length+9,3.1);sample(r,21);eq(row(r).level,.5);
 assert.equal(row(r).targetId,null);assert.equal(row(r).sourceId,L);sample(r,21);assert.equal(row(r).level,0);assert.equal(row(r).sourceId,null);
});
test('static geometry: clearance/lateral falloff, near-bumper protection and no stacking',()=>{
 for(const [gap,lat,want] of [[5,0,1],[12,1.5,1],[21,0,.5],[9,2.25,.5],[9,3,0],[30,0,0],[2.5,0,.5]]){
   const r=scene();place(r.byId[L],100+CONTACT.length+gap,lat);sample(r,32);eq(row(r).level,want);
 }
 const r=scene();place(r.byId[Q],100+2*(CONTACT.length+9));sample(r,32);
 eq(row(r).level,1);eq(row(r,L).level,1);assert.equal(row(r).targetId,L);
 place(r.byId[L],100+CONTACT.length+.25);sample(r);assert.ok(row(r).level<.01);
 const blocked=scene();sample(blocked,32);
 place(blocked.byId[Q],100+CONTACT.length+.2,1.89,0);sample(blocked);
 assert.equal(row(blocked).targetId,L);assert.ok(row(blocked).level<.01);
});
test('physical adjacency vs race lap: canonical seam works; lapped, behind and opposite-leg traffic do not',()=>{
 const r=scene();place(r.byId[F],track.length-6,0,60,0);place(r.byId[L],8,0,60,1);
 sample(r,32);eq(row(r).level,1);eq(row(r).gap,14-CONTACT.length);
 place(r.byId[L],8,0,60,2);sample(r);assert.equal(row(r).level,0);
 place(r.byId[F],100);place(r.byId[L],98,4);sample(r,32);assert.equal(row(r).level,0);
 place(r.byId[L],track.length/2);Object.assign(r.byId[L].session.car,{x:110,y:2});sample(r,32);assert.equal(row(r).level,0);
});
test('hard guards clear fresh and accumulated wake, including actual box overlap with a third car',()=>{
 const choices=[
 r=>r.byId[F].session.started=false,r=>r.byId[L].session.surface='grass',r=>r.byId[F].ghost={},
 r=>r.byId[L].finished=true,r=>r.byId[F].spin.active=true,r=>r.byId[L].contact.active.push(Q),
 r=>r.byId[F].session.pushAhead=1,r=>r.byId[L].session.car.vx=0,r=>r.byId[F].session.car.vx=-60,
 r=>r.byId[L].session.car.heading=Math.PI,r=>place(r.byId[Q],101.5) ];
 for(const mutate of choices){const r=scene();sample(r,32);mutate(r);sample(r);assert.equal(row(r).level,0);}
 const r=scene();sample(r,32);sample(r,1,true);assert.equal(row(r).level,0);
 sample(r,32);prepareSlipstream(r,r.cars.map(c=>({recover:c.id===L?1:0})),false);assert.equal(row(r).level,0);
 const bend=track.curvature.findIndex(k=>Math.abs(k)>.006);
 place(r.byId[F],track.cum[bend]);place(r.byId[L],track.cum[bend]+15);sample(r,32);assert.equal(row(r).level,0);
});
test('pre-move sampling: independent of iteration order, even with 3-car train and tied source scores',()=>{
 const a=scene(),b=scene();
 for(const r of [a,b]){place(r.byId[Q],100+CONTACT.length+9,1.3);place(r.byId[L],100+CONTACT.length+9,-1.3);}
 b.cars.reverse();
 for(let i=0;i<60;i++){stepRace(a);stepRace(b);}
 for(const id of [F,L,Q]){assert.deepEqual(a.byId[id].session.car,b.byId[id].session.car);
   assert.deepEqual(row(a,id),row(b,id));}
 assert.equal(row(a).targetId,L);
});
function push(u,input,wake,params=P,obs=null){
 const car={x:0,y:0,heading:0,vx:u,vy:0,yaw:0,steer:0,reverseHold:0};
 stepCar(car,{steer:0,throttle:0,brake:0,...input},params,'asphalt',DT,obs,wake);
 return car;
}
test('resistance relief versus unchanged effective vmax/overspeed, brake, coast, and C06 counterfactual',()=>{
 for(const kmh of [150,200,250,280,295,300,305]){
   const u=kmh/3.6, w={reduction:.15,deltaAccel:0}, a=push(u,{throttle:1});
   const b=push(u,{throttle:1},w),r=u/P.vmax;
   eq((b.vx-a.vx)/DT, P.engineAccel*r*r*.15*Math.min(1,Math.max(0,(1-r)/.04)));
   if(u<=P.vmax)assert.ok(b.vx<=P.vmax);
   if(u>=P.vmax)assert.deepEqual(a,b);
 }
 const u=70;eq((push(u,{}, {reduction:.15}).vx-push(u,{}).vx)/DT,P.airDrag*u*u*.15);
 assert.deepEqual(push(u,{brake:.5,throttle:1}),push(u,{brake:.5,throttle:1},{reduction:.2}));
 const obs={c06:{counterfactualEngineAccel:P.engineAccel*.9}},w={reduction:.15};
 push(u,{throttle:1},w,P,obs);
 eq(obs.c06.withoutSelf.forward,push(u,{throttle:1},{reduction:.15},{...P,engineAccel:P.engineAccel*.9}).vx);
});
test('production loop OFF by default and championship isolation in both installation orders',()=>{
 assert.ok(!createRaceLoop(track).race.slipstream);
 for(const invalid of [.21,-.1,'15',true])assert.throws(()=>createRaceLoop(track,{slipstream:invalid}));
 assert.throws(()=>createRaceLoop(track,{hz:30,slipstream:.15}),/60Hz/);
 const opts={selectAugments:true,selectOpponentAugments:true};
 const trial=createRaceLoop(track,{...opts,slipstream:.15});
 assert.throws(()=>trial.enableLapCheckpoints(),/Slipstream trial/);
 const official=createRaceLoop(track,opts);official.enableLapCheckpoints();
 assert.throws(()=>enableSlipstream(official.race,.15),/protected/);
});
