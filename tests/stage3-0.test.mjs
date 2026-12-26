import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createRace, setDriver, stepRace, raceStandings, RIVAL_IDS } from '../js/sim/race.js';
import { createAiDriver } from '../js/sim/ai.js';
import { createRaceFinish, getRaceResult } from '../js/sim/race-results.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { augmentationView, drawAugmentIndex, grantAugment, finishedAugmentIds } from '../js/sim/augment.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const race = (opts={}) => createRace(track, { contacts:false, startLights:false, ...opts });
const stat = (stat, bp) => ({ kind:'stat', stat, bp });
const timer = (trigger, durationTicks, bp=400) => ({ kind:'timed', stat:'engineAccel', bp, trigger, durationTicks });
const growth = (trigger, maxSteps=2) => ({ kind:'growth', stat:'vmax', bp:300, trigger, maxSteps });
const card = (id, ...effects) => ({id, effects});
const carA = 'car-1', carB = 'car-2';
const ad = (r, id=carA) => augmentationView(r, id);
const many = (r, n) => { for (let i=0; i<n; i++) stepRace(r); };
function driver(r, id, fn=() => ({ throttle:1 })) {
  return setDriver(r, id, {
    carId:id, type:'fixture', peek(view) { return makeInputFrame({ carId:id, tick:view.tick, seq:view.tick, ...fn(view) }); },
    commit(){}, release(){},
  });
}
function place(r, id, s, speed, lateral=0, lap=0) {
  const c=r.byId[id].session, p=poseAt(track,s), h=p.heading;
  const x=p.x-Math.sin(h)*lateral, y=p.y+Math.cos(h)*lateral;
  Object.assign(c.car,{x,y,heading:h,vx:Math.cos(h)*speed,vy:Math.sin(h)*speed});
  const q=project(track,x,y,p.index);
  let lastCp=track.checkpoints.findLastIndex(cp=>cp<=q.s);
  if(s>track.length-1) lastCp=track.checkpoints.length-1;
  const last=track.checkpoints[lastCp];
  Object.assign(c,{...q,started:true,lap,dist:lap*track.length+q.s,nextCp:(lastCp+1)%track.checkpoints.length,lastCp,
    anchorS:last,anchorDist:lap*track.length+last});
}

test('3-0 clamps after base-relative sum, protects unlisted values and applies to physics exactly once',()=>{
  const r=race(), ref=race(), B=r.byId[carA].session.params, saved={...B};
  const original=card('FixtureA', stat('vmax',2600), stat('engineAccel',7000), stat('grip',-3000), stat('brakeDecel',3100));
  grantAugment(r,carA,original);
  original.effects[0].bp=-90000; // even the caller's original data cannot be changed under a race
  grantAugment(r,carA,card('FixtureB',stat('vmax',400),stat('engineAccel',1000),stat('grip',100),stat('brakeDecel',-50)));
  const expected={...saved,vmax:saved.vmax*1.3,engineAccel:saved.engineAccel*1.5,grip:saved.grip*.8,brakeDecel:saved.brakeDecel*1.3};
  ref.byId[carA].session.params=expected;
  let P;
  driver(r,carA,view=>{ P=view.effectiveParams; return {throttle:1}; });
  driver(ref,carA);
  many(r,120); many(ref,120);
  assert.deepEqual(P,expected);
  assert.ok(Object.isFrozen(P));
  assert.strictEqual(r.byId[carA].session.params,B);
  assert.deepEqual(B,saved);
  assert.deepEqual(DEFAULT_CAR,saved);
  assert.deepEqual(r.byId[carA].session.car,ref.byId[carA].session.car);
  assert.deepEqual(r.byId[carB].session,ref.byId[carB].session);
});

test('3-0 negative and positive modifiers cancel before cap; unchanged stats stay bit-identical',()=>{
  const r=race();
  let p;
  driver(r,carA, v=>{p=v.effectiveParams;return {};});
  grantAugment(r,carA,card('Above',stat('engineAccel',7000),stat('vmax',400)));
  grantAugment(r,carA,card('Below',stat('engineAccel',-3000),stat('vmax',900)));
  stepRace(r);
  assert.equal(p.engineAccel,DEFAULT_CAR.engineAccel*1.4);
  assert.equal(p.vmax,DEFAULT_CAR.vmax*1.13);
  assert.equal(p.grip,DEFAULT_CAR.grip);
});

