// Player-only receipt feedback. No input, game pause, camera, or visual world effects.
import { createEvolutionNotices } from './ag07-evolution-view.js';
import {makeAG06OwnedIcon} from './ag06-augments.js';
import {SYNERGY_BADGES,synergyGlyph} from './ag07-synergy-icons.js';
import { trialCard } from '../sim/augment-catalog.js';
import {describeApplied} from './ag07-applied-label.js';
export {describeApplied};

const TIER=Object.freeze({common:'일반',rare:'희귀',legendary:'전설'});
const CUE_SPACING=170, FRESH_TICKS=8;
export const cueKind=(event,tier)=>event.kind==='charge'?'charge':tier==='legendary'?'legendary':
  event.delta?.[1]>0?'accel':event.delta?.[2]>0?'grip':'other';

export function createAugmentNoticeState(legendaryTrial=null,legendaryOverrides=null,laps=undefined){
  let cursor=0,previousTick=null;
  const lastShown=new Map();
  return {
    take(view,{live}={}){
      if(!view)return [];
      // If a live frame spans several physics ticks, do not discard a committed
      // edge between samples while its benefit is still present. A first/returning
      // observer still consumes stale background records silently.
      const events=view.events.filter(e=>e.sequence>cursor&&(view.tick-e.tick<=FRESH_TICKS||
        (previousTick!==null&&e.tick>previousTick&&e.tick<=view.tick)));
      cursor=view.cursor;previousTick=live?view.tick:null;
      if(!live)return [];
      const chosen=new Map();
      for(const event of events){
        const status=view.states.find(x=>x.id===event.id), card=trialCard(event.id,legendaryTrial,legendaryOverrides,laps);
        if(!card||!status||(card.id==='L13'&&event.kind!=='charge')||(event.kind==='charge'?!status.ready:!status.benefit))continue;
        const id=event.id+':'+event.kind;
        // Only presentation is throttled, never the committed active border or boost.
        const interval=['L02','L03'].includes(event.id)?480:event.kind==='charge'?30:120;
        if(event.tick-(lastShown.get(id)??-Infinity)<interval)continue;
        chosen.set(id,{...event,tier:card.tier,name:card.name});
      }
      if(!chosen.size)return [];
      return [...chosen.values()].map(e=>{
        lastShown.set(e.id+':'+e.kind,e.tick);
        return {...e,detail:e.kind==='charge'?(e.id==='L13'?'최대 중첩 달성':'충전 완료'):describeApplied(e.delta),sound:cueKind(e,e.tier)};
      });
    },
    discard(view){if(view)cursor=view.cursor;previousTick=null;},
  };
}

const priority={evolution:0,synergy:1,'synergy-active':2,charge:3,effect:4};
const lifetime={evolution:2500,synergy:2000,'synergy-active':1500,charge:1500,effect:1500};
const milestone=e=>e.kind==='evolution'||e.kind==='synergy';
const channel=e=>e.kind+':'+e.id;
export function noticeQueue(){
  let pending=[],displayed=[];
  return {
    clear(){pending=[];displayed=[];},
    suspend(){
      // A picker/pause must not replay sound or a card which was already presented.
      // A completed, unseen milestone is a race fact, unlike an expired boost.
      pending=pending.filter(x=>milestone(x.event)&&!x.presented);
      displayed=[];
    },
    next(events,now,limit,eligible){
      displayed=displayed.filter(x=>now<x.until&&eligible(x.event));
      pending=pending.filter(x=>eligible(x.event));
      for(const event of events){
        if(!eligible(event))continue;
        const key=channel(event);
        if(displayed.some(x=>channel(x.event)===key)||pending.some(x=>channel(x.event)===key))continue;
        pending.push({event});
      }
      // A reaction prompt or a viewport change is not an acknowledgement. Shelve
      // occupied slots, including their remaining readable time, without replaying cues.
      if(displayed.length>limit)pending.unshift(...displayed.splice(limit).map(x=>({
        event:x.event,remaining:x.until-now,presented:true
      })));
      // Bounded by real equipped cards/recipes; at most one current event per kind and ID.
      // A 1.6s absolute cutoff used to discard a new synergy behind a 2.5s evolution.
      pending.sort((a,b)=>priority[a.event.kind]-priority[b.event.kind]);
      const opened=[];
      while(displayed.length<limit&&pending.length){
        const {event,remaining,presented}=pending.shift();
        displayed.push({event,until:now+(remaining??lifetime[event.kind])});
        if(!presented)opened.push(event);
      }
      return {displayed,opened};
    },
  };
}

export function mountAG07AugmentFeedback(root,takeCombos=null,legendaryTrial=null,legendaryOverrides=null,laps=undefined){
  const takeEvolution=createEvolutionNotices(),queue=noticeQueue(),current=new Map(),activeCombos=new Map();
  const doc=root.ownerDocument,panel=doc.createElement('aside'),state=createAugmentNoticeState(legendaryTrial,legendaryOverrides,laps);
  panel.className='ag07-augment-notice ag07-notice-deck';panel.hidden=true;
  panel.setAttribute('aria-label','최근 증강 발동');panel.setAttribute('aria-live','off');root.append(panel);
  let lastCue=-Infinity,cues=[];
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
    if(event.kind==='synergy')marker.textContent=event.stage===1?'시너지 1단계':'시너지 완성';
    if(event.kind==='evolution')marker.textContent='증강 진화';
    if(event.kind==='synergy-active')marker.textContent='활성';
    if(event.kind==='charge')marker.textContent=event.id==='L13'?'최대 중첩':'충전 완료';
    marker.hidden=!marker.textContent;
    item.append(title,caption,marker,rail);
    panel.append(item);
    return {item,marker,rail,caption};
  }
  function clear(view){
    state.discard(view);takeEvolution(null,view?.tick,false);queue.suspend();cues=[];panel.hidden=true;
    if(current.size){panel.replaceChildren();current.clear();}
  }
  return {clear,update(view,{live=false,now=0,motion=true,cards,tick,combos,defer=false}={}){
    if(!live||!view){clear(view);return null;}
    const evolved=takeEvolution(cards,tick,live).map(event=>({...event,
      name:(trialCard(event.id)?.name??event.id)+' → '+event.name}));
    const regular=state.take(view,{live});
    const complete=takeCombos?.(combos,tick,live)??[];
    const active=[];
    for(const e of combos?.completed??[]){
      const prev=activeCombos.get(e.id),rising=e.active&&prev?.active===false;
      const emit=rising&&tick-e.completedTick>30&&tick-(prev?.last??-Infinity)>=480;
      activeCombos.set(e.id,{active:e.active,last:emit?tick:prev?.last});
      if(emit)active.push({id:'active:'+e.id,recipeId:e.id,sequence:'active:'+e.id+':'+tick,
        name:e.label,detail:e.brief??e.effect,kind:'synergy-active',sound:'synergy'});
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
    // Two notices can open on one desktop frame. Sound them in order rather
    // than permanently dropping the second; never sound a no-longer-visible event.
    cues.push(...opened.opened);
    cues=cues.filter(e=>wanted.has(e.sequence));
    if(!cues.length||panel.hidden||now-lastCue<CUE_SPACING)return null;
    const cue=cues.shift();lastCue=now;
    return {kind:'augment',type:cue.sound,token:cue.sequence};
  }};
}
