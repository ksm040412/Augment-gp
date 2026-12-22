// 2-3c-3: 좌우의 빈 HUD 가장자리만 사용한다. 그림과 버튼은 서로 가리지 않는다.
import { createProximityModel, PROXIMITY } from './proximity-model.js';

const gap = 5;
const isBetween = (a, b, c, d) => a < d && c < b;

// 보기에는 바깥쪽이 먼저다. 좁아 미니맵/후방·페달 사이가 막히면 그 옆으로만 조금 들어온다.
export function proximitySlots(width, height, bar, padBottom, boxes) {
  const w = height >= 340 ? 30 : 24, h = height >= 340 ? 28 : 22;
  const minY = bar.y + bar.height + gap, maxY = height - padBottom - h - gap;
  const nearY = Math.max(minY, Math.min(maxY, height * 0.5 - h / 2));
  const edgeL = bar.x + 4, edgeR = bar.x + bar.width - w - 4;
  const slots = [];
  for (const side of ['left', 'right']) {
    const left = side === 'left';
    const nearest = left ? edgeL : edgeR;
    const minX = left ? edgeL : width * 0.56, maxX = left ? width * 0.44 - w : edgeR;
    // 수직으로 안전한 곳이 같은 x에 있으면 가장자리에 남는다. 없을 때만 다른 x를 알아본다.
    const xs = [nearest, ...boxes.map(b => left ? b.x + b.width + gap : b.x - w - gap)];
    xs.sort((a,b) => Math.abs(a-nearest) - Math.abs(b-nearest));
    let best = null;
    for (const x of xs) {
      if (x < minX || x > maxX) continue;
      const blockers = boxes.filter(b => isBetween(x, x+w, b.x-gap, b.x+b.width+gap));
      const ys = [nearY, minY, maxY, ...blockers.flatMap(b => [b.y-h-gap, b.y+b.height+gap])];
      ys.sort((a,b) => Math.abs(a-nearY) - Math.abs(b-nearY));
      const y = ys.find(v => v >= minY && v <= maxY && blockers.every(b => !isBetween(v,v+h,b.y-gap,b.y+b.height+gap)));
      if (y === undefined) continue;
      best = { x, y, w, h };
      break;
    }
    slots.push(best);
  }
  return slots;
}

const sides = ['left', 'right'], sideText = ['왼쪽','오른쪽'];
const warningText = ['', '뒤쪽 접근', '나란히 주행', '충돌 위험'];

export function createRaceProximityHUD(root, race) {
  let model = createProximityModel(race);
  const playerId = race.cars.find(c=>c.isPlayer)?.id;
  const markers = sides.map(side => {
    const node = document.createElement('span');
    node.className = 'race-proximity';
    node.dataset.side = side;
    node.setAttribute('role','img');
    node.hidden = true;
    root.append(node);
    return node;
  });
  const bar = root.querySelector('#view3d-bar'), pads = root.querySelector('#pads');
  const obstacles = [...root.querySelectorAll('#view3d-left-hud, #view3d-drive, #view3d-lights, #view3d-dash, #pads .cluster button')];
  let dirty = true, slots = [null,null], shown = [PROXIMITY.off,PROXIMITY.off];
  const invalidateLayout = () => { dirty = true; };
  let observer=null;
  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(invalidateLayout);
    for (const node of [bar,...obstacles]) observer.observe(node);
  }
  // Optional UI-only boxes: model geometry, risk and accepted car are unchanged.
  function includeLayoutBoxes(nodes) {
    for(const node of nodes)if(node instanceof Element&&!obstacles.includes(node)){
      obstacles.push(node);
      observer?.observe(node);
    }
    invalidateLayout();
  }
  function update(active) {
    const state = active ? model.sample() : model.clear();
    const blue = active ? race.blueFlags?.get(playerId) : null;
    // 숫자나 차량 위치는 DOM에 쓰지 않는다. 켜질 때나 레이아웃이 바뀔 때만 상자를 잰다.
    if (dirty && (state.left || state.right)) {
      const boxes = obstacles.map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
      const padBottom = pads ? parseFloat(getComputedStyle(pads).paddingBottom) : 20;
      slots = proximitySlots(window.innerWidth, window.innerHeight, bar.getBoundingClientRect(), padBottom, boxes);
      for (let k = 0; k < 2; k++) {
        const slot = slots[k];
        if (slot) Object.assign(markers[k].style, {
          left: `${slot.x}px`, top: `${slot.y}px`, width: `${slot.w}px`, height: `${slot.h}px`,
        });
      }
      dirty = false;
    }
    for (let k = 0; k < 2; k++) {
      const ordinaryRear = state[sides[k]] === PROXIMITY.approach && blue?.id === model.source(sides[k]);
      const risk = slots[k] && !ordinaryRear ? state[sides[k]] : PROXIMITY.off;
      if (risk === shown[k]) continue;
      shown[k] = risk;
      const node = markers[k];
      node.hidden = risk === PROXIMITY.off;
      if (risk) {
        node.dataset.risk = String(risk);
        node.setAttribute('aria-label', `${sideText[k]} ${warningText[risk]}`);
      }
    }
  }
  // 아카데미 전용: 단계마다 새로 만든 경기를 읽게 한다 (일반 경기는 부르지 않는다)
  const setRace = next => { model.clear(); race = next; model = createProximityModel(next); };
  return { invalidateLayout, update, includeLayoutBoxes, setRace };
}
