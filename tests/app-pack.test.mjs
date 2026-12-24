// 앱(PWA) 정적·단위 검사: 저장 목록이 최신인지, 무엇이 들어가고 빠지는지, 서비스 워커의 실패·전환 규칙.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT, collectAppFiles, isExcluded } from '../tools/app-files.mjs';
import { AG07_COURSES } from '../js/ui/ag07-courses.js';
import { buildApp } from '../tools/app-pack.mjs';
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const app = buildApp();

test('[앱] 오프라인 저장 목록이 지금 파일과 맞다 (다르면 npm run app:pack)', () => {
  assert.ok(read('ag-worker.js') === app.worker, 'ag-worker.js 가 오래됨 → npm run app:pack');
  assert.ok(read('app.html') === app.home, 'app.html 용량 표시가 오래됨 → npm run app:pack');
});
test('[앱] 목록은 실제 실행 파일만: 10코스·모든 화면 포함, 온라인·개발·문서 파일 제외', () => {
  const files = new Set(app.paths);
  for (const p of ['app.html', 'index.html', 'season.html', 'ag07.html', 'academy.html', 'garage.html', 'career.html', 'app.webmanifest', 'ag-180.png', 'ag-192.png', 'ag-512.png', 'ag-safe.png',
    'data/tracks.json', 'data/ag07-courses.json', 'js/ui/view3d.js', 'vendor/three/three.core.js', 'trial-ui/style.css', 'trial-ui/assets/barlow-subset.ttf',
    'css/ag08.css', 'js/ui/ag08-home.js', 'js/render/3d/ag08-home-scene.js', 'assets/academy/garage.webp']) assert.ok(files.has(p), p);
  for (const id of Object.keys(JSON.parse(read('data/ag07-courses.json')).tracks)) assert.ok(files.has(`art/ag07/courses/${id}.glb`), id);
  for (const { id } of AG07_COURSES) assert.ok(files.has(`art/ag07/circuits/${id}.webp`), id);
  assert.equal([...files].filter((p) => p.startsWith('art/ag07/circuits/')).length, AG07_COURSES.length);
  for (const dir of ['ag06/icons', 'ag07/stage4-icons', 'ag07/catalog30-icons', 'ag07/legendary-trial-icons', 'ag07/synergy-icons', 'ag07/achievements', 'ag07/helmets']) assert.ok([...files].some((p) => p.startsWith('art/' + dir)), dir);
  for (const p of files) {
    assert.ok(!isExcluded(p) && existsSync(join(ROOT, p)), p);
    assert.doesNotMatch(p, /online|^(docs|tests|tools)\/|\.(md|mjs|txt)$|ag-worker/);
    if (p.endsWith('.js') && !p.startsWith('vendor/')) assert.doesNotMatch(read(p), /new WebSocket|js\/online\//, p);
  }
});
test('[앱] 하위 경로·외부 주소·저장 키 규칙', () => {
  const manifest = JSON.parse(read('app.webmanifest'));
  assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ['./app.html', './app.html', './']);
  for (const i of manifest.icons) assert.ok(existsSync(join(ROOT, i.src)) && i.src.startsWith('./'));
  const own = ['app.html', 'js/ui/app-home.js', 'js/ui/app-return.js', 'tools/app-worker.template.js', 'css/app-home.css'];
  for (const p of own) {
    const s = read(p);
    assert.doesNotMatch(s, /https?:\/\/|(?:src|href)\s*=\s*["']\/|localStorage\.|\.clear\(|removeItem|indexedDB/, p);
    for (const m of s.matchAll(/sessionStorage\.(?:getItem|setItem)\(([^,)]+)/g)) assert.match(m[1], /^'augment-gp\.app\.(home|intro|launch)'$/, p);
  }
  assert.match(read('js/ui/app-home.js'), /register\('\.\/ag-worker\.js', \{ scope: '\.\/', updateViaCache: 'none' \}\)/);
  // 서비스 워커 등록은 앱 홈의 저장 단추에서만. 기존 화면은 등록하지 않는다
  for (const p of app.paths) if (/\.(js|html)$/.test(p) && p !== 'js/ui/app-home.js') assert.doesNotMatch(read(p), /serviceWorker/, p);
  // 메인 메뉴는 어느 화면에서든 앱 홈 하나. 옵션 없는 첫 주소도 앱 홈으로 보내고, 그때 2D 게임은 불러오지 않는다
  for (const p of ['season.html', 'academy.html', 'garage.html', 'career.html', 'ag07.html']) assert.match(read(p), /href="\.\/app\.html"[^>]*>(?:(?!<\/a>)[\s\S])*메인 메뉴/, p);
  for (const p of ['academy.html', 'garage.html', 'career.html']) assert.doesNotMatch(read(p), /season\.html/, p);
  assert.match(read('index.html'), /if\(!location\.search\)location\.replace\('\.\/app\.html'\)/);
  assert.match(read('js/boot.js'), /if \(!location\.search\) \{/);
});

// ── 서비스 워커 모의 실행 (공간 부족처럼 실제 브라우저에서 만들기 어려운 실패) ──
const SCOPE = 'https://example.test/Augment-gp/';
const digest = async (b) => 'sha256-' + Buffer.from(await webcrypto.subtle.digest('SHA-256', b)).toString('base64');
function fakeCaches() {
  const store = new Map(), key = (r) => typeof r === 'string' ? r : r.url;
  const wrap = (name) => ({ match: async (r) => store.get(name)?.get(key(r))?.clone(), put: async (r, v) => {
    if (caches.quota-- <= 0) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    store.get(name)?.set(key(r), v); } });
  const caches = { quota: Infinity, store, open: async (n) => { if (!store.has(n)) store.set(n, new Map()); return wrap(n); }, has: async (n) => store.has(n),
    keys: async () => [...store.keys()], delete: async (n) => store.delete(n), match: async (r, o) => store.get(o.cacheName)?.get(key(r))?.clone() };
  return caches;
}
async function worker(contents, world) {
  const files = []; for (const [p, body] of Object.entries(contents)) files.push([p, await digest(Buffer.from(body))]);
  const revision = files.map((f) => f[1].slice(7, 10)).join(''), on = {};
  const state = { skipped: false, sent: [] };
  const self = { registration: { scope: SCOPE, active: world.active ? {} : null, waiting: null }, navigator: { storage: { estimate: async () => world.room ?? {} } }, skipWaiting: () => { state.skipped = true; }, addEventListener: (t, f) => { on[t] = f; },
    clients: { matchAll: async () => world.pages.map((url, id) => ({ id, url, postMessage: (m) => state.sent.push(m) })), get: async (id) => ({ url: id }) } };
  const fetch = async (r, o) => {
    const url = (typeof r === 'string' ? r : r.url).split('?')[0], body = world.server[url.slice(SCOPE.length)]; world.fetched.push(url.slice(SCOPE.length));
    if (body === undefined) return new Response('', { status: 404 });
    if (o?.integrity && await digest(Buffer.from(body)) !== o.integrity) throw new TypeError('integrity');
    return new Response(body);
  };
  vm.runInNewContext(`const REVISION=${JSON.stringify(revision)};const BYTES=1;const FILES=${JSON.stringify(files)};\n` + read('tools/app-worker.template.js'),
    { self, caches: world.caches, fetch, crypto: webcrypto, Response, URL, Map, Set, Uint8Array, btoa, setTimeout: (f) => setTimeout(f, 0), console });
  const run = async (type, extra = {}) => { const waits = []; let answer; on[type]({ waitUntil: (p) => waits.push(p), respondWith: (p) => { answer = p; }, ...extra }); await Promise.all(waits); return answer && await answer; };
  return { state, name: 'agp-pwa:' + SCOPE + ':' + revision, install: () => run('install'), activate: () => run('activate'),
    ask: async (agp, extra = {}) => { let r = null; await run('message', { data: { agp, ...extra }, source: { id: 0 }, ports: [{ postMessage: (m) => { r = m; } }] }); return r; },
    get: (path, { client = SCOPE + 'season.html', mode = 'no-cors', method = 'GET' } = {}) => run('fetch', { clientId: client, request: { url: path.startsWith('https') ? path : SCOPE + path, mode, method, headers: new Headers() } }) };
}
const V1 = { 'app.html': 'home1', 'index.html': 'race1', 'season.html': 'season1', 'js/a.js': 'same', 'js/b.js': 'b1', 'js/ui/app-home.js': 'h', 'css/app-home.css': 'c' };
const V2 = { ...V1, 'js/b.js': 'b2', 'index.html': 'race2' };
async function ready(V = V1) {
  const world = { caches: fakeCaches(), server: { ...V }, pages: [SCOPE + 'app.html'], fetched: [], active: false };
  for (const n of ['other-game-v1', 'agp-pwa:https://example.test/Augment-gp/preview/:x']) await world.caches.open(n);
  const one = await worker(V, world); await one.install(); await one.activate(); world.active = true; world.fetched.length = 0;
  return { world, one };
}
test('[앱 워커] 업데이트 성공: 바뀐 파일만 받고, 전환 전에는 이전 버전, 전환 뒤 자기 옛 저장본만 지운다', async () => {
  const { world, one } = await ready(); world.server = { ...V2 };
  const two = await worker(V2, world); await two.install();
  assert.deepEqual(world.fetched.sort(), ['index.html', 'js/b.js']);
  assert.equal(await (await one.get('js/b.js')).text(), 'b1');
  assert.equal(two.state.skipped, false, '저절로 전환하지 않음');
  world.pages = [SCOPE + 'app.html', SCOPE + '?view=3d&race=1'];
  assert.deepEqual([(await two.ask('activate')).type, two.state.skipped], ['busy', false]);
  world.pages = [SCOPE + 'app.html']; await two.ask('activate'); assert.equal(two.state.skipped, true);
  await two.activate();
  assert.deepEqual((await world.caches.keys()).sort(), ['agp-pwa:https://example.test/Augment-gp/preview/:x', two.name, 'other-game-v1'].sort());
  assert.equal(await (await two.get('?view=3d&seasonSeed=7', { mode: 'navigate' })).text(), 'race2');
});
test('[앱 워커] 업데이트 실패(누락·변조·공간 부족·경기 중)는 이전 버전을 그대로 둔다', async () => {
  for (const [reason, spoil] of [['missing', (w) => { delete w.server['js/b.js']; }], ['network', (w) => { w.server['js/b.js'] = '다른 내용'; }],
    ['space', (w) => { w.caches.quota = 3; }], ['deferred', (w) => { w.pages.push(SCOPE + '?race=1'); }]]) {
    const { world, one } = await ready(); world.server = { ...V2 }; spoil(world);
    const two = await worker(V2, world);
    await assert.rejects(two.install());
    const told = two.state.sent.find((m) => m.type === 'failed'); assert.deepEqual([told.reason, told.update], [reason, true]);
    if (reason === 'space') assert.equal(await world.caches.has(two.name), false);
    world.server = {};
    for (const p of Object.keys(V1)) assert.equal(await (await one.get(p)).text(), V1[p], reason + ' ' + p);
    assert.equal((await one.ask('verify')).missing, 0);
  }
});
test('[앱 워커] 손상·누락: 같은 버전일 때만 메우고, 서버가 새 버전이면 섞지 않는다', async () => {
  const { world, one } = await ready(), saved = world.caches.store.get(one.name);
  saved.set(SCOPE + 'js/a.js', new Response('깨짐')); assert.equal((await one.ask('verify')).damaged, 1);
  assert.equal((await one.ask('repair')).missing, 0); assert.equal((await one.ask('verify')).damaged, 0);
  saved.delete(SCOPE + 'js/b.js'); assert.equal(await (await one.get('js/b.js')).text(), 'b1'); assert.ok(saved.has(SCOPE + 'js/b.js'));
  world.server = { ...V2, 'app.html': 'home2' }; for (const p of ['js/b.js', 'index.html', 'app.html']) saved.delete(SCOPE + p);
  assert.equal((await one.get('js/b.js')).type, 'error');
  assert.equal((await one.get('?race=1', { mode: 'navigate' })).status, 503);
  assert.equal(await (await one.get('app.html', { mode: 'navigate' })).text(), 'home2', '앱 홈은 복구하러 열려야 함');
});
// ── P2(#147 독립 검수): 다 받은 뒤 활성화 직전에 새 저장본이 유실·손상된 경우 ──
const all = async (w, want, tag) => { for (const p of Object.keys(want)) assert.equal(await (await w.get(p, { mode: p.endsWith('.html') ? 'navigate' : 'no-cors' })).text(), want[p], tag + ' ' + p); };
test('[앱 워커] 활성화 때 새 저장본이 누락·손상이면 이전 버전 전체를 제공하고, 다시 받은 뒤에만 바꾼다', async () => {
  const OLD = { ...V1, 'js/old-only.js': 'old' }, NEW = { ...V2, 'js/new-only.js': 'new' };
  for (const [tag, harm] of [['누락', (m) => m.delete(SCOPE + 'index.html')], ['손상', (m) => m.set(SCOPE + 'js/b.js', new Response('깨짐'))], ['전체 유실', (m, w, n) => w.caches.store.delete(n)]]) {
    const { world, one } = await ready(OLD); world.server = { ...NEW };
    let two = await worker(NEW, world); await two.install(); harm(world.caches.store.get(two.name), world, two.name); world.server = {};
    // 수동 적용: 전환 자체를 하지 않는다
    assert.deepEqual([(await two.ask('activate')).type, two.state.skipped], ['failed', false], tag); await all(one, OLD, tag + ' 수동');
    // 자동 활성화: 취소할 수 없지만 이전 버전만 제공
    await two.activate(); await all(two, OLD, tag + ' 자동'); assert.ok(world.caches.store.has(one.name));
    let s = await two.ask('status'); assert.deepEqual([s.missing, s.pending, s.ready], [0, true, false], tag);
    two = await worker(NEW, world); await all(two, OLD, tag + ' 워커 재시작');
    // 경기 중에는 다시 받지도 바꾸지도 않는다
    world.server = { ...NEW }; world.pages = [SCOPE + 'app.html', SCOPE + '?race=1']; assert.deepEqual([(await two.ask('repair')).reason, (await two.ask('promote')).type], ['deferred', 'busy']); await all(two, OLD, tag + ' 경기 중');
    world.pages = [SCOPE + 'app.html']; s = await two.ask('repair'); assert.deepEqual([s.pending, s.ready], [true, true], tag); await all(two, OLD, tag + ' 받은 뒤 적용 전');
    two = await worker(NEW, world); await all(two, OLD, tag + ' 받은 뒤 재시작해도 적용 전');
    assert.equal((await two.ask('promote')).type, 'switched'); world.server = {}; await all(two, NEW, tag + ' 적용 뒤');
    two = await worker(NEW, world); await all(two, NEW, tag + ' 적용 뒤 재시작'); assert.ok(!world.caches.store.has(one.name) && world.caches.store.has('other-game-v1'));
  }
});
test('[앱 워커] 활성화 도중 워커가 죽거나 결정을 저장하지 못해도 이전 저장본을 잃지 않는다', async () => {
  let { world, one } = await ready(); world.server = { ...V2 }; let two = await worker(V2, world); await two.install(); world.caches.store.get(two.name).delete(SCOPE + 'js/b.js'); world.server = {};
  await all(await worker(V2, world), V1, 'activate 를 마치지 못하고 새로 켜진 워커'); // activate 없이 첫 요청
  ({ world, one } = await ready()); world.server = { ...V2 }; two = await worker(V2, world); await two.install(); world.caches.quota = 0; await two.activate();
  await all(two, V2, '공간 부족'); assert.ok(world.caches.store.has(one.name), '결정이 저장되기 전에는 지우지 않음');
  ({ world, one } = await ready()); world.server = { ...V2 }; two = await worker(V2, world); await two.install(); world.caches.store.get(two.name).delete(SCOPE + 'js/b.js'); world.server = {}; await two.activate();
  world.server = { ...V2 }; await two.ask('repair'); world.caches.quota = 0; assert.equal((await two.ask('promote')).reason, 'space'); await all(two, V1, '적용 중 공간 부족'); assert.ok(world.caches.store.has(one.name));
  // 이전 버전과 똑같은 파일이 빠졌다면 네트워크 없이 메워 정상 적용
  ({ world, one } = await ready()); world.server = { ...V2 }; two = await worker(V2, world); await two.install(); world.caches.store.get(two.name).delete(SCOPE + 'season.html'); world.server = {}; await two.activate(); await all(two, V2, '같은 파일');
});
test('[앱 워커] 이전 버전으로 실행 중에 더 새로운 버전이 와도 쓰던 버전을 먼저 고르고 지우지 않는다', async () => {
  const { world, one } = await ready(), V3 = { ...V1, 'js/b.js': 'b3', 'index.html': 'race3' }; world.server = { ...V2 };
  const two = await worker(V2, world); await two.install(); world.caches.store.get(two.name).delete(SCOPE + 'js/b.js'); world.server = {}; await two.activate();
  world.server = { ...V3 }; const three = await worker(V3, world); await three.install(); await all(two, V1, 'v3 를 받은 뒤');
  world.caches.store.get(three.name).delete(SCOPE + 'index.html'); world.server = {}; await three.activate(); await all(three, V1, 'v3 도 유실');
  world.server = { ...V3 }; await three.ask('repair'); assert.equal((await three.ask('promote')).type, 'switched'); await all(three, V3, 'v3 적용');
  assert.deepEqual((await world.caches.keys()).filter((k) => k.startsWith('agp-pwa:' + SCOPE + ':')), [three.name]);
  // 서버가 이전 버전으로 되돌아간 경우: 지금 제공 중인 저장본을 공간 부족으로 지우지 않는다
  const b = await ready(); b.world.server = { ...V2 }; const bad = await worker(V2, b.world); await bad.install(); b.world.caches.store.get(bad.name).delete(SCOPE + 'js/b.js'); b.world.server = {}; await bad.activate();
  b.world.caches.store.get(b.one.name).delete(SCOPE + 'js/a.js'); b.world.server = { ...V1 }; b.world.caches.quota = 0; await assert.rejects((await worker(V1, b.world)).install()); assert.ok(b.world.caches.store.has(b.one.name)); await all(bad, V1, '되돌림 중 공간 부족');
});
test('[앱 워커] 자동 적용: 다른 창이 하나라도 있으면 미루고, 네트워크 없이 전체 확인 뒤에만 전환한다', async () => {
  const { world, one } = await ready(); world.server = { ...V2 }; const two = await worker(V2, world); await two.install();
  for (const other of ['app.html', 'season.html', 'academy.html', '?race=1']) { world.pages = [SCOPE + 'app.html', SCOPE + other]; assert.deepEqual([(await two.ask('activate', { auto: true })).type, two.state.skipped], ['busy', false], other); }
  world.pages = [SCOPE + 'app.html']; world.caches.store.get(two.name).set(SCOPE + 'js/b.js', new Response('깨짐')); world.fetched.length = 0;
  assert.deepEqual([(await two.ask('activate', { auto: true })).type, two.state.skipped, world.fetched.length], ['failed', false, 0]); await all(one, V1, '자동 적용 거절');
  assert.equal((await two.ask('repair')).missing, 0); assert.equal((await two.ask('activate', { auto: true })).type, 'activating'); assert.equal(two.state.skipped, true);
});
test('[앱 워커] 공간이 모자라면 내려받기 전에 멈춰 받기를 되풀이하지 않는다', async () => {
  const { world, one } = await ready(); world.server = { ...V2 }; world.room = { quota: 100, usage: 100 }; const two = await worker(V2, world);
  for (let i = 0; i < 3; i++) await assert.rejects(two.install());
  assert.equal(world.fetched.length, 0); assert.equal(two.state.sent.at(-1).reason, 'space'); await all(one, V1, '공간 부족');
  world.room = {}; await two.install(); assert.ok(world.fetched.length > 0);
});
test('[패치노트] 자료 형식: 최신이 맨 위, 지금 버전의 노트가 반드시 있고, 자동 표시 규칙이 맞다', async () => {
  const { SECTIONS, compareVersions, unseenNotes } = await import('../js/ui/patch-notes.js'); const { VERSION } = await import('../js/version.js');
  const notes = JSON.parse(read('data/patch-notes.json'));
  assert.equal(notes[0].version, VERSION, 'js/version.js 를 올리면 data/patch-notes.json 맨 위에 같은 버전을 추가한다');
  notes.forEach((n, i) => {
    assert.deepEqual(Object.keys(n), ['version', 'date', ...SECTIONS.map(([k]) => k)]); assert.match(n.version, /^\d+\.\d+\.\d+$/);
    assert.equal(new Date(n.date + 'T00:00:00Z').toISOString().slice(0, 10), n.date); if (i) assert.ok(compareVersions(notes[i - 1].version, n.version) > 0 && notes[i - 1].date >= n.date);
    const lines = SECTIONS.flatMap(([k]) => n[k]); assert.ok(lines.length && lines.every((t) => typeof t === 'string' && t.trim() && t.length <= 120));
  });
  const list = ['0.2.10', '0.2.9', '0.2.8'].map((version) => ({ version })), v = (o) => unseenNotes(list, o).map((n) => n.version);
  assert.deepEqual(v({ seen: '0.2.8', current: '0.2.10' }), ['0.2.10', '0.2.9']); assert.deepEqual(v({ seen: '0.2.10', current: '0.2.10' }), []);
  assert.deepEqual(v({ seen: null, current: '0.2.9', returning: true }), ['0.2.9']); assert.deepEqual(v({ seen: null, current: '0.2.10', returning: false }), []); assert.deepEqual(v({ seen: '0.2.10', current: '0.2.9' }), []);
});
test('[앱 워커] 온라인 화면과 목록 밖 요청은 저장본을 쓰지 않고, 삭제는 자기 저장본만', async () => {
  const { world, one } = await ready(); world.server['js/a.js'] = '서버 새 파일';
  assert.equal(await (await one.get('js/a.js', { client: SCOPE + 'online-o1.html' })).text(), '서버 새 파일');
  for (const [p, o] of [['online-o1.html', { mode: 'navigate' }], ['js/a.js', { method: 'POST' }], ['https://example.test/Racing/x.js', {}], ['js/online/o1-client.js', {}]]) assert.equal(await one.get(p, o), undefined, p);
  world.pages.push(SCOPE + 'season.html'); assert.equal((await one.ask('remove')).type, 'busy');
  world.pages = [SCOPE + 'app.html']; assert.equal((await one.ask('remove')).type, 'removed');
  assert.deepEqual(await world.caches.keys(), ['other-game-v1', 'agp-pwa:https://example.test/Augment-gp/preview/:x']);
  assert.equal(await (await one.get('js/b.js')).text(), 'b1'); assert.equal(await world.caches.has(one.name), false, '지운 저장본을 되살리지 않음');
});
