// Player-only integration of the canonical 3-2 transaction into one actual race.
// Only the caller's committed race step may open an in-flight selection.
import { PLAYER_ID, raceStandings } from './race.js';
import { grantTrialAugment, grantTrialGridContract, isCatalog30Race, isStage4Race } from './augment.js';
import { createTrialSelection, openTrialOffer, rerollTrialOffer, confirmTrialOffer, trialSelectionView } from './augment-selection.js';

import { isSelectionLap, lapsField } from './race-format.js';
import * as selectionPreviewApi from './augment-selection.js';

import {emergencySelectionView,transactEmergency} from './repair-trade.js';
import {registerRepairBudget} from './repair-budget.js';

export const legendarySelectorReady=selectionPreviewApi.legendaryOfferVersion===1;
export const legendaryRetestSelectorReady=selectionPreviewApi.legendaryRetestOfferVersion===1;
let lifecycle = 0;
export function createRaceSelection(race,seed=race.seed) {
  const originalOrder = Object.freeze(race.cars.map(c=>c.id));
  const scope = { raceId: 'race-'+(++lifecycle), carId: PLAYER_ID };
  race.synergyTrial?.register(scope.carId,scope.raceId);
  const entry = race.byId[scope.carId];
  let state=createTrialSelection({raceId:scope.raceId,seed,...lapsField(race.laps),legendaryTrial:race.legendaryTrial,legendaryOverrides:race.legendaryOverrides,...(isCatalog30Race(race)?{catalog30:true}:{stage4:isStage4Race(race)})});
  registerRepairBudget(race,scope.carId,()=>state.cars[scope.carId]);
  // Changing only the repair decision invalidates stale equip intents without
  // rotating/reordering the three candidates or consuming candidate RNG.
  const actionToken=offer=>offer&&state.cars[scope.carId].emergencyLaps?.includes(offer.lap)?offer.id+':serviced':null;
  let selectionError=null, stopTick=null;
  let previewOffer=null, previews=new Map();
  const context=()=>({track:race.track,preStart:race.tick===0&&!!race.lights,
    initialOrder:originalOrder,order:race.cars.map(c=>c.id)});
  const stateView=()=>trialSelectionView(state,scope.carId);
  const held=()=>Boolean(stateView().offer||selectionError);
  const refuse=error=>Object.freeze({ok:false,error});
  const open=lap=>{
    const x=openTrialOffer(state,{...scope,lap,context:context()});
    stopTick=race.tick;
    if(!x.ok){selectionError=x.error;return false;} // fail closed, never substitute offers
    state=x.state;
    return true;
  };
  if(context().preStart)open(1);
  return Object.freeze({
    get raceId(){return scope.raceId;},
    get held(){return held();},
    get trackName(){return race.track.name;},
    synergyPreview(candidateId){
      const preview=race.synergyTrial?.preview;
      const offer=state.cars[scope.carId].offer;
      if(!preview||!offer?.candidates.includes(candidateId))return null;
      if(previewOffer!==offer){previewOffer=offer;previews=new Map();}
      if(!previews.has(candidateId))
        previews.set(candidateId,preview(scope.carId,candidateId,selectionPreviewApi.futureTrialCandidatePools?.(state,scope.carId,candidateId)));
      return previews.get(candidateId);
    },
    snapshot(){
      const view=stateView(),rows=raceStandings(race),i=rows.findIndex(r=>r.id===scope.carId);
      const ahead=i>0?rows[i-1]:null;
      return Object.freeze({...view,actionToken:actionToken(view.offer),emergencyRepair:emergencySelectionView(race,state,scope.carId),stopTick,error:selectionError,position:rows[i].position,totalLaps:race.laps,
        gapMetres:ahead?Math.max(0,ahead.progress-rows[i].progress):null});
    },
    // session.lap and lapTimes are appended together only after the game has
    // credited all required checkpoints plus a forward physical line crossing.
    afterRaceStep(previousLap){
      if(held())return false;
      const lap=entry.session.lap;
      if(!entry.finished&&race.tick>0&&lap===previousLap+1&&entry.session.lapTimes.length===lap
          && isSelectionLap(race.laps,lap+1)&&stateView().nextLap===lap+1){
        open(lap+1);
        return false; // current tick is already committed; drop this RAF's remaining steps
      }
      return true;
    },
    reroll({offerId,index,expectedCardId}={}){
      const offer=stateView().offer;
      if(!offer)return refuse('no-offer');
      const x=rerollTrialOffer(state,{...scope,lap:offer.lap,offerId,index,expectedCardId});
      if(!x.ok)return refuse(x.error);
      state=x.state;
      return Object.freeze({ok:true,replaced:x.replaced});
    },
    emergencyRepair({offerId}={}){
      const offer=state.cars[scope.carId].offer;
      if(!offer)return refuse('no-offer');
      const x=transactEmergency(race,state,{...scope,lap:offer.lap,offerId});
      if(!x.ok)return refuse(x.error);
      state=x.state;
      return Object.freeze({ok:true,receipt:x.receipt});
    },
    confirm({offerId,cardId,actionToken:seenToken}={}){
      const view=stateView(),offer=view.offer;
      if(!offer)return refuse('no-offer');
      if(actionToken(offer)!==(seenToken??null))return refuse('stale-decision');
      const current=context();
      const x=confirmTrialOffer(state,{...scope,lap:offer.lap,offerId,cardId,context:current});
      if(!x.ok)return refuse(x.error);
      const granted=cardId==='L03'
        ?grantTrialGridContract(race,scope.carId,originalOrder,view.remainingRerolls,x.receipt.gridPlan)
        :grantTrialAugment(race,scope.carId,cardId);
      if(!granted)return refuse('grant-rejected');
      state=x.state; // publish owned + budget only after the exact same card applies
      race.synergyTrial?.receipt(x.receipt);
      stopTick=null;
      return Object.freeze({ok:true,receipt:x.receipt,gridChanged:cardId==='L03'});
    },
  });
}
