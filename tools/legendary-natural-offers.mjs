// Discover a real first-lap offer for each new card. Search no further than necessary;
// no rerolls, fixed tiers or candidate replacement. Verifies a real selector receipt.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {courseTrack,paramsFor,raceSetup} from './find-synergy-seeds.mjs';
import {createTrialSelection,openTrialOffer,confirmTrialOffer} from '../js/sim/augment-selection.js';
import {gridOrder,PLAYER_ID} from '../js/sim/race.js';
export function findLegendarySeeds(course='harbor-ring'){
 const track=courseTrack(course),out={};
 for(let seasonSeed=1;seasonSeed<=2048&&Object.keys(out).length<2;seasonSeed++){
  const params=paramsFor(course,seasonSeed);params.set('legendary','candidate');
  const {grid,seed}=raceSetup(params),raceId='legendary-natural';
  const state=createTrialSelection({raceId,seed,catalog30:true,legendaryTrial:'candidate'});
  const scoped={raceId,carId:PLAYER_ID,lap:1,context:{track,preStart:true,initialOrder:gridOrder(grid.order),order:gridOrder(grid.order)}};
  const o=openTrialOffer(state,scoped);assert.ok(o.ok);
  for(const cardId of ['L12','L13'])if(!out[cardId]&&o.offer.candidates.includes(cardId)){
   const c=confirmTrialOffer(o.state,{...scoped,offerId:o.offer.id,cardId});assert.ok(c.ok);assert.equal(c.receipt.cardId,cardId);
   out[cardId]={course,seasonSeed,launchSeed:59,offer:[...o.offer.candidates],pick:cardId,lap:1,rerolls:0,query:'?'+params};
  }
 }assert.equal(Object.keys(out).length,2);return out;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)console.log(JSON.stringify(findLegendarySeeds(process.argv[2]),null,2));
