import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
import {AG07_HOLD_RANGE,ag07LaunchPlan,createAG07LaunchSignal} from '../js/ui/ag07-launch.js';
import {ag07Ahead} from '../js/ui/ag07-ahead.js';
import {buildTrack} from '../js/sim/track.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {grantTrialAugment,augmentationView} from '../js/sim/augment.js';
import {lightsAt,START_LIGHTS,goTickOf,stepRace} from '../js/sim/race.js';

const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const json=p=>JSON.parse(read(p));
const official=json('data/tracks.json');
const practice=json('data/ag07-courses.json');
const harbor=buildTrack(official.tracks['harbor-ring']);
const plan=seed=>ag07LaunchPlan(new URLSearchParams('launchSeed='+seed));
const clocked=lights=>createRaceLoop(harbor,{lights}).race;
const sha=p=>createHash('sha256').update(read(p)).digest('hex');

test('approved V10 and cockpit data are exact, apart from the additive evolution cue',()=>{
  // Pin the approved engine and existing cues byte-for-byte. The new cue
  // must be present once and is the only allowed difference in this module.
  const extra=' evolution:[523.25,1046.5,.19,.06],';
  const audio=read('js/ui/ag07-audio.js').toString('utf8').split(extra);
  assert.equal(audio.length,2);
  assert.equal(createHash('sha256').update(audio.join('')).digest('hex'),'0e7deea922833785f3494508b995cd3912a388531ea24d1ff7345abd10e48c7a');
  assert.equal(sha('art/ag07/ag07-cockpit.bin'),'c78ba65aa3b9885cd0ad066186ebb716ddac33a482fc08f60c584df3b3b4a8aa');
  assert.equal(sha('art/ag07/ag07-cockpit.json'),'01e89785531b891a6f9b9590fc35f0855941fe386e16a6865eb295b7c8f2d349');
});

test('ten distinct real courses, legacy Harbor only with approved L05 zones, no external scenery files',()=>{
  assert.deepEqual(Object.keys(official.tracks),['harbor-ring']);
  assert.equal(practice.unit,'m');
  assert.equal(AG07_COURSES.length,10);
  assert.equal(new Set(AG07_COURSES.map(c=>c.id)).size,10);
  assert.deepEqual(new Set(AG07_COURSES.slice(1).map(c=>c.id)),new Set(Object.keys(practice.tracks)));
  assert.deepEqual(official.tracks['harbor-ring'].l05PowerZones.map(z=>[z.brakeStart,z.brakeEnd,z.exitS]),[[780,900,1100],[2020,2100,2290]]);
  for(const {id} of AG07_COURSES.slice(1)){
    assert.equal(practice.tracks[id].l05PowerZones,undefined);
    const t=buildTrack(practice.tracks[id]);
    assert.ok(t.length>2000&&t.checkpoints.length===16,id);
    const b=read('art/ag07/courses/'+id+'.glb');
    assert.equal(b.toString('ascii',0,4),'glTF');
    assert.equal(b.readUInt32LE(4),2);
    assert.equal(b.readUInt32LE(8),b.length);
    const manifest=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    assert.ok(manifest.buffers.every(x=>!x.uri));
    assert.ok((manifest.images??[]).every(x=>!x.uri));
  }
});

test('bounded replayable launch timing, no change to legacy default',()=>{
  const holds=new Set(Array.from({length:8192},(_,seed)=>plan(seed).holdTicks));
  assert.deepEqual([...holds].sort((x,y)=>x-y),Array.from({length:61},(_,i)=>i+42));
  assert.deepEqual(AG07_HOLD_RANGE,{min:42,max:102});
  assert.equal(plan(59).goTick,360);assert.equal(plan(86).goTick,402);
  assert.equal(goTickOf(clocked(undefined).lights),goTickOf(START_LIGHTS));
  assert.equal(ag07LaunchPlan(new URLSearchParams(),null).source,'fallback');
});

test('exactly one cue per original red edge; no initial GO sound and no late backlog',()=>{
  const launch=plan(86);
  const r={lights:launch.lights,tick:0};
  const all=createAG07LaunchSignal(launch),late=createAG07LaunchSignal(launch);
  const heard=[],heardLate=[];
  for(;r.tick<=launch.goTick+5;r.tick++){
    const state={tick:r.tick,lights:lightsAt(r)};
    const a=all.take(state,{audible:true}),b=late.take(state,{audible:r.tick>180});
    if(a)heard.push(a.tick);
    if(b)heardLate.push(b.tick);
    assert.equal(all.take(state,{audible:true}),null);
  }
  assert.deepEqual(heard,[60,120,180,240,300]);
  assert.deepEqual(heardLate,[240,300]);
  assert.equal(all.status().goSeen,true);
  assert.equal(all.status().redDelivered,5);
});

test('same 8-car state after true GO; C02 begins on the next committed tick',()=>{
  const a=clocked(plan(59).lights),b=clocked(plan(86).lights);
  const pos=r=>r.cars.map(c=>[c.id,c.session.car.x,c.session.car.y,c.session.car.heading,c.session.car.vx,c.session.car.vy,c.session.lap]);
  const grid=pos(a);
  assert.deepEqual(pos(b),grid);
  assert.equal(grantTrialAugment(a,'car-0','C02'),true);
  assert.equal(grantTrialAugment(b,'car-0','C02'),true);
  for(const r of [a,b]){
    const go=goTickOf(r.lights);
    while(r.tick<go){stepRace(r);assert.deepEqual(pos(r),grid);}
    assert.equal(lightsAt(r).phase,'go');
    const boost=augmentationView(r,'car-0').cards[0].progress[0];
    assert.deepEqual([boost.startsAt,boost.remainingTicks],[go+1,360]);
  }
  for(let i=0;i<90;i++){stepRace(a);stepRace(b);assert.deepEqual(pos(a),pos(b));}
});

test('real ahead progress across seam; rank is authoritative, never a guessed time',()=>{
  const L=harbor.length, track={length:L,heading:[0]};
  const car=(s)=>({session:{started:true,s,index:0,car:{vx:15,vy:0}}});
  const args={track,carId:'car-0',byId:{'car-0':car(L-5),'car-1':car(3)},
    raceInfo:{lights:{phase:'go'},position:2,standings:[
      {id:'car-1',position:1,progress:L+3},{id:'car-0',position:2,progress:L-5},
    ]}};
  assert.deepEqual(ag07Ahead(args),{kind:'distance',metres:8,id:'car-1'});
  args.byId['car-1'].ghost=true;
  assert.deepEqual(ag07Ahead(args),{kind:'none'});
  args.byId['car-1'].ghost=false;
  args.byId['car-1'].session.car.vx=-1;
  assert.deepEqual(ag07Ahead(args),{kind:'none'});
});
