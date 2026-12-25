// 온라인 8대의 증강 화면. 싱글의 선택 창·보유 카드·발동 알림을 그대로 쓰고, 값은 서버가 보낸 것만 넣는다.
// 여기서는 효과를 계산하지 않는다. 확정·리롤·정비도 서버에 부탁만 하고 답이 오면 다시 그린다.
import {createRaceAugmentSelectionView} from '../ui/race-augment-selection.js';
import {bindRaceSelectionBoundary} from '../input/race-selection-boundary.js';
import {ag06CardData,createAG06OwnedHud,makeAG06OwnedIcon} from '../ui/ag06-augments.js';
import {mountAG07AugmentFeedback} from '../ui/ag07-augment-feedback.js';
import * as comboUi from '../ui/ag07-synergy-view.js';
import {INTEGRATED_FACTORS} from '../ui/ag07-race-options.js';
import {makeRaceResultAugmentList,raceResultAugmentRows} from '../ui/race-result-augments.js';
import {formatOf} from '../sim/race-format.js';
import {trialCard} from '../sim/augment-catalog.js';
import {patch} from './o1-patch.js';
const MODE='candidate',EVENT_TICKS=60;
export const cardName=id=>trialCard(id,MODE,INTEGRATED_FACTORS)?.name??id;

// 그리드 계약의 싱글 문구는 8번 칸 출발을 전제로 한다. 온라인에서는 서버가 알려 준 내 출발 순위로 바꾸고,
// 설명 끝에 두 사람이 함께 고를 때의 규칙을 붙인다(글자만, 효과는 그대로).
export const onlineCardText=(id,text,{position})=>id==='L03'?text.replace('출발 전 8위','출발 전 '+position+'위')
  +(text.includes('3위로 이동')?' 상대도 고르면 먼저 확정한 사람이 3위, 나중에 확정한 사람이 4위로 가요.':''):text;

// 서버가 보낸 조각을 이어 붙여 지금 상태를 만든다. 재접속하면 처음부터 다시 받는다.
export function createAugmentStore(){
  let status=null,tick=0,events=[],cards=[],loadouts={},laps;
  return {
    // 경기 길이마다 카드 설명과 받는 랩이 다르다 (race-format.js)
    setLaps(v){laps=v;},
    reset(){status=null;tick=0;events=[];cards=[];loadouts={};},
    apply(m){
      status=patch(status,m.d);tick=m.tick;
      events=[...events,...(m.events??[])].filter(e=>e.sequence<=status.cursor&&m.tick-e.tick<=EVENT_TICKS);
      const done=status.finishedIds.length>0,rows=done?status.finishedIds.map(id=>({id})):status.cards;
      cards=rows.map((row,i)=>ag06CardData(row.id,row,{lap:formatOf(laps).selectionLaps[i],tick:row.acquiredTick},tick,done,null,true,
        status.states.find(s=>s.id===row.id)??null,MODE,INTEGRATED_FACTORS,laps)).filter(Boolean).map(c=>{
        const member=(status.synergy?.completed??[]).filter(x=>x.ingredients.includes(c.id));
        return member.length?{...c,comboLabels:member.map(x=>x.label).join(' · '),comboActive:member.some(x=>x.active)}:c;
      });
    },
    setLoadouts(v){loadouts=v??{};},
    loadout:id=>loadouts[id]??[],
    get tick(){return tick;},get cards(){return cards;},get synergy(){return status?.synergy??null;},
    get feedback(){return status?{tick,states:status.states,events,cursor:status.cursor}:null;},
  };
}

// 주행 중 표시: 보유 카드·시너지 줄·발동/진화/시너지 알림, 그리고 상대가 장착한 카드.
export function mountO1Augments({root,ownedNode,rivalNode,store,rivalId,laps}){
  const owned=createAG06OwnedHud(ownedNode),notice=mountAG07AugmentFeedback(root,comboUi.createComboNotices(),MODE,INTEGRATED_FACTORS,laps);
  let shown='';
  return {
    update({live,now,tick}){
      owned.update(store.cards);comboUi.syncComboStrip(ownedNode,store.synergy);
      const ids=store.loadout(rivalId),key=ids.join();
      if(key!==shown){
        shown=key;rivalNode.hidden=!ids.length;rivalNode.replaceChildren(...ids.map(id=>{const i=makeAG06OwnedIcon(document,{id});i.title=cardName(id);return i;}));
        rivalNode.setAttribute('aria-label','상대가 장착한 증강: '+ids.map(cardName).join(', '));
      }
      return notice.update(store.feedback,{live,now,motion:!matchMedia('(prefers-reduced-motion:reduce)').matches,cards:store.cards,tick:Math.max(tick??0,store.tick),combos:store.synergy});
    },
    destroy(){owned.dispose();root.querySelector('.ag07-augment-notice')?.remove();rivalNode.replaceChildren();rivalNode.hidden=true;},
  };
}

