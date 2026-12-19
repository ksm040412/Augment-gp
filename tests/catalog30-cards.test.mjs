import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {buildTrack,isCatalog30Track,poseAt} from '../js/sim/track.js';
import {createRace,goTickOf,setDriver,stepRace,raceStandings} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {speedOf,stepCar} from '../js/sim/car.js';
import {DT} from '../js/sim/params.js';
import {augmentationView,enableCatalog30,grantAugment,grantTrialAugment,isCatalog30Race,isStage4Race,prepareAugmentStep} from '../js/sim/augment.js';
import {CATALOG30_AUGMENTS,STAGE4_AUGMENTS,TRIAL_AUGMENTS,trialCatalog} from '../js/sim/augment-catalog.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {createTrialSelection,openTrialOffer,confirmTrialOffer} from '../js/sim/augment-selection.js';
import {ag07AugmentStatus} from '../js/ui/ag07-augment-status.js';
import {raceResultAugmentRows} from '../js/ui/race-result-augments.js';

const read=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url))).tracks;
const harbor=buildTrack(read('tracks.json')['harbor-ring']), others=read('ag07-courses.json');
const aero=buildTrack(others['aero-field']);
const P='car-0', A='car-1', B='car-2', GAS={throttle:1,steer:0,brake:0}, BRAKE={throttle:0,steer:0,brake:1}, ZERO={throttle:0,steer:0,brake:0};
const D=['C09','C12','C16','L08','L09','R07','R08','R19','R21','R22'];
const options={catalog30:true,selectAugments:true,selectOpponentAugments:true};
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,[a,b].join(' != '));
const card=(r,id,c=P)=>augmentationView(r,c).cards.find(x=>x.id===id);
const progress=(r,id,c=P)=>card(r,id,c)?.progress[0];
const params=(r,c=P,tick=r.tick+1)=>prepareAugmentStep(r,tick,raceStandings,tick<=goTickOf(r.lights))?.rows[r.cars.indexOf(r.byId[c])]?.params??r.byId[c].session.params;
function fixture(entries,track=harbor) {
  const race=createRace(track,{contacts:false});
  enableCatalog30(race);
  for(const [c,id] of entries) assert.equal(grantTrialAugment(race,c,id),true);
  const drivers=new Map([P,A,B].map(id=>{
    const d=createHumanDriver(id);
    setDriver(race,id,d);
    return [id,d];
  }));
  const step=(inputs={})=>{
    for(const [c,d] of drivers)d.setInput(inputs[c]??ZERO);
    stepRace(race);
  };
  const go=goTickOf(race.lights);
  return {race,step,go,unlock:()=>{while(race.tick<go)step();}};
}
function position(r,id,pos,u=20,lap=0,{anchor,offset=0}={}) {
  const s=r.byId[id].session,tr=r.track,p=poseAt(tr,pos), h=p.heading;
  const index=anchor??tr.checkpoints.findLastIndex(x=>x<=pos), at=tr.checkpoints[index];
  Object.assign(s.car,{x:p.x-Math.sin(h)*offset,y:p.y+Math.cos(h)*offset,heading:h,vx:Math.cos(h)*u,vy:Math.sin(h)*u,steer:0,yaw:0,reverseHold:0});
  Object.assign(s,{index:p.index,s:pos,lateral:offset,halfWidth:p.halfWidth,surface:'asphalt',pushAhead:0,
    started:true,lap,lapStart:r.tick*DT-30,lapTimes:Array(lap).fill(30),lastCp:index,nextCp:(index+1)%tr.checkpoints.length,
    dist:lap*tr.length+pos,anchorDist:lap*tr.length+at,anchorS:at});
  return s;
}
function velocity(r,id,u) {
  const c=r.byId[id].session.car;
  c.vx=Math.cos(c.heading)*u;c.vy=Math.sin(c.heading)*u;
}
function pace(r,id,u){
  const c=r.byId[id].session.car;
  // Avoid numerical drift in exact-speed branch tests; use axis aligned velocity.
  c.vx=u;c.vy=0;
}
function cross(r,id,previous,opts={}){
  return position(r,id,r.track.length-(opts.delta??.2),25,previous,{anchor:opts.missing?1:undefined});
}