test('3-0 acquisition reaches stable car ID across grid order, driver handoff and a separate race',()=>{
  const r=race({order:[...RIVAL_IDS].reverse()}), second=race({order:[...RIVAL_IDS].reverse()});
  assert.equal(r.byId[carA].slot,7);
  grantAugment(r,carA,card('One',stat('vmax',900),{kind:'rule',key:'fixture-rule',value:true}));
  setDriver(r,carA,createHumanDriver(carA));
  let p;
  driver(r,carA,v=>{p=v.effectiveParams;return {};});
  stepRace(r);
  assert.equal(p.vmax,DEFAULT_CAR.vmax*1.09);
  assert.deepEqual(ad(r).rules,[{cardId:'One',key:'fixture-rule',value:true}]);
  ad(r).rules[0].value=false;
  assert.ok(ad(r).rules[0].value);
  assert.deepEqual(ad(r,carB).cards,[]);
  assert.deepEqual(ad(second).cards,[]);
});

test('3-0 acquisition timer counts three committed 60Hz ticks including an invalid-frame retry',()=>{
  const r=race();
  grantAugment(r,carA,card('Timed',timer('acquire',3)));
  const samples=[];
  driver(r,carA,v=>{samples.push(v.effectiveParams?.engineAccel);return {};});
  setDriver(r,carB,{carId:carB,type:'invalid',peek(){return null;},commit(){assert.fail();}});
  const before=ad(r);
  assert.throws(()=>stepRace(r));
  assert.equal(r.tick,0);
  assert.deepEqual(ad(r),before);
  driver(r,carB,()=>({}));
  many(r,4);
  assert.deepEqual(samples.slice(1),[DEFAULT_CAR.engineAccel*1.04,DEFAULT_CAR.engineAccel*1.04,DEFAULT_CAR.engineAccel*1.04,undefined]);
  assert.equal(ad(r).cards[0].progress[0].remainingTicks,0);
});

test('3-0 conditions read real lap/surface/rank at tick start and are not persisted',()=>{
  const r=race();
  grantAugment(r,carA,card('Condition',
    {kind:'conditional',stat:'vmax',bp:600,field:'lap',atLeast:3},
    {kind:'conditional',stat:'engineAccel',bp:500,field:'surface',equals:'grass'},
    {kind:'conditional',stat:'brakeDecel',bp:700,field:'position',atLeast:3}));
  place(r,carA,300,0,0,2);
  place(r,carB,370,0,0,2);
  place(r,'car-3',400,0,0,2);
  assert.equal(raceStandings(r).find(c=>c.id===carA).position,3);
  r.byId[carA].session.surface='grass';
  let p;
  driver(r,carA,v=>{p=v.effectiveParams;return {};});
  stepRace(r);
  assert.equal(p.vmax,DEFAULT_CAR.vmax*1.06);
  assert.equal(p.engineAccel,DEFAULT_CAR.engineAccel*1.05);
  assert.equal(p.brakeDecel,DEFAULT_CAR.brakeDecel*1.07);
  place(r,carA,490,0,0,2);
  r.byId[carA].session.surface='asphalt';
  stepRace(r);
  assert.equal(p.engineAccel,DEFAULT_CAR.engineAccel);
  assert.equal(p.brakeDecel,DEFAULT_CAR.brakeDecel);
});

