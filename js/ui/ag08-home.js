// AG08 home is a view of accepted local saves. Reading the hub does not settle
// a race, refresh awards, acknowledge rewards, equip a cosmetic or save a setting.
import { RACE_FORMATS } from '../sim/race-format.js';
import { readChampionship, CHAMPIONSHIP_KEY } from './championship-storage.js?v=helmet4';
import { readCareer, garageViewFromCareer, CAREER_KEY, PREVIEW_CAREER_KEY } from './career-storage.js?v=helmet4';
import { CHAMPIONSHIP_SCHEDULE, championshipStandings, upcomingChampionshipRace } from '../sim/championship.js';
import { careerView } from '../sim/career.js?v=helmet4';
import { CAREER_TITLES, achievementProgress } from '../sim/career-achievements.js?v=helmet4';
import { AG07_COURSES, ag07CourseFor } from './ag07-courses.js';
import { academyStore } from './academy-storage.js';
import { LESSONS, lessonHref } from './academy-lessons.js';
import { VERSION } from '../version.js';

const pad = n => String(n).padStart(2, '0');
const seasonTotal = CHAMPIONSHIP_SCHEDULE.length;
const noCareer = '커리어에서 저장 상태를 확인하세요.';
const tryRead = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };

// Metadata shared by the six detail views. Native links in the menu stay usable
// without the telemetry module; the Academy detail CTA starts the actual lesson.
const destinations = Object.freeze({
  season: ['시즌 진행', '다음 경기', 'NEXT ROUND', '시즌 메뉴 열기', './season.html'],
  quick: ['서킷 트레이닝', '경기 방식', 'RACE FORMAT', '서킷 선택', './ag07.html'],
  multi: ['멀티플레이', '친구와 달리기', 'PLAY WITH A FRIEND', '멀티플레이 열기', './online-o1.html'],
  academy: ['드라이빙 아카데미', '다음 수업', 'TRAINING PASS', '아카데미 입장', './academy.html'],
  garage: ['차고', '장착한 외형', 'CURRENT LOADOUT', '차고 입장', './garage.html'],
  career: ['커리어', '드라이버 기록', 'DRIVER PROFILE', '커리어 보기', './career.html'],
});
const enterEN = {season:'ENTER SEASON MENU', quick:'TRACK SELECT', multi:'OPEN MULTIPLAYER', academy:'START TRAINING', garage:'ENTER GARAGE', career:'VIEW CAREER'};
function detail(which, text, meter = null, cta = null, href = null) {
  const [kicker, title, subtitle, label, link] = destinations[which];
  return { kicker, title, subtitle, text, meter, label: cta || label, labelEN: enterEN[which], href: href || link };
}
function seasonData(saved) {
  if (!saved?.ok) return { summary: '기록 확인 필요',
    card: detail('season', '시즌 메뉴에서 저장 상태를 확인하세요.') };
  const s = saved.state, done = s?.results.length ?? 0;
  const next = s ? upcomingChampionshipRace(s) : { round: 1, trackId: CHAMPIONSHIP_SCHEDULE[0] };
  const track = next && ag07CourseFor(next.trackId);
  // A starting grid is not a championship rank. Show no standing until the first scored round.
  const me = done ? championshipStandings(s).find(row => row.carId === 'car-0') : null;
  const standing = me ? ' · P' + me.rank + (me.provisionalTie ? ' (동률)' : '') + ' · ' + me.points + '점' : '';
  const record = done + ' / ' + seasonTotal + '경기';
  return {
    summary: next ? done + '/' + seasonTotal + ' 완료 · ' + track.ko : '10/10 완료',
    card: { ...detail('season', (s ? '' : '새 시즌 · ') + record + ' 완료' +
      standing, [done, seasonTotal]), title: track ? next.round + '전 · ' + track.ko : '시즌 완료', subtitle: track ? track.en.toUpperCase() : 'SEASON COMPLETE' },
  };
}
function academyData(saved) {
  if (!saved) return { summary: '기록 확인 필요', card: detail('academy', '아카데미에서 훈련 기록을 확인하세요.') };
  const rows = saved.rows, total = LESSONS.length, done = rows.filter(s => s === 'completed').length;
  // Explicitly skipped lessons stay uncompleted. Do not promote graduation alone to 8/8.
  const next = rows[saved.current - 1] && rows[saved.current - 1] !== 'completed' ?
    saved.current : rows.findIndex(row => row !== 'completed') + 1;
  const all = done === total, num = all ? 1 : next;
  const progress = done + ' / ' + total;
  return { summary: progress, card: detail('academy', progress + '강 수료 · ' + (all ? '라이선스 발급 완료' : pad(num) + ' ' + LESSONS[num - 1][0]),
    [done, total], all ? '첫 수업 다시 도전' : rows.every(row => row === 'new') ? '첫 수업 시작' : '훈련 이어하기', lessonHref(num)) };
}
export function projectHubCareer(saved) {
  if (!saved?.ok) return null;
  const data = saved.data, { progress, nickname } = careerView(data.events, data.nickname);
  const garage = garageViewFromCareer(saved), awards = achievementProgress(data.events, data.achievements.earned);
  return { nickname, progress, earned: awards.filter(a => a.achieved).length, total: awards.length,
    title: CAREER_TITLES.find(t => t.id === data.achievements.title)?.name ?? '미장착',
    liveryId: garage.equipped, helmetId: garage.helmetEquipped,
    livery: garage.liveries.find(l => l.id === garage.equipped).name,
    helmet: garage.helmets.find(h => h.id === garage.helmetEquipped).name,
    paints: garage.unlocked.length, paintsTotal: garage.liveries.length,
    helmets: garage.unlockedHelmets.length, helmetsTotal: garage.helmets.length };
}
export function buildHomeView({season, academy, career}) {
  const s = seasonData(season), a = academyData(academy), p = career?.progress;
  const cards = { season: s.card, academy: a.card,
    quick: detail('quick', AG07_COURSES.length + '개 서킷 · 8대 · '+RACE_FORMATS.map(f=>f.laps).join('·')+'랩 또는 AI 없는 자유주행'),
    multi: detail('multi', '방을 만들어 링크를 보내거나 코드로 참가 · 나 + 친구 1명 + AI 6대 · 인터넷 필요'),
    garage: detail('garage', career ? career.livery + ' · ' + career.helmet + ' | 리버리 ' + career.paints + '/' + career.paintsTotal +
      ' · 헬멧 ' + career.helmets + '/' + career.helmetsTotal : '기본 차량 미리보기 · ' + noCareer),
    career: detail('career', career ? 'Lv. ' + p.level + ' · 누적 ' + p.totalXp + ' XP · 업적 ' + career.earned + '/' + career.total + ' · ' + career.title :
      noCareer, p ? [p.ratio, 1] : null),
  };
  return { cards, seasonSummary: s.summary, academySummary: a.summary, career };
}
const relevantKey = k => !k || [CHAMPIONSHIP_KEY, CAREER_KEY, PREVIEW_CAREER_KEY].includes(k) || k.startsWith('agp:academy:v1:');

