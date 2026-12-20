import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createAiDriver,racingProfileMetrics} from '../js/sim/ai.js';
import {DEFAULT_CAR} from '../js/sim/params.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const state=(s=100,forward=38) => ({...poseAt(track,s),s,forward,lateral:0,yaw:0,surface:'asphalt',started:true,lap:1});
const car=(id,ds,lateral,speed) => ({id,ds,space:Math.sign(ds)*Math.max(0,Math.abs(ds)-4.9),lateral,speed,aligned:true,rate:speed,rel:0});
const lead=car('opponent',15,0,38), clear={state:state(),lead,traffic:[lead]};
const frames=(id,f,n,opts={aiPolicy:'competition-v1'})=>{
  const d=createAiDriver(id,track,{style:'balanced',pace:1,...opts}),a=[];
  for(let tick=1;tick<=n;tick++){
    const view={tick,...(typeof f==='function'?f(tick):f)},before=d.plan;
    const input=d.peek(view);assert.deepEqual(d.peek(view),input);assert.equal(before,d.plan);
    d.commit();a.push({input,plan:d.plan});
  }
  return a;
};
const attempt=a=>a.findIndex(x=>x.plan.mode==='pass')+1;
const trials=difficulty=>({aiPolicy:'competition-v1',difficulty});

test('Unspecified, legacy and unknown policies have identical inputs and plan shape',()=>{
  const base=frames('car-1',clear,130,{});
  for(const aiPolicy of ['legacy','unknown']) assert.deepEqual(base,frames('car-1',clear,130,{aiPolicy,difficulty:'hard'}));
  assert.equal(attempt(base),0);
  assert.equal(createAiDriver('car-1',track).policy,undefined);
  assert.equal(createAiDriver('car-1',track,trials('normal')).policy,'competition-v1');
});
test('Trial probes only after the same slow leader settles; both open flanks blocked prevents the pass',()=>{
  const n=attempt(frames('car-2',clear,130));
  assert.ok(n>30&&n<130);
  const fast=[car('left',-18,-3,59),car('right',-18,3,59)];
  assert.equal(attempt(frames('car-2',{...clear,traffic:[lead,...fast]},145)),0);
  assert.equal(attempt(frames('car-2',{...clear,state:state(990)},145)),0);
  for(const alt of [{surface:'grass'},{started:false}])
    assert.equal(attempt(frames('car-2',{...clear,state:{...clear.state,...alt}},145)),0);
  assert.equal(attempt(frames('car-2',tick=>{
    const leader=car(tick%2?'one':'two',15,0,38);
    return {...clear,lead:leader,traffic:[leader]};
  },145)),0);
});
test('Trial decisions depend on individual driver and difficulty, never on opponent identity',()=>{
  const g=attempt(frames('car-7',clear,145)),b=attempt(frames('car-2',clear,145));
  assert.ok(g>b&&b>0);
  const head=car('rival',24,0,31);
  const v={state:state(),lead:head,traffic:[head]};
  assert.ok(attempt(frames('car-2',v,60,trials('hard')))<attempt(frames('car-2',v,60,trials('easy'))));
  const h=car('car-0',24,0,31);
  for(const [i,f] of frames('car-2',{...v,lead:h,traffic:[h]},60).entries())
    assert.deepEqual(f.input,framesNormal[i].input);
});
const ordinary=car('rival',24,0,31);
const framesNormal=frames('car-2',{state:state(),lead:ordinary,traffic:[ordinary]},60);
test('No defensive weaving under pressure from two rivals; open duel permits only one commitment',()=>{
  const rear=car('opponent',-14,0,69.2),other=car('second-rival',-21,-3.5,67);
  const view={state:state(734,68),lead:null,traffic:[rear]};
  const plans=frames('car-2',view,170).map(x=>x.plan);
  assert.ok(plans.some(p=>p.mode==='defend'));
  assert.equal(plans.filter((p,i)=>p.mode==='defend'&&plans[i-1]?.mode!=='defend').length,1);
  assert.ok(frames('car-2',{...view,traffic:[rear,other]},170).every(x=>x.plan.mode!=='defend'));
});
test('Physical changes reuse cached target profile, not a rebuild each tick; never modify car parameters',()=>{
  const effective=Object.freeze({...DEFAULT_CAR,brakeDecel:DEFAULT_CAR.brakeDecel*0.81});
  const view={state:state(701,63),lead:null,traffic:[],effectiveParams:effective};
  frames('car-4',view,3);
  const a=racingProfileMetrics(track);
  frames('car-4',view,150);
  const b=racingProfileMetrics(track);
  assert.equal(a.builds,b.builds);
  assert.ok(b.hits>a.hits);
});

test('Aborted overtake settles the lane; cooldown keys on the opponent, not the player',()=>{
  const exercise=switchOpponent=>frames('car-2',tick=>{
    const front=car(tick>35&&switchOpponent?'second':'first',24,0,31);
    return {state:state(tick===35?990:100),lead:front,traffic:[front]};
  },205);
  const same=exercise(false),other=exercise(true),aborted=same[34].plan;
  assert.equal(aborted.retryTarget,'first');
  assert.equal(aborted.mode,'back');
  assert.ok(same.slice(35,aborted.retryUntil-1).every(x=>x.plan.mode!=='pass'));
  assert.equal(same[aborted.retryUntil-1].plan.target,'first');
  assert.ok(other.slice(35,aborted.retryUntil-1).some(x=>x.plan.target==='second'));
});
