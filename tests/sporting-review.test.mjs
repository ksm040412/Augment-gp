import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createRace,stepRace,setDriver} from '../js/sim/race.js';
import {createSession} from '../js/sim/session.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {getRaceResult} from '../js/sim/race-results.js';
import {enableSportingReview,sportingReviewOf} from '../js/sim/sporting-review.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const ids=Array.from({length:8},(_,i)=>'car-'+i);
const make=(on,swap=false)=>{
  const r=createRace(track,{startLights:false});
  const rear=r.byId[swap?'car-1':'car-0'],front=r.byId[swap?'car-0':'car-1'];
  for(const c of r.cars)setDriver(r,c.id,createHumanDriver(c.id),{log:false});
  if(on)assert.ok(enableSportingReview(r));
  return {r,rear,front};
};
function place(c,r,at,speed,lateral=0){
 const s=createSession(track,{carId:c.id,start:{s:at,lateral}});
 s.tick=r.tick;s.started=true;s.wallContact=Infinity;s.lapStart=0;
 const p=poseAt(track,at);
 s.car.vx=Math.cos(p.heading)*speed;s.car.vy=Math.sin(p.heading)*speed;
 c.driver.setInput();
 c.session=s;
}
function setup(g,{offset=0,rearSpeed=45,frontSpeed=23,gap=28,lateBrake=false,chain=false}={}){
 const {r,rear,front}=g;
 for(const [i,c] of r.cars.entries()) place(c,r,1100+i*120,0);
 place(rear,r,450,rearSpeed);
 place(front,r,450+gap,frontSpeed,offset);
 if(chain)place(r.byId['car-2'],r,450+gap+4.8,0);
 rear.driver.setInput({throttle:1});
 if(lateBrake)front.driver.setInput({brake:1});
}
function step(r,n){for(let i=0;i<n;i++)stepRace(r);}
function separate(g){
  for(const [i,c] of g.r.cars.entries())place(c,g.r,1100+i*120,0);
  step(g.r,125);
}
function phys(r){return r.cars.map(c=>[c.id,c.session.tick,c.session.lap,c.session.car,c.contact,c.spin]);}
function impacts(g,n=80){
 step(g.r,n);
 return g.r.contact.log.filter(x=>x.type==='start'&&(x.a===g.rear.id||x.b===g.rear.id));
}

test('first evidenced episode only warns, next distinct repeated episode adjudicates just the responsible car',()=>{
 for(const swap of [false,true]){
  const a=make(true,swap), b=make(false,swap);
  for(const g of [a,b]){setup(g,{rearSpeed:34,frontSpeed:25,gap:18}); assert.ok(impacts(g,110).length>0);}
  assert.deepEqual(phys(a.r),phys(b.r));
  assert.deepEqual(a.r.contact.log,b.r.contact.log);
  const first=sportingReviewOf(a.r,a.rear.id);
  assert.equal(first.decisions.length,1);assert.equal(first.seconds,0);
  assert.equal(sportingReviewOf(a.r,a.front.id),null);
  for(const g of [a,b]){
    // Separate race incidents; the review remains intact, and artificial
    // restaging is identical in treatment and reference.
    separate(g);
    setup(g);assert.ok(impacts(g).length>1);
  }
  assert.deepEqual(phys(a.r),phys(b.r));
  const review=sportingReviewOf(a.r,a.rear.id);
  assert.ok(review.decisions.length>=2);assert.equal(review.seconds,2);
  assert.equal(sportingReviewOf(a.r,a.front.id),null);
  assert.equal(sportingReviewOf(b.r,b.rear.id),null);
 }
});
test('side offsets, sudden lead braking, light impacts, and chain evidence do not impose a sanction',()=>{
 for(const o of [{offset:1.6,gap:14},{rearSpeed:36,frontSpeed:36,gap:10,lateBrake:true},
   {rearSpeed:24,frontSpeed:21,gap:5.6},{gap:12,chain:true}]){
  const g=make(true);setup(g,o); assert.ok(impacts(g,90).length,JSON.stringify(o));
  assert.equal(sportingReviewOf(g.r,g.rear.id),null,JSON.stringify(o));
  assert.equal(sportingReviewOf(g.r,g.front.id),null,JSON.stringify(o));
 }
});
test('separate sporting classification changes adjusted placing, not stored time, physics order or 39 points',()=>{
 const g=make(true);
 setup(g);impacts(g);
 assert.equal(sportingReviewOf(g.r,g.rear.id)?.seconds,1);
 separate(g);
 setup(g);impacts(g);
 assert.equal(sportingReviewOf(g.r,g.rear.id)?.seconds,3);
 const raw=[g.rear.id,g.front.id,...ids.filter(id=>id!==g.rear.id&&id!==g.front.id)];
 raw.forEach((id,i)=>{const c=g.r.byId[id]; c.finished=true;c.finishTime=50+i*.75;});
 g.r.finishOrder.push(...raw);
 const p=getRaceResult(g.r);
 assert.equal(p.pointsTotal,39); assert.deepEqual(g.r.finishOrder,raw);
 const penalized=p.entries.find(e=>e.carId===g.rear.id);
 assert.deepEqual([penalized.finishTime,penalized.elapsedTime,penalized.adjustedElapsedTime,penalized.rank],[50,50,53,4]);
 assert.equal(p.entries[0].carId,g.front.id);
 assert.equal(getRaceResult(g.r),p);
});