test('3-0 real completed laps start next-tick timer, refresh without stacking, and cap growth',()=>{
  const r=race();
  grantAugment(r,carA,card('LapEffects',timer('lap-complete',4),growth('lap-complete')));
  const samples=[];
  driver(r,carA,v=>{samples.push(v.effectiveParams);return {};});
  const cross=lap=>{place(r,carA,track.length-.3,38,0,lap);stepRace(r);};
  cross(0);
  assert.equal(r.byId[carA].session.lap,1);
  assert.equal(samples[0],undefined);
  assert.equal(ad(r).cards[0].progress[0].startsAt,2);
  stepRace(r);
  assert.equal(samples[1].vmax,DEFAULT_CAR.vmax*1.03);
  cross(1);
  cross(2);
  assert.equal(ad(r).cards[0].progress[0].remainingTicks,4);
  assert.equal(ad(r).cards[0].progress[1].steps,2);
  stepRace(r);
  assert.equal(samples.at(-1).vmax,DEFAULT_CAR.vmax*1.06);
  assert.equal(samples.at(-1).engineAccel,DEFAULT_CAR.engineAccel*1.04);
  many(r,4);
  assert.equal(samples.at(-1).engineAccel,DEFAULT_CAR.engineAccel);
});

test('3-0 an actual confirmed overtake triggers only its passer and only from following tick',()=>{
  const r=race();
  place(r,carA,448,42,-2,0);
  place(r,carB,453,25,2,0);
  grantAugment(r,carA,card('Overtake',timer('overtake',2),growth('overtake')));
  grantAugment(r,carB,card('MirrorFixture',timer('overtake',2)));
  const seen=[];
  driver(r,carA,v=>{seen.push(v.effectiveParams);return {};});
  while (!r.overtakes.log.length && r.tick<85) stepRace(r);
  const pass=r.overtakes.log[0];
  assert.equal(pass.passerId,carA);
  assert.equal(pass.passedId,carB);
  assert.equal(seen.at(-1),undefined);
  assert.equal(ad(r,carB).cards[0].progress[0].remainingTicks,0);
  stepRace(r);
  assert.equal(seen.at(-1).engineAccel,DEFAULT_CAR.engineAccel*1.04);
  assert.equal(seen.at(-1).vmax,DEFAULT_CAR.vmax*1.03);
});

test('3-0 stock AI uses the same effective grip/brake/speed inputs as physics, not an extra pace multiplier',()=>{
  const r=race();
  const expected={...DEFAULT_CAR,brakeDecel:DEFAULT_CAR.brakeDecel*.8,grip:DEFAULT_CAR.grip*1.3,vmax:DEFAULT_CAR.vmax*1.3};
  const tested=createAiDriver(carA,track,{pace:.92}), ref=createAiDriver(carA,track,{pace:.92,carParams:expected});
  grantAugment(r,carA,card('AiParams',stat('brakeDecel',-2000),stat('grip',3000),stat('vmax',3000)));
  place(r,carA,920,39,0,0);
  setDriver(r,carA,{ ...tested,peek(view){
    assert.deepEqual(view.effectiveParams,expected);
    const f=tested.peek(view), {effectiveParams,...unmodified}=view;
    assert.deepEqual(f,ref.peek(unmodified)); ref.commit();
    return f;
  }});
  many(r,120);
  assert.equal(tested.pace,.92);
  assert.deepEqual(r.byId[carA].session.params,DEFAULT_CAR);
});

test('3-0 rejected data and duplicate/surplus acquisition cannot mutate slot or RNG',()=>{
  const r=race();
  assert.throws(()=>grantAugment(r,'__proto__',card('A',stat('grip',3000))));
  assert.throws(()=>grantAugment(r,carA,card('A',stat('vmax',100),stat('offTrackDragScale',-5000))));
  assert.throws(()=>grantAugment(r,carA,card('A',stat('grip',NaN))));
  assert.throws(()=>grantAugment(r,carA,card('A',timer('unrecognized',3))));
  assert.deepEqual(ad(r).cards,[]);
  for(const id of ['A','B','C','D'])assert.equal(grantAugment(r,carA,card(id,stat('grip',1))),true);
  assert.equal(grantAugment(r,carA,card('A',stat('grip',999))),false);
  assert.equal(grantAugment(r,carA,card('E',stat('grip',1))),false);
  assert.equal(r.aiRng.state,race().aiRng.state);
});

