import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createRace } from '../js/sim/race.js';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createSeasonGrid } from '../js/sim/season-grid.js';
import { teamOf } from '../js/sim/teams.js';
import { RIVAL_LIVERIES } from '../js/render/3d/car-livery.js';
import { buildMinimapGeometry, createRaceMinimap } from '../js/ui/race-minimap.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);

test('미니맵은 하버 링 전체를 같은 축척·같은 축 방향으로 닫아 그린다', () => {
  const g = buildMinimapGeometry(track);
  assert.equal(g.path.match(/[ML]/g).length, track.count);
  assert.ok(g.path.startsWith(`M${g.x(track.xs[0])} ${g.y(track.ys[0])}L`) && g.path.endsWith('Z'));
  for (let i = 0; i < track.count; i++) {
    const edge = track.hw[i] + track.grass;
    assert.ok(g.x(track.xs[i]-edge) >= 9 && g.x(track.xs[i]+edge) <= g.width-9);
    assert.ok(g.y(track.ys[i]-edge) >= 9 && g.y(track.ys[i]+edge) <= g.height-9);
  }
  assert.ok(g.x(100)>g.x(0) && g.y(100)>g.y(0));
  assert.ok(Math.abs(g.x(100)-g.x(0) - (g.y(100)-g.y(0))) < 0.02);
});

test('한 개 출발·결승 마크의 중심과 각도는 실제 s=0 선에 맞는다', () => {
  const g = buildMinimapGeometry(track), p = poseAt(track, 0);
  assert.equal(g.finish.x,g.x(p.x));
  assert.equal(g.finish.y,g.y(p.y));
  assert.ok(Math.abs(g.finish.degrees - p.heading*180/Math.PI) <= 0.005);
});

const fakeNode = tag => ({
  tag, children: [], attrs: new Map(), writes: 0, hidden: false,
  append(...items) { this.children.push(...items); },
  setAttribute(k,v) { this.attrs.set(k,String(v)); this.writes++; },
  toggleAttribute(k,on) { if (on) this.attrs.set(k,''); else this.attrs.delete(k); this.writes++; },
});
const withDom = run => {
  const prev = globalThis.document;
  globalThis.document = { createElement:fakeNode,createElementNS:(_,tag)=>fakeNode(tag) };
  try { run(); } finally { globalThis.document = prev; }
};

test('같은 실제 위치의 8대 ID는 바뀌지 않고 플레이어를 위에 그린다', () => withDom(() => {
  const race = createRace(track,{order:createSeasonGrid(42)});
  const map = createRaceMinimap(track,race), g=buildMinimapGeometry(track);
  const p = {x:100,y:-10,heading:-Math.PI/2};
  const rs = race.cars.filter(c=>!c.isPlayer).map(c=>({id:c.id,...p}));
  assert.equal(map.node.hidden,true);
  map.update(p,rs,false);
  assert.equal(map.node.hidden,false);
  const markers = map.node.children[1].children.filter(n=>n.attrs.has('data-car-id'));
  assert.deepEqual(markers.map(n=>n.attrs.get('data-car-id')),race.cars.map(c=>c.id));
  for (const rival of markers.slice(0,7)) {
    assert.equal(rival.attrs.get('transform'),`translate(${g.x(p.x)} ${g.y(p.y)})`);
    const id = rival.attrs.get('data-car-id');
    assert.deepEqual(rival.children.map(n=>n.tag), ['circle','title']);
    assert.equal(rival.children[0].attrs.get('r'), '2.55');
    assert.equal(rival.children[0].attrs.get('fill'), RIVAL_LIVERIES[id].slots.body);
    assert.equal(rival.children[1].children[0], teamOf(id).name);
  }
  assert.equal(markers.at(-1).children[0].attrs.get('fill'),'#00CCCA');
  assert.equal(markers.at(-1).attrs.get('transform'),`translate(${g.x(p.x)} ${g.y(p.y)}) rotate(-90)`);
  const writes = markers.map(n=>n.writes);
  map.update(p,rs,false);
  assert.deepEqual(markers.map(n=>n.writes),writes);
}));

test('결승 뒤 AI가 더 진행할 때 그리기용 이전 자세 대신 실제 차량 상태를 읽는다', () => withDom(() => {
  const race = createRace(track,{order:createSeasonGrid(1)});
  const map = createRaceMinimap(track,race), g=buildMinimapGeometry(track);
  const rival = race.cars[0], player = race.cars.at(-1);
  Object.assign(rival.session.car,{x:150,y:-150,heading:0});
  Object.assign(player.session.car,{x:120,y:140,heading:Math.PI});
  rival.finished = true;
  player.finished = true;
  map.update(null,null,true);
  const markers=map.node.children[1].children.filter(n=>n.attrs.has('data-car-id'));
  assert.equal(markers[0].attrs.get('transform'),`translate(${g.x(150)} ${g.y(-150)})`);
  assert.ok(markers[0].attrs.has('data-finished'));
  assert.equal(markers.at(-1).attrs.get('transform'),`translate(${g.x(120)} ${g.y(140)}) rotate(180)`);
}));
