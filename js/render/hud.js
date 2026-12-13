// 0단계 확인 화면 그리기. 게임 상태를 바꾸지 않고 그리기만 한다.
import { STEPS } from '../ui/touch-test.js';

const C = { bg: '#0f1b2a', text: '#e8eef4', dim: '#8aa0b4', accent: '#3ad1b0', warn: '#ffcf5a', bar: '#24384f' };

const fmt = (v) => (v < 0 ? '−' : v > 0 ? '+' : ' ') + Math.abs(v).toFixed(2);

function bar(ctx, x, y, w, h, value, min, max, color) {
  ctx.fillStyle = C.bar;
  ctx.fillRect(x, y, w, h);
  const zero = x + ((0 - min) / (max - min)) * w;
  const pos = x + ((value - min) / (max - min)) * w;
  ctx.fillStyle = color;
  ctx.fillRect(Math.min(zero, pos), y, Math.abs(pos - zero), h);
}

export function drawHud(ctx, width, height, v) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, width, height);

  const x = Math.max(24, width * 0.28);
  const w = Math.min(420, width - x - 24);
  let y = 36;

  ctx.textBaseline = 'top';
  ctx.fillStyle = C.text;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('증강 GP', x, y);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = C.accent;
  ctx.fillText(`v${v.version} · ${v.stage}`, x, y + 34);
  y += 72;

  ctx.font = '15px ui-monospace, Menlo, monospace';
  const rows = [
    ['조향', v.input.steer, -1, 1],
    ['가속', v.input.throttle, 0, 1],
    ['제동', v.input.brake, 0, 1],
  ];
  for (const [name, val, min, max] of rows) {
    ctx.fillStyle = C.text;
    ctx.fillText(`${name} ${fmt(val)}`, x, y);
    bar(ctx, x + 130, y + 2, w - 130, 14, val, min, max, C.accent);
    y += 28;
  }

  ctx.fillStyle = C.dim;
  ctx.fillText(`누른 손가락 ${v.pointers}개 · 계산 ${v.tick}회 · ${v.fps} FPS`, x, y + 4);
  y += 30;
  if (v.paused) {
    ctx.fillStyle = C.warn;
    ctx.fillText('일시정지 중 (⏸ 버튼 또는 Esc로 재개)', x, y);
  }
  y += 34;

  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = C.text;
  ctx.fillText('멀티터치 확인', x, y);
  y += 26;
  ctx.font = '15px system-ui, sans-serif';
  STEPS.forEach((label, i) => {
    const last = i === STEPS.length - 1;
    const doneRow = i < v.testStep || (last && v.testStep === i);
    ctx.fillStyle = doneRow ? C.accent : i === v.testStep ? C.warn : C.dim;
    const mark = last && doneRow ? '' : doneRow ? '✔ ' : i === v.testStep ? '▶ ' : '  ';
    ctx.fillText(mark + label, x, y);
    y += 24;
  });
  if (v.testReleased) {
    ctx.fillStyle = C.dim;
    ctx.fillText(`(먼저 뗀 쪽: ${v.testReleased})`, x, y + 4);
  }
}
