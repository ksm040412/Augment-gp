// 패치노트: 내용은 data/patch-notes.json 한 파일에서 관리한다(맨 위가 최신). 게임 기록은 바꾸지 않고 '확인한 버전'만 따로 적는다.
import { VERSION } from '../version.js';
import { openDialog } from './patch-notes-view.js';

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

// '없음'(null)과 손상/접근 불가(undefined)를 구분한다. 읽지 못한 원본은 초기화하지 않는다.
function readSeen() {
  try {
    const raw = localStorage.getItem(PATCH_KEY);
    if (raw === null) return null;
    const value = JSON.parse(raw)?.seen;
    return typeof value === 'string' && /^\d+(\.\d+)*$/.test(value) ? value : undefined;
  } catch { return undefined; }
}
function writeSeen() {
  const seen = readSeen();
  if (seen === undefined) return false;
  if (seen && compareVersions(seen, VERSION) >= 0) return true;
  try { localStorage.setItem(PATCH_KEY, JSON.stringify({ seen: VERSION })); return true; } catch { return false; }
}
function hasRecords() {
  return Object.keys(localStorage).some((k) => k !== PATCH_KEY && /^(augment-gp\.|agp:)/.test(k));
}
// One short-lived, origin-scoped lock for all versions sharing PATCH_KEY. No persistent lease or timeouts:
// a crashed/closed owner releases the lock in the browser, not in an unreliable unload handler.
async function withAutoLock(callback) {
  try {
    const locks = globalThis.navigator?.locks;
    if (locks) await locks.request(PATCH_KEY, { mode: 'exclusive', ifAvailable: true }, (lock) => lock && callback());
  } catch { /* 저장소 또는 Web Locks 차단: 자동 표시/기록만 보류. 수동 기록 보기는 그대로. */ }
}
export function rememberFirstVisit() {
  return withAutoLock(() => { if (readSeen() === null && !hasRecords()) writeSeen(); });
}
async function loadNotes() {
  const response = await fetch('./data/patch-notes.json', { cache: 'no-store' });
  if (!response.ok) throw Error('patch-notes');
  return response.json();
}

// 설정에서 다시 보기
export async function openPatchNotes() {
  let notes = [];
  try { notes = (await loadNotes()).filter((n) => compareVersions(n.version, VERSION) <= 0); } catch { /* 안내 문구를 보여 준다 */ }
  openDialog('업데이트 기록', notes);
}
// Only explicit confirmation records the version. Even across an app update/reload, exactly one
// home may present an automatic dialog. Manual history never takes a lock or acknowledges it.
export function showUpdateNotes(savedApp = false) {
  return withAutoLock(async () => {
    const before = readSeen();
    if (before === undefined || (before && compareVersions(before, VERSION) >= 0)) return;
    const released = await loadNotes(), seen = readSeen();
    if (seen === undefined || (seen && compareVersions(seen, VERSION) >= 0)) return;
    const notes = unseenNotes(released, { seen, current: VERSION, returning: savedApp || hasRecords() });
    if (!notes.length) { if (!seen && !savedApp && !hasRecords()) writeSeen(); return; }
    if (document.querySelector('dialog[open]')) return;
    await new Promise((resolve) => {
      let box;
      const release = () => { removeEventListener('pagehide', leave); resolve(); };
      const leave = () => { if (box?.open) box.close(); release(); }; // BFCache navigation is not confirmation.
      box = openDialog('업데이트 완료', notes, writeSeen, release);
      if (!box?.open) return release();
      addEventListener('pagehide', leave, { once: true });
    });
  });
}
