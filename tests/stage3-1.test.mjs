import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, powerZonesForTrack, project } from '../js/sim/track.js';
import { createRace, setDriver, stepRace, RIVAL_IDS } from '../js/sim/race.js';
import { DEFAULT_CAR, DT } from '../js/sim/params.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { augmentationView, grantAugment, grantTrialAugment } from '../js/sim/augment.js';
import { TRIAL_AUGMENTS, planGridContract } from '../js/sim/augment-catalog.js';
import { getRaceResult } from '../js/sim/race-results.js';

const source=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring'];
const track=buildTrack(source), A='car-1', B='car-2', C='car-3', P='car-0';
const canonical=['C01','C02','C03','C04','C05','C07','R01','R02','R03','R04','R06','L01','L02','L03','L05','L06','L07'];
const rig=opts=>createRace(track,{contacts:false,startLights:false,...opts});
const many=(r,n)=>{for(let i=0;i<n;i++)stepRace(r);};
const params=(r,id=A,inputs=()=>({}))=>{
  const out=[];
  setDriver(r,id,{carId:id,type:'fixture',peek(v){out.push([v.tick,v.effectiveParams??r.byId[id].session.params]);
    return makeInputFrame({carId:id,tick:v.tick,seq:v.tick,...inputs(v)});},commit(){}});
  return out;
};
const grant=(r,id,card,opts)=>assert.equal(grantTrialAugment(r,id,card,opts),true);
const cap=(out,stat,expected)=>assert.ok(Math.abs(out.at(-1)[1][stat]-DEFAULT_CAR[stat]*expected)<1e-11,stat);
const state=(r,id=A)=>augmentationView(r,id).cards[0].progress.find(x=>x.kind==='trial');
function at(r,id,s,speed=0,lat=0,lap=0,turn=0) {
  const session=r.byId[id].session,p=poseAt(track,s),h=p.heading;
  const x=p.x-Math.sin(h)*lat,y=p.y+Math.cos(h)*lat;
  Object.assign(session.car,{x,y,heading:h+turn,vx:Math.cos(h)*speed,vy:Math.sin(h)*speed,yaw:0,steer:0});
  const q=project(track,x,y,p.index), cp=track.checkpoints.findLastIndex(v=>v<=q.s);
  Object.assign(session,{...q,started:true,lap,dist:lap*track.length+q.s,lastCp:cp,nextCp:(cp+1)%track.checkpoints.length,
    anchorS:track.checkpoints[cp],anchorDist:lap*track.length+track.checkpoints[cp],surface:Math.abs(q.lateral)>q.halfWidth?'grass':'asphalt'});
}
const cross=(r,id,lap)=>{at(r,id,track.length-.22,34,0,lap);stepRace(r);};

test('3-1 exact 17 immutable canonical card records; no future cards or spoofed payload',()=>{
  assert.deepEqual(Object.keys(TRIAL_AUGMENTS),canonical);
  assert.deepEqual(canonical.map(id=>TRIAL_AUGMENTS[id].tier).reduce((o,t)=>(o[t]=(o[t]??0)+1,o),{}),
    {common:6,rare:5,legendary:6});
  const r=rig();
  assert.throws(()=>grantTrialAugment(r,A,'C06'));
  assert.throws(()=>grantAugment(r,A,{id:'C01',effects:[{kind:'stat',stat:'vmax',bp:5000}]}),TypeError);
  assert.ok(canonical.every(id=>Object.isFrozen(TRIAL_AUGMENTS[id])&&Object.isFrozen(TRIAL_AUGMENTS[id].effects)));
  assert.deepEqual(augmentationView(r,A).cards,[]);
});

for (const [id,stats] of Object.entries({
  C01:{vmax:1.04},C03:{grip:1.06,vmax:.99},C04:{brakeDecel:1.15},C07:{engineAccel:1.07,grip:.98},
  L01:{vmax:1.15,grip:.95},
})) test('3-1 '+id+' grants only the documented stats to the stable vehicle',()=>{
  const r=rig({order:[...RIVAL_IDS].reverse()});
  const a=params(r,A),b=params(r,B);
  grant(r,A,id);
  many(r,3);
  for(const k of Object.keys(DEFAULT_CAR))cap(a,k,stats[k]??1);
  assert.strictEqual(b.at(-1)[1],r.byId[B].session.params);
  assert.deepEqual(r.byId[A].session.params,DEFAULT_CAR);
});

