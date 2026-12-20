// Player-only receipt feedback. No input, game pause, camera, or visual world effects.
import { createEvolutionNotices } from './ag07-evolution-view.js';
import { trialCard } from '../sim/augment-catalog.js';

const TIER=Object.freeze({common:'일반',rare:'희귀',legendary:'전설'});
const LABELS=['최고속도','가속','그립','제동'];
const ORDER=[1,2,0,3], LIFETIME_MS=1050, CUE_SPACING=170, FRESH_TICKS=8;
const number=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
export const describeApplied=delta=>ORDER.filter(i=>delta?.[i]).map(i=>{
  const bp=delta[i]; return LABELS[i]+' '+(bp>0?'+':'−')+number.format(Math.abs(bp)/100)+'%';
}).join(' · ');
export const cueKind=(event,tier)=>event.kind==='charge'?'charge':tier==='legendary'?'legendary':
  event.delta?.[1]>0?'accel':event.delta?.[2]>0?'grip':'other';

export function createAugmentNoticeState(){
  let cursor=0;
  const lastShown=new Map();
  return {
    take(view,{live}={}){
      if(!view)return [];
      const events=view.events.filter(e=>e.sequence>cursor&&view.tick-e.tick<=FRESH_TICKS);
      cursor=view.cursor;
      if(!live)return [];
      const chosen=new Map();
      for(const event of events){
        const status=view.states.find(x=>x.id===event.id), card=trialCard(event.id);
        if(!card||!status||(event.kind==='charge'?!status.ready:!status.benefit))continue;
        const id=event.id+':'+event.kind;
        // Only presentation is throttled, never the committed active border or boost.
        const interval=event.id==='L02'?480:event.kind==='charge'?30:120;
        if(event.tick-(lastShown.get(id)??-Infinity)<interval)continue;
        chosen.set(event.id,{...event,tier:card.tier,name:card.name});
      }
      if(!chosen.size)return [];
      return [...chosen.values()].slice(0,4).map(e=>{
        lastShown.set(e.id+':'+e.kind,e.tick);
        return {...e,detail:e.kind==='charge'?'충전 완료':describeApplied(e.delta),sound:cueKind(e,e.tier)};
      });
    },
    discard(view){if(view)cursor=view.cursor;},
  };
}

export function mountAG07AugmentFeedback(root,takeCombos=null){
  const takeEvolution=createEvolutionNotices();
  const doc=root.ownerDocument, panel=doc.createElement('aside'), state=createAugmentNoticeState();
  panel.className='ag07-augment-notice';panel.hidden=true;
  panel.setAttribute('aria-label','최근 증강 발동');panel.setAttribute('aria-live','off');
  root.append(panel);
  let shownUntil=0,lastCue=-Infinity,variant=0, visible=[];
  function fit(){
    const w=doc.documentElement.clientWidth;
    // Actual rank/minimap widths differ with density and safe-area override.
    // Measure only at a notice edge or viewport resize, never per race tick.
    const rank=root.querySelector('.ag06-rank'), time=root.querySelector('.ag06-timing');
    const l=rank?.getClientRects().length?rank.getBoundingClientRect().right+8:8;
    const r=time?.getClientRects().length?time.getBoundingClientRect().left-8:w-8;
    const width=Math.min(250,r-l);
    if(!(width>=72))return false;
    panel.style.left=((l+r)/2)+'px';
    panel.style.width=width+'px';
    return true;
  }
  doc.defaultView?.addEventListener('resize',()=>{if(!panel.hidden&&!fit())panel.hidden=true;},{passive:true});
  function clear(view){
    state.discard(view);
    panel.hidden=true;
    shownUntil=0;visible=[];
  }
  return {clear,update(view,{live=false,now=0,motion=true,cards,tick,combos}={}){
    if(!live||!view){clear(view);return null;}
    if(now>=shownUntil){panel.hidden=true;visible=[];}
    const evolved=takeEvolution(cards,tick,live), regular=state.take(view,{live});
    const completed=takeCombos?.(combos,tick,live)??[];
    const batch=[...completed,...evolved,...regular.filter(x=>!evolved.some(e=>e.id===x.id))];
    if(!batch.length)return null;
    const newest=completed[0]?.sequence??evolved[0]?.sequence??batch.at(-1).sequence;
    const previous=visible.filter(x=>!batch.some(e=>e.id===x.id));
    visible=[...batch,...previous].slice(0,4);
    const nodes=visible.map(event=>{
      const item=doc.createElement('p'), name=doc.createElement('strong'), caption=doc.createElement('span');
      const label=doc.createElement('small');
      if(event.tier)item.dataset.tier=event.tier;item.dataset.effect=event.sound;
      label.textContent=event.kind==='synergy'?'조합 완성':event.kind==='evolution'?'진화 완료':TIER[event.tier];name.textContent=event.name;caption.textContent=event.detail;
      item.title=(event.kind==='synergy'?'시너지':TIER[event.tier])+' '+event.name+' · '+event.detail;
      item.append(label,name,caption);return item;
    });
    panel.replaceChildren(...nodes);
    panel.dataset.animation=motion?String(variant^=1):'off';
    panel.hidden=!fit();
    shownUntil=now+LIFETIME_MS;
    if(!completed.length&&!evolved.length&&now-lastCue<CUE_SPACING)return null;
    lastCue=now;
    const main=completed[0]??evolved[0]??batch.find(e=>e.sound==='charge')??batch.find(e=>e.sound==='legendary')??batch[0];
    return {kind:'augment',type:main.sound,token:newest};
  }};
}
