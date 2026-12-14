// 개발용: 하버 링 연석 배치도(위에서 본 코스 지도)를 docs/images/3d-1-curb-layout.png 로 그린다. 게임 실행에는 필요 없다.
// 실행: node tools/curb-layout.mjs (playwright 가 있는 환경). 연석 계획은 js/render/3d/track-geometry.js curbPlan 결과를 그대로 쓴다.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const R = new URL('..', import.meta.url).pathname; // 저장소 루트
const { buildTrack } = await import(R+'js/sim/track.js');
const G = await import(R+'js/render/3d/track-geometry.js');
const { PALETTE } = await import(R+'js/render/3d/harbor-palette.js');
const t = buildTrack(JSON.parse(readFileSync(R+'data/tracks.json','utf8')).tracks['harbor-ring']);
const plan = G.curbPlan(t), n=t.count;
const b = G.trackBounds(t), pad=130, W=1600, sc=(W-2*pad)/b.w, H=Math.round(b.h*sc+2*pad+120);
const X=(x)=>pad+(x-(b.cx-b.w/2))*sc, Y=(y)=>pad+60+(y-(b.cy-b.h/2))*sc;
const poly=(o)=>{let d='';for(let i=0;i<=n;i++){const k=i%n,p=G.offsetPoint(t,k,typeof o==='function'?o(k):o);d+=(i?'L':'M')+X(p.x).toFixed(1)+','+Y(p.y).toFixed(1);}return d;};
let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="sans-serif"><rect width="100%" height="100%" fill="${PALETTE.sea}"/>`;
svg+=`<path d="${poly(0)}" fill="none" stroke="${PALETTE.grass}" stroke-width="${(2*(7.5+t.grass))*sc}" stroke-linejoin="round"/>`;
svg+=`<path d="${poly(0)}" fill="none" stroke="${PALETTE.asphalt}" stroke-width="${13*sc}" stroke-linejoin="round"/>`;
// 연석: 칸마다 짧은 선, 화면에서 보이도록 실제보다 두껍게(4배) 바깥쪽으로 그림
const EX=4;
for (const run of plan.runs) for (let q=0;q<run.length-1;q++){const i=(run.from+q)%n,j=(i+1)%n,sd=run.side==='right'?1:-1;
  const o=(k)=>sd*(t.hw[k]+1.2*EX/2); const a=G.offsetPoint(t,i,o(i)), c=G.offsetPoint(t,j,o(j));
  svg+=`<line x1="${X(a.x).toFixed(1)}" y1="${Y(a.y).toFixed(1)}" x2="${X(c.x).toFixed(1)}" y2="${Y(c.y).toFixed(1)}" stroke="${q%2?PALETTE.curbWhite:PALETTE.curbRed}" stroke-width="${1.2*EX*sc}"/>`;}
// 결승선
{const p=G.offsetPoint(t,0,-8),q=G.offsetPoint(t,0,8); svg+=`<line x1="${X(p.x)}" y1="${Y(p.y)}" x2="${X(q.x)}" y2="${Y(q.y)}" stroke="#fff" stroke-width="4"/><text x="${X(p.x)+6}" y="${Y(p.y)-10}" fill="#fff" font-size="18">결승선 s=0 →</text>`;}
// 라벨
const role={entry:'진입',apex:'정점',exit:'탈출'};
for (const run of plan.runs){const mid=(run.from+Math.floor(run.length/2))%n, sd=run.side==='right'?1:-1;const p=G.offsetPoint(t,mid,sd*(t.hw[mid]+t.grass+22));
  const lab=run.parts.map(x=>`${x.corner} ${role[x.role]}`).join('+');
  svg+=`<text x="${X(p.x).toFixed(0)}" y="${Y(p.y).toFixed(0)}" fill="#fff" font-size="15" text-anchor="middle" stroke="#003" stroke-width="3" paint-order="stroke">${lab} ${Math.round(run.s)}~${Math.round(run.sEnd%t.length)}m</text>`;}
for (const c of plan.corners){const k=Math.round((c.apexFrom+c.apexTo)/2)%n, sd=c.dir==='right'?1:-1, p=G.offsetPoint(t,k,sd*(t.hw[k]+t.grass+(c.turnDeg>170?220:110)));
  svg+=`<text x="${X(p.x).toFixed(0)}" y="${Y(p.y).toFixed(0)}" fill="#ffe14d" font-size="22" font-weight="bold" text-anchor="middle" stroke="#003" stroke-width="4" paint-order="stroke">${c.id} ${c.dir==='right'?'오른쪽':'왼쪽'} ${Math.round(c.turnDeg)}° R${Math.round(c.minRadius)}</text>`;}
// 진행 방향 화살표
{const p=G.offsetPoint(t,40,0),q=G.offsetPoint(t,70,0);svg+=`<line x1="${X(p.x)}" y1="${Y(p.y)}" x2="${X(q.x)}" y2="${Y(q.y)}" stroke="#ffe14d" stroke-width="3" marker-end="url(#a)"/>`;}
svg=svg.replace('<rect','<defs><marker id="a" markerWidth="10" markerHeight="10" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#ffe14d"/></marker></defs><rect');
svg+=`<text x="${pad}" y="40" fill="#fff" font-size="26" font-weight="bold">하버 링 연석 배치도 (v0.2.12) — 연석 ${plan.runs.length}구간, 코너 ${plan.corners.length}곳</text>`;
svg+=`<text x="${pad}" y="${H-20}" fill="#fff" font-size="16">연석은 보이도록 실제(폭 1.0~1.2m)보다 4배 두껍게 도로 바깥쪽에 그렸다. 실제 연석은 흰 경계선 안쪽(도로 안)에 있다. 노란 화살표 = 진행 방향</text></svg>`;

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const br = await chromium.launch(); const pg = await br.newPage({viewport:{width:W,height:H}});
await pg.setContent(`<html><body style="margin:0">${svg}</body></html>`); await pg.screenshot({path:R+'docs/images/3d-1-curb-layout.png'}); await br.close();
console.log('ok',W,H);