test('3-1 C02 counts 360 moving race ticks starting at existing lock release, not during the red lights',()=>{
  const r=rig({startLights:true,lights:{count:3,firstTick:7,gapTicks:10,holdTicks:4}});
  const a=params(r,A,()=>({throttle:1}));
  grant(r,A,'C02');
  many(r,31);
  assert.equal(state(r).remainingTicks,360);
  cap(a,'engineAccel',1);
  stepRace(r); assert.equal(a.at(-1)[0],32); cap(a,'engineAccel',1.4);
  assert.equal(grantTrialAugment(r,B,'C02'),false);
  many(r,359); assert.equal(a.at(-1)[0],391); cap(a,'engineAccel',1.4);
  stepRace(r); assert.equal(a.at(-1)[0],392); cap(a,'engineAccel',1);
  const early=rig(), sample=params(early,A);grant(early,A,'C02');cross(early,A,0);
  cap(sample,'engineAccel',1.4); stepRace(early);cap(sample,'engineAccel',1);
  assert.equal(state(early).remainingTicks,0);
});

test('3-1 C05 halves only real off-track drag, refreshes once on physical return, rejects recovery',()=>{
  const r=rig(), input={ steer:0 }, a=params(r,A,()=>input);
  grant(r,A,'C05');
  at(r,A,450,32,8.1,0,-.5);
  r.byId[A].session.car.vx=Math.cos(r.byId[A].session.car.heading)*32;
  r.byId[A].session.car.vy=Math.sin(r.byId[A].session.car.heading)*32;
  for(let i=0;i<12&&r.byId[A].session.surface==='grass';i++)stepRace(r);
  assert.equal(r.byId[A].session.surface,'asphalt');
  cap(a,'offTrackDragScale',.5);cap(a,'engineAccel',1);
  assert.equal(state(r).remainingTicks,120);
  stepRace(r);cap(a,'engineAccel',1.08);
  const r2=rig();grant(r2,A,'C05');
  at(r2,A,450,25,8.1);
  params(r2,A,()=>({recover:1}));
  stepRace(r2);
  assert.equal(state(r2).remainingTicks,0);
  assert.equal(r2.byId[A].session.recoveries,1);
});

test('3-1 R01 only confirmed pass, first tick after, and stacks against C02 by cap',()=>{
  const r=rig(),a=params(r,A);
  grant(r,A,'C02');grant(r,A,'R01');grant(r,B,'R01');
  at(r,A,448,42,-2);at(r,B,453,25,2);
  while(!r.overtakes.log.length&&r.tick<85)stepRace(r);
  const pass=r.overtakes.log[0];assert.equal(pass.passerId,A);assert.equal(pass.tick-pass.passTick,30);
  cap(a,'engineAccel',1.4);
  stepRace(r);cap(a,'engineAccel',1.5);
  assert.equal(augmentationView(r,B).cards[0].progress[0].remainingTicks,0);
  many(r,179);cap(a,'engineAccel',1.5);stepRace(r);cap(a,'engineAccel',1.4);
});

test('3-1 R02 re-evaluates rank, max +7%, lead gets zero',()=>{
  const r=rig(), a=params(r,A);grant(r,A,'R02');
  for(const [i,c] of r.cars.entries())at(r,c.id,c.id===A?420:450+i*3,0,0,1);
  stepRace(r);cap(a,'vmax',1.07);
  at(r,A,493,0,0,1);stepRace(r);cap(a,'vmax',1);
});

test('3-1 R03 counts known complete clean laps, skips dirty or partial ones and maxes at +4%',()=>{
  const r=rig(),a=params(r,A);
  at(r,A,450,20);
  Object.assign(r.byId[A].session,{time:8,lapStart:1});
  grant(r,A,'R03');
  cross(r,A,0);stepRace(r);cap(a,'vmax',1);
  at(r,A,450,20,8.3,1);stepRace(r);
  cross(r,A,1);stepRace(r);cap(a,'vmax',1);
  cross(r,A,2);stepRace(r);cap(a,'vmax',1.02);
  cross(r,A,3);stepRace(r);cap(a,'vmax',1.04);
  cross(r,A,4);stepRace(r);cap(a,'vmax',1.04);
});

test('3-1 R04 uses each final lap total without accumulating',()=>{
  const r=rig(),a=params(r,A);grant(r,A,'R04');
  for(const [lap,vmax,accel] of [[7,1,1],[8,1.03,1.05],[9,1.06,1.10],[10,1.09,1.15]]) {
    at(r,A,450,0,0,lap-1);
    stepRace(r);cap(a,'vmax',vmax);cap(a,'engineAccel',accel);
  }
});

