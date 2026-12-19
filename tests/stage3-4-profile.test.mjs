import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiDecide, AI_BASIC, racingProfileMetrics } from '../js/sim/ai.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { buildTrack, poseAt } from '../js/sim/track.js';

const source=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring'];
const make=()=>buildTrack(source);
function state(track,s=852,forward=62){
  const p=poseAt(track,s);
  return {...p,s,lateral:0,forward,yaw:0};
}
const decide=(t,p,cfg=AI_BASIC,pace=1)=>aiDecide(t,p,state(t),cfg,pace);

test('profile key only uses exact effective vmax, corner grip, braking, and pace',()=>{
  const track=make(), base={...DEFAULT_CAR}, acc={...base,engineAccel:base.engineAccel*1.35}, braking={...base,brakeDecel:base.brakeDecel*1.15}, grip={...base,grip:base.grip*.88}, vmax={...base,vmax:base.vmax*1.10};
  const baseline=decide(track,base);
  assert.deepEqual(decide(track,{...base}),baseline);
  decide(track,acc);
  decide(track,{...base,offTrackDragScale:0.5});
  assert.equal(racingProfileMetrics(track).builds,1);
  const b=decide(track,braking),g=decide(track,grip),v=decide(track,vmax);
  // Cached decisions equal a different freshly-built track's answers, with
  // boosts applied to the actual committed vehicle, not to some stale profile.
  assert.deepEqual(decide(track,{...braking}),b);
  assert.deepEqual(decide(track,{...grip}),g);
  assert.deepEqual(decide(track,{...vmax}),v);
  assert.deepEqual(b,decide(make(),braking));
  assert.deepEqual(g,decide(make(),grip));
  assert.deepEqual(v,decide(make(),vmax));
  assert.notDeepEqual(g,baseline);
  decide(track,base,{...AI_BASIC,cornerMargin:AI_BASIC.cornerMargin-Number.EPSILON});
  decide(track,base,{...AI_BASIC,racingBrakeMargin:AI_BASIC.racingBrakeMargin-Number.EPSILON});
  decide(track,base,AI_BASIC,1-Number.EPSILON);
  assert.deepEqual(racingProfileMetrics(track),{requests:13,hits:6,builds:7,evictions:0,size:7,limit:96});
});

test('hard per-track LRU bound, recency, and detached counters',()=>{
  const track=make(), other=make();
  const base={...DEFAULT_CAR};
  const empty=racingProfileMetrics(track);
  assert.equal(empty.size,0);
  for(let i=0;i<empty.limit;i++)decide(track,{...base,vmax:base.vmax+i});
  decide(track,{...base}); // keep key zero hot before overflowing
  decide(track,{...base,vmax:base.vmax+empty.limit});
  const full=racingProfileMetrics(track);
  assert.equal(full.size,empty.limit);
  assert.equal(full.evictions,1);
  decide(track,{...base}); // key zero survives
  decide(track,{...base,vmax:base.vmax+1}); // least-recent key evicted
  assert.equal(racingProfileMetrics(track).builds,empty.limit+2);
  assert.equal(racingProfileMetrics(other).requests,0);
  assert.equal(empty.requests,0);
  assert.ok(Object.isFrozen(full));
});

test('forward profile sharing does not hide the real current acceleration or braking from pedals',()=>{
  const track=make(), base={...DEFAULT_CAR}, boost={...base,engineAccel:base.engineAccel*1.35};
  let sawThrottle=false, sawBrake=false;
  for(let s=16;s<track.length;s+=11){
    const v=state(track,s,73);
    const before=aiDecide(track,base,v),after=aiDecide(track,boost,v);
    if(before.throttle!==after.throttle){assert.ok(after.throttle<before.throttle);sawThrottle=true;}
    if(before.brake>0)sawBrake=true;
    assert.equal(before.brake,after.brake);
  }
  assert.ok(sawThrottle&&sawBrake);
  assert.equal(racingProfileMetrics(track).builds,1);
});
