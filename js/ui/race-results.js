// 2D·3D 경기 결과를 같은 모양과 같은 점수 기록으로 표시한다.
import { createRaceFinish } from '../sim/race-results.js';
import { isCatalog30Race, isStage4Race } from '../sim/augment.js';
import { teamOf } from '../sim/teams.js';
import { makeRaceResultAugmentList, raceResultAugmentRows } from './race-result-augments.js';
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

export function createRaceResultsView(race, { root = document.body, onFinish = () => {}, showAugmentResults = false, readBuildArchive=null, championshipFinish=null, homeHref='./app.html', coursesHref='./ag07.html' } = {}) {
  const state = createRaceFinish(race);
  const trackName = race.track.name;
  const course = (typeof trackName === 'string' && trackName.trim()) || '서킷';
  const player = race.cars.find(c => c.isPlayer).id;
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
    el('thead', {}, el('tr', {}, ...['순위','차량','완주 기록','점수'].map(t => el('th', { scope: 'col', textContent: t })))),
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
  let augmentRows = [], augmentList = null;
  if (switchView) {
    augmentPanel.setAttribute('aria-labelledby', augmentTitle.id);
    switchView.setAttribute('aria-expanded', 'false');
    switchView.setAttribute('aria-controls', augmentPanel.id);
  }
  const scroll = el('div', { className: 'race-results-table' }, table);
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
    switchView.setAttribute('aria-expanded', String(active));
    switchView.textContent = active ? '순위 보기' : '증강 조합 보기';
    if (active) {
      scroll.tabIndex = 0; // keyboard users can scroll the card list
      scroll.setAttribute('aria-label', '차량별 증강 조합을 스크롤하여 보기');
      scroll.setAttribute('role', 'region');
    } else {
      scroll.removeAttribute('tabindex');
      scroll.removeAttribute('aria-label');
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
  const dialog = el('dialog', { id: 'race-results' },
    el('header', {}, el('p', { className: 'race-results-course', textContent: course + ' · 결승' }), switchView ? el('div', { className: 'race-results-heading' }, title, switchView) : title, summary),
    scroll, el('footer', {}, close, home, ...(courses ? [courses] : []), retry));
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.setAttribute('aria-describedby', summary.id);
  dialog.dataset.scroll = '';
  root.append(dock, dialog);
  const open = () => { if (!dialog.open) { setAugmentView(false); dialog.showModal(); close.focus({ preventScroll: true }); showPlayer(); } };
  // 내 순위 줄은 표 안에서 늘 보이게 붙어 있다(CSS sticky). 처음 열 때는 그 줄이 있는 자리까지 맞춘다
  const showPlayer = () => { const mine = rows.querySelector('.race-results-player'); if (mine && !scroll.querySelector('[data-career-reward]')) scroll.scrollTop = Math.max(0, mine.offsetTop + mine.offsetHeight - scroll.clientHeight); };
  trigger.addEventListener('click', open);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => (trigger.hidden ? dockHome : trigger).focus({ preventScroll: true }));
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
    retry.disabled=true; retry.textContent='결과 저장 중…'; syncLeave();
    try { outcome=await championshipFinish(seasonResult); }
    catch { outcome={ok:false,retry:true,message:'결과를 저장하지 못했습니다. 이 화면에서 다시 시도하세요.'}; }
    saving=false; syncLeave();
    const note=document.getElementById('race-results-season-note')??el('p',{id:'race-results-season-note'});
    note.setAttribute('role','status');
    note.textContent=outcome.message;
    if(!note.parentElement)summary.after(note);
    if(outcome.career&&!scroll.querySelector('[data-career-reward]'))scroll.prepend(makeCareerReward(root.ownerDocument,outcome.career,{animate:true}));
    let backup=dialog.querySelector('[data-season-backup]');
    if(outcome.code && !backup){
      const field=el('textarea',{readOnly:true,rows:2,value:outcome.code});
      field.setAttribute('aria-label','복사할 시즌 저장 코드'); field.style.maxWidth='100%';
      field.addEventListener('focus',()=>field.select());
      backup=el('details',{},el('summary',{textContent:'백업용 시즌 저장 코드'}),field);
      backup.dataset.seasonBackup='';note.after(backup);
    } else if(!outcome.code)backup?.remove();
    retry.disabled=false;
    retry.textContent=outcome.ok?'챔피언십 순위':outcome.retry?'결과 저장 다시 시도':'저장된 시즌 보기';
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
    summary.textContent = `완주 ${v.finished}/${v.total} · 다른 차가 완주하면 순위를 보여 드려요.` + (championshipFinish ? ' 시즌 점수를 저장한 뒤 나갈 수 있어요.' : '');
    scroll.hidden = true;
    if (championshipFinish) { retry.disabled = true; retry.textContent = '결과 계산 중…'; }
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
        retry.disabled = false;
        if (!championshipFinish) retry.textContent = '다시 경기';
        const mine = v.result?.entries.find(r => r.carId === player);
        summary.textContent = mine ? `내 차 ${mine.rank}위 · ${mine.points}점 · 경기 합계 ${v.result.pointsTotal}점`
          : `완주 ${v.finished}/${v.total} · 모든 차가 완주하지 않아 점수를 부여하지 않았습니다.`;
        scroll.hidden = !v.result;
        if (switchView) {
          augmentRows = raceResultAugmentRows(v.result, player, isStage4Race(race), isCatalog30Race(race),readBuildArchive,race.legendaryTrial,race.legendaryOverrides,race.laps);
          switchView.hidden = !augmentRows.length;
        }
        if (championshipFinish && !seasonResult) {
          if (v.result) { seasonResult=v.result; void saveSeasonResult(); }
          else retry.textContent='시즌 일정으로';
        }
        syncLeave();
        if (v.result) {
          rows.replaceChildren(...v.result.entries.map(r => {
            const time = el('td', {}, el('span', { textContent: timeLabel(r.adjustedElapsedTime??r.elapsedTime) }));
            if (r.sportingReview){
              const penalty=r.sportingReview.seconds;
              time.append(el('small',{className:'race-results-penalty',textContent:penalty?
                `주행 기록 ${timeLabel(r.elapsedTime)} · 추돌 페널티 +${penalty}초`:'위험 추돌 경고 · 시간 가산 없음'}));
            }
            if (Number.isFinite(r.bestLap)) time.append(el('small', { textContent: `최고 랩 ${timeLabel(r.bestLap)}` }));
            const tr = el('tr', {}, el('th', { scope: 'row', textContent: String(r.rank) }),
              el('td', { textContent: r.carId === player ? '내 차' : teamOf(r.carId)?.name ?? r.carId }),
              time, el('td', { textContent: String(r.points) }));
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
