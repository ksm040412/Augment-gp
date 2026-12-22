// 오프라인 저장 목록과 서비스 워커(ag-worker.js)를 만든다. 게임 파일을 바꾼 작업은 마지막에 한 번 실행한다.
//   node tools/app-pack.mjs          다시 만들기 (npm run app:pack)
//   node tools/app-pack.mjs --check  지금 파일과 맞는지만 확인 (npm test 도 같은 검사를 한다)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, collectAppFiles } from './app-files.mjs';

const digest = (data) => createHash('sha256').update(data).digest('base64');
const SIZE = /(<span data-app-size>)[^<]*(<\/span>)/;

export function buildApp(root = ROOT) {
  const paths = collectAppFiles(root), read = (p) => readFileSync(join(root, p));
  let home = read('app.html').toString('utf8');
  if (!SIZE.test(home)) throw new Error('app.html 에 data-app-size 칸이 없음');
  const others = paths.filter((p) => p !== 'app.html').reduce((s, p) => s + read(p).length, 0);
  home = home.replace(SIZE, (_, a, b) => a + ((others + Buffer.byteLength(home)) / 1e6).toFixed(1) + ' MB' + b);
  const body = (p) => p === 'app.html' ? Buffer.from(home) : read(p);
  const files = paths.map((p) => [p, 'sha256-' + digest(body(p))]);
  const bytes = paths.reduce((s, p) => s + body(p).length, 0);
  const code = 'const BYTES = ' + bytes + ';\nconst FILES = [\n' + files.map((f) => JSON.stringify(f)).join(',\n') + '\n];\n' +
    readFileSync(join(root, 'tools/app-worker.template.js'), 'utf8');
  const revision = createHash('sha256').update(code).digest('hex').slice(0, 16);
  return { paths, bytes, revision, home, worker: '// 자동 생성 파일. 고치지 말고 `npm run app:pack` 으로 다시 만든다.\nconst REVISION = ' + JSON.stringify(revision) + ';\n' + code };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = buildApp(), at = (p) => join(ROOT, p);
  const same = (p, text) => { try { return readFileSync(at(p), 'utf8') === text; } catch { return false; } };
  if (process.argv.includes('--check')) {
    const ok = same('app.html', app.home) && same('ag-worker.js', app.worker);
    console.log(ok ? '오프라인 저장 목록 최신 ' + app.revision : '오프라인 저장 목록이 오래됨 → npm run app:pack');
    process.exitCode = ok ? 0 : 1;
  } else {
    writeFileSync(at('app.html'), app.home); writeFileSync(at('ag-worker.js'), app.worker);
    console.log(app.paths.length + '개 파일, ' + app.bytes + '바이트, 버전 ' + app.revision);
  }
}
