// 3D-3c HUD·입력·시점 전환 통합 — 화면 없는 검사 (js/ui/hud3d.js 글자 계산, 경기 상태와의 연결, 파일 규칙, 버튼 너비 식).
// 실제 화면 배치·입력·전환은 tests/hud3d-3c.check.mjs 가 브라우저로 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { createRace } from '../js/sim/race.js';
import { HUD_VIEWS, showsHud, lapLabel, dashState, REVERSE_BELOW } from '../js/ui/hud3d.js';
import { COCKPIT } from '../js/render/3d/cockpit.js';
import { TCAM } from '../js/render/3d/tcam.js';
import { buildCarModel } from '../js/render/3d/car-model.js';

const DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(DEF);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('[3D-3c] HUD 시점: T-Cam·콕핏에서 보이고 확인용 카메라에서는 숨김. 유지 값(화각 50°·기둥 25%·눈 위치) 그대로', () => {
  assert.deepEqual([...HUD_VIEWS], ['tcam', 'cockpit']);
  assert.ok(Object.isFrozen(HUD_VIEWS));
  for (const v of ['tcam', 'cockpit']) assert.equal(showsHud(v), true);
  for (const v of ['overview', 'straight', 'left', 'right', 'tour', null, undefined]) assert.equal(showsHud(v), false);
  assert.equal(TCAM.vfov, 50);
  assert.equal(COCKPIT.vfov, 50);
  assert.equal(COCKPIT.pillarOpacity, 0.25);
  const eye = buildCarModel().keyPoints.driverEye;
  assert.deepEqual([eye[0], eye[1]], [0.10, 0.80]);
});

test('[3D-3c] 랩 칸 문구 (Codex 3D-3b P3): 잠금 = 출발 대기, 결승선 전 = 결승선 전, 넘은 뒤 = 랩 N. 잠금이 먼저', () => {
  assert.equal(lapLabel({ locked: true, started: false, lap: 0 }), '출발 대기');
  assert.equal(lapLabel({ locked: true, started: true, lap: 2 }), '출발 대기');
  assert.equal(lapLabel({ locked: false, started: false, lap: 0 }), '결승선 전');
  assert.equal(lapLabel({ started: true, lap: 0 }), '랩 1');
  assert.equal(lapLabel({ started: true, lap: 9 }), '랩 10');
  assert.equal(lapLabel(), '결승선 전');
  for (const x of [{ locked: true }, {}, { started: true, lap: 3 }]) assert.notEqual(lapLabel(x), '출발 전');
});

test('[3D-3c] 계기판 값: 속도 = |속력| × 3.6 반올림, 후진 기준 −0.05 m/s, 정지·자동은 화면 상태 그대로, 입력 상태를 바꾸지 않음', () => {
  const v = Object.freeze({ speed: 18.62, forward: 18.62, lap: 0, started: false });
  assert.deepEqual(dashState(v), { speed: '67', lap: '결승선 전', rev: false, paused: false, auto: false });
  assert.deepEqual(dashState(Object.freeze({ speed: 0.6, forward: -0.6, lap: 1, started: true }), { paused: true, autoAccel: true }),
    { speed: '2', lap: '랩 2', rev: true, paused: true, auto: true });
  assert.equal(REVERSE_BELOW, -0.05);
  assert.equal(dashState({ speed: 0.04, forward: -0.04, lap: 0, started: false }).rev, false);
  assert.equal(dashState({ speed: 0.06, forward: -0.06, lap: 0, started: false }).rev, true);
  assert.equal(dashState({ speed: 0, forward: 0, lap: 0, started: false }, { locked: true }).lap, '출발 대기');
  // 기어·RPM 칸 없음
  assert.deepEqual(Object.keys(dashState(v)).sort(), ['auto', 'lap', 'paused', 'rev', 'speed']);
});

test('[3D-3c] 실제 주행 고리: 결승선 전 고속(≥ 60 km/h)에도 \'결승선 전\', 결승선을 넘는 계산부터 \'랩 1\'. HUD 는 상태를 바꾸지 않음', () => {
  const loop = createDriveLoop(track, { carId: 'car-0' });
  loop.setInput({ throttle: 1 });
  let t = 0, maxBefore = 0, firstLap = null;
  for (let k = 0; k < 600 && firstLap === null; k++) {
    loop.frame((t += 1000 / 60), true);
    const v = loop.view();
    const snap = JSON.stringify(v);
    const d = dashState(v, { locked: loop.session.locked });
    assert.equal(JSON.stringify(v), snap); // 글자 계산이 물리 상태를 바꾸지 않음
    if (!v.started) { assert.equal(d.lap, '결승선 전'); maxBefore = Math.max(maxBefore, v.speed * 3.6); } else firstLap = { d, v };
  }
  assert.ok(firstLap, '결승선을 넘지 못함');
  assert.equal(firstLap.d.lap, '랩 1');
  assert.ok(maxBefore >= 60, `결승선 전 최고 ${maxBefore.toFixed(1)} km/h`);
});

test('[3D-3c] 출발 신호 잠금(2-1b 경기 계산): 잠긴 동안 \'출발 대기\', 풀린 뒤 결승선 전이면 \'결승선 전\'', () => {
  const race = createRace(track, { seed: 1 });
  const me = race.cars.find((c) => c.id === 'car-0').session;
  assert.equal(me.locked, true);
  assert.equal(lapLabel(me), '출발 대기');
  const free = { ...me, locked: false };
  assert.equal(lapLabel(free), free.started ? `랩 ${free.lap + 1}` : '결승선 전');
});

