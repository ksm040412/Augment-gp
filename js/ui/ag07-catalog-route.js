import { isCatalog30Track,isStage4Harbor } from '../sim/track.js';

// Stage 4 review is selectable without changing the regular Harbor 20-card
// run or the other nine regular practice URLs. If the AG07 pack fails, use
// the established 17-card Harbor/fallback or practice behavior.
export function ag07CatalogRoute({params,track,course,ag07Ready,ag07Route}){
  const practice=ag07Route===true&&course!=='harbor-ring';
  const stage4Option=params.get('stage4');
  const validStage4Option=stage4Option===null||stage4Option==='1';
  const catalog30=ag07Ready===true&&ag07Route===true&&validStage4Option
    &&params.get('catalog')==='30'&&isCatalog30Track(track,course);
  const stage4=!catalog30&&ag07Ready===true&&ag07Route===true&&!practice
    &&validStage4Option&&isStage4Harbor(track);
  return {catalog30,stage4,practice:practice&&!catalog30};
}
