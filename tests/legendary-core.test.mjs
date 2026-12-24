import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createRace,setDriver,goTickOf,stepRace,raceStandings} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {trialCatalog,CATALOG30_AUGMENTS as official} from '../js/sim/augment-catalog.js';
import {enableCatalog30,grantTrialAugment,legendaryTrialOf,augmentationView,prepareAugmentStep,endRaceAugments} from '../js/sim/augment.js';
import {enableAugmentFeedback,augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {initCatalog30Effect,projectCatalog30Effect,commitCatalog30Effect,catalog30Progress} from '../js/sim/catalog30-effects.js';
import {initTrialState,commitTrialEffect,projectTrialEffect} from '../js/sim/augment-trial-effects.js';
import {powerZonesForTrack} from '../js/sim/track.js';
import {synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableSynergiesV1 as enableSynergies} from '../js/sim/synergy-runtime-v1.js'; // 규칙 1 고정 수치 검사

const read=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url))).tracks;
const harbor=buildTrack(read('tracks.json')['harbor-ring']),aero=buildTrack(read('ag07-courses.json')['aero-field']);
const P='car-0',A='car-1',zero={throttle:0,brake:0,steer:0},gas={...zero,throttle:1};
const cat=m=>trialCatalog(false,true,m), close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b].join(' != '));
const progress=(r,id,c=P)=>augmentationView(r,c).cards.find(x=>x.id===id)?.progress[0];
const stat=(r,key,id=P,t=r.tick+1)=>{
  const c=r.byId[id],s=c.session;
  return (prepareAugmentStep(r,t,raceStandings,t<=goTickOf(r.lights))?.rows[r.cars.indexOf(c)]?.params??s.params)[key]/s.params[key];
};
function fix(mode,entries=[],synergies=false){
  const r=createRace(harbor,{contacts:false});
  enableCatalog30(r,mode);enableAugmentFeedback(r,P);
  if(synergies){enableSynergies(r);for(const c of r.cars)r.synergyTrial.register(c.id,'fixture');}
  const drivers={};for(const c of r.cars){const d=drivers[c.id]=createHumanDriver(c.id);setDriver(r,c.id,d,{log:false});}
  for(const [id,cardId] of entries)assert.ok(grantTrialAugment(r,id,cardId),cardId);
  return {r,drivers,go(){while(r.tick<goTickOf(r.lights))stepRace(r);}};
}
// Explicit controlled 60Hz fixtures: only the measured tick is integrated.
// No scripted position edits count as a natural completed race.
function place(r,id,z,speed,lap=0){
  const s=r.byId[id].session,p=poseAt(r.track,z),h=p.heading,i=r.track.checkpoints.findLastIndex(x=>x<=z),a=r.track.checkpoints[i];
  Object.assign(s.car,{x:p.x,y:p.y,heading:h,vx:Math.cos(h)*speed,vy:Math.sin(h)*speed,yaw:0,steer:0});
  Object.assign(s,{s:z,index:p.index,lateral:0,halfWidth:p.halfWidth,surface:'asphalt',started:true,lap,lapTimes:Array(lap).fill(38),
    lapStart:r.tick/60-30,lastCp:i,nextCp:(i+1)%r.track.checkpoints.length,anchorS:a,anchorDist:lap*r.track.length+a,dist:lap*r.track.length+z,pushAhead:0});
}
test('catalog modes: no global replacement; only six existing cards differ; exact opt-in numerical variants',()=>{
  assert.equal(cat(undefined),official);assert.equal(cat('__proto__'),official);
  const a=cat('balance'),b=cat('candidate'),ref=cat('reference');
  assert.deepEqual(Object.keys(a),Object.keys(official));
  assert.deepEqual(Object.keys(official).filter(k=>a[k]!==official[k]),['L01','L04','L05','L06','L08','L09']);
  for(const id of Object.keys(official)){assert.equal(b[id],a[id]);assert.equal(ref[id],official[id]);}
  assert.equal(Object.keys(b).length,32);assert.equal(b.L19,undefined);assert.ok(Object.isFrozen(b.L12.effects[0]));
  assert.equal(a.L01.effects[0].bp,1800);assert.equal(a.L01.effects[1].bp,-500);
  assert.equal(a.L04.effects[0].durationTicks,720);assert.equal(a.L05.effects[0].durationTicks,270);
  assert.equal(a.L05.effects[0].chargeMps,official.L05.effects[0].chargeMps);
  assert.deepEqual(a.L06.effects[0].penalties,official.L06.effects[0].penalties);
  assert.deepEqual(a.L06.effects[0].rewards[9],{engineAccel:4000,vmax:2000,grip:1500});
  assert.equal(a.L08.effects[0].stats.brakeDecel,-1500);
  assert.equal(a.L09.effects[0].boostTicks,1920);assert.equal(a.L09.effects[0].penaltyTicks,780);
  assert.equal(b.L12.effects[0].accelPerRank,400);assert.equal(ref.L12.effects[0].accelPerRank,500);
  assert.equal(b.L13.effects[0].maxStacks,7);assert.equal(ref.L13.effects[0].maxStacks,6);
});
test('real race selector: same-pool A/B share offers and AI decisions; new IDs naturally received by player and rivals; L05 stays local',()=>{
  const opts={catalog30:true,selectAugments:true,selectOpponentAugments:true};
  const seen={player:new Set(),ai:new Set(),outside:new Set()};
  for(let seed=0;seed<128;seed++){
    const make=(t,m)=>createRaceLoop(t,{...opts,selectionSeed:seed,legendaryTrial:m});
    for(const [left,right] of [[null,'balance'],['reference','candidate']]){
      const x=make(aero,left),y=make(aero,right),o=y.selection.snapshot().offer;
      assert.deepEqual({...x.selection.snapshot().offer,id:null},{...o,id:null});assert.equal(legendaryTrialOf(y.race),right);
      const ids=d=>opponentAugmentReport(d.race).receipts.map(q=>q.cardId);
      assert.deepEqual(ids(x),ids(y));
      if(right==='candidate'){
        const next=o.candidates.find(k=>['L12','L13'].includes(k)&&!seen.player.has(k));
        if(next){assert.ok(y.confirmSelection({offerId:o.id,cardId:next}).ok);seen.player.add(next);}
        for(const id of ids(y))seen.ai.add(id);
        for(const id of o.candidates)seen.outside.add(id);
      }
      if(left===null&&seed<8){
        const reroll=d=>{const offer=d.selection.snapshot().offer;const res=d.selection.reroll({offerId:offer.id,index:1,expectedCardId:offer.candidates[1]});assert.ok(res.ok);return d.selection.snapshot();};
        const aa=reroll(x),bb=reroll(y);
        assert.deepEqual(aa.offer.candidates,bb.offer.candidates);assert.equal(aa.remainingRerolls,bb.remainingRerolls);
      }
    }
  }
  assert.deepEqual([...seen.player].sort(),['L12','L13']);for(const id of seen.player)assert.ok(seen.ai.has(id));
  assert.equal(seen.outside.has('L05'),false);assert.equal(seen.outside.size,31);
  const no=makeOfficial();assert.equal(legendaryTrialOf(no),null);assert.throws(()=>grantTrialAugment(no,P,'L12'),/Unknown/);
  function makeOfficial(){const r=createRace(harbor);enableCatalog30(r);return r;}
});
test('L12 reads all eight real official ranks after GO, separately per vehicle, never stacks across rank changes, and reports marginal cap',()=>{
  for(const [mode,per] of [['candidate',400],['reference',500]]){
    const f=fix(mode,[[P,'L12'],[P,'R02'],[P,'L01'],[A,'L12']]),{r}=f;
    f.go();assert.equal(progress(r,'L12').rank,null);assert.equal(progress(r,'L12').active,false);
    for(const n of [7,0,6,1,5,2,4,3,7]){
      for(const [i,c] of r.cars.filter(c=>c.id!==P).entries())place(r,c.id,80+i*10,20);
      place(r,P,145-n*10,20);
      assert.equal(raceStandings(r).findIndex(c=>c.id===P),n);
      close(stat(r,'engineAccel'),1+(per*n)/10000);stepRace(r);
      const v=progress(r,'L12'),a=progress(r,'L12',A),twin=mode==='candidate'?1800:1500;
      assert.equal(v.rank,n+1);assert.equal(v.nominalBp.engineAccel,per*n);
      assert.equal(v.actualBp.vmax,Math.min(twin+300*n,3000)-Math.min(twin+100*n,3000));
      assert.equal(a.actualBp.engineAccel,(a.rank-1)*per);
    }
    endRaceAugments(r);assert.equal(progress(r,'L12'),undefined);
  }
});
test('L13 fixed-step edges: exact 180/150, prior progress pause, hold, service brake vs wall, no overstack or banked excess',()=>{
  for(const [mode,max] of [['candidate',7],['reference',6]]){
    const e=cat(mode).L13.effects[0],at={from:0,until:0,special:initCatalog30Effect(e,1,1)};
    const car={session:{car:{vx:50,vy:0,heading:0},lap:0,lapTimes:[],recoveries:0,held:zero}};
    let tick=0;const step=(before,after=before,brake=0,opts={})=>{
      const s=car.session;s.car.vx=before;s.held={...zero,brake};const p=projectCatalog30Effect(e,at,car,{},++tick,null);
      p.actualBp={vmax:p.stats.vmax,engineAccel:0};s.car.vx=after;
      commitCatalog30Effect(e,at,car,{},tick,{lap:0,recoveries:0,ghost:!!opts.ghost,motion:{moved:true,...opts}},p);
      return catalog30Progress(e,at,tick);
    };
    for(let i=0;i<59;i++)step(50);assert.equal(at.special.chargeTicks,59);
    for(const [a,b,opts] of [[50-1e-8,50,{}],[50,50-1e-8,{}],[150/3.6,150/3.6,{}],[55,55,{wall:true}],[55,55,{touched:true}],[55,55,{ghost:true}],[55,55,{moved:false}]]){
      assert.equal(step(a,b,0,opts).chargeTicks,59);
    }
    assert.equal(step(50).stacks,1);assert.equal(step(50).actualBp.vmax,300);assert.equal(step(49).chargeTicks,1);
    for(let i=0;i<max*60+60;i++)step(52);
    assert.equal(at.special.stacks,max);assert.equal(at.special.chargeTicks,0);
    assert.equal(step(150/3.6).stacks,max);
    assert.equal(step(52,52,0.00001).stacks,0);assert.equal(step(52).actualBp.vmax,0);
    for(let i=0;i<60;i++)step(52);assert.equal(step(150/3.6-1e-8).stacks,0);
  }
});
test('L13 real 60Hz commits, capped telemetry, one full cue and no per-stack cues, service brake clears immediately',()=>{
  const f=fix('candidate',[[P,'L13'],[P,'L01'],[P,'C01'],[A,'L13']]),{r}=f;
  f.go();assert.equal(progress(r,'L13').chargeTicks,0);
  f.drivers[P].setInput(gas);f.drivers[A].setInput(zero);
  for(let i=1;i<=425;i++){
    place(r,P,250,54);stepRace(r);
    const p=progress(r,'L13');assert.equal(p.stacks,Math.min(7,Math.floor(i/60)),'tick '+i);
    assert.equal(p.actualBp.vmax,Math.min(800,Math.floor((i-1)/60)*300));
    const ev=augmentFeedbackView(r,P).events.filter(x=>x.id==='L13');
    assert.equal(ev.length,i<420?0:1);if(ev.length)assert.equal(ev[0].kind,'charge');
  }
  assert.equal(progress(r,'L13',A).stacks,0);
  const p=r.byId[P].session.params;
  f.drivers[P].setInput({...gas,brake:.01});stepRace(r);
  assert.equal(progress(r,'L13').stacks,0);assert.equal(progress(r,'L13').actualBp.vmax,0);
  f.drivers[P].setInput(gas);close(stat(r,'vmax'),1.22);assert.equal(r.byId[P].session.params,p);
});
const crossing=(r,lap)=>{place(r,P,r.track.length-.20,28,lap);stepRace(r);assert.equal(r.byId[P].session.lap,lap+1);};
function combo(ids){
  const f=fix('candidate',[],true),{r}=f;
  for(const [i,id] of ids.entries()){
    const lap=1+2*i;
    while(i&&r.byId[P].session.lap<lap-1)crossing(r,r.byId[P].session.lap);
    assert.ok(grantTrialAugment(r,P,id));r.synergyTrial.receipt({raceId:'fixture',carId:P,lap,cardId:id,offerId:'fixture-'+lap});
    if(!i){f.go();stepRace(r);}
  }
  return r;
}
test('candidate Redzone tracks all 720 L04 ticks; final-sprint still replaces L04 on lap 10; overcharge and corner-master retain approved zones',()=>{
  const rz=combo(['R05','L04']);close(stat(rz,'grip'),1.11);
  const grant=rz.tick;
  while(rz.tick<grant+601)stepRace(rz);close(stat(rz,'grip'),1.11);
  while(rz.tick<grant+720)stepRace(rz);
  close(stat(rz,'engineAccel'),1);close(stat(rz,'grip'),1.15);
  assert.equal(synergyRaceView(rz,P).completed.find(x=>x.id==='redzone').activeTicks,720);
  const s=combo(['L04','L06','R04']);crossing(s,8);
  close(stat(s,'engineAccel'),1.50);close(stat(s,'grip'),1.15);
  assert.equal(progress(s,'L04').queued,false);
  const power=combo(['C04','C16','L05']);assert.ok(synergyRaceView(power,P).completed.some(x=>x.id==='corner-master'));
  close(progress(power,'L05').requiredChargeMps,96/3.6);
  // Controlled release at a real approved Harbor zone exit using the same
  // post-motion observation that a driver crossing the exit supplies.
  const e=cat('candidate').L05.effects[0],c=power.byId[P],zones=powerZonesForTrack(power.track),exit=zones[0].exitS;
  const bank={from:0,until:0,special:initTrialState(e,c.session,1,zones)};
  bank.special.chargeMps=96/3.6;place(power,P,exit+.1,45,4);
  commitTrialEffect(e,bank,c,power,1000,{synergy:{overcharge:true},lap:4,started:true,surface:'asphalt',s:exit-.1,
    motion:{moved:true,surface:'asphalt',s:exit+.1,serviceBrake:0},recoveries:c.session.recoveries},[]);
  assert.equal(bank.from,1001);assert.equal(bank.until,1271);
  assert.deepEqual(projectTrialEffect(e,bank,c,power,1270,null).stat,{engineAccel:3500,vmax:1500});
  assert.equal(projectTrialEffect(e,bank,c,power,1271,null).stat,null);
});
test('candidate gambling L08 drawback mitigates exactly once; book new IDs for real implemented engine/overtake families only',()=>{
  const high=combo(['L01','L04','L06','L08']);
  assert.ok(synergyRaceView(high,P).completed.some(x=>x.id==='gambling'));
  close(stat(high,'brakeDecel'),1-.15*.70);close(stat(high,'vmax'),1.30);
  const engine=combo(['C01','L01','L13']);
  assert.deepEqual(synergyRaceView(engine,P).completed.map(x=>x.id),['engine']);
  place(engine,P,304,251/3.6,4);close(stat(engine,'engineAccel'),1.15);
  const chase=combo(['R02','L12','R07']);
  assert.deepEqual(synergyRaceView(chase,P).completed.map(x=>x.id),['overtaking']);
});
test('candidate L09 32/13 second phases repeat at 45 seconds without lap resets; none of the originals change',()=>{
  const f=fix('candidate',[[P,'L09']]);f.go();const g=f.r.tick;
  for(const [n,phase,remaining] of [[1,'boost',1919],[1920,'boost',0],[1921,'penalty',779],[2700,'penalty',0],[2701,'boost',1919]]){
    while(f.r.tick<g+n)stepRace(f.r);const p=progress(f.r,'L09');assert.equal(p.phase,phase);assert.equal(p.remainingTicks,remaining);
  }
});
test('physical wall hits at high speed cannot advance L13; sustained scrapes are not service braking, a heavy impact below 150 clears it',()=>{
  const f=fix('candidate',[[P,'L13']]),{r}=f;f.go();f.drivers[P].setInput(gas);
  for(let i=0;i<75;i++){place(r,P,250,55);stepRace(r);}
  assert.equal(progress(r,'L13').stacks,1);assert.equal(progress(r,'L13').chargeTicks,15);
  const s=r.byId[P].session;
  function wall(u,v){
    place(r,P,250,u);const h=s.car.heading,c=Math.cos(h),sn=Math.sin(h),o=s.halfWidth+r.track.grass+2;
    s.car.x-=sn*o;s.car.y+=c*o;s.car.vx=c*u-sn*v;s.car.vy=sn*u+c*v;
    s.held=zero;f.drivers[P].setInput(zero);stepRace(r);
    assert.equal(s.wallContact,0);assert.ok(s.wallHit.vn>0);
    return Math.hypot(s.car.vx,s.car.vy);
  }
  assert.ok(wall(62,4)>50);assert.equal(progress(r,'L13').stacks,1);assert.equal(progress(r,'L13').chargeTicks,15);
  assert.ok(wall(24,48)<150/3.6);assert.equal(progress(r,'L13').stacks,0);assert.equal(progress(r,'L13').chargeTicks,0);
});
