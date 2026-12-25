// A single synchronous boundary shared by the player and each of the 7 AI.
import {reserveServiceReroll} from './augment-selection.js';
import {lastSelectionLap} from './race-format.js';
import {previewEmergency,commitEmergency} from './damage-recovery.js';

export function emergencySelectionView(race,state,carId){
  const car=state.cars[carId],o=car?.offer;
  if(!o||o.lap===1||race.byId[carId].finished)return null;
  const v=previewEmergency(race,carId,o.lap);
  if(!v)return null;
  const used=car.emergencyLaps??[];
  const reason=used.includes(o.lap)?'repair-stage-used':used.length>=2?'repair-limit':
    !car.remainingRerolls?'reroll-budget-exhausted':v.reason??null;
  return Object.freeze({...v,offerId:o.id,lap:o.lap,reason,canUse:!reason,cost:1,remainingRerolls:car.remainingRerolls});
}

export function transactEmergency(race,state,req){
  const no=error=>Object.freeze({ok:false,state,error});
  const car=state.cars[req.carId],o=car?.offer;
  if(!o||state.raceId!==req.raceId||o.lap!==req.lap||o.id!==req.offerId)return no('stale-offer');
  const v=emergencySelectionView(race,state,req.carId);
  if(!v?.canUse)return no(v?.reason??'repair-unavailable');
  const debit=reserveServiceReroll(state,req,{tick:race.tick,part:v.part,before:v.before,after:v.after});
  if(!debit.ok)return no(debit.error);
  const {receipt}=debit;
  // No callback, yield, DOM, card RNG, or other operation between this commit
  // and the caller's publication of the already-validated selector state.
  if(!commitEmergency(race,req.carId,o.lap,receipt))return no('stale-repair');
  return Object.freeze({ok:true,state:debit.state,receipt});
}

// Trial AI policy (not approved balance). All inputs are this car's own
// current offer and repair telemetry; there is no RNG or future-card lookahead.
export function shouldEmergency(v,{lap,totalLaps,bestScore}){
  if(!v?.canUse||v.before<20)return false;
  const remaining=totalLaps-lap+1;
  if(remaining<=0)return false;
  const before=v.lossBefore??{},after=v.lossAfter??{};
  const actualGain=Math.max(0,...Object.keys(before).map(k=>(after[k]??0)-before[k]));
  if(actualGain<=0)return false; // e.g. another damaged part still masks this at cap
  const soon=v.progress!=null&&v.progress>=.8;
  // Sensible per-lap thresholds, stricter if a useful new card is unlikely
  // without spending the final reroll. A genuine severe, useful repair wins.
  const threshold=3.8+(v.remainingRerolls===1&&bestScore===0?1.2:0)+(soon?1:0)
    -(lap===lastSelectionLap(totalLaps)?.7:0);
  const value=actualGain*(.72+.06*Math.min(remaining,8))+Math.max(0,v.before-50)*.035;
  return value>=threshold;
}
