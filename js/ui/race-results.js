// 2D·3D 경기 결과를 같은 모양과 같은 점수 기록으로 표시한다.
import { createRaceFinish } from '../sim/race-results.js';
import { teamOf } from '../sim/teams.js';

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

export function createRaceResultsView(race, { root = document.body, onFinish = () => {} } = {}) {
  const state = createRaceFinish(race);
  const player = race.cars.find(c => c.isPlayer).id;
  const status = el('span', { id: 'race-results-status' });
  status.setAttribute('role', 'status');
  const trigger = el('button', { id: 'race-results-open', type: 'button', textContent: '결과 보기', hidden: true });
  trigger.setAttribute('aria-controls', 'race-results');
  const dock = el('div', { className: 'race-results-dock', hidden: true }, status, trigger);
  const title = el('h2', { id: 'race-results-title', textContent: '경기 결과' });
  const summary = el('p', { id: 'race-results-summary' });
  const rows = el('tbody');
  const table = el('table', {},
    el('thead', {}, el('tr', {}, ...['순위','차량','완주 기록','점수'].map(t => el('th', { scope: 'col', textContent: t })))),
    rows);
  table.setAttribute('aria-label', '하버 링 경기 결과');
  const scroll = el('div', { className: 'race-results-table' }, table);
  scroll.dataset.scroll = '';
  const close = el('button', { id: 'race-results-close', type: 'button', textContent: '닫기' });
  const retry = el('button', { id: 'race-results-retry', type: 'button', textContent: '다시 경기' });
  const dialog = el('dialog', { id: 'race-results' },
    el('header', {}, el('p', { className: 'race-results-course', textContent: '하버 링 · 결승' }), title, summary),
    scroll, el('footer', {}, close, retry));
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.setAttribute('aria-describedby', summary.id);
  dialog.dataset.scroll = '';
  root.append(dock, dialog);
  const open = () => { if (!dialog.open) { dialog.showModal(); close.focus(); } };
  trigger.addEventListener('click', open);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => trigger.focus({ preventScroll: true }));
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); dialog.close(); }
  });
  retry.addEventListener('click', () => location.reload()); // 같은 모드·난이도로 새 경기, 이전 기록에 누적하지 않음

  let phase = 'racing', announced = -1, notified = false;
  return {
    snapshot: state.snapshot,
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
        if (v.finished !== announced) status.textContent = `완주 ${v.finished}/${v.total} · 결과 계산 중`;
        announced = v.finished;
      } else if (v.phase !== phase || trigger.hidden) {
        status.textContent = v.phase === 'complete' ? '경기 종료' : '결과를 확정하지 못했습니다';
        trigger.hidden = false;
        const mine = v.result?.entries.find(r => r.carId === player);
        summary.textContent = mine ? `내 차 ${mine.rank}위 · ${mine.points}점 · 경기 합계 ${v.result.pointsTotal}점`
          : `완주 ${v.finished}/${v.total} · 모든 차가 완주하지 않아 점수를 부여하지 않았습니다.`;
        scroll.hidden = !v.result;
        if (v.result) {
          rows.replaceChildren(...v.result.entries.map(r => {
            const time = el('td', {}, el('span', { textContent: timeLabel(r.elapsedTime) }));
            if (Number.isFinite(r.bestLap)) time.append(el('small', { textContent: `최고 랩 ${timeLabel(r.bestLap)}` }));
            const tr = el('tr', {}, el('th', { scope: 'row', textContent: String(r.rank) }),
              el('td', { textContent: r.carId === player ? '내 차' : teamOf(r.carId)?.name ?? r.carId }),
              time, el('td', { textContent: String(r.points) }));
            if (r.carId === player) tr.className = 'race-results-player';
            return tr;
          }));
        }
        // 탭이 숨겨진 동안은 결과 창을 띄우지 않는다. 복귀한 첫 프레임에서 같은 결과를 보여 준다.
        if (allowed) open();
      }
      if (allowed || v.phase === 'settling') phase = v.phase;
    },
  };
}
