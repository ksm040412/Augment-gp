// 앱 홈: 실제 저장 기록 표시, 설치 안내, 오프라인 저장·업데이트. 게임 기록은 읽기만 한다.
import { academyStore } from './academy-storage.js';
import { readChampionship } from './championship-storage.js?v=helmet4';

const $ = (q) => document.querySelector(q);
const save = $('#save'), install = $('#install'), statusLine = $('#status'), bar = $('#progress'), size = $('[data-app-size]').textContent;
const standalone = () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;

// ── 실제 기록 ──
function showRecords() {
  try { $('#lessons').textContent = 'ACADEMY　' + academyStore().snapshot().rows.filter((s) => s === 'completed').length + ' / 8'; } catch { /* 기본 글자 유지 */ }
  let season = null;
  try { season = readChampionship(); } catch { /* 아래 안내 */ }
  const done = season?.state?.results.length;
  $('#record').textContent = season?.state ? (done === 10 ? '시즌 완료　10 / 10경기' : '시즌 진행도　' + done + ' / 10경기 완료') :
    season?.ok ? '10개 서킷에서 챔피언에 도전하세요.' : '시즌 메뉴에서 저장 상태를 확인하세요.';
}
addEventListener('pageshow', showRecords);
showRecords();

// ── 설치 ──
let installPrompt = null;
const showInstall = () => { install.textContent = standalone() ? '기록 옮기기' : '앱 설치'; $('#how').hidden = standalone(); };
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); installPrompt = e;
  // 설치 창을 바로 띄우지 않고 기록 보관 안내를 먼저 보여 준 뒤 이 단추로 설치한다
  let b = $('#install-now');
  if (!b) { b = document.createElement('button'); b.id = 'install-now'; b.type = 'button'; b.textContent = '지금 설치'; $('#how').after(b); }
  b.onclick = async () => { const p = installPrompt; installPrompt = null; b.remove(); await p?.prompt(); };
});
addEventListener('appinstalled', () => { $('#install-now')?.remove(); show('앱이 설치되었습니다. 설치한 앱에서 시즌이 보이지 않으면 시즌 코드로 가져오세요.'); });
install.onclick = () => $('#install-help').showModal();
showInstall();

// ── 오프라인 저장 ──
const label = (text) => { save.querySelector('span').textContent = text; };
function show(text) { statusLine.textContent = text; }
function busy(on) { save.disabled = on; for (const id of ['#verify', '#repair', '#remove']) $(id).disabled = on; if (!on) bar.hidden = true; }
const REASON = {
  space: '저장 공간이 부족합니다', missing: '서버에서 일부 파일을 찾지 못했습니다', network: '연결이 끊겼거나 새 버전이 배포되는 중입니다',
};
const sw = navigator.serviceWorker, SCOPE = new URL('./', location.href).href;
let reg = null, action = null, retryOnline = false, applying = false, pending = false; // pending: 새 버전 저장본에 문제가 있어 이전 버전으로 실행 중
const tracked = new WeakSet();

