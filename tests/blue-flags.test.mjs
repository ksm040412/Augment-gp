import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectInventory} from '../tools/verify-ag07-races.mjs';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {createRace,stepRace,setDriver,raceView,raceStandings} from '../js/sim/race.js';
import {installBlueFlags,lapRelation,BLUE} from '../js/sim/blue-flags.js';
import {place} from './helpers/blue-flag-scene.mjs';
import {createAiDriver,BASE_PLAN,planPass} from '../js/sim/ai.js';
import {sessionView} from '../js/sim/session.js';
import {nearbyTraffic,carAhead} from '../js/sim/contact.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {validLapCheckpoint} from '../js/sim/lap-checkpoint.js';
const A='car-0',B='car-1',C='car-2';
function fixture(id='harbor-ring'){
 const t=courseTrack(id),r=createRace(t,{startLights:false}),L=t.length;
 for(const c of r.cars)c.finished=true;
 const flags=installBlueFlags(r);
 return {t,r,L,flags,at:(id,p,x=0,u=35)=>place(r,id,p,x,u),read:(id=A)=>{flags.update();return flags.get(id);}};
}
test('wrapped official distance, not lap counters or world proximity: ten real tracks',()=>{
 for(const {id} of inspectInventory()){
  const {L,at,read}=fixture(id);
  at(A,L+4);at(B,L-8,0,45);assert.equal(read(),null,id+' ordinary S/F standings');
  at(A,L+4);at(B,2*L-8,2,45);let f=read();assert.equal(f.id,B);assert.ok(f.urgent);assert.equal(f.direction,'right');
  at(A,L+4);at(B,3*L-8,-2,45);f=read();assert.equal(f.id,B);assert.equal(f.direction,'left');
  const b=at(B,3*L-8,-2,45);b.session.dist-=L/4;
  assert.equal(read(),null,id+' bad checkpoint vs road arc');
  assert.equal(lapRelation(L,L-6,L+4,10,5),'racing');
  assert.equal(lapRelation(L,10,L+20,10,-5),'unlapping');
 }
});
test('any vehicle ID, distance/closing and urgency hysteresis, no stationary lapper or ghosts',()=>{
 const {L,r,at,read}=fixture();
 at(C,200,0,0);at(B,L+149,1,40);assert.equal(read(C),null);
 at(B,L+150,1,40);assert.equal(read(C).id,B);
 at(B,L+180,1,40);assert.ok(read(C).urgent);
 at(B,L+179,1,40);assert.ok(read(C).urgent);
 at(B,L+176,1,40);assert.equal(read(C).urgent,false);
 at(B,L+160,1,0);assert.equal(read(C),null);
 for(const field of ['ghost','finished','spin','reverse','offroad','wrongway']){
  const b=at(B,L+175,-1,45);
  if(field==='spin')b.spin.active=true;
  else if(field==='reverse'){b.session.car.vx*=-1;b.session.car.vy*=-1;}
  else if(field==='offroad')b.session.surface='grass';
  else if(field==='wrongway')b.session.car.heading+=Math.PI;
  else b[field]=true;
  assert.equal(read(C),null,field);
 }
 at(A,L+170,0,42);assert.equal(read(C).id,A,'player laps AI');
 at(A,L+224,0,42);assert.equal(read(C),null);
 at(B,L+163,0,34);at(C,200,0,36);assert.equal(read(C),null,'non-closing behind');
 at(B,L+163,0,38);assert.ok(read(C));at(B,L+159,0,34);
 r.tick+=BLUE.noClosingTicks+1;assert.equal(read(C),null,'stalled or separating');
});
test('passing car held until clear; another approaching car takes over, unlapping earns no flag',()=>{
 const {L,at,read,r}=fixture();
 at(A,200);at(B,L+181,1,45);at(C,2*L+161,-1,47);
 assert.equal(read().id,B);assert.equal(read().count,2);
 at(B,L+202,1,45);assert.equal(read().id,C);
 at(C,2*L+144,-1,25);r.tick+=100;
 assert.equal(read().phase,'passing');assert.equal(read().id,B);
 at(B,L+210,1,45);assert.equal(read(),null);
 at(A,208,2,50);assert.equal(read(),null); // catching the former lapper
 at(A,214,2,50);assert.equal(read(),null);
 for(const c of r.cars)c.session.tick=r.tick;
 for(let i=0;i<70;i++)stepRace(r);
 assert.equal(r.overtakes.log.length,0);assert.ok(raceStandings(r).findIndex(x=>x.id===B)<raceStandings(r).findIndex(x=>x.id===A));
});
test('straight refuge, corner/alongside/blocked corridor preserve existing safety inputs',()=>{
 const {t,r,L,at,read}=fixture('meridian-gp');
 const slow=at(C,140,0,32);at(A,L+115,-.5,39);let flag=read(C);
 const decision=(plan=BASE_PLAN)=>planPass(t,slow.session.params,sessionView(slow.session),nearbyTraffic(r,slow),carAhead(r,slow),plan,1000,1,undefined,undefined,null,flag);
 let p=decision();assert.equal(p.mode,'yield');assert.ok(p.lane>0&&p.lane<=1.65/60+.00001);assert.ok(p.refuge<slow.session.track.hw[slow.session.index]);
 at(B,145,2,37);flag=read(C);assert.notEqual(decision().mode,'yield');
 const defense={...BASE_PLAN,mode:'defend',tactic:{id:B,lane:1.5}};assert.notEqual(decision(defense).mode,'defend');
 at(B,220,0,37);at(A,L+138,-.5,40);flag=read(C);assert.notEqual(decision().mode,'yield');
 const k=Array.from(t.curvature).findIndex(v=>Math.abs(v)>.022);assert.ok(k>=0);const s=t.cum[k];
 at(C,s,0,32);at(A,L+s-25,-.5,43);flag=read(C);assert.notEqual(decision().mode,'yield');
 at(A,L+s+14);flag=read(C);assert.equal(flag,null);assert.equal(decision(p).mode,'back');
 const human=at(A,s);at(B,L+s-25,-2,45);flag=read(A);
 assert.ok(flag);assert.equal(human.driver.type,'stationary');assert.equal(human.session.car.steer,0);
});
test('old checkpoint remains legacy; unknown version and mismatched mode refuse without edits',async()=>{
 const tr=courseTrack('harbor-ring');
 function build(blue){const d=createRaceLoop(tr,{selectAugments:true,selectOpponentAugments:true,catalog30:true});if(blue)installBlueFlags(d.race);return d.enableLapCheckpoints();}
 const old=build(false).snapshot(),v1=build(true).snapshot();
 assert.equal(old.blueFlagsVersion,undefined);assert.equal(v1.blueFlagsVersion,1);assert.notEqual(old.setup,v1.setup);
 assert.ok(await build(false).restore(old));assert.ok(await build(true).restore(v1));
 await assert.rejects(build(true).restore(old));await assert.rejects(build(false).restore(v1));
 assert.equal(validLapCheckpoint({...v1,blueFlagsVersion:9}),false);
});