test('3-1 R06 only actual immediate same-lap rear within 10m; L02 only qualifying immediate front within 20m',()=>{
  const r=rig(),a=params(r,A),b=params(r,B);
  grant(r,A,'R06');grant(r,B,'L02');
  at(r,A,460,0);at(r,B,451,0);stepRace(r);
  cap(a,'brakeDecel',1.12);cap(a,'grip',1.08);cap(b,'vmax',1.10);cap(b,'engineAccel',1.15);
  at(r,B,449,0);stepRace(r);
  cap(a,'grip',1);cap(b,'vmax',1.10);
  at(r,B,439,0);stepRace(r);cap(b,'vmax',1);
  at(r,B,451,0,0,1);stepRace(r);cap(a,'grip',1);cap(b,'vmax',1);
  at(r,B,451,0);at(r,C,457,0,0,1);stepRace(r);cap(a,'grip',1.08);
  r.byId[A].ghost={since:r.tick,until:r.tick+90,max:r.tick+300};stepRace(r);cap(b,'vmax',1);
});

test('3-1 L02 ends with the passed rival, no R01 combo-extension in this stage',()=>{
  const r=rig(),a=params(r,A);
  grant(r,A,'L02');grant(r,A,'R01');
  at(r,A,448,42,-2);at(r,B,453,25,2);
  stepRace(r);cap(a,'vmax',1.10);
  while(!r.overtakes.log.length&&r.tick<85)stepRace(r);
  assert.equal(r.overtakes.log[0].passerId,A);
  stepRace(r);cap(a,'vmax',1);cap(a,'engineAccel',1.25);
});

test('3-1 L03 plans exactly one atomic pre-start grid and full reroll-spend without touching the race',()=>{
  const r=rig(), order=Object.freeze(r.cars.map(c=>c.id));
  const base={initialOrder:order,order,carId:P,preStart:true,lap:1,remainingRerolls:4};
  const result=planGridContract(base);
  assert.deepEqual(result,{order:[...order.slice(0,2),P,...order.slice(2,7)],remainingRerolls:0,spentRerolls:4});
  assert.ok(Object.isFrozen(result.order));
  assert.equal(planGridContract({...base,remainingRerolls:0}).spentRerolls,0);
  for(const patch of [{order:result.order},{preStart:false},{lap:3},{carId:A},{remainingRerolls:-1}])
    assert.equal(planGridContract({...base,...patch}),null);
  const sparse=order.slice();delete sparse[2];
  assert.equal(planGridContract({...base,order:sparse}),null);
  assert.equal(planGridContract({...base,initialOrder:sparse,order:sparse}),null);
  assert.equal(grantTrialAugment(r,P,'L03'),false);
  assert.deepEqual(r.cars.map(c=>c.id),order);
});

const approved=[
  {id:'main-hairpin',brakeStart:780,brakeEnd:900,exitS:1100},
  {id:'return-bend',brakeStart:2020,brakeEnd:2100,exitS:2290},
];

test('3-1 L05 approved loaded course only; no metadata copy, name fallback, injection, or invalid zones',()=>{
  const zones=powerZonesForTrack(track);
  assert.deepEqual(zones,approved);
  assert.ok(Object.isFrozen(zones)&&zones.every(Object.isFrozen));
  const noZones=buildTrack({...source,l05PowerZones:undefined}); // same name, no implicit Harbor data
  assert.equal(powerZonesForTrack({...track}),null);
  for(const input of [undefined,[],[{...approved[0],exitS:2500}],
      [approved[0],{...approved[1],id:approved[0].id}],
      [approved[0],{...approved[1],brakeStart:890}]]){
    const a=buildTrack({...source,l05PowerZones:input}),r=createRace(a);
    assert.equal(powerZonesForTrack(a),null);
    assert.equal(grantTrialAugment(r,A,'L05',{cornerZones:approved}),false);
    assert.deepEqual(augmentationView(r,A).cards,[]);
  }
  assert.equal(grantTrialAugment(createRace(noZones),A,'L05'),false);
  const copy=approved.map(z=>({...z})), a=buildTrack({...source,l05PowerZones:copy});
  copy[0].exitS=1000;
  assert.deepEqual(powerZonesForTrack(a),approved);
});

