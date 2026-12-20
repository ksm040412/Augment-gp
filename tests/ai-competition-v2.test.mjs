import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createAiDriver,COMPETITION_V2_POLICIES} from '../js/sim/ai.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const v=(s=100,u=38)=>({...poseAt(track,s),s,forward:u,lateral:0,yaw:0,started:true,lap:1,surface:'asphalt'});
const car=(id,ds,lateral,speed)=>({id,ds,space:Math.sign(ds)*Math.max(0,Math.abs(ds)-4.9),lateral,speed,aligned:true,rate:speed,rel:0});
const opening=(lead,extra=[],state=v())=>({state,lead,traffic:[lead,...extra]});
function play(aiPolicy,views,options={}){
  const result=[],events=[];
  const d=createAiDriver('car-2',track,{pace:1,style:'attack',aiPolicy,...options,
    ...(options.report?{onAiDecision:e=>events.push(e)}:{})});
  for(const [i,o] of views.entries()) {
    const before=events.length,tick=i+1,view={tick,...o};
    const a=d.peek(view);assert.deepEqual(d.peek(view),a);
    assert.equal(events.length,before);
    d.commit();result.push({input:a,plan:d.plan});
  }
  assert.equal(events.length,options.report?views.length:0);
  return {events,result};
}
const repeat=(n,view)=>Array(n).fill(view);
const first=({result})=>result.findIndex(x=>x.plan.mode==='pass')+1;

test('V2 exact aliases, unknown stays on legacy, measured callback never runs in peek',()=>{
  for(const [arm,id] of Object.entries(COMPETITION_V2_POLICIES)){
    assert.equal(createAiDriver('car-2',track,{aiPolicy:id}).policy,id);
    assert.equal(createAiDriver('car-2',track,{aiPolicy:'competition-v2',competitionArm:arm}).policy,id);
  }
  assert.equal(createAiDriver('car-2',track,{aiPolicy:'competition-v21'}).policy,undefined);
  const view=opening(car('same',15,0,38));
  for(const policy of ['legacy','competition-v1',...Object.values(COMPETITION_V2_POLICIES)]){
    const plain=play(policy,repeat(63,view));
    const trace=play(policy,repeat(63,view),{report:true});
    assert.deepEqual(plain.result,trace.result);
    assert.deepEqual(trace.events.map(e=>e.tick),Array.from({length:63},(_,i)=>i+1));
    assert.ok(trace.events.every(e=>Array.isArray(e.flags)&&e.carId==='car-2'));
  }
});
test('Only tactical arms probe a steady equal-speed opportunity; baseline and personality alone follow',()=>{
  const views=repeat(140,opening(car('same',15,0,38)));
  const [a,b,c,d]=['legacy',...Object.values(COMPETITION_V2_POLICIES)].map(p=>first(play(p,views)));
  assert.equal(a,0); assert.equal(c,0); assert.ok(b>0); assert.ok(d>0);
});
test('Actual side/rear/corner denials are observable and do not cause a dangerous maneuver',()=>{
  const leader=car('ahead',24,0,31);
  const blocked=play('competition-v2',repeat(65,opening(leader,[car('left',-18,-3,59),car('right',-18,3,59)])),{report:true});
  assert.equal(first(blocked),0);
  assert.ok(blocked.events.some(e=>e.reason==='rear-approach' && e.opportunity && e.eligible && e.target==='ahead'));
  const corner=play('competition-v2',repeat(65,opening(leader,[],v(990))),{report:true});
  assert.equal(first(corner),0);
  assert.ok(corner.events.some(e=>e.reason==='corner-entry'||e.reason==='leader-not-slower'));
  const side=play('competition-v2',repeat(65,opening(leader,[car('left',2,-3,37),car('right',2,3,37)])),{report:true});
  assert.equal(first(side),0);
  assert.ok(side.events.some(e=>e.flags.includes('side-occupied') || e.reason==='lane-return'));
});
test('A shorter internal retry does not bypass lane settling or rear safety',()=>{
  const views=Array.from({length:180},(_,i)=>opening(car('same',24,0,31),
    i>=140?[car('left',-18,-3,59),car('right',-18,3,59)]:[],v(i===34?990:100)));
  const b=play('competition-v2',views,{competitionGates:{retryTicks:0,returnBeforeRetry:false,strictCorridor:false},report:true});
  assert.equal(b.result[34].plan.retryUntil,95);
  assert.ok(b.events.some(e=>e.hold==='lane-return'));
  assert.ok(b.events.some(e=>e.flags.includes('abort')));
  assert.ok(b.events.slice(35,94).every(e=>!e.attempted));
});

const b='competition-v2';
const staticAborted=(after)=>Array.from({length:190},(_,i)=>{
  if(i===34)return opening(car('same',24,0,31),[],v(990));
  return i<34?opening(car('same',24,0,31)):after(i);
});
const nextAttempt=({events},after=0)=>events.find(e=>e.tick>after&&e.attempted)?.tick??null;
test('Harbor scripted gate: 60-tick retry removes only idle same-target hold',()=>{
  const views=staticAborted(()=>opening(car('same',24,0,31)));
  const original=play(b,views,{report:true}), variant=play(b,views,{report:true,competitionGates:{retryTicks:60}});
  assert.equal(nextAttempt(original,35),185);
  assert.equal(nextAttempt(variant,35),126); // still waits for the safe line to settle
  assert.ok(variant.events.slice(35,94).every(e=>!e.attempted));
});
test('Harbor scripted gate: settled lane may reenter away from traffic, never across approaching rear',()=>{
  const views=(rear)=>staticAborted(()=>opening(car('new',24,0,31),
    [car('left-pin',-7,-1.9,38),...(rear?[car('rear-right',-18,3,62)]:[])],{...v(),lateral:1.125}));
  const variant={report:true,competitionGates:{returnBeforeRetry:false}};
  assert.equal(nextAttempt(play(b,views(false),{report:true}),35),null);
  assert.equal(nextAttempt(play(b,views(false),variant),35),107);
  assert.equal(nextAttempt(play(b,views(true),variant),35),null);
});
test('Harbor scripted gate: front window differs, immediate occupied flank still stops pass',()=>{
  const scenario=blocked=>repeat(55,opening(car('same',24,0,31),
    [car('front',50,3,28),car('rear',-18,-3,59),...(blocked?[car('side',2,3.2,38)]:[])]));
  const variant={report:true,competitionGates:{strictCorridor:false}};
  assert.equal(nextAttempt(play(b,scenario(false),{report:true})),null);
  assert.equal(nextAttempt(play(b,scenario(false),variant)),30);
  assert.equal(nextAttempt(play(b,scenario(true),variant)),null);
});
test('Harbor scripted gate: new exit preparation stages once but does not grant a pass',()=>{
  const scenario=blocked=>repeat(170,opening(car('same',19,0,43),blocked?
    [car('left',-18,-3,65),car('right',-18,3,65)]:[],v(1058,43)));
  const variant={report:true,competitionGates:{exitPrep:true}};
  assert.ok(play(b,scenario(false),{report:true}).events.every(e=>e.mode==='line'));
  const prep=play(b,scenario(false),variant);
  assert.equal(prep.events.find(e=>e.flags.includes('exit-prepared'))?.tick,43);
  assert.ok(prep.events.some(e=>e.mode==='stage'));
  assert.equal(nextAttempt(prep),null);
  assert.ok(play(b,scenario(true),variant).events.every(e=>e.mode!=='stage'&&!e.attempted));
});
