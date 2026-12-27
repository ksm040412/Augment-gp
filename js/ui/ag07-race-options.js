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
// rules:'3' = 카드 수치·R03 진화·4랩 시너지의 규칙 3 (v0.2.95, 제안)
export const INTEGRATED_FACTORS=Object.freeze({l04:'c',l08:'17',l03:'2',rules:'3'});
// v0.2.82~v0.2.94의 정식 규칙(2). 그 규칙으로 저장된 경기를 이어 갈 때만 쓴다.
export const AG07_RULES2_LEGENDARY=Object.freeze({l04:'c',l08:'17',l03:'2'});
// v0.2.81까지의 정식 규칙. 그 규칙으로 저장된 경기를 이어 갈 때만 쓴다.
export const AG07_LEGACY_LEGENDARY=Object.freeze({l04:'c',l08:'17'});

// This compatibility export remains opt-in for cached older entry modules.
export function ag07LegendaryPreset(params,catalog30){
  const values=params.getAll('legendary');
  return catalog30&&values.length===1&&values[0]==='integrated'?'integrated':null;
}

// New entry modules opt into the release default. An explicit value (including
// 0, older comparisons, and malformed/duplicate options) never enables it.
export function ag07OfficialLegendaryPreset(params,catalog30){
  if(!catalog30)return null;
  return !params.has('legendary')?'integrated':ag07LegendaryPreset(params,catalog30);
}

// Legacy trial resolver is intentionally separate. A cached older view must
// not interpret integrated as candidate and silently run its B/−15 defaults.
export function ag07LegendaryTrial(params,catalog30){
  const mode=params.get('legendary');
  return catalog30&&LEGENDARY_TRIAL_MODES.has(mode)?mode:null;
}

// Factor controls are meaningful only in the common 32/31-card experiment.
const LEGENDARY_FACTORS={l03:new Set(['1','2']),l04:new Set(['a','b','c']),l08:new Set(['20','17','15'])};
export function ag07LegendaryOverrides(params,mode,preset=null){
  if(mode!=='candidate')return null;
  if(preset==='integrated'||ag07LegendaryPreset(params,true))return INTEGRATED_FACTORS;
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
  const preset=ag07LegendaryPreset(source,!comparison);
  if(preset||legendary)dest.set('legendary',preset??legendary);
  else if(!comparison&&source.has('legendary'))dest.set('legendary','0');
  if(!preset)for(const [key,value] of Object.entries(ag07LegendaryOverrides(source,legendary)??{}))dest.set(key,value);
}
