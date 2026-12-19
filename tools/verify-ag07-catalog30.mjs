// Complete 30-card mode qualification. Tests the real selector and both
// drivers' 60Hz race loop. No course gets a temporary L05 zone in this matrix.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,powerZonesForTrack} from '../js/sim/track.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {setDriver,PLAYER_ID} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {enableSportingReview,sportingReviewOf} from '../js/sim/sporting-review.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {trialCatalog} from '../js/sim/augment-catalog.js';
import {createTrialSelection,openTrialOffer,rerollTrialOffer,confirmTrialOffer,STAGE4_WEIGHTS,TRIAL_SELECTION_LAPS} from '../js/sim/augment-selection.js';
import {raceGridSettings,racePaces,raceStyles,parseRaceSetup,raceCardSeed} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
const json=file=>JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url))).tracks;
const defs={...json('tracks.json'),...json('ag07-courses.json')};
const ids=Array.from({length:8},(_,i)=>'car-'+i);
const initial=[...ids.slice(1),ids[0]];
const laps=TRIAL_SELECTION_LAPS;
const catalog=trialCatalog(true,true);
assert.equal(Object.keys(catalog).length,30);
assert.deepEqual(['common','rare','legendary'].map(t=>Object.values(catalog).filter(c=>c.tier===t).length),[10,11,9]);

function verifyOffers(track,id){
 let picks=0, rolls=0, locks=0, fourLegendaries=0;
 const cards=new Set();
 for(const [key,{tiers}] of STAGE4_WEIGHTS.entries()){
  let selector=createTrialSelection({raceId:'review-'+id+'-'+key,seed:127+key,catalog30:true});
  selector=Object.freeze({...selector,tierOrder:tiers});
  let order=initial;
  for(const lap of laps)for(const carId of ids){
   const car=selector.cars[carId], req={raceId:selector.raceId,carId,lap,context:{track,initialOrder:initial,order,preStart:lap===1}};
   let x=openTrialOffer(selector,req);
   assert.ok(x.ok,JSON.stringify({id,tiers,lap,carId,error:x.error}));
   selector=x.state;
   assert.equal(x.offer.tier,tiers[laps.indexOf(lap)]);
   assert.equal(x.offer.recovery,null);
   for(let k=0;k<3;k++){
    const index=(laps.indexOf(lap)+k+key+Number(carId.at(-1)))%3;
    const before=x.offer, balance=selector.cars[carId].remainingRerolls;
    const r=rerollTrialOffer(selector,{...req,offerId:before.id,index,expectedCardId:before.candidates[index]});
    if(!r.ok){assert.equal(r.state,selector); assert.match(r.error,/reroll-(?:pool|budget)-exhausted/); locks++; break;}
    assert.equal(r.state.cars[carId].remainingRerolls,balance-1);
    assert.equal(r.offer.discarded.includes(before.candidates[index]),true);
    assert.ok(r.offer.candidates.every((card,i)=>i===index?card!==before.candidates[i]:card===before.candidates[i]));
    assert.equal(r.offer.discarded.includes(r.offer.candidates[index]),false);
    selector=r.state; x=r; rolls++;
   }
   assert.equal(new Set(x.offer.candidates).size,3);
   for(const card of x.offer.candidates)assert.ok(catalog[card]?.tier===x.offer.tier&&!car.owned.includes(card)&&(card!=='L05'||powerZonesForTrack(track)));
   const cardId=x.offer.candidates.includes('L03')?'L03':x.offer.candidates[(key+lap)%3];
   const confirmed=confirmTrialOffer(selector,{...req,offerId:x.offer.id,cardId});
   assert.ok(confirmed.ok,JSON.stringify({id,tiers,lap,carId,cardId,error:confirmed.error}));
   selector=confirmed.state; picks++; cards.add(cardId);
   if(cardId==='L03')order=confirmed.receipt.gridPlan.order;
   assert.equal(confirmTrialOffer(selector,{...req,offerId:x.offer.id,cardId}).state,selector);
   if(tiers.every(t=>t==='legendary'))fourLegendaries++;
  }
  for(const a of Object.values(selector.cars))assert.equal(new Set(a.owned).size,4);
 }
 assert.deepEqual([picks,fourLegendaries],[2592,32]);
 return {picks,rolls,locks,fourLegendaries,distinctCards:[...cards].sort()};
}

