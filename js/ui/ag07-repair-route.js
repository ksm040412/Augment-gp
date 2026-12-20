// A validated expanded AG07 race enables guard + both recovery methods.
// Explicit damage=1 keeps historical comparison links (control/no recovery unless specified).
// A steward-only trial retains its penalty-only control. Never seed a normal race with damage.
const allowed = new Set(['off','auto','clean','emergency','both']);
const profiles = ['control','guard','soft','candidate'];
const off = Object.freeze({enabled:false,profile:null,recovery:'off',fixture:null});
export function ag07DamagePlan(params, {race,ag07Ready,catalog30}) {
  if(!race||!ag07Ready)return off;
  const damage=params.get('damage'), explicit=damage==='1';
  if(damage!==null&&!explicit)return off;
  if(!explicit){
    if(!catalog30||params.get('stewards')==='trial')return off;
    return {enabled:true,profile:'guard',recovery:'both',fixture:null};
  }
  const mode=params.get('recovery'), profile=params.get('damageprofile');
  return {enabled:true,profile:profiles.includes(profile)?profile:'control',
    recovery:catalog30&&allowed.has(mode)?(mode==='clean'?'auto':mode):'off',
    fixture:params.get('damagetest')};
}
// Preserve explicit comparison switches across the course selector, but not injected damage.
export function carryRepairTrial(source,dest) {
  let changed=false;
  if(source.get('stewards')==='trial'){dest.set('stewards','trial');changed=true;}
  const damage=source.get('damage');
  if(!['0','1'].includes(damage))return changed;
  dest.set('damage',damage);
  if(damage==='1'){
    const mode=source.get('recovery'),profile=source.get('damageprofile');
    if(allowed.has(mode))dest.set('recovery',mode==='clean'?'auto':mode);
    if(profiles.includes(profile))dest.set('damageprofile',profile);
  }
  return true;
}
export function repairChooserHref(href,params){
  const [path,query='']=href.split('?');
  const dest=new URLSearchParams(query);
  return carryRepairTrial(params,dest)?path+'?'+dest:href;
}
