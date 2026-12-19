import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createRace,setDriver,goTickOf,stepRace,raceStandings} from '../js/sim/race.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,augmentationView,prepareAugmentStep,endRaceAugments} from '../js/sim/augment.js';
import {evolutionPreview,createEvolution,settleEvolution} from '../js/sim/evolution.js';
import {stage4RestartAudit} from '../js/sim/stage4-restart.js';
import {createRaceLoop} from '../js/sim/race-loop.js';

const tr=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const P='car-0',A='car-1',gas={throttle:1,brake:0,steer:0},brake={throttle:0,brake:1,steer:0},neutral={throttle:0,brake:0,steer:0};
const row=(r,id=P,card)=>augmentationView(r,id).cards.find(c=>c.id===card),ev=(r,id,card)=>row(r,id,card)?.evolution;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
function fx(hands,enabled=true){
 const r=createRace(tr,{contacts:false});enableCatalog30(r);if(enabled)enableEvolution(r);
 for(const [id,ids] of Object.entries(hands))for(const card of ids)assert.ok(grantTrialAugment(r,id,card));
 const drivers=new Map(r.cars.map(c=>{const h=createHumanDriver(c.id);setDriver(r,c.id,h);return [c.id,h];}));
 const step=(inputs={})=>{for(const [id,h] of drivers)h.setInput(inputs[id]??neutral);stepRace(r);};
 while(r.tick<goTickOf(r.lights))step();
 return {r,step};
}
function pos(r,id,z,u,lap,{missing=false,grass=false}={}){
 const s=r.byId[id].session,p=poseAt(tr,z),h=p.heading,o=grass?p.halfWidth+1:0;
 Object.assign(s.car,{x:p.x-Math.sin(h)*o,y:p.y+Math.cos(h)*o,heading:h,vx:Math.cos(h)*u,vy:Math.sin(h)*u,steer:0,yaw:0,reverseHold:0});
 const i=missing?2:tr.checkpoints.findLastIndex(v=>v<=z),anchor=tr.checkpoints[i];
 Object.assign(s,{s:z,index:p.index,lateral:o,surface:grass?'grass':'asphalt',halfWidth:p.halfWidth,
   started:true,lap,lapTimes:Array(lap).fill(39),lapStart:r.tick/60-39,lastCp:i,nextCp:(i+1)%tr.checkpoints.length,
   anchorS:anchor,anchorDist:lap*tr.length+anchor,dist:lap*tr.length+z,pushAhead:0});
 return s;
}
function line(f,id,lap,opts){pos(f.r,id,tr.length-.20,26,lap,opts);f.step();}
function metrics(r,id){const c=r.byId[id];return prepareAugmentStep(r,r.tick+1,raceStandings)?.rows[r.cars.indexOf(c)]?.params??c.session.params;}
const base=(r,id=P)=>r.byId[id].session.params;
function pass(f,id,other,lap=0){
 const {r,step}=f, len=r.overtakes.log.length;
 // Park all other cars back on the grid; do not manufacture a pass event.
 for(const c of r.cars)if(c.id!==id&&c.id!==other)c.session.started=false;
 pos(r,other,28,8,lap);const s=pos(r,id,27.9,8,lap);
 step();
 s.car.vx=Math.cos(s.car.heading)*12;s.car.vy=Math.sin(s.car.heading)*12;
 for(let i=0;i<90&&r.overtakes.log.length===len;i++)step();
 const p=r.overtakes.log.at(-1);assert.equal(r.overtakes.log.length,len+1);assert.equal(p.passerId,id);assert.equal(p.passedId,other);assert.equal(p.tick-p.passTick,30);
}

