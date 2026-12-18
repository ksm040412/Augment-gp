// 정적 검사: 외부 주소(CDN) 없음, 상대 경로만 사용, 물리·서버·DRS 코드 없음.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
// vendor/ (Three.js 원본) 는 주석 속 설명 주소(위키백과 등) 때문에 이 글자 검사에서 뺀다. 대신 tests/stage3d-0.test.mjs 가
// 파일 고정값(sha256)을, tests/view3d.check.mjs 가 실제 외부 요청 0건을 검사한다 (3D-0, 2026-12-14).
const shipped = ['index.html', ...walk(join(ROOT, 'js')).map((p) => p.slice(ROOT.length)), ...walk(join(ROOT, 'css')).map((p) => p.slice(ROOT.length))];
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

test('배포 파일에 외부 주소(http://, https://, //cdn)가 없다', () => {
  for (const f of shipped) {
    // SVG namespace is an identifier for createElementNS, not a downloaded resource.
    const source = /^(js\/ui\/race-minimap|js\/ui\/race-augment-selection)\.js$/.test(f)
      ? read(f).replace(/const SVG\s*=\s*'http:\/\/www\.w3\.org\/2000\/svg';/, '') : read(f);
    assert.doesNotMatch(source, /https?:\/\/|["'(]\/\/[a-z]/i, f);
  }
});

test('모든 경로가 상대 경로다 (하위 경로 배포 대비)', () => {
  for (const f of shipped) {
    const s = read(f);
    assert.doesNotMatch(s, /(?:src|href)\s*=\s*["']\//, `${f}: 절대 경로 src/href`);
    assert.doesNotMatch(s, /from\s+["']\//, `${f}: 절대 경로 import`);
    assert.doesNotMatch(s, /url\(\s*["']?\//, `${f}: 절대 경로 url()`);
  }
});

test('범위: 서버 연결·저장·DRS 코드 없음, fetch 는 저장소 안의 상대 경로만', () => {
  for (const f of shipped) {
    const s = read(f);
    assert.doesNotMatch(s, /WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB/, f);
    // 기존 로컬 JSON과 라이브 선택의 승인 공용 스타일 단 한 곳만 허용.
    for (const m of s.matchAll(/fetch\(\s*([^,)]+)/g)) {
      if (f === 'js/ui/race-augment-selection.js' && m[1] === 'cssUrl') {
        assert.match(s, /const cssUrl=new URL\('\.\.\/\.\.\/trial-ui\/style\.css',import\.meta\.url\);/);
      } else assert.match(m[1], /^['"]\.\/data\/[\w.-]+\.json['"]$/, `${f}: ${m[1]}`);
    }
    assert.doesNotMatch(s, /\bDRS\b|['"]Space['"]\s*:/, f);
  }
});

// --- 문제 5: favicon 404
test('index.html 에 빈 favicon(또는 상대 경로 로컬 아이콘)이 지정돼 있다', () => {
  const m = read('index.html').match(/<link[^>]+rel="icon"[^>]+href="([^"]+)"/);
  assert.ok(m, 'favicon link 없음');
  assert.ok(m[1] === 'data:,' || m[1].startsWith('./'), m[1]);
});

test('1-1 범위: AI·증강 코드가 아직 없다', () => {
  for (const f of shipped) {
    if (!f.startsWith('js/')) continue;
    assert.doesNotMatch(read(f), /augments\.json|createAI|aiDriver/, f);
  }
});

test('data/tracks.json: 하버 링이 있고 단위는 m', () => {
  const d = JSON.parse(read('data/tracks.json'));
  assert.equal(d.unit, 'm');
  assert.ok(d.tracks['harbor-ring'].controlPoints.length >= 10);
});
