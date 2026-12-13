// 주행 화면 글자 정보 (화면 좌표). 상단: 랩·기록, 하단 가운데: 속도·표면 [PRD 7쪽 화면별 정보].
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
  ctx.fillText(v.started ? `랩 ${v.lap + 1}` : '출발 전: 결승선을 넘으면 1랩 시작', 24, 22);
  ctx.font = '15px ui-monospace, Menlo, monospace';
  ctx.fillText(`현재 ${fmtTime(v.started ? v.lapTime : null)}`, 24, 50);
  ctx.fillText(`직전 ${fmtTime(v.lastLap)}`, 24, 72);
  ctx.fillText(`최고 ${fmtTime(v.bestLap)}`, 24, 94);

  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#8aa0b4';
  ctx.fillText(`v${v.version} · ${v.stage} · ${v.fps} FPS`, 14, 132); // 하단 조작 버튼과 겹치지 않게 위쪽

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
    ctx.fillText('잔디 · 감속 중', width / 2, 20);
  }
  if (v.paused) {
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = '#ffcf5a';
    ctx.fillText('일시정지 (▶ 재개 또는 Esc)', width / 2, 46);
  }
  ctx.textAlign = 'left';
}
