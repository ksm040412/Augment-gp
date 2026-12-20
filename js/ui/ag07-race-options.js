// Candidate defaults are scoped to validated expanded-catalog 3D races.
// Old explicit evolution=1 links keep the original five; base is an alias.
export function ag07FeatureRoute(params,catalog30){
  const synergyOption=params.get('synergy'),evolutionOption=params.get('evolution');
  return {
    synergy: catalog30&&(synergyOption===null||synergyOption==='1'),
    extendedEvolution: catalog30&&(evolutionOption===null||evolutionOption==='extended'),
  };
}

// Approval applies to regular expanded AG07 races only. Comparison catalogs
// retain old rules unless deliberately opted in; failures never enable it.
export function ag07StartReactionEnabled(params,{ag07Ready=false,catalog30=false}={}){
  const option=params.get('start');
  return ag07Ready&&(option==='1'||option===null&&catalog30);
}

const LEGENDARY_TRIAL_MODES=new Set(['balance','candidate','reference']);

// Explicit experiment links only, never implied by the normal expanded route.
export function ag07LegendaryTrial(params,catalog30){
  const mode=params.get('legendary');
  return catalog30&&LEGENDARY_TRIAL_MODES.has(mode)?mode:null;
}

// Factor controls are meaningful only in the common 32/31-card experiment.
const LEGENDARY_FACTORS={l04:new Set(['a','b','c']),l08:new Set(['20','17','15'])};
export function ag07LegendaryOverrides(params,mode){
  if(mode!=='candidate')return null;
  const choices={};
  for(const [key,valid] of Object.entries(LEGENDARY_FACTORS)){
    const values=params.getAll(key);
    if(values.length===1&&valid.has(values[0]))choices[key]=values[0];
  }
  return Object.keys(choices).length?Object.freeze(choices):null;
}

// Analysis options aren't persisted settings. Carry only known explicit
// overrides into and out of course selection; omit them for the new defaults.
export function carryAG07RaceOptions(source,dest,{comparison=false}={}){
  const evolution=source.get('evolution'),synergy=source.get('synergy'),start=source.get('start');
  if(evolution==='0'||!comparison&&['1','base','extended'].includes(evolution))dest.set('evolution',evolution);
  if(!comparison&&['0','1'].includes(synergy))dest.set('synergy',synergy);
  if(['0','1'].includes(start))dest.set('start',start);
  const legendary=ag07LegendaryTrial(source,!comparison);
  if(legendary)dest.set('legendary',legendary);
  for(const [key,value] of Object.entries(ag07LegendaryOverrides(source,legendary)??{}))dest.set(key,value);
}
