// View only: release notes are supplied by the controller; dismissing a dialog is not acknowledgement.
import { VERSION } from '../version.js';

const groups = {
  added: ['신규 콘텐츠', 'NEW CONTENT'],
  gameplay: ['게임플레이 개선', 'GAMEPLAY IMPROVEMENTS'],
  fixed: ['오류 수정', 'BUG FIXES'],
  balance: ['밸런스 변경', 'BALANCE ADJUSTMENTS'],
};
const paths = {
  added: 'M3 3.5 9.4 12 3 20.5h4.7l6.5-8.5-6.5-8.5z M11 3.5l6.4 8.5-6.4 8.5h4.8l6.4-8.5-6.4-8.5z',
  gameplay: 'M4 19a10 10 0 1 1 16 0 M12 4v2 M5.7 7l1.6 1.6 M3.5 13H6 M18 13h2.5 M12 14l4.5-6.5 M13.1 14.1a1.35 1.35 0 1 1-2.7 0 1.35 1.35 0 0 1 2.7 0',
  fixed: 'm3.5 12 5.3 5.5L21 5.5',
  balance: 'm10 2-.85 2.4-2.45 1L4.3 4.5 2.5 7.6l1.85 1.8L4 12l-1.5 1.6 1.8 3.2 2.5-.4 2.1 1.4.9 2.7h3.6l.8-2.6 2.2-1.35 2.5.3 1.8-3.1-1.65-1.9.05-2.4 1.7-1.9-1.8-3.1-2.5.6-2.1-1.1L13.7 2z M14.5 11.4a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0',
};
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
function icon(key) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('class', 'patch-icon'); svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  const solid = key === 'added' || key === 'balance';
  path.setAttribute('d', paths[key]); path.setAttribute('fill', solid ? 'currentColor' : 'none');
  if (solid) path.setAttribute('fill-rule', 'evenodd');
  else { path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '2.3'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); }
  svg.append(path); return svg;
}
function entries(items) {
  if (!items?.length) return el('p', 'patch-empty', '변경 없음');
  const list = el('ul', 'patch-list');
  for (const text of items) list.append(el('li', '', text));
  return list;
}
function metadata(note) {
  const meta = el('span', 'patch-meta');
  const time = el('time', '', note.date.replaceAll('-', '. ')); time.dateTime = note.date;
  meta.append(el('span', 'patch-version', 'v' + note.version), el('span', 'patch-dot', '·'), time);
  if (note.version === VERSION) meta.append(el('strong', 'patch-now', '현재 버전'));
  return meta;
}
function releaseBody(note, i) {
  const body = el('div', 'patch-body');
  for (const key of ['added', 'gameplay']) {
    const card = el('section', 'patch-card');
    const title = el('h3', 'patch-section-title'), [ko, en] = groups[key];
    title.append(icon(key), el('span', 'patch-label', ko), el('span', 'patch-caption', en));
    card.append(title, entries(note[key])); body.append(card);
  }
  const extra = el('section', 'patch-extra'), buttons = el('div', 'patch-toggles');
  extra.append(el('h3', 'patch-extra-title', '밸런스 및 기타 수정'), buttons);
  for (const key of ['fixed', 'balance']) {
    const [ko, en] = groups[key];
    const toggle = el('button', 'patch-toggle'), detail = el('div', 'patch-disclosure');
    detail.id = 'patch-detail-' + i + '-' + key; detail.hidden = true;
    toggle.type = 'button'; toggle.dataset.patchSection = key;
    toggle.setAttribute('aria-controls', detail.id); toggle.setAttribute('aria-expanded', 'false');
    toggle.append(icon(key), el('span', '', ko + ' (' + en + ')'));
    // Both may be expanded; keep a visible heading for the notes under each button.
    detail.append(el('h4', 'patch-detail-label', ko), entries(note[key]));
    toggle.addEventListener('click', () => {
      detail.hidden = !detail.hidden;
      toggle.setAttribute('aria-expanded', String(!detail.hidden));
      // Keep the first line of newly revealed information in the scrollport, even on a short phone.
      if (!detail.hidden) {
        const scroll = detail.closest('.patch-scroll');
        const bottom = scroll.getBoundingClientRect().bottom;
        scroll.scrollTop += Math.max(0, Math.min(detail.getBoundingClientRect().bottom, detail.getBoundingClientRect().top + 62) - bottom + 2);
      }
    });
    buttons.append(toggle); extra.append(detail);
  }
  body.append(extra); return body;
}
export function openDialog(title, notes, onConfirm, onClose) {
  if (document.querySelector('dialog.patch-notes')) return null;
  const box = el('dialog', 'patch-notes'), frame = el('div', 'patch-frame');
  const head = el('header', 'patch-head'), label = el('h2', 'patch-heading', title);
  label.id = 'patch-title'; box.setAttribute('aria-labelledby', label.id);
  const history = title === '업데이트 기록';
  head.append(el('span', 'patch-kicker', 'PATCH NOTES'), label,
    el('span', 'patch-subtitle', history ? 'UPDATE HISTORY' : 'UPDATE COMPLETED'));
  if (notes.length) head.append(metadata(notes[0]));
  const scroll = el('div', 'patch-scroll');
  scroll.tabIndex = 0; scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-label', '버전별 변경 사항');
  if (!notes.length) scroll.append(el('p', 'patch-empty', '패치노트를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'));
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i], body = releaseBody(note, i);
    // Keep the live game's most recent update above the fold. An archive keeps a
    // separate native disclosure per version, with its full original notes.
    const item = el('details', 'patch-release'), summary = el('summary', 'patch-summary');
    item.dataset.patchVersion = note.version; item.open = i === 0;
    if (notes.length === 1) { item.classList.add('patch-only'); summary.hidden = true; }
    if (i === 0) summary.append(el('span', '', '이번 업데이트 상세'));
    else summary.append(metadata(note));
    item.append(summary, body); scroll.append(item);
  }
  const foot = el('footer', 'patch-foot'), ok = el('button', 'patch-ok', '확인');
  ok.type = 'button'; ok.autofocus = true;
  ok.addEventListener('click', () => {
    if (!box.open) return;
    try { onConfirm?.(); } finally { box.close(); }
  }, { once: true });
  box.addEventListener('close', () => { box.remove(); onClose?.(); }, { once: true });
  foot.append(ok); frame.append(head, scroll, foot); box.append(frame); document.body.append(box);
  try { box.showModal(); } catch (err) { box.remove(); throw err; }
  scroll.scrollTop = 0; return box;
}
