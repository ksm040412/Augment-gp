import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createAiDriver,planPass,BASE_PLAN,AI_STYLES,AI_BASIC,AI_PASS,COMPETITION_V3_POLICIES} from '../js/sim/ai.js';
import {DEFAULT_CAR} from '../js/sim/params.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const self=(s,u,lateral=0,extra={})=>({...poseAt(track,s),s,forward:u,lateral,steer:0,yaw:0,surface:'asphalt',started:true,lap:1,...extra});
const car=(id,ds,lateral,speed,extra={})=>({id,ds,lateral,speed,rate:speed,space:Math.sign(ds)*Math.max(0,Math.abs(ds)-4.9),aligned:true,rel:0,...extra});
const back=lane=>({...BASE_PLAN,mode:'back',lane,side:1,dir:1,dirTick:0,modeTick:0});
const style=policy=>({...AI_STYLES.attack,formationTicks:60,recoveryV3:policy});
function advance(policy,v,traffic,lead,previous,tick){
  const diagnostics={reasons:new Set()};
  const plan=planPass(track,DEFAULT_CAR,v,traffic,lead,previous,tick,1,AI_BASIC,AI_PASS,style(policy),diagnostics);
  return {plan,diagnostics};
}

test('C permits a gradual return only when the predicted swept space is clear despite a broad forward veto',()=>{
  const v=self(100,38,3.8),other=car('centre',21,-0.3,49),last=back(3.8);
  const base=advance(null,v,[other],null,last,120);
  const c=advance('C',v,[other],null,last,120);
  assert.equal(base.plan.lane,3.8);
  assert.equal(c.diagnostics.recovery.aheadBlocked,true);
  assert.equal(c.diagnostics.recovery.sweptRisk,false);
  assert.equal(c.diagnostics.recovery.released,true);
  assert.ok(c.plan.lane<3.8 && c.plan.lane>=3.8-AI_PASS.rate/60);
  assert.equal(last.lane,3.8);
});
test('C retains existing hold delay, side and rear protection, true overlap and spin fallback',()=>{
  const v=self(100,38,3.8),opening=car('centre',21,-0.3,49),last=back(3.8);
  const examples=[
    [v,[opening],40,'holdDelay'],
    [v,[opening,car('flank',2,1.8,38)],120,'flank'],
    [v,[opening,car('fast-rear',-22,0,56)],120,'sweptRisk'],
    [v,[car('same-speed',20,0,38)],120,'sweptRisk'],
    [v,[car('wrong-way',17,0,-40,{aligned:false,rel:Math.PI}),opening],120,'sweptRisk'],
    [self(100,38,3.8,{yaw:0.8}),[opening],120,null],
    [self(100,38,3.8,{surface:'grass'}),[opening],120,null],
  ];
  for(const [state,traffic,tick,key] of examples){
    const {diagnostics,plan}=advance('C',state,traffic,null,last,tick);
    assert.equal(diagnostics.recovery.released,false);
    if(key)assert.equal(diagnostics.recovery[key],true,key);
    if(!key)assert.equal(diagnostics.recovery.state,'fallback');
    if(!key||key==='holdDelay')assert.ok(plan.lane>3.7);
  }
});
test('D adopts a settled offset, can look from it, and never treats a plan as confirmed overtake',()=>{
  const v=self(100,38,1.125),last=back(1.125),leader=car('new-rival',24,0,31),pin=car('left-pin',-7,-1.9,38);
  const observations=(policy,rear=false,override=v)=>{
    let plan=last;const records=[];
    for(let tick=96;tick<=115;tick++){
      const result=advance(policy,override,rear?[leader,pin,car('fast-rear',-18,3,62)]:[leader,pin],leader,plan,tick);
      records.push(result.diagnostics);plan=result.plan;
    }
    return records;
  };
  const base=observations(null),adopt=observations('D');
  assert.ok(base.some(d=>d.recovery.passDeniedByBack));
  assert.ok(base.every(d=>!d.attempted));
  assert.ok(adopt[0].recovery.flank && adopt[0].recovery.aheadBlocked && adopt[0].recovery.laneViable);
  assert.ok(adopt.slice(0,12).every(d=>d.recovery.positionSettled && !d.attempted));
  assert.equal(adopt[12].recovery.maneuver,'new-pass');
  assert.equal(adopt[12].target,'new-rival');
  assert.equal(adopt[12].reasons.has('completion'),false);
  const occupied=observations('D',true);
  assert.ok(occupied.every(d=>!d.attempted));
  assert.ok(occupied.some(d=>d.reasons.has('rear-approach')));
  assert.ok(observations('D',false,{...v,steer:0.6}).every(d=>!d.recovery?.adopted && !d.attempted));
});
test('D retains same-opponent cooldown, takes a now-clear centre return and evicts stale hold on squeeze',()=>{
  const v=self(100,38,1.125),leader=car('failed',24,0,31),pin=car('pin',-7,-1.9,38);
  const last={...back(1.125),offsetHold:{lane:1.125,startTick:90},retryTarget:'failed',retryUntil:150,press:35,held:'failed'};
  const retry=advance('D',v,[leader,pin],leader,last,120);
  assert.equal(retry.plan.mode,'back');
  assert.equal(retry.diagnostics.recovery.rivalEligible,false);
  const clear=advance('D',v,[],null,last,121);
  assert.ok(clear.plan.lane<last.lane);
  assert.equal(clear.plan.offsetHold,undefined);
  assert.equal(clear.diagnostics.recovery.state,'returning');
  const side=advance('D',v,[car('two',0,1.8,38)],null,last,122);
  assert.equal(side.plan.offsetHold,undefined);
  assert.equal(side.diagnostics.recovery.laneViable,false);
});
test('Constructor aliases, legacy behavior and V3 repeated peek remain deterministic with/without telemetry',()=>{
  for(const [label,policy] of Object.entries(COMPETITION_V3_POLICIES)){
    const plain=createAiDriver('car-2',track,{aiPolicy:policy,style:'attack'}),events=[];
    const measured=createAiDriver('car-2',track,{aiPolicy:policy,style:'attack',onAiDecision:x=>events.push(x)});
    assert.equal(plain.policy,policy,label);
    for(let tick=1;tick<=135;tick++){
      const state=self(tick===35?990:100,38,tick>35?1.125:0),lead=car(tick<=35?'one':'two',24,0,31),traffic=[lead];
      if(tick>35)traffic.push(car('pin',-7,-1.9,38));
      const input={tick,state,lead,traffic};
      assert.deepEqual(measured.peek(input),measured.peek(input));
      assert.equal(events.length,tick-1);
      assert.deepEqual(plain.next(input),measured.next(input));
      assert.deepEqual(plain.plan,measured.plan);
    }
    assert.equal(events.length,135);
    assert.ok(events.some(e=>e.recovery));
  }
  assert.equal(createAiDriver('car-2',track).policy,undefined);
  assert.equal(createAiDriver('car-2',track,{aiPolicy:'competition-v1'}).policy,'competition-v1');
  assert.equal(createAiDriver('car-2',track,{aiPolicy:'competition-v2'}).policy,'competition-v2');
});
