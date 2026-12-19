import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {buildTrack,isStage4Harbor,poseAt} from '../js/sim/track.js';
import {createRace,goTickOf,setDriver,stepRace,raceStandings} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createHumanDriver,createStationaryDriver} from '../js/sim/drivers.js';
import {augmentationView,enableHarborStage4,grantTrialAugment,prepareAugmentStep} from '../js/sim/augment.js';
import {STAGE4_AUGMENTS,TRIAL_AUGMENTS} from '../js/sim/augment-catalog.js';
import {stage4TierOrder,STAGE4_WEIGHTS,createTrialSelection,openTrialOffer,confirmTrialOffer,rerollTrialOffer} from '../js/sim/augment-selection.js';
import {stage4RestartAudit} from '../js/sim/stage4-restart.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';

const raw=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring'];
const harbor=buildTrack(raw);
const practice=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks['aero-field'];
const P='car-0', peer='car-1', U=100/3.6, ids=Array.from({length:8},(_,i)=>'car-'+((i+1)%8));
const laps=[1,3,5,7], tiers=['common','rare','legendary'];
const options={selectAugments:true,selectOpponentAugments:true,stage4:true};
const step=1000/60+.00001;
const GAS={steer:0,throttle:1,brake:0},BRAKE={steer:0,throttle:0,brake:1},ZERO={steer:0,throttle:0,brake:0};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,[a,b].join(' != '));
const name=order=>order.map(t=>t[0]).join('');
const progress=(r,id,c=P)=>augmentationView(r,c).cards.find(a=>a.id===id)?.progress[0];
function pureLoop(card, lights){
  for(let selectionSeed=0;selectionSeed<250;selectionSeed++){
    const d=createRaceLoop(harbor,{...options,lights,selectionSeed}),offer=d.selection.snapshot().offer;
    if(!offer.candidates.includes(card))continue;
    assert.ok(d.confirmSelection({offerId:offer.id,cardId:card}).ok);
    return d;
  }
  throw Error('Candidate not found: '+card);
}
function place(s,at=400,u=U+.1){
  const pos=poseAt(harbor,at),h=pos.heading;
  Object.assign(s.car,{x:pos.x,y:pos.y,heading:h,vx:Math.cos(h)*u,vy:Math.sin(h)*u,steer:0,yaw:0,reverseHold:0});
  Object.assign(s,{index:pos.index,s:at,lateral:0,halfWidth:pos.halfWidth,surface:'asphalt'});
}
function crossing(r,id,previous,{reverse=false,missing=false,recover=false}={}){
 const s=r.byId[id].session,last=harbor.checkpoints.length-1,z=reverse?.25:harbor.length-.22;
 place(s,z,reverse?-28:28);
 const anchor=harbor.checkpoints[missing?6:last];
 Object.assign(s,{started:true,lap:previous,lapStart:r.tick/60-39,lapTimes:Array(previous).fill(39),
   lastCp:missing?6:last,nextCp:missing?7:0,dist:previous*harbor.length+z,anchorDist:previous*harbor.length+anchor,anchorS:anchor});
 if(recover){const d=createHumanDriver(id);d.setInput({recover:1});setDriver(r,id,d);}
}
function stats(r,id,t){const c=r.byId[id];return prepareAugmentStep(r,t,raceStandings,false)?.rows[r.cars.indexOf(c)]?.params??c.session.params;}
function quiet(d){
 const r=d.race;
 r.contacts=false; // deterministic boundary fixture only; full races keep contact.
 for(const c of r.cars)if(!c.isPlayer)setDriver(r,c.id,createStationaryDriver(c.id));
 const h=createHumanDriver(P);setDriver(r,P,h);
 return (v=ZERO)=>{h.setInput(v);stepRace(r);};
}

