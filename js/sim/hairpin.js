// 1-3 헤어핀 구간 측정 (PRD 3쪽: 같은 헤어핀을 두 기기에서 각각 세 번 달리고 조향 보정 횟수와 코스 이탈을 비교한다).
// 경기 결과를 바꾸지 않고 세션 상태를 읽기만 한다. DOM 없음 → 같은 입력이면 같은 기록 (PRD 11쪽).
// 정의는 모두 Claude 제안이다.
//   구간 시작·끝: 정방향으로 시작선(startS)을 넘으면 시작, 끝선(endS)을 넘으면 완료. 넘은 시각은 계산 간격 안에서 보간
//   조향 입력: 조향이 0이거나 반대 방향이었다가 새로 꺾인 횟수
//   조향 보정 횟수: 조향 입력 − 1 (처음 꺾어 들어가는 1번은 보정이 아님, 최소 0)
//   경계: 시작선·끝선을 넘는 계산에서 생긴 조향·이탈·벽 접촉은 구간 안으로 센다
//   코스 이탈: 도로 → 잔디로 나간 횟수. 나간 위치(m)와 구역(제동·회전·출구 등, 코스 데이터)도 적는다 (1-3c)  벽 접촉: 벽에 새로 닿은 횟수.  잔디 시간: 잔디 위에 있던 시간(초)
//   무효: 구간 안에서 복구했거나, 조절값을 바꿨거나, 시작선보다 5m 넘게 뒤로 갔을 때
import { DT } from './params.js';
import { deltaS } from './track.js';

export const HAIRPIN_MAX_RUNS = 30; // 화면에 남기는 기록 수 (제안). 넘으면 오래된 것부터 지운다
const BACK_LIMIT = 5;               // 시작선 뒤로 이만큼(m) 가면 무효 (제안)

export function createHairpinLog(track, section) {
  return {
    track,
    section: {
      name: section.name, startS: section.startS, endS: section.endS, length: deltaS(track, section.startS, section.endS),
      turn: section.turn === 'left' ? 'left' : 'right', // 헤어핀이 꺾이는 방향 → 이탈한 쪽을 안쪽·바깥쪽으로 적는다
      zones: (section.zones && section.zones.length ? section.zones : [{ name: '구간', until: section.endS }]).map((z) => ({ name: z.name, until: z.until })),
    },
    active: null,
    runs: [],
    count: 0,      // 지금까지 끝난(완료·무효) 시도 수. 지워도 줄지 않는다
    lastS: null,
    lastSteer: 0,
    lastSurface: 'asphalt',
    lastWall: Infinity,
    lastRecoveries: 0,
    lastTuningLog: 0,
  };
}

// 구간 시작선에서 얼마나 왔는지로 구역을 정한다 (코스 한 바퀴 경계를 넘어도 맞게)
export function zoneAt(section, track, s) {
  const d = deltaS(track, section.startS, s);
  for (const z of section.zones) if (d < deltaS(track, section.startS, z.until)) return z.name;
  return section.zones[section.zones.length - 1].name;
}

function offTrackPoint(log, session) {
  // lateral 은 진행 방향 오른쪽이 + 다. 오른쪽으로 꺾는 헤어핀이면 오른쪽 = 안쪽
  const right = session.lateral > 0;
  const side = right === (log.section.turn === 'right') ? '안쪽' : '바깥쪽';
  return { s: Math.round(session.s * 10) / 10, zone: zoneAt(log.section, session.track, session.s), side };
}

function crossTime(session, sPrev, sNow, lineS) {
  const ds = deltaS(session.track, sPrev, sNow);
  const before = deltaS(session.track, sPrev, lineS);
  if (!(ds > 0 && before > 0 && before <= ds)) return null;
  return session.time - DT + DT * (before / ds);
}

function finish(log, session, status, endTime) {
  const r = log.active;
  log.active = null;
  log.count += 1;
  const run = Object.freeze({
    n: log.count,
    status,                                   // 'ok' | '복구' | '조절 변경' | '역주행'
    time: status === 'ok' ? endTime - r.startTime : null,
    steerInputs: r.steerInputs,
    corrections: Math.max(0, r.steerInputs - 1),
    offTrack: r.offTrack,
    offTrackAt: Object.freeze(r.offTrackAt.map((e) => Object.freeze(e))),
    wallHits: r.wallHits,
    grassTime: r.grassTime,
    entryKmh: r.entryKmh,
    minKmh: r.minKmh,
    lap: session.lap,
    startTick: r.startTick,
    endTick: session.tick,
    tuning: session.tuning,
  });
  log.runs.push(run);
  if (log.runs.length > HAIRPIN_MAX_RUNS) log.runs.shift();
  return run;
}

