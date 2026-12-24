import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createRace,setDriver,goTickOf,stepRace,raceStandings} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {trialCard,trialCatalog,CATALOG30_AUGMENTS as official} from '../js/sim/augment-catalog.js';
import {enableCatalog30,grantTrialAugment,legendaryTrialOf,legendaryOverridesOf,augmentationView,prepareAugmentStep} from '../js/sim/augment.js';
import {enableAugmentFeedback,augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableSynergiesV1 as enableSynergies} from '../js/sim/synergy-runtime-v1.js'; // 규칙 1 고정 수치 검사
import {speedOf} from '../js/sim/car.js';

const tracks=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks;
const harbor=buildTrack(tracks['harbor-ring']), P='car-0', AI='car-3';
const base=trialCatalog(false,true,'candidate'), arms=[['a',600,3500],['b',720,3500],['c',600,4000]];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
const progress=(r,id,c=P)=>augmentationView(r,c).cards.find(x=>x.id===id)?.progress[0];
const params=(r,id=P)=>{
  const row=prepareAugmentStep(r,r.tick+1,raceStandings,r.tick+1<=goTickOf(r.lights));
  return row?.rows[r.cars.indexOf(r.byId[id])]?.params??r.byId[id].session.params;
};
const ratio=(r,k,id=P)=>params(r,id)[k]/r.byId[id].session.params[k];
const opts={catalog30:true,selectAugments:true,selectOpponentAugments:true};
const activeId=(r,id)=>synergyRaceView(r,P).completed.find(x=>x.id===id);
function fix(overrides,synergy=true){
  const r=createRace(harbor,{contacts:false});
  enableCatalog30(r,'candidate',overrides);enableAugmentFeedback(r,P);
  if(synergy){enableSynergies(r);r.synergyTrial.register(P,'fixture');}
  const driver={};for(const c of r.cars)setDriver(r,c.id,driver[c.id]=createHumanDriver(c.id),{log:false});
  const advance=n=>{while(r.tick<n)stepRace(r);};
  return {r,driver,advance,go:goTickOf(r.lights)};
}
// Controlled fixtures only: move the initial conditions, but score/cross and
// apply the real authoritative 60 Hz step with no mocked lap or input event.
function place(r,id,z,u,lap){
  const s=r.byId[id].session,p=poseAt(r.track,z),h=p.heading,i=r.track.checkpoints.findLastIndex(x=>x<=z),a=r.track.checkpoints[i];
  Object.assign(s.car,{x:p.x,y:p.y,heading:h,vx:Math.cos(h)*u,vy:Math.sin(h)*u,yaw:0,steer:0,reverseHold:0});
  Object.assign(s,{s:z,index:p.index,lateral:0,halfWidth:p.halfWidth,surface:'asphalt',started:true,lap,lapTimes:Array(lap).fill(38),
    lapStart:r.tick/60-30,lastCp:i,nextCp:(i+1)%r.track.checkpoints.length,anchorS:a,anchorDist:lap*r.track.length+a,dist:lap*r.track.length+z,pushAhead:0});
}
function cross(r,lap){
  place(r,P,r.track.length-.20,28,lap);stepRace(r);assert.equal(r.byId[P].session.lap,lap+1);
}
function fixtureCombo(overrides,ids){
  const f=fix(overrides),{r,go,advance}=f;
  for(const [i,cardId] of ids.entries()){
    const lap=2*i+1;
    while(r.byId[P].session.lap<lap-1)cross(r,r.byId[P].session.lap);
    assert.ok(grantTrialAugment(r,P,cardId));
    r.synergyTrial.receipt({raceId:'fixture',carId:P,lap,cardId,offerId:'picked-'+lap});
    if(i===0)advance(go+1);
  }
  return f;
}
test('isolated retest deck: legal arm values, original IDs/order, no L12/L13 or official change; no invalid modes',()=>{
  assert.equal(trialCatalog(false,true),official);
  for(const [l04,ticks,accel] of arms)for(const l08 of ['20','17','15']){
    const overrides={l04,l08},deck=trialCatalog(false,true,'candidate',overrides);
    assert.deepEqual(Object.keys(deck),Object.keys(base));
    const changed=Object.keys(deck).filter(id=>deck[id]!==base[id]);
    assert.deepEqual(changed,[...(l04==='b'?[]:['L04']),...(l08==='15'?[]:['L08'])]);
    assert.equal(deck.L04.effects[0].durationTicks,ticks);
    assert.deepEqual(deck.L04.effects[0].stats,{engineAccel:accel,grip:-800});
    assert.match(deck.L04.desc,new RegExp((ticks/60)+'초간 가속 \\+'+accel/100+'%'));
    assert.deepEqual(deck.L08.effects[0].stats,{vmax:1500,engineAccel:1800,brakeDecel:-100*Number(l08)});
    assert.match(trialCard('L08','candidate',overrides).desc,new RegExp('제동력 −'+l08+'%'));
    assert.ok(Object.isFrozen(deck));
  }
  for(const overrides of [{l04:'A'},{l08:17},{l08:'18'},{extra:'c'},['a'],{l04:undefined}]){
    assert.throws(()=>createRaceLoop(harbor,{...opts,legendaryTrial:'candidate',legendaryOverrides:overrides}),/Invalid legendary retest/);
  }
  assert.throws(()=>createRaceLoop(harbor,{...opts,legendaryTrial:'balance',legendaryOverrides:{l04:'c'}}),/candidate catalog/);
  assert.equal(trialCatalog(false,true,null,{l04:'c'}),official);
  assert.equal(trialCatalog(false,true,'candidate',{}),base);
});
test('normal 3D race loop enters with immutable arms, same natural offers/AI/rerolls, raw official preserved',()=>{
  const seed=19,overrides={l04:'c',l08:'17'};
  const make=(m,a)=>createRaceLoop(harbor,{...opts,seed,legendaryTrial:m,legendaryOverrides:a,enableSynergy:enableSynergies});
  const c=make('candidate',overrides),b=make('candidate'),unchanged=make(null);
  assert.equal(legendaryTrialOf(c.race),'candidate');assert.equal(legendaryOverridesOf(unchanged.race),null);
  assert.equal(legendaryOverridesOf(b.race),null);assert.equal(legendaryTrialOf(unchanged.race),null);
  overrides.l04='a';assert.deepEqual(legendaryOverridesOf(c.race),{l04:'c',l08:'17'});
  assert.ok(Object.isFrozen(legendaryOverridesOf(c.race)));
  const offer=d=>d.selection.snapshot().offer;
  assert.deepEqual(offer(c).candidates,offer(b).candidates);
  assert.deepEqual(opponentAugmentReport(c.race).receipts.map(r=>r.cardId),opponentAugmentReport(b.race).receipts.map(r=>r.cardId));
  const reroll=d=>d.selection.reroll({offerId:offer(d).id,index:0,expectedCardId:offer(d).candidates[0]});
  assert.ok(reroll(c).ok);assert.ok(reroll(b).ok);
  assert.deepEqual(offer(c).candidates,offer(b).candidates);
  assert.deepEqual(c.selection.snapshot().legendaryOverrides,{l04:'c',l08:'17'});
  for(const d of [c,b])assert.ok(d.confirmSelection({offerId:offer(d).id,cardId:'L04'}).ok);
  assert.equal(progress(c.race,'L04').durationTicks,600);assert.equal(progress(b.race,'L04').durationTicks,720);
  const stale=createRaceLoop(harbor,{...opts,seed,legendaryTrial:'candidate',legendaryOverrides:{l04:'c'},enableSynergy:()=>{}});
  assert.equal(legendaryTrialOf(stale.race),null);assert.equal(legendaryOverridesOf(stale.race),null);
});
test('each L04 arm applies on exactly its valid ticks and presents actually applied Redzone values',()=>{
  for(const [l04,ticks,bp] of arms){
    const {r,advance}=fixtureCombo({l04},['R05','L04']),t=r.tick+1;
    close(ratio(r,'engineAccel'),1+bp/10000);close(ratio(r,'grip'),1.11);
    advance(t);const feedback=augmentFeedbackView(r,P).states.find(x=>x.id==='L04');
    assert.deepEqual(feedback.delta,[0,bp,-400,0]);assert.equal(feedback.durationTicks,ticks);
    advance(t+ticks-2);close(ratio(r,'engineAccel'),1+bp/10000);
    advance(t+ticks-1);close(ratio(r,'engineAccel'),1);close(ratio(r,'grip'),1.15);
    assert.equal(activeId(r,'redzone').activeTicks,ticks);
  }
});
test('Final Sprint removes the actual L04 amount for every arm, tested below cap with real L09 penalty',()=>{
  for(const [l04,ticks] of arms){
    const {r,advance}=fixtureCombo({l04},['L04','L06','R04','L09']);
    const l09Start=r.tick+1;
    advance(l09Start+1919); // end of 32s L09 boost; 13s penalty starts next
    assert.equal(r.byId[P].session.lap,6);
    for(let lap=6;lap<9;lap++)cross(r,lap);
    assert.equal(progress(r,'L09').phase,'penalty');
    assert.ok(activeId(r,'final-sprint'));assert.equal(progress(r,'L04').queued,false);
    // Actual physics must not retain the old hardcoded +5% from variant C.
    // Three gambling cards ease L09's −15% by 30%; it remains below the cap.
    close(ratio(r,'engineAccel'),1+.40+.15-.15*.70);close(ratio(r,'grip'),1.15);
    const origin=r.tick;
    advance(origin+ticks);
    assert.equal(activeId(r,'final-sprint').suppressedTicks,ticks);
    const f=augmentFeedbackView(r,P).states.find(x=>x.id==='L04');
    assert.deepEqual(f.delta,[0,0,0,0]);assert.equal(f.durationTicks,null);
    assert.equal(progress(r,'L04').remainingTicks,0);
  }
});
test('L08 three brake loads apply to player and AI, and gambling mitigates 30% of actual penalty only',()=>{
  const brake={steer:0,throttle:0,brake:1},out=[];
  for(const arm of ['20','17','15']){
    const drop=Number(arm)/100;
    const {r,driver,go,advance}=fix({l08:arm},false);
    for(const id of [P,AI])assert.ok(grantTrialAugment(r,id,'L08'));
    advance(go);
    for(const id of [P,AI]){place(r,id,100,55,0);driver[id].setInput(brake);}
    close(ratio(r,'brakeDecel'),1-drop);close(ratio(r,'brakeDecel',AI),1-drop);
    close(ratio(r,'vmax'),1.15);close(ratio(r,'engineAccel'),1.18);
    stepRace(r);
    const sp=id=>speedOf(r.byId[id].session.car);
    close(sp(P),sp(AI));out.push(sp(P));
    const game=fixtureCombo({l08:arm},['L01','L04','L06','L08']).r;
    assert.ok(activeId(game,'gambling'));close(ratio(game,'brakeDecel'),1-drop*.70);
  }
  assert.ok(out[0]>out[1]&&out[1]>out[2],'less brake loss must physically slow the car more');
});
