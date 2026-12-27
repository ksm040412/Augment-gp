// 3-3b presentation of the same horizontal 3-3a panel, scoped above the real
// 3D canvas (no second renderer, sample rank, preloaded selections or examples).
import { CATALOG30_AUGMENTS, STAGE4_AUGMENTS, trialCard } from '../sim/augment-catalog.js';
import { formatOf, lapWindows, lateGrowthMax } from '../sim/race-format.js';
import { evolutionPreview } from '../sim/evolution.js';
import { evolutionDetails, evolutionLabel } from './ag07-evolution-view.js';
import { mountRepairOffer, repairSelectionCss } from './ag07-repair-selection.js';
import { art } from '../../trial-ui/art.js';

export const supportsLegendaryTrial=true; // route preflight rejects stale selectors before offering trial IDs
export const legendaryRetestPickerVersion=1;
const cssUrl=new URL('../../trial-ui/style.css',import.meta.url);
const fontUrl=new URL('../../trial-ui/assets/barlow-subset.ttf',import.meta.url);
const tiers={
  common:['일반',1,'#fff','#e0eaf5'],
  rare:['희귀',2,'#499bff','#a3cfff'],
  legendary:['전설',3,'#ffb832','#ffdc93'],
};
const lines={
  C06:['100km/h 미만으로 감속 후 재가속','4초 가속 +20%'],R05:['매 랩 첫 15초','그립 +15%'],
  L04:['매 랩 첫 10초 · 그립 −8%','가속 +35%'],
  C09:['120km/h 미만','가속 +13%'],C12:['180km/h 이상','제동력 +25%'],C16:['140km/h 미만','그립 +9%'],
  R07:['15m 이내 2초 추격 후 정상 추월','5초 가속 +15% · 속도 +10%'],
  R08:['정상 추월당함 · 상대별 랩당 1회','4초 가속 +22%'],
  R19:['2·3위 그립 +5%','선두 랩 완료 후 +12%'],
  L08:['제동력 −20%','가속 +18% · 속도 +15%'],
  L09:['30초 강화 · 15초 불이익 반복','가속 +30% · 속도 +18%'],
  C01:['상시 적용','최고속도 +4%'],C02:['출발 신호 뒤 첫 랩','최대 6초 가속 +40%'],
  C03:['최고속도 −1%','그립 +6%'],C04:['상시 적용','제동력 +15%'],C05:['잔디 추가 감속 −50%','복귀 후 2초 가속 +8%'],
  C07:['그립 −2%','가속 +7%'],R01:['정상 추월 확정 후','3초 가속 +25%'],
  R02:['선두와 순위 한 칸당','최고속도 +1% · 최대 +7%'],R03:['이탈 없는 완주 랩마다','최고속도 +2% · 최대 +4%'],
  R06:['같은 랩 바로 뒤 10m 이내','제동 +12% · 그립 +8%'],
  L01:['그립 −5%','최고속도 +15%'],L02:['같은 랩 바로 앞 20m 이내','가속 +15% · 속도 +10%'],
  L03:['출발 전 최초 8위 전용','3위 배치 · 리롤 전부 사용'],
  L05:['제동 120km/h 충전 · 4초','가속 +35% · 속도 +15%'],
  L07:['벽 접촉·이탈 랩 가속 −10%','정상 가속 +12% 외 3종'],
};
// 랩 번호가 들어가는 카드는 그 경기 길이의 카드 자료에서 문구를 만든다
const plain=bp=>Math.abs(bp)/100,range=list=>{const a=plain(list[0]),b=plain(list.at(-1));return a===b?String(a):a+'~'+b;};
const lapLines={
  R04(e,w){const rows=w.spurt.map(lap=>e.table[lap]);return [w.spurt.join('·')+'랩 최고속도 +'+range(rows.map(r=>r.vmax))+'%','가속 +'+range(rows.map(r=>r.engineAccel))+'%'];},
  R21:(e,w)=>['장착 후 완료 랩마다 가속 증가','최대 +'+plain(lateGrowthMax(e,w.last))+'%'],
  R22:(e,w)=>[e.gateLap+'랩 종료 시 바로 앞차와 '+e.seconds+'초 이내',w.last+'랩 가속 +'+plain(e.stats.engineAccel)+'% · 속도 +'+plain(e.stats.vmax)+'%'],
  L06:(e,w,picks)=>[e.throughLap+'랩까지 가속 '+range(picks.map(lap=>e.penalties[lap]))+'% 감소',w.reward.join('·')+'랩 가속 +'+plain(e.rewards[w.last].engineAccel)+'% 외 2종'],
};
// Only the explicitly enabled lab reads its own mechanics for the compact
// face; ordinary and legacy decks retain their accepted card copy.
export function selectionEffectLines(card,mode=null,laps=undefined){
  if(Object.hasOwn(lapLines,card.id))return lapLines[card.id](card.effects[0],lapWindows(laps),formatOf(laps).selectionLaps);
  if(!mode)return lines[card.id];
  const e=card.effects[0],pct=bp=>(bp<0?'−':'+')+(Math.abs(bp)/100)+'%';
  switch(card.id){
    case 'L01':return ['그립 '+pct(card.effects.find(x=>x.stat==='grip').bp),'최고속도 '+pct(card.effects.find(x=>x.stat==='vmax').bp)];
    case 'L03':return e.stats?['출발 전 8위 → 3위 · 리롤 최대 '+e.maxSpend+'개',e.holdPlace+'위 이내 속도·가속 '+pct(e.stats.vmax)+(e.stats.grip?' 외 1종':'')]:lines.L03;
    case 'L04':return ['매 랩 첫 '+(e.durationTicks/60)+'초 · 그립 '+pct(e.stats.grip),'가속 '+pct(e.stats.engineAccel)];
    case 'L05':return ['제동 '+Math.round(e.chargeMps*3.6)+'km/h 충전 · '+(e.durationTicks/60)+'초','가속 '+pct(e.engineAccel)+' · 속도 '+pct(e.vmax)];
    // 규칙 3에서 숫자가 바뀐 카드도 그 경기의 카드 자료에서 읽는다
    case 'C06':return [(e.belowKmh??100)+'km/h 미만으로 감속 후 재가속',(e.durationTicks/60)+'초 가속 '+pct(e.engineAccel)];
    case 'C09':return [e.belowKmh+'km/h 미만','가속 '+pct(e.stats.engineAccel)];
    case 'L07':return ['벽 접촉·이탈 랩 가속 '+pct(e.failed.engineAccel),'정상 가속 '+pct(e.active.engineAccel)+' 외 3종'];
    case 'L08':return ['제동력 '+pct(e.stats.brakeDecel),'가속 '+pct(e.stats.engineAccel)+' · 속도 '+pct(e.stats.vmax)];
    case 'L09':return [(e.boostTicks/60)+'초 강화 · '+(e.penaltyTicks/60)+'초 불이익 반복','가속 '+pct(e.boost.engineAccel)+' · 속도 '+pct(e.boost.vmax)];
    case 'L12':return ['순위 한 칸 뒤처질 때마다','속도 '+pct(e.vmaxPerRank)+' · 가속 '+pct(e.accelPerRank)];
    case 'L13':return [Math.round(e.gainMps*3.6)+'km/h 이상 '+(e.ticksPerStack/60)+'초마다','속도 '+pct(e.perStack)+' · 최대 '+pct(e.perStack*e.maxStacks)];
    default:return lines[card.id];
  }
}
const extraIcons=Object.freeze(Object.fromEntries(['C06','R05','L04'].map(id=>[id,
  new URL('../../art/ag07/stage4-icons/augment-'+id.toLowerCase()+'.svg',import.meta.url).href])));
