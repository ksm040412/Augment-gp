// Query-selectable trial, no change to official collision physics or a clean lap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createSession } from '../js/sim/session.js';
import { createRace, setDriver, stepRace } from '../js/sim/race.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { enableDamage, damageTrialOptions as options, performanceOf, DAMAGE_TRIAL } from '../js/sim/damage.js';
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
function run(cars, profile, steps=1, order=[0,1,2]) {
 const r=createRace(track,{startLights:false});
 for(const [k,e] of r.cars.entries()) {
  setDriver(r,e.id,createHumanDriver(e.id),{log:false});
  const x=cars[order.indexOf(k)] ?? [850+120*k,0,0,0]; const [s,v,lateral,turn=0]=x;
  const a=createSession(track,{carId:e.id,start:{s,lateral}}); a.started=true; a.wallContact=Infinity;
  const h=poseAt(track,s).heading + turn; a.car.heading=h;a.car.vx=v*Math.cos(h);a.car.vy=v*Math.sin(h); e.session=a;
 }
 if(profile)enableDamage(r,options(profile));
 for(let i=0;i<steps;i++)stepRace(r);
 return {states:order.slice(0,cars.length).map(k=>{const c=r.cars[k].session.car;return {x:c.x,y:c.y,vx:c.vx,vy:c.vy,yaw:c.yaw};}),
  hits:r.contact.log.filter(e=>e.type==='start'&&e.impulse>0).map(e=>e.impulse), protected:[...r.contact.pairs.values()].some(p=>p.protectedLead!==undefined)};
}
test('stock/15 and 10 proposal: bounds & stacked stats; unknown names cannot opt in',()=>{
 const p={frontWing:100,rearWing:100,sidepod:100,suspension:100};
 for(const [key,cap] of [['control',15],['guard',15],['soft',10],['candidate',10]]) {
  const f=performanceOf(p,{...DAMAGE_TRIAL,...options(key)}); assert.equal(f.grip,-cap);assert.equal(f.vmax,-cap);
 }
 for(const key of [undefined,'__proto__','unrecognised']) assert.deepEqual(options(key),{});
 for(const [v,rate] of [[9,0],[10,1],[34,3],[35,4],[69,6],[70,7],[100,10]])assert.equal(performanceOf({frontWing:v},{...DAMAGE_TRIAL,...options('soft')}).grip??0,rate?-rate:0);
});
test('severe aligned rear shock: retain linear reaction, attenuate only victim yaw including swapped vehicle roles',()=>{
 for(const order of [[0,1,2],[1,0,2]]) {
  const cs=[[450,54,-.4],[454.7,25,.1]];
  const a=run(cs,'control',1,order), b=run(cs,'guard',1,order);
  assert.ok(a.hits.length); assert.deepEqual(a.hits,b.hits);assert.ok(b.protected);assert.deepEqual(a.states[0],b.states[0]);
  const {yaw:ay,...av}=a.states[1],{yaw:by,...bv}=b.states[1]; assert.deepEqual(av,bv);assert.ok(Math.abs(by)<Math.abs(ay));assert.ok(Math.abs(by)>0);
 }
});
test('side competition, light rear and simultaneous three-car chain: original impulse/yaw',()=>{
 for(const [cs,steps,expected] of [
  [[[450,40,-1.6,.12],[451,40,1.4]],40,1],
  [[[450,26,-.4],[454.7,23,.1]],1,1],
  [[[450,55,-.4],[454.5,32,.1],[459.0,16,.4]],1,2],
 ]){const a=run(cs,'control',steps),b=run(cs,'guard',steps);assert.ok(a.hits.length>=expected,JSON.stringify(a));assert.equal(b.protected,false);assert.deepEqual(a.states,b.states);assert.deepEqual(a.hits,b.hits);}
});
test('damage OFF matches control on first impact and clean running; no racing enable by profile helper',()=>{
 const cs=[[450,54,-.4],[454.7,25,.1]]; assert.deepEqual(run(cs,null,1),run(cs,'control',1));
 const apart=[[450,42,0],[490,39,0]];assert.deepEqual(run(apart,null,40),run(apart,'candidate',40));
});
