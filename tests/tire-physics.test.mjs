import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createRace,setDriver,stepRace,raceView,raceStandings,tireRaceReady} from '../js/sim/race.js';
import {createAiDriver,racingProfileMetrics} from '../js/sim/ai.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {createSession} from '../js/sim/session.js';
import {DEFAULT_CAR} from '../js/sim/params.js';
import {grantAugment,grantTrialAugment,prepareAugmentStep,drawAugmentIndex} from '../js/sim/augment.js';
import {enableDamage,applyDamage,damagedParams,reduceDamage} from '../js/sim/damage.js';
import {enableTires,isCompound,tireSpec,tireView,tireState,tireSnapshot,recordTireTravel} from '../js/sim/tires.js';

const tracks=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks;
const track=buildTrack(tracks['harbor-ring']);
const ride=(chosen='soft',setup={},course=track,opts={})=>{
  const r=createRace(course,{startLights:false,...setup});
  if(chosen)enableTires(r,{playerCompound:chosen,...opts});
  return r;
};
const view=(r,id='car-0')=>tireView(r,id);
const row=(r,id='car-0')=>tireState(r).byId[id];
const setHuman=(r,id='car-0')=>{const d=createHumanDriver(id);setDriver(r,id,d,{log:false});return d;};
const rolled=(r,n)=>{for(let i=0;i<n;i++)stepRace(r);};
const near=(actual,expected,eps=1e-10)=>assert.ok(Math.abs(actual-expected)<eps,`${actual} != ${expected}`);
function place(r,id,s,speed,lateral=0,headingOffset=0){
  const c=r.byId[id],ss=c.session=createSession(r.track,{carId:id,start:{s,lateral}});
  ss.started=true;ss.wallContact=Infinity;
  const h=poseAt(r.track,s).heading+headingOffset;
  Object.assign(ss.car,{heading:h,vx:speed*Math.cos(h),vy:speed*Math.sin(h)});
}
test('one race-local pre-start fitting; no inherited or mid-race replacement; snapshot detached',()=>{
  for(const bad of ['__proto__','constructor',null,'S'])assert.equal(isCompound(bad),false);
  assert.equal(tireRaceReady(),true);
  const r=ride(null);assert.equal(view(r),null);assert.equal(tireSnapshot(r),null);
  for(const opts of [{compound:'bad'},{compound:'soft',profile:'toString'},{compound:'soft',round:11},
    {compound:'hard',playerCompound:'soft'}])assert.throws(()=>enableTires(r,opts),RangeError);
  enableTires(r,{compound:'medium'});assert.equal(view(r).remaining,100);
  assert.throws(()=>enableTires(r,{compound:'medium'}),RangeError);
  const snap=tireSnapshot(r);snap.byId['car-0'].wear=100;assert.equal(view(r).wear,0);
  const empty=ride(null);stepRace(empty);assert.throws(()=>enableTires(empty,{compound:'hard'}),RangeError);
  assert.equal(view(ride('hard')).wear,0);
});
test('AI selection per seed/track/team: independent from player, control, motorsport RNG and grid iteration',()=>{
  const a=ride('soft',{},track,{seasonSeed:791,round:5}),b=ride('hard',{},track,{seasonSeed:791,round:5}),off=ride(null);
  const picks=r=>r.cars.filter(c=>!c.isPlayer).map(c=>view(r,c.id).compound);
  assert.deepEqual(picks(a),picks(b));assert.ok(new Set(picks(a)).size>1);
  const profiles=new Set();
  for(let i=9;i<22;i++)profiles.add(picks(ride('soft',{},track,{seasonSeed:i})).join());
  assert.ok(profiles.size>5);
  assert.deepEqual(a.aiRng,off.aiRng);
  for(const id of ['race','car-0','car-3'])assert.equal(drawAugmentIndex(a,id,999),drawAugmentIndex(off,id,999));
  const r=createRace(track,{startLights:false});r.cars.reverse();enableTires(r,{playerCompound:'hard',seasonSeed:791,round:5});
  for(const c of b.cars)assert.equal(view(b,c.id).compound,view(r,c.id).compound);
});
test('normalised distance all ten tracks, load-only extra, continuous monotone interpolation to finite residual performance',()=>{
  for(const def of Object.values(tracks))for(const type of ['soft','medium','hard']){
    const t=buildTrack(def),r=ride(type,{},t),x=row(r),s=tireSpec(type);
    let prevG=s.freshGrip,prevW=0;
    for(let i=0;i<110;i++){recordTireTravel(x,t.length*.1,0,0,DEFAULT_CAR);
      near(x.wear,Math.min(100,(i+1)*s.wearPerLap*.1));assert.ok(x.gripBp/100<=prevG);
      assert.ok(x.wear>=prevW);prevG=x.gripBp/100;prevW=x.wear;
    }
    recordTireTravel(x,t.length*40,0,0,DEFAULT_CAR);
    assert.equal(x.wear,100);assert.equal(x.gripBp/100,s.wornGrip);assert.equal(x.brakeBp/100,s.wornBrake);
  }
  const calm=ride('medium'),loaded=ride('medium');
  for(const [r,load] of [[calm,0],[loaded,1]])recordTireTravel(row(r),track.length,load*DEFAULT_CAR.grip,load*DEFAULT_CAR.brakeDecel,DEFAULT_CAR);
  near(view(loaded).wear/view(calm).wear,1.53);assert.equal(view(loaded).distanceM,view(calm).distanceM);
});
test('zero wear while stopped/locked/finished, no backwards wear credit or wear on a recovery teleport',()=>{
 const r=ride('soft',{startLights:true}),d=setHuman(r);d.setInput({throttle:1});rolled(r,360);assert.equal(view(r).wear,0);
 rolled(r,150);const before=view(r);assert.ok(before.wear>0);d.setInput({recover:1});stepRace(r);
 assert.equal(r.byId['car-0'].session.recoveries,1);assert.deepEqual(view(r),before);
 d.setInput({brake:1});rolled(r,50);assert.equal(view(r).distanceM,before.distanceM);
 const c=r.byId['car-0'];c.finished=true;d.setInput({throttle:1});rolled(r,15);assert.deepEqual(view(r),before);
});
test('actual contact and wall motion still wears; overlap solver, impulses and recovery do not add wear distance',()=>{
 const hit=ride('medium'),control=ride('medium',{contacts:false});
 for(const r of [hit,control]){
   place(r,'car-0',450,54,-.4);place(r,'car-1',454.6,25,.1);
   stepRace(r);
 }
 assert.ok(hit.contact.log.some(e=>e.type==='start'&&e.impulse>0));
 assert.ok(view(hit).wear>0);assert.equal(view(hit).distanceM,view(control).distanceM);
 const still=ride('medium');place(still,'car-0',450,0,0);place(still,'car-1',451,0,0);stepRace(still);
 assert.equal(view(still).wear,0);assert.equal(view(still,'car-1').wear,0);
 const wall=ride('medium');const s=60,p=poseAt(track,s);
 place(wall,'car-0',s,40,p.halfWidth+track.grass-1-0.02,Math.PI/4);
 stepRace(wall);assert.ok(wall.byId['car-0'].session.wallHit);
 assert.ok(view(wall).distanceM>0 && view(wall).distanceM<40/60);
});
test('all additive card/tyre stats are clamped once, then damage; no vmax/engine bonus or instantaneous repair',()=>{
 let r=ride('soft'),ss=r.byId['car-0'].session;
 grantAugment(r,'car-0',{id:'ProofCard',effects:[
  {kind:'stat',stat:'grip',bp:2500},{kind:'stat',stat:'brakeDecel',bp:2900}]});
 let p=prepareAugmentStep(r,1,raceStandings).rows.find(x=>x).params;
 near(p.grip,ss.params.grip*1.30);near(p.brakeDecel,ss.params.brakeDecel*1.30);
 assert.equal(p.engineAccel,ss.params.engineAccel);assert.equal(p.vmax,ss.params.vmax);
 enableDamage(r);applyDamage(r,'car-0','frontWing',100);near(damagedParams(r,'car-0',p).grip,p.grip*.85);
 const tireBefore=view(r);reduceDamage(r,'car-0',30);assert.deepEqual(view(r),tireBefore);
 // +40% card minus worn soft's 6% -> still +30%, not 'clamp to 30 then subtract 6'.
 r=ride('soft');recordTireTravel(row(r),track.length*12,0,0,DEFAULT_CAR);
 grantAugment(r,'car-0',{id:'OverCap',effects:[{kind:'stat',stat:'grip',bp:4000},{kind:'stat',stat:'brakeDecel',bp:-1900}]});
 p=prepareAugmentStep(r,1,raceStandings).rows.find(x=>x).params;
 near(p.grip,DEFAULT_CAR.grip*1.30);near(p.brakeDecel,DEFAULT_CAR.brakeDecel*.8);
});
test('real AI responds to tire grip/braking; profile caching and 30/60Hz render-independent wheel history',()=>{
 function run(frameTicks){
   const t=buildTrack(tracks['harbor-ring']),r=ride('soft',{contacts:false},t),c=r.byId['car-0'];
   const ai=createAiDriver(c.id,t);let p0=null,pend=null;
   const peek=ai.peek;ai.peek=(v)=>{p0??=v.effectiveParams;pend=v.effectiveParams;return peek(v);};
   setDriver(r,c.id,ai,{log:false});
   for(let i=0;i<7200;i+=frameTicks)rolled(r,frameTicks);
   near(p0.grip,DEFAULT_CAR.grip*1.08);assert.ok(pend.grip<p0.grip);
   const m=racingProfileMetrics(t);assert.ok(m.builds<60 && m.requests>m.builds*20,JSON.stringify(m));
   return {state:raceView(r),tires:tireSnapshot(r)};
 }
 assert.deepEqual(run(2),run(1));
});
test('OFF bit-identical 30 snapshots of an 8-car 3,600-tick augmented race from official main 21cf414',()=>{
 const r=createRace(track,{seed:23891});
 for(const c of r.cars)setDriver(r,c.id,createAiDriver(c.id,track),{log:false});
 grantTrialAugment(r,'car-0','C01');grantTrialAugment(r,'car-5','L02');
 const snapshots=[];for(let i=0;i<3600;i++){stepRace(r);if(i%120===119)snapshots.push(raceView(r));}
 assert.equal(createHash('sha256').update(JSON.stringify(snapshots)).digest('hex'),'c9e04a899a6d42d00978b9a1d1b610968e5f9c00f0c593e878f472ccee108d64');
});
test('real inputs at the same Harbor straight: hard turning / service braking vs smooth driving, distance-normalized',()=>{
 const rates=[];
 for(const [steer,brake] of [[.15,.25],[0,1],[1,0],[1,1]]){
   const r=ride('soft',{contacts:false});
   place(r,'car-0',350,55.5);const d=setHuman(r);d.setInput({steer,brake});
   while(view(r).distanceM<15 && r.tick<50)stepRace(r);
   const v=view(r);assert.ok(v.distanceM>=15 && v.distanceM<16);
   rates.push(v.wear/v.distanceM*1000);
 }
 near(rates[1]/rates[0],1.18);
 assert.ok(rates[2]>rates[0]*1.1 && rates[3]>rates[1]);
 assert.ok(rates[3]/rates[0]<1.53);
});

