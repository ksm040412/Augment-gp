// Standalone 3-3a presenter state. Imports the actual 3-2 transactions; no race loop or card grants.
import {
  createTrialSelection, openTrialOffer, rerollTrialOffer, confirmTrialOffer, trialSelectionView,
} from '../js/sim/augment-selection.js';

const DRIVER='car-0';
const GRID=Object.freeze(['car-1','car-2','car-3','car-4','car-5','car-6','car-7',DRIVER]);
export const SCENARIOS=Object.freeze([
  Object.freeze({key:'start',name:'1랩부터',hint:'출발 전부터 네 번 직접 고르기',seed:53,lap:1}),
  Object.freeze({key:'launch',name:'일반 · 1랩',hint:'런치 컨트롤을 포함한 출발 전 후보',seed:8,lap:1}),
  Object.freeze({key:'rare',name:'희귀 · 3랩',hint:'한 슬롯 장착, 리롤 4회',seed:53,lap:3}),
  Object.freeze({key:'common',name:'일반 · 5랩',hint:'두 슬롯 장착',seed:53,lap:5}),
  Object.freeze({key:'legendary',name:'전설 · 7랩',hint:'세 슬롯 장착',seed:53,lap:7}),
  Object.freeze({key:'pool',name:'교체 후보 소진',hint:'7랩, 리롤은 남고 확정은 가능',seed:41,lap:7}),
  Object.freeze({key:'budget',name:'리롤 횟수 소진',hint:'3랩, 리롤 0회',seed:41,lap:3}),
]);
export const DEFAULT_SCENARIO='rare';

const wrap=(runtime,patch)=>Object.freeze({...runtime,...patch});
const bad=(flow,error)=>Object.freeze({ok:false,flow,error});
function context(track,lap){return {track,preStart:lap===1,initialOrder:GRID,order:GRID};}
function scoped(flow,lap){return {raceId:flow.ledger.raceId,carId:DRIVER,lap};}
function open(flow){
  const lap=trialSelectionView(flow.ledger,DRIVER).nextLap;
  if(lap===null)return wrap(flow,{phase:'complete',selected:null});
  const x=openTrialOffer(flow.ledger,{...scoped(flow,lap),context:context(flow.track,lap)});
  if(!x.ok)return wrap(flow,{phase:'error',selected:null,error:x.error});
  return wrap(flow,{ledger:x.state,phase:'choosing',selected:null,error:null});
}
export function selectionTrialView(flow){
  return Object.freeze({...trialSelectionView(flow.ledger,DRIVER),selected:flow.selected,phase:flow.phase,receipt:flow.receipt});
}
export function previewTrialCard(flow,index){
  const o=selectionTrialView(flow).offer;
  return flow.phase==='choosing'&&o&&Number.isInteger(index)&&index>=0&&index<o.candidates.length
    ?wrap(flow,{selected:index}):flow;
}
export function rerollTrialCard(flow,index){
  const o=selectionTrialView(flow).offer;
  if(flow.phase!=='choosing'||!o)return bad(flow,'not-choosing');
  const x=rerollTrialOffer(flow.ledger,{...scoped(flow,o.lap),offerId:o.id,index,expectedCardId:o.candidates[index]});
  return x.ok?Object.freeze({ok:true,flow:wrap(flow,{ledger:x.state}),replaced:x.replaced}):bad(flow,x.error);
}
export function confirmTrialCard(flow){
  const view=selectionTrialView(flow),o=view.offer;
  if(flow.phase!=='choosing'||!o||flow.selected===null)return bad(flow,'no-preview');
  const x=confirmTrialOffer(flow.ledger,{...scoped(flow,o.lap),offerId:o.id,cardId:o.candidates[flow.selected],
    context:context(flow.track,o.lap)});
  if(!x.ok)return bad(flow,x.error);
  return Object.freeze({ok:true,flow:wrap(flow,{ledger:x.state,phase:'confirmed',selected:null,receipt:x.receipt}),
    receipt:x.receipt});
}
export function continueTrial(flow){return flow.phase==='confirmed'?open(flow):flow;}
function firstWithBudget(flow,max){
  for(let i=0;i<max;i++){
    const index=selectionTrialView(flow).offer?.rerollLocks.findIndex(x=>x===null)??-1;
    if(index<0)break;
    const x=rerollTrialCard(flow,index);
    if(!x.ok)throw new Error('Invalid trial replay');
    flow=x.flow;
  }
  return flow;
}
export function makeSelectionTrial(track,key=DEFAULT_SCENARIO){
  const example=SCENARIOS.find(x=>x.key===key)??SCENARIOS.find(x=>x.key===DEFAULT_SCENARIO);
  // Replay preset history only through legitimate independent draws/confirmations.
  // No state is patched, no candidates or reroll budgets are invented.
  let flow=open(Object.freeze({track,ledger:createTrialSelection({raceId:'trial-'+example.key,seed:example.seed}),
    phase:'ready',selected:null,receipt:null,error:null,scenario:example.key}));
  while(flow.phase==='choosing'){
    const o=selectionTrialView(flow).offer;
    if(o.lap===example.lap)break;
    if(example.key==='budget')flow=firstWithBudget(flow,3);
    const shown=selectionTrialView(flow).offer.candidates;
    const wanted=o.lap===1&&example.seed===53?'L02':null;
    const i=wanted!==null&&shown.includes(wanted)?shown.indexOf(wanted):shown.findIndex(id=>id!=='L03');
    const x=confirmTrialCard(previewTrialCard(flow,i));
    if(!x.ok)throw new Error('Invalid trial example');
    flow=continueTrial(x.flow);
  }
  if(example.key==='budget')flow=firstWithBudget(flow,1);
  return flow;
}