const dIcons=Object.freeze(Object.fromEntries(Object.keys(CATALOG30_AUGMENTS).filter(id=>!Object.hasOwn(STAGE4_AUGMENTS,id)).map(id=>[id,
  new URL('../../art/ag07/catalog30-icons/augment-'+id.toLowerCase()+'.svg',import.meta.url).href])));
const legendaryIcons=Object.freeze(Object.fromEntries(['L12','L13'].map(id=>[id,
  new URL('../../art/ag07/legendary-trial-icons/augment-'+id.toLowerCase()+'.svg',import.meta.url).href])));
const cardIcon=id=>Object.hasOwn(art,id)?art[id]:extraIcons[id]??dIcons[id]??legendaryIcons[id];
const SVG='http://www.w3.org/2000/svg';
const two=n=>String(n).padStart(2,'0');
const lockText={'reroll-pool-exhausted':'교체 후보 없음','reroll-budget-exhausted':'횟수 소진'};
function node(tag,cls,attrs,...children){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(attrs)for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  el.append(...children);
  return el;
}
const span=(cls,...kids)=>node('span',cls,null,...kids);
const button=(id,cls,label,attrs)=>node('button',cls,{type:'button',...(id?{id}:{}),...attrs},label);
const img=(cls,src,alt='')=>node('img',cls,{src,alt});
function icon(paths){
  const svg=document.createElementNS(SVG,'svg');
  for(const [key,val] of Object.entries({width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    'stroke-width':2.4,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))svg.setAttribute(key,val);
  const path=document.createElementNS(SVG,'path');path.setAttribute('d',paths);svg.append(path);
  return svg;
}
function badge(id,ghost=false,mode=null,overrides=null,laps=undefined){
  const c=trialCard(id,mode,overrides,laps);
  return node('span','slt'+(ghost?' ghost':''),{title:c.name},img('f',art['hud:'+c.tier]),img('g',cardIcon(id),c.name));
}
function stat(label,id,budget=false){
  return node('div','stat'+(budget?' budget':''),null,span('',label),node('b','',{id}),
    ...(budget?[node('div','steps',{id:'steps','aria-hidden':'true'})]:[]));
}
export async function createRaceAugmentSelectionView({raceRoot,selection,confirm,onTransition,stage4=false,catalog30=false,catalogSize=0,evolution=false,extendedTrack=null,comboPreview=null,comboUi=null,cardText=null,legendaryTrial=null,legendaryOverrides=null,leave=null}) {
  const laps=selection.snapshot().totalLaps,format=formatOf(laps); // 경기 길이는 경기 도중 바뀌지 않는다
  const resolve=id=>trialCard(id,legendaryTrial,legendaryOverrides,laps);
  const wording=(id,text)=>cardText?cardText(id,text,view):text; // 온라인: 출발 순위처럼 사람마다 다른 문구만 바꾼다. 싱글은 넘기지 않는다
  const slot=(id,ghost=false)=>badge(id,ghost,legendaryTrial,legendaryOverrides,laps);
  const source=await fetch(cssUrl);
  if(!source.ok)throw new Error('증강 화면 스타일 '+source.status);
  const css=(await source.text()).replaceAll(':root',':host').replace(/^@font-face[^}]+}\r?\n/, '');
  // Load the local approved wordmark font at document scope: shadow-root
  // declarations are not consistently registered by older engines.
  if(document.fonts&&typeof FontFace==='function'){
    const face=new FontFace('Race','url("'+fontUrl.href+'")',{style:'italic',weight:'700'});
    document.fonts.add(face);
    face.load().catch(()=>{}); // fallback is cosmetic and does not delay a race
  }
  const host=document.createElement('div');
  host.id='race-augment-overlay';host.hidden=true;host.dataset.scroll='';
  const sh=host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=css+repairSelectionCss+`
    :host{position:fixed;inset:0;z-index:18;overflow:auto;color:var(--ink);font:500 16px/1.4 var(--font);letter-spacing:-.025em;background:transparent;user-select:none}
    :host([hidden]){display:none!important}
    .scene{background:transparent}
    .scene:after{background:linear-gradient(#070e18e9,#080e167b 24%,#080d1687 55%,#080f17df 92%)}
    .card .evo-choice{position:absolute;top:7%;left:50%;transform:translateX(-50%);padding:2px 4px;border-radius:2px;background:#10242ded;color:#98f7df;font:750 clamp(8px,3.6cqw,12px)/1.1 system-ui;white-space:nowrap;pointer-events:none}.card .evo-choice[data-off]{color:#b3bec8;background:#16232b}
    /* Reserve separate bands for evolution requirements, artwork and the combo
       summary. Inline image baselines used to enlarge a combo row into the title. */
    .card:has(.evo-choice) .pic{top:16%;left:50%;width:auto;height:26%;max-width:56%;object-fit:contain;transform:translateX(-50%)}
    .card .evo-choice{top:3.5%}
    .card .category.combo{display:flex;align-items:center;justify-content:center;gap:.24em;line-height:1;max-height:11%;font-family:var(--font);letter-spacing:-.03em;color:#b6e6ec;overflow:hidden}
    .category.combo .combo-label{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .category.combo .combo-fx{display:block;font-weight:650;font-size:.82em;margin-top:.12em;color:#d5f5f1;overflow:hidden;text-overflow:ellipsis}
    .category.combo[data-ready="1"]{color:#b6e6ec}
    .category.combo .ag07-synergy-icon{flex:none;width:1.18em;height:1.18em;pointer-events:none}
    @media(orientation:landscape) and (min-height:366px) and (max-height:435px){
      .card .cardtitle{top:55%;font-size:clamp(14px,2vw,17px);line-height:1.1}
    }
    @media(orientation:landscape) and (max-height:365px){
      .card:has(.evo-choice) .pic{top:17.5%;height:19.5%}
      .card .evo-choice{font-size:8px;line-height:1;padding:1px 3px}
    }
    /* 요약이 가장 긴 L03도 휴대폰 가로에서 두 줄(조건 한 줄·효과 한 줄)에 들어가게 한다 */
    @media(orientation:landscape) and (max-height:525px) and (max-width:1099px){
      .card[data-card-id=L03] .effect{font-size:clamp(10.5px,1.4vw,12px)}
      .card[data-card-id=L03] .effect strong{font-size:clamp(11px,1.55vw,13.5px)}
    }
    /* 높이 436~525px(956×440 등): 435px 이하와 같은 여백으로 줄여 장착 버튼까지 한 화면에 들어오게 한다 */
    @media(orientation:landscape) and (min-height:436px) and (max-height:525px) and (max-width:1099px){
      .main{padding:3px 0}.context{padding-bottom:6px}.context .title h1{line-height:1.06}.context .line2{min-height:13px;line-height:1.16}
      .choice{gap:5px}.footer{min-height:56px;padding:4px 0}
    }
    /* 완성 효과 줄이 붙는 카드만 그림을 조금 줄여 두 줄 자리를 만든다. */
    .card:has(.combo-fx) .category.combo{max-height:19%}
    @media(orientation:landscape) and (max-height:435px){
      .card:has(.combo-fx) .pic{top:16%;height:15%}
      .card:has(.combo-fx) .category.combo{top:32.5%}
      .category.combo .combo-fx{font-size:.88em;letter-spacing:-.04em}
    }
    .combo-details .ag07-synergy-icon{width:20px;height:20px;margin-inline-end:5px;vertical-align:middle}
    .category.combo[data-ready]{font-weight:850;color:#77fff0;text-shadow:0 1px 2px #101b24}
    .combo-details summary{cursor:pointer;padding:10px 2px;min-height:44px;box-sizing:border-box;font-weight:750}
    .dialog.combo-sheet{display:grid;grid-template-rows:minmax(0,1fr) auto;overflow:hidden;max-height:calc(92svh - env(safe-area-inset-top) - env(safe-area-inset-bottom));width:min(590px,calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right) - 12px))}
    .combo-detail-body{overflow-y:auto;overscroll-behavior:contain;min-height:0;scrollbar-color:#628e9d #183044}
    .dialog.combo-sheet>.end{margin-top:5px;padding-top:4px;border-top:1px solid #526d794d}.combo-details .combo-materials{font-size:.86em;color:#9be1d7}
    .combo-details details{border-top:1px solid #5b79824f}.combo-details details:last-child{border-bottom:1px solid #5b79824f}
    @media (orientation:landscape) and (max-height:390px){
      .dialog.combo-sheet{padding:8px 12px;max-height:calc(100svh - env(safe-area-inset-bottom) - env(safe-area-inset-top) - 8px)}
      .dialog.combo-sheet .label{font-size:10px;margin:0}.dialog.combo-sheet .head{margin:1px 0 4px;gap:8px}
      .dialog.combo-sheet .head .slt{width:28px}.dialog.combo-sheet .head h2{font-size:17px}
      .dialog.combo-sheet p{font-size:12px;margin:2px 0;line-height:1.3}.dialog.combo-sheet h3{margin:5px 0 1px;font-size:12px}
      .dialog.combo-sheet summary{padding:8px 0}.dialog.combo-sheet>.end button{min-height:44px}
    }
    .brand{font-style:italic}.app{overflow:clip}
    .leave{min-width:64px;min-height:44px;padding:0 12px;border:1px solid #5b7990;border-radius:5px;background:#152736;color:#dcebf3;font-size:13px;font-weight:750;white-space:nowrap}
    .leave-end .confirm{clip-path:none;border-radius:5px}.leave-end .confirm:after{display:none}
    .load-error .detail{margin-top:14px}
    /* 온라인: 남은 시간과 상대 상태를 작은 화면에서도 보인다 */
    :host([data-online]) .topright .status{display:inline-flex;white-space:nowrap;font-size:12px;font-variant-numeric:tabular-nums}
    @media(orientation:landscape) and (max-width:1099px) and (max-height:365px){.topright .status{display:inline-flex;font-size:10px}.status:before{display:none}
      /* 낮은 화면: 44px 나가기 버튼이 위쪽 띠 안에 들어가고 글자는 가운데에 온다 */
      .top:has(.leave){height:46px}.top:has(.leave) .topright{height:auto;align-items:center}
      .app:has(.leave) .card{height:min(123px,calc(100svh - 185px - env(safe-area-inset-top) - env(safe-area-inset-bottom)))}}
  `;
  sh.append(style);
  const wrap=node('div','',null,
    node('div','scene',{'aria-hidden':'true'}),
    node('div','app',{id:'app',role:'dialog','aria-modal':'true','aria-labelledby':'select-title'},
      node('header','top',null,
        node('div','topline',null,node('div','brand',{'aria-label':'Augment GP'},span('wordmark','AUGMENT ',span('','GP'))),
          node('div','track',{id:'track'})),
        node('div','topright',null,span('status','경기 일시 정지'),...(leave?[button('leave','leave','나가기',{'aria-label':'일시정지 메뉴 · 나가기'})]:[]))),
      node('main','main',null,
        node('div','context',null,
          node('div','',null,node('div','title',null,node('h1','',{id:'select-title'},'증강 선택'),
            node('div','tier',{id:'tier'})),node('div','line2',{id:'line2'})),
          node('div','meta',null,stat('랩','lap'),stat('선택','which'),stat('남은 리롤','remaining',true))),
        node('section','choices',{id:'choices','aria-label':'증강 후보'})),
      node('footer','footer',null,node('div','nav',null,
        node('div','loadout',null,span('equipLabel','장착 슬롯'),node('div','',{id:'slots','aria-label':'장착 슬롯'})),
        node('div','preview',{id:'preview','aria-live':'polite'}),
        node('div','controls',null,button('detail','detail','상세',{disabled:''}),
          button('confirm','confirm','장착 확정',{disabled:''}))))),
    node('div','notice',{id:'notice',role:'status','aria-live':'polite'}),
    node('div','overlay',{id:'details',hidden:''},
      node('section','dialog',{role:'dialog','aria-modal':'true','aria-labelledby':'detail-title',id:'dialog'})));
  sh.append(wrap);
  raceRoot.after(host);
  const el=id=>sh.getElementById(id);
  let view=null,selected=null,offerId=null,open=false,ready=true,detailsOpen=false,lastRollAt=-Infinity;
  let focusBeforeDetails=null,lastPointer=null;
  const reduce=matchMedia('(prefers-reduced-motion:reduce)');
  const pointer=e=>Boolean(e&&(e.detail>0||e.pointerType));
  const memo=e=>{if(pointer(e))lastPointer={x:e.clientX,y:e.clientY,end:performance.now()+210};};
  const echo=e=>pointer(e)&&lastPointer&&performance.now()<lastPointer.end&&Math.hypot(e.clientX-lastPointer.x,e.clientY-lastPointer.y)<=24;
  const hideDetails=(e)=>{
    detailsOpen=false;el('dialog').classList.remove('combo-sheet');repairUI?.clear();el('details').hidden=true;el('app').inert=false;memo(e);
    focusBeforeDetails?.focus({preventScroll:true});focusBeforeDetails=null;
  };
  const repairUI=mountRepairOffer({node,button,controls:sh.querySelector('.controls'),nav:sh.querySelector('.nav'),
    dialog:el('dialog'),isAvailable:e=>open&&ready&&!detailsOpen&&!echo(e),read:()=>selection.snapshot().emergencyRepair,
    use:action=>selection.emergencyRepair(action),
    openSheet(e){detailsOpen=true;memo(e);focusBeforeDetails=sh.activeElement;el('app').inert=true;el('details').hidden=false;},
    closeSheet:hideDetails,repaint(){view=selection.snapshot();paintState();if(el('repair-offer').hidden)el('choices').querySelector('.card')?.focus({preventScroll:true});},
    say:text=>{el('notice').textContent=text;}
  });
  const evoFor=id=>evolution?evolutionPreview(id,view.offer.lap,{laps,overrides:legendaryOverrides,...(extendedTrack?{extended:true,track:extendedTrack,rank:view.position}:{})}):null;
  const comboFor=id=>comboUi?.choiceNotes(comboPreview?.(id));
  function paintCard(i,motion){
    const id=view.offer.candidates[i],c=resolve(id),b=selectionEffectLines(c,legendaryTrial,laps).map(text=>wording(id,text)),card=el('choices').children[i].querySelector('.card');
    const combo=comboFor(id),evo=evoFor(id), evoText=evolution?evolutionLabel(evo,true):'';
    const category=span('category'+(combo?' combo':''),combo?node('span','combo-label',null,combo.compact,...(combo.brief?[span('combo-fx',combo.brief)]:[])):c.tags.join(' · '));
    const comboIcon=combo&&comboUi?.synergyGlyph?.(document,combo.iconId);if(comboIcon)category.prepend(comboIcon);
    if(combo?.ready)category.dataset.ready=combo.stage===1?'1':'2';
    card.dataset.cardId=id;card.setAttribute('aria-label',c.name+' · '+tiers[c.tier][0]+' · '+wording(id,c.desc)+(evoText?' · '+evoText:'')+(combo?' · '+combo.compact+(combo.brief?' '+combo.brief:''):''));
    card.replaceChildren(img('frame',art['frames:'+c.tier]),span('num',two(i+1)),
      span('badge',icon('m5 12 4.5 4.5L19 7')),img('pic',cardIcon(id)),category,span('cardtitle',c.name),
      span('effect',span('',b[0]),node('strong','',null,b[1])),
      ...(evolution?[node('span','evo-choice',evo?.available?null:{'data-off':''},evoText)]:[]),
      ...(motion==='entry'&&c.tier==='legendary'?[node('span','legendary-shine',{'aria-hidden':'true'})]:[]));
    if(motion&&!reduce.matches){
      card.classList.remove('cycle','card-entry');void card.offsetWidth;
      card.style.setProperty('--entry-delay',(motion==='entry'?i*42:0)+'ms');
      card.classList.add(motion==='entry'?'card-entry':'cycle');
    }
  }
  function paintState(){
    const c=view.offer?.candidates[selected],pc=c?resolve(c):null;
    el('remaining').replaceChildren(String(view.remainingRerolls),node('small','',null,' / '+format.rerolls));
    el('steps').replaceChildren(...Array.from({length:format.rerolls},(_,i)=>node('i',i<view.remainingRerolls?'on':'')));
    el('slots').replaceChildren(...Array.from({length:format.cards},(_,i)=>view.owned[i]?slot(view.owned[i]):(i===view.owned.length&&c)?slot(c,true):
      span('slt vacant '+(i===view.owned.length?'next':''),i===view.owned.length?'＋':two(i+1))));
    el('preview').replaceChildren(...(pc?[
      node('strong','',null,pc.name+' ',node('small','',null,'미리보기')),
      span('','확정하면 '+(view.owned.length+1)+'번 슬롯에 장착돼요.'),
    ]:[node('strong','',null,'카드 한 장을 선택하세요'),span('','리롤은 누른 카드만 바꿔요.')]));
    for(const [i,row] of Array.from(el('choices').querySelectorAll('.choice')).entries()){
      const off=view.offer.rerollLocks[i],b=row.querySelector('.roll'),c=resolve(view.offer.candidates[i]);
      row.querySelector('.card').setAttribute('aria-pressed',String(selected===i));
      b.disabled=!!off;b.querySelector('.roll-label').textContent=lockText[off]??'리롤';
      b.setAttribute('aria-label',(i+1)+'번 '+c.name+' · '+(lockText[off]??'리롤'));
    }
    el('detail').disabled=el('confirm').disabled=!c;
    repairUI.refresh();
  }
  function show(v){
    view=v;offerId=v.offer?.id??null;selected=null;ready=true;lastRollAt=-Infinity;
    el('track').textContent=selection.trackName+(catalog30?(catalogSize>0?' · 증강 '+catalogSize+'종':' · 확장 증강'):stage4?' · 4단계 시험':'');
    if(!v.offer){
      el('choices').replaceChildren(node('div','load-error',null,
        node('p','',null,'유효한 증강 후보를 열 수 없어요. 주행은 이어지지 않습니다.'),button('reset','detail','경기 다시 시작')));
      el('reset').addEventListener('click',()=>location.reload());
      paintState();return;
    }
    const o=v.offer,[name,n,color,light]=tiers[o.tier];
    host.style.setProperty('--tier',color);host.style.setProperty('--lite',light);
    el('tier').replaceChildren(node('span','slashes',{'aria-hidden':'true'},...Array.from({length:n},()=>node('i'))),span('',name));
    el('line2').replaceChildren(node('b','',null,(o.lap===1?'출발 전 · ':'현재 ')+v.position+'위'),node('i'),
      v.gapMetres===null?'앞차 없음':'앞차 +'+v.gapMetres.toFixed(1)+'m');
    el('lap').replaceChildren(two(o.lap),node('small','',null,' / '+v.totalLaps));
    el('which').replaceChildren(two(v.owned.length+1),node('small','',null,' / '+two(format.cards)));
    el('choices').replaceChildren(...o.candidates.map((_,i)=>{
      const roll=button(null,'action roll','',{'data-roll':i});
      roll.replaceChildren(icon('M3 4v6h6 M21 20v-6h-6 M4 9a8.5 8.5 0 0 1 15.8-1 M20 15a8.5 8.5 0 0 1-15.8 1'),span('roll-label','리롤'));
      return node('div','choice',null,button(null,'card','',{'data-pick':i}),roll);
    }));
    o.candidates.forEach((_,i)=>paintCard(i,'entry'));paintState();
    const title=el('select-title');title.tabIndex=-1;title.focus({preventScroll:true});
  }
  function pick(i){if(!open||!ready||detailsOpen||!view.offer?.candidates[i])return;selected=i;paintState();}
  function chooseDetail(e){
    if(!open||!ready||detailsOpen||selected===null||echo(e))return;
    const id=view.offer.candidates[selected],c=resolve(id);detailsOpen=true;memo(e);
    focusBeforeDetails=sh.activeElement;el('app').inert=true;el('details').hidden=false;
    el('dialog').replaceChildren(node('div','label',null,tiers[c.tier][0]+' · '+c.tags.join(' · ')),
      node('div','head',null,slot(id),node('h2','',{id:'detail-title'},c.name)),node('p','',null,wording(id,c.desc)),
      ...(evoFor(id)?[node('h3','',null,'진화'),node('p','',null,evolutionDetails(evoFor(id)))]:[]),
      ...(comboUi?.choiceDetails(document,comboPreview?.(id))??[]),
      node('h3','',null,'현재 장착'),node('p','',null,view.owned.map(i=>resolve(i).name).join(' · ')||'아직 장착한 카드가 없어요.'),
      node('div','end',null,button('detail-back','detail','카드로 돌아가기')));
    if(el('dialog').querySelector('.combo-details')){
      const box=el('dialog'), end=box.lastElementChild, body=node('div','combo-detail-body',{'data-scroll':''},...Array.from(box.children).slice(0,-1));
      box.classList.add('combo-sheet');box.replaceChildren(body,end);
    }
    el('detail-back').focus({preventScroll:true});
  }
  // 일시정지·나가기: 상세 창과 같은 자리에 연다. 후보·리롤·난수는 읽지도 바꾸지도 않는다
  function openLeave(e){
    if(!leave||!open||detailsOpen||!ready||echo(e))return;
    detailsOpen=true;memo(e);focusBeforeDetails=sh.activeElement;el('app').inert=true;el('details').hidden=false;
    el('dialog').replaceChildren(node('h2','',{id:'detail-title'},'일시정지'),node('p','',null,leave.hint),
      node('div','end leave-end',null,button('detail-back','confirm','선택 계속하기'),...leave.exits.map(([label,go])=>{
        const b=button(null,'detail',label);b.addEventListener('click',ev=>{if(!echo(ev))go();});return b;})));
    el('detail-back').focus({preventScroll:true});
  }
  el('leave')?.addEventListener('click',openLeave);
  el('choices').addEventListener('click',e=>{
    if(!open||!ready||detailsOpen||echo(e))return;
    const b=e.target.closest('button');
    if(!b||b.disabled)return;
    if(b.dataset.pick!==undefined){pick(Number(b.dataset.pick));return;}
    if(b.dataset.roll===undefined||(pointer(e)&&performance.now()-lastRollAt<175))return;
    const i=Number(b.dataset.roll),x=selection.reroll({offerId,index:i,expectedCardId:view.offer.candidates[i]});
    if(!x.ok){el('notice').textContent=x.message??lockText[x.error]??'교체할 수 없어요.';return;}
    lastRollAt=performance.now();if(x.pending)return; // 온라인: 서버의 답이 오면 remote.refresh 가 그린다
    view=selection.snapshot();offerId=view.offer.id;
    paintCard(i,'reroll');paintState();
    el('notice').textContent=(i+1)+'번 후보가 '+resolve(x.replaced.to).name+'으로 바뀌었어요.';
  });
  el('detail').addEventListener('click',chooseDetail);
  el('details').addEventListener('click',e=>{
    if(echo(e))return;
    if(e.target===el('details')||e.target.closest('#detail-back'))hideDetails(e);
  });
  el('confirm').addEventListener('click',e=>{
    if(!open||!ready||detailsOpen||selected===null||echo(e))return;
    ready=false;
    const x=confirm({offerId,cardId:view.offer.candidates[selected],...(view.actionToken?{actionToken:view.actionToken}:{})});
    if(!x?.ok){ready=true;el('notice').textContent=x?.message??'장착하지 못했어요. 선택은 바뀌지 않았습니다.';return;}
    memo(e);
    onTransition(e);
  });
  function key(e){
    if(!open)return false;
    if(e.code==='Escape'){if(detailsOpen)hideDetails();else openLeave();return true;}
    if(e.code==='Tab'){
      const base=detailsOpen?el('dialog'):el('app'),list=Array.from(base.querySelectorAll('button:not(:disabled):not([hidden])')),
        first=list[0],last=list.at(-1),current=sh.activeElement;
      if(!first)return true;
      if(!list.includes(current)||(!e.shiftKey&&current===last)||(e.shiftKey&&current===first)){
        (e.shiftKey?last:first).focus();return true;
      }
      return false;
    }
    if(!detailsOpen&&['Digit1','Digit2','Digit3'].includes(e.code)){pick(Number(e.code.at(-1))-1);return true;}
    return false;
  }
  // 온라인 8대 전용. 확정과 리롤의 답이 나중에 오므로 밖에서 다시 그리게 한다. 싱글은 부르지 않는다.
  const freeze=on=>{for(const b of [...el('choices').querySelectorAll('button'),el('confirm')])b.disabled=on||(b===el('confirm')&&selected===null);};
  const remote={
    refresh(){
      const old=view.offer.candidates;view=selection.snapshot();offerId=view.offer.id;ready=true;
      view.offer.candidates.forEach((id,i)=>{if(id!==old[i]){paintCard(i,'reroll');el('notice').textContent=(i+1)+'번 후보가 '+resolve(id).name+'으로 바뀌었어요.';}});
      freeze(false);paintState();
    },
    lock(cardId,text){if(detailsOpen)hideDetails();selected=Math.max(0,view.offer.candidates.indexOf(cardId));paintState();ready=false;freeze(true);if(el('repair-offer'))el('repair-offer').hidden=true;
      el('preview').replaceChildren(node('strong','',null,resolve(view.offer.candidates[selected]).name),span('',text));el('notice').textContent=text;},
    unlock(text){ready=true;freeze(false);paintState();el('notice').textContent=text;},
    status(text){const s=sh.querySelector('.status');if(s.textContent!==text)s.textContent=text;},
  };
  return {host,key,remote,showing:()=>open,
    sync(v,available){
      const visible=available&&(!!v.offer||!!v.error);
      if(visible!==open){open=visible;host.hidden=!open;raceRoot.inert=open;
        if(!open){offerId=null;if(detailsOpen)hideDetails();}
        else show(v);
      }else if(open&&v.offer?.id!==offerId)show(v);
    },
  };
}
