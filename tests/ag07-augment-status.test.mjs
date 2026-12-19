import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ag07AugmentStatus, NO_AUGMENT_STATUS } from '../js/ui/ag07-augment-status.js';
import * as catalog from '../js/sim/augment-catalog.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { makeAG06OwnedIcon, readAG06Owned, recordAG06Receipt } from '../js/ui/ag06-augments.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { buildTrack } from '../js/sim/track.js';
import { streamSeed } from '../js/sim/rng.js';
import { raceGridSettings } from '../js/ui/race-setup.js';

const c=TRIAL_AUGMENTS.C02, bank=TRIAL_AUGMENTS.L05, growth=TRIAL_AUGMENTS.R03;
const row=(...progress)=>({progress});
const timer=(active,ticks,durationTicks=240)=>({active,remainingTicks:ticks,durationTicks});
const charge=(chargeMps,armed=false,extra={})=>({chargeMps,armed,...extra});

test('AG07 owned-slot timing reads only explicitly active committed windows',()=>{
  for(const progress of [{startsAt:400,remainingTicks:240,durationTicks:240},
    {...timer(false,240),startsAt:400,queued:true},{remainingTicks:120},{active:1,remainingTicks:120},
    {active:'true',remainingTicks:120}]){
    assert.equal(ag07AugmentStatus(c,row(progress)),NO_AUGMENT_STATUS);
  }
  assert.deepEqual(ag07AugmentStatus(c,row(timer(true,239))),{
    active:true,state:'active',stateText:'발동 중 · 4초 남음',progressKind:'timer',progressValue:100,
  });
  assert.deepEqual(ag07AugmentStatus(c,row(timer(true,120))),{
    active:true,state:'active',stateText:'발동 중 · 2초 남음',progressKind:'timer',progressValue:50,
  });
  assert.deepEqual(ag07AugmentStatus(c,row(timer(true,0))),{
    active:true,state:'active',stateText:'발동 중',progressKind:'timer',progressValue:0,
  });
  assert.equal(ag07AugmentStatus(c,row(timer(false,0))),NO_AUGMENT_STATUS);
  assert.equal(ag07AugmentStatus(c,row(timer(true,120)),{finished:true}),NO_AUGMENT_STATUS);
});

test('unknown or unconditional effects do not get invented timers or bogus ratios',()=>{
  const activeOnly={active:true,state:'active',stateText:'발동 중',progressKind:null,progressValue:null};
  for(const p of [{active:true},{...timer(true,50),durationTicks:0},timer(true,-1),timer(true,241),timer(true,2.5)]){
    assert.deepEqual(ag07AugmentStatus(c,row(p)),activeOnly);
  }
  assert.equal(ag07AugmentStatus({id:c.id,effects:[]},row(timer(true,120))),NO_AUGMENT_STATUS);
  assert.equal(ag07AugmentStatus(c,{progress:{0:timer(true,120)}}),NO_AUGMENT_STATUS);
  assert.equal(ag07AugmentStatus(c,row(null,timer(true,120))),NO_AUGMENT_STATUS);
});

test('an active longer effect is not masked by another finite window on the same actual card',()=>{
  const card={id:'test',effects:[{},{}]};
  assert.deepEqual(ag07AugmentStatus(card,row(timer(true,60),timer(true,180,600))),{
    active:true,state:'active',stateText:'발동 중 · 3초 남음',progressKind:'timer',progressValue:30,
  });
});

test('L05 uses actual charge, never rounds an unarmed card to ready, and switches to its committed timer',()=>{
  const need=bank.effects[0].chargeMps;
  assert.equal(ag07AugmentStatus(bank,row({chargeMps:3})),NO_AUGMENT_STATUS);
  assert.equal(ag07AugmentStatus(bank,row(charge(-1))),NO_AUGMENT_STATUS);
  assert.deepEqual(ag07AugmentStatus(bank,row(charge(0))),{
    active:false,state:'charging',stateText:'충전 0 / 120 km/h',progressKind:'charge',progressValue:0,
  });
  assert.deepEqual(ag07AugmentStatus(bank,row(charge(need-1e-8))),{
    active:false,state:'charging',stateText:'충전 119 / 120 km/h',progressKind:'charge',progressValue:99,
  });
  assert.deepEqual(ag07AugmentStatus(bank,row(charge(need,true))),{
    active:false,state:'ready',stateText:'충전 완료 · 지정 출구 대기',progressKind:'charge',progressValue:100,
  });
  assert.equal(ag07AugmentStatus(bank,row(charge(0,false,{...timer(false,240),queued:true}))),NO_AUGMENT_STATUS);
  assert.equal(ag07AugmentStatus(bank,row(charge(0,false,timer(true,239)))).progressKind,'timer');
  assert.equal(ag07AugmentStatus(bank,row(charge(0,false,timer(false,0)))).progressKind,'charge');
  assert.equal(ag07AugmentStatus(bank,row(charge(need,true)),{finished:true}),NO_AUGMENT_STATUS);
});

