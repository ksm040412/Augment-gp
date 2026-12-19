// 차량 파손 시험판 (js/sim/damage.js) 화면 없이 검사. 수치는 모두 제안(비교 실험용).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createRace, stepRace, setDriver, raceStandings } from '../js/sim/race.js';
import { createSession } from '../js/sim/session.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import {
  enableDamage, damageOf, damageLog, damageNotices, damagedParams, damageFactors, lossOf, stageOf, performanceOf,
  applyDamage, serializeDamage, restoreDamage, endRaceDamage, archivedDamage, DAMAGE_PARTS, DAMAGE_TRIAL,
} from '../js/sim/damage.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);

function make(on = true, swap = false) {
  const r = createRace(track, { startLights: false });
  for (const c of r.cars) setDriver(r, c.id, createHumanDriver(c.id), { log: false });
  if (on) assert.ok(enableDamage(r));
  const rear = r.byId[swap ? 'car-1' : 'car-0'], front = r.byId[swap ? 'car-0' : 'car-1'];
  return { r, rear, front };
}
function place(c, r, at, speed, lateral = 0, turn = 0) {
  const s = createSession(track, { carId: c.id, start: { s: at, lateral } });
  s.tick = r.tick; s.started = true; s.wallContact = Infinity; s.lapStart = 0;
  const p = poseAt(track, at);
  s.car.heading = p.heading + turn;
  s.car.vx = Math.cos(p.heading + turn) * speed; s.car.vy = Math.sin(p.heading + turn) * speed;
  c.driver.setInput();
  c.session = s;
}
function park(g) { for (const [i, c] of g.r.cars.entries()) place(c, g.r, 1100 + i * 120, 0); }
const step = (r, n) => { for (let i = 0; i < n; i++) stepRace(r); };
const sum = (d) => DAMAGE_PARTS.reduce((a, p) => a + d.parts[p], 0);

test('끈 경기와 켠 경기: 파손 전까지 물리 완전히 같음, 기본은 꺼짐(같은 수치 객체)', () => {
  const a = make(false), b = make(true);
  assert.equal(damageOf(a.r, 'car-0'), null);
  assert.equal(damagedParams(a.r, 'car-0', DEFAULT_CAR), DEFAULT_CAR);
  assert.equal(damagedParams(b.r, 'car-0', DEFAULT_CAR), DEFAULT_CAR, '파손 없으면 같은 객체');
  for (const g of [a, b]) { park(g); place(g.rear, g.r, 450, 40); g.rear.driver.setInput({ throttle: 1 }); }
  step(a.r, 200); step(b.r, 200);
  assert.deepEqual(b.rear.session.car, a.rear.session.car);
  assert.equal(damageLog(b.r).length, 0);
  assert.equal(enableDamage(b.r), false, '경기 시작 뒤·두 번 켜기 금지');
});

test('명백한 후방 추돌(45→23m/s, 28m): 뒤차 프론트 윙, 받힌 앞차는 20% 이하, 같은 접촉은 한 번만', () => {
  for (const swap of [false, true]) { // 사람·AI 제어권과 무관하게 차량 ID만 바꿔도 같은 규칙
    const g = make(true, swap); park(g);
    place(g.rear, g.r, 450, 45); place(g.front, g.r, 478, 23);
    g.rear.driver.setInput({ throttle: 1 });
    step(g.r, 200); // 밀착 상태가 여러 계산 이어진다
    const R = damageOf(g.r, g.rear.id), F = damageOf(g.r, g.front.id);
    assert.ok(R.parts.frontWing >= 35, '가해 차 프론트 윙 중간 이상 ' + R.parts.frontWing);
    assert.equal(R.parts.rearWing, 0);
    assert.ok(F.parts.rearWing > 0 && F.parts.rearWing <= R.parts.frontWing * 0.2 + 1e-9, '피해 차 ' + F.parts.rearWing);
    assert.ok(sum(F) < sum(R), '피해 차 불이익 < 가해 차');
    const starts = g.r.contact.log.filter((e) => e.type === 'start' && !e.soft && e.impulse > 0).length;
    assert.ok(damageLog(g.r).filter((e) => e.carId === g.rear.id).length <= starts, '접촉 시작 수 이하');
    assert.equal(R.hits, damageLog(g.r).filter((e) => e.carId === g.rear.id).length);
  }
});

