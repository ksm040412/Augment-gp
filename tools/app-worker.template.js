// ── 아래부터는 tools/app-worker.template.js 원본이다. ag-worker.js 를 직접 고치지 말고 `npm run app:pack` 을 실행한다. ──
// 규칙: ① 저장은 사용자가 앱 홈에서 누를 때만 시작한다 ② 새 버전은 전부 받은 뒤에만 준비되고, 실패하면 이전 버전을 그대로 쓴다
//      ③ 한 화면은 한 버전의 파일만 쓴다. 활성화된 뒤 자기 저장본이 온전하지 않으면 이전 버전 '전체'를 대신 제공한다 ④ 시즌·차고·커리어·아카데미·설정(localStorage)은 읽지도 지우지도 않는다
const ROOT = self.registration.scope;
const PREFIX = 'agp-pwa:' + ROOT + ':';
const NAME = PREFIX + REVISION;
const MARK = ROOT + '.agp-complete'; // 끝까지 받은 저장본 표시 (중단된 저장본과 구분). 다음 버전이 이 저장본을 대신 제공할 수 있게 파일 목록을 담는다
const SERVE = ROOT + '.agp-serving'; // 이 버전의 워커가 실제로 제공하기로 정한 저장본 이름 (워커가 멈췄다 켜져도 같은 결정)
const HASH = new Map(FILES.map(([path, hash]) => [ROOT + path, hash]));
const HOME = ROOT + 'app.html';
const SHELL = new Set(['app.html', 'js/ui/app-home.js', 'css/app-home.css'].map((p) => ROOT + p));
const TOTAL = HASH.size;
const OWN = { name: NAME, hash: HASH };

const bare = (href) => { const u = new URL(href); u.search = ''; u.hash = ''; return u.href === ROOT ? ROOT + 'index.html' : u.href; };
const pages = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => c.url.startsWith(ROOT));
const isHome = (c) => bare(c.url) === HOME;
const isRace = (c) => bare(c.url) === ROOT + 'index.html';
const tellHomes = async (data) => { for (const c of await pages()) if (isHome(c)) c.postMessage({ agp: true, revision: REVISION, ...data }); };
const sha = async (response) => {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await response.arrayBuffer()));
  return 'sha256-' + btoa(String.fromCharCode(...bytes));
};
const reasonOf = (error) => error?.name === 'QuotaExceededError' ? 'space' : ['missing', 'deferred'].includes(error?.message) ? error.message : 'network';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// 서버 파일이 목록의 해시와 다르면(배포 중간·다른 버전) fetch 자체가 실패한다
async function fromServer(url, integrity = HASH.get(url)) {
  for (let tries = 0; ; tries++) {
    let response;
    try { response = await fetch(url, { cache: 'no-store', integrity, redirect: 'error' }); }
    catch (error) { if (tries >= 2) throw error; await wait(400 * 3 ** tries); continue; }
    if (!response.ok) throw Error(response.status >= 500 ? 'network' : 'missing');
    return response;
  }
}
// 이 버전의 저장본을 채운다. 이미 있는 파일도 모두 지문을 확인하므로 완전성 검사를 겸한다. 이미 맞는 파일은 두고, 이전 버전과 내용이 같은 파일은 내려받지 않고 옮긴다
// local: 네트워크 없이 확인만 하고, 이전 버전과 같은 파일로 메울 수 있는 것만 메운다
async function fill({ clean = false, local = false } = {}) {
  const cache = await caches.open(NAME), older = [];
  for (const key of await caches.keys()) {
    if (!key.startsWith(PREFIX) || key === NAME) continue;
    if (await caches.match(MARK, { cacheName: key })) older.push(await caches.open(key));
    else if (clean) await caches.delete(key); // 예전에 중단된 저장본. 복구 중에는 받고 있는 새 버전일 수 있어 두고 본다
  }
  const queue = [...HASH];
  let done = 0, failure = null;
  const next = async () => {
    while (queue.length && !failure) {
      const [url, hash] = queue.shift();
      try {
        const kept = await cache.match(url, { ignoreVary: true });
        if (!kept || await sha(kept) !== hash) {
          let response = null;
          for (const old of older) {
            const same = await old.match(url, { ignoreVary: true });
            if (same && await sha(same.clone()) === hash) { response = same; break; }
          }
          if (!response && local) throw Error('missing');
          await cache.put(url, response ?? await fromServer(url));
        }
        if (++done % 10 === 0 && !local || done === TOTAL && !local) await tellHomes({ type: 'progress', done, total: TOTAL });
      } catch (error) { failure ??= error; }
    }
  };
  await Promise.all(Array.from({ length: 5 }, next));
  if (failure) throw failure;
  if ((await inspect(OWN, false)).missing) throw Error('missing'); // 받는 동안 저장본이 지워진 경우
  if (!await readVersion(NAME)) await cache.put(MARK, new Response(JSON.stringify({ files: FILES })));
}
async function inspect({ name, hash }, deep) {
  let missing = 0, damaged = 0;
  const saved = await caches.has(name);
  const cache = saved ? await caches.open(name) : null;
  for (const [url, want] of hash) {
    const hit = await cache?.match(url, { ignoreVary: true });
    if (!hit) missing++;
    else if (deep && await sha(hit) !== want) damaged++;
  }
  return { type: 'status', saved, missing, damaged, total: hash.size, bytes: BYTES, deep: !!deep };
}

