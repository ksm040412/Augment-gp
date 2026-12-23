// 앱(오프라인 저장)에 넣을 파일 목록을 실제 실행 코드에서 산출한다. 손으로 적은 파일 목록은 없다.
// 싱글플레이 진입 화면에서 시작해 HTML·CSS·JS 가 가리키는 저장소 안 파일을 끝까지 따라간다.
// 이름을 조립하는 주소('art/…/'+id+'.svg', `…${id}.webp`)는 그 폴더에서 모양이 맞는 파일을 모두 넣는다(넉넉한 쪽).
// 온라인 화면·서버 코드, 문서·검사·개발 도구는 따라가지 않는다. 실제 요청과의 대조는 tests/app-offline.check.mjs.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const ENTRIES = ['app.html', 'index.html', 'season.html', 'ag07.html', 'academy.html', 'garage.html', 'career.html'];
// 앱에 절대 넣지 않는 경로: 온라인(항상 서버와 같은 새 파일이어야 함), 서비스 워커 자신, 개발용 파일
export const isExcluded = (p) => /^online|^js\/online\/|^css\/online/.test(p) || p === 'ag-worker.js' || /^(?:gpu-test(?:-frame)?\.html|css\/gpu-test\.css|js\/gpu-test\/)/.test(p) ||
  /^(docs|tests|tools|\.git|\.github|node_modules)(\/|$)/.test(p) || /\.(md|mjs|cjs|py|txt)$/.test(p) || p === 'package.json';

const TEXT = new Set(['.html', '.css', '.js', '.webmanifest', '.svg']);
const FILE = /\.(html|css|js|json|webmanifest|svg|png|jpe?g|webp|glb|bin|ttf|woff2?|wasm|mp3|ogg|wav)$/i;
const HOLE = '\u0000';

function stripComments(code) {
  // 문자열·템플릿 안의 // 는 남기고 주석만 지운다 (주석 속 옛 파일 이름을 따라가지 않게)
  return code.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|(^|[^:\\/])\/\/[^\n]*/g, (m, str, pre) => str ?? pre ?? '');
}
// 코드 속 문자열 → 주소 후보. 'a'+id+'b' 와 `a${id}b` 의 빈칸은 HOLE 로 둔다
function jsStrings(source) {
  const code = stripComments(source), out = new Set();
  const lit = String.raw`(?:"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|` + '`(?:\\\\.|[^`\\\\])*`)';
  const chain = new RegExp(`${lit}(?:\\s*\\+\\s*(?:${lit}|[\\w$.\\[\\]]+(?:\\([^()]*\\))*(?:\\.[\\w$]+\\([^()]*\\))*))*`, 'g');
  for (const [text] of code.matchAll(chain)) {
    const parts = [];
    let rest = text;
    while (rest) {
      const s = rest.match(new RegExp(`^${lit}`))?.[0];
      if (s) { parts.push(s.slice(1, -1).replace(/\$\{[^}]*\}/g, HOLE)); rest = rest.slice(s.length); }
      else { const v = rest.match(/^\s*\+\s*/)?.[0]; if (v) { rest = rest.slice(v.length); continue; }
        const x = rest.match(/^[^+'"`]+/)?.[0]; if (!x) break; parts.push(HOLE); rest = rest.slice(x.length); }
    }
    out.add(parts.join(''));
    for (const [one] of text.matchAll(new RegExp(lit, 'g'))) out.add(one.slice(1, -1).replace(/\$\{[^}]*\}/g, HOLE));
  }
  return out;
}
const clean = (u) => u.split(/[?#]/)[0];

export function collectAppFiles(root = ROOT) {
  const has = (p) => p && !p.startsWith('..') && existsSync(join(root, p)) && statSync(join(root, p)).isFile();
  const seen = new Set(), queue = [];
  const add = (p) => { p = posix.normalize(p); if (!isExcluded(p) && has(p) && !seen.has(p)) { seen.add(p); queue.push(p); return true; } return seen.has(p); };
  const expand = (pattern) => {
    const p = posix.normalize(pattern), dir = posix.dirname(p);
    if (dir.includes(HOLE)) { // 폴더 이름도 조립: 위 폴더부터 맞춘다
      const segs = p.split('/'), walk = (base, i) => {
        if (i === segs.length) return void add(base);
        if (existsSync(join(root, base)) && !statSync(join(root, base)).isDirectory()) return;
        if (!segs[i].includes(HOLE)) return walk(posix.join(base, segs[i]), i + 1);
        if (!existsSync(join(root, base))) return;
        // 통째로 조립한 폴더 칸은 'ag06/icons' 처럼 여러 단계일 수 있다
        const re = shape(segs[i]), deep = segs[i] === HOLE;
        for (const n of readdirSync(join(root, base))) if (re.test(n)) {
          const next = posix.join(base, n);
          if (deep && i < segs.length - 1 && statSync(join(root, next)).isDirectory()) walk(next, i);
          walk(next, i + 1);
        }
      };
      return walk('', 0);
    }
    const full = join(root, dir);
    if (!existsSync(full) || dir === '.') return;
    const re = shape(posix.basename(p));
    for (const n of readdirSync(full)) if (re.test(n)) add(posix.join(dir, n));
  };
  const shape = (s) => new RegExp('^' + s.split(HOLE).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+') + '$');
  const refer = (from, raw, bases) => {
    const u = clean(raw);
    if (!u || /^(data:|blob:|https?:|\/\/|#|mailto:)/.test(u) || !FILE.test(u)) return;
    for (const b of bases) { const p = posix.join(b, u); if (p.includes(HOLE)) expand(p); else add(p); }
  };
  for (const e of ENTRIES) if (!add(e)) throw new Error('앱 진입 파일 없음: ' + e);
  while (queue.length) {
    const f = queue.shift(), ext = extname(f), here = posix.dirname(f);
    if (!TEXT.has(ext)) continue;
    const s = readFileSync(join(root, f), 'utf8');
    if (ext === '.css' || ext === '.html' || ext === '.svg') for (const m of s.matchAll(/url\(\s*["']?([^"')]+)|@import\s+["']([^"']+)/g)) refer(f, m[1] ?? m[2], [here]);
    if (ext === '.html' || ext === '.svg') for (const m of s.matchAll(/(?:src|href|srcset)\s*=\s*["']([^"']+)/g)) refer(f, m[1], [here]);
    if (ext === '.webmanifest') { const j = JSON.parse(s); for (const x of [j.start_url, ...(j.icons ?? []).map((i) => i.src)]) refer(f, x, [here]); }
    if (ext === '.js' || ext === '.html') {
      const code = ext === '.js' ? s : [...s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
      const strings = jsStrings(code), dirs = new Set([here, '.']);
      // new URL('…/폴더/', import.meta.url) 로 정한 폴더 + 파일 이름만 적은 경우
      for (const t of strings) if (/^\.\.?\/.*\/$/.test(t)) for (const d of [here]) if (!t.includes(HOLE)) dirs.add(posix.join(d, t));
      for (const t of strings) refer(f, t, dirs);
    }
  }
  return [...seen].sort();
}