test('3-1 L05 official 120km/h C, no passive, threshold/physical exit and exact 240-tick +35/+15',()=>{
  const r=rig(); let brake=1;
  const a=params(r,A,()=>({brake}));
  grant(r,A,'L05');
  assert.deepEqual(TRIAL_AUGMENTS.L05.effects,
    [{kind:'trial',mechanic:'power-bank',chargeMps:120/3.6,durationTicks:240,engineAccel:3500,vmax:1500}]);
  assert.equal(state(r).chargeMps,0);assert.equal(state(r).armed,false);
  at(r,A,775,66,0,0);
  stepRace(r);cap(a,'engineAccel',1);cap(a,'vmax',1);assert.equal(state(r).chargeMps,0);
  at(r,A,785,66,0,0);
  stepRace(r);cap(a,'engineAccel',1);
  assert.ok(Math.abs(state(r).chargeMps-DEFAULT_CAR.brakeDecel*DT)<1e-12);
  const n=Math.ceil((120/3.6-1e-9)/(DEFAULT_CAR.brakeDecel*DT));
  many(r,n-2);
  assert.ok(state(r).chargeMps<120/3.6);assert.equal(state(r).armed,false);
  stepRace(r);
  assert.ok(state(r).chargeMps>=120/3.6-1e-9);
  assert.equal(state(r).armed,true);assert.equal(state(r).remainingTicks,0);
  brake=0;
  at(r,A,1102,32,0,0);stepRace(r);
  assert.equal(state(r).remainingTicks,0,'spawning past the line is not crossing');
  at(r,A,1099.8,32,0,0);stepRace(r);
  assert.equal(state(r).remainingTicks,240);assert.equal(state(r).chargeMps,0);
  const first=r.tick+1;
  cap(a,'engineAccel',1);
  brake=1;at(r,A,2040,45,0,0);many(r,8);
  cap(a,'engineAccel',1.35);cap(a,'vmax',1.15);
  assert.equal(state(r).chargeMps,0,'no charging during active boost');
  brake=0;many(r,232);
  assert.equal(r.tick,first+239);cap(a,'engineAccel',1.35);cap(a,'vmax',1.15);
  stepRace(r);cap(a,'engineAccel',1);cap(a,'vmax',1);
});

test('3-1 L05 no second episode; grass/reverse/contact/recovery excluded',()=>{
  const r=rig({contacts:true}); let brake=1,recover=0;params(r,A,()=>({brake,recover}));
  grant(r,A,'L05');
  at(r,A,790,32,8.3);stepRace(r);assert.equal(state(r).chargeMps,0);
  at(r,A,790,-30);stepRace(r);assert.equal(state(r).chargeMps,0);
  at(r,A,790,30);at(r,B,792,0);stepRace(r);
  assert.ok(r.contact.log.some(x=>x.type==='start'));assert.equal(state(r).chargeMps,0);
  at(r,B,450,0);
  at(r,A,790,40,0,9);many(r,8);
  const first=state(r).chargeMps;assert.ok(first>0);
  brake=0;stepRace(r);brake=1;many(r,8);assert.equal(state(r).chargeMps,first);
  recover=1;stepRace(r);assert.equal(state(r).chargeMps,first);
});

test('3-1 L05 charges in approved return bend and active remaining ticks clear at finish',()=>{
  const r=rig();let brake=1;const a=params(r,A,()=>({brake}));
  grant(r,A,'L05');
  at(r,A,2020.2,58,0,9);
  for(let i=0;i<120&&!state(r).armed;i++)stepRace(r);
  assert.ok(state(r).armed);
  brake=0;at(r,A,2289.8,32,0,9);stepRace(r);
  assert.equal(state(r).remainingTicks,240);
  cross(r,A,9);
  assert.ok(r.byId[A].finished);
  cap(a,'engineAccel',1.35);
  assert.deepEqual(augmentationView(r,A).cards,[]);
  assert.deepEqual(augmentationView(r,A).finishedIds,['L05']);
  stepRace(r);cap(a,'engineAccel',1);cap(a,'vmax',1);
});

test('3-1 L06 applies the selected-round penalty; 9/10 replace it by the exact rewards',()=>{
  for(const [acq,pen] of [[1,.95],[3,.93],[5,.90],[7,.85]]) {
    const r=rig(),a=params(r,A);
    at(r,A,450,0,0,acq-1);grant(r,A,'L06');stepRace(r);cap(a,'engineAccel',pen);
    at(r,A,450,0,0,7);stepRace(r);cap(a,'engineAccel',pen);
    for(const lap of [9,10]){
      at(r,A,450,0,0,lap-1);stepRace(r);
      cap(a,'engineAccel',1.35);cap(a,'vmax',1.20);cap(a,'grip',1.15);
    }
  }
  const r=rig();at(r,A,450,0,0,1);assert.equal(grantTrialAugment(r,A,'L06'),false);
});

