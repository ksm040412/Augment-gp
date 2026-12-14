// 출발 신호등 그리기 (2-1b, 화면 좌표). 그리기만 하고 상태를 바꾸지 않는다.
// lights = lightsAt(race) 결과 { phase: 'grid'|'lights'|'go', lit, goTick }, tick = 지금 경기 순번
const GO_SHOW_TICKS = 90; // 불이 꺼진 뒤 '출발!'을 1.5초 보여 준다 (제안)
import { isCompactScreen, isLowScreen } from './layout.js';
// 작은 화면(제안): 불 크기를 줄이고 안내를 두 줄로 나눠, 왼쪽 위 기록 상자(x 12~262) 오른쪽·상단 버튼 줄 아래에 둔다
const HUD_BOX_RIGHT = 262 + 12; // js/render/drive-hud.js 기록 상자 오른쪽 끝 + 여백

// paused: 일시정지 중이면 신호등은 그대로 두고 안내 문구만 일시정지 안내로 바꾼다 (Codex 3D-0 검토 P2).
// 화면 가운데 일시정지 문구(drive-hud.js)는 이때 그리지 않는다 — 두 문구가 겹치지 않게.
export const PAUSE_TEXT = '일시정지 (▶ 재개 또는 Esc)';
export function drawStartLights(ctx, width, height, lights, tick, paused = false) {
  if (!lights) return null;
  const showGo = lights.phase === 'go' && lights.goTick > 0 && tick - lights.goTick < GO_SHOW_TICKS;
  if (lights.phase === 'go' && !showGo) return null;
  const compact = isCompactScreen(width, height);
  // 세로가 매우 낮은 화면(제안, 예: 667×280): 제동 버튼 위 끝(높이 − 148)보다 위에서 끝나도록 불을 더 작게, 안내를 한 줄로, 상자 위아래 여백을 줄인다
  const low = isLowScreen(width, height);
  const n = 5, r = low ? 10 : compact ? 12 : 17, gap = low ? 6 : compact ? 8 : 12;
  const lines = paused ? (compact && !low ? ['일시정지', '▶ 재개 또는 Esc'] : [PAUSE_TEXT]) : showGo ? ['출발!'] : low ? ['신호가 모두 꺼지면 출발 (지금은 정지)'] : compact ? ['신호가 모두 꺼지면 출발', '지금은 차가 움직이지 않음'] : ['신호가 모두 꺼지면 출발 · 지금은 차가 움직이지 않음'];
  const padTop = low ? 8 : 14, textGap = low ? 16 : 24, padBottom = low ? 24 : 28; // 기본 14·24·28 = 기존 값
  const lineH = compact ? 17 : 0;
  ctx.save();
  ctx.font = `bold ${compact ? 13 : 15}px system-ui, sans-serif`;
  const lightsW = n * (2 * r) + (n - 1) * gap + 36;
  const boxW = Math.max(lightsW, ...lines.map((t) => ctx.measureText(t).width + 32));
  const boxH = 2 * r + textGap + padBottom + (lines.length - 1) * lineH;
  // 기본: 가운데, y 70 (상단 버튼 줄 약 60px 아래). 작은 화면: 기록 상자 오른쪽, y 62 (작은 버튼 줄 54px 아래)
  const x0 = compact ? Math.min(Math.max((width - boxW) / 2, HUD_BOX_RIGHT), width - boxW - 12) : (width - boxW) / 2;
  const y0 = compact ? 62 : 70;
  const cxMid = x0 + boxW / 2;
  ctx.fillStyle = 'rgba(8,12,18,0.82)';
  ctx.fillRect(x0, y0, boxW, boxH);
  for (let i = 0; i < n; i++) {
    const cx = cxMid - lightsW / 2 + 18 + r + i * (2 * r + gap), cy = y0 + padTop + r;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = i < lights.lit ? '#ff2a2a' : '#2a2f36';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0b0e12';
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = paused ? '#ffcf5a' : showGo ? '#3ad1b0' : '#e8eef4';
  lines.forEach((t, i) => ctx.fillText(t, cxMid, y0 + 2 * r + textGap + i * lineH));
  ctx.restore();
  return { lit: lights.lit, label: paused ? 'paused' : showGo ? 'go' : 'wait', box: { x: x0, y: y0, w: boxW, h: boxH } }; // box: 검사용 그린 영역
}
