import test from 'node:test';
import assert from 'node:assert/strict';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {installBlueFlags} from '../js/sim/blue-flags.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {createAiDriver} from '../js/sim/ai.js';
import {carAhead,nearbyTraffic} from '../js/sim/contact.js';
import {raceView,goTickOf} from '../js/sim/race.js';
import {sessionView} from '../js/sim/session.js';
const track=courseTrack('harbor-ring');
function make({jump=false,blue=false,saved,cb}={}){
  const d=createRaceLoop(track,{seed:59371,selectionSeed:19,selectAugments:true,selectOpponentAugments:true,
    catalog30:true,evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,
    jumpStart:jump,startReaction:{seed:59,difficulty:'normal'}});
  if(blue&&(!saved||saved.blueFlagsVersion===1))installBlueFlags(d.race);
  const ctl=d.enableLapCheckpoints({resumeCheckpoint:saved,onCheckpoint:cb,onError(e){throw e;}});
  return {d,ctl};
}
function pick(d){
  const v=d.selection.snapshot(),o=v.offer;
  assert.ok(d.confirmSelection({offerId:o.id,cardId:o.candidates[0],actionToken:v.actionToken}).ok);
}
const clocks=new WeakMap();
function tick(d,frame){
  let at=clocks.get(d)??0;
  if(!clocks.has(d))d.frame(at,true);
  d.setInput(frame);
  const before=d.race.tick;
  for(let n=0;n<3&&d.race.tick===before;n++){at+=1000/60;d.frame(at,true);}
  clocks.set(d,at);assert.equal(d.race.tick,before+1);
}
test('the pre-existing journal restores unchanged when both single-player rule features are installed',async()=>{
  const old=make();pick(old.d);const saved=old.ctl.snapshot();
  assert.equal(saved.blueFlagsVersion,undefined);
  const restored=make({jump:true,blue:true,saved});
  assert.equal(await restored.ctl.restore(saved,{yieldTask:async()=>{}}),true);
  assert.equal(restored.d.race.blueFlags,undefined);
  assert.deepEqual(restored.ctl.snapshot(),saved);
});
test('each independent rule version remains pinned when both features are available',async()=>{
  for(const [jump,blue] of [[true,false],[false,true],[true,true]]){
    const a=make({jump,blue});pick(a.d);const saved=a.ctl.snapshot();
    const b=make({jump:true,blue:true,saved});
    assert.equal(await b.ctl.restore(saved,{yieldTask:async()=>{}}),true);
    assert.deepEqual(b.ctl.snapshot(),saved);
    assert.equal(!!b.d.race.blueFlags,blue);
  }
});
test('combined jump-start plus blue-flag journal restores a genuine lap boundary and 600 identical inputs',async()=>{
  let saved;const a=make({jump:true,blue:true,cb:(p,why)=>{if(why==='lap'&&p.lap===2)saved=p;}});
  const d=a.d, ai=createAiDriver(d.carId,track,{pace:1});
  pick(d);
  function input(){
    const r=d.race,c=r.byId[d.carId],n=r.tick+1,g=goTickOf(r.lights);
    const f=ai.next({carId:c.id,tick:n,state:sessionView(c.session),lead:carAhead(r,c),traffic:nearbyTraffic(r,c)});
    if(n===g-2)return {...f,throttle:1,brake:0};
    if(n<=g+8)return {...f,throttle:0,brake:0};
    if(n<=g+66)return {...f,throttle:1,brake:0};
    return f;
  }
  while(!saved&&d.race.tick<15000)tick(d,input());
  assert.ok(saved,'a real official first lap must finish');
  assert.equal(saved.blueFlagsVersion,1);
  assert.notEqual(saved.rules,make().ctl.snapshot().rules);
  assert.equal(d.race.launchReaction.jumpStatus(d.carId,d.race.tick).penalized,true);
  const b=make({jump:true,blue:true,saved});
  assert.equal(await b.ctl.restore(JSON.parse(JSON.stringify(saved)),{yieldTask:async()=>{}}),true);
  assert.deepEqual(raceView(d.race),raceView(b.d.race));
  for(let j=0;j<600;j++){const f=input();tick(d,f);tick(b.d,f);}
  assert.deepEqual(raceView(d.race),raceView(b.d.race));
});