// 화면 전체의 누름 감시는 한 번만 붙이고 지금 쓰는 선택 창에 넘긴다. 서킷·길이가 바뀌면 창을 새로 만들기 때문이다.
let edgeView=null,edge=null;
function selectionEdge(view){
  edgeView=view;edge??=bindRaceSelectionBoundary({showing:()=>!!edgeView?.showing(),onKey:e=>edgeView.key(e)});
  return {transition:edge.transition,release(){if(edgeView===view)edgeView=null;}};
}

// 싱글의 선택 창. 고르기·리롤·정비는 send 로 서버에 보내고, 새 stage 가 오면 refresh 로 다시 그린다.
export async function createO1Selection({root,track,first,send,leave}){
  let stage=first,busy=false,rival='',deadline=null;
  const ask=m=>{if(busy||!stage)return false;busy=send({seq:stage.seq,revision:stage.revision,...m});return busy;};
  const no={ok:false,message:'서버의 답을 기다리고 있어요.'};
  const selection={
    trackName:track.name,snapshot:()=>({...stage.view,error:null}),
    reroll:({index})=>ask({type:'reroll',slot:index,op:(stage.op??-1)+1})?{ok:true,pending:true}:no,
    emergencyRepair:()=>ask({type:'service',op:(stage.op??-1)+1})?{ok:true,pending:true}:no,
  };
  const view=await createRaceAugmentSelectionView({raceRoot:root,selection,onTransition(){},catalog30:true,evolution:true,extendedTrack:track,
    legendaryTrial:MODE,legendaryOverrides:INTEGRATED_FACTORS,cardText:onlineCardText,comboUi,comboPreview:id=>stage?.view.synergies[id]??null,leave,
    confirm:({cardId})=>{const slot=stage.offers.indexOf(cardId);return slot>=0&&ask({type:'pick',slot})?{ok:true}:no;}});
  view.host.dataset.online='';
  const edge=selectionEdge(view);
  const lock=()=>view.remote.lock(stage.lockedCard,'장착을 확정했어요. 상대를 기다리고 있어요.');
  return {
    showing:view.showing,
    stage(m,until){
      const fresh=!view.showing()||stage?.seq!==m.seq;stage=m;busy=false;deadline=until;rival=m.rivalLocked?'상대 선택 완료':'상대 선택 중';
      if(fresh){view.sync(selection.snapshot(),true);edge.transition();}else view.remote.refresh();
      if(m.locked)lock();
    },
    rivalDone(){rival='상대 선택 완료';},
    locked(id){if(stage&&!stage.locked){stage={...stage,locked:true,lockedCard:id};lock();}},
    rejected(reason){if(!busy)return;busy=false;view.remote.unlock({'stale-offer':'후보가 바뀌었어요. 다시 골라 주세요.','stale-stage':'선택 시간이 끝났어요.'}[reason]??'서버가 받지 못했어요. 다시 눌러 주세요.');},
    tick(now,away){if(view.showing()&&deadline!==null)view.remote.status('남은 '+Math.max(0,Math.ceil((deadline-now)/1000))+'초 · '+(away?'상대 연결 끊김':rival));},
    close(){if(!view.showing())return;busy=false;view.sync({offer:null},false);edge.transition();},
    dispose(){this.close();edge.release();view.host.remove();},
  };
}

// 결과 화면의 8대 증강 조합. 끝난 경기의 기록만 쓴다.
export function resultAugments(result,me,nameOf,laps){
  const rows=raceResultAugmentRows(result,me,false,true,id=>result.builds?.[id],MODE,INTEGRATED_FACTORS,laps);
  return makeRaceResultAugmentList(document,rows.map(r=>({...r,name:nameOf(r.carId)})));
}