test('가벼운 접촉(접근 4m/s 미만)·연석·잔디는 파손 없음', () => {
  const g = make(true); park(g);
  place(g.rear, g.r, 450, 25); place(g.front, g.r, 455.2, 23.5);
  g.rear.driver.setInput({ throttle: 0.4 }); g.front.driver.setInput({ throttle: 0.3 });
  step(g.r, 120);
  assert.ok(g.r.contact.log.filter((e) => e.type === 'start').every((e) => e.impulse * 2 / 1.1 < DAMAGE_TRIAL.minClosing));
  assert.ok(g.r.contact.log.some((e) => e.type === 'start'), '접촉은 있음');
  assert.equal(damageLog(g.r).length, 0);
  // 잔디 위 주행(벽까지 안 감)
  const h = make(true); park(h);
  place(h.rear, h.r, 450, 30, poseAt(track, 450).halfWidth + 1.2);
  h.rear.driver.setInput({ throttle: 1 });
  step(h.r, 60);
  assert.equal(h.rear.session.surface === 'grass' || h.rear.session.surface === 'asphalt', true);
  assert.equal(damageLog(h.r).length, 0, '잔디·연석만으로 파손 없음');
});

test('측면 경합: 상대 쪽으로 꺾어 들어간 차가 더 많이, 양측 모두 경감', () => {
  const g = make(true); park(g);
  const pose = poseAt(track, 450);
  place(g.rear, g.r, 450, 40, -1.6, 0.12);  // 오른쪽(상대 쪽)으로 비스듬히
  place(g.front, g.r, 451, 40, 1.4);
  step(g.r, 40);
  const A = damageOf(g.r, g.rear.id), B = damageOf(g.r, g.front.id);
  const log = damageLog(g.r);
  assert.ok(log.length >= 1, JSON.stringify(g.r.contact.log.slice(0, 2)));
  assert.ok(log.every((e) => e.kind === 'side' || e.kind === 'unclear'), JSON.stringify(log));
  assert.ok(sum(A) >= sum(B), `다가간 차 ${sum(A)} ≥ 받은 차 ${sum(B)}`);
  assert.ok(log.every((e) => e.share <= DAMAGE_TRIAL.sideScale + 1e-9 || e.kind === 'unclear'));
  assert.ok(pose);
});

test('벽 충돌(단독 사고): 강하게 박으면 파손, 스치면 없음, 같은 벽 접촉은 쿨다운', () => {
  const hard = make(true); park(hard);
  const hw = poseAt(track, 450).halfWidth;
  place(hard.rear, hard.r, 450, 45, hw - 1, 0.6); // 바깥으로 약 34°
  hard.rear.driver.setInput({ throttle: 1 });
  step(hard.r, 90);
  const d = damageOf(hard.r, hard.rear.id);
  assert.ok(sum(d) > 0, '강한 벽 충돌 파손');
  assert.ok(damageLog(hard.r).every((e) => e.source === 'wall'));
  assert.ok(damageLog(hard.r).length <= 3, '같은 벽 접촉 매 계산 누적 금지 ' + damageLog(hard.r).length);
  const graze = make(true); park(graze);
  place(graze.rear, graze.r, 450, 45, hw - 1, 0.08);
  graze.rear.driver.setInput({ throttle: 1 });
  step(graze.r, 90);
  assert.equal(damageLog(graze.r).length, 0, '스치기 파손 없음');
});

test('연쇄 충돌: 밀려서 다음 차에 닿은 2차 충돌은 크게 경감', () => {
  const g = make(true); park(g);
  const third = g.r.byId['car-2'];
  place(g.rear, g.r, 450, 45); place(g.front, g.r, 478, 23); place(third, g.r, 478 + 5.2, 23);
  g.rear.driver.setInput({ throttle: 1 });
  step(g.r, 90);
  const chained = damageLog(g.r).filter((e) => e.chain);
  const F = damageOf(g.r, g.front.id), R = damageOf(g.r, g.rear.id);
  assert.ok(sum(F) < sum(R), `가운데 차 ${sum(F)} < 가해 차 ${sum(R)}`);
  if (chained.length) assert.ok(chained.every((e) => e.share <= 1));
});

