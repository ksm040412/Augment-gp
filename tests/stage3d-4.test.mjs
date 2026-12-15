// 3D-4 성능 검증 도구 단위 검사 (화면 없이). js/ui/perf3d.js 는 순수 함수다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PERF_SECONDS, PERF_MIN_FPS, PERF_PASS, PERF_TARGET, DEFAULT_DPR, perfOptions, mockSlots, MOCK_GRID, createPerfRecorder, perfVerdict, perfLine } from '../js/ui/perf3d.js';
import { buildTrack } from '../js/sim/track.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const P = (q) => new URLSearchParams(q);

test('PRD 15쪽 성능 기준 값: 60초 중 30FPS 이상 57개, 목표 60', () => {
  assert.equal(PERF_SECONDS, 60); assert.equal(PERF_MIN_FPS, 30); assert.equal(PERF_PASS, 57); assert.equal(PERF_TARGET, 60);
  assert.match(read('../docs/PRD.md'), /8대 주행 60초 중 1초 단위 FPS가 30 이상인 구간이 57개 이상/);
});

test('주소 옵션: 기본은 지금 화면 그대로(측정 끔·1대·해상도 1.5), 잘못된 값은 기본', () => {
  assert.deepEqual(perfOptions(P('')), { perf: false, mock: 1, dpr: DEFAULT_DPR });
  assert.equal(DEFAULT_DPR, 1.5);
  assert.deepEqual(perfOptions(P('perf=1&mock=8&dpr=1')), { perf: true, mock: 8, dpr: 1 });
  assert.equal(perfOptions(P('dpr=2')).dpr, 2);
  for (const bad of ['dpr=3', 'dpr=0', 'dpr=abc', 'dpr=1.25']) assert.equal(perfOptions(P(bad)).dpr, 1.5, bad);
  for (const bad of ['mock=9', 'mock=0', 'mock=1', 'mock=x']) assert.equal(perfOptions(P(bad)).mock, 1, bad);
  assert.equal(perfOptions(P('perf=yes')).perf, false);
});

test('모형 차 자리: 8대면 7자리, 2열·앞쪽, 도로 반폭 안', () => {
  const s = mockSlots(8);
  assert.equal(s.length, 7);
  assert.deepEqual(s.map((x) => x.ahead), [12, 12, 21, 21, 30, 30, 39]);
  assert.ok(s.every((x) => Math.abs(x.lateral) === MOCK_GRID.lateral));
  assert.equal(mockSlots(1).length, 0);
  const def = JSON.parse(read('../data/tracks.json')).tracks['harbor-ring'];
  const track = buildTrack(def);
  const minHw = Math.min(...track.hw);
  assert.ok(MOCK_GRID.lateral + 1.0 < minHw, `옆 ${MOCK_GRID.lateral}m + 차 반폭 약 1m < 최소 반폭 ${minHw}m`);
});

test('기록기·판정: 60개를 모아야 판정, 57개 경계, 61번째는 받지 않음', () => {
  const r = createPerfRecorder();
  for (let i = 0; i < 59; i++) r.add(60);
  assert.equal(r.result().pass, null);
  assert.equal(r.done, false);
  r.add(60); r.add(10);
  assert.equal(r.samples.length, 60);
  assert.equal(r.result().pass, true);
  assert.equal(perfVerdict([...Array(57).fill(30), 29, 29, 29]).pass, true);
  assert.equal(perfVerdict([...Array(56).fill(30), 29, 29, 29, 29]).pass, false);
  const v = perfVerdict([60, 59, 30, 20]);
  assert.deepEqual([v.seconds, v.atLeast30, v.at60, v.avg, v.min, v.pass], [4, 3, 2, 42.3, 20, null]);
});

test('진단창 문구', () => {
  assert.match(perfLine(perfVerdict([])), /성능 측정: 대기/);
  assert.equal(perfLine(perfVerdict([60, 20])), '성능 측정 2/60초 · 30FPS 이상 1초 · 평균 40 · 최저 20');
  assert.match(perfLine(perfVerdict(Array(60).fill(60))), /→ 기준 통과 \(57초 이상 필요\)$/);
  assert.match(perfLine(perfVerdict(Array(60).fill(20))), /→ 기준 미달/);
});

test('그리기·물리 분리: 모형 차는 장면에서만, js/sim 은 성능 도구를 모른다', () => {
  const scene = read('../js/render/3d/harbor-scene.js'), view = read('../js/ui/view3d.js');
  assert.match(scene, /mock = null/);
  assert.match(view, /mock: DRIVE && PERF\.mock > 1 \? mockSlots\(PERF\.mock\) : null/);
  assert.match(view, /const MAX_DPR = PERF\.dpr;/);
  for (const f of ['drive-loop.js', 'session.js', 'car.js', 'race.js']) assert.doesNotMatch(read(`../js/sim/${f}`), /perf3d|mock/i, f);
});