test('preview reflects actual acquisition lap, unavailable regions never auto-evolve or invent a target; OFF untouched',()=>{
 assert.deepEqual([1,3,5,7].map(l=>evolutionPreview('C06',l).required),[3,3,2,2]);
 assert.deepEqual([1,3,5,7].map(l=>evolutionPreview('C01',l).required),[12,10,8,5]);
 for(const id of ['C03','C04','C05','R02','R06'])assert.equal(evolutionPreview(id,7).required,null);
 assert.equal(evolutionPreview('L02',7),null);assert.equal(evolutionPreview('toString',1),null);
 const f=fx({[P]:['R03','C06']},false);
 for(let lap=0;lap<3;lap++)line(f,P,lap);
 assert.equal(ev(f.r,P,'R03'),undefined);close(metrics(f.r,P).vmax,base(f.r).vmax*1.04);
 assert.throws(()=>enableEvolution(f.r),/fresh/);
});
test('receipts, R03 clean base vs strict consecutive contact/offroad, next-tick replacement, detachment and reset',()=>{
 const f=fx({[P]:['R03','C06'],[A]:['R03']});const {r,step}=f;
 line(f,P,0,{missing:true});
 assert.equal(ev(r,P,'C06').current,0);line(f,P,0);
 assert.equal(ev(r,P,'R03').current,1);assert.equal(ev(r,A,'R03').current,0);
 pos(r,P,400,25,1);r.byId[P].contact.active=[A];step();r.byId[P].contact.active=[];
 assert.equal(ev(r,P,'R03').current,0);line(f,P,1);
 assert.equal(row(r,P,'R03').progress[0].steps,2,'basic effect accepts asphalt with contact');
 assert.equal(ev(r,P,'R03').current,0,'evolution rejects the touched lap');close(metrics(r,P).vmax,base(r).vmax*1.04);
 line(f,P,2);line(f,P,3);pos(r,P,400,25,4,{grass:true});step();
 assert.equal(ev(r,P,'R03').current,0);
 line(f,P,4);line(f,P,5);line(f,P,6);line(f,P,7);
 const state=ev(r,P,'R03');assert.equal(state.evolved,true);assert.equal(state.evolvedTick,r.tick);
 state.current=0;assert.equal(ev(r,P,'R03').current,3);
 close(metrics(r,P).vmax,base(r).vmax*1.08);close(metrics(r,P).grip,base(r).grip*1.10);
 const when=r.tick;line(f,P,8);assert.equal(ev(r,P,'R03').evolvedTick,when);
 assert.equal(ev(r,A,'R03').evolved,false);
 endRaceAugments(r);assert.equal(augmentationView(r,P).cards.length,0);
 assert.equal(ev(fx({[P]:['C06']}).r,P,'C06').current,0);
});
test('7th-lap real receipt, no retrospective credit, lap9 transition; two distinct genuine C06 reaccelerations at +25% / 300 ticks, not three',()=>{
 const f=fx({});const {r,step}=f;
 line(f,P,5);assert.equal(r.byId[P].session.lap,6);assert.ok(grantTrialAugment(r,P,'C06'));
 assert.equal(ev(r,P,'C06').current,0);assert.equal(ev(r,P,'C06').required,2);line(f,P,6);line(f,P,7);assert.equal(ev(r,P,'C06').evolved,true);
 const activate=()=>{pos(r,P,400,100/3.6+.1,8);step({[P]:brake});step({[P]:gas});};
 activate();const first=stage4RestartAudit(r,P).activations[0];
 assert.equal(first.until-first.from,300);close(metrics(r,P).engineAccel,base(r).engineAccel*1.25);
 while(r.tick<first.until-1)step({[P]:gas});
 assert.equal(stage4RestartAudit(r,P).activations[0].appliedTicks,300);assert.equal(row(r,P,'C06').progress[0].durationTicks,300);
 step({[P]:gas});close(metrics(r,P).engineAccel,base(r).engineAccel);
 activate();activate();assert.equal(stage4RestartAudit(r,P).activations.length,2);
});
test('C01 actual physical speed, tenth-second fractional progress, whole specified duration, no stacking and shared cap',()=>{
 const f=fx({[P]:['C01','L01']});const {r,step}=f;
 const one=(u)=>{pos(r,P,350,u,0);step({[P]:gas});};
 one(275/3.6);assert.equal(ev(r,P,'C01').current,0);
 for(let i=0;i<719;i++)one(285/3.6);assert.equal(ev(r,P,'C01').evolved,false);close(ev(r,P,'C01').current,719/60);
 one(285/3.6);assert.equal(ev(r,P,'C01').evolved,true);close(metrics(r,P).vmax,base(r).vmax*1.23);close(metrics(r,P).engineAccel,base(r).engineAccel*1.10);
 one(245/3.6);close(metrics(r,P).engineAccel,base(r).engineAccel);
});
test('confirmed passes only, per-opponent/per-lap duplicates, qualifying pass retains base R01; next pass is +35%/+8% for 300 ticks',()=>{
 const f=fx({[P]:['C07','R01']});const {r}=f;
 for(const id of [A,A,'car-2','car-3'])pass(f,P,id);
 assert.equal(ev(r,P,'C07').current,3);assert.equal(ev(r,P,'R01').current,3);
 close(metrics(r,P).grip,base(r).grip);
 pass(f,P,'car-4');assert.equal(ev(r,P,'R01').evolved,true);assert.equal(row(r,P,'R01').progress[0].startsAt,r.tick+1);f.step();assert.equal(row(r,P,'R01').progress[0].remainingTicks,179);
 close(metrics(r,P).engineAccel,base(r).engineAccel*1.40);close(metrics(r,P).vmax,base(r).vmax);
 pass(f,P,'car-5');assert.equal(row(r,P,'R01').progress[0].durationTicks,180,'current tick still used the old window');f.step();assert.equal(row(r,P,'R01').progress[0].durationTicks,300);assert.equal(row(r,P,'R01').progress[0].remainingTicks,299);
 close(metrics(r,P).engineAccel,base(r).engineAccel*1.50);close(metrics(r,P).vmax,base(r).vmax*1.08);
});
test('four independent slots can evolve once in one race; no fifth; same event may advance separate cards',()=>{
 const f=fx({[A]:['C06','R03','C07','R01']});const {r}=f;
 assert.equal(grantTrialAugment(r,A,'C01'),false);
 for(let i=0;i<3;i++)line(f,A,i);
 for(const id of [P,'car-2','car-3','car-4'])pass(f,A,id,3);
 assert.deepEqual(augmentationView(r,A).cards.map(c=>[c.id,c.evolution.evolved]),[['C06',true],['R03',true],['C07',true],['R01',true]]);
 assert.deepEqual(augmentationView(r,P).cards,[]);
});
test('already pending passes when a card is granted, duplicate event/tick deliveries and selection pause produce no false progress',()=>{
 const f=fx({[P]:['C07']});const {r}=f,c=r.byId[P],t=r.tick,e=createEvolution('C07',c,r);
 const sample={started:true,lap:0};const p={passerId:P,passedId:A,passTick:t,tick:t+30};
 settleEvolution(e,c,r,t+30,sample,[p]);assert.equal(e.raw,0);
 settleEvolution(e,c,r,t+31,sample,[{...p,passTick:t+1,tick:t+31}]);assert.equal(e.raw,1);
 settleEvolution(e,c,r,t+31,sample,[{...p,passedId:'car-2',passTick:t+1,tick:t+31}]);assert.equal(e.raw,1);
 const d=createRaceLoop(tr,{catalog30:true,evolution:true,selectAugments:true,selectOpponentAugments:true,selectionSeed:6});
 const snapshot=()=>JSON.stringify(d.race.cars.map(c=>augmentationView(d.race,c.id)));
 const before=snapshot();assert.ok(d.selection.held);d.frame(0,true);d.frame(15000,true);assert.equal(d.race.tick,0);assert.equal(snapshot(),before);
});

