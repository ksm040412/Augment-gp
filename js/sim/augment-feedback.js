// Optional presentation witness. Observes only one locally driven owner's
// actually committed parameter projection; never feeds data into physics.
const scopes=new WeakMap(), EMPTY=Object.freeze([]);
export function enableAugmentFeedback(race,carId){
  if(race?.tick!==0||!race.byId?.[carId]?.isPlayer||scopes.has(race))return false;
  scopes.set(race,{carId,tick:0,states:EMPTY,events:EMPTY,next:0,turbineCue:false});
  return true;
}
export const feedbackScope=race=>scopes.get(race);
export function augmentFeedbackView(race,carId){
  const row=scopes.get(race);
  return row?.carId===carId?{tick:row.tick,states:row.states,events:row.events,cursor:row.next}:null;
}
export const captureFeedback=id=>({id,passive:[0,0,0,0],reactive:[0,0,0,0],timer:null});
export function noteFeedback(card,index,bp,effect,at,tick,projected){
  if(!bp)return;
  const passive=effect.kind==='stat'||effect.kind==='growth'||['clean-lap','late-growth','exchange'].includes(effect.mechanic);
  (passive?card.passive:card.reactive)[index]+=bp;
  const duration=projected?.durationTicks??(at.until>tick?effect.durationTicks:0);
  if(!passive&&duration>0){
    const timer={remaining:projected?.remainingTicks??at.until-tick-1,duration,mask:1<<index};
    if(!card.timer||timer.remaining>card.timer.remaining)card.timer=timer;
    else if(timer.remaining===card.timer.remaining)card.timer.mask|=timer.mask;
  }
}
const bounded=(n,floor,cap)=>Math.max(floor,Math.min(n,cap));
export function publishFeedback(race,tick,row,cards,stats,floor,caps){
  const x=scopes.get(race);
  if(!x)return;
  if(!row){
    x.tick=tick;x.states=EMPTY;
    // Invalid/held/terminal ticks cannot leave a stale pending cue.
    x.events=EMPTY;
    return;
  }
  const totals=row.feedbackTotals;
  const states=[], events=[];
  for(const [i,source] of row.feedback.entries()){
    const id=source.id, card=cards[i], before=x.states.find(q=>q.id===id);
    // C06 can put a planned stat into the step without a real forward update
    // (e.g. a short-circuit stop/recover). Nothing is shown for that step.
    const turbine=id==='L13'?card.progress[0].special:null;
    const reactive=(id==='C06'&&!row.motion?.c06?.advanced)||(turbine&&!turbine.actualBp)?null:source.reactive;
    const delta=stats.map((key,j)=>bounded(totals[j],floor,caps[key])-
      bounded(totals[j]-(reactive?.[j]??0),floor,caps[key]));
    const active=delta.some(n=>n!==0), benefit=delta.some(n=>n>0);
    const passive=stats.some((key,j)=>source.passive[j]!==0&&bounded(totals[j],floor,caps[key])!==
      bounded(totals[j]-source.passive[j],floor,caps[key]));
    const timer=active&&source.timer&&delta.some((n,k)=>n&&(source.timer.mask&(1<<k)))?source.timer:null;
    const power=card.data.effects.findIndex(e=>e.mechanic==='power-bank');
    const ready=(power!==-1&&card.progress[power].special.armed===true)||
      !!(turbine&&turbine.stacks===card.data.effects[0].maxStacks&&benefit);
    const state=Object.freeze({id,active,benefit,passive,ready,delta:Object.freeze(delta),
      remainingTicks:timer?.remaining??null,durationTicks:timer?.duration??null});
    states.push(state);
    const cue=turbine?ready&&!x.turbineCue:ready&&!before?.ready;
    if(turbine)x.turbineCue=turbine.stacks===card.data.effects[0].maxStacks&&(x.turbineCue||cue);
    if(cue)events.push(Object.freeze({sequence:++x.next,tick,id,kind:'charge'}));
    if(!turbine&&benefit&&!before?.benefit)events.push(Object.freeze({sequence:++x.next,tick,id,kind:'effect',delta:state.delta}));
  }
  x.tick=tick;
  x.states=Object.freeze(states);
  if(events.length)x.events=Object.freeze([...x.events,...events].slice(-16));
}
