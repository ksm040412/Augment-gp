// 패치노트: 내용은 data/patch-notes.json 한 파일에서 관리한다(맨 위가 최신). 게임 기록은 바꾸지 않고 '확인한 버전'만 따로 적는다.
import { VERSION } from '../version.js';

const PATCH_KEY = 'augment-gp.patch-notes.v1';
export const SECTIONS = [['added', '신규 콘텐츠'], ['gameplay', '게임플레이 개선'], ['balance', '밸런스 변경'], ['fixed', '오류 수정']];
const parts = (v) => String(v).split('.').map(Number);
export function compareVersions(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
// 자동으로 보여 줄 노트. 여러 버전을 건너뛰었으면 그 사이 것도 함께. 처음 온 사람(returning 아님)에게는 업데이트가 아니므로 없음
export function unseenNotes(notes, { seen, current, returning }) {
  const released = notes.filter((n) => compareVersions(n.version, current) <= 0);
  if (seen) return released.filter((n) => compareVersions(n.version, seen) > 0);
  return returning ? released.filter((n) => n.version === current) : [];
}

const storage = () => { try { return globalThis.localStorage; } catch { return null; } };
function readSeen() {
  try { const v = JSON.parse(storage().getItem(PATCH_KEY))?.seen; return /^\d+(\.\d+)*$/.test(v) ? v : null; } catch { return null; }
}
function writeSeen() {
  try { storage().setItem(PATCH_KEY, JSON.stringify({ seen: VERSION })); return true; } catch { return false; }
}
function hasRecords() {
  try { return Object.keys(storage()).some((k) => k !== PATCH_KEY && /^(augment-gp\.|agp:)/.test(k)); } catch { return false; }
}
// 기록이 하나도 없는 첫 방문이면 지금 버전을 기준으로 적어 둔다. 그래야 새 플레이어가 나중에 앱 홈에 와도 '업데이트'로 보지 않는다
export function rememberFirstVisit() { if (!readSeen() && !hasRecords()) writeSeen(); }
async function loadNotes() {
  const response = await fetch('./data/patch-notes.json', { cache: 'no-store' });
  if (!response.ok) throw Error('patch-notes');
  return response.json();
}

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
function noteBody(note) {
  const body = el('div', 'patch-body');
  for (const [key, title] of SECTIONS) {
    const list = el('ul'), items = note[key] ?? [];
    list.append(...(items.length ? items.map((t) => el('li', '', t)) : [el('li', 'none', '변경 없음')]));
    const part = el('section'); part.append(el('h3', '', title), list); body.append(part);
  }
  return body;
}
function openDialog(title, notes, onConfirm) {
  document.querySelector('dialog.patch-notes')?.remove();
  const box = el('dialog', 'patch-notes'), head = el('header'), scroll = el('div', 'patch-scroll'), ok = el('button', 'patch-ok', '확인');
  const h = el('h2', '', title); h.id = 'patch-title'; box.setAttribute('aria-labelledby', h.id);
  head.append(el('span', 'patch-kicker', 'PATCH NOTES'), h);
  if (!notes.length) scroll.append(el('p', 'none', '패치노트를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'));
  notes.forEach((note, i) => {
    const item = el('details'), sum = el('summary'), time = el('time', '', note.date.replaceAll('-', '. ')); time.dateTime = note.date;
    sum.append(el('span', 'patch-version', 'v' + note.version), time);
    if (note.version === VERSION) sum.append(el('span', 'patch-now', '현재 버전'));
    item.open = i === 0; item.append(sum, noteBody(note)); scroll.append(item);
  });
  ok.type = 'button'; ok.autofocus = true; ok.onclick = () => box.close();
  box.addEventListener('close', () => { box.remove(); onConfirm?.(); }, { once: true });
  scroll.tabIndex = 0; box.append(head, scroll, ok); document.body.append(box); box.showModal(); scroll.scrollTop = 0;
}
// 설정에서 다시 보기
export async function openPatchNotes() {
  let notes = [];
  try { notes = (await loadNotes()).filter((n) => compareVersions(n.version, VERSION) <= 0); } catch { /* 안내 문구를 보여 준다 */ }
  openDialog('업데이트 기록', notes);
}
// 업데이트 뒤 최초 1회. 확인을 눌러야(또는 닫아야) 본 것으로 적으므로, 보기 전에 앱이 꺼지면 다음에 다시 나온다
export async function showUpdateNotes(savedApp = false) {
  const seen = readSeen();
  if (seen && compareVersions(seen, VERSION) >= 0) return;
  let notes;
  try { notes = unseenNotes(await loadNotes(), { seen, current: VERSION, returning: savedApp || hasRecords() }); } catch { return; }
  if (!notes.length) { if (!seen) writeSeen(); return; }
  if (document.querySelector('dialog[open]')) return; // 다른 안내를 보고 있으면 다음에 앱 홈을 열 때
  openDialog('업데이트 완료', notes, writeSeen);
}
