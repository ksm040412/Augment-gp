// AI 정지·우회 측정 (2-3b-1 후속, 화면 없이 경기 계산만): 1전 기본 출발 칸, 플레이어 car-0 은 끝까지 조작 없음(정지).
// 출발 신호가 끝난 뒤(잠금 해제)부터 N초를 잰다. 신호 대기는 세지 않는다.
//   완전 정지(제안 기준) = 실제 속력 0.5m/s 미만이 0.25초 이상 이어진 구간. 완주·고스트 중은 세지 않는다.
//   정지마다 시작 순간에 '앞을 막은 멈춘 차'(앞 40m, 옆 거리 차 2.4m 또는 실제로 겹침)와 그 옆 줄(우회 라인)이 비었는지를 본다:
//     free   = 이미 몸이 겹치지 않았거나, 막은 차 옆 한쪽 이상이 비어 있었음(도로 안, 그 줄 앞뒤에 다른 차 없음, 뒤에서 빠르게 오는 차 없음) → 불필요한 정지 후보
//     blocked = 양쪽 다 막힘(다른 차·도로 끝) → 막혀서 정지
//     other  = 앞에 멈춘 차 없음(출발 직후 등)
//   우회 성공 = 멈춘 플레이어 차를 뒤에서 앞으로 지나감(코스 방향). 감지 → 통과 시간 = 그 차가 앞 80m 안에 처음 들어온 때부터.
// 실행: node tools/stop-measure.mjs [초=180] [--json] [--no-dodge]
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, deltaS } from '../js/sim/track.js';
import { createRace, stepRace, setDriver } from '../js/sim/race.js';
import { nearbyTraffic } from '../js/sim/contact.js';
import { createAiDriver, AI_PASS, occupied, isStill } from '../js/sim/ai.js';
import { racePaces } from '../js/ui/race-setup.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
export const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const STEPS = 60, STOP_V = 0.5, STOP_MIN = 15;

// 정지 시작 순간 분류 (측정 전용, AI 판단과 따로 계산)
export function classify(race, entry, pc = AI_PASS) {
  const me = entry.session;
  const traffic = nearbyTraffic(race, entry);
  const half = pc.bodyWidth / 2 + pc.crawlSide;
  let ob = null;
  for (const c of traffic) {
    if (c.ds <= 0 || c.ds > 40 || !isStill(c, pc)) continue;
    const f = occupied(c, pc);
    if (Math.abs(c.lateral - me.lateral) >= Math.max(f.lat + half, 2.4)) continue; // 같은 줄 규칙(contact.js AHEAD.lane 2.4m)과 실제 겹침 중 넓은 쪽
    if (!ob || c.ds < ob.ds) ob = c;
  }
  if (!ob) return { kind: 'other' };
  if (Math.abs(ob.lateral - me.lateral) >= occupied(ob, pc).lat + half) return { kind: 'free', by: ob.id, clear: true }; // 이미 몸이 겹치지 않는데 섰음
  const limit = Math.max(0, poseAt(track, me.s + ob.ds).halfWidth - pc.edge);
  const f = occupied(ob, pc);
  const sides = [1, -1].map((sd) => {
    const x = ob.lateral + sd * (f.lat + pc.offset - pc.bodyWidth / 2);
    if (Math.abs(x) > limit) return false;
    return traffic.every((c) => c.id === ob.id || c.ds < -30 || c.ds > ob.ds + 12 ||
      (Math.abs(c.lateral - x) >= pc.laneWidth && !(c.ds < 0 && c.speed > 8)) || (c.ds < -pc.clearBack && c.speed < 2));
  });
  return { kind: sides.some(Boolean) ? 'free' : 'blocked', by: ob.id, sides };
}