test('verified growth still renders and repeated reads do not change the detached state',()=>{
  const r=Object.freeze({progress:Object.freeze([Object.freeze({steps:1})])});
  assert.deepEqual(ag07AugmentStatus(growth,r),{
    active:false,state:'growth',stateText:'클린 랩 1 / 2',progressKind:'growth',progressValue:50,
  });
  assert.equal(ag07AugmentStatus(growth,r).progressValue,50);
  assert.equal(ag07AugmentStatus(growth,row({steps:-1})),NO_AUGMENT_STATUS);
});

test('live owner selection cache remains distinct for Stage 4 visual opt-in and retained ordinary AG07',()=>{
  const t=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url),'utf8')).tracks['harbor-ring']);
  const g=raceGridSettings(),seed=streamSeed(g.seasonSeed,'race-card:1');
  const drive=createRaceLoop(t,{order:g.order,selectAugments:true,selectionSeed:seed});
  assert.deepEqual(readAG06Owned({drive,authoritative:true}),[]);
  assert.deepEqual(readAG06Owned({drive:{...drive,carId:'car-1'},authoritative:true}),[]);
  const offer=drive.selection.snapshot().offer;
  const id=offer.candidates.find(c=>c!=='L03');
  const receipt=drive.confirmSelection({offerId:offer.id,cardId:id}).receipt;
  assert.equal(recordAG06Receipt(drive,receipt),true);
  const old=readAG06Owned({drive}),stage4=readAG06Owned({drive,authoritative:true});
  assert.equal(old[0].authoritative,undefined);
  assert.equal(stage4[0].authoritative,true);
  assert.strictEqual(readAG06Owned({drive}),old);
  assert.strictEqual(readAG06Owned({drive,authoritative:true}),stage4);
  assert.deepEqual(stage4.map(c=>[c.id,c.acquiredLap]),[[id,1]]);
  assert.deepEqual(readAG06Owned({drive:createRaceLoop(t),authoritative:true}),[]);
});

test('Stage 4 assets are separate from the exact 17 legacy icons and use local SVGs', {skip:!catalog.STAGE4_AUGMENTS},()=>{
  const images = new URL('../art/ag07/stage4-icons/',import.meta.url);
  const ids=['C06','R05','L04'], names=ids.map(id=>'augment-'+id.toLowerCase()+'.svg').sort();
  assert.deepEqual(readdirSync(images).sort(),names);
  const doc={createElement:tag=>({tag})}; // the actual shared HUD/results icon builder
  const svg=new Set();
  for(const id of ids){
    assert.ok(!Object.hasOwn(TRIAL_AUGMENTS,id));
    const img=makeAG06OwnedIcon(doc,{id}), file=new URL('augment-'+id.toLowerCase()+'.svg',images);
    assert.equal(img.src,file.href);
    const body=readFileSync(file,'utf8').replace('xmlns="http://www.w3.org/2000/svg"','');
    assert.match(body,/<svg\b[^>]*>/);
    assert.doesNotMatch(body,/https?:\/\/|<script\b|<foreignObject\b|(?:href|src)\s*=|\bon[a-z]+\s*=/i);
    svg.add(body);
  }
  assert.equal(svg.size,3);
  for(const id of Object.keys(TRIAL_AUGMENTS)){
    const img=makeAG06OwnedIcon(doc,{id});
    assert.equal(img.src,new URL('../art/ag06/icons/augment-'+id.toLowerCase()+'.svg',import.meta.url).href);
  }
});