test('same-lap midfield: enabling blue flags never alters trajectories or driver inputs without a lapping event',()=>{
 const t=courseTrack('harbor-ring');
 const setup=on=>{const r=createRace(t,{seed:73,startLights:false});
   for(const c of r.cars)setDriver(r,c.id,createAiDriver(c.id,t),{log:false});
   if(on)installBlueFlags(r);return r;};
 const a=setup(false),b=setup(true);
 for(let n=0;n<1100;n++){stepRace(a);stepRace(b);assert.equal(b.cars.some(c=>b.blueFlags.get(c.id)),false);}
 assert.deepEqual(raceView(a),raceView(b));assert.deepEqual(a.overtakes.log,b.overtakes.log);
 for(const c of a.cars)assert.deepEqual(c.driver.plan,b.byId[c.id].driver.plan);
});
test('alternating relative speeds in packed traffic retain a single nearest valid target',()=>{
 const {r,L,at,read}=fixture('meridian-gp');at(A,200,0,35);
 let switches=0,last;
 for(let i=0;i<150;i++){
   r.tick=i;at(B,L+193,-1.4,i%2?34.8:35.3);at(C,2*L+185,1,i%2?35.3:34.8);
   const f=read();assert.ok(f);if(last && f.id!==last)switches++;last=f.id;
 }assert.equal(switches,0);
});
