// Player-only receipt feedback. No input, game pause, camera, or visual world effects.
import { createEvolutionNotices } from './ag07-evolution-view.js';
import {makeAG06OwnedIcon} from './ag06-augments.js';
import {SYNERGY_BADGES,synergyGlyph} from './ag07-synergy-icons.js';
import { trialCard } from '../sim/augment-catalog.js';

const TIER=Object.freeze({common:'일반',rare:'희귀',legendary:'전설'});
const LABELS=['최고속도','가속','그립','제동'];
const ORDER=[1,2,0,3], CUE_SPACING=170, FRESH_TICKS=8;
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

const priority={evolution:0,synergy:1,'synergy-active':2,charge:3,effect:4};
const lifetime={evolution:2500,synergy:2000,'synergy-active':1500,charge:1500,effect:1500};
export function noticeQueue(){
  let pending=[],displayed=[];
  return {
    clear(){pending=[];displayed=[];},
    next(events,now,limit,eligible){
      displayed=displayed.filter(x=>now<x.until&&eligible(x.event));
      for(const event of events){
        if(displayed.some(x=>x.event.id===event.id)||pending.some(x=>x.event.id===event.id))continue;
        pending.push({event,since:now});
      }
      pending=pending.filter(x=>now-x.since<=1600&&eligible(x.event))
        .sort((a,b)=>priority[a.event.kind]-priority[b.event.kind]).slice(0,5);
      if(displayed.length>limit)displayed.length=limit;
      const opened=[];
      while(displayed.length<limit&&pending.length){
        const {event}=pending.shift();
        const slot={event,until:now+lifetime[event.kind]};
        displayed.push(slot);opened.push(event);
      }
      return {displayed,opened};
    },
  };
}

export function mountAG07AugmentFeedback(root,takeCombos=null){
  const takeEvolution=createEvolutionNotices(),queue=noticeQueue(),current=new Map(),activeCombos=new Map();
  const doc=root.ownerDocument,panel=doc.createElement('aside'),state=createAugmentNoticeState();
  panel.className='ag07-augment-notice ag07-notice-deck';panel.hidden=true;
  panel.setAttribute('aria-label','최근 증강 발동');panel.setAttribute('aria-live','off');root.append(panel);
  let lastCue=-Infinity;
  function fit(){
    const w=doc.documentElement.clientWidth;
    const rank=root.querySelector('.ag06-rank'), time=root.querySelector('.ag06-timing');
    const l=rank?.getClientRects().length?rank.getBoundingClientRect().right+8:8;
    const r=time?.getClientRects().length?time.getBoundingClientRect().left-8:w-8;
    const width=Math.min(320,r-l);
    if(width<114)return false;
    panel.style.left=((l+r)/2)+'px';panel.style.width=width+'px';return true;
  }
  doc.defaultView?.addEventListener('resize',()=>{if(!panel.hidden&&!fit())panel.hidden=true;},{passive:true});
  const element=(tag,cls,value)=>{const n=doc.createElement(tag);n.className=cls;if(value)n.textContent=value;return n;};
  function createRow(event,motion){
    const item=element('p','notice-card'), title=element('strong','notice-title',event.name);
    const caption=element('span','notice-detail',event.detail), marker=element('small','notice-status');
    const rail=element('i','notice-gauge');rail.setAttribute('aria-hidden','true');rail.hidden=true;marker.hidden=true;
    const synergyId=event.recipeId??(event.kind==='synergy'?event.id.slice(6):null);
    const icon=synergyId?synergyGlyph(doc,synergyId):makeAG06OwnedIcon(doc,event);
    if(icon){icon.classList.add('notice-icon');item.append(icon);}
    if(event.tier)item.dataset.tier=event.tier;
    if(synergyId)item.dataset.comboType=SYNERGY_BADGES[synergyId]?.type??'family';
    item.dataset.effect=event.sound;item.dataset.event=event.kind;
    item.dataset.motion=motion?'on':'off';
    if(event.kind==='synergy')marker.textContent='시너지 완성';
    if(event.kind==='evolution')marker.textContent='증강 진화';
    if(event.kind==='synergy-active')marker.textContent='활성';
    if(event.kind==='charge')marker.textContent='충전 완료';
    marker.hidden=!marker.textContent;
    item.append(title,caption,marker,rail);
    panel.append(item);
    return {item,marker,rail,caption};
  }
  function clear(view){state.discard(view);queue.clear();panel.hidden=true;panel.replaceChildren();current.clear();}
  return {clear,update(view,{live=false,now=0,motion=true,cards,tick,combos,defer=false}={}){
    if(!live||!view){clear(view);activeCombos.clear();return null;}
    const evolved=takeEvolution(cards,tick,live).map(event=>({...event,
      name:(trialCard(event.id)?.name??event.id)+' → '+event.name}));
    const regular=state.take(view,{live}).filter(x=>!evolved.some(e=>e.id===x.id));
    const complete=takeCombos?.(combos,tick,live)??[];
    const active=[];
    for(const e of combos?.completed??[]){
      const prev=activeCombos.get(e.id),rising=e.active&&!prev?.active;
      const emit=rising&&tick-e.completedTick>30&&tick-(prev?.last??-Infinity)>=480;
      activeCombos.set(e.id,{active:e.active,last:emit?tick:prev?.last});
      if(emit)active.push({id:'active:'+e.id,recipeId:e.id,sequence:'active:'+e.id+':'+tick,
        name:e.label,detail:e.effect,kind:'synergy-active',sound:'synergy'});
    }
    const eligible=e=>{
      if(e.kind==='synergy-active')return !!combos?.completed.find(x=>x.id===e.recipeId)?.active;
      if(e.kind==='evolution'||e.kind==='synergy')return true;
      const s=view.states.find(x=>x.id===e.id);
      return e.kind==='charge'?s?.ready:s?.benefit;
    };
    const opened=queue.next([...evolved,...complete,...active,...regular],now,
      defer?0:doc.documentElement.clientHeight<=430?1:2,eligible);
    const wanted=new Set(opened.displayed.map(x=>x.event.sequence));
    for(const [key,row] of current){if(!wanted.has(key)){row.item.remove();current.delete(key);}}
    for(const {event,until} of opened.displayed){
      let row=current.get(event.sequence);
      if(!row){row=createRow(event,motion);current.set(event.sequence,row);}
      row.item.dataset.exit=until-now<135?'on':'off';
      const status=view.states.find(x=>x.id===event.id);
      if(event.kind==='effect'&&status){
        const desc=describeApplied(status.delta);
        if(row.caption.textContent!==desc)row.caption.textContent=desc;
        if(status.durationTicks>0&&status.remainingTicks!==null&&status.remainingTicks>0){
          const text=(Math.ceil(status.remainingTicks/6)/10).toFixed(1)+'초';
          if(row.marker.textContent!==text)row.marker.textContent=text;
          row.marker.hidden=false;row.rail.hidden=false;
          row.rail.style.setProperty('--fill',Math.min(1,status.remainingTicks/status.durationTicks));
        }else{row.marker.hidden=true;row.rail.hidden=true;}
      }
    }
    if(!current.size)panel.hidden=true;
    else if(panel.hidden)panel.hidden=!fit();
    const cue=opened.opened[0];
    if(!cue||panel.hidden||now-lastCue<CUE_SPACING)return null;
    lastCue=now;
    return {kind:'augment',type:cue.sound,token:cue.sequence};
  }};
}
