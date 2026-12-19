// A/B/C/D 비교 결과 고정(제안 수치 기준). 도구: tools/damage-compare.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, compareScene, fullRace } from '../tools/damage-compare.mjs';

const net = (r, m) => r.exploit[m].total + r.exploit[m].penaltyApplied - (r.clean[m].total + r.clean[m].penaltyApplied);

test('충돌 악용(앞차를 브레이크로): 물리만(A)은 이득, 파손(C·D)은 모든 장면에서 손해, 깨끗한 제동은 어느 방식도 불이익 없음', () => {
  for (const [name, o] of Object.entries(SCENES)) {
    const r = compareScene(o);
    assert.ok(net(r, 'A') <= 0.05, `${name} A ${net(r, 'A')}`);
    assert.ok(net(r, 'C') > 0, `${name} C ${net(r, 'C')}`);
    assert.ok(net(r, 'D') >= net(r, 'C') && net(r, 'D') > 0.5, `${name} D ${net(r, 'D')}`);
    for (const m of ['A', 'B', 'C', 'D']) {
      const c = r.clean[m];
      assert.equal(c.contact, null, `${name} clean 접촉 없음`);
      assert.equal(c.penaltyApplied, 0);
      assert.ok(c.finished && r.exploit[m].finished, `${name} ${m} 완주`);
      if (c.damage) assert.ok(Object.values(c.damage.rear).every((v) => v === 0));
    }
    // 피해 차(앞차)는 가해 차보다 적게 망가진다
    const d = r.exploit.C.damage, sum = (p) => Object.values(p).reduce((a, b) => a + b, 0);
    assert.ok(sum(d.lead) < sum(d.rear) * 0.35, `${name} 피해 ${sum(d.lead)} / 가해 ${sum(d.rear)}`);
  }
});

test('8대 10랩: 충돌이 많은 경기(car-0 = 주변을 보지 않는 자동 운전자)에서도 파손 켬 = 8대 완주·39점', () => {
  const x = fullRace({ damage: true, round: 1, difficulty: 'normal', rammer: true });
  assert.equal(x.finished, 8);
  assert.equal(x.points, 39);
  assert.ok(x.damageHits > 0 && x.damagedCars.length > 0, '불변 결승 요약에 실제 파손 기록');
  assert.equal(x.liveDamageCleared, true, '마지막 차가 결승을 지난 뒤 라이브 파손을 비운다');
});
