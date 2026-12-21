// Tires never enter an official season. A trial season admits independently
// using its own ledger and checkpoint namespace before it can reach this gate.
export function tireTrialRequested(params){
  const values=params.getAll('tires');
  return values.length===1&&values[0]==='1';
}
export function tireTrialOptions(params,{eligible=false,admission=null,seasonSeed,round}={}){
  if(!eligible||!tireTrialRequested(params))return null;
  const season=params.has('season')||params.has('seasonRound');
  if(season&&admission?.tiresTrial!==true)return null;
  const profiles=params.getAll('tireProfile');
  if(profiles.length>1||profiles.some(v=>!['draft','balanced','wear-b','wear-c'].includes(v))||season&&profiles.length)return null;
  return {profile:profiles[0]??'balanced',seasonSeed,round};
}
