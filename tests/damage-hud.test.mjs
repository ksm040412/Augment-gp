// 파손 HUD 글자(순수 함수) 검사. 화면 배치는 tests/ag07-damage.check.mjs(브라우저).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createRace } from '../js/sim/race.js';
import { enableDamage, applyDamage, damageOf, damageNotices } from '../js/sim/damage.js';
import { damageHudState, damageNoticeText, STAGE_MARK } from '../js/ui/ag07-damage-hud.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);

test('파손 없으면 숨김, 있으면 부위·단계 기호·실제 손실 글자', () => {
  const r = createRace(track, { startLights: false });
  enableDamage(r);
  assert.equal(damageHudState(damageOf(r, 'car-0')).hidden, true);
  applyDamage(r, 'car-0', 'frontWing', 8); // 정상 단계(0~9): 여전히 숨김
  assert.equal(damageHudState(damageOf(r, 'car-0')).hidden, true);
  applyDamage(r, 'car-0', 'frontWing', 40);
  const s = damageHudState(damageOf(r, 'car-0'));
  assert.equal(s.hidden, false);
  const fw = s.parts.find((x) => x.part === 'frontWing');
  assert.deepEqual([fw.stage, fw.mark, fw.stageLabel], ['moderate', STAGE_MARK.moderate, '중간']);
  assert.match(s.effects[0].text, /^코너링 그립 −\d/);
  assert.equal(new Set(Object.values(STAGE_MARK).filter(Boolean)).size, 3, '단계마다 다른 기호');
});

test('알림 글자: "프론트 윙 손상 · 코너링 그립 −6.5%" 처럼 실제 효과 수치', () => {
  const r = createRace(track, { startLights: false });
  enableDamage(r);
  applyDamage(r, 'car-0', 'frontWing', 47);
  const n = damageNotices(r).at(-1);
  assert.equal(damageNoticeText(n), '프론트 윙 손상 · 코너링 그립 −6.5%');
  applyDamage(r, 'car-0', 'sidepod', 90);
  assert.equal(damageNoticeText(damageNotices(r).at(-1)), '사이드포드 심각 손상 · 최고속도 −13.5%');
});
