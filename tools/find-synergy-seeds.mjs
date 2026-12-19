// Offline inspector: branches ONLY over the three cards the ordinary selector really offers.
// No forced tiers, grants, replacement candidates, rerolls, rank fixture, or RNG writes.
// Paths are examples, not rates: stopping after the first matching seed is intentional.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {buildTrack} from '../js/sim/track.js';
import {gridOrder} from '../js/sim/race.js';
import {createTrialSelection,openTrialOffer,confirmTrialOffer,TRIAL_SELECTION_LAPS} from '../js/sim/augment-selection.js';
import {createSynergyState,recordSynergyReceipt,synergyView,SYNERGY_RECIPES} from '../js/sim/augment-synergy.js';
import {trialCatalog} from '../js/sim/augment-catalog.js';
import {raceGridSettings,raceCardSeed,parseRaceSetup} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';

const carId='car-0';
const catalog=trialCatalog(false,true);
const defs=Object.assign({},...['tracks.json','ag07-courses.json'].map(f=>JSON.parse(readFileSync(new URL('../data/'+f,import.meta.url))).tracks));
export function courseTrack(id){if(!Object.hasOwn(defs,id))throw Error('Unknown course: '+id);return buildTrack(defs[id]);}
export function paramsFor(course,seasonSeed,mode='1'){
  return new URLSearchParams({view:'3d',race:'1',art:'ag07',track:course,seasonSeed:String(seasonSeed),launchSeed:'59',synergy:mode});
}
export function raceSetup(params){
  const grid=raceGridSettings(params),setup=parseRaceSetup(params),launch=ag07LaunchPlan(params,null);
  return {grid,setup,launch,seed:raceCardSeed(grid.seasonSeed,setup.round,launch.seed)};
}
export function findSeeds({course='harbor-ring',targets,max=300,start=1}){
  if(!Number.isInteger(start)||start<0||!Number.isInteger(max)||max<start||max>0xffffffff)throw Error('Invalid seed range');
  const wanted=new Set(targets);
  for(const id of wanted)if(!SYNERGY_RECIPES.some(r=>r.id===id&&!r.blockedBy))throw Error('Unknown, blocked or retired recipe: '+id);
  const track=courseTrack(course), found={};
  for(let seasonSeed=start;seasonSeed<=max&&Object.keys(found).length<wanted.size;seasonSeed++){
    const params=paramsFor(course,seasonSeed),{grid,seed}=raceSetup(params),raceId='offer-search';
    const eligible=Object.keys(catalog).filter(id=>id!=='L05'||course==='harbor-ring');
    const selection=createTrialSelection({raceId,seed,catalog30:true});
    const ingredients=createSynergyState({raceId,carIds:[carId],cardIds:eligible});
    // Breadth first makes the path minimal in number of picks for THIS first matching seed.
    let paths=[{selection,ingredients,picks:[]}];
    for(const lap of TRIAL_SELECTION_LAPS){
      if(Object.keys(found).length===wanted.size)break;
      const next=[];
      for(const path of paths){
        const context={track,preStart:lap===1,initialOrder:gridOrder(grid.order),order:gridOrder(grid.order)}, scoped={raceId,carId,lap,context};
        const draw=openTrialOffer(path.selection,scoped);
        if(!draw.ok)throw Error('open: '+draw.error);
        for(const cardId of draw.offer.candidates){
          if(cardId==='L03')continue; // never assume a changed starting grid or burn the budget for a demo
          const confirm=confirmTrialOffer(draw.state,{...scoped,offerId:draw.offer.id,cardId});
          if(!confirm.ok)throw Error('confirm: '+confirm.error);
          const m=recordSynergyReceipt(path.ingredients,confirm.receipt);
          if(!m.ok)throw Error('receipt: '+m.error);
          const v=synergyView(m.state,carId);
          const picks=[...path.picks,{lap,offer:[...draw.offer.candidates],pick:cardId}];
          for(const id of [v.familyCandidate,...v.specialCandidates,v.ultimateCandidate]){
            if(!wanted.has(id)||found[id])continue;
            found[id]={id,course,seasonSeed,url:'?'+params.toString(),picks,completedAt:lap,rerolls:0};
          }
          if(lap<7)next.push({selection:confirm.state,ingredients:m.state,picks});
        }
      }
      paths=next;
    }
  }
  return {course,scannedFrom:start,maxSeed:max,found,missing:[...wanted].filter(x=>!found[x])};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [course='harbor-ring',list='engine,redzone,final-sprint',max='300',start='1']=process.argv.slice(2);
  console.log(JSON.stringify(findSeeds({course,targets:list.split(','),max:+max,start:+start}),null,2));
}
