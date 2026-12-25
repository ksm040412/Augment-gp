// 2D·3D 경기 결과를 같은 모양과 같은 점수 기록으로 표시한다.
import { createRaceFinish } from '../sim/race-results.js';
import { isCatalog30Race, isStage4Race } from '../sim/augment.js';
import { teamOf } from '../sim/teams.js';
import { makeRaceResultAugmentList, raceResultAugmentRows } from './race-result-augments.js';
import { makeAG06MenuSymbol } from './ag06-menu.js';
import { makeResultPresentation, resultTime, finalTime, resultGap, fastestResultLap } from './race-results-presentation.js';
import { makeCareerReward } from './career-reward-view.js?v=helmet4';

const FRAME_BUDGET_MS = 5; // 제안: 다음 그리기·터치 이벤트에 계산 시간을 넘겨준다
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
function timeLabel(seconds) {
  const ms = Math.round(seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return `${m}:${s}.${String(ms % 1000).padStart(3, '0')}`;
}

export function createRaceResultsView(race, { root = document.body, onFinish = () => {}, showAugmentResults = false, readBuildArchive=null, championshipFinish=null, homeHref='./app.html', coursesHref='./ag07.html', presentation=false, nickname=null, courseEnglish=null, carLabel=null } = {}) {
  const state = createRaceFinish(race);
  const trackName = race.track.name;
  const course = (typeof trackName === 'string' && trackName.trim()) || '서킷';
  const playerCar = race.cars.find(c => c.isPlayer);
  const player = playerCar.id;
  const display = presentation ? makeResultPresentation(root.ownerDocument,{nickname, carLabel, season:!!championshipFinish, lapCount:race.laps}) : null;
  const nameFor = id => id===player ? (nickname || '내 차') : teamOf(id)?.name ?? id;
  const status = el('span', { id: 'race-results-status' });
  status.setAttribute('role', 'status');
  const trigger = el('button', { id: 'race-results-open', type: 'button', textContent: '결과 보기', hidden: true });
  trigger.setAttribute('aria-controls', 'race-results');
  // 결과 창을 닫아도, 다른 차를 기다리는 동안에도 나갈 길을 남긴다. 시즌은 결과 저장이 끝난 뒤에만 보인다 (canLeave)
  const dockHome = el('button', { id: 'race-results-dock-home', type: 'button', textContent: '메인 메뉴' });
  const dock = el('div', { className: 'race-results-dock', hidden: true }, status, trigger, dockHome);
  const title = el('h2', { id: 'race-results-title', textContent: '경기 결과' });
  const summary = el('p', { id: 'race-results-summary' });
  const rows = el('tbody');
  const table = el('table', {},
    el('thead', {}, el('tr', {}, ...(display?['순위','차량','완주 기록','차이','최고 랩','점수']:['순위','차량','완주 기록','점수']).map(t => el('th', { scope: 'col', textContent: t })))),
    rows);
  table.setAttribute('aria-label', course + ' 경기 결과');
  const augmentTitle = showAugmentResults
    ? el('h3', { id: 'race-results-augment-title', textContent: '장착한 증강' }) : null;
  const augmentPanel = showAugmentResults
    ? el('section', { id: 'race-results-augments', hidden: true }, augmentTitle,
      el('p', { className: 'race-results-augment-note', textContent: 'AI와 내 차가 이번 경기에서 실제로 장착한 카드입니다.' }),
      el('p', { className: 'race-results-augment-scrollhint', textContent: '↓ 아래로 스크롤' }))
    : null;
  const switchView = showAugmentResults
    ? el('button', { className: 'race-results-switch', type: 'button', textContent: '증강 조합 보기', hidden: true }) : null;
  let augmentRows = [], augmentList = null, ownRows = [];
  if (switchView) {
    augmentPanel.setAttribute('aria-labelledby', augmentTitle.id);
    switchView.setAttribute('aria-expanded', 'false');
    switchView.setAttribute('aria-controls', augmentPanel.id);
  }
  const scroll = el('div', { className: 'race-results-table' }, table);
  const standings = display?el('section',{className:'result-standings'},display.tableHead,scroll):scroll;
  const body = display?el('div',{className:'result-body',hidden:true},display.rail,standings):scroll;
  if (augmentPanel) scroll.append(augmentPanel);
  function setAugmentView(active) {
    if (!switchView || (active && !augmentRows.length)) return;
    if (active && !augmentList) {
      augmentList = makeRaceResultAugmentList(root.ownerDocument, augmentRows);
      augmentPanel.append(augmentList);
    }
    augmentPanel.hidden = !active;
    dialog.toggleAttribute('data-augment-view', active);
    table.hidden = active;
    if(display){display.tableHead.hidden=active;display.rail.hidden=active;body.classList.toggle('result-detail',active);}
    switchView.setAttribute('aria-expanded', String(active));
    switchView.textContent = active ? '순위 보기' : '증강 조합 보기';
    if (active) {
      scroll.tabIndex = 0; // keyboard users can scroll the card list
      scroll.setAttribute('aria-label', '차량별 증강 조합을 스크롤하여 보기');
      scroll.setAttribute('role', 'region');
    } else {
      if(display){scroll.tabIndex=0;scroll.setAttribute('aria-label','최종 순위표');}
      else {scroll.removeAttribute('tabindex');scroll.removeAttribute('aria-label');}
      scroll.removeAttribute('role');
    }
    scroll.scrollTop = 0;
  }
  switchView?.addEventListener('click', () => setAugmentView(augmentPanel.hidden));
  scroll.dataset.scroll = '';
  const close = el('button', { id: 'race-results-close', type: 'button', textContent: '화면 보기' });
  const home = el('button', { id: 'race-results-home', type: 'button', textContent: '메인 메뉴' });
  const courses = championshipFinish ? null : el('button', { id: 'race-results-courses', type: 'button', textContent: '서킷 선택' });
  const retry = el('button', { id: 'race-results-retry', type: 'button', textContent: '다시 경기' });
  const setRetryText=text=>{retry.textContent=text;if(display)retry.prepend(makeAG06MenuSymbol(root.ownerDocument,championshipFinish?'arrow':'restart'));};
  const courseLine=el('p', { className: 'race-results-course', textContent: course + ' · 결승' });
  const lapLine=display?el('span',{className:'result-course-extra'}):null;
  const completedLaps=()=>{if(lapLine)lapLine.textContent=(Number.isInteger(playerCar.session.lap)?playerCar.session.lap:'—')+'/'+(Number.isInteger(race.laps)?race.laps:'—')+'랩';};
  let rewardJumped=false,rewardLabel='보상 · 저장';
  const rewardButton=display&&championshipFinish?el('button',{type:'button',className:'result-reward-open',textContent:'보상 · 저장',hidden:true}):null;
  const eventState=display?el('span',{className:'result-event-status',textContent:'경기 종료'}):null;
  const header=display?el('header',{className:'result-masthead'},
    el('div',{className:'result-heading-copy'},el('p',{className:'result-eyebrow',textContent:'AUGMENT GP // RACE SUMMARY'}),
      el('div',{className:'result-heading-title'},el('span',{className:'result-english',textContent:'RACE RESULTS //'}),title),
      el('div',{className:'result-course-line'},courseLine,...(courseEnglish?[el('span',{className:'result-course-en',textContent:' · '+courseEnglish})]:[]),lapLine),
      summary),
    el('div',{className:'result-header-tools'},eventState,...(switchView?[switchView]:[]),...(rewardButton?[rewardButton]:[]))):
    el('header', {}, courseLine, switchView ? el('div', { className: 'race-results-heading' }, title, switchView) : title, summary);
  const dialog = el('dialog', { id: 'race-results' },header, body,
    el('footer', {}, close, home, ...(courses ? [courses] : []), retry));
  if(display){
    dialog.dataset.resultLayout='ag07';
    for(const [button,icon] of [[close,'camera'],[home,'main'],[courses,'map'],[retry,championshipFinish?'arrow':'restart']])if(button)button.prepend(makeAG06MenuSymbol(root.ownerDocument,icon));
    scroll.tabIndex=0;scroll.setAttribute('aria-label','최종 순위표');
    display.extras.id='race-results-extra';
    rewardButton?.setAttribute('aria-controls',display.extras.id);
    rewardButton?.addEventListener('click',()=>{
      setAugmentView(false);
      if(rewardJumped){display.rail.scrollTop=0;display.rail.focus({preventScroll:true});}
      else{display.extras.scrollIntoView({block:'start',behavior:'auto'});display.extras.focus({preventScroll:true});}
      rewardJumped=!rewardJumped;rewardButton.textContent=rewardJumped?'내 성적 보기':rewardLabel;
    });
    display.extras.tabIndex=-1;
  }
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.setAttribute('aria-describedby', summary.id);
  dialog.dataset.scroll = '';
  root.append(dock, dialog);
  const open = () => { if (!dialog.open) { setAugmentView(false); dialog.showModal(); if(display)root.setAttribute('data-result-modal',''); close.focus({ preventScroll: true }); showPlayer(); } };
  // 내 순위 줄은 표 안에서 늘 보이게 붙어 있다(CSS sticky). 처음 열 때는 그 줄이 있는 자리까지 맞춘다
  const showPlayer = () => { const mine = rows.querySelector('.race-results-player'); if (mine && !scroll.querySelector('[data-career-reward]')) scroll.scrollTop = Math.max(0, mine.offsetTop + mine.offsetHeight - scroll.clientHeight); };
  trigger.addEventListener('click', open);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if(display)root.removeAttribute('data-result-modal'); (trigger.hidden ? dockHome : trigger).focus({ preventScroll: true }); });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); dialog.close(); }
  });
  let seasonResult=null, saving=false, outcome=null, settled=false;
  // 시즌은 결과를 저장하기 전에 나가면 점수를 잃는다. 저장이 끝났거나(이미 처리된 결과 포함) 줄 점수가 없을 때만 나갈 수 있다.
  // 저장이 실패해 다시 시도해야 하는 상태에서는 잃는 것을 알리고 확인을 받는다
  const saveFailed=()=>!!championshipFinish&&!!outcome&&!outcome.ok&&!!outcome.retry&&!saving;
  const canLeave=()=>!championshipFinish||(settled&&(!seasonResult||(!saving&&!!outcome)));
  const syncLeave=()=>{ dockHome.hidden=home.hidden=!canLeave(); };
  const leave=href=>{
    if(!canLeave())return;
    if(saveFailed()&&!confirm('이번 경기 결과를 아직 저장하지 못했습니다. 지금 나가면 이번 결과가 시즌에 반영되지 않습니다. 나갈까요?'))return;
    location.assign(href);
  };
  home.addEventListener('click',()=>leave(homeHref));
  dockHome.addEventListener('click',()=>leave(homeHref));
  courses?.addEventListener('click',()=>leave(coursesHref));
  syncLeave();
  // Only the championship path installs this callback. The classification is read from the
  // existing 60 Hz finish controller, independently of the player opening/closing this dialog.
  const saveSeasonResult = async () => {
    if (!seasonResult || saving || outcome?.ok) return;
    saving=true;
    display?.setSeason(null,true);
    retry.disabled=true; setRetryText('결과 저장 중…'); syncLeave();
    try { outcome=await championshipFinish(seasonResult); }
    catch { outcome={ok:false,retry:true,message:'결과를 저장하지 못했습니다. 이 화면에서 다시 시도하세요.'}; }
    saving=false; syncLeave();
    display?.setSeason(outcome);
    const note=document.getElementById('race-results-season-note')??el('p',{id:'race-results-season-note'});
    note.setAttribute('role','status');
    note.textContent=outcome.message;
    if(display){
      display.extras.hidden=false;rewardButton.hidden=false;
      if(!note.parentElement)display.extras.append(note);
      if(outcome.career&&!display.extras.querySelector('[data-career-reward]'))display.extras.append(makeCareerReward(root.ownerDocument,outcome.career,{animate:true}));
      rewardLabel=outcome.career?'보상 · 저장':outcome.ok?'저장 상태':'저장 안내';
      rewardButton.textContent=rewardJumped?'내 성적 보기':rewardLabel;
    }else{
      if(!note.parentElement)summary.after(note);
      if(outcome.career&&!scroll.querySelector('[data-career-reward]'))scroll.prepend(makeCareerReward(root.ownerDocument,outcome.career,{animate:true}));
    }
    let backup=dialog.querySelector('[data-season-backup]');
    if(outcome.code && !backup){
      const field=el('textarea',{readOnly:true,rows:2,value:outcome.code});
      field.setAttribute('aria-label','복사할 시즌 저장 코드'); field.style.maxWidth='100%';
      field.addEventListener('focus',()=>field.select());
      backup=el('details',{},el('summary',{textContent:'백업용 시즌 저장 코드'}),field);
      backup.dataset.seasonBackup='';note.after(backup);
    } else if(!outcome.code)backup?.remove();
    retry.disabled=false;
    setRetryText(outcome.ok?'챔피언십 순위':outcome.retry?'결과 저장 다시 시도':'저장된 시즌 보기');
  };
  retry.addEventListener('click', () => {
    if(!championshipFinish){location.reload();return;}
    if(outcome?.href){location.assign(outcome.href);return;}
    if(outcome?.retry)void saveSeasonResult();
    else if(!saving)location.assign('./season.html');
  }); // 같은 모드·난이도로 새 경기, 이전 기록에 누적하지 않음

  let phase = 'racing', announced = -1, notified = false;
  function waitingView(v) {
    title.textContent = '결과 계산 중';
    completedLaps();
    summary.textContent = `완주 ${v.finished}/${v.total} · 다른 차가 완주하면 순위를 보여 드려요.` + (championshipFinish ? ' 시즌 점수를 저장한 뒤 나갈 수 있어요.' : '');
    body.hidden = true;
    if(display){eventState.textContent='결과 계산 중';dialog.dataset.resultPhase='waiting';}
    if (championshipFinish) { retry.disabled = true; setRetryText('결과 계산 중…'); }
  }
  return {
    snapshot: state.snapshot,
    /** 정지 버튼·Esc: 완주한 뒤에는 결과 창을 다시 연다. 계산 중이면 기다리는 화면을 연다 */
    show() {
      const v = state.snapshot();
      if (v.phase === 'racing') return false;
      if (v.phase === 'settling') waitingView(v);
      open();
      return true;
    },
    update(allowed = !document.hidden) {
      let v = state.snapshot();
      if (v.phase === 'racing') return;
      if (!notified) { notified = true; onFinish(); }
      dock.hidden = false;
      if (allowed && v.phase === 'settling') {
        const deadline = performance.now() + FRAME_BUDGET_MS;
        state.advance(undefined, () => performance.now() < deadline);
        v = state.snapshot();
      }
      if (v.phase === 'settling') {
        if (v.finished !== announced) {
          status.textContent = `완주 ${v.finished}/${v.total} · 결과 계산 중`;
          if (dialog.open) waitingView(v);
        }
        announced = v.finished;
      } else if (v.phase !== phase || trigger.hidden) {
        status.textContent = v.phase === 'complete' ? '경기 종료' : '결과를 확정하지 못했습니다';
        trigger.hidden = false;
        settled = true;
        title.textContent = '경기 결과';
        completedLaps();
        retry.disabled = false;
        if (!championshipFinish) setRetryText('다시 경기');
        const mine = v.result?.entries.find(r => r.carId === player);
        summary.textContent = mine ? `내 차 ${mine.rank}위 · ${mine.points}점`+(display?'':` · 경기 합계 ${v.result.pointsTotal}점`)
          : `완주 ${v.finished}/${v.total} · 모든 차가 완주하지 않아 점수를 부여하지 않았습니다.`;
        body.hidden = !v.result;
        if(display){eventState.textContent=v.result?'경기 종료':'미확정';dialog.dataset.resultPhase=v.result?'complete':'incomplete';}
        if (switchView) {
          augmentRows = raceResultAugmentRows(v.result, player, isStage4Race(race), isCatalog30Race(race),readBuildArchive,race.legendaryTrial,race.legendaryOverrides,race.laps);
          switchView.hidden = !augmentRows.length;
        }
        if(display)ownRows=augmentRows.length?augmentRows:raceResultAugmentRows(v.result,player,isStage4Race(race),isCatalog30Race(race),readBuildArchive,race.legendaryTrial,race.legendaryOverrides,race.laps,{includePlayerOnly:true});
        if (championshipFinish && !seasonResult) {
          if (v.result) { seasonResult=v.result; void saveSeasonResult(); }
          else setRetryText('시즌 일정으로');
        }
        syncLeave();
        if (v.result) {
          if(display)display.render({entries:v.result.entries,playerId:player,slot:playerCar.slot,lapTimes:playerCar.session.lapTimes,augmentRows:ownRows,nameFor});
          const fastest=fastestResultLap(v.result.entries), leader=v.result.entries[0];
          rows.replaceChildren(...v.result.entries.map(r => {
            const time = el('td', {}, el('span', { textContent: display?resultTime(finalTime(r)):timeLabel(r.adjustedElapsedTime??r.elapsedTime) }));
            if (r.sportingReview){
              const penalty=r.sportingReview.seconds;
              time.append(el('small',{className:'race-results-penalty',textContent:display?(penalty?'추돌 +'+penalty+'초':'추돌 경고'):penalty?
                `주행 기록 ${timeLabel(r.elapsedTime)} · 추돌 페널티 +${penalty}초`:'위험 추돌 경고 · 시간 가산 없음'}));
            }
            if (!display && Number.isFinite(r.bestLap)) time.append(el('small', { textContent: `최고 랩 ${timeLabel(r.bestLap)}` }));
            const who=el('td',{className:'result-table-driver',textContent:display?nameFor(r.carId):r.carId===player?'내 차':teamOf(r.carId)?.name??r.carId});
            const best=display?el('td',{className:fastest!==null&&r.bestLap===fastest?'result-best-lap':'',textContent:resultTime(r.bestLap)}):null;
            const rankCell=el('th',{scope:'row',textContent:String(r.rank)});
            if(display&&r.carId===player){rankCell.append(el('span',{className:'result-you',textContent:'YOU'}));}
            const tr = el('tr', {}, rankCell,
              who,time,...(display?[el('td',{textContent:resultGap(r,leader)}),best]:[]),el('td', { textContent: String(r.points) }));
            if (r.carId === player) tr.className = 'race-results-player';
            return tr;
          }));
        }
        // 탭이 숨겨진 동안은 결과 창을 띄우지 않는다. 복귀한 첫 프레임에서 같은 결과를 보여 준다.
        if (allowed) { open(); showPlayer(); }
      }
      if (allowed || v.phase === 'settling') phase = v.phase;
    },
  };
}

createRaceResultsView.championshipVersion=2;
