import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRaceResumeCountdown, RACE_PREP_MS, RACE_GO_MS } from '../js/ui/race-resume-countdown.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { buildTrack } from '../js/sim/track.js';
import { grantTrialAugment, augmentationView } from '../js/sim/augment.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
test('only 3/5/7 start: exact 2, 1, GO transitions, edge once, 500ms of visible GO',()=>{
  const c=createRaceResumeCountdown();
  for(const n of [0,1,2,4,6,8,10,undefined])assert.equal(c.start(n,2000),false);
  for(const [i,lap] of [3,5,7].entries()){
    const t=3000+i*10000;
    assert.equal(c.start(lap,t),true);
    assert.equal(c.start(lap+2,t+5),false);
    assert.deepEqual(c.snapshot(),{holding:true,lap,label:'2',remainingMs:2000});
    for(const [dt,label] of [[0,'2'],[999.999,'2'],[1000,'1'],[1999.999,'1']]){
      assert.equal(c.advance(t+dt,true),false);assert.equal(c.label,label);
    }
    assert.equal(c.advance(t+RACE_PREP_MS,true),true);assert.equal(c.holding,false);assert.equal(c.label,'GO');
    assert.equal(c.advance(t+RACE_PREP_MS+RACE_GO_MS-0.001,true),false);assert.equal(c.label,'GO');
    assert.equal(c.advance(t+RACE_PREP_MS+RACE_GO_MS,true),false);assert.equal(c.label,null);
  }
});
test('second interruption starts a new 2s epoch after safe restoration; GO-only decoration never blocks',()=>{
  const c=createRaceResumeCountdown();
  c.start(5,0);
  assert.equal(c.advance(1500,true),false);assert.equal(c.label,'1');
  c.interrupt();
  assert.deepEqual(c.snapshot(),{holding:true,lap:5,label:null,remainingMs:2000});
  assert.equal(c.advance(90000,false),false);
  assert.equal(c.advance(110000,true),false);assert.equal(c.label,'2');
  assert.equal(c.advance(111800,false),false);assert.equal(c.label,null);
  assert.equal(c.advance(150000,true),false);assert.equal(c.label,'2');
  assert.equal(c.advance(151999,true),false);assert.equal(c.label,'1');
  assert.equal(c.advance(152000,true),true);assert.equal(c.label,'GO');
  c.interrupt();
  assert.deepEqual(c.snapshot(),{holding:false,lap:null,label:null,remainingMs:0});
  assert.equal(c.advance(200000,true),false);
  assert.deepEqual(createRaceResumeCountdown().snapshot(),c.snapshot());
});
const state=d=>JSON.stringify({
  tick:d.race.tick, standings:d.raceInfo().standings, rng:d.race.aiRng.state, inputs:d.lastFrame,
  contact:d.race.contact.log, overtakes:d.race.overtakes.log,
  cars:d.race.cars.map(car=>[car.id,car.session,augmentationView(d.race,car.id)]),
});
function exercise(hz){
  const d=createRaceLoop(track);
  const c=createRaceResumeCountdown();
  assert.equal(grantTrialAugment(d.race,'car-0','L06'),true);
  assert.equal(grantTrialAugment(d.race,'car-0','L05'),true);
  for(let i=0;i<=450;i++){d.setInput({throttle:1});d.frame(i*1000/60,true);}
  c.start(3,10000);
  const before=state(d);
  for(let i=0;i<2*hz;i++){
    const now=10000+i*1000/hz;
    assert.equal(c.advance(now,true),false);
    assert.equal(d.frame(now,!c.holding),0);
    assert.equal(state(d),before);
  }
  assert.equal(c.advance(12000,true),true);
  d.show();d.clearTap();d.setInput({steer:0.22,throttle:1,brake:0.25,steerHeld:true});
  assert.equal(d.frame(12000,true),0);
  assert.equal(state(d),before);
  for(let i=1;i<=hz;i++)d.frame(12000+i*1000/hz,true);
  assert.equal(d.race.tick,510);
  assert.deepEqual([d.lastFrame.steer,d.lastFrame.throttle,d.lastFrame.brake],[0.22,1,0.25]);
  return state(d);
}
test('full 8-car/effect state holds and exact 60 vs 30 render produces same 60Hz steps after GO',()=>{
  assert.equal(exercise(30),exercise(60));
});