test('3-0 draws are deterministic and isolated by race and stable car ID; no mutation on invalid calls',()=>{
  const a=race({seed:42}), b=race({seed:42,order:[...RIVAL_IDS].reverse()}), c=race({seed:43});
  const expected=[], actual=[];
  for(let i=0;i<50;i++){
    const mandatory=drawAugmentIndex(a,'race',2**31+1);
    expected.push([mandatory,drawAugmentIndex(a,carA,61)]);
    drawAugmentIndex(b,carB,61);
    assert.throws(()=>drawAugmentIndex(b,carA,0));
    actual.push([drawAugmentIndex(b,'race',2**31+1), drawAugmentIndex(b,carA,61)]);
  }
  assert.deepEqual(actual,expected);
  assert.notDeepEqual(actual,actual.map(()=>[drawAugmentIndex(c,'race',2**31+1),drawAugmentIndex(c,carA,61)]));
  assert.equal(a.aiRng.state,b.aiRng.state);
  assert.equal(a.aiRng.state,race({seed:42}).aiRng.state);
});

test('3-0 finish clears each live car; frozen classification/reopen is read-only, new race is empty',()=>{
  const r=race({laps:1});
  grantAugment(r,carA,card('EndsFirst',timer('acquire',360)));
  grantAugment(r,'car-0',card('EndsNext',stat('grip',2000)));
  place(r,carA,track.length-.35,35);
  stepRace(r);
  assert.equal(r.byId[carA].finished,true);
  assert.deepEqual(ad(r).cards,[]);
  assert.deepEqual(ad(r).finishedIds,['EndsFirst']);
  assert.equal(ad(r,'car-0').cards.length,1);
  assert.equal(grantAugment(r,carA,card('NoLate',stat('grip',300))),false);
  assert.equal(getRaceResult(r),null);
  for(const c of r.cars) if(!c.finished) place(r,c.id,track.length-.35,35);
  stepRace(r);
  const result=getRaceResult(r);
  assert.equal(result.pointsTotal,39);
  assert.deepEqual(result.entries[0].augments,['EndsFirst']);
  assert.ok(Object.isFrozen(result.entries[0].augments));
  assert.equal(result.entries.filter(e=>e.augments).length,2);
  assert.strictEqual(createRaceFinish(r).snapshot().result,result);
  assert.strictEqual(getRaceResult(r),result);
  assert.equal(ad(r,'car-0').cards.length,0);
  assert.equal(ad(race({laps:1})).finishedIds.length,0);
  assert.throws(()=>drawAugmentIndex(r,'race',5));
});

test('3-0 an exhausted settle retires the rest, archives their cards and clears active state',()=>{
  const r=race({laps:1});
  grantAugment(r,carA,card('Abandoned',timer('acquire',360)));
  place(r,'car-0',track.length-.35,35);
  stepRace(r);
  const finish=createRaceFinish(r,{limitTicks:2});
  assert.equal(finish.snapshot().phase,'settling');
  assert.equal(finish.advance(),2);
  assert.equal(finish.snapshot().phase,'complete');
  const mine=finish.snapshot().result.entries.find(e=>e.carId===carA);
  assert.deepEqual([mine.retired,mine.points,mine.finishTime,mine.augments],[true,[10,8,6,5,4,3,2,1][mine.rank-1],null,['Abandoned']]);
  assert.deepEqual(ad(r).cards,[]);
  assert.deepEqual(finishedAugmentIds(r,carA),['Abandoned']);
  assert.equal(grantAugment(r,carA,card('NotAgain',stat('grip',100))),false);
});

test('3-0 terminal empty races cannot be revived by a later grant or first draw',()=>{
  const r=race({laps:1});
  assert.equal(drawAugmentIndex(r,carA,1),0); // a single possible index never initializes a draw
  place(r,'car-0',track.length-.35,35);
  stepRace(r);
  const finish=createRaceFinish(r,{limitTicks:1});
  assert.equal(finish.advance(),1);
  const {phase,finished,result}=finish.snapshot();
  assert.deepEqual([phase,finished,result.entries.filter(e=>e.retired).length],['complete',1,7]);
  assert.equal(grantAugment(r,carA,card('TooLate',stat('vmax',400))),false);
  assert.throws(()=>drawAugmentIndex(r,carA,2),RangeError);
});