// ── 어느 버전을 제공할지 정한다 ──
// 활성화는 취소할 수 없으므로, 활성화된 워커가 이전 버전도 온전히 제공할 수 있어야 한다.
let serving = null; // 정하는 중이거나 정한 버전 (Promise). 정하는 동안 화면 요청은 기다린다
let settled = null; // 정해진 버전 (목록 밖 요청을 바로 넘길지 판단)
async function readVersion(name) {
  try {
    if (!await caches.has(name)) return null;
    const { files } = await (await caches.match(MARK, { cacheName: name })).json();
    return { name, hash: new Map(files.map(([path, hash]) => [ROOT + path, hash])) };
  } catch { return null; }
}
const readChoice = async (name) => (await caches.has(name)) ? (await caches.match(SERVE, { cacheName: name }))?.text() : undefined;
const choose = async (name) => (await caches.open(NAME)).put(SERVE, new Response(name));
// 새 저장본을 확인했고 그 결정까지 저장된 뒤에만 이전 저장본을 지운다. 더 새로운 버전을 받는 중이면 정리는 그 버전에 맡긴다
async function commit() {
  await choose(NAME);
  if (self.registration.installing || self.registration.waiting) return;
  for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== NAME) await caches.delete(key).catch(() => {});
}
async function previous() {
  const usable = [];
  for (const key of await caches.keys()) {
    if (!key.startsWith(PREFIX) || key === NAME) continue;
    const version = await readVersion(key);
    if (!version) continue;
    const s = await inspect(version, true);
    if (!s.missing && !s.damaged) usable.push([version, await readChoice(key) === key]);
  }
  return (usable.find(([, used]) => used) ?? usable[0])?.[0]; // 받기만 한 버전보다 실제로 쓰던 버전을 먼저
}
async function settle() {
  if (await caches.has(NAME)) {
    let whole = false;
    try { await fill({ local: true }); whole = true; } catch { /* 아래에서 이전 버전을 찾는다 */ }
    if (whole) { await commit().catch(() => {}); return OWN; }
  }
  const old = await previous();
  if (old) { await choose(old.name).catch(() => {}); return old; }
  return await caches.has(NAME) ? OWN : null; // 온전한 버전이 없음: 자기 저장본에서 빠진 것만 같은 지문으로 메운다. null 이면 보통 웹사이트처럼 동작
}
async function recall() {
  const name = await readChoice(NAME);
  if (name === NAME) return OWN;
  return name ? readVersion(name) : null;
}
const decide = (work) => {
  settled = null;
  serving = work().then((v) => { settled = v; if (!v) serving = null; return v; }, (error) => { serving = null; throw error; });
  return serving;
};
const current = () => serving ?? decide(async () => await recall() ?? await settle());
// 이전 버전으로 실행 중인지(아직 활성화 전이면 자기 저장본 기준)
const using = async () => await serving ?? await recall() ?? OWN;
async function report(deep) {
  const version = await using(), s = await inspect(version, deep);
  if (version.name === NAME) return s;
  const own = await inspect(OWN, true);
  return { ...s, pending: true, ready: !own.missing && !own.damaged }; // ready: 새 버전을 다시 받아 적용할 수 있음
}
const openGames = async () => (await pages()).filter((c) => !isHome(c)).length;
// 새 버전을 받을 자리가 있는지 먼저 본다. 모자랄 때마다 받았다 지우기를 되풀이하지 않게 한다. 알 수 없으면 그대로 진행
async function roomFor() {
  const room = await self.navigator?.storage?.estimate?.().catch(() => null);
  return !room?.quota || room.quota - room.usage > BYTES * 1.05;
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const whole = !!await readVersion(NAME);
  try {
    // 업데이트는 경기 화면이 열려 있으면 내려받지 않는다 (다음에 앱 홈을 열 때 다시 시도)
    if (self.registration.active && (await pages()).some(isRace)) throw Error('deferred');
    if (self.registration.active && !await caches.has(NAME) && !await roomFor()) throw Object.assign(Error('space'), { name: 'QuotaExceededError' });
    await fill({ clean: true });
  } catch (error) {
    const reason = reasonOf(error);
    if (reason === 'space' && !whole) await caches.delete(NAME); // 공간이 모자라면 부분 저장본을 남기지 않는다. 끊김이면 이어받게 남긴다. 전에 다 받은 저장본은 지금 쓰는 중일 수 있어 지우지 않는다
    await tellHomes({ type: 'failed', reason, update: !!self.registration.active });
    throw error;
  }
})()));