test('[3D-3c] 파일 규칙: hud3d.js 는 DOM·Three.js·경기 계산 수정 없음, js/sim 에 HUD 글자 없음, view3d 는 dashState 로만 계기판을 고침', () => {
  const hud = read('js/ui/hud3d.js');
  assert.doesNotMatch(hud, /\bimport\b/);
  assert.doesNotMatch(hud, /document|window|THREE|localStorage/);
  for (const f of readdirSync(new URL('../js/sim/', import.meta.url))) {
    const src = read(`js/sim/${f}`);
    assert.doesNotMatch(src, /결승선 전|출발 대기|hud3d|view3d-dash/, f);
  }
  const v = read('js/ui/view3d.js');
  assert.match(v, /import \{ showsHud, dashState, lightsState \} from '\.\/hud3d\.js'/);
  // 2-2c: 경기 모드면 경기 상태(raceInfo, 읽기만)를 함께 넘긴다. 단독 주행은 race = null 이라 글자 그대로
  assert.match(v, /const view\s*=\s*drive\.view\(\);\s*const d = dashState\(view, \{ locked: drive\.session\.locked, paused, autoAccel, race: raceNow \}\)/);
  assert.match(v, /const raceNow = RACE \? drive\.raceInfo\(\) : null;/);
  assert.doesNotMatch(v, /'출발 전'/);
  assert.doesNotMatch(v, /localStorage\.clear/);
});

test('[3D-3c] 좁은 가로 화면 버튼 너비 (Codex 3D-3b P2): clamp(56, (100vw − 좌우 여백 − 148) / 4, 96), 안전 영역 0이면 Codex 식 25vw − 47px 와 같음', () => {
  const css = read('css/main.css');
  assert.match(css, /#view3d #pads \.cluster button \{ width: clamp\(56px, calc\(\(100vw - max\(20px, env\(safe-area-inset-left\)\) - max\(20px, env\(safe-area-inset-right\)\) - 148px\) \/ 4\), 96px\); \}/);
  const ours = (w, l = 0, r = 0) => Math.min(96, Math.max(56, (w - Math.max(20, l) - Math.max(20, r) - 148) / 4));
  const codex = (w) => Math.min(96, Math.max(56, 0.25 * w - 47));
  for (const w of [400, 480, 534, 556, 568, 572, 667, 844, 1194, 1280]) assert.ok(Math.abs(ours(w) - codex(w)) < 1e-9, `${w}`);
  // 계기판 자리(가운데 120px) 확보: 좌우 여백 20 + 버튼 2개 + 사이 14 → 가운데 남는 폭 ≥ 120 (버튼이 56 보다 커야 하는 너비부터)
  for (const w of [480, 534, 556, 568]) assert.ok(w - 2 * (20 + 2 * ours(w) + 14) >= 120 - 1e-9, `${w}`);
  // 오른쪽 버튼 글자: 같은 너비 식 × 0.19, 14~18px (좁아진 버튼에서 '브레이크' 한 줄). 기본 18px 규칙보다 뒤에 있어야 적용된다
  assert.match(css, /#view3d #pads \.cluster\.right button \{ font-size: clamp\(14px, calc\(\(100vw - max\(20px, env\(safe-area-inset-left\)\) - max\(20px, env\(safe-area-inset-right\)\) - 148px\) \/ 4 \* 0\.19\), 18px\); white-space: nowrap; \}/);
  assert.ok(css.indexOf('.cluster.right button { font-size: clamp(') > css.indexOf('#view3d #pads .cluster.right button { font-size: 18px; }'));
  // 큰 화면(iPad·PC)은 96px 그대로
  for (const w of [667, 844, 1194, 1280]) assert.equal(ours(w), 96);
  // 안전 영역(노치 47px)이 있으면 그만큼 줄어들고 56px 아래로는 안 감
  assert.equal(ours(480, 47, 47), (480 - 94 - 148) / 4);
  assert.equal(ours(400, 47, 47), 56);
});

test('[3D-3c 보완] 계기판 가로 위치 = 좌우 조작 버튼 여백(안전 영역 포함) 사이의 가운데 (Codex v0.2.23 P2), 양쪽 같으면 50%', () => {
  const css = read('css/main.css');
  assert.match(css, /#view3d-dash \{ position: fixed; left: calc\(50% \+ \(max\(20px, env\(safe-area-inset-left\)\) - max\(20px, env\(safe-area-inset-right\)\)\) \/ 2\); transform: translateX\(-50%\);/);
  // 버튼 너비 식과 같은 여백을 쓰므로, 비대칭 안전 영역에서도 좌우 여유가 같다 (계산 확인)
  const pad = (i) => Math.max(20, i);
  for (const w of [480, 534, 568]) for (const [l, r] of [[44, 0], [0, 44], [0, 0], [47, 47]]) {
    const bw = Math.min(96, Math.max(56, (w - pad(l) - pad(r) - 148) / 4));
    const center = w / 2 + (pad(l) - pad(r)) / 2, dashW = 111;
    const gapL = center - dashW / 2 - (pad(l) + 2 * bw + 14), gapR = (w - pad(r) - 2 * bw - 14) - (center + dashW / 2);
    assert.ok(Math.abs(gapL - gapR) < 1e-9 && gapL >= 4, `${w} ${l}/${r}: ${gapL}/${gapR}`);
  }
});

test('[3D-3c 보완] 진단창 랩 = 완료한 랩 수 \'완료 N랩\' (계기판 \'랩 N\'과 구분, Codex v0.2.23 P3)', () => {
  const v = read('js/ui/view3d.js');
  assert.match(v, /· 완료 \$\{d\.lap\}랩 ·/);
  assert.doesNotMatch(v, /· 랩 \$\{d\.lap\} ·/);
});
