import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRace, setDriver, stepRace, goTickOf } from '../js/sim/race.js';
import { createRaceFinish, getRaceResult } from '../js/sim/race-results.js';
import { createHumanDriver, createStationaryDriver } from '../js/sim/drivers.js';
import { augmentationView, finishedAugmentIds } from '../js/sim/augment.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { installOpponentAugments, opponentAugmentReport } from '../js/sim/opponent-augments.js';
import { createAiDriver } from '../js/sim/ai.js';
import { racePaces, raceGridSettings, raceStyles, raceCardSeed } from '../js/ui/race-setup.js';
import { streamSeed } from '../js/sim/rng.js';

const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url)));
const track=buildTrack(read('tracks.json').tracks['harbor-ring']);
const opponents=['car-1','car-2','car-3','car-4','car-5','car-6','car-7'];
const cards=(r,id)=>augmentationView(r,id).cards.map(x=>x.id);
function rfixture(seed=0){
  const r=createRace(track,{contacts:false});
  installOpponentAugments(r,{seed,raceId:'fixture'});
  return r;
}
function crossing(r,id,{lap=1,miss=false,reverse=false,recover=false}={}){
  const c=r.byId[id],s=c.session,last=track.checkpoints.length-1;
  const at=reverse?.22:track.length-.22,p=poseAt(track,at),u=reverse?-28:28;
  Object.assign(s.car,{x:p.x,y:p.y,heading:p.heading,vx:Math.cos(p.heading)*u,vy:Math.sin(p.heading)*u,yaw:0});
  Object.assign(s,{s:at,index:p.index,halfWidth:p.halfWidth,lateral:0,dist:lap*track.length+at,
    started:true,lap,lapStart:r.tick/60-40,lapTimes:Array(lap).fill(40),
    lastCp:miss?6:last,nextCp:miss?7:0,anchorS:track.checkpoints[last],
    anchorDist:lap*track.length+track.checkpoints[last]});
  if(recover){const driver=createHumanDriver(id);driver.setInput({recover:1});setDriver(r,id,driver);}
}
const toGo=r=>{while(r.tick<goTickOf(r.lights))stepRace(r);};
const cleanReport=r=>opponentAugmentReport(r).receipts.map(({raceId,offerId,...x})=>x);

test('all eight share the selected grade order but seven opponents get isolated pre-grid receipts',()=>{
  const d=createRaceLoop(track,{selectAugments:true,selectOpponentAugments:true,selectionSeed:0});
  const r=d.race,report=opponentAugmentReport(r);
  assert.equal(d.selection.held,true);
  assert.deepEqual(report.tierOrder,d.selection.snapshot().tierOrder);
  assert.equal(report.receipts.length,7);
  assert.deepEqual(report.receipts.map(x=>x.carId),opponents);
  assert.ok(report.receipts.every(x=>x.lap===1&&x.tick===0&&x.tier===report.tierOrder[0]&&x.cardId!=='L03'));
  assert.ok(report.receipts.every(x=>x.raceId===d.selection.raceId));
  assert.ok(report.receipts.every(x=>x.initialCandidates.length===3&&new Set(x.candidates).size===3));
  for(const receipt of report.receipts){
    assert.deepEqual(cards(r,receipt.carId),[receipt.cardId]);
    if(receipt.reroll){
      assert.equal(receipt.spentRerolls,1);
      assert.equal(receipt.remainingRerolls,3);
      assert.equal(receipt.reroll.index,0);
      assert.ok(receipt.initialCandidates.every(id=>!TRIAL_AUGMENTS[id].tags.includes(receipt.preferred)));
      assert.deepEqual(receipt.candidates.slice(1),receipt.initialCandidates.slice(1));
    }else assert.equal(receipt.spentRerolls,0);
  }
  assert.deepEqual(cards(r,'car-0'),[]);
  assert.deepEqual(report.errors,[]);
  assert.throws(()=>report.receipts.push(1),TypeError);
  assert.equal(d.frame(30000,true),0);
  assert.equal(r.tick,0);
});

test('separate selection randomness never alters human draws, other drivers, or early RNG',()=>{
  function act(on,reroll){
    const d=createRaceLoop(track,{selectAugments:true,selectOpponentAugments:on,selectionSeed:12});
    const before=d.selection.snapshot().offer;
    if(reroll)d.selection.reroll({offerId:before.id,index:0,expectedCardId:before.candidates[0]});
    return {before,after:d.selection.snapshot().offer,rng:d.race.aiRng.state,
      drivers:d.race.cars.map(c=>[c.id,c.driver.type,c.driver.pace]),reported:opponentAugmentReport(d.race),race:d.race};
  }
  const stock=act(false,true),on=act(true,true),pristine=act(true,false);
  assert.deepEqual(on.before.candidates,stock.before.candidates);
  assert.deepEqual(on.after.candidates,stock.after.candidates);
  assert.equal(on.rng,stock.rng);
  assert.deepEqual(on.drivers,stock.drivers);
  assert.deepEqual(cleanReport(on.race),cleanReport(pristine.race));
  assert.equal(stock.reported,null);
  assert.equal(raceCardSeed(12,3),streamSeed(12,'race-card:3'));
  const same=launch=>cleanReport(createRaceLoop(track,{selectOpponentAugments:true,selectionSeed:raceCardSeed(12,3,launch)}).race);
  assert.deepEqual(same(59),same(59));
  assert.notDeepEqual(same(59),same(86));
});