test('A/B/C share all handling endpoints, and only B/C medium preserve unforced late-life headroom',()=>{
  const types=['soft','medium','hard'];
  const rates={balanced:[12,10,7],'wear-b':[11,8.5,7],'wear-c':[11.5,9,7]};
  for(const [profile,rate] of Object.entries(rates))for(const [i,type] of types.entries()){
    const {wearPerLap,...stats}=tireSpec(type,profile);
    const {wearPerLap:_,...baseline}=tireSpec(type);
    assert.deepEqual(stats,baseline);
    assert.equal(wearPerLap,rate[i]);
    const r=ride(type,{},track,{profile});
    recordTireTravel(row(r),track.length*10,0,0,DEFAULT_CAR);
    near(view(r).remaining,Math.max(0,100-10*rate[i]));
    const observed=tireView(r,'car-0');
    assert.equal(observed.lateralDistanceM,0);
    assert.equal(observed.brakeDistanceM,0);
    recordTireTravel(row(r),track.length*2,DEFAULT_CAR.grip,DEFAULT_CAR.brakeDecel,DEFAULT_CAR);
    near(view(r).lateralDistanceM,track.length*.7);
    near(view(r).brakeDistanceM,track.length*.36);
    near(view(r).loadDistanceM,view(r).lateralDistanceM+view(r).brakeDistanceM);
    assert.equal(Object.hasOwn(tireSnapshot(r).byId['car-0'],'brakeDistanceM'),false);
  }
});
