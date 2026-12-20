import { CATALOG30_AUGMENTS,STAGE4_AUGMENTS,TRIAL_AUGMENTS } from '../sim/augment-catalog.js';
import { isCatalog30Track,isStage4Harbor } from '../sim/track.js';

import {ag07FeatureRoute} from './ag07-race-options.js';

const HARBOR='harbor-ring';
const sizes=[TRIAL_AUGMENTS,STAGE4_AUGMENTS,CATALOG30_AUGMENTS].map(deck=>Object.keys(deck).length);

// With no override, an exact qualified AG07 course uses the expanded roster.
// catalog=20 and the original bare stage4=1 links preserve the old Harbor
// deck. A stage4 override other than 1 keeps the original 17/practice rule;
// in particular stage4=0 always wins over catalog=30.
export function ag07CatalogRoute({params,track,course,ag07Ready,ag07Route}){
  const alternate=ag07Route===true&&course!==HARBOR;
  const ready=ag07Ready===true&&ag07Route===true;
  const stage4Option=params.get('stage4');
  const validStage4=stage4Option===null||stage4Option==='1';
  const requested=params.get('catalog');
  const expanded=requested==='30'||(requested===null&&stage4Option===null);
  const catalog30=ready&&validStage4&&expanded&&isCatalog30Track(track,course);
  const stage4=!catalog30&&ready&&!alternate&&validStage4&&isStage4Harbor(track);
  const practice=alternate&&!catalog30;
  // Only the already validated Harbor brand grants L05 in the expanded deck.
  const catalogSize=catalog30?sizes[2]-(isStage4Harbor(track)?0:1):stage4?sizes[1]:practice?0:sizes[0];
  // Only a loaded, exact expanded AG07 course may evolve. A comparison
  // switch opts out of evolution alone, keeping the same card pool and seeds.
  const evolution=catalog30&&params.get('evolution')!=='0';
  return {catalog30,stage4,practice,catalogSize,evolution,...ag07FeatureRoute(params,catalog30)};
}
