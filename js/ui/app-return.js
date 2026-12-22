// 앱 홈(app.html)에서 들어왔거나 설치한 앱으로 열었을 때만 '앱 홈' 복귀를 보여 준다.
// 공식 웹의 기존 메인 메뉴 동선(season.html 중심)은 그대로 둔다.
import { rememberFirstVisit } from './patch-notes.js';

const APP_HOME_KEY = 'augment-gp.app.home';
export function openedFromApp(win = globalThis) {
  try { if (win.navigator?.standalone || win.matchMedia?.('(display-mode: standalone)').matches) return true; } catch { /* 지원하지 않으면 아래로 */ }
  try { return win.sessionStorage.getItem(APP_HOME_KEY) === '1'; } catch { return false; }
}
if (globalThis.document) rememberFirstVisit();
if (globalThis.document && openedFromApp()) {
  for (const a of document.querySelectorAll('a[data-app-return]')) a.href = './app.html';
  for (const el of document.querySelectorAll('[data-app-only]')) el.hidden = false;
}
