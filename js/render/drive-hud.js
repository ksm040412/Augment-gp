// 주행 화면 글자 정보 (화면 좌표). 상단: 랩·기록, 하단 가운데: 속도·표면 [PRD 7쪽 화면별 정보].
// 돌려주는 값은 검사용으로 그린 영역이다. 작은 화면(짧은 변 600px 미만, 제안)에서는 작은 글씨 줄을 출발 신호 상자 아래로 내린다.
import { isCompactScreen, isLowScreen } from './layout.js';
import { PAUSE_TEXT } from './start-lights.js';
const fmtTime = (t) => {
  if (t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
};

export function drawDriveHud(ctx, width, height, v) {
  ctx.textBaseline = 'top';
  // 작은 화면에서 세로가 너무 낮으면(예: 667×280) 기록 상자 아래 작은 글씨 3줄이 아래쪽 조작 버튼(css #pads: 여백 20 + 높이 96 = 116px)과 겹친다.
  // 그때만(제안) 3줄을 숨기고 버전·FPS 한 줄을 기록 상자 안에 넣는다. 속도·랩·출발 신호는 그대로다.
  const compact = isCompactScreen(width, height);
  const low = isLowScreen(width, height); // 글씨 줄 끝(164 + 2×13 + 13 = 203)이 왼쪽 조작 버튼 위 끝(높이 − 116)보다 아래가 되는 높이
  const boxH = low ? 128 : 112;
  ctx.fillStyle = 'rgba(12,22,34,0.72)';
  ctx.fillRect(12, 12, 250, boxH);
  ctx.fillStyle = '#e8eef4';
  ctx.font = 'bold 18px system-ui, sans-serif';
  const title = headline(v);
  ctx.fillText(title, 24, 22, 226);
  ctx.font = '15px ui-monospace, Menlo, monospace';
  ctx.fillText(`현재 ${fmtTime(v.started ? v.lapTime : null)}`, 24, 50);
  ctx.fillText(`직전 ${fmtTime(v.lastLap)}`, 24, 72);
  ctx.fillText(`최고 ${fmtTime(v.bestLap)}`, 24, 94);

  // 기본: 12px, 132·150·168 (하단 조작 버튼과 겹치지 않게 위쪽).
  // 작은 화면(제안): 11px, 기록 상자(~124) 아래 164·177·190 — 568×320에서 조향·제동 버튼(위쪽 끝 172~204, 제동 왼쪽 끝 342)과 겹치지 않는 크기
  ctx.font = `${compact ? 11 : 12}px system-ui, sans-serif`;
  ctx.fillStyle = '#8aa0b4';
  if (low) {
    const text = `v${v.version} · ${v.fps} FPS`;
    ctx.fillText(text, 24, 120, 230);
    const w = Math.min(230, ctx.measureText(text).width);
    ctx.textAlign = 'left';
    return drawCenter(ctx, width, height, v, { box: { x: 12, y: 12, w: 250, h: boxH }, info: { x: 24, y: 120, w, h: 13 }, compact, low, title });
  }
  const y0 = compact ? 164 : 132, dy = compact ? 13 : 18;
  // 작은 화면: 오른쪽 조작 버튼 묶음(css #pads: 여백 20 + 96×2 + 간격 14 = 226px) 왼쪽 8px 앞에서 글자를 끝낸다 (넘치면 글자 폭을 줄임)
  const maxW = compact ? Math.max(120, width - 226 - 8 - 14) : Infinity;
  let infoW = 0;
  const line = (text, row) => {
    if (compact) ctx.fillText(text, 14, y0 + row * dy, maxW); else ctx.fillText(text, 14, y0 + row * dy);
    infoW = Math.max(infoW, Math.min(maxW, ctx.measureText(text).width));
  };
  line(`v${v.version} · ${v.stage} · ${v.fps} FPS`, 0);
  if (v.race) line(v.race.setup || `경쟁 차량 ${v.race.rivals}대 = 기본 AI (충돌 없음, 서로 겹쳐 지나감)`, 2);
  if (v.tuning) {
    // 1-2: 비교 기록용으로 지금 설정을 함께 표시한다
    const t = v.tuning;
    line(`카메라 ${v.camera} · 감도 ${t.steerSensitivity.toFixed(1)}× · 제동 ${Math.round(t.brakeScale * 100)}% · 그립 ${Math.round(t.gripScale * 100)}% · 자동 가속 ${v.autoAccel ? '켬' : '끔'}`, 1);
  }
  return drawCenter(ctx, width, height, v, { box: { x: 12, y: 12, w: 250, h: boxH }, info: { x: 14, y: y0, w: infoW, h: 2 * dy + (compact ? 13 : 14) }, compact, low, title });
}

// 기록 상자 첫 줄 (PRD 7쪽 '주행: 상단에 순위·랩').
//   경기(2-1c): 출발 대기 = 칸 번호와 지금 순위, 주행 중 = 'N위/8 · 랩 L/10', 완주 = '완주 N위 · 10랩'
//   단독 주행(1단계): 기존 문구 그대로
export function headline(v) {
  const r = v.race;
  if (r) {
    if (r.finished) return `완주 ${r.position}위 · ${r.laps}랩`;
    if (r.waiting) return `출발 대기 · ${r.slot}번 칸 · ${r.position}위`;
    return `${r.position}위/${r.cars} · 랩 ${Math.min(v.lap + 1, r.laps)}/${r.laps}`;
  }
  return v.started ? `랩 ${v.lap + 1}` : '출발 전: 결승선을 넘으면 1랩 시작';
}

// 속도·잔디·헤어핀·일시정지 안내 (화면 크기와 상관없이 같은 자리)
function drawCenter(ctx, width, height, v, shown) {
  const kmh = Math.round(Math.abs(v.forward) * 3.6);
  ctx.textAlign = 'center';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillStyle = '#e8eef4';
  ctx.fillText(`${kmh}`, width / 2, height - 96);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(v.forward < -0.3 ? 'km/h · 후진' : 'km/h', width / 2, height - 50);
  if (v.surface === 'grass') {
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = '#ffcf5a';
    ctx.fillText('잔디 · 감속 중', width / 2, 76); // 상단 버튼 줄(약 60px) 아래
  }
  if (v.hairpin) {
    // 1-3: 헤어핀 측정 중 / 방금 끝난 기록
    const h = v.hairpin;
    ctx.font = 'bold 16px system-ui, sans-serif';
    if (h.active) {
      ctx.fillStyle = '#ffcf5a';
      ctx.fillText(`헤어핀 측정 중 · 조향 보정 ${h.active.corrections} · 코스 이탈 ${h.active.offTrack}`, width / 2, 128);
    } else if (h.flash) {
      const r = h.flash;
      ctx.fillStyle = r.status === 'ok' ? '#3ad1b0' : '#ffcf5a';
      ctx.fillText(r.status === 'ok'
        ? `헤어핀 #${r.n} ${r.time.toFixed(2)}초 · 조향 보정 ${r.corrections} · 코스 이탈 ${r.offTrack} (완료 ${h.done}회)`
        : `헤어핀 #${r.n} 무효 (${r.status})`, width / 2, 128);
    }
  }
  // 출발 신호 상자가 보이는 동안에는 신호 상자 안 문구가 일시정지 안내를 대신한다 (v.pauseInLights) — 가운데 문구를 겹쳐 그리지 않는다
  shown.pauseBox = null;
  if (v.paused && !v.pauseInLights) {
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = '#ffcf5a';
    ctx.fillText(PAUSE_TEXT, width / 2, 102);
    const pw = ctx.measureText(PAUSE_TEXT).width;
    shown.pauseBox = { x: width / 2 - pw / 2, y: 102, w: pw, h: 22 }; // 검사용 그린 영역
  }
  ctx.textAlign = 'left';
  return shown;
}