test('3-1 L07 contact-only does not trigger; grass/wall replace all stats through this lap and next lap resets',()=>{
  const r=rig({contacts:true}),a=params(r,A);grant(r,A,'L07');
  at(r,A,450,22);at(r,B,452,0);many(r,2);
  assert.ok(r.contact.log.some(x=>x.type==='start'));
  cap(a,'engineAccel',1.12);cap(a,'grip',1.10);
  at(r,A,500,30,8.3);stepRace(r);stepRace(r);
  cap(a,'engineAccel',.9);cap(a,'grip',1);cap(a,'vmax',1);cap(a,'brakeDecel',1);
  cross(r,A,0);stepRace(r);cap(a,'engineAccel',1.12);
  at(r,A,500,20,20,1);stepRace(r);stepRace(r);cap(a,'engineAccel',.9);
});

test('3-1 staged cards clear by stable car at completion and replay/reopen only keeps classified IDs',()=>{
  const r=rig({laps:1}),a=params(r,A),ref=rig({laps:1});
  for(const card of ['C01','C02','R02','L07'])grant(r,A,card);
  const order=r.cars.map(c=>[c.id,c.slot]);
  cross(r,A,0);
  assert.equal(augmentationView(r,A).cards.length,0);
  assert.deepEqual(augmentationView(r,A).finishedIds,['C01','C02','R02','L07']);
  stepRace(r);cap(a,'engineAccel',1);
  for(const c of r.cars) if(!c.finished)at(r,c.id,track.length-.25,34);
  stepRace(r);
  const result=getRaceResult(r);
  assert.equal(result.pointsTotal,39);
  assert.deepEqual(result.entries[0].augments,['C01','C02','R02','L07']);
  assert.strictEqual(getRaceResult(r),result);
  assert.deepEqual(r.cars.map(c=>[c.id,c.slot]),order);
  assert.deepEqual(augmentationView(ref,A).cards,[]);
});

test('3-1 C05 re-entry refresh never stacks; terrain impulse matches only the scoped drag factor',()=>{
  const a=rig(), ref=rig(), aTrace=params(a,A), refTrace=params(ref,A);
  const settings={...DEFAULT_CAR,offTrackDragScale:DEFAULT_CAR.offTrackDragScale*.5};
  ref.byId[A].session.params=settings;
  grant(a,A,'C05');
  at(a,A,456,30,8.1);at(ref,A,456,30,8.1);stepRace(a);stepRace(ref);
  assert.deepEqual(a.byId[A].session.car,ref.byId[A].session.car);
  assert.equal(aTrace.at(-1)[1].offTrackDragScale,refTrace.at(-1)[1].offTrackDragScale);
  const recross=()=>{
    at(a,A,456,40,7.7,0,-.65);
    const c=a.byId[A].session.car; c.vx=Math.cos(c.heading)*40;c.vy=Math.sin(c.heading)*40;
    for(let i=0;i<8&&a.byId[A].session.surface==='grass';i++)stepRace(a);
    assert.equal(a.byId[A].session.surface,'asphalt');assert.equal(state(a).remainingTicks,120);
  };
  recross();many(a,30);recross();stepRace(a);cap(aTrace,'engineAccel',1.08);
  many(a,119);cap(aTrace,'engineAccel',1.08);
  stepRace(a);cap(aTrace,'engineAccel',1);
});

test('3-1 R06/L02 use inclusive actual distance thresholds and not a different official lap',()=>{
  const values=(gap,lap=0)=>{
    const r=rig(),a=params(r,A),b=params(r,B);
    at(r,A,500,0);at(r,B,500-gap,0,0,lap);
    r.byId[A].session.s=500;r.byId[B].session.s=500-gap;
    grant(r,A,'R06');grant(r,B,'L02');stepRace(r);
    return [a,b];
  };
  let [a,b]=values(10);cap(a,'grip',1.08);cap(b,'vmax',1.10);
  [a,b]=values(10.0001);cap(a,'grip',1);
  [a,b]=values(20);cap(b,'vmax',1.10);
  [a,b]=values(20.0001);cap(b,'vmax',1);
  [a,b]=values(9,1);cap(a,'grip',1);cap(b,'vmax',1);
});
