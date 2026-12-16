// 코스와 차 그리기. 좌표는 m 단위 (applyCamera 뒤에 호출).
import { CAR_SIZE } from '../sim/params.js';
import { poseAt } from '../sim/track.js';

const COLORS = { sea: '#0e2a3d', grass: '#2e6a3c', asphalt: '#3a3f47', edge: '#e9eef2', wall: '#c6d0d9', cp: 'rgba(255,255,255,0.10)' };

function ringPath(track, offset) {
  const { count, xs, ys, tx, ty } = track;
  const path = new Path2D();
  for (const side of [1, -1]) {
    for (let i = 0; i < count; i++) {
      const o = offset(i) * side;
      const x = xs[i] - ty[i] * o, y = ys[i] + tx[i] * o;
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    }
    path.closePath();
  }
  return path;
}

function linePath(track, offset) {
  const { count, xs, ys, tx, ty } = track;
  const path = new Path2D();
  for (let i = 0; i <= count; i++) {
    const j = i % count, o = offset(j);
    const x = xs[j] - ty[j] * o, y = ys[j] + tx[j] * o;
    if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
  }
  return path;
}

export function prepareTrackView(track) {
  const hw = (i) => track.hw[i];
  const outer = (i) => track.hw[i] + track.grass;
  return {
    grass: ringPath(track, outer),
    asphalt: ringPath(track, hw),
    edges: [linePath(track, hw), linePath(track, (i) => -hw(i))],
    walls: [linePath(track, outer), linePath(track, (i) => -outer(i))],
  };
}

export function drawTrack(ctx, track, view) {
  ctx.fillStyle = COLORS.grass;
  ctx.fill(view.grass, 'evenodd');
  ctx.fillStyle = COLORS.asphalt;
  ctx.fill(view.asphalt, 'evenodd');
  ctx.lineWidth = 0.35;
  ctx.strokeStyle = COLORS.edge;
  for (const p of view.edges) ctx.stroke(p);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = COLORS.wall;
  for (const p of view.walls) ctx.stroke(p);

  // 체크포인트(흐리게)와 결승선(체크무늬)
  const { xs, ys, tx, ty, hw, checkpoints, length, count } = track;
  ctx.lineWidth = 0.4;
  ctx.strokeStyle = COLORS.cp;
  checkpoints.forEach((s, k) => {
    if (k === 0) return;
    const i = Math.min(count - 1, Math.round((s / length) * count));
    ctx.beginPath();
    ctx.moveTo(xs[i] - ty[i] * hw[i], ys[i] + tx[i] * hw[i]);
    ctx.lineTo(xs[i] + ty[i] * hw[i], ys[i] - tx[i] * hw[i]);
    ctx.stroke();
  });
  const n = Math.round(hw[0] * 2 / 1.5);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < n; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#111' : '#f5f5f5';
      const off = -hw[0] + c * (2 * hw[0] / n), along = r * 1.5;
      const bx = xs[0] + tx[0] * along - ty[0] * off, by = ys[0] + ty[0] * along + tx[0] * off;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.atan2(ty[0], tx[0]));
      ctx.fillRect(0, 0, 1.5, 2 * hw[0] / n);
      ctx.restore();
    }
  }
}

// 1-3 헤어핀 측정 구간의 시작·끝선 (노란 점선, 도로 폭 + 잔디까지)
export function drawSectionMarks(ctx, track, section) {
  ctx.save();
  ctx.strokeStyle = '#ffcf5a';
  ctx.lineWidth = 0.6;
  ctx.setLineDash([1.5, 1.2]);
  for (const sAt of [section.startS, section.endS]) {
    const p = poseAt(track, sAt);
    const i = p.index ?? 0;
    const half = track.hw[i] + track.grass * 0.5;
    const nx = -Math.sin(p.heading), ny = Math.cos(p.heading);
    ctx.beginPath();
    ctx.moveTo(p.x - nx * half, p.y - ny * half);
    ctx.lineTo(p.x + nx * half, p.y + ny * half);
    ctx.stroke();
  }
  ctx.restore();
}

// 1-3c 제동 거리판 (PRD 7쪽 하버 링). 헤어핀 시작점(cornerS) 앞 300·200·100m, 도로 양쪽 잔디 위.
// 그림만 있고 주행 계산에는 영향이 없다.
const BOARD_GAP = 3; // 도로 가장자리에서 떨어진 거리 m (제안)
export function brakeBoardPoints(track, boards) {
  if (!boards) return [];
  const pts = [];
  for (const dist of boards.distances) {
    const p = poseAt(track, boards.cornerS - dist);
    const off = track.hw[p.index] + BOARD_GAP;
    const nx = -Math.sin(p.heading), ny = Math.cos(p.heading); // 진행 방향 오른쪽
    for (const side of [1, -1]) pts.push({ dist, x: p.x + nx * off * side, y: p.y + ny * off * side, heading: p.heading });
  }
  return pts;
}

export function drawBrakeBoards(ctx, points) {
  for (const b of points) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.heading);
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(-1.2, -1.6, 2.4, 3.2);
    ctx.fillStyle = '#d23a2e';
    const n = Math.round(b.dist / 100); // 300m = 줄 3개
    for (let i = 0; i < n; i++) ctx.fillRect(-1.0 + i * 0.75, -1.4, 0.45, 2.8);
    ctx.restore();
  }
}

// 거리 숫자는 화면 좌표로 똑바로 쓴다 (회전형 카메라에서도 읽히게). m: cameraMatrix 결과
export function drawBrakeBoardLabels(ctx, points, m, width, height) {
  const drawn = [];
  ctx.save();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const b of points) {
    const x = m[0] * b.x + m[2] * b.y + m[4], y = m[1] * b.x + m[3] * b.y + m[5];
    if (x < -20 || y < -20 || x > width + 20 || y > height + 20) continue;
    ctx.fillStyle = 'rgba(12,22,34,0.75)';
    ctx.fillRect(x - 16, y - 24, 32, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(b.dist), x, y - 16);
    drawn.push({ dist: b.dist, x, y });
  }
  ctx.restore();
  return drawn;
}

// ghost: 충돌하지 않는 차(2-3a 복구 고스트·완주)는 반투명으로 그린다 (그림 전용)
export const GHOST_ALPHA = 0.4;
export function drawCar(ctx, car, color = '#e8533f', ghost = false) {
  const L = CAR_SIZE.length, W = CAR_SIZE.width;
  ctx.save();
  if (ghost) ctx.globalAlpha = GHOST_ALPHA;
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-L / 2 + 0.2, -W / 2 + 0.25, L, W);
  ctx.fillStyle = '#15181c'; // 바퀴
  for (const [x, y] of [[1.6, -1.05], [1.6, 1.05], [-1.6, -1.1], [-1.6, 1.1]]) ctx.fillRect(x - 0.4, y - 0.25, 0.8, 0.5);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(L / 2, 0);
  ctx.lineTo(L / 2 - 1.2, -0.55);
  ctx.lineTo(-L / 2 + 0.4, -W / 2 + 0.15);
  ctx.lineTo(-L / 2, -W / 2 + 0.15);
  ctx.lineTo(-L / 2, W / 2 - 0.15);
  ctx.lineTo(-L / 2 + 0.4, W / 2 - 0.15);
  ctx.lineTo(L / 2 - 1.2, 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2f2f2'; // 앞날개: 앞뒤 구분
  ctx.fillRect(L / 2 - 0.35, -0.95, 0.3, 1.9);
  ctx.fillStyle = '#1b1f24'; // 운전석
  ctx.fillRect(-0.4, -0.32, 1.0, 0.64);
  ctx.restore();
}
