// Positioned boundary fixtures below test physics steps, not full-race balance.
// Actual seeded selections and complete 8×10 replays are checked separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createRace,setDriver,goTickOf,stepRace,raceStandings} from '../js/sim/race.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,grantTrialGridContract,augmentationView,prepareAugmentStep,endRaceAugments} from '../js/sim/augment.js';
import {createRaceSelection} from '../js/sim/race-selection.js';
import {courseTrack,paramsFor,raceSetup} from '../tools/find-synergy-seeds.mjs';
import {installOpponentAugments,opponentAugmentReport} from '../js/sim/opponent-augments.js';
// 규칙 1(v0.2.81까지) 고정 검사. 예전 랩 저장을 이어 갈 때 같은 계산이어야 한다. 새 규칙은 synergy-rules-2.test.mjs.
import {previewRaceSynergy,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableSynergiesV1 as enableSynergies,IMPLEMENTED_SYNERGIES} from '../js/sim/synergy-runtime-v1.js';
import {initTrialState,commitTrialEffect} from '../js/sim/augment-trial-effects.js';
import {TRIAL_AUGMENTS,CATALOG30_AUGMENTS,planGridContract} from '../js/sim/augment-catalog.js';
const tr=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const P='car-0', A='car-1', eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
const get=(r,id,car=P)=>synergyRaceView(r,car)?.completed.find(c=>c.id===id);
function place(r,id,z,u,lap,grass=false){
 const s=r.byId[id].session,p=poseAt(tr,z),h=p.heading,o=grass?p.halfWidth+2:0;
 Object.assign(s.car,{x:p.x-Math.sin(h)*o,y:p.y+Math.cos(h)*o,heading:h,vx:Math.cos(h)*u,vy:Math.sin(h)*u,steer:0,yaw:0,reverseHold:0});
 const i=tr.checkpoints.findLastIndex(v=>v<=z),anchor=tr.checkpoints[i];
 Object.assign(s,{s:z,index:p.index,lateral:o,surface:grass?'grass':'asphalt',halfWidth:p.halfWidth,
   started:true,lap,lapTimes:Array(lap).fill(39),lapStart:r.tick/60-39,lastCp:i,nextCp:(i+1)%tr.checkpoints.length,
   anchorS:anchor,anchorDist:lap*tr.length+anchor,dist:lap*tr.length+z,pushAhead:0});
 return s;
}
const line=(r,lap,car=P)=>{place(r,car,tr.length-.20,26,lap);stepRace(r);assert.equal(r.byId[car].session.lap,lap+1);};
function fixture(ids=[],on=true,evo=false){
 const r=createRace(tr,{contacts:false});enableCatalog30(r);if(evo)enableEvolution(r);
 if(on){assert.ok(enableSynergies(r));for(const c of r.cars)r.synergyTrial.register(c.id,'fixture');}
 for(const c of r.cars)setDriver(r,c.id,createHumanDriver(c.id),{log:false});
 for(let i=0;i<ids.length;i++){
   const lap=2*i+1;
   while(i&&r.byId[P].session.lap<lap-1)line(r,r.byId[P].session.lap);
   if(ids[i]==='L03'){
     const order=r.cars.map(c=>c.id),plan=planGridContract({initialOrder:order,order,carId:P,preStart:true,lap,remainingRerolls:4});
     assert.ok(grantTrialGridContract(r,P,order,4,plan));
   }else assert.ok(grantTrialAugment(r,P,ids[i]),ids[i]);
   r.synergyTrial?.receipt({raceId:'fixture',carId:P,lap,cardId:ids[i],offerId:'stage-'+lap});
   if(!i)while(r.tick<goTickOf(r.lights)+1)stepRace(r);
 }
 return r;
}
function stat(r,key,id=P,t=r.tick+1){
 const c=r.byId[id],s=c.session;return (prepareAugmentStep(r,t,raceStandings,false)?.rows[r.cars.indexOf(c)]?.params??s.params)[key]/s.params[key];
}
function pass(r,lap,other=A){
 for(const c of r.cars)if(c.id!==P&&c.id!==other)c.session.started=false;
 const len=r.overtakes.log.length;
 place(r,other,28,8,lap);const s=place(r,P,27.9,8,lap);stepRace(r);
 s.car.vx=Math.cos(s.car.heading)*12;s.car.vy=Math.sin(s.car.heading)*12;
 for(let i=0;i<90&&r.overtakes.log.length===len;i++)stepRace(r);
 assert.equal(r.overtakes.log.length,len+1);const e=r.overtakes.log.at(-1);
 assert.equal(e.passerId,P);assert.equal(e.passedId,other);assert.equal(e.tick-e.passTick,30);
}
test('explicit opt-in and real selector boundary: browsing, failed confirm, raw grant and other cars are not receipts',()=>{
 const r=createRace(tr);enableCatalog30(r);assert.equal(synergyRaceView(r,P),null);assert.ok(enableSynergies(r));assert.equal(enableSynergies(r),false);
 const selector=createRaceSelection(r,51),offer=selector.snapshot().offer;
 installOpponentAugments(r,{seed:51,raceId:selector.raceId});
 assert.equal(opponentAugmentReport(r).receipts.length,7);
 for(const receipt of opponentAugmentReport(r).receipts)assert.equal(r.synergyTrial.cars.get(receipt.carId).ledger.cars[receipt.carId][0].offerId,receipt.offerId);
 assert.equal(r.synergyTrial.cars.get(P).ledger.cars[P].length,0);
 const card=offer.candidates.find(x=>x!=='L03');assert.ok(previewRaceSynergy(r,P,card));assert.ok(!selector.confirm({cardId:card,offerId:'stale'}).ok);
 assert.ok(selector.confirm({cardId:card,offerId:offer.id}).ok);
 assert.equal(r.synergyTrial.cars.get(P).ledger.cars[P].length,1);
 r.synergyTrial.receipt({raceId:selector.raceId,cardId:'L01',carId:P,lap:3,offerId:'not-equipped'});
 assert.equal(r.synergyTrial.cars.get(P).ledger.cars[P].length,1);
 const bare=['C01','R04','L01'].filter(x=>x!==card);for(const x of bare)assert.ok(grantTrialAugment(r,P,x));
 assert.deepEqual(synergyRaceView(r,P).completed,[]);assert.equal(previewRaceSynergy(r,P,card),null);
 endRaceAugments(r);assert.equal(synergyRaceView(r,P),null);
});
test('receipt order picks one family, independent special/ultimate, archive immutable; omitted recipes never masquerade as active',()=>{
 const r=fixture(['L02','R01']);const before=synergyRaceView(r,P);
 const p=previewRaceSynergy(r,P,'R02');assert.deepEqual(p.completes.map(x=>x.id),['overtaking','hunting-season']);
 assert.equal(synergyRaceView(r,P),before);assert.deepEqual(before.completed,[]);assert.deepEqual(synergyRaceView(r,A).completed,[]);
 const rr=fixture(['L02','R01','R02'],true,true);
 assert.equal(get(rr,'hunting-season').completedLap,5);assert.ok(!get(rr,'chain-pass'));
 pass(rr,4);eq(stat(rr,'grip'),1.15);
 const t=rr.tick;for(let n=0;n<300;n++)stepRace(rr);assert.equal(rr.tick,t+300);eq(stat(rr,'grip'),1);
 assert.equal(get(rr,'hunting-season').activeTicks,300);assert.equal(get(rr,'hunting-season').activations,1);assert.equal(get(rr,'overtaking').activeTicks,300);
 line(rr,9);const archive=synergyRaceView(rr,P);assert.ok(archive.finished);assert.ok(archive.completed.every(x=>!x.active));
 assert.throws(()=>archive.completed[0].ingredients.push('R04'));assert.equal(rr.synergyTrial.cars.has(P),false);
});
test('high/low speed families follow unrounded physical speed; simultaneous card and synergy cannot exceed +50% accel',()=>{
 const a=fixture(['C01','R04','L01']);place(a,P,380,249.99/3.6,4);eq(stat(a,'engineAccel'),1);
 place(a,P,380,250.01/3.6,4);eq(stat(a,'engineAccel'),1.15);
 const b=fixture(['C06','C09','L04']);place(b,P,380,149.9/3.6,4);eq(stat(b,'engineAccel'),1.50);
 place(b,P,380,150.1/3.6,4);eq(stat(b,'engineAccel'),1.35);
});
test('cornering, close defense 15m exactly and post-completion growth only',()=>{
 const a=fixture(['C03','C05','C16']);place(a,P,180,45,4);eq(stat(a,'grip'),1.14);
 const b=fixture(['C03','R06','R08']);place(b,P,180,45,4);place(b,A,166,45,4);eq(stat(b,'grip'),1.16);eq(stat(b,'brakeDecel'),1.10);
 place(b,A,164,45,4);eq(stat(b,'grip'),1.06);
 place(b,A,176,45,3);eq(stat(b,'grip'),1.06);
 const c=fixture(['R03','R19','R21']);eq(stat(c,'engineAccel'),1);line(c,4);
 eq(stat(c,'engineAccel'),1.07); // R21 at lap5 +4% and growth family +3%, no earlier laps
});
test('Redzone offsets precisely half of L04 while both clocks are active; recovery/grip caps stay separate',()=>{
 const r=fixture(['R05','L04']);eq(stat(r,'engineAccel'),1.35);eq(stat(r,'grip'),1.11);
 for(let i=0;i<600;i++)stepRace(r);
 eq(stat(r,'engineAccel'),1);eq(stat(r,'grip'),1.15);assert.equal(get(r,'redzone').activeTicks,600);
 for(let i=0;i<300;i++)stepRace(r);eq(stat(r,'grip'),1);
 const off=fixture(['R05','L04'],false);eq(stat(off,'grip'),1.07);assert.equal(synergyRaceView(off,P),null);
});
test('comeback provides a floor, not another +4%; R02 full bonus is never reduced',()=>{
 const r=fixture(['R02','R04']);place(r,P,500,45,9);
 eq(stat(r,'vmax'),1.13); // leader: R04 +9%, R02 floor +4%
 for(const [i,c] of r.cars.filter(x=>x.id!==P).entries())place(r,c.id,510+i*7,44,9);
 eq(stat(r,'vmax'),1.16);place(r,P,500,45,8);eq(stat(r,'vmax'),1.13); // R04 6%, R02 7%
});
test('overcharge actually arms at 96km/h not 120, preserves charge and canonical off threshold',()=>{
 const r=fixture(['C04','L05']);const row=augmentationView(r,P).cards.find(x=>x.id==='L05').progress[0];eq(row.requiredChargeMps,96/3.6);
 const e=TRIAL_AUGMENTS.L05.effects[0],zone={id:'z',brakeStart:100,brakeEnd:160,exitS:200},car=r.byId[P];
 for(const trial of [false,true]){
   const at={from:0,until:0,special:initTrialState(e,car.session,1,[zone])};at.special.chargeMps=96/3.6;
   commitTrialEffect(e,at,car,r,500,{synergy:{overcharge:trial},lap:car.session.lap,s:120,started:true,recoveries:0,surface:'asphalt',
     motion:{moved:true,surface:'asphalt',s:120.5,serviceBrake:0}},[]);
   assert.equal(at.special.armed,trial);eq(at.special.chargeMps,96/3.6);
 }
});
test('perfect-machine absorbs exactly one ongoing incident, not the next error or R03 dirty-lap record',()=>{
 const r=fixture(['L07','R03'],true,true);
 place(r,P,400,28,2,true);stepRace(r);eq(stat(r,'engineAccel'),1.12);
 for(let n=0;n<3;n++){place(r,P,401+n,28,2,true);stepRace(r);eq(stat(r,'engineAccel'),1.12);}
 place(r,P,500,28,2);stepRace(r);stepRace(r);place(r,P,600,28,2,true);stepRace(r);eq(stat(r,'engineAccel'),.9);
 line(r,2);assert.equal(augmentationView(r,P).cards.find(c=>c.id==='R03').evolution.current,0);eq(stat(r,'engineAccel'),1.12);
});
test('final sprint cancels actual lap10 L04 and can earn exactly one real six-second pass reward',()=>{
 const r=fixture(['L04','L06','R04']);line(r,8);
 eq(stat(r,'engineAccel'),1.5);eq(stat(r,'grip'),1.15);
 assert.equal(augmentationView(r,P).cards.find(c=>c.id==='L04').progress[0].queued,false);
 assert.equal(get(r,'final-sprint').rewardTick,null);pass(r,9);
 const t=r.tick;assert.equal(get(r,'final-sprint').rewardTick,t);assert.equal(get(r,'final-sprint').rewardReason,'pass');
 eq(stat(r,'grip'),1.25);eq(stat(r,'brakeDecel'),1.1);
 pass(r,9,'car-2');assert.equal(get(r,'final-sprint').rewardTick,t);
 while(r.tick<t+360)stepRace(r);eq(stat(r,'grip'),1.15);eq(stat(r,'brakeDecel'),1);
 assert.equal(get(r,'final-sprint').rewardActiveTicks,360);assert.ok(get(r,'final-sprint').suppressedTicks>0);
 assert.ok(Object.keys(IMPLEMENTED_SYNERGIES).length>=12);
});
// Straight-line authoritative observation rows are targeted gate-boundary fixtures,
// not lap-time evidence. Use the runtime's actual linked L05 state to check ordering.
test('corner-master credits a verified clean exit once; release start, active release, dirty trips and repeated same gate are excluded',()=>{
 const r=fixture(['C04','L05','C03']),rt=r.synergyTrial,c=r.byId[P],st=rt.cars.get(P);
 const e=TRIAL_AUGMENTS.L05.effects[0],at={from:0,until:0,special:initTrialState(e,c.session,1,[])};
 const cards=[{data:TRIAL_AUGMENTS.L05,progress:[at]}],lap=4;
 function traverse(gate,{bad=false,release=false,active=false}={}){
   c.session.lap=lap;c.session.started=true;
   for(let from=gate[0]-1;from<gate[1];from++){
     const to=from+1,tick=++r.tick;c.session.s=to;
     c.session.car.heading=0;c.session.car.vx=48;c.session.car.vy=0;
     r.overtakes.tick=tick;r.overtakes.prev=[{id:P,lap,motion:1,progress:lap*tr.length+to}];
     const row={lap,s:from,started:true,surface:'asphalt',contacts:c.contact.count,recoveries:c.session.recoveries,
       motion:{moved:true,s:to,surface:'asphalt',touched:bad&&to===gate[0]+5,wall:false}};
     if(release&&to===gate[1]){at.from=tick+1;at.until=tick+241;}
     if(active){at.from=tick-1;at.until=tick+200;}
     rt.settle({st,active:0,observeBank:true,overcharge:true},c,r,row,[],cards,()=>({rows:[]}));
   }
 }
 traverse([900,1100]);eq(at.special.chargeMps,30/3.6);
 traverse([900,1100]);eq(at.special.chargeMps,30/3.6);
 traverse([2100,2290],{release:true});eq(at.special.chargeMps,30/3.6);
 assert.equal(get(r,'corner-master').bankCredits,1);
 for(const opt of [{bad:true},{active:true}]){
  const old=st.bankCorner;st.bankCorner={};at.from=at.until=0;traverse([900,1100],opt);eq(at.special.chargeMps,30/3.6);st.bankCorner=old;
 }
});
test('gambling mitigates individual negative sources, never damage/positive stats or a second reduction of the same L04 cost',()=>{
 const r=fixture(['L01','L04','L06','R05']);
 eq(stat(r,'grip'),1-.035-.04+.15); // not an offset on aggregate (+2%), nor 80% mitigation
 eq(stat(r,'engineAccel'),1+.35-.07); // L06 5th-lap -10% becomes -7%
 eq(stat(r,'vmax'),1.15);
 for(let i=0;i<600;i++)stepRace(r);
 eq(stat(r,'grip'),1-.035+.15);eq(stat(r,'engineAccel'),.93);
 assert.equal(get(r,'gambling').mode,'penalty-relief');
});
test('gambling fallback is fixed at the start of a penalty-free lap; no bonus between L04 windows or on top of mitigations',()=>{
 const r=fixture(['L03','L06','L04','R04']);
 line(r,7);for(let i=0;i<602;i++)stepRace(r);
 assert.equal(get(r,'gambling').mode,'penalty-relief','lap 9 had a real first-10s L04 downside');
 line(r,8);stepRace(r);assert.equal(get(r,'gambling').mode,'lap-acceleration');
 // L04 fully replaced, L06 and R04 already saturate +50%; no fake active signal.
 eq(stat(r,'engineAccel'),1.5);assert.equal(get(r,'gambling').active,false);
});
test('catalog30 penalty sources: adding a new penalty-bearing card requires an explicit lap-availability decision',()=>{
 const contains=x=>typeof x==='number'?x<0:x&&typeof x==='object'&&Object.values(x).some(contains);
 assert.deepEqual(Object.values(CATALOG30_AUGMENTS).filter(c=>c.effects.some(contains)).map(c=>c.id),
   ['C03','C07','L01','L04','L06','L07','L08','L09']);
});
test('opt-in cannot attach halfway through a populated tick-zero grid; progress never recommends an opening-only card after the first pick',()=>{
 const stale=createRace(tr);enableCatalog30(stale);assert.ok(grantTrialAugment(stale,P,'L01'));
 assert.equal(enableSynergies(stale),false);assert.equal(synergyRaceView(stale,P),null);
 const r=fixture(['C07']);const projection=previewRaceSynergy(r,P,'C09',[['C06']]).progress.find(p=>p.id==='acceleration');
 assert.deepEqual([projection.have,projection.need],[2,3]);
 assert.ok(!projection.missing.join('/').split('/').includes('C02'));assert.ok(projection.missing.join('/').includes('C06'));
});


