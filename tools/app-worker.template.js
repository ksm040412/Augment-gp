// ── 아래부터는 tools/app-worker.template.js 원본이다. ag-worker.js 를 직접 고치지 말고 `npm run app:pack` 을 실행한다. ──
// 규칙: ① 저장은 사용자가 앱 홈에서 누를 때만 시작한다 ② 새 버전은 전부 받은 뒤에만 준비되고, 실패하면 이전 버전을 그대로 쓴다
//      ③ 한 화면은 한 버전의 파일만 쓴다 ④ 시즌·차고·커리어·아카데미·설정(localStorage)은 읽지도 지우지도 않는다
const ROOT = self.registration.scope;
const PREFIX = 'agp-pwa:' + ROOT + ':';
const NAME = PREFIX + REVISION;
const MARK = ROOT + '.agp-complete'; // 끝까지 받은 저장본 표시 (중단된 저장본과 구분)
const HASH = new Map(FILES.map(([path, hash]) => [ROOT + path, hash]));
const HOME = ROOT + 'app.html';
const SHELL = new Set(['app.html', 'js/ui/app-home.js', 'css/app-home.css'].map((p) => ROOT + p));
const TOTAL = HASH.size;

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
async function fromServer(url) {
  for (let tries = 0; ; tries++) {
    let response;
    try { response = await fetch(url, { cache: 'no-store', integrity: HASH.get(url), redirect: 'error' }); }
    catch (error) { if (tries >= 2) throw error; await wait(400 * 3 ** tries); continue; }
    if (!response.ok) throw Error(response.status >= 500 ? 'network' : 'missing');
    return response;
  }
}
// name 저장본을 채운다. 이미 맞는 파일은 두고, 이전 버전과 내용이 같은 파일은 내려받지 않고 옮긴다
async function fill(clean) {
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
          await cache.put(url, response ?? await fromServer(url));
        }
        if (++done % 10 === 0 || done === TOTAL) await tellHomes({ type: 'progress', done, total: TOTAL });
      } catch (error) { failure ??= error; }
    }
  };
  await Promise.all(Array.from({ length: 5 }, next));
  if (failure) throw failure;
  if ((await inspect(false)).missing) throw Error('missing'); // 받는 동안 저장본이 지워진 경우
  await cache.put(MARK, new Response(REVISION));
}
async function inspect(deep) {
  let missing = 0, damaged = 0;
  const saved = await caches.has(NAME);
  const cache = saved ? await caches.open(NAME) : null;
  for (const [url, hash] of HASH) {
    const hit = await cache?.match(url, { ignoreVary: true });
    if (!hit) missing++;
    else if (deep && await sha(hit) !== hash) damaged++;
  }
  return { type: 'status', saved, missing, damaged, total: TOTAL, bytes: BYTES, deep: !!deep };
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  try {
    // 업데이트는 경기 화면이 열려 있으면 내려받지 않는다 (다음에 앱 홈을 열 때 다시 시도)
    if (self.registration.active && (await pages()).some(isRace)) throw Error('deferred');
    await fill(true);
  } catch (error) {
    const reason = reasonOf(error);
    if (reason === 'space') await caches.delete(NAME); // 공간이 모자라면 부분 저장본을 남기지 않는다. 끊김이면 이어받게 남긴다
    await tellHomes({ type: 'failed', reason, update: !!self.registration.active });
    throw error;
  }
})()));

// 저절로는 모든 창이 닫힌 뒤에만 이 단계에 온다. 열린 화면을 새 버전으로 끌어오지 않으려고 clients.claim() 을 쓰지 않는다
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== NAME) await caches.delete(key);
})()));

self.addEventListener('message', (e) => e.waitUntil((async () => {
  const reply = (data) => (e.ports[0] ?? e.source)?.postMessage({ agp: true, revision: REVISION, ...data });
  const type = e.data?.agp;
  if (type === 'status' || type === 'verify') return reply(await inspect(type === 'verify'));
  if (type === 'repair') {
    try { await fill(); return reply(await inspect(false)); }
    catch (error) { return reply({ type: 'failed', reason: reasonOf(error), update: false }); }
  }
  // 게임 화면이 하나라도 열려 있으면 버전 전환과 저장본 삭제를 하지 않는다
  if (type === 'activate' || type === 'remove') {
    const open = (await pages()).filter((c) => !isHome(c)).length;
    if (open) return reply({ type: 'busy', open });
    if (type === 'activate') { reply({ type: 'activating' }); return self.skipWaiting(); }
    for (const key of await caches.keys()) if (key.startsWith(PREFIX)) await caches.delete(key);
    return reply({ type: 'removed' });
  }
})()));

const blocked = () => new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Augment GP</title>' +
  '<body style="font:16px system-ui;background:#0c131a;color:#f5fafc;padding:12vh 8vw;line-height:1.7"><h1 style="font-size:22px">저장된 게임 파일이 빠졌습니다</h1>' +
  '<p>시즌·차고·커리어 기록은 그대로입니다. 앱 홈에서 오프라인 저장을 다시 눌러 주세요.</p><p><a style="color:#5ef5ec" href="' + HOME + '">앱 홈으로</a></p></body></html>',
  { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });

async function serve(e, url) {
  const request = e.request;
  if (request.mode !== 'navigate' && e.clientId) {
    // 저장 목록에 없는 화면(온라인 대전 등)은 화면과 부품 모두 서버의 같은 버전을 쓴다
    const page = await self.clients.get(e.clientId);
    if (page && !HASH.has(bare(page.url))) return fetch(request);
  }
  const hit = await caches.match(url, { cacheName: NAME, ignoreVary: true });
  if (hit) return hit;
  if (!await caches.has(NAME)) return fetch(request); // 저장본을 지운 뒤: 보통 웹사이트처럼 동작
  try {
    const response = await fromServer(url); // 같은 버전일 때만 메운다
    const copy = response.clone();
    e.waitUntil(caches.open(NAME).then((c) => c.put(url, copy)).catch(() => {}));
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
  if (HASH.has(url)) e.respondWith(serve(e, url));
});
