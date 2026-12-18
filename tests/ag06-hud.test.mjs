import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { streamSeed } from '../js/sim/rng.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { racePaces, raceStyles, raceGridSettings } from '../js/ui/race-setup.js';
import { ag06Settings, acceptedAG06Setting, ag06Telemetry } from '../js/ui/ag06-race-state.js';
import { readAG06Owned, recordAG06Receipt } from '../js/ui/ag06-augments.js';
import { createTestDriver } from './helpers/driver.mjs';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const grid=raceGridSettings(), setup={round:1,difficulty:'normal'};
const make=()=>createRaceLoop(track,{order:grid.order,paces:racePaces(setup),styles:raceStyles(),selectAugments:true,
  selectionSeed:streamSeed(grid.seasonSeed,'race-card:1')});

test('AG06 has one owned icon per real card and no external SVG resource',()=>{
  const base=new URL('../art/ag06/icons/',import.meta.url);
  const names=Object.keys(TRIAL_AUGMENTS).map(id=>'augment-'+id.toLowerCase()+'.svg').sort();
  assert.equal(names.length,17);
  assert.deepEqual(readdirSync(base).sort(),names);
  const sources=names.map(name=>readFileSync(new URL(name,base),'utf8'));
  assert.equal(new Set(sources).size,17);
  for(const svg of sources){
    assert.match(svg,/<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    const drawing=svg.replace('xmlns="http://www.w3.org/2000/svg"','');
    assert.doesNotMatch(drawing,/https?:\/\/|<script\b|<foreignObject\b|(?:href|src)\s*=|\bon[a-z]+\s*=/i);
  }
});

test('AG06 projects authoritative live vs finish telemetry without made-up timing',()=>{
  const s=ag06Settings('cockpit',false);
  assert.equal(s.rearView,false);
  assert.equal(s.fps,false);
  assert.equal(s.camera,'cockpit');
  assert.equal(acceptedAG06Setting('fps',true),true);
  assert.equal(acceptedAG06Setting('rearView','yes'),false);
  assert.equal(acceptedAG06Setting('unknown',true),false);
  const args={raceInfo:{position:2,cars:8,laps:10,slot:8,lights:{phase:'locked',goTick:360},standings:[]},
    view:{tick:30,started:false,lap:0,lapTime:12,bestLap:0,recoveries:0},
    dash:{speed:'42',rev:false,auto:false},artView:'tcam',trackName:'Harbor Ring',paused:false};
  const before=ag06Telemetry(args);
  assert.equal(before.rank,8);assert.equal(before.lap,null);assert.equal(before.elapsed,null);assert.equal(before.speed,42);
  args.raceInfo.lights.phase='go';
  const go=ag06Telemetry(args);
  assert.equal(go.rank,2);assert.equal(go.lap,1);assert.equal(go.elapsed,null);assert.equal(go.gap,null);
  assert.ok(!Object.hasOwn(go,'gear')&&!Object.hasOwn(go,'rpm')&&!Object.hasOwn(go,'sector'));
  Object.assign(args.raceInfo,{finished:true,standings:[{finished:true,finishTime:400},{finished:true,finishTime:402.25}]});
  Object.assign(args.view,{started:true,lap:10,lastLap:38.25});
  const finish=ag06Telemetry(args);
  assert.deepEqual([finish.lap,finish.elapsed,finish.finishTime,finish.gap,finish.gapKind],[10,38.25,396.25,2.25,'finish']);
});

test('AG06 owned HUD reads exactly the four committed actual-player receipts and archives safely',()=>{
  const model=make(), pilot=createTestDriver(track,DEFAULT_CAR), ms=1000/60;
  const receipts=[];
  let time=0;
  model.frame(time,true,true);
  assert.deepEqual(readAG06Owned({drive:model}),[]);
  while(!model.race.byId['car-0'].finished && model.race.tick<45000){
    if(model.selection.held){
      const o=model.selection.snapshot().offer;
      const id=o.candidates.find(c=>!['L02','L03'].includes(c))??o.candidates[0];
      const response=model.confirmSelection({offerId:o.id,cardId:id});
      assert.ok(response.ok);
      const before=JSON.stringify(model.race.byId[model.carId].session);
      assert.ok(recordAG06Receipt(model,response.receipt));
      assert.equal(recordAG06Receipt(model,response.receipt),false);
      const presented=readAG06Owned({drive:model});
      receipts.push([id,o.lap]);
      assert.deepEqual(presented.map(c=>[c.id,c.acquiredLap]),receipts);
      assert.strictEqual(readAG06Owned({drive:model}),presented);
      assert.equal(JSON.stringify(model.race.byId[model.carId].session),before);
      assert.ok(presented.every(c=>c.name===TRIAL_AUGMENTS[c.id].name));
      model.frame(time,true,true);
    }
    model.playInputs([pilot(model.session)]);
    model.frame(time+=ms,true,true);
  }
  assert.deepEqual(receipts,[['L06',1],['L05',3],['C01',5],['C05',7]]);
  assert.ok(model.race.byId['car-0'].finished);
  assert.deepEqual(readAG06Owned({drive:model}),[]);
  const ended=readAG06Owned({drive:model,includeFinished:true});
  assert.deepEqual(ended.map(c=>[c.id,c.acquiredLap]),receipts);
  assert.ok(ended.every(c=>!c.active&&!c.progressKind));
  assert.deepEqual(readAG06Owned({drive:make()}),[]);
});