export function bootHome(doc = document, win = window) {
  const at = id => doc.getElementById(id);
  const links = [...doc.querySelectorAll('[data-hub-menu]')], stage = at('ag08-showroom');
  let current = 'season', model, oldCareerRaw, cachedCareer, scene, pendingScene = false, obsolete = false, queued = false;
  const text = (id, value) => { const node = at(id); if (node && node.textContent !== value) node.textContent = value; };
  const meter = (id, data) => { const node = at(id); if (!node) return; node.hidden = !data; if (data) { node.max = data[1]; node.value = data[0]; } };
  function select(key) {
    const d = model?.cards[key]; if (!d) return;
    current = key;
    for (const link of links) {
      const selected = link.dataset.hubMenu === key;
      link.classList.toggle('is-selected', selected);
      if (selected) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
    }
    text('hub-kicker', d.kicker); text('hub-title', d.title); text('hub-subtitle', d.subtitle); text('record', d.text);
    text('hub-enter-label', d.label); text('hub-enter-en',d.labelEN);
    at('hub-enter').setAttribute('href', d.href); meter('hub-meter', d.meter);
    text('hub-percent', d.meter ? Math.round(100 * d.meter[0] / d.meter[1]) + '%' : '');
  }
  for (const link of links) {
    link.addEventListener('focus', () => select(link.dataset.hubMenu));
    link.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') select(link.dataset.hubMenu); });
  }
  // 멀티플레이만 인터넷이 필요하다. 끊겨 있으면 화면을 옮기지 않고 이유를 알린다.
  for (const link of [...links, at('hub-enter')]) link?.addEventListener('click', e => {
    if (link.getAttribute('href') !== destinations.multi[4] || win.navigator.onLine !== false) return;
    e.preventDefault(); at('multi-offline').showModal();
  });
  // Touch can inspect the detail card independently; tapping the destination
  // itself still opens it in a single gesture, and keyboard links stay native.
  for (const button of doc.querySelectorAll('[data-hub-preview]')) {
    const preview = () => select(button.dataset.hubPreview);
    button.addEventListener('focus', preview); button.addEventListener('click', preview);
  }
  const appearance = () => ({ liveryId: model.career?.liveryId ?? 'original', helmetId: model.career?.helmetId ?? 'helmet-original' });
  function refresh() {
    queued = false;
    const saved = tryRead(() => readCareer());
    if (!saved?.ok) { cachedCareer = null; oldCareerRaw = undefined; }
    else if (oldCareerRaw !== saved.raw) { cachedCareer = tryRead(() => projectHubCareer(saved)); oldCareerRaw = saved.raw; }
    model = buildHomeView({ season: tryRead(() => readChampionship()), academy: tryRead(() => academyStore().snapshot()),
      career: cachedCareer });
    if (stage) stage.setAttribute('aria-label', cachedCareer ? '차고 · '+cachedCareer.livery+' · '+cachedCareer.helmet : '커리어 확인 불가 · 기본 차량 미리보기');
    const p = cachedCareer?.progress;
    text('hub-season-summary', model.seasonSummary); text('lessons', model.academySummary);
    text('hub-driver', cachedCareer?.nickname ?? '기록 확인 필요'); text('hub-level', p ? 'LV. ' + pad(p.level) : 'LV. —');
    text('hub-xp', p ? p.totalXp + ' XP / ' + (p.level === p.maxLevel ? '최대 레벨' : '다음까지 ' + p.toNext + ' XP') : 'XP —');
    meter('hub-xp-meter', p ? [p.ratio, 1] : null);
    text('hub-version', 'v' + VERSION);
    select(current); scene?.setAppearance(appearance());
  }
  function queue() {
    if (!queued && !doc.hidden) { queued = true; queueMicrotask(refresh); }
  }
  win.addEventListener('storage', e => { if (relevantKey(e.key)) queue(); });
  win.addEventListener('pageshow', e => { if (e.persisted) queue(); });
  doc.addEventListener('visibilitychange', queue);
  const renderAllowed = () => !obsolete && doc.documentElement.dataset.ag08Pwa === 'idle';
  function syncScene() {
    if (!stage) return;
    if (!renderAllowed()) {
      scene?.dispose(); scene = null; stage.dataset.sceneStatus = 'fallback'; return;
    }
    if (scene || pendingScene) return;
    pendingScene = true;
    import('../render/3d/ag08-home-scene.js').then(({ mountAG08HomeScene }) => {
      if (renderAllowed()) scene = mountAG08HomeScene(stage, appearance());
    }).catch(() => { if (!obsolete) stage.dataset.sceneStatus = 'fallback'; })
      .finally(() => { pendingScene = false; });
  }
  win.addEventListener('ag08-pwa-state', syncScene);
  win.addEventListener('pagehide', e => { if (!e.persisted) { obsolete = true; scene?.dispose(); } });
  refresh();
  syncScene();
}
if (typeof document !== 'undefined' && document.getElementById('hub-title')) bootHome();
