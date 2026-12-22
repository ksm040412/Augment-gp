// 검사 전용: 저장소의 배포 파일을 임시 폴더에 복사해 '두 버전'을 만들고, 끊김·누락·변조를 흉내 내는 서버로 연다.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { ROOT, collectAppFiles } from '../../tools/app-files.mjs';
import { buildApp } from '../../tools/app-pack.mjs';

export const BASE = '/Augment-gp/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };

export function makeVersion(edits = {}) {
  const root = mkdtempSync(join(tmpdir(), 'agp-app-'));
  for (const p of [...collectAppFiles(), 'online-o1.html', 'js/online', 'css/online-o1.css', 'tools/app-worker.template.js']) {
    mkdirSync(dirname(join(root, p)), { recursive: true }); cpSync(join(ROOT, p), join(root, p), { recursive: true });
  }
  for (const [p, edit] of Object.entries(edits)) writeFileSync(join(root, p), edit(readFileSync(join(root, p), 'utf8')));
  const app = buildApp(root);
  writeFileSync(join(root, 'app.html'), app.home); writeFileSync(join(root, 'ag-worker.js'), app.worker);
  return { root, ...app, remove: () => rmSync(root, { recursive: true, force: true }) };
}
// 실제로 배포됐던 커밋을 그대로 꺼낸다. 그 커밋에 있던 ag-worker.js 를 다시 만들지 않고 쓴다
export function deployedVersion(commit) {
  const root = mkdtempSync(join(tmpdir(), 'agp-old-'));
  try { execFileSync('tar', ['x', '-C', root], { input: execFileSync('git', ['-C', ROOT, 'archive', commit, '--', '.', ':!docs', ':!tests', ':!tools'], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }) }); }
  catch (e) { rmSync(root, { recursive: true, force: true }); throw new Error('이전 배포 커밋 ' + commit + ' 을 꺼낼 수 없음 (얕은 복제면 git fetch 필요): ' + e.message); }
  const revision = readFileSync(join(root, 'ag-worker.js'), 'utf8').match(/REVISION = "(\w+)"/)[1];
  return { root, revision, remove: () => rmSync(root, { recursive: true, force: true }) };
}
export async function openSite(version) {
  const site = { version, down: false, workerOf: null, missing: new Set(), broken: new Set(), hang: new Set(), delay: 0, downAfter: Infinity, log: [], served: 0 };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // downAfter: 새 서비스 워커 파일은 받았지만 게임 파일을 받다가 끊긴 상황
    if (!path.endsWith('/ag-worker.js') && site.served >= site.downAfter) site.down = true;
    if (site.down) return req.socket.destroy();
    if (!path.startsWith(BASE)) return res.writeHead(404).end();
    const rel = path.slice(BASE.length) || 'index.html', file = join((rel === 'ag-worker.js' && site.workerOf || site.version).root, rel);
    site.log.push({ rel, referer: req.headers.referer ?? '' });
    if (site.missing.has(rel) || !existsSync(file)) return res.writeHead(404).end('not found');
    if (rel !== 'ag-worker.js') site.served++;
    if (site.hang.has(rel)) return; // 응답이 끝나지 않는 느린 연결
    const body = readFileSync(file);
    // GitHub Pages 와 비슷하게 짧은 HTTP 캐시와 Vary 를 준다
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', vary: 'Accept-Encoding' });
    setTimeout(() => res.end(site.broken.has(rel) ? Buffer.concat([body, Buffer.from('\n')]) : body), rel === 'ag-worker.js' ? 0 : site.delay);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site.url = 'http://127.0.0.1:' + server.address().port + BASE;
  site.reset = () => { site.log.length = 0; site.served = 0; site.downAfter = Infinity; site.down = false; site.missing.clear(); site.hang.clear(); site.delay = 0; site.broken.clear(); };
  site.stop = () => { site.down = true; server.closeAllConnections(); };
  site.close = () => { server.close(); server.closeAllConnections(); };
  return site;
}
export const browserArgs = { args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'], executablePath: process.env.AGP_CHROMIUM || undefined };
export const status = (page, re, timeout = 40000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('#status').textContent), re.source, { timeout })
  .catch(async (e) => { throw new Error('기대 ' + re + ' / 화면: ' + await page.locator('#status').innerText() + ' / ' + e.message.split('\n')[0]); });