// 서비스 워커에게 묻고 답을 기다린다
function ask(worker, type, ms = 60000) {
  return new Promise((ok) => {
    const ch = new MessageChannel(), timer = setTimeout(() => ok(null), ms);
    ch.port1.onmessage = (e) => { clearTimeout(timer); ok(e.data); };
    worker.postMessage({ agp: type }, [ch.port2]);
  });
}
function notSaved() {
  busy(false); label('오프라인 저장'); action = start;
  show(navigator.onLine ? '오프라인 저장 전 · 지금은 인터넷이 있어야 열립니다 (약 ' + size + ')' : '오프라인 저장 전이라 인터넷 없이는 게임을 열 수 없습니다. 연결한 뒤 저장해 주세요.');
}
function failed(reason, update) {
  busy(false); retryOnline = reason === 'network' && !update;
  if (update) { // 이전 버전은 그대로 쓸 수 있다
    label(pending ? '다시 받기' : '저장 완료'); action = pending ? start : manage;
    show(reason === 'deferred' ? '경기 창이 열려 있어 업데이트를 미뤘습니다. 지금 버전은 그대로 쓸 수 있습니다.' : (pending ? '이전 버전으로 실행 중입니다 · 새 버전을 다시 받지 못했습니다 · ' : '업데이트를 받지 못했습니다 · ') + REASON[reason] + '. 지금 버전은 그대로 쓸 수 있습니다.');
  } else {
    label('다시 시도'); action = start;
    show('저장하지 못했습니다 · ' + REASON[reason] + (reason === 'space' ? '. 공간을 비운 뒤 다시 시도해 주세요.' : '. 다시 시도하면 받은 만큼 이어서 받습니다.'));
  }
}
async function refresh() {
  if (!reg?.active) { if (!reg?.installing) notSaved(); return; }
  if (reg.waiting) return offerUpdate();
  if (reg.installing) return track(reg.installing);
  const s = await ask(reg.active, 'status');
  if (reg.waiting || reg.installing) return;
  if (!s) { busy(false); label('다시 시도'); action = start; return show('저장 상태를 확인하지 못했습니다. 다시 시도해 주세요.'); }
  if (s.missing) { busy(false); label('다시 저장'); action = start; return show('저장 파일 ' + s.missing + '개가 없습니다. 다시 저장해 주세요.'); }
  pending = !!s.pending;
  if (pending) {
    if (s.ready) return offerUpdate();
    busy(false); label('다시 받기'); action = start;
    return show('새 버전 저장본에 문제가 있어 이전 버전으로 실행 중입니다. 기록은 그대로이며, 인터넷에 연결하면 다시 받습니다.');
  }
  busy(false); label('저장 완료'); action = manage; show('오프라인 준비 완료 · 10개 서킷');
}
function offerUpdate() {
  busy(false); label('업데이트 적용'); action = apply;
  show('새 버전이 준비되었습니다. 경기를 마친 뒤 적용하세요.');
  if (reg.waiting) track(reg.waiting);
}
function track(worker) {
  if (worker.state === 'installing') { busy(true); show(reg.active ? '업데이트를 내려받는 중입니다.' : '저장하는 중입니다. 이 창을 열어 두세요.'); }
  if (tracked.has(worker)) return;
  tracked.add(worker);
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && reg.active) offerUpdate();
    // 새 버전이 적용되면 앱 홈만 다시 연다. 경기 화면이 열려 있으면 서비스 워커가 전환 자체를 거절한다
    else if (worker.state === 'activated') { if (applying || navigator.serviceWorker.controller) location.reload(); else refresh(); }
    else if (worker.state === 'redundant' && save.disabled) failed('network', !!reg.active);
  });
}
function follow(r) {
  if (reg === r) return; reg = r;
  r.addEventListener('updatefound', () => { if (r.installing) track(r.installing); });
  if (r.installing) track(r.installing);
}
async function start() {
  busy(true); retryOnline = false; show('오프라인 저장을 준비하고 있습니다.');
  try {
    const need = parseFloat(size) * 1.1e6, room = await navigator.storage?.estimate?.().catch(() => null);
    if (!reg?.active && room?.quota && room.quota - room.usage < need) return failed('space', false);
    navigator.storage?.persist?.().catch(() => {}); // 브라우저가 기록·저장본을 임의로 비우지 않게 요청 (거절돼도 계속)
    if (reg?.active && !reg.installing && !reg.waiting) {
      const s = await ask(reg.active, 'repair', 600000);
      if (s?.type !== 'failed' && s && (s.pending ? s.ready : !s.missing)) return refresh();
      if (s?.reason === 'deferred') return failed('deferred', true);
      // 저장된 버전이 더는 서버에 없으면 새 버전으로 받는다
      await reg.update().catch(() => {});
      if (reg.installing || reg.waiting) return refresh();
      return failed(s?.reason ?? 'network', pending);
    }
    follow(await sw.register('./ag-worker.js', { scope: './', updateViaCache: 'none' }));
    if (!reg.installing) refresh();
  } catch { failed('network', false); }
}
async function apply() {
  if (!reg.waiting && !pending) return refresh();
  applying = true; busy(true); show('새 버전 파일을 확인하고 있습니다.');
  const r = await ask(reg.waiting ?? reg.active, reg.waiting ? 'activate' : 'promote', 180000);
  if (r?.type === 'activating' || r?.type === 'switched') return; // 전환되면 앱 홈을 다시 연다
  applying = false; busy(false); label('업데이트 적용'); action = apply;
  if (r?.type === 'busy') show('다른 게임 창 ' + r.open + '개가 열려 있습니다. 모두 닫은 뒤 다시 눌러 주세요.');
  else show('업데이트를 적용하지 못했습니다 · ' + (REASON[r?.reason] ?? REASON.network) + '. 지금 버전은 그대로 쓸 수 있습니다.');
}
function manage() { $('#storage-state').textContent = '저장됨 · 약 ' + size; $('#storage').showModal(); }
$('#verify').onclick = async () => {
  busy(true); $('#storage-state').textContent = '파일을 검사하고 있습니다.';
  const s = await ask(reg.active, 'verify', 180000); busy(false);
  const bad = s ? s.missing + s.damaged : -1;
  $('#storage-state').textContent = bad === 0 ? '파일 ' + s.total + '개가 모두 정상입니다.' : bad > 0 ? '문제 있는 파일 ' + bad + '개 · ‘다시 저장’을 눌러 주세요.' : '검사를 마치지 못했습니다.';
};
$('#repair').onclick = () => { $('#storage').close(); start(); };
$('#remove').onclick = async () => {
  if (!confirm('오프라인 저장 파일을 지울까요? 시즌·차고·커리어·아카데미 기록과 설정은 그대로입니다.')) return;
  const r = await ask(reg.active, 'remove');
  if (r?.type !== 'removed') { $('#storage-state').textContent = r?.type === 'busy' ? '다른 게임 창 ' + r.open + '개를 닫은 뒤 다시 눌러 주세요.' : '지우지 못했습니다. 다시 시도해 주세요.'; return; }
  await reg.unregister(); location.reload();
};
save.onclick = () => action?.();

if (!sw) { action = null; save.disabled = true; show('이 브라우저에서는 오프라인 저장을 쓸 수 없습니다. 인터넷이 있으면 그대로 플레이할 수 있습니다.'); }
else {
  sw.addEventListener('message', (e) => {
    const m = e.data; if (!m?.agp) return;
    if (m.type === 'progress') { bar.hidden = false; bar.max = m.total; bar.value = m.done; show((reg?.active ? '업데이트 받는 중 ' : '저장하는 중 ') + m.done + ' / ' + m.total); }
    if (m.type === 'failed') failed(m.reason, m.update);
    if (m.type === 'switched') location.reload();
  });
  sw.startMessages?.();
  addEventListener('online', () => { if (retryOnline || (pending && action === start && !save.disabled)) start(); else if (reg?.active) reg.update().catch(() => {}); else if (!save.disabled) notSaved(); });
  addEventListener('offline', () => { if (!reg?.active && !save.disabled) notSaved(); });
  sw.getRegistration().then(async (r) => {
    if (r?.scope !== SCOPE) return notSaved();
    follow(r); await refresh();
    if (!navigator.onLine || !r.active) return;
    if (pending && action === start) start(); else r.update().catch(() => {});
  }).catch(notSaved);
}