// 저절로는 모든 창이 닫힌 뒤에만 이 단계에 온다. 열린 화면을 새 버전으로 끌어오지 않으려고 clients.claim() 을 쓰지 않는다
// 받은 뒤에 저장본이 유실·손상됐을 수 있으므로 여기서 다시 확인하고, 온전하지 않으면 이전 버전을 계속 제공한다 (수동·자동 공통)
self.addEventListener('activate', (e) => e.waitUntil(decide(settle)));

self.addEventListener('message', (e) => e.waitUntil((async () => {
  const reply = (data) => (e.ports[0] ?? e.source)?.postMessage({ agp: true, revision: REVISION, ...data });
  const type = e.data?.agp;
  if (type === 'status' || type === 'verify') return reply(await report(type === 'verify'));
  if (type === 'repair') {
    // 이 워커가 아직 대기 중이거나 이전 버전으로 실행 중이면 새 버전을 다시 받는 것이므로 업데이트와 같은 규칙
    const update = !!self.registration.waiting || (await using()).name !== NAME;
    try {
      if (update && (await pages()).some(isRace)) throw Error('deferred');
      await fill(); return reply(await report(false));
    } catch (error) { return reply({ type: 'failed', reason: reasonOf(error), update }); }
  }
  // 게임 화면이 하나라도 열려 있으면 버전 전환과 저장본 삭제를 하지 않는다
  if (!['activate', 'promote', 'remove'].includes(type)) return;
  // auto: 앱을 새로 열 때 저절로 적용하는 경우. 다른 앱 홈까지 포함해 다른 창이 하나라도 있으면 미루고, 시작이 늦어지지 않게 네트워크는 쓰지 않는다
  const auto = !!e.data.auto;
  const others = async () => auto ? (await pages()).filter((c) => c.id !== e.source?.id).length : openGames();
  let open = await others();
  if (open) return reply({ type: 'busy', open });
  if (type === 'remove') {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX)) await caches.delete(key);
    serving = settled = null;
    return reply({ type: 'removed' });
  }
  // 적용 직전에 모든 파일을 다시 확인하고, 문제 있는 파일은 다시 받는다. 안 되면 전환하지 않는다
  try { await fill({ local: auto }); } catch (error) { return reply({ type: 'failed', reason: reasonOf(error), update: true }); }
  open = await others();
  if (open) return reply({ type: 'busy', open });
  if (type === 'activate') { reply({ type: 'activating' }); return self.skipWaiting(); } // 대기 중인 워커
  // 이미 활성화됐지만 이전 버전을 제공하던 워커: 전환하는 동안 새로 여는 화면은 기다렸다가 한 버전만 받는다
  const before = await using();
  let full = false;
  await decide(async () => {
    if (await others()) return before;
    try { await commit(); } catch { full = true; return before; }
    return OWN;
  });
  if (full) return reply({ type: 'failed', reason: 'space', update: true });
  if (settled !== OWN) return reply({ type: 'busy', open: await others() || 1 });
  reply({ type: 'switched' });
  await tellHomes({ type: 'switched' });
})()));

