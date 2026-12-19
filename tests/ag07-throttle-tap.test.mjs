import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
import {createRaceLoop} from '../js/sim/race-loop.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
function ready({selectAugments=false}={}){
 const drive=createRaceLoop(track,{selectAugments});
 let time=0;
 const one=(active=true)=>drive.frame(time+=1000/60+.00001,active);
 if(selectAugments){
   assert.equal(drive.queueThrottleTap(),false);
   const {offer}=drive.selection.snapshot();
   assert.ok(drive.confirmSelection({offerId:offer.id,cardId:offer.candidates[0]}).ok);
 }
 while(drive.session.locked){
   assert.equal(drive.queueThrottleTap(),false);
   one();
 }
 return {d:drive,one,now:()=>time};
}
test('manual throttle queue coalesces between frames, contributes exactly one committed step and no sustain',()=>{
 const {d,one,now}=ready(),tick=d.race.tick;
 assert.ok(d.queueThrottleTap());assert.ok(d.queueThrottleTap());
 assert.equal(d.frame(now(),true),0);assert.equal(d.lastFrame.throttle,0);assert.equal(d.throttleTapUsed,0);
 one();assert.equal(d.race.tick,tick+1);assert.equal(d.lastFrame.throttle,1);assert.equal(d.throttleTapUsed,1);
 assert.ok(d.view().speed>0);
 one();assert.equal(d.lastFrame.throttle,0);assert.equal(d.throttleTapUsed,1);
});
test('held input and brake take priority and do not cause retained pulse on release',()=>{
 const {d,one}=ready();
 assert.ok(d.queueThrottleTap());
 d.setInput({throttle:1});
 one();one();assert.equal(d.lastFrame.throttle,1);assert.equal(d.throttleTapUsed,0);
 d.setInput();one();assert.equal(d.lastFrame.throttle,0);
 assert.ok(d.queueThrottleTap());
 d.setInput({brake:1});one();
 assert.equal(d.lastFrame.throttle,0);assert.equal(d.lastFrame.brake,1);assert.equal(d.throttleTapUsed,0);
 d.setInput({throttle:1,brake:1});one();
 assert.equal(d.lastFrame.throttle,1);assert.equal(d.lastFrame.brake,1); // legacy both held
 d.setInput();one();assert.equal(d.lastFrame.throttle,0);
});
test('launch, selections, pause, visible return, reset, recovery and replay never synthesize stale throttle',()=>{
 const {d,one}=ready({selectAugments:true});
 const discard=()=>{one();one();assert.equal(d.lastFrame.throttle,0);assert.equal(d.throttleTapUsed,0);};
 assert.ok(d.queueThrottleTap());d.clearPending();discard();
 assert.ok(d.queueThrottleTap());one(false);discard();
 assert.ok(d.queueThrottleTap());d.hide();d.show();discard();
 assert.ok(d.queueThrottleTap());d.clearThrottleTap();discard();
 assert.ok(d.queueThrottleTap());d.requestRecover();assert.equal(d.queueThrottleTap(),false);discard();
 d.playInputs([{steer:0,throttle:0,brake:0}]);
 assert.equal(d.queueThrottleTap(),false);discard();
 const fresh=ready();fresh.one();assert.equal(fresh.d.lastFrame.throttle,0);
});
