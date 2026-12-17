// 2-3c-1. 고정 축척 미니맵: 실제 코스·차량을 읽어 그릴 뿐, 경기 계산을 바꾸지 않는다.
import { poseAt } from '../sim/track.js';
import { teamOf } from '../sim/teams.js';
import { LIVERIES, RIVAL_LIVERIES } from '../render/3d/car-livery.js';

const WIDTH = 160, HEIGHT = 74, PAD = 9;
const SVG = 'http://www.w3.org/2000/svg';
const round = n => Math.round(n * 100) / 100;

export function buildMinimapGeometry(track) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (let i = 0; i < track.count; i++) {
    // 도로와 잔디 위 차를 중심선으로 당기거나 화면 가장자리로 자르지 않는다.
    const edge = track.hw[i] + track.grass;
    left = Math.min(left, track.xs[i] - edge); right = Math.max(right, track.xs[i] + edge);
    top = Math.min(top, track.ys[i] - edge); bottom = Math.max(bottom, track.ys[i] + edge);
  }
  const scale = Math.min((WIDTH - PAD * 2) / (right - left), (HEIGHT - PAD * 2) / (bottom - top));
  const originX = (WIDTH - (left + right) * scale) / 2;
  const originY = (HEIGHT - (top + bottom) * scale) / 2;
  const x = metres => round(originX + metres * scale);
  const y = metres => round(originY + metres * scale);
  const points = [];
  for (let i = 0; i < track.count; i++) points.push(`${x(track.xs[i])} ${y(track.ys[i])}`);
  const start = poseAt(track, 0); // 시작과 결승은 같은 s=0 횡단선
  return Object.freeze({
    width: WIDTH, height: HEIGHT, x, y,
    path: `M${points.join('L')}Z`,
    finish: Object.freeze({ x: x(start.x), y: y(start.y), degrees: round(start.heading * 180 / Math.PI) }),
  });
}

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

export function createRaceMinimap(track, race) {
  const geometry = buildMinimapGeometry(track);
  const node = document.createElement('aside');
  node.id = 'view3d-minimap';
  node.hidden = true;
  const header = document.createElement('div');
  header.className = 'race-minimap__header';
  header.setAttribute('aria-hidden', 'true');
  header.textContent = track.name;

  const map = svg('svg', { viewBox: `0 0 ${geometry.width} ${geometry.height}`, role: 'img',
    'aria-label': `${track.name} 미니맵. 청록 화살표는 내 차, A부터 G는 AI 팀, 격자선은 출발·결승선.` });
  const checker = 'minimap-finish-checker';
  map.append(
    svg('defs', {}, svg('pattern', { id: checker, width: 3.2, height: 3.2, patternUnits: 'userSpaceOnUse' },
      svg('rect', { width: 3.2, height: 3.2, fill: '#FFFFFF' }),
      svg('path', { d: 'M0 0h1.6v1.6H0z M1.6 1.6h1.6v1.6h-1.6z', fill: '#101B2C' }))),
    svg('path', { d: geometry.path, class: 'race-minimap__track-edge' }),
    svg('path', { d: geometry.path, class: 'race-minimap__track' }),
    svg('g', { 'data-start-finish': '', transform: `translate(${geometry.finish.x} ${geometry.finish.y}) rotate(${geometry.finish.degrees})` },
      svg('rect', { x: -1.6, y: -5.6, width: 3.2, height: 11.2, fill: `url(#${checker})`,
        stroke: '#101B2C', 'stroke-width': 0.55 }, svg('title', {}, '공용 출발·결승선'))),
  );

  // 시작 그리드가 횡단선을 덮어도 알아볼 수 있도록, 실제 선의 법선 방향에 꼬리표를 연결한다.
  // 차 마커를 밀지 않고, 꼬리표만 지도 안쪽에 다 들어오는 방향을 고른다.
  const f = geometry.finish, angle = f.degrees * Math.PI / 180;
  const nx = -Math.sin(angle), ny = Math.cos(angle), distance = 15;
  const sides = ny > 0 ? [-1, 1] : [1, -1];
  const side = sides.find(sign => {
    const x = f.x + sign * nx * distance, y = f.y + sign * ny * distance;
    return x >= 9 && x <= geometry.width - 9 && y >= 5 && y <= geometry.height - 5;
  }) || sides[0];
  const tagX = round(Math.max(9, Math.min(geometry.width - 9, f.x + side * nx * distance)));
  const tagY = round(Math.max(5, Math.min(geometry.height - 5, f.y + side * ny * distance)));
  map.append(svg('g', { class: 'race-minimap__finish-tag', 'aria-hidden': 'true' },
    svg('line', { x1: f.x, y1: f.y, x2: tagX, y2: tagY }),
    svg('rect', { x: tagX - 8, y: tagY - 4.5, width: 16, height: 9, rx: 2 }),
    svg('text', { x: tagX, y: tagY + 2.4 }, 'S/F')));

  const items = new Map();
  const rivals = race.cars.filter(c => !c.isPlayer);
  const player = race.cars.find(c => c.isPlayer);
  // 차량 ID를 사용하고 출발 칸은 사용하지 않는다. 겹치면 플레이어가 항상 위에 그려진다.
  for (const car of [...rivals, player]) {
    const team = teamOf(car.id);
    const group = svg('g', { 'data-car-id': car.id, class: car.isPlayer ? 'race-minimap__player' : 'race-minimap__rival' });
    if (car.isPlayer) {
      group.append(svg('path', { d: 'M8 0L-5 -4.8L-2 0L-5 4.8Z', fill: LIVERIES.teal.slots.body }, svg('title', {}, '내 차')));
    } else {
      const text = team.name.slice(-1);
      const light = ['car-2', 'car-3', 'car-7'].includes(car.id);
      group.append(svg('circle', { r: 5.35, fill: RIVAL_LIVERIES[car.id].slots.body }),
        svg('text', { y: 2.65, fill: light ? '#111A29' : '#FFFFFF' }, text),
        svg('title', {}, team.name));
    }
    map.append(group);
    items.set(car.id, { car, group, x: NaN, y: NaN, h: NaN, finished: false });
  }
  node.append(header, map);

  function place(item, pose) {
    const x = geometry.x(pose.x), y = geometry.y(pose.y);
    const heading = item.car.isPlayer ? round(pose.heading * 180 / Math.PI) : 0;
    if (x !== item.x || y !== item.y || heading !== item.h) {
      item.x = x; item.y = y; item.h = heading;
      const rotation = item.car.isPlayer ? ` rotate(${heading})` : '';
      item.group.setAttribute('transform', `translate(${x} ${y})${rotation}`);
    }
    if (item.finished !== item.car.finished) {
      item.finished = item.car.finished;
      item.group.toggleAttribute('data-finished', item.finished);
    }
  }
  return {
    node,
    update(playerPose, rivalPoses, settling) {
      if (settling) {
        // 결승 뒤 남은 AI를 기존 결과 화면이 묶음 계산한다. 그동안 3D 장면은 고정이므로 실제 차 상태를 읽는다.
        for (const item of items.values()) place(item, item.car.session.car);
      } else {
        if (!playerPose || !rivalPoses) return;
        for (const pose of rivalPoses) place(items.get(pose.id), pose);
        place(items.get(player.id), playerPose);
      }
      if (node.hidden) node.hidden = false;
    },
  };
}