// stepSession 직후에 한 번씩 부른다. 이번 계산에서 끝난 기록이 있으면 돌려준다.
export function updateHairpin(log, session) {
  const { section } = log;
  const s = session.s;
  const steer = session.held.steer;
  const kmh = Math.hypot(session.car.vx, session.car.vy) * 3.6;
  const recovered = session.recoveries !== log.lastRecoveries;
  const tuned = session.tuningLog.length !== log.lastTuningLog;
  let done = null;

  if (log.active) {
    const r = log.active;
    if (recovered) done = finish(log, session, '복구');
    else if (tuned) done = finish(log, session, '조절 변경');
    else {
      r.dist += deltaS(session.track, log.lastS, s);
      if (steer !== 0 && (log.lastSteer === 0 || Math.sign(steer) !== Math.sign(log.lastSteer))) r.steerInputs += 1;
      if (session.surface === 'grass' && log.lastSurface !== 'grass') { r.offTrack += 1; r.offTrackAt.push(offTrackPoint(log, session)); }
      if (session.wallContact === 0 && log.lastWall !== 0) r.wallHits += 1;
      if (session.surface === 'grass') r.grassTime += DT;
      r.minKmh = Math.min(r.minKmh, kmh);
      const end = crossTime(session, log.lastS, s, section.endS);
      if (end !== null && r.dist >= section.length - 1) done = finish(log, session, 'ok', end);
      else if (r.dist < -BACK_LIMIT) done = finish(log, session, '역주행');
    }
  } else if (log.lastS !== null && !recovered) {
    const start = crossTime(session, log.lastS, s, section.startS);
    if (start !== null) {
      const over = deltaS(session.track, section.startS, s); // 이번 계산에서 시작선을 넘어 온 거리
      log.active = {
        startTime: start, startTick: session.tick, dist: over,
        // 시작선을 넘는 계산의 조향도 구간 안의 입력으로 센다
        steerInputs: steer !== 0 && (log.lastSteer === 0 || Math.sign(steer) !== Math.sign(log.lastSteer)) ? 1 : 0,
        // 시작선을 넘는 계산에서 새로 생긴 이탈·벽 접촉도 구간 안으로 센다 (Codex v0.1.4 검토 1).
        // 시작선 전부터 잔디·벽에 있었으면 새로 생긴 것이 아니므로 세지 않는다. 끝선을 넘는 계산도 같은 규칙(구간 안).
        offTrack: session.surface === 'grass' && log.lastSurface !== 'grass' ? 1 : 0,
        offTrackAt: session.surface === 'grass' && log.lastSurface !== 'grass' ? [offTrackPoint(log, session)] : [],
        wallHits: session.wallContact === 0 && log.lastWall !== 0 ? 1 : 0,
        grassTime: session.surface === 'grass' ? DT : 0,
        entryKmh: kmh, minKmh: kmh,
      };
    }
  }

  log.lastS = s;
  log.lastSteer = steer;
  log.lastSurface = session.surface;
  log.lastWall = session.wallContact;
  log.lastRecoveries = session.recoveries;
  log.lastTuningLog = session.tuningLog.length;
  return done;
}

export function clearHairpinRuns(log) {
  log.runs.length = 0;
}

// 정상 완료 기록만 모아 평균을 낸다 (key: 묶을 기준 문자열을 돌려주는 함수)
export function summarizeRuns(runs) {
  const ok = runs.filter((r) => r.status === 'ok');
  if (ok.length === 0) return null;
  const avg = (f) => ok.reduce((a, r) => a + f(r), 0) / ok.length;
  return {
    runs: ok.length,
    time: avg((r) => r.time),
    best: Math.min(...ok.map((r) => r.time)),
    corrections: avg((r) => r.corrections),
    offTrack: avg((r) => r.offTrack),
    wallHits: avg((r) => r.wallHits),
  };
}
