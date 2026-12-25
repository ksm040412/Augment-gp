// 3D-0 호환성 시험: 로컬 Three.js 파일과 불러오기 경계 정적 검사 (화면 없이 실행).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, normalize } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const sha256 = (f) => createHash('sha256').update(readFileSync(join(ROOT, f))).digest('hex');

// 공식 npm 배포본 three@0.187.0 (tarball sha512 = npm 저장소 integrity 값과 일치 확인) 에서 그대로 복사한 파일
const PINNED = {
  'vendor/three/three.module.js': '104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341',
  'vendor/three/three.core.js': '613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578',
  'vendor/three/LICENSE': '8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc',
};

// AG07 adds only its validated local GLTF loader and its two helpers.
const AG07_GLTF = {
  'vendor/three/loaders/GLTFLoader.js': '9c3b6b27784dcf1f1f660ec0b872d0d7b2bf8bdaf31f1d9c275763f003604088',
  'vendor/three/utils/BufferGeometryUtils.js': '1c65f27ba43725dfb8088769bad9ac79d4e802e06e176411d38eec5da49fd90d',
  'vendor/three/utils/SkeletonUtils.js': '6ed06893a413aea61b6031867cb145a2e6f79b92a4f70f5cb24b403c262e9308',
};
test('[3D-0] vendor/three: 고정 코어 r187과 AG07 로컬 GLTF 세 파일만', () => {
  assert.deepEqual(readdirSync(join(ROOT, 'vendor/three')).sort(), ['LICENSE', 'loaders', 'three.core.js', 'three.module.js', 'utils']);
  assert.deepEqual(readdirSync(join(ROOT, 'vendor/three/loaders')), ['GLTFLoader.js']);
  assert.deepEqual(readdirSync(join(ROOT, 'vendor/three/utils')).sort(), ['BufferGeometryUtils.js', 'SkeletonUtils.js']);
  for(const [f,h] of Object.entries(AG07_GLTF)){
    assert.equal(sha256(f),h,f);
    const imports=[...read(f).matchAll(/(?:^|\n)import[\s\S]*?from ['"]([^'"]+)['"]/g)].map(m=>m[1]);
    assert.ok(imports.length>0);
    for(const spec of imports){
      assert.match(spec,/^\.\.\//);
      const to=normalize(join(dirname(f),spec));
      assert.ok(to in AG07_GLTF||to==='vendor/three/three.module.js',f+' '+to);
    }
  }
  assert.deepEqual(readdirSync(join(ROOT, 'vendor')), ['three']);
  for (const [f, h] of Object.entries(PINNED)) assert.equal(sha256(f), h, `${f} 내용이 바뀜`);
  assert.match(read('vendor/three/three.core.js'), /const REVISION = '187';/);
});

test('[3D-0] Three.js 라이선스·저작권 표시 보존 (MIT)', () => {
  const lic = read('vendor/three/LICENSE');
  assert.match(lic, /The MIT License/);
  assert.match(lic, /Copyright © 2010-2026 three\.js authors/);
  for (const f of ['vendor/three/three.module.js', 'vendor/three/three.core.js']) assert.match(read(f).slice(0, 200), /SPDX-License-Identifier: MIT/, f);
});

test('[3D-0] Three.js 모듈은 같은 폴더 상대 경로만 불러온다 (외부 import 없음)', () => {
  for (const f of ['vendor/three/three.module.js', 'vendor/three/three.core.js']) {
    const specs = [...read(f).matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const s of specs) assert.equal(s, './three.core.js', `${f}: ${s}`);
    assert.doesNotMatch(read(f), /\bimport\(\s*['"]https?:/, f);
  }
});

// js/ 안의 정적 import 를 따라간다 (동적 import() 는 따라가지 않는다 = 필요할 때만 내려받는 파일)
function staticClosure(entry) {
  const seen = new Set();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const src = read(f);
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"](\.[^'"]+)['"]|(?:^|\n)\s*import\s*['"](\.[^'"]+)['"]/g)) {
      const next = normalize(join(dirname(f), (m[1] || m[2]).split(/[?#]/,1)[0]));
      assert.ok(existsSync(join(ROOT, next)), `${f} → ${next} 없음`);
      stack.push(next);
    }
  }
  return [...seen];
}

test('[3D-0] 기본 2D 화면(main.js)의 불러오기 범위에 Three.js·3D 파일이 없다', () => {
  const files = staticClosure('js/main.js');
  assert.ok(files.includes('js/sim/race.js'));
  for (const f of files) assert.doesNotMatch(f, /^vendor\/|^js\/render\/3d\/|^js\/ui\/view3d\.js$/, f);
});

test('[3D-0] 첫 진입 파일(boot.js)은 정적으로 아무것도 불러오지 않고, ?view=3d 일 때만 3D 화면을 동적으로 불러온다', () => {
  const src = read('js/boot.js');
  assert.deepEqual(staticClosure('js/boot.js'), ['js/boot.js']);
  assert.match(src, /VIEW === '3d'[\s\S]*import\('\.\/ui\/view3d\.js(?:\?[^']+)?'\)/);
  assert.match(src, /import\('\.\/main\.js'\)/);
  assert.match(read('index.html'), /<script type="module" src="\.\/js\/boot\.js(?:\?[^"]+)?"><\/script>/);
});

test('[3D-0] Three.js 는 3D 장면 파일만 불러오고, 3D 화면 흐름은 WebGL 2 확인 뒤 동적으로 불러온다', () => {
  for (const f of staticClosure('js/main.js').concat(staticClosure('js/ui/view3d.js'))) {
    assert.doesNotMatch(read(f), /vendor\/three/, f);
  }
  assert.match(read('js/render/3d/test-scene.js'), /from '\.\.\/\.\.\/\.\.\/vendor\/three\/three\.module\.js'/);
  const flow = read('js/ui/view3d.js');
  // 함수 정의가 아니라 실제로 확인하고 멈추는 자리(no-webgl2 안내)와 비교한다. 주소 뒤 ?v= 는 캐시 구분용이라 무엇이든 된다
  const probed = flow.indexOf('= probeWebGL()'), stopped = flow.indexOf("fail('no-webgl2'"), at = (name) => flow.search(new RegExp(`import\\('\\.\\./render/3d/${name}\\.js(?:\\?v=[\\w-]+)?'\\)`));
  assert.ok(probed > 0 && probed < stopped, 'WebGL 2 를 확인하고 안내한다');
  assert.ok(stopped < at('test-scene'), 'WebGL 2 확인이 먼저');
  assert.ok(stopped < at('harbor-scene'), 'WebGL 2 확인이 먼저 (하버 링)');
  assert.equal(flow.split(/import\('\.\.\/render\/3d\/harbor-scene\.js/).length, 2, '장면을 불러오는 자리는 하나');
  assert.match(read('js/render/3d/harbor-scene.js'), /from '\.\.\/\.\.\/\.\.\/vendor\/three\/three\.module\.js'/);
});

test('[3D-0·3D-1] 3D 시험 장면은 경기 계산을 바꾸지 않는다 (장면은 params·track.js 만, 화면 흐름은 단독 주행 세션만 읽음)', () => {
  // 3D-0 직선 장면은 params 상수만, 3D-1 하버 링은 코스 자료 계산(buildTrack·poseAt, 순수 함수)도 읽는다.
  // 경기 진행(session·race·car·clock·drivers)은 불러오지 않는다.
  assert.deepEqual(staticClosure('js/render/3d/test-scene.js').filter((f) => f.startsWith('js/sim/')), ['js/sim/params.js']);
  // 장면 파일(그리기)은 여전히 코스 계산만 읽는다
  const scenes = [...new Set(staticClosure('js/render/3d/test-scene.js').concat(staticClosure('js/render/3d/harbor-scene.js')))];
  assert.deepEqual(scenes.filter((f) => f.startsWith('js/sim/')).sort(), ['js/sim/params.js', 'js/sim/track.js']);
  // 3D-2 두 번째 작업: 화면 흐름(view3d)은 주행 모드용으로 2D 단독 주행과 같은 세션 계산(drive-loop → session)을 읽는다.
  // 2-2c: 8대 경기 모드(?view=3d&race=1)용으로 2D 경기와 같은 경기 계산(race-loop → race·drivers·ai, 팀 계수 teams)도 읽는다.
  // 화면 흐름 = 두 고리 + 경기 설정(teams)·시즌 그리드 + 2-4 결과 확정(race-results)뿐이다. 장면에는 여전히 연결하지 않는다.
  const sim = staticClosure('js/ui/view3d.js').filter((f) => f.startsWith('js/sim/')).sort();
  const loops = [...new Set(staticClosure('js/sim/drive-loop.js').concat(staticClosure('js/sim/race-loop.js'), staticClosure('js/sim/teams.js'), staticClosure('js/sim/season-grid.js'), staticClosure('js/sim/race-results.js')))].filter((f) => f.startsWith('js/sim/')).sort();
  // 그 밖에는 아래 여덟뿐이다: 블루 플래그·자유주행, 시즌·커리어·업적·차고 표시 규칙. 모두 화면·시계·난수·저장을 쓰지 않는 순수 계산
  const shown = ['blue-flags', 'career', 'career-achievements', 'championship', 'free-drive', 'garage-helmets', 'garage-liveries', 'garage-sets'].map((n) => `js/sim/${n}.js`);
  for (const f of shown) assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /Math\.random|Date\.now|performance\.now|localStorage|\bdocument\b|\bwindow\b|requestAnimationFrame|\bTHREE\b|\/ui\/|\/render\//, f);
  assert.deepEqual(sim, [...new Set([...loops, ...shown])].sort());
  assert.deepEqual(staticClosure('js/sim/drive-loop.js').filter((f) => f.startsWith('js/sim/')).sort(), ['js/sim/car.js', 'js/sim/clock.js', 'js/sim/drive-loop.js', 'js/sim/input-frame.js', 'js/sim/params.js', 'js/sim/session.js', 'js/sim/tap-latch.js', 'js/sim/track.js', 'js/sim/tuning.js']); // v0.2.47: 짧은 조향 탭 보존(tap-latch, 순수)
  assert.ok(sim.includes('js/sim/race-loop.js') && sim.includes('js/sim/race.js') && sim.includes('js/sim/ai.js'));
});