test('a terminal qualifying lap archives its true evolution, erases the live ledger and cannot leak into a fresh race',()=>{
 const f=fx({[P]:['R03']}),r=f.r;
 line(f,P,7);line(f,P,8);assert.equal(ev(r,P,'R03').current,2);line(f,P,9);
 const a=augmentationView(r,P);assert.ok(r.byId[P].finished);assert.deepEqual(a.cards,[]);assert.equal(a.finishedEvolutions[0].evolvedTick,r.tick);
 a.finishedEvolutions[0].current=-7;assert.equal(augmentationView(r,P).finishedEvolutions[0].current,3);
 const fresh=fx({[P]:['R03']}).r;assert.equal(ev(fresh,P,'R03').evolved,false);assert.deepEqual(augmentationView(fresh,P).finishedEvolutions,[]);
});

test('C06 evolves mid-pulse at a credited lap: same real trigger, old closing-step strength, upgraded next-step margin and original start',()=>{
 const f=fx({[P]:['C06']});const {r,step}=f;
 line(f,P,0);line(f,P,1);pos(r,P,400,100/3.6+.1,2);
 step({[P]:brake});step({[P]:gas});
 const original=stage4RestartAudit(r,P).activations.at(-1);
 assert.equal(original.until-original.from,240);close(metrics(r,P).engineAccel,base(r).engineAccel*1.20);
 line(f,P,2);assert.equal(ev(r,P,'C06').evolvedTick,r.tick);
 assert.equal(row(r,P,'C06').progress[0].durationTicks,240); // just-committed tick
 close(metrics(r,P).engineAccel,base(r).engineAccel*1.25);step({[P]:gas});
 assert.equal(row(r,P,'C06').progress[0].durationTicks,300);
 const {activations}=stage4RestartAudit(r,P);assert.equal(activations.length,1);assert.equal(activations[0].from,original.from);
 assert.equal(activations[0].originalUntil,original.until);assert.equal(activations[0].until-original.from,300);
});