test('only actual crossing pays, then ID ordering and no controller-based reassignment',()=>{
  const r=rfixture(),n=opponents.length;
  toGo(r);
  crossing(r,'car-2',{miss:true});stepRace(r);
  crossing(r,'car-2',{reverse:true});stepRace(r);
  crossing(r,'car-2',{recover:true});stepRace(r);
  assert.equal(r.byId['car-2'].session.lap,1);
  assert.equal(opponentAugmentReport(r).receipts.length,n);
  // Intentionally reorder actual iteration and keep swapped controller.
  r.cars.reverse();
  crossing(r,'car-7');crossing(r,'car-2');stepRace(r);
  const edges=opponentAugmentReport(r).receipts.slice(n);
  assert.deepEqual(edges.map(x=>[x.carId,x.lap,x.tick,x.effectTick]),
    [['car-2',3,r.tick,r.tick+1],['car-7',3,r.tick,r.tick+1]]);
  assert.equal(r.byId['car-2'].driver.type,'human');
  assert.equal(r.byId['car-0'].session.lap,0);
  stepRace(r);
  assert.equal(opponentAugmentReport(r).receipts.length,n+2);
  assert.deepEqual(cards(r,'car-2'),opponentAugmentReport(r).cars['car-2'].history.map(x=>x.cardId));
});

test('only the actual human lap opens a held picker after any same-step opponents',()=>{
  const d=createRaceLoop(track,{selectAugments:true,selectOpponentAugments:true,selectionSeed:0});
  const r=d.race,o=d.selection.snapshot().offer;
  assert.ok(d.confirmSelection({offerId:o.id,cardId:o.candidates[0]}).ok);
  d.frame(0,true);
  let now=0;
  while(r.tick<goTickOf(r.lights)){now+=1000/60;d.frame(now,true);}
  crossing(r,'car-2');
  now+=5*1000/60;
  assert.ok(d.frame(now,true)>1);
  assert.equal(d.selection.held,false);
  crossing(r,'car-3');crossing(r,'car-0');
  now+=4*1000/60;
  assert.equal(d.frame(now,true),1);
  assert.equal(d.selection.snapshot().offer.lap,3);
  const last=opponentAugmentReport(r).receipts.at(-1);
  assert.deepEqual([last.carId,last.lap,last.tick],['car-3',3,d.selection.snapshot().stopTick]);
  assert.equal(d.frame(now+2800,true),0);
});

test('settling after the human has already finished still pays opponents on their real laps',()=>{
  const r=rfixture();
  toGo(r);
  crossing(r,'car-0',{lap:9}); crossing(r,'car-5',{lap:1});stepRace(r);
  assert.equal(r.byId['car-0'].finished,true);
  for(const lap of [3,5]){
    crossing(r,'car-5',{lap});
    const finish=createRaceFinish(r);
    assert.equal(finish.advance(1),1);
  }
  const won=opponentAugmentReport(r).cars['car-5'].history;
  assert.deepEqual(won.map(x=>x.lap),[1,3,5,7]);
  assert.equal(new Set(won.map(x=>x.cardId)).size,4);
  for(const id of opponents){setDriver(r,id,createStationaryDriver(id));crossing(r,id,{lap:9});}
  stepRace(r);
  assert.equal(getRaceResult(r).pointsTotal,39);
  assert.deepEqual(finishedAugmentIds(r,'car-5'),won.map(x=>x.cardId));
  assert.deepEqual(cards(r,'car-5'),[]);
  assert.equal(opponentAugmentReport(r).ended,true);
  assert.equal(opponentAugmentReport(createRace(track)),null);
});

test('natural race: seven times four real AI receipts / ten laps each / 39 points',()=>{
  const seed=11,round=1;
  const grid=raceGridSettings(new URLSearchParams('seasonSeed='+seed));
  const r=createRace(track,{seed:1,order:grid.order});
  const paces=racePaces({round,difficulty:'normal'}),styles=raceStyles();
  for(const c of r.cars)setDriver(r,c.id,createAiDriver(c.id,track,{pace:c.isPlayer?1:paces[c.id],style:styles[c.id]}));
  installOpponentAugments(r,{seed:streamSeed(seed,'race-card:'+round),raceId:'natural'});
  while(r.finishOrder.length<8&&r.tick<45000)stepRace(r);
  assert.deepEqual(opponentAugmentReport(r).errors,[]);
  assert.equal(r.finishOrder.length,8);
  assert.ok(r.cars.every(c=>c.session.lap===10&&c.session.lapTimes.length===10));
  assert.equal(getRaceResult(r).pointsTotal,39);
  const report=opponentAugmentReport(r);
  assert.equal(report.receipts.length,28);
  for(const id of opponents){
    const history=report.cars[id].history;
    assert.deepEqual(history.map(x=>x.lap),[1,3,5,7]);
    assert.deepEqual(history.map(x=>x.tier),report.tierOrder);
    assert.equal(new Set(history.map(x=>x.cardId)).size,4);
    assert.ok(history.reduce((n,x)=>n+x.spentRerolls,0)<=4);
    assert.equal(cards(r,id).length,0);
    assert.deepEqual(finishedAugmentIds(r,id),history.map(x=>x.cardId));
  }
  assert.equal(getRaceResult(r).entries.find(c=>c.carId==='car-0').augments,undefined);
});