test('30 is explicit; strict counts, official 17/20 reference identity, and no L05 outside validated Harbor',()=>{
  assert.deepEqual(Object.keys(CATALOG30_AUGMENTS).filter(id=>!Object.hasOwn(STAGE4_AUGMENTS,id)),D);
  assert.deepEqual(Object.entries(CATALOG30_AUGMENTS).reduce((n,[,c])=>(n[c.tier]++,n),{common:0,rare:0,legendary:0}),{common:10,rare:11,legendary:9});
  const families=readFileSync(new URL('../docs/SYNERGIES.md',import.meta.url),'utf8').split('## 계열 10종')[1].split('## 특수')[0];
  for(const id of D){
    const canonical=families.split('\n').filter(line=>new RegExp(`\\b${id}\\b`).test(line))
      .map(line=>line.match(/^\*\*([^ ]+)/)[1]).sort();
    assert.deepEqual([...CATALOG30_AUGMENTS[id].tags].sort(),canonical);
  }
  assert.equal(trialCatalog(false),TRIAL_AUGMENTS);assert.equal(trialCatalog(true),STAGE4_AUGMENTS);
  for(const [id,card] of Object.entries(STAGE4_AUGMENTS))assert.equal(CATALOG30_AUGMENTS[id],card);
  assert.throws(()=>createRaceLoop(aero,{...options,stage4:true}),/exclusive/);
  assert.throws(()=>createRaceLoop(aero,{...options,hz:30}),/60Hz/);
  assert.throws(()=>createRaceLoop({...aero},options),/approved/);
  assert.throws(()=>createRaceLoop(buildTrack({...others['aero-field'],l05PowerZones:[]}),options),/approved/);
  assert.equal(isCatalog30Track(aero),true);
  const drive=createRaceLoop(aero,options);
  assert.equal(isCatalog30Race(drive.race),true);assert.equal(isStage4Race(drive.race),true);
  assert.equal(drive.selection.snapshot().catalog30,true);
  assert.equal(grantTrialAugment(drive.race,P,'L05'),false);
  assert.equal(grantAugment(drive.race,P,CATALOG30_AUGMENTS.L08),false);
  const r=createRace(harbor);
  assert.equal(grantAugment(r,P,{id:'L08',effects:[{kind:'stat',stat:'grip',bp:500}]}),false);
  assert.throws(()=>grantTrialAugment(r,P,'L08'),/Unknown/);
  const legacy=createRaceLoop(harbor,{selectAugments:true,selectOpponentAugments:true,stage4:true});
  assert.equal(isStage4Race(legacy.race),true);assert.equal(isCatalog30Race(legacy.race),false);
  for(const t of [harbor,aero]){
    const seen=new Set();
    for(let seed=0;seed<256;seed++){
      const raceId='D-'+seed,state=createTrialSelection({raceId,seed,catalog30:true});
      const req={raceId,carId:P,lap:1};
      const offer=openTrialOffer(state,{...req,context:{track:t,preStart:true}});
      assert.equal(offer.ok,true);
      offer.offer.candidates.forEach(x=>seen.add(x));
      const x=confirmTrialOffer(offer.state,{...req,offerId:offer.offer.id,cardId:offer.offer.candidates[0],context:{track:t===harbor?aero:harbor,preStart:true}});
      assert.equal(x.state,offer.state);assert.equal(x.error,'course-changed');
    }
    assert.equal(seen.has('L05'),t===harbor);
  }
});
test('each new ID is a real selectable player receipt, at least one native AI receipt, and a distinct local SVG',()=>{
  const player=new Set(),ai=new Set(),paths=new Set();
  const dir=new URL('../art/ag07/catalog30-icons/',import.meta.url);
  assert.equal(readdirSync(dir).length,10);
  for(const id of D){
    const svg=readFileSync(new URL(`augment-${id.toLowerCase()}.svg`,dir),'utf8');
    assert.match(svg,/viewBox="0 0 32 32"/);assert.match(svg,/<path d="[^"]+"/);
    assert.doesNotMatch(svg,/<script|href=|<image/);
    paths.add(svg.match(/<path d="([^"]+)"/)[1]);
  }
  assert.equal(paths.size,10);
  for(let seed=0;seed<256&&(player.size<10||ai.size<10);seed++){
    const d=createRaceLoop(aero,{...options,selectionSeed:seed}), offer=d.selection.snapshot().offer;
    for(const r of opponentAugmentReport(d.race).receipts)if(D.includes(r.cardId))ai.add(r.cardId);
    const id=offer.candidates.find(id=>D.includes(id)&&!player.has(id));
    if(!id)continue;
    const x=d.confirmSelection({offerId:offer.id,cardId:id});
    assert.equal(x.ok,true);assert.equal(x.receipt.cardId,id);assert.equal(card(d.race,id).acquiredTick,0);
    assert.equal(d.confirmSelection({offerId:offer.id,cardId:id}).ok,false);
    player.add(id);
  }
  assert.deepEqual([...player].sort(),D);assert.deepEqual([...ai].sort(),D);
  const entries=[{carId:P,rank:1,augments:D.slice(0,2)},{carId:A,rank:2,augments:['L09','L01']}];
  assert.deepEqual(raceResultAugmentRows({entries},P,true,true).map(x=>x.cards.map(c=>c.id)),[D.slice(0,2),['L09','L01']]);
  assert.deepEqual(raceResultAugmentRows({entries},P,true).map(x=>x.cards.map(c=>c.id)),[[],['L01']]);
});
test('C09/C12/C16 apply only on exact unrounded side of thresholds, physical short gear/braking, L08 tradeoff and stacking cap',()=>{
  const f=fixture([[P,'C09'],[P,'C12'],[P,'C16'],[A,'L08'],[A,'C04'],[A,'L01']]),{race:r}=f;
  f.unlock();
  const orig=r.byId[P].session.params, peer=r.byId[A].session.params;
  for(const [target,stat,threshold,gain,under] of [['C09','engineAccel',120,1.13,true],['C12','brakeDecel',180,1.25,false],['C16','grip',140,1.09,true]]){
    for(const diff of [-1e-6,0,1e-6]){
      position(r,P,26,1);
      pace(r,P,threshold/3.6+diff);
      const applied=under?diff<0:diff>=0;
      near(params(r)[stat],orig[stat]*(applied?gain:1));
      // Exact expected car-motion branch is multiplied by actual engine params.
      const s=r.byId[P].session,c={...s.car},selected=params(r),input=target==='C12'?BRAKE:GAS;
      stepCar(c,input,selected,'asphalt',DT);
      f.step({[P]:input});
      assert.equal(progress(r,target).active,applied);
      near(speedOf(s.car),speedOf(c));
    }
  }
  const a=params(r,A);near(a.engineAccel,peer.engineAccel*1.18);near(a.brakeDecel,peer.brakeDecel*.95);near(a.vmax,peer.vmax*1.30);
  assert.equal(r.byId[P].session.params,orig);
  assert.equal(r.byId[A].session.params,peer);
});
test('L09 first actual GO tick, exact 1800/900 phase edges with real race ticks, not reset by a valid lap',()=>{
  const f=fixture([[P,'L09'],[A,'L09']]),{race:r,go}=f, base=r.byId[P].session.params;
  f.unlock();
  assert.equal(progress(r,'L09').active,false);assert.equal(ag07AugmentStatus(CATALOG30_AUGMENTS.L09,card(r,'L09')).state,'idle');
  for(const [n,phase,remain,engine,vmax] of [
    [1,'boost',1799,1.30,1.18],[1800,'boost',0,1.30,1.18],[1801,'penalty',899,.85,.85],
    [2700,'penalty',0,.85,.85],[2701,'boost',1799,1.30,1.18],
  ]){
    while(r.tick<go+n-1){if(r.tick===go+700)cross(r,P,0);f.step();}
    const p=params(r);near(p.engineAccel,base.engineAccel*engine);near(p.vmax,base.vmax*vmax);
    const frozen=progress(r,'L09');assert.deepEqual(progress(r,'L09'),frozen);
    f.step();const view=progress(r,'L09');
    assert.equal(view.phase,phase);assert.equal(view.remainingTicks,remain);assert.equal(progress(r,'L09',A).phase,phase);
    assert.match(ag07AugmentStatus(CATALOG30_AUGMENTS.L09,card(r,'L09')).stateText,phase==='boost'?/강화/:/불이익/);
  }
  assert.equal(r.byId[P].session.lap,1);
});
test('R19 and R21 use only own credited non-terminal progress and pre/post rank, no duplicate growth or fake credit',()=>{
  const f=fixture([[P,'R19'],[P,'R21'],[A,'R21']]),{race:r}=f, base=r.byId[P].session.params;
  f.unlock();
  position(r,P,20);position(r,A,31);near(params(r).grip,base.grip*1.05);
  position(r,B,33);position(r,'car-3',35);near(params(r).grip,base.grip);
  cross(r,P,0,{missing:true});f.step();
  assert.equal(progress(r,'R21').steps,0);
  cross(r,A,0);f.step();
  assert.equal(progress(r,'R21',A).steps,1);assert.equal(progress(r,'R21').steps,0);
  cross(r,P,0);f.step();
  assert.equal(progress(r,'R21').steps,1);near(params(r).grip,base.grip*1.05);
  for(let lap=1;lap<7;lap++){
    cross(r,P,lap);f.step();assert.equal(r.byId[P].session.lap,lap+1);
    near(params(r).grip,base.grip*1.12);
    assert.equal(progress(r,'R21').growthBp,Math.min(1500,300*(lap+1)));
  }
  assert.equal(progress(r,'R21',A).steps,1);
  const late=createRace(harbor,{contacts:false});enableCatalog30(late);
  while(late.tick<goTickOf(late.lights))stepRace(late);
  cross(late,P,5);stepRace(late);
  assert.equal(grantTrialAugment(late,P,'R21'),true);
  assert.equal(progress(late,'R21').growthBp,0);
  for(let lap=6;lap<9;lap++){cross(late,P,lap);stepRace(late);assert.equal(progress(late,'R21').growthBp,(lap-5)*500);}
});
test('R22 uses real official crossing time difference, rejects leader/missed checkpoint/>1s, applies all of tenth lap only',()=>{
  for(const [target,elapsed,eligible] of [[true,58,true],[true,59,true],[true,60,false],[false,30,false]]){
    const f=fixture([[P,'R22']]),{race:r}=f, base=r.byId[P].session.params;
    f.unlock();
    cross(r,P,8,{missing:true});f.step();assert.equal(progress(r,'R22').qualified,undefined);
    // Peer truly crosses the line; subsequent seconds elapse on the real fixed clock.
    if(target){cross(r,A,8);f.step();}
    for(let n=0;n<elapsed;n++)f.step();
    cross(r,P,8);f.step();
    assert.equal(r.byId[P].session.lap,9);
    assert.equal(progress(r,'R22').qualified,target?eligible:undefined);
    if(target)near(progress(r,'R22').gapSeconds,(elapsed+1)*DT,1e-9);
    near(params(r).engineAccel,base.engineAccel*(eligible?1.12:1));near(params(r).vmax,base.vmax*(eligible?1.10:1));
    f.step();assert.equal(progress(r,'R22').active,eligible);
    cross(r,P,9);f.step();
    assert.equal(r.byId[P].finished,true);assert.equal(progress(r,'R22'),undefined);
    assert.ok(augmentationView(r,P).finishedIds.includes('R22'));
  }
});
function producePass(f,passer,passed,{qualify=false,lap=0}={}){
  const r=f.race, from=r.overtakes.log.length;
  position(r,passed,28,8,lap);position(r,passer,qualify?23:27.9,8,lap);
  f.step(); // commit new continuous position reference after test placement
  if(qualify)for(let i=0;i<121;i++)f.step();
  const before=progress(r,'R07',passer)?.chaseTicks??0;
  velocity(r,passer,qualify?22:12);
  for(let i=0;i<90&&r.overtakes.log.length===from;i++)f.step();
  const event=r.overtakes.log.at(-1);
  assert.equal(r.overtakes.log.length,from+1);
  assert.equal(event.passerId,passer);assert.equal(event.passedId,passed);
  assert.equal(event.tick-event.passTick,30);
  return {event,before};
}
test('official R07 after 120 continuous ticks and R08 per opponent per lap, next tick exact 300/240 timers',()=>{
  const f=fixture([[P,'R07'],[A,'R08']],aero),{race:r}=f;
  f.unlock();
  const a=r.byId[A].session.params,p=r.byId[P].session.params;
  const first=producePass(f,P,A);
  assert.ok(first.before<120);assert.equal(progress(r,'R07').startsAt,0);
  const r08=progress(r,'R08',A);
  assert.equal(r08.startsAt,first.event.tick+1);assert.equal(r08.remainingTicks,240);
  near(params(r,A).engineAccel,a.engineAccel*1.22);
  producePass(f,A,P);
  const second=producePass(f,P,A,{qualify:true});
  assert.equal(second.before,120);
  assert.equal(progress(r,'R08',A).startsAt,r08.startsAt); // same opponent on same lap does not refresh
  const r07=progress(r,'R07');assert.equal(r07.startsAt,second.event.tick+1);assert.equal(r07.remainingTicks,300);
  near(params(r).engineAccel,p.engineAccel*1.15);near(params(r).vmax,p.vmax*1.10);
  while(r.tick<r08.startsAt+239)f.step();
  assert.equal(progress(r,'R08',A).remainingTicks,0);assert.equal(progress(r,'R08',A).active,true);
  f.step();assert.equal(progress(r,'R08',A).active,false);
  while(r.tick<r07.startsAt+299)f.step();
  assert.equal(progress(r,'R07').remainingTicks,0);assert.equal(progress(r,'R07').active,true);
  f.step();assert.equal(progress(r,'R07').active,false);
  const fresh=producePass(f,P,A,{lap:1});
  assert.equal(progress(r,'R08',A).startsAt,fresh.event.tick+1);
  const third=producePass(f,B,A,{lap:1});
  assert.equal(progress(r,'R08',A).startsAt,third.event.tick+1);
});
