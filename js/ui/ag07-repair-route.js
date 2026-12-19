// Explicit trial URLs only. Carry gameplay switches when returning to course choice,
// never sample damage, artificial selection fixtures or other arbitrary query values.
const allowed = new Set(['off','auto','clean','emergency','both']);
export function carryRepairTrial(source,dest) {
  const mode=source.get('recovery');
  if(source.get('damage')!=='1'||!allowed.has(mode))return false;
  dest.set('damage','1');dest.set('recovery',mode==='clean'?'auto':mode);
  const profile=source.get('damageprofile');
  if(['control','guard','soft','candidate'].includes(profile))dest.set('damageprofile',profile);
  if(source.get('stewards')==='trial')dest.set('stewards','trial');
  return true;
}
export function repairChooserHref(href,params){
  const [path,query='']=href.split('?');
  const dest=new URLSearchParams(query);
  return carryRepairTrial(params,dest)?path+'?'+dest:href;
}
