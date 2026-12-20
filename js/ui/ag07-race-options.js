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

// Analysis options aren't persisted settings. Carry only known explicit
// overrides into and out of course selection; omit them for the new defaults.
export function carryAG07RaceOptions(source,dest,{comparison=false}={}){
  const evolution=source.get('evolution'),synergy=source.get('synergy'),start=source.get('start');
  if(evolution==='0'||!comparison&&['1','base','extended'].includes(evolution))dest.set('evolution',evolution);
  if(!comparison&&['0','1'].includes(synergy))dest.set('synergy',synergy);
  if(['0','1'].includes(start))dest.set('start',start);
}
