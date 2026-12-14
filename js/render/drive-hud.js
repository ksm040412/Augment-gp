// 주행 화면 글자 정보 (화면 좌표). 상단: 랩·기록, 하단 가운데: 속도·표면 [PRD 7쪽 화면별 정보].
// 돌려주는 값은 검사용으로 그린 영역이다. 작은 화면(짧은 변 600px 미만, 제안)에서는 작은 글씨 줄을 출발 신호 상자 아래로 내린다.
import { isCompactScreen } from './layout.js';
const fmtTime = (t) => {
  if (t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
};

export function drawDriveHud(ctx, width, height, v) {
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(12,22,34,0.72)';
  ctx.fillRect(12, 12, 250, 112);
  ctx.fillStyle = '#e8eef4';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(v.race && v.race.waiting ? `출발 대기 · ${v.race.slot}번 칸` : v.started ? `랩 ${v.lap + 1}` : '출발 전: 결승선을 넘으면 1랩 시작', 24, 22);
  ctx.font = '15px ui-monospace, Menlo, monospace';
  ctx.fillText(`현재 ${fmtTime(v.started ? v.lapTime : null)}`, 24, 50);
  ctx.fillText(`직전 ${fmtTime(v.lastLap)}`, 24, 72);
  ctx.fillText(`최고 ${fmtTime(v.bestLap)}`, 24, 94);

  // 기본: 12px, 132·150·168 (하단 조작 버튼과 겹치지 않게 위쪽).
  // 작은 화면(제안): 11px, 기록 상자(~124) 아래 164·177·190 — 568×320에서 조향·제동 버튼(위쪽 끝 172~204, 제동 왼쪽 끝 342)과 겹치지 않는 크기
  const compact = isCompactScreen(width, height);
  ctx.font = `${compact ? 11 : 12}px system-ui, sans-serif`;
  ctx.fillStyle = '#8aa0b4';
  const y0 = compact ? 164 : 132, dy = compact ? 13 : 18;
  // 작은 화면: 오른쪽 조작 버튼 묶음(css #pads: 여백 20 + 96×2 + 간격 14 = 226px) 왼쪽 8px 앞에서 글자를 끝낸다 (넘치면 글자 폭을 줄임)
  const maxW = compact ? Math.max(120, width - 226 - 8 - 14) : Infinity;
  let infoW = 0;
  const line = (text, row) => {
    if (compact) ctx.fillText(text, 14, y0 + row * dy, maxW); else ctx.fillText(text, 14, y0 + row * dy);
    infoW = Math.max(infoW, Math.min(maxW, ctx.measureText(text).width));
  };
  line(`v${v.version} · ${v.stage} · ${v.fps} FPS`, 0);
  if (v.race) line(`경쟁 차량 ${v.race.rivals}대 = 테스트용 정지 차량 (AI 아님, 충돌 없음)`, 2);
  if (v.tuning) {
    // 1-2: 비교 기록용으로 지금 설정을 함께 표시한다
    const t = v.tuning;
    line(`카메라 ${v.camera} · 감도 ${t.steerSensitivity.toFixed(1)}× · 제동 ${Math.round(t.brakeScale * 100)}% · 그립 ${Math.round(t.gripScale * 100)}% · 자동 가속 ${v.autoAccel ? '켬' : '끔'}`, 1);
  }
  const shown = { box: { x: 12, y: 12, w: 250, h: 112 }, info: { x: 14, y: y0, w: infoW, h: 2 * dy + (compact ? 13 : 14) }, compact };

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
  if (v.paused) {
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = '#ffcf5a';
    ctx.fillText('일시정지 (▶ 재개 또는 Esc)', width / 2, 102);
  }
  ctx.textAlign = 'left';
  return shown;
}