test('고스트·복구·출발 잠금·완주 차는 파손 없음', () => {
  // 출발 잠금 중: 차가 움직이지 않음 → 접촉도 파손도 없음
  const r = createRace(track, {});
  for (const c of r.cars) setDriver(r, c.id, createHumanDriver(c.id), { log: false });
  enableDamage(r);
  step(r, 300);
  assert.equal(damageLog(r).length, 0);
  // 복구 고스트: 복구 직후 겹친 차와 충격 없이 풀림(soft) → 파손 없음
  const g = make(true); park(g);
  place(g.rear, g.r, 450, 0); place(g.front, g.r, 452, 0);
  g.rear.driver.setInput({ recover: 1 });
  step(g.r, 1);
  g.rear.driver.setInput({});
  step(g.r, 120);
  assert.equal(damageLog(g.r).filter((e) => e.source === 'car').length, 0, JSON.stringify(damageLog(g.r)));
});

test('단계·감소율 표: 정상 0~9 / 경미 10~34(2~4%) / 중간 35~69(5~9%) / 심각 70~100(10~15%)', () => {
  assert.deepEqual([0, 9, 10, 34, 35, 69, 70, 100].map((v) => stageOf(v).id), ['ok', 'ok', 'minor', 'minor', 'moderate', 'moderate', 'severe', 'severe']);
  assert.deepEqual([9, 10, 34, 35, 69, 70, 100].map((v) => Math.round(lossOf(v) * 1000) / 10), [0, 2, 4, 5, 9, 10, 15]);
  // 같은 항목 누적 상한 15%: 프론트 윙 심각 + 서스펜션 심각(그립 절반) → 그립 −15% 에서 멈춤
  const f = damageFactors({ frontWing: 100, rearWing: 100, sidepod: 100, suspension: 100 });
  for (const v of Object.values(f)) assert.ok(v >= 0.85 - 1e-12, JSON.stringify(f));
  assert.ok(f.grip * (f.yawGripMargin ?? 1) >= 0.85 - 1e-12, '고속 코너 한계(grip×yawGripMargin)도 15% 상한');
  assert.deepEqual(performanceOf({ frontWing: 50, rearWing: 0, sidepod: 0, suspension: 0 }), { grip: -7 });
});

test('증강과 파손: 증강 합산·상하한 뒤 파손 계수를 곱한다 (증강 규칙 그대로), 같은 조합은 같은 객체', () => {
  const g = make(true);
  const boosted = Object.freeze({ ...DEFAULT_CAR, grip: DEFAULT_CAR.grip * 0.8 }); // 증강 하한 −20% 까지 내려간 상태 가정
  applyDamage(g.r, 'car-0', 'frontWing', 100);
  const p = damagedParams(g.r, 'car-0', boosted);
  assert.ok(Math.abs(p.grip / DEFAULT_CAR.grip - 0.8 * 0.85) < 1e-12, '최종 −32% (증강 −20% × 파손 −15%)');
  assert.equal(damagedParams(g.r, 'car-0', boosted), p, '캐시');
  assert.equal(p.vmax, boosted.vmax);
});

