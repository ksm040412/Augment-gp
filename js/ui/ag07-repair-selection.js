// Read-only presentation, except for the single, explicit confirmation callback.
import { DAMAGE_PART_LABELS, DAMAGE_STAT_LABELS } from '../sim/damage.js';

const REASONS = Object.freeze({
  'reroll-budget-exhausted':'남은 리롤 없음',
  'repair-stage-used':'이번 선택에서 사용함',
  'repair-limit':'경기 사용 횟수 소진',
});
const num = new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const partName = k => DAMAGE_PART_LABELS[k] ?? '파손 부위';

export function describeRepair(offer) {
  if(!offer) return null;
  const gains=Object.keys(DAMAGE_STAT_LABELS).flatMap(k=>{
    const old=offer.lossBefore?.[k]??0, next=offer.lossAfter?.[k]??0;
    const points=Math.round((next-old)*10)/10;
    return points>0?[DAMAGE_STAT_LABELS[k]+' 손실 '+num.format(-old)+'% → '+num.format(-next)+'%']:[];
  });
  return {label:partName(offer.part),values:num.format(offer.before)+' → '+num.format(offer.after),
    reason:offer.canUse?'':(REASONS[offer.reason]??'지금 사용할 수 없음'),gains};
}
export const repairSelectionCss = `
  #repair-offer{min-height:44px;min-width:82px;padding:4px 12px;text-align:left;border:1px solid #408980;background:#102c30;color:#baf9df;border-radius:5px;font-size:13px;font-weight:800;line-height:1.25}
  #repair-offer[data-unavailable=true]{background:#1a242c;border-color:#506574;color:#beccd3}#repair-offer small{display:block;color:#c5d4dc;font:600 10px/1.3 var(--font)}
  #details:has(.repair-sheet){padding:max(4px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
  #details:has(.repair-sheet) .dialog{width:min(590px,100%);max-height:100%;min-height:0;overscroll-behavior:contain}
  .repair-sheet .readout{margin:12px 0;padding:12px;border-left:3px solid #5adaae;background:#102a31}
  .repair-sheet .readout b{display:block;font:700 27px/1.2 var(--numeric);color:#e9fff5}
  .repair-sheet .detail{font-weight:700}.repair-sheet .repair-apply{background:#9af2d7;color:#06272c}
  @media(max-height:525px) and (orientation:landscape){#repair-offer{padding:3px 6px;min-width:72px;font-size:12px}.repair-sheet .readout{margin:6px 0;padding:6px 10px}.repair-sheet .readout b{font-size:22px}}
  @media(max-width:850px) and (orientation:landscape){.nav.with-repair .preview{display:none}}
`;

export function mountRepairOffer({node,button,controls,nav,dialog,openSheet,closeSheet,isAvailable,read,use,repaint,say}) {
  const action=button('repair-offer','','',{'aria-haspopup':'dialog'});
  action.hidden=true;controls.prepend(action);
  let pending=null;
  function refresh(){
    const offer=read();
    action.hidden=!offer;
    nav.classList.toggle('with-repair',!!offer);
    if(!offer)return;
    const d=describeRepair(offer);
    action.replaceChildren('긴급 정비',node('small','',null,offer.canUse?'리롤 −1':d.reason));
    // No disabled attribute: users on touch can inspect the reason before deciding how to spend a reroll.
    action.setAttribute('aria-label','긴급 정비 상세: '+d.label+' '+d.values+', '+(d.reason||'리롤 1회 소모'));
    // A disabled transaction does not disable its informational button.
    action.dataset.unavailable=String(!offer.canUse);
  }
  action.addEventListener('click',e=>{
    const offer=read();
    if(!offer||!isAvailable(e))return;
    const d=describeRepair(offer);
    openSheet(e);
    pending={offerId:offer.offerId,part:offer.part,before:offer.before,after:offer.after};
    const back=button('repair-back','detail','돌아가기');
    const apply=button('repair-apply','detail repair-apply','리롤 1회로 정비');
    apply.disabled=!offer.canUse;
    const sheet=node('div','repair-sheet',null,
      node('div','label',null,'긴급 정비 · 리롤 1회'),
      node('h2','',{id:'detail-title'},d.label+' 복구'),
      node('div','readout',null,'파손도',node('b','',null,d.values)),
      node('p','',null,...(d.gains.length?[d.gains.join(' · ')]:['현재 단계의 성능 계수는 그대로예요.'])),
      node('p','subtle',null,'남은 리롤 '+offer.remainingRerolls+'회 · 이번 경기 정비 가능 횟수 '+offer.remainingUses+'회'),
      node('p','subtle',null,offer.canUse?'카드는 바뀌지 않아요. 정비 후에도 장착을 확정할 때까지 경기는 멈춰 있어요.':d.reason),
      node('div','end',null,back,apply));
    dialog.replaceChildren(sheet);
    back.focus({preventScroll:true}); // Enter/Space does not spend the budget on opening.
    back.addEventListener('click',ev=>closeSheet(ev));
    apply.addEventListener('click',ev=>{
      const live=read();
      if(!pending||!live?.canUse||live.offerId!==pending.offerId||live.part!==pending.part||
         live.before!==pending.before||live.after!==pending.after)return;
      const token=pending;pending=null;apply.disabled=true;
      const res=use({offerId:token.offerId});
      closeSheet(ev);repaint();say(res?.pending?'서버에 정비를 요청했어요.':res?.ok?partName(token.part)+' 정비 완료 · 파손도 '+num.format(token.before)+' → '+num.format(token.after):
        '정비되지 않았어요. 현재 상태를 다시 확인해 주세요.');
    });
  });
  return {refresh,clear(){pending=null;}};
}
