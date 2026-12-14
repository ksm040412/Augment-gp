// 출발 신호등 그리기 (2-1b, 화면 좌표). 그리기만 하고 상태를 바꾸지 않는다.
// lights = lightsAt(race) 결과 { phase: 'grid'|'lights'|'go', lit, goTick }, tick = 지금 경기 순번
const GO_SHOW_TICKS = 90; // 불이 꺼진 뒤 '출발!'을 1.5초 보여 준다 (제안)

export function drawStartLights(ctx, width, height, lights, tick) {
  if (!lights) return null;
  const showGo = lights.phase === 'go' && lights.goTick > 0 && tick - lights.goTick < GO_SHOW_TICKS;
  if (lights.phase === 'go' && !showGo) return null;
  const n = 5, r = 17, gap = 12;
  const text = showGo ? '출발!' : '신호가 모두 꺼지면 출발 · 지금은 차가 움직이지 않음';
  ctx.save();
  ctx.font = 'bold 15px system-ui, sans-serif';
  const lightsW = n * (2 * r) + (n - 1) * gap + 36;
  const boxW = Math.max(lightsW, ctx.measureText(text).width + 32), boxH = 2 * r + 52;
  const x0 = (width - boxW) / 2, y0 = 70; // 상단 버튼 줄(약 60px) 아래
  ctx.fillStyle = 'rgba(8,12,18,0.82)';
  ctx.fillRect(x0, y0, boxW, boxH);
  for (let i = 0; i < n; i++) {
    const cx = (width - lightsW) / 2 + 18 + r + i * (2 * r + gap), cy = y0 + 14 + r;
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
  ctx.fillStyle = showGo ? '#3ad1b0' : '#e8eef4';
  ctx.fillText(text, width / 2, y0 + 2 * r + 24);
  ctx.restore();
  return { lit: lights.lit, label: showGo ? 'go' : 'wait' };
}