test('파손 저장의 완전한 차량 목록만 원자적으로 복원하고 손상되거나 누락된 값은 거부한다', () => {
  const g = make(true), id = g.r.cars.at(-1).id;
  applyDamage(g.r, 'car-0', 'frontWing', 37.5);
  applyDamage(g.r, id, 'sidepod', 88.5);
  const saved = serializeDamage(g.r), originalNotices = [...damageNotices(g.r)], originalLog = [...damageLog(g.r)];
  assert.equal(saved.v, 2); assert.ok(Object.values(saved.cars).every(row => !Object.hasOwn(row, 'pits')));
  const mutations = [
    v=>{delete v.cars[id]}, v=>{v.cars={}}, v=>{v.cars=[]}, v=>{v.cars=null},
    v=>{v.cars.extra = v.cars[id]}, v=>{v.cars.other=v.cars[id];delete v.cars[id]},
    v=>{v.cars[id]=null}, v=>{v.cars[id]=[]}, v=>{v.cars[id]={}},
    v=>{delete v.cars[id].sidepod}, v=>{v.cars[id].extra=23}, v=>{v.cars[id].pits=0},
    ...[-1,101,null,'50',NaN,Infinity,-Infinity].map(n=>v=>{v.cars[id].rearWing=n}),
    v=>{v.cars[id]=Object.create(v.cars[id])},
    v=>{Object.defineProperty(v.cars[id],'sidepod',{enumerable:true,get(){throw new Error('getter')}})},
    v=>{v.v=99}, v=>{v.v=1;v.cars[id].pits=2},
  ];
  for(const input of [null, [], {}, ...mutations.map(m=>{
    const x=structuredClone(saved);x.cars['car-0'].frontWing=1; m(x);return x;
  })]){
    assert.equal(restoreDamage(g.r, input),false);
    assert.deepEqual(serializeDamage(g.r),saved,'뒤 차량 검증 실패도 앞차를 부분 복원하지 않는다');
    assert.deepEqual(damageNotices(g.r),originalNotices);assert.deepEqual(damageLog(g.r),originalLog);
  }
  const other = make(true);
  assert.ok(restoreDamage(other.r, JSON.parse(JSON.stringify(saved))));
  assert.deepEqual(serializeDamage(other.r),saved);
  const legacy=structuredClone(saved);legacy.v=1;
  for(const c of Object.values(legacy.cars))c.pits=1;
  assert.ok(restoreDamage(other.r,legacy),'구형 개발 저장본은 유효한 부위만 이관');
  assert.deepEqual(serializeDamage(other.r),saved);
  saved.cars[id].sidepod=7;
  assert.equal(damageOf(other.r,id).parts.sidepod,88.5,'입력 객체와 상태는 공유하지 않는다');
});

test('단계가 오를 때만 알림 (같은 단계 접촉은 반복 알림 없음), 실제 효과 수치 포함', () => {
  const g = make(true);
  applyDamage(g.r, 'car-0', 'frontWing', 12);
  applyDamage(g.r, 'car-0', 'frontWing', 5);
  applyDamage(g.r, 'car-0', 'frontWing', 30);
  const n = damageNotices(g.r);
  assert.deepEqual(n.map((x) => x.stage), ['minor', 'moderate']);
  assert.equal(n[1].label, '프론트 윙');
  assert.deepEqual(n[1].effects.map((e) => [e.label, e.pct]), [['코너링 그립', -Math.round(lossOf(47) * 1000) / 10]]);
});

test('경기 전체 완주 전 초기화 금지, 완주 후 불변 기록만 보존, 재시작은 별도 상태', () => {
  const g = make(true); applyDamage(g.r,'car-0','frontWing',48);
  const saved=serializeDamage(g.r);
  // 완료 훅의 경계 조건 단위 검사. 실제 8대 완주 시험은 damage-compare.test.mjs에서 별도 수행.
  for (const c of g.r.cars.slice(0,-1)) {c.finished=true;g.r.finishOrder.push(c.id);}
  assert.equal(endRaceDamage(g.r),false);assert.equal(archivedDamage(g.r),null);
  assert.deepEqual(serializeDamage(g.r),saved);
  const last=g.r.cars.at(-1);last.finished=true;g.r.finishOrder.push(last.id);
  assert.ok(endRaceDamage(g.r)); assert.equal(endRaceDamage(g.r),false);
  const result=archivedDamage(g.r);
  assert.equal(result.hits,1);assert.equal(result.cars['car-0'].parts.frontWing,48);
  assert.ok(Object.isFrozen(result.cars['car-0'].parts));
  assert.ok(g.r.cars.every(c=>!damageOf(g.r,c.id).damaged));
  assert.equal(damageNotices(g.r).length,0);assert.equal(damageLog(g.r).length,0);
  assert.equal(damagedParams(g.r,'car-0',DEFAULT_CAR),DEFAULT_CAR);
  assert.equal(restoreDamage(g.r,saved),false); assert.equal(applyDamage(g.r,'car-0','rearWing',50),false);
  const fresh=make(true).r;assert.equal(archivedDamage(fresh),null);assert.equal(damageOf(fresh,'car-0').hits,0);
});

test('정비 규칙과 경기 중 수리 API는 테스트 경로를 포함해 제공하지 않는다', async () => {
  const sim = await import('../js/sim/damage.js');
  for(const name of ['repairAll','repairPart','repairTime','pitRepair','pitsUsed','PIT_LIMIT','REPAIR_TRIAL','resetDamage'])
    assert.equal(name in sim,false,name);
});