function run(track,{seed=9,diff='normal',launchSeed=59,stewards=false}={}){
 const p=new URLSearchParams({seasonSeed:String(seed),diff,launchSeed:String(launchSeed)}),
   grid=raceGridSettings(p),setup=parseRaceSetup(p),launch=ag07LaunchPlan(p,null);
 const d=createRaceLoop(track,{catalog30:true,selectAugments:true,selectOpponentAugments:true,order:grid.order,
   paces:racePaces(setup),styles:raceStyles(),lights:launch.lights,selectionSeed:raceCardSeed(grid.seasonSeed,setup.round,launch.seed)});
 const r=d.race, picks=[];
 if(stewards)assert.ok(enableSportingReview(r));
 setDriver(r,PLAYER_ID,createAiDriver(PLAYER_ID,track),{log:false});
 let frame=0;
 const reset=()=>{d.hide();d.show();frame=0;d.frame(frame,true,true);};
 reset();
 while(!r.byId[PLAYER_ID].finished&&r.tick<60000){
   if(d.selection.held){
     const snap=d.selection.snapshot(), tick=r.tick, offer=snap.offer;
     assert.equal(snap.error,null); assert.equal(snap.stopTick,tick);
     assert.equal(offer.lap,laps[picks.length]); assert.equal(offer.candidates.length,3);
     const item=offer.candidates.find(c=>c!=='L03');
     assert.ok(d.confirmSelection({offerId:offer.id,cardId:item}).ok);
     assert.equal(r.tick,tick); picks.push(item); reset();
   }
   d.frame(++frame*1000/60,true,true);
 }
 assert.equal(picks.length,4);
 const finish=createRaceFinish(r);
 for(let i=0;i<1000&&finish.snapshot().phase==='settling';i++)assert.ok(finish.advance(48)>0);
 const out=finish.snapshot().result;
 assert.ok(out&&r.cars.every(c=>c.finished&&c.session.lap===10&&c.session.lapTimes.length===10));
 assert.equal(out.pointsTotal,39);
 const rivals=opponentAugmentReport(r);
 assert.deepEqual(rivals.errors,[]);
 assert.equal(rivals.receipts.length,28);
 for(const row of out.entries)assert.equal(new Set(row.augments).size,4);
 for(const a of out.entries)if(!powerZonesForTrack(track))assert.ok(!a.augments.includes('L05'));
 return {seed,diff,finishes:8,laps:80,points:39,picks,aiGrants:28,tierOrder:rivals.tierOrder,
   contacts:r.contact.log.filter(e=>e.type==='start').length,spins:r.cars.reduce((n,c)=>n+c.spin.count,0),
   recoveries:r.cars.reduce((n,c)=>n+c.session.recoveries,0),
   ...(stewards?{reviews:r.cars.map(c=>sportingReviewOf(r,c.id)).filter(Boolean)}:{})};
}

const flags=process.argv.slice(2);
const idsSelected=flags.filter(a=>!a.startsWith('--'));
assert.ok(idsSelected.every(id=>Object.hasOwn(defs,id))&&flags.every(a=>!a.startsWith('--')||['--hard','--race-only','--stewards'].includes(a)));
for(const [id,def] of Object.entries(defs)){
 if(idsSelected.length&&!idsSelected.includes(id))continue;
 const track=buildTrack(def);
 const result={id,l05:!!powerZonesForTrack(track),...(flags.includes('--race-only')?{}:verifyOffers(track,id))};
 result.race=run(track,{...(flags.includes('--hard')?{seed:2718,diff:'hard',launchSeed:86}:{}),stewards:flags.includes('--stewards')});
 console.log(JSON.stringify(result));
}
