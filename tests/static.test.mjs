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
const shipped = ['index.html', 'app.html', 'ag07.html', 'season.html', 'career.html', 'garage.html', 'online-o1.html', 'online-test.html', ...walk(join(ROOT, 'js')).map((p) => p.slice(ROOT.length)), ...walk(join(ROOT, 'css')).map((p) => p.slice(ROOT.length))];
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const o1Only=f=>['online-o1.html','online-test.html','css/online-o1.css','css/online-test.css'].includes(f)||f.startsWith('js/online/');

test('배포 파일에 외부 주소(http://, https://, //cdn)가 없다', () => {
  for (const f of shipped) {
    // SVG namespace is an identifier for createElementNS, not a downloaded resource.
    let source = read(f);
    if (/^js\/ui\/(race-minimap|race-augment-selection|ag06-menu|ag07-selector|ag07-damage-hud|championship|career-page|garage)\.js$/.test(f)) {
      source = source.replace(/const (?:SVG|NS)\s*=\s*'http:\/\/www\.w3\.org\/2000\/svg';/, '');
    }
    if (f === 'js/ui/patch-notes-view.js') {
      // Exact local SVG namespace declaration only; every other URL remains forbidden.
      source = source.replace("const ns = 'http://www.w3.org/2000/svg';", '');
    }
    // 우리 온라인 서버 주소 하나만, 설정 파일의 한 줄에서만 (사용자 결정 2026-12-25). 다른 주소·다른 파일은 그대로 막는다.
    if (f === 'js/online/o1-server.js') source = source.replace(/^export const ONLINE_SERVER='https:\/\/augment-gp-online\.[a-z0-9-]+\.workers\.dev';$/m, '');
    if (f === 'js/online/o1-view.js') source = source.replace("createElementNS('http://www.w3.org/2000/svg',", "createElementNS('svg-namespace',");
    if (f === 'css/ag06-hud.css' || f === 'css/ag07-race.css') {
      // The only CSS exception is an xmlns inside a locally embedded SVG.
      source = source.replace(/url\("data:image\/svg\+xml,[^"]+"\)/g,
        (uri) => uri.replace("xmlns='http://www.w3.org/2000/svg'", ''));
    }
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

// Opt-in mesh fetches are fixed, vendored binary/JSON pairs. Validate the
// approved local base, exact call shape, and file names without disabling
// the ordinary external-address and absolute-path checks on these modules.
const artFetch = {
  'ag03-landscape': { dir: 'ag03', args: ['url(name'], getter: 'get',
    base: "new URL('../../../art/ag03/'+name,import.meta.url)",
    files: ['map-scenery.json', 'map-scenery.bin'] },
  'ag03-vehicles': { dir: 'ag03', args: ['new URL(name'], getter: 'asset',
    base: "new URL('../../../art/ag03/', import.meta.url)",
    files: ['car-colors.json', 'car-positions.bin'] },
  'ag04-vehicles': { dir: 'ag04', args: ['new URL(name'], getter: 'readAsset',
    base: "new URL('../../../art/ag04/', import.meta.url)",
    files: ['car-model.json', 'car-geometry.bin'] },
  'ag04-cockpit': { dir: 'ag04', args: ["new URL('ag04-cockpit.json'", "new URL('ag04-cockpit.bin'"],
    base: "new URL('../../../art/ag04/',import.meta.url)",
    files: ['ag04-cockpit.json', 'ag04-cockpit.bin'] },
  'ag05-cockpit': { dir: 'ag05',
    args: ["new URL('ag06-gloves.bin'", "new URL('ag05-cockpit.json'", "new URL('ag05-cockpit.bin'"],
    base: "new URL('../../../art/ag05/',import.meta.url)",
    files: ['ag05-cockpit.json', 'ag05-cockpit.bin'],
    extra: { base: "const GLOVE_DIR=new URL('../../../art/ag06/',import.meta.url);",
      call: "fetch(new URL('ag06-gloves.bin',GLOVE_DIR),{signal:abort.signal})",
      path: 'art/ag06/ag06-gloves.bin' } },
  'ag07-cockpit': { dir: 'ag07', args: ["new URL('ag07-cockpit.json'", "new URL('ag07-cockpit.bin'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['ag07-cockpit.json', 'ag07-cockpit.bin', 'race-cockpit.json', 'race-cockpit.bin'] },
  'ag07-lumen-district': { dir: 'ag07', args: ["new URL('lumen-district.json'", "new URL('lumen-district.bin'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['lumen-district.json', 'lumen-district.bin'] },
  'ag07-harbor-ring': { dir: 'ag07', args: ["new URL('harbor-ring-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['harbor-ring-models.glb'] },
  'ag07-ridge-park': { dir: 'ag07', args: ["new URL('ridge-park-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['ridge-park-models.glb'] },
  'ag07-aero-field-show': { dir: 'ag07', args: ["new URL('aero-field-show.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['aero-field-show.glb'] },
  'ag07-copper-works': { dir: 'ag07', args: ["new URL('copper-works-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['copper-works-models.glb'] },
  'ag07-crescent-bay': { dir: 'ag07', args: ["new URL('crescent-bay-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['crescent-bay-models.glb'] },
  'ag07-meridian-gp': { dir: 'ag07', args: ["new URL('meridian-gp-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['meridian-gp-models.glb'] },
  'ag07-lumen-city': { dir: 'ag07', args: ["new URL('lumen-city-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['lumen-city-models.glb'] },
  'ag07-red-quarry': { dir: 'ag07', args: ["new URL('red-quarry-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['red-quarry-models.glb'] },
  'ag07-salt-run': { dir: 'ag07', args: ["new URL('salt-run-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['salt-run-models.glb'] },
  'ag07-glass-gate': { dir: 'ag07', args: ["new URL('glass-gate-models.glb'"],
    base: "new URL('../../../art/ag07/',import.meta.url)",
    files: ['glass-gate-models.glb'] },
};

test('범위: 서버 연결·DRS 없음, 저장은 AG07 설정과 시즌·커리어·아카데미 키만, fetch 는 저장소 안의 상대 경로만', () => {
  for (const f of shipped) {
    if(o1Only(f))continue;
    const s = read(f);
    assert.doesNotMatch(s, /WebSocket|XMLHttpRequest|indexedDB/, f);
    if(!['js/ui/championship-storage.js','js/ui/championship-checkpoint.js','js/ui/academy-storage.js','app.html'].includes(f)) assert.doesNotMatch(s,/sessionStorage/,f);
    if(f==='app.html'){ // 앱 홈 표시·첫 연출: 이 창에서만 남는 표시 세 개뿐, 기록 저장소는 쓰지 않는다
      const uses=[...s.matchAll(/sessionStorage\.(\w+)\(([^,)]+)/g)].map((m)=>m[1]+' '+m[2]);
      assert.deepEqual(uses,["setItem 'augment-gp.app.home'","getItem 'augment-gp.app.launch'","setItem 'augment-gp.app.launch'","getItem 'augment-gp.app.intro'","setItem 'augment-gp.app.intro'"],f);
      assert.equal([...s.matchAll(/sessionStorage/g)].length,uses.length,f);
    }
    if(f==='js/ui/championship-storage.js'){
      assert.match(s,/CHAMPIONSHIP_KEY\s*=\s*['"]augment-gp\.championship\.v1['"]/,f);
      assert.doesNotMatch(s,/\.(?:clear|removeItem)\(/,f);
      for(const m of s.matchAll(/\.(?:getItem|setItem)\(\s*([^,)]+)/g))
        assert.equal(m[1].trim(),'CHAMPIONSHIP_KEY',f);
    }else if(f==='js/ui/championship-checkpoint.js'){
      assert.match(s,/CHECKPOINT_KEY_PREFIX='augment-gp\.championship\.checkpoint\.v1\.'/);
      assert.match(s,/CHECKPOINT_KEY_PREFIX\+encodeURIComponent\(b\.branch\)\+'\.'\+b\.round/);
      assert.doesNotMatch(s,/\.clear\(/,f);
      for(const m of s.matchAll(/\.(?:getItem|setItem|removeItem)\(\s*([^,)]+)/g))assert.equal(m[1].trim(),'key',f);
    }else if(f==='js/ui/career-storage.js'){
      assert.match(s,/CAREER_KEY\s*=\s*['"]augment-gp\.career\.v1['"]/);
      assert.match(s,/p\.key\+['"]\.reset-fence['"]/);
      assert.match(s,/PREVIEW_CAREER_KEY\s*=\s*['"]augment-gp\.preview\.career\.v1['"]/);
      assert.doesNotMatch(s,/\.(?:clear|removeItem)\(/,f);
      for(const m of s.matchAll(/\.(?:getItem|setItem)\(\s*([^,)]+)/g))assert.ok(['p.key','key'].includes(m[1].trim()),f);
    }else if(f==='js/ui/academy-storage.js'){
      assert.match(s,/const PREFIX = 'agp:academy:v1:'/);
      assert.match(s,/createAcademyStore\(getStore\('localStorage'\),getStore\('sessionStorage'\),cache\)/);
      assert.doesNotMatch(s,/\.(?:clear|removeItem)\(/,f);
      for(const m of s.matchAll(/\.(?:getItem|setItem)\(\s*([^,)]+)/g))
        assert.equal(m[1].replace(/\s/g,''),'PREFIX+k',f);
      assert.doesNotMatch(s,/^\s*import\s/m,f);
    }else if(f==='js/ui/ag07-preferences.js'){
      assert.equal([...s.matchAll(/localStorage/g)].length,1,f);
      assert.match(s,/return globalThis\.localStorage/,f);
      assert.match(s,/AG07_PREFS_KEY='augment-gp\.ag07-controls\.v1'/,f);
      assert.equal([...s.matchAll(/\.(?:getItem|setItem)\(/g)].length,2,f);
      assert.match(s,/\.getItem\(AG07_PREFS_KEY\)/,f);
      assert.match(s,/\.setItem\(AG07_PREFS_KEY,/,f);
      assert.doesNotMatch(s,/\.(?:clear|removeItem)\(/,f);
    }else if(f==='js/gpu-test/page.js'){ // 독립 실기기 시험에서 사용자 승인한 단일 키만
      assert.match(s,/const STORAGE='augment-gp\.gpu-test\.v1'/,f);
      assert.deepEqual([...s.matchAll(/\.(getItem|setItem)\(\s*([^,)]+)/g)].map(m=>m[1]+' '+m[2]),['setItem STORAGE','getItem STORAGE'],f);
      assert.doesNotMatch(s.replace('localStorage.setItem(STORAGE,','').replace('localStorage.getItem(STORAGE)',''),/localStorage/,f);
      assert.doesNotMatch(s,/\.(?:clear|removeItem)\(/,f);
      assert.equal([...s.matchAll(/fetch\(/g)].length,0,f);
    }else if(f==='js/ui/patch-notes.js'){ // 확인한 패치노트 버전 하나만 적는다. 다른 기록은 있는지 이름만 본다
      assert.match(s,/PATCH_KEY = 'augment-gp\.patch-notes\.v1'/,f);
      // Exactly these three storage accesses are permitted: the version key read/write
      // and names-only enumeration for first-visit detection. No other storage alias,
      // indexed access, value enumeration, deletion or game-record read is allowed.
      assert.deepEqual([...s.matchAll(/\.(getItem|setItem)\(\s*([^,)]+)/g)].map(m=>m[1]+' '+m[2]),['getItem PATCH_KEY','setItem PATCH_KEY'],f);
      for (const use of ['localStorage.getItem(PATCH_KEY)', 'localStorage.setItem(PATCH_KEY,', 'Object.keys(localStorage)']) assert.ok(s.includes(use),f);
      assert.doesNotMatch(s.replace('localStorage.getItem(PATCH_KEY)','').replace('localStorage.setItem(PATCH_KEY,','').replace('Object.keys(localStorage)',''),/localStorage/,f);
      assert.doesNotMatch(s,/\.(?:clear|removeItem)\(/,f);
    }else assert.doesNotMatch(s,/localStorage/,f);
    const fetchCalls = [...s.matchAll(/fetch\(\s*([^,)]+)/g)];
    const loader = f.match(/^js\/render\/3d\/(ag0[3457]-[a-z-]+)\.js$/)?.[1];
    const optional = loader && artFetch[loader];
    if (loader === 'ag07-race-car') {      // 받는 중인지 지켜보는 함수 하나. 실제로 받는 파일은 차 GLB 와 콕핏 두 개뿐이다
      assert.deepEqual(fetchCalls.map((m) => m[1]), ['url'], f);
      assert.ok(s.includes("const FILE=new URL('../../../art/ag07/race-car.glb',import.meta.url);"), f);
      assert.deepEqual([...s.matchAll(/(?<!groups\.)\bget\(([^)]*)\)/g)].map((m) => m[1]), ['url', 'FILE.href'], f);
      assert.deepEqual([...s.matchAll(/watch\.get\b/g)].length, 2, f);
      const cockpit = read('js/render/3d/ag07-cockpit.js');
      assert.deepEqual([...cockpit.matchAll(/\bget\((?!url\))([^,)]+)/g)].map((m) => m[1]), ["new URL('race-cockpit.json'", "new URL('race-cockpit.bin'"], 'cockpit');
      assert.ok(read('js/render/3d/ag07-pack.js').includes('m.loadRaceCockpitAssets(get)'), 'pack');
      assert.doesNotMatch(s, /\bDRS\b/, f);
      continue;
    }
    if (optional) {
      assert.ok(s.includes(optional.base), f);
      assert.deepEqual(fetchCalls.map((m) => m[1]), optional.args, f);
      if (optional.extra) {
        assert.ok(s.includes(optional.extra.base)&&s.includes(optional.extra.call), f);
        assert.ok(statSync(join(ROOT, optional.extra.path)).size > 0, optional.extra.path);
      }
      if (optional.getter) {
        const calls = [...s.matchAll(new RegExp('(?<![\\w.$])' + optional.getter + '\\(', 'g'))];
        assert.equal(calls.length, optional.files.length + 1, f);
      }
      for (const file of optional.files) {
        assert.ok(s.includes((optional.getter ? optional.getter + '(' : 'new URL(') + "'" + file + "'"), f);
        assert.ok(statSync(join(ROOT, 'art', optional.dir, file)).size > 0, file);
      }
    }
    // 기존 로컬 JSON과 라이브 선택의 승인 공용 스타일 단 한 곳만 허용.
    for (const m of optional ? [] : fetchCalls) {
      if (f === 'js/ui/race-augment-selection.js' && m[1] === 'cssUrl') {
        assert.match(s, /const cssUrl=new URL\('\.\.\/\.\.\/trial-ui\/style\.css',import\.meta\.url\);/);
      } else assert.match(m[1], /^['"]\.\/data\/[\w.-]+\.json['"]$/, `${f}: ${m[1]}`);
    }
    assert.doesNotMatch(s, /\bDRS\b|['"]Space['"]\s*:/, f);
  }
});

test('온라인 서버 주소 자리는 한 줄뿐이고 비어 있거나 우리 서버다',()=>{
  const line=read('js/online/o1-server.js').match(/^export const ONLINE_SERVER='([^']*)';$/m);
  assert.ok(line);assert.match(line[1],/^$|^https:\/\/augment-gp-online\.[a-z0-9-]+\.workers\.dev$/);
  for(const f of shipped)if(f!=='js/online/o1-server.js')assert.doesNotMatch(read(f),/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/,f);
});

test('친구 화면의 새 스타일 이름은 친구 화면에서만 쓴다 (결과표의 친구 줄을 깨뜨린 적이 있다)',()=>{
  const css=read('css/online-o1.css'),at=css.indexOf('/* 친구 화면(멀티플레이 안)');assert.ok(at>0);
  const names=new Set([...css.slice(at).matchAll(/\.(o1-[a-z-]+)/g)].map(m=>m[1]).filter(n=>!n.startsWith('o1-person')));assert.ok(names.size>=10&&names.has('o1-friend-item'));
  for(const n of names){const used=new RegExp('(?<![\\w-])'+n+'(?![\\w-])');assert.doesNotMatch(css.slice(0,at),used,n);
    for(const f of shipped)if(!f.startsWith('css/')&&f!=='js/online/o1-friends.js')assert.doesNotMatch(read(f),used,n+' '+f);}
});

test('멀티플레이는 메인 메뉴의 링크로만 이어지고, 저장은 차고 읽기 한 곳뿐이다',()=>{
  assert.match(read('online-o1.html'), /src="\.\/js\/online\/o1-client\.js"/);
  for(const f of shipped){
    const s=read(f);
    if(o1Only(f)){
      // 온라인에서 저장소를 쓰는 곳은 온라인 번호표를 두는 한 파일, 한 열쇠뿐이다.
      const ids=f==='js/online/o1-id-store.js';
      if(ids){assert.deepEqual([...new Set(s.match(/augment-gp\.[\w.-]+/g))],['augment-gp.online-id.v1']);assert.equal(s.match(/localStorage/g).length,1);}
      assert.doesNotMatch(ids?s.replace('globalThis.localStorage',''):s,/localStorage|sessionStorage|indexedDB|XMLHttpRequest|navigator\.sendBeacon/,f);
      if(!/^js\/online\/o1-session\.js$/.test(f))
        assert.doesNotMatch(s,/new\s+WebSocket\s*\(/,f);
      // 저장 모듈은 화면 파일 한 곳에서 차고를 '읽기'로만 쓴다. 이메일·기록·커리어 저장은 부르지 않는다.
      const saves=[...s.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']*-storage\.js[^']*)'/g)].map(m=>m[1].trim()+' '+m[2]);
      assert.deepEqual(saves,f==='js/online/o1-client.js'?['readGarage ../ui/garage-storage.js?v=helmet4']:[],f);
    }else{
      // 메인 메뉴의 멀티플레이 링크 두 곳만 허용한다. 싱글 파일이 온라인 코드를 불러오는 일은 여전히 없다.
      const menu={'app.html':'href="./online-o1.html"','js/ui/ag08-home.js':"'./online-o1.html'"}[f];
      if(menu)assert.equal(s.split(menu).length,2,f);
      assert.doesNotMatch(menu?s.replace(menu,''):s,/online-(?:o1|test)\.html|from\s+['"][^'"]*\/online\//,f);
    }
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