// Authoritative selector with a positioned end-of-lap fixture. The Chromium
// harness separately reaches these offers through original 60Hz driving.
function previewRace(seed,course='harbor-ring',on=true){
 const config=raceSetup(paramsFor(course,seed));
 const r=createRace(courseTrack(course),{order:config.grid.order,lights:config.launch.lights,contacts:false});
 enableCatalog30(r);if(on)assert.ok(enableSynergies(r));
 for(const car of r.cars)setDriver(r,car.id,createHumanDriver(car.id),{log:false});
 return {r,selector:createRaceSelection(r,config.seed)};
}
function pickAndOpen(r,selector,cardId){
 const {offer,actionToken}=selector.snapshot();
 assert.ok(offer.candidates.includes(cardId),JSON.stringify(offer.candidates));
 assert.ok(selector.confirm({offerId:offer.id,cardId,actionToken}).ok);
 while(r.tick<=goTickOf(r.lights))stepRace(r);
 for(let lap=offer.lap-1;lap<=offer.lap;lap++){
   const track=r.track,z=track.length-.2,p=poseAt(track,z),s=r.byId[P].session;
   Object.assign(s.car,{x:p.x,y:p.y,heading:p.heading,vx:Math.cos(p.heading)*26,vy:Math.sin(p.heading)*26});
   Object.assign(s,{s:z,index:p.index,lateral:0,surface:'asphalt',halfWidth:p.halfWidth,started:true,lap,
    lapTimes:Array(lap).fill(39),lapStart:r.tick/60-39,lastCp:track.checkpoints.length-1,nextCp:0,
    anchorS:track.checkpoints.at(-1),anchorDist:lap*track.length+track.checkpoints.at(-1),dist:lap*track.length+z,pushAhead:0});
   stepRace(r);assert.equal(s.lap,lap+1);
   selector.afterRaceStep(lap);
 }
}
const has=(p,id)=>p.progress.some(m=>m.id===id);
test('Harbor seed 9 Twin Turbo only lists selectable engine ingredients, not Rare Final Sprint',()=>{
 const {selector}=previewRace(9);
 const {offer}=selector.snapshot();
 const p=selector.synergyPreview('L01'),engine=p.progress.find(x=>x.id==='engine');
 assert.ok(offer.candidates.includes('L01'));
 assert.deepEqual([engine.have,engine.need],[1,3]);
 assert.deepEqual(engine.missing,['C01/L08']);
 assert.ok(!JSON.stringify(p).includes('R04'));
 assert.deepEqual(Object.keys(p).sort(),['completes','progress']);
});
test('a listed alternative must fit alongside the other missing recipe slots',()=>{
 const p=previewRaceSynergy(fixture([]),P,'L05',[['C03','C16','C04'],['C16']]);
 const corner=p.progress.find(x=>x.id==='corner-master');
 // C03 is eligible on its own but occupies the only pick that could supply C04.
 assert.deepEqual(corner.missing,['C16','C04']);
});
test('seed 9 hides impossible lap-5 gambling/redzone, follows real L01/C04/L04, and offers no progress on the final pick',()=>{
 const {r,selector:s}=previewRace(9);
 pickAndOpen(r,s,'L01');pickAndOpen(r,s,'C04');
 assert.equal(s.snapshot().offer.lap,5);
 const p=s.synergyPreview('L04');assert.ok(p);assert.equal(has(p,'gambling'),false);assert.equal(has(p,'redzone'),false);
 assert.deepEqual(Object.keys(p).sort(),['completes','progress']);
 assert.ok(!JSON.stringify(p).match(/tierOrder|futurePools|remainingTiers/));
 pickAndOpen(r,s,'L04');
 assert.equal(s.snapshot().offer.tier,'common');
 for(const id of s.snapshot().offer.candidates)assert.deepEqual(s.synergyPreview(id).progress,[]);
});
test('the final pick still advertises immediate completions despite zero future slots',()=>{
 const p=previewRaceSynergy(fixture(['L02','R01','C01']),P,'R02',[]);
 assert.deepEqual(p.completes.map(x=>x.id),['overtaking','hunting-season']);
 assert.deepEqual(p.progress,[]);
});
test('seed 19 honest future rare ingredient stays visible and then immediately completes Redzone',()=>{
 const {r,selector:s}=previewRace(19);
 assert.deepEqual(s.synergyPreview('L04').progress.find(x=>x.id==='redzone').missing,['R05']);
 pickAndOpen(r,s,'L04');
 assert.ok(s.synergyPreview('R05').completes.some(m=>m.id==='redzone'));
});
test('two legendary ingredients require two distinct eligible legendary picks and unique cards',()=>{
 const r=fixture([]);
 for(const pools of [[['L01','L06'],['C01']],[['L01'],['L01']]])
   assert.equal(has(previewRaceSynergy(r,P,'L04',pools),'gambling'),false);
 assert.ok(has(previewRaceSynergy(r,P,'L04',[['L01','L06'],['L01']]),'gambling'));
 assert.equal(has(previewRaceSynergy(r,P,'L04',[['L01'],[]]),'gambling'),false);
});
test('non-Harbor excludes both L05 recipes even when later grade could allow their other ingredients',()=>{
 const {r,selector:s}=previewRace(10,'aero-field');
 assert.equal(s.synergyPreview('L05'),null);
 for(const id of s.snapshot().offer.candidates)for(const recipe of ['overcharge','corner-master'])
   assert.equal(has(s.synergyPreview(id),recipe),false);
 // Even an injected future-pool proof is not produced by a real selector:
 // normal selector cannot offer L05 here, and the recipe remains unavailable.
 const p=previewRaceSynergy(r,P,'C04',[['L05'],['C12']]);
 assert.ok(!p.progress.some(x=>x.id==='overcharge'||x.id==='corner-master'));
});
test('a reroll invalidates offer-bound projections without touching the RNG, budget, or eligible replacements',()=>{
 const a=previewRace(19).selector,b=previewRace(19,'harbor-ring',false).selector;
 const old=a.snapshot().offer;
 for(const id of old.candidates)assert.ok(a.synergyPreview(id));
 assert.deepEqual(a.snapshot().offer.candidates,b.snapshot().offer.candidates);
 let x;
 for(const s of [a,b]){
   const offer=s.snapshot().offer;
   x=s.reroll({offerId:offer.id,index:0,expectedCardId:offer.candidates[0]});
   assert.ok(x.ok);
 }
 assert.deepEqual(a.snapshot().offer.candidates,b.snapshot().offer.candidates);
 assert.equal(a.snapshot().remainingRerolls,b.snapshot().remainingRerolls);
 assert.equal(a.synergyPreview(old.candidates[0]),null);
 for(const id of a.snapshot().offer.candidates)assert.ok(a.synergyPreview(id));
});
test('completed family and ultimate do not suggest replacements or count the same owned recipe twice',()=>{
 const r=fixture(['L02','R01','R02']);
 assert.deepEqual(synergyRaceView(r,P).completed.map(x=>x.id),['overtaking','hunting-season']);
 const p=previewRaceSynergy(r,P,'L04',[['L06','R04','L01']]);
 assert.ok(!p.progress.some(x=>x.type==='family'||x.type==='ultimate'));
 assert.ok(!p.completes.some(x=>x.type==='family'||x.type==='ultimate'));
});
