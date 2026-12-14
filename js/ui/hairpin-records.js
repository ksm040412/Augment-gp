// 1-3 헤어핀 기록 화면과 복사용 글. 기록 하나 = 경기 쪽 측정(js/sim/hairpin.js) + 화면 쪽 정보(기기·카메라·자동 가속).
import { summarizeRuns } from '../sim/hairpin.js';

const STATUS = { ok: '완료', '복구': '무효(복구)', '조절 변경': '무효(조절 변경)', '역주행': '무효(뒤로 감)' };
const f1 = (v) => v.toFixed(1);
const f2 = (v) => v.toFixed(2);

export function settingsText(rec) {
  const t = rec.tuning;
  return `${t.steerSensitivity.toFixed(1)}× · ${Math.round(t.brakeScale * 100)}% · ${Math.round(t.gripScale * 100)}%`;
}

// 같은 기기·카메라·설정·자동 가속끼리 묶는 이름
export function groupKey(rec) {
  return `${rec.device} · ${rec.camera} · 감도/제동/그립 ${settingsText(rec)} · 자동 가속 ${rec.autoAccel}`;
}

export function groupSummaries(records) {
  const groups = new Map();
  for (const r of records) {
    const k = groupKey(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return [...groups].map(([key, rs]) => ({ key, tries: rs.length, records: rs, summary: summarizeRuns(rs) }));
}

// 이탈 위치: '회전 바깥쪽 935m' 처럼 구역·쪽·코스 위치(m). 없으면 '-'
export function offTrackText(rec) {
  const at = rec.offTrackAt || [];
  return at.length ? at.map((e) => `${e.zone} ${e.side} ${Math.round(e.s)}m`).join(' · ') : '-';
}

// 완료 기록의 이탈을 구역별로 센다 (구역 순서는 처음 나온 순서)
export function offTrackByZone(records, zones) {
  const count = new Map((zones || []).map((z) => [z.name, 0]));
  for (const r of records) if (r.status === 'ok') for (const e of r.offTrackAt || []) count.set(e.zone, (count.get(e.zone) || 0) + 1);
  return [...count].map(([zone, n]) => `${zone} ${n}`).join(' · ');
}

export function rowCells(rec) {
  const ok = rec.status === 'ok';
  return [
    String(rec.n), rec.device, rec.camera, settingsText(rec), rec.autoAccel,
    ok ? f2(rec.time) : '-', String(rec.corrections), String(rec.offTrack), offTrackText(rec), String(rec.wallHits), f1(rec.grassTime),
    `${Math.round(rec.entryKmh)}/${Math.round(rec.minKmh)}`, STATUS[rec.status] || rec.status,
  ];
}

export const HEADERS = ['번호', '기기', '카메라', '감도·제동·그립', '자동 가속', '시간(초)', '조향 보정', '코스 이탈', '이탈 위치', '벽', '잔디(초)', '진입/최저 km/h', '상태'];

export function recordsText(records, { version, section }) {
  const lines = [`증강 GP v${version} · ${section.name}(${section.startS}~${section.endS}m) 기록`];
  lines.push(HEADERS.join(' | '));
  for (const r of records) lines.push(rowCells(r).join(' | '));
  if (records.length === 0) lines.push('(아직 기록 없음)');
  for (const g of groupSummaries(records)) {
    const s = g.summary;
    lines.push(s
      ? `[요약] ${g.key}: 시도 ${g.tries}회 중 완료 ${s.runs}회, 평균 ${f2(s.time)}초(최고 ${f2(s.best)}), 조향 보정 평균 ${f1(s.corrections)}, 코스 이탈 평균 ${f1(s.offTrack)}(${offTrackByZone(g.records, section.zones)}), 벽 평균 ${f1(s.wallHits)}`
      : `[요약] ${g.key}: 시도 ${g.tries}회, 완료 0회`);
  }
  return lines.join('\n');
}

// 화면 표 그리기 (textContent 만 사용)
export function renderRecordsTable(table, records) {
  table.textContent = '';
  const head = table.createTHead().insertRow();
  for (const h of HEADERS) { const th = document.createElement('th'); th.textContent = h; head.appendChild(th); }
  const body = table.createTBody();
  for (const r of [...records].reverse()) {
    const tr = body.insertRow();
    if (r.status !== 'ok') tr.className = 'invalid';
    for (const c of rowCells(r)) tr.insertCell().textContent = c;
  }
}
