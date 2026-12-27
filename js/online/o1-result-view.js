// 온라인 결과 화면. 모양과 표는 싱글 결과 화면과 같은 부품(race-results-presentation.js)이 그리고, 여기서는 서버가 확정한 값과 온라인 버튼만 넘긴다.
// 순위·점수·기록을 계산하지 않고, 커리어·시즌에 저장하지 않는다.
import {makeRaceResultAugmentList} from '../ui/race-result-augments.js';
import {makeAG06MenuSymbol} from '../ui/ag06-menu.js';
import {makeResultPresentation,makeResultStandings} from '../ui/race-results-presentation.js';
import {lookText,personArt,personCard} from './o1-profile.js';
const el=(tag,props={},...children)=>{const n=Object.assign(document.createElement(tag),props);n.append(...children);return n;};

// data: {result, me, people, nameOf(id), course:{ko,en}, laps, augmentRows}
export function createO1ResultView({root,home=null,onAgain,onLeave}){
  let now=null;
  function close(){now?.remove();now=null;root.removeAttribute('data-result-modal');}
  function show({result,me,people,nameOf,course,laps,augmentRows}){
    close();
    const mine=result.entries.find(e=>e.carId===me),friend=Object.keys(people).find(id=>id!==me),forfeits=result.forfeits??[];
    const display=makeResultPresentation(document,{nickname:people[me]?.nickname,carLabel:people[me]?lookText(people[me]):'—',season:false,lapCount:laps});
    const standings=makeResultStandings(document,course.ko);
    const button=(id,text,icon)=>{const b=el('button',{type:'button',id,textContent:text});b.prepend(makeAG06MenuSymbol(document,icon));return b;};
    const swap=el('button',{type:'button',className:'race-results-switch',textContent:'증강 조합 보기',hidden:!augmentRows.length});
    const title=el('h2',{id:'race-results-title',textContent:'경기 결과'});
    const summary=el('p',{id:'race-results-summary',textContent:mine?'내 차 '+mine.rank+'위'+(mine.retired?' · 리타이어':'')+(Number.isFinite(mine.points)?' · '+mine.points+'점':''):'경기 결과'});
    const augmentTitle=el('h3',{id:'race-results-augment-title',textContent:'장착한 증강'});
    const panel=el('section',{id:'race-results-augments',hidden:true},augmentTitle,el('p',{className:'race-results-augment-note',textContent:'8대가 이번 경기에서 실제로 장착한 카드입니다.'}),
      el('p',{className:'race-results-augment-scrollhint',textContent:'↓ 아래로 스크롤'}));
    panel.setAttribute('aria-labelledby',augmentTitle.id);swap.setAttribute('aria-controls',panel.id);
    const scroll=el('div',{className:'race-results-table',tabIndex:0},standings.table,panel),body=el('div',{className:'result-body'},display.rail,el('section',{className:'result-standings'},display.tableHead,scroll));
    scroll.dataset.scroll=display.rail.dataset.scroll='';
    const look=active=>{
      if(active&&panel.children.length===3)panel.append(makeRaceResultAugmentList(document,augmentRows));
      panel.hidden=!active;standings.table.hidden=display.tableHead.hidden=display.rail.hidden=active;dialog.toggleAttribute('data-augment-view',active);body.classList.toggle('result-detail',active);
      swap.setAttribute('aria-expanded',String(active));swap.textContent=active?'순위 보기':'증강 조합 보기';
      scroll.setAttribute('aria-label',active?'차량별 증강 조합을 스크롤하여 보기':'최종 순위표');scroll.scrollTop=0;
    };
    const closeButton=button('race-results-close','화면 보기','camera'),leave=button('o1-result-leave','방 나가기','arrow'),again=button('race-results-retry','다시 경기','restart');
    const menu=home?button('race-results-home','메인 메뉴','main'):null;
    const state=el('p',{id:'o1-again-state'});state.setAttribute('role','status');
    const dialog=el('dialog',{id:'race-results'},
      el('header',{className:'result-masthead'},el('div',{className:'result-heading-copy'},el('p',{className:'result-eyebrow',textContent:'AUGMENT GP // MULTIPLAYER'}),
        el('div',{className:'result-heading-title'},el('span',{className:'result-english',textContent:'RACE RESULTS //'}),title),
        el('div',{className:'result-course-line'},el('p',{className:'race-results-course',textContent:course.ko+' · 온라인'}),...(course.en?[el('span',{className:'result-course-en',textContent:' · '+course.en})]:[]),
          el('span',{className:'result-course-extra',textContent:(mine?.retired?mine.laps:laps)+'/'+laps+'랩'})),summary),
        el('div',{className:'result-header-tools'},el('span',{className:'result-event-status',textContent:'경기 종료'}),swap)),
      body,state,el('footer',{},closeButton,...(menu?[menu]:[]),leave,again));
    dialog.dataset.resultLayout='ag07';dialog.dataset.resultPhase='complete';dialog.dataset.scroll='';
    dialog.setAttribute('aria-labelledby',title.id);dialog.setAttribute('aria-describedby',summary.id);
    const rowName=id=>nameOf(id)+(forfeits.includes(id)?' (기권)':'');
    display.render({entries:result.entries,playerId:me,slot:result.slots?.[me],lapTimes:result.lapTimes?.[me],augmentRows,nameFor:rowName});
    standings.render(result.entries,me,rowName);
    // 두 사람의 줄에는 스킨·헬멧 그림을 붙이고, 내 성적 아래에는 상대 카드를 둔다.
    result.entries.forEach((e,i)=>{
      const tr=standings.rows.children[i];tr.dataset.car=e.carId;if(!people[e.carId])return;
      tr.querySelector('.result-table-driver').prepend(personArt(people[e.carId]));
      if(e.carId===friend)tr.classList.add('o1-friend-row');
    });
    if(friend){
      const {rank,retired}=result.entries.find(e=>e.carId===friend)??{};
      display.extras.hidden=false;display.extras.id='race-results-extra';
      display.extras.append(el('h3',{textContent:'함께 달린 상대'}),personCard(people[friend],{note:(rank?rank+'위':'')+(retired?' · 리타이어':'')+(forfeits.includes(friend)?' · 기권':'')}));
    }
    const reopen=el('button',{type:'button',id:'race-results-open',textContent:'결과 보기'}),dockLeave=el('button',{type:'button',id:'o1-dock-leave',textContent:'방 나가기'});
    const dock=el('div',{className:'race-results-dock'},el('span',{id:'race-results-status',textContent:'경기 종료'}),reopen,dockLeave);
    const open=()=>{if(dialog.open)return;look(false);dialog.showModal();root.setAttribute('data-result-modal','');closeButton.focus({preventScroll:true});
      const own=standings.rows.querySelector('.race-results-player');if(own)scroll.scrollTop=Math.max(0,own.offsetTop+own.offsetHeight-scroll.clientHeight);};
    swap.onclick=()=>look(panel.hidden);closeButton.onclick=()=>dialog.close();reopen.onclick=open;leave.onclick=dockLeave.onclick=()=>onLeave();again.onclick=()=>onAgain();
    if(menu)menu.onclick=()=>{onLeave();location.assign(home);};
    dialog.addEventListener('close',()=>{root.removeAttribute('data-result-modal');reopen.focus({preventScroll:true});});
    dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();dialog.close();}});
    root.append(dock,dialog);open();
    now={remove(){if(dialog.open)dialog.close();dialog.remove();dock.remove();},again(can,text){again.disabled=!can;if(state.textContent!==text)state.textContent=text;}};
  }
  return {show,close,showing:()=>!!now,again:(can,text)=>now?.again(can,text)};
}
