// The garage only changes appearance through the existing career Web Lock.
import { acknowledgeCareerAwards, readCareer, garageViewFromCareer, equipLiveryInCareer, equipHelmetInCareer } from './career-storage.js?v=helmet4';
export function readGarage(options={}){
  return garageViewFromCareer(readCareer(options.storage));
}
export const equipGarageLivery = equipLiveryInCareer;
export const equipGarageHelmet = equipHelmetInCareer;

import {sets} from '../sim/garage-sets.js';
export function claimGarageNotice(view,options={}){
  const pending=(state,id)=>state.unlocked.includes(id)&&!state.seen.includes(id);
  const liveryIds=[],helmetIds=[];
  if(view.ok)for(const [id] of sets){
    if(pending(view.garage,id))liveryIds.push(id);
    if(pending(view.helmetState,'helmet-'+id))helmetIds.push('helmet-'+id);
  }
  if(!liveryIds.length&&!helmetIds.length)return null;
  return acknowledgeCareerAwards([],{...options,expectedRaw:view.raw,garageNotice:true,liveryIds,helmetIds});
}