test('only validated authorized Harbor, exact stock pool, 60Hz and both real selectors',()=>{
  assert.equal(isStage4Harbor(harbor),true);
  const fake=buildTrack({...practice,name:'하버 링',l05PowerZones:raw.l05PowerZones});
  const shifted=buildTrack({...raw,l05PowerZones:[{...raw.l05PowerZones[0],exitS:1099},raw.l05PowerZones[1]]});
  for(const t of [fake,shifted,{...harbor},buildTrack({...raw,l05PowerZones:[]})]){
    assert.equal(isStage4Harbor(t),false);assert.throws(()=>createRaceLoop(t,options),/official/);
  }
  assert.throws(()=>createRaceLoop(harbor,{...options,hz:30}),/60Hz/);
  assert.throws(()=>createRaceLoop(harbor,{...options,selectOpponentAugments:false}),/both/);
  assert.equal(Object.keys(TRIAL_AUGMENTS).length,17);assert.equal(Object.keys(STAGE4_AUGMENTS).length,20);
  const ordinary=createRace(harbor);
  for(const id of ['C06','R05','L04'])assert.throws(()=>grantTrialAugment(ordinary,P,id),/Unknown/);
  for(const [id,v] of Object.entries(TRIAL_AUGMENTS))assert.equal(STAGE4_AUGMENTS[id],v);
});
test('actual original 81 weighted grade orders: three distinct same-grade offers, legal rerolls and 4 receipts for 8 IDs',()=>{
  // All tiers have six always-eligible IDs on approved Harbor, so every
  // possible player/opponent ownership prefix leaves at least 6−depth (≥3),
  // whatever the candidate RNG or valid picks. C02/L03 can only add options.
  for(const tier of tiers)for(let depth=0;depth<4;depth++){
    const base=Object.values(STAGE4_AUGMENTS).filter(c=>c.tier===tier&&!['C02','L03'].includes(c.id));
    const reachable=(picked,start)=>{
      if(picked.length===depth){assert.ok(base.filter(c=>!picked.includes(c.id)).length>=3);return;}
      for(let i=start;i<base.length;i++)reachable([...picked,base[i].id],i+1);
    };
    reachable([],0);
  }
  const weights=[0,0,0,0,0];
  for(const x of STAGE4_WEIGHTS)weights[x.tiers.filter(t=>t==='legendary').length]+=x.weight;
  assert.deepEqual(weights,[28_800_000,86_400_000,57_600_000,15_360_000,3_840_000]);
  const bank=new Map();
  for(let seed=0;seed<16384&&bank.size<81;seed++)if(!bank.has(name(stage4TierOrder(seed))))bank.set(name(stage4TierOrder(seed)),seed);
  assert.equal(bank.size,81);
  let opens=0,confirms=0,rerolls=0,locks=0,gridMoves=0;
  const picked=new Map();
  for(const [key,seed] of bank)for(const policy of ['front','new','grid']){
    let order=ids;
    const raceId='harbor-20-'+key+'-'+policy;
    let state=createTrialSelection({raceId,seed,carIds:ids,stage4:true});
    for(const lap of laps)for(const carId of ids){
      const req={raceId,carId,lap,context:{track:harbor,preStart:lap===1,initialOrder:ids,order}};
      const original=state,open=openTrialOffer(state,req);
      assert.ok(open.ok);opens++;
      state=open.state;let offer=open.offer;
      assert.equal(offer.candidates.length,3);assert.equal(new Set(offer.candidates).size,3);
      for(const other of ids)if(other!==carId)assert.equal(state.cars[other],original.cars[other]);
      const fav=policy==='new'?['C06','R05','L04','L05']:policy==='grid'?['L03','C02','L05']:[];
      if(policy!=='front')for(let i=0;i<5&&!fav.some(id=>offer.candidates.includes(id));i++){
        const before=state.cars[carId].remainingRerolls;
        const rr=rerollTrialOffer(state,{...req,offerId:offer.id,index:0,expectedCardId:offer.candidates[0]});
        if(!rr.ok){assert.equal(rr.state,state);assert.match(rr.error,/reroll-(?:pool|budget)-exhausted/);locks++;break;}
        assert.equal(rr.state.cars[carId].remainingRerolls,before-1);
        assert.deepEqual(offer.candidates.slice(1),rr.offer.candidates.slice(1));
        assert.ok(!rr.offer.discarded.includes(rr.offer.candidates[0]));
        state=rr.state;offer=rr.offer;rerolls++;
      }
      assert.equal(new Set(offer.candidates).size,3);
      for(const id of offer.candidates)assert.ok(STAGE4_AUGMENTS[id].tier===offer.tier&&!state.cars[carId].owned.includes(id));
      const cardId=fav.find(id=>offer.candidates.includes(id))??offer.candidates[0];
      const b=state.cars[carId].remainingRerolls,r=confirmTrialOffer(state,{...req,offerId:offer.id,cardId});
      assert.ok(r.ok);assert.equal(r.receipt.recovery,null);confirms++;
      picked.set(cardId+':'+lap,(picked.get(cardId+':'+lap)??0)+1);
      if(cardId==='L03'){gridMoves++;assert.equal(carId,P);assert.equal(lap,1);assert.equal(r.receipt.spentRerolls,b);order=r.receipt.gridPlan.order;}
      state=r.state;
      assert.equal(confirmTrialOffer(state,{...req,offerId:offer.id,cardId}).state,state);
    }
    for(const c of Object.values(state.cars)){assert.equal(new Set(c.owned).size,4);assert.deepEqual(c.history.map(h=>h.lap),laps);}
  }
  assert.equal(opens,7776);assert.equal(confirms,7776);assert.ok(rerolls&&locks&&gridMoves);
  for(const id of ['C06','R05','L04'])for(const lap of laps)assert.ok(picked.has(id+':'+lap));
});
test('R05/L04 authoritative GO windows, 600/900 elapsed, shared caps, and finish cleanup',()=>{
  const lights=ag07LaunchPlan(new URLSearchParams('launchSeed=86')).lights;
  const race=createRace(harbor,{lights,contacts:false});
  enableHarborStage4(race);
  for(const id of ['R05','C03','L07'])assert.equal(grantTrialAugment(race,P,id),true);
  for(const id of ['L04','C02'])assert.equal(grantTrialAugment(race,peer,id),true);
  const go=goTickOf(lights),a=race.byId[P].session.params,b=race.byId[peer].session.params;
  assert.equal(go,402);
  while(race.tick<go)stepRace(race);
  assert.equal(progress(race,'R05').active,false);
  assert.equal(progress(race,'R05').queued,true);
  assert.equal(progress(race,'L04',peer).remainingTicks,600);
  near(stats(race,P,go+1).grip,a.grip*1.30);
  near(stats(race,peer,go+1).engineAccel,b.engineAccel*1.5);
  near(stats(race,peer,go+1).grip,b.grip*.92);
  stepRace(race);
  assert.equal(progress(race,'R05').active,true);assert.equal(progress(race,'R05').remainingTicks,899);
  while(race.tick<go+600)stepRace(race);
  assert.equal(progress(race,'L04',peer).active,true);assert.equal(progress(race,'L04',peer).remainingTicks,0);
  stepRace(race);assert.equal(progress(race,'L04',peer).active,false);
  near(stats(race,peer,race.tick+1).grip,b.grip);
  while(race.tick<go+901)stepRace(race);
  assert.equal(progress(race,'R05').active,false);
  near(stats(race,P,race.tick+1).grip,a.grip*1.16);
  crossing(race,peer,9);stepRace(race);
  assert.deepEqual(augmentationView(race,peer).finishedIds,['L04','C02']);
  assert.deepEqual(augmentationView(race,peer).cards,[]);
  assert.equal(progress(createRace(harbor),'R05'),undefined);
});
test('R05/L04 acquire only at each owner’s credited lap and refresh on non-pick laps, not reverse/missing/recover',()=>{
  const race=createRace(harbor,{contacts:false});enableHarborStage4(race);
  while(race.tick<goTickOf(race.lights))stepRace(race);
  for(const [i,id] of ['car-1','car-2','car-3'].entries()){
    const previous=1+i*2,card=i===1?'R05':'L04';
    for(const flags of [{missing:true},{reverse:true},{recover:true}]){
      crossing(race,id,previous,flags);stepRace(race);
      assert.equal(race.byId[id].session.lap,previous);
      assert.equal(grantTrialAugment(race,id,card),false);
    }
    crossing(race,id,previous);stepRace(race);
    assert.equal(race.byId[id].session.lap,previous+1);
    assert.equal(grantTrialAugment(race,id,card),true);
    assert.equal(progress(race,card,id).startsAt,race.tick+1);
    assert.equal(progress(race,card,id).remainingTicks,card==='R05'?900:600);
    const other=progress(race,'L04','car-1').startsAt;
    crossing(race,id,previous+1);stepRace(race);
    assert.equal(progress(race,card,id).startsAt,race.tick+1);
    if(id!=='car-1')assert.equal(progress(race,'L04','car-1').startsAt,other);
  }
});
test('real C06 receipt: no grid or stop fire; strict actual threshold, brake priority, next tick and 240 nonstacking active ticks',()=>{
 const d=pureLoop('C06'),r=d.race,s=d.session,next=quiet(d);
 while(s.locked)next(GAS);
 assert.equal(stage4RestartAudit(r,P).arms.length,0);
 const watch=()=>stage4RestartAudit(r,P);
 place(s,400,0);next(GAS);assert.equal(watch().arms.length,0);
 s.started=true;s.lastCp=2;s.nextCp=3;s.dist=400;s.anchorDist=harbor.checkpoints[2];s.anchorS=s.anchorDist;
 place(s,400,U-.005);next(BRAKE);assert.equal(watch().arms.length,0);
 place(s);next({...GAS,brake:1});
 assert.equal(watch().arms.length,1);assert.equal(watch().activations.length,0);
 next(GAS);const f=watch().activations[0];
 assert.equal(f.from,r.tick+1);assert.equal(progress(r,'C06').active,false);assert.equal(progress(r,'C06').queued,true);
 assert.equal(f.until-f.from,240);near(stats(r,P,f.from).engineAccel,s.params.engineAccel*1.20);
 while(r.tick<f.until-1)next();
 assert.equal(watch().activations[0].appliedTicks,240);
 assert.equal(progress(r,'C06').active,true);assert.equal(progress(r,'C06').remainingTicks,0);
 next();assert.equal(progress(r,'C06').active,false);
 place(s);next(BRAKE);next(GAS);assert.equal(watch().activations.length,1);
 const peerRow=augmentationView(r,peer);assert.deepEqual(peerRow.cards.map(x=>x.id),opponentAugmentReport(r).cars[peer].history.map(x=>x.cardId));
});
test('live selector locks all timers and input across four offers; no update in paused frames',()=>{
 const d=pureLoop('R05'),r=d.race;
 let t=0;
 d.frame(t,true);
 while(d.race.tick<410){t+=step;d.frame(t,true);}
 assert.equal(progress(r,'R05').active,true);
 const p=progress(r,'R05'),peer=augmentationView(r,'car-1'),tick=r.tick;
 assert.equal(d.frame(t+=4200,false),0);d.hide();assert.equal(d.frame(t+=20_000,true),0);d.show();assert.equal(d.frame(t+=40_000,true),0);
 assert.equal(r.tick,tick);assert.deepEqual(progress(r,'R05'),p);assert.deepEqual(augmentationView(r,'car-1'),peer);
 d.frame(t+=step,true);assert.equal(r.tick,tick+1);assert.equal(progress(r,'R05').remainingTicks,p.remainingTicks-1);
});
