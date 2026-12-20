import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {DEFAULT_CAR as P} from '../js/sim/params.js';
import {AI_BASIC as cfg,AI_PASS as pc,AI_STYLES,BASE_PLAN,createAiDriver,planPass,predictV4Pass} from '../js/sim/ai.js';
import {createRace,stepRace} from '../js/sim/race.js';
import {isTrialAiPolicy} from '../js/sim/ai-policy.js';
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const self=(s=100,forward=40)=>({...poseAt(track,s),s,forward,lateral:0,yaw:0,steer:0,started:true,surface:'asphalt'});
const car=(id,ds,lateral,speed,other={})=>({id,ds,lateral,speed,rate:speed,space:Math.sign(ds)*Math.max(0,Math.abs(ds)-pc.bodyLength),aligned:true,rel:0,...other});
const direct=car('immediate',19,0,39),head=car('fast-head',36,0,85),pack=[direct,head];
const st={...AI_STYLES.balanced,formationTicks:60,recoveryV3:'D',predictive:true};
function drive({style=st,v=self(),cars=pack,old=BASE_PLAN,lead=direct,p=P}={}){
  let plan=old, tried=[];
  for(let tick=1;tick<=30;tick++){
    const tr={reasons:new Set()};
    plan=planPass(track,p,v,cars,lead,plan,tick,1,cfg,pc,style,tr);
    if (tr.reasons.has('predictive-single')) tried.push({tick,plan});
  }
  return {plan,tried};
}
test('single-opponent launch waits for actual observations, not the pace of the queue head',()=>{
  const old=drive({style:{...st,predictive:false}}), now=drive();
  assert.equal(old.plan.mode,'line');
  assert.equal(now.tried.length,1); assert.equal(now.tried[0].tick,24);
  assert.equal(now.plan.mode,'pass'); assert.equal(now.plan.target,direct.id);
  assert.ok(Math.abs(now.tried[0].plan.lane)<=pc.rate/60);
});
test('an occupied swept lane, approaching rear or unbrakeable corner is not a free route',()=>{
  const blocker=car('flank',1,3,41),rear=car('rear',-18,-3,58);
  assert.equal(drive({cars:[...pack,blocker,rear]}).tried.length,0);
  assert.equal(drive({v:self(885)}).tried.length,0);
  assert.equal(drive({v:{...self(),started:false}}).tried.length,0);
  assert.equal(drive({v:{...self(),yaw:1.2}}).tried.length,0);
  assert.equal(drive({v:{...self(),surface:'grass'}}).tried.length,0);
  assert.equal(drive({old:{...BASE_PLAN,retryTarget:direct.id,retryUntil:200}}).tried.length,0);
});
test('a recent delivered wake on this target may shorten the predicted pass, never a lasting bonus',()=>{
  const v=self(100,68),f=car('f',19.5+4.9,0,67.2),seen={id:'f',accel:.5};
  const predict=(wake=null,p=P,s=seen)=>predictV4Pass(p,v,f,s,wake,cfg,pc,3,1);
  assert.equal(predict(),null);
  assert.equal(predict({deltaAccel:1,targetId:'other'}),null);
  const possible=predict({deltaAccel:1,targetId:'f'});
  assert.equal(possible.time,5.5);assert.ok(possible.waking<possible.time/2);
  assert.equal(predict({deltaAccel:1,targetId:'f'},{...P,engineAccel:P.engineAccel*.6}),null);
  assert.equal(predict(null,P,{id:'f',accel:-4}),null);
  assert.equal(predict(null,P,{id:'other',accel:0}),null);
});
test('repeat peek does not change driver state; trial marker never picked for legacy or v3',()=>{
  const v4=createAiDriver('car-2',track,{aiPolicy:'competition-v4',style:'balanced'});
  const d=createAiDriver('car-2',track,{aiPolicy:'competition-v3-hold',style:'balanced'});
  const a=createAiDriver('car-2',track,{style:'balanced'});
  assert.equal(v4.policy,'competition-v4');assert.equal(d.policy,'competition-v3-hold');assert.equal(a.policy,undefined);
  assert.equal(isTrialAiPolicy('competition-v4'),true);assert.equal(isTrialAiPolicy('unknown'),false);
  for(let tick=1;tick<=24;tick++){
    const view={tick,state:self(),lead:direct,traffic:pack,observedWake:{targetId:direct.id,deltaAccel:.4}};
    const old=v4.plan;assert.deepEqual(v4.peek(view),v4.peek(view));assert.equal(v4.plan,old);
    v4.commit();d.next(view);a.next(view);
    assert.equal(d.plan.sight,undefined);assert.equal(a.plan.sight,undefined);
  }
  assert.equal(v4.plan.predictiveTarget,direct.id);assert.equal(d.plan.mode,'line');assert.equal(a.plan.mode,'line');
});

test('real per-driver intake exposes own active spin/ghost only to v4; veto applies before any new pass',()=>{
  for(const policy of ['legacy','competition-v1','competition-v2','competition-v3-hold','competition-v4']){
    const history=[];
    const d=createAiDriver('car-1',track,{aiPolicy:policy});
    const capture={...d,peek(input){history.push(input.state.passAdmissionBlocked);return d.peek(input);}};
    const race=createRace(track,{drivers:{'car-1':capture}});
    const e=race.byId['car-1'];
    stepRace(race);
    e.spin.active=true;e.session.car.yaw=.001;stepRace(race);
    e.spin.active=false;e.ghost={since:0,until:100,max:200};stepRace(race);
    assert.deepEqual(history,policy==='competition-v4'?[false,true,true]:[undefined,undefined,undefined]);
  }
  assert.equal(drive({v:{...self(),passAdmissionBlocked:true,yaw:.001}}).tried.length,0);
  assert.equal(drive({v:{...self(),passAdmissionBlocked:false,yaw:.001}}).tried.length,1);
});