export function measure(difficulty, seconds = 180, { round = 1, pass = AI_PASS } = {}) {
  const paces = racePaces({ round, difficulty });
  const r = createRace(track, {});
  const drv = {};
  for (const c of r.cars) if (!c.isPlayer) { drv[c.id] = createAiDriver(c.id, track, { pace: paces[c.id], pass }); setDriver(r, c.id, drv[c.id]); }
  const P = r.byId['car-0']; // r.cars 는 순위로 다시 정렬되므로 ID 로 찾는다
  const st = {};
  for (const c of r.cars) if (!c.isPlayer) st[c.id] = { run: 0, stops: [], maxStop: 0, behind: null, seen: null, passes: [], minSpeed: Infinity, crawls: 0, wasCrawl: false };
  let unlock = null;
  let guard = 0;
  while (guard++ < 100000) {
    if (unlock === null && !P.session.locked) unlock = r.tick;
    if (unlock !== null && r.tick - unlock >= seconds * STEPS) break;
    stepRace(r);
    if (unlock === null) continue;
    for (const c of r.cars) {
      if (c.isPlayer) continue;
      const m = st[c.id];
      const sp = Math.hypot(c.session.car.vx, c.session.car.vy);
      if (!c.finished && !c.ghost) m.minSpeed = Math.min(m.minSpeed, sp);
      const p = drv[c.id].plan;
      if (p.crawl && !m.wasCrawl) m.crawls += 1;
      m.wasCrawl = p.crawl;
      const counting = !c.finished && !c.ghost && sp < STOP_V;
      if (counting) {
        m.run += 1;
        if (m.run === STOP_MIN) m.cur = { at: (r.tick - unlock) / STEPS, s: c.session.s, ...classify(r, c) };
      } else {
        if (m.run >= STOP_MIN) { m.cur.len = m.run / STEPS; m.stops.push(m.cur); m.maxStop = Math.max(m.maxStop, m.cur.len); }
        m.run = 0;
      }
      // 멈춘 플레이어 차 지나가기 (같은 랩 기준: 코스 방향 상대 거리 부호가 앞 → 뒤로 바뀜)
      const ds = deltaS(track, c.session.s, P.session.s);
      if (ds > 0 && ds < 80 && m.seen === null) m.seen = r.tick;
      if (m.behind && ds < 0 && ds > -40) { m.passes.push({ at: (r.tick - unlock) / STEPS, detectToPass: m.seen === null ? null : (r.tick - m.seen) / STEPS }); m.seen = null; m.behind = false; }
      else if (ds > 0 && ds < 80) m.behind = true;
      else if (ds > 200) { m.behind = false; m.seen = null; }
    }
  }
  for (const c of r.cars) { const m = st[c.id]; if (m && m.run >= STOP_MIN) { m.cur.len = m.run / STEPS; m.stops.push(m.cur); m.maxStop = Math.max(m.maxStop, m.cur.len); } }
  const contacts = r.contact.log.filter((e) => e.type === 'start');
  const cars = r.cars.filter((c) => !c.isPlayer).map((c) => {
    const m = st[c.id];
    return {
      id: c.id, laps: c.session.lap, maxStop: +m.maxStop.toFixed(2), stops: m.stops.length,
      freeStops: m.stops.filter((x) => x.kind === 'free').length, blockedStops: m.stops.filter((x) => x.kind === 'blocked').length,
      otherStops: m.stops.filter((x) => x.kind === 'other').length,
      minKmh: +(m.minSpeed * 3.6).toFixed(1), passes: m.passes.length, crawls: m.crawls,
      detectToPass: m.passes.map((x) => x.detectToPass === null ? null : +x.detectToPass.toFixed(2)),
      contacts: contacts.filter((e) => e.a === c.id || e.b === c.id).length,
      spins: c.spin.count, recoveries: c.session.recoveries, grass: 0,
      stopList: m.stops.map((x) => ({ at: +x.at.toFixed(2), len: +x.len.toFixed(2), kind: x.kind, by: x.by ?? null, s: +x.s.toFixed(0) })),
    };
  });
  const all = (k) => cars.reduce((a, c) => a + c[k], 0);
  return {
    difficulty, seconds, maxStop: Math.max(...cars.map((c) => c.maxStop)), stops: all('stops'), freeStops: all('freeStops'),
    blockedStops: all('blockedStops'), otherStops: all('otherStops'), passes: all('passes'), contacts: contacts.length,
    spins: all('spins'), recoveries: all('recoveries'), laps: cars.map((c) => c.laps), cars,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const secs = Number(process.argv[2]) || 180;
  const json = process.argv.includes('--json');
  const pass = process.argv.includes('--no-dodge') ? { ...AI_PASS, dodge: 0 } : AI_PASS; // 선제 우회 끔 = v0.2.45 규칙 (수정 전 비교)
  const out = ['easy', 'normal', 'hard'].map((d) => measure(d, secs, { pass }));
  if (json) console.log(JSON.stringify(out, null, 1));
  else for (const o of out) {
    console.log(`\n== ${o.difficulty} ${o.seconds}초 (신호 뒤) — 최장 정지 ${o.maxStop}s, 정지 ${o.stops}회(빈 옆 ${o.freeStops} / 막힘 ${o.blockedStops} / 기타 ${o.otherStops}), 우회 통과 ${o.passes}, 접촉 ${o.contacts}, 스핀 ${o.spins}, 복구 ${o.recoveries}, 랩 ${o.laps.join(',')}`);
    for (const c of o.cars) console.log(`  ${c.id}: 랩 ${c.laps} 최장 ${c.maxStop}s 정지 ${c.stops}(빈옆 ${c.freeStops}/막힘 ${c.blockedStops}/기타 ${c.otherStops}) 최저 ${c.minKmh}km/h 통과 ${c.passes} 우회시작 ${c.crawls} 감지→통과 ${c.detectToPass.join('/')} 접촉 ${c.contacts} 스핀 ${c.spins} 복구 ${c.recoveries} ${c.stopList.map((x) => `[${x.at}s ${x.len}s ${x.kind}${x.by ? ' ' + x.by : ''}]`).join(' ')}`);
  }
}