const blocked = () => new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Augment GP</title>' +
  '<body style="font:16px system-ui;background:#0c131a;color:#f5fafc;padding:12vh 8vw;line-height:1.7"><h1 style="font-size:22px">저장된 게임 파일이 빠졌습니다</h1>' +
  '<p>시즌·차고·커리어 기록은 그대로입니다. 앱 홈에서 오프라인 저장을 다시 눌러 주세요.</p><p><a style="color:#5ef5ec" href="' + HOME + '">앱 홈으로</a></p></body></html>',
  { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });

// 멀티플레이는 저장하지 않는다. 인터넷이 없을 때 열면 브라우저 오류 대신 이유와 돌아갈 길을 보여 준다.
const needsNet = () => new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Augment GP</title>' +
  '<body style="font:16px system-ui;background:#0c131a;color:#f5fafc;padding:12vh 8vw;line-height:1.7"><h1 style="font-size:22px">멀티플레이는 인터넷이 필요해요</h1>' +
  '<p>연결한 뒤 다시 열어 주세요. 오프라인 저장을 해 두었다면 싱글플레이는 그대로 할 수 있어요.</p><p><a style="color:#5ef5ec;display:inline-block;padding:10px 0" href="' + HOME + '">메인 메뉴로</a></p></body></html>',
  { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
const direct = (request, url) => request.mode === 'navigate' && url.startsWith(ROOT + 'online') ? fetch(request).catch(needsNet) : fetch(request);

async function serve(e, url) {
  const request = e.request;
  let version = await current().catch(() => null);
  if (version && !await caches.has(version.name)) { serving = null; version = await current().catch(() => null); }
  if (!version || !version.hash.has(url)) return direct(request, url); // 저장본을 지운 뒤이거나 제공 중인 버전에 없는 파일
  if (request.mode !== 'navigate' && e.clientId) {
    // 저장 목록에 없는 화면(온라인 대전 등)은 화면과 부품 모두 서버의 같은 버전을 쓴다
    const page = await self.clients.get(e.clientId);
    if (page && !version.hash.has(bare(page.url))) return fetch(request);
  }
  const hit = await caches.match(url, { cacheName: version.name, ignoreVary: true });
  if (hit) return hit;
  try {
    const response = await fromServer(url, version.hash.get(url)); // 같은 버전일 때만 메운다
    const copy = response.clone();
    e.waitUntil(caches.open(version.name).then((c) => c.put(url, copy)).catch(() => {}));
    return response;
  } catch {
    if (SHELL.has(url)) return fetch(request); // 앱 홈은 복구 버튼을 눌러야 하므로 항상 열리게 한다
    return request.mode === 'navigate' ? blocked() : Response.error(); // 다른 버전 파일을 섞지 않는다
  }
}
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.headers.has('range') || !r.url.startsWith(ROOT)) return;
  const url = bare(r.url);
  // 아직 버전을 정하기 전이면 이전 버전에만 있는 파일일 수 있어 정한 뒤에 판단한다
  if (settled ? settled.hash.has(url) : HASH.has(url) || serving || self.registration.active) e.respondWith(serve(e, url));
});
