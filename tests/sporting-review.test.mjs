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

// Use fixed input tapes, not guesses keyed to the moment the collision happens.
// The old build loses its decision for every lift/brake case below, although
// contact physics is effectively unchanged and the severe threshold is met.
function pedalTrace(f,{enabled=true,swap=false}={}){
 const g=make(enabled,swap);setup(g);
 for(let tick=1;tick<=140;tick++){
  g.rear.driver.setInput(f(tick));
  stepRace(g.r);
 }
 const first=g.r.contact.log.find(e=>e.type==='start'&&e.impulse>0&&
   (e.a===g.rear.id&&e.b===g.front.id||e.b===g.rear.id&&e.a===g.front.id));
 return {g,first,review:sportingReviewOf(g.r,g.rear.id)};
}
const throttle={throttle:1}, coast={}, brake={brake:1};

test('committed severe approach survives last 1/3/5/10/20 coast ticks, a dropout or an ineffectual brake tap',()=>{
 const traces=[
  ['continuous',()=>throttle,55,55],
  ['one-frame dropout',t=>t===50?coast:throttle,55,54],
  ['early one-frame dropout',t=>t===6?coast:throttle,55,54],
  ...[[1,55,55],[3,53,55],[5,51,55],[10,46,55],[20,37,56]].map(([duration,from,hit])=>
    ['last '+duration+' coast',t=>t>=from?coast:throttle,hit,from-1]),
  ['one-frame brake',t=>t===55?brake:throttle,55,54],
  ['three-frame brake',t=>t>=53?brake:throttle,55,52],
 ];
 for(const swap of [false,true])for(const [name,tape,hit,warnings] of traces){
  const {g,first,review}=pedalTrace(tape,{swap});
  const ref=pedalTrace(tape,{swap,enabled:false});
  assert.equal(first?.tick,hit,name);
  assert.ok(first.impulse*2/1.10>=18,name);
  assert.deepEqual(phys(g.r),phys(ref.g.r),name);
  assert.deepEqual(g.r.contact.log,ref.g.r.contact.log,name);
  assert.deepEqual(review?.decisions.map(({warningTicks,seconds,reason})=>[warningTicks,seconds,reason]),
    [[warnings,1,'evidenced-severe-rear-impact']],name);
  assert.equal(sportingReviewOf(g.r,g.front.id),null,name);
 }
});

test('coasting cannot earn evidence and meaningful sustained mitigation is not a late-brake loophole',()=>{
 const allCoast=pedalTrace(()=>coast), loneThrottle=pedalTrace(t=>t===1?throttle:coast);
 for(const item of [allCoast,loneThrottle]){
  assert.ok(item.first.impulse*2/1.10>=18);
  assert.equal(item.review,null);
 }
 const stops=pedalTrace(t=>t<20?throttle:t<100?brake:coast);
 assert.equal(stops.first,undefined);
 assert.equal(stops.review,null);
 for(const from of [26,30,34]){
  const slowed=pedalTrace(t=>t<from?throttle:brake);
  assert.ok(slowed.first.impulse*2/1.10>=9&&slowed.first.impulse*2/1.10<18);
  assert.equal(slowed.review,null,'meaningful mitigation from '+from);
 }
 const severe=pedalTrace(t=>t<36?throttle:brake);
 assert.ok(severe.first.impulse*2/1.10>=18);
 assert.equal(severe.review?.seconds,1,'braking that leaves a severe approach does not erase it');
});

test('leaving the same-lane approach breaks the evidence; a new coast-only encounter cannot inherit it',()=>{
 const g=make(true);setup(g);step(g.r,30);
 assert.equal(g.r.contact.log.some(e=>e.type==='start'),false);
 g.rear.driver.setInput(coast);
 const frontS=g.front.session.s;
 const speed=Math.hypot(g.front.session.car.vx,g.front.session.car.vy);
 // Identical counterpart ID, but a clear lateral interruption in the original approach.
 place(g.front,g.r,frontS,speed,2.6);step(g.r,1);
 place(g.front,g.r,g.front.session.s,speed);
 const hits=impacts(g,90);
 assert.ok(hits.some(e=>e.impulse*2/1.10>=18));
 assert.equal(sportingReviewOf(g.r,g.rear.id),null);
});

// 2026-12-19 damage trial request item 1: brake changes 1/3/5/10/20 ticks before impact, each checked separately.
// A brake that still leaves a severe impact keeps the evidence; one that brings the impact out of the severe band is not punished.
test('last 1/3/5/10/20 brake ticks: evidence kept while still severe, never erased by a late pedal edge',()=>{
 const rows=[];
 for(const n of [1,3,5,10,20]){
  const {first,review}=pedalTrace(t=>t>55-n?brake:throttle);
  const m=first?first.impulse*2/1.10:0;
  rows.push([n,first?.tick??null,Math.round(m*100)/100,review?.seconds??null]);
  if(!first)continue;
  if(m>=18)assert.equal(review?.seconds,1,'still severe after '+n+' brake ticks');
  else if(m<9)assert.equal(review,null,'light impact after '+n+' brake ticks');
 }
 // every brake trace must be classified; none may silently lose a severe decision
 assert.equal(rows.length,5,JSON.stringify(rows));
 console.log('brake rows [ticks, hitTick, closing, seconds]', JSON.stringify(rows));
});
