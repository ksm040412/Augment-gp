// 3D 그리기 부담 측정 (docs/RENDER-SPEED.md). 화면·경기 파일을 바꾸지 않는다: 시험용으로 가로챈 view3d.js 에서만
// 실시간 고리를 멈추고, 정해 둔 자리에 8대를 놓고 그린다. 후방 거울은 항상 새로 그린다(가장 무거운 장).
//   node tests/render-speed.check.mjs [코스 ID …]
//   AGP_RS_ROOT=<이전 버전 폴더>  다른 버전 측정      AGP_RS_OUT=<폴더>  결과·캡처 저장 (기본 /tmp/render-speed)
//   AGP_RS_STEP=5                 한 바퀴 표본 간격 m   AGP_RS_PARTS=1     물체별 비용      AGP_RS_SHOTS=1  캡처
//   AGP_RS_BASE=<이전 결과 폴더>  서킷마다 이전보다 무거워지지 않았는지 검사
// 이 환경의 WebGL 은 소프트웨어라 시간은 같은 컴퓨터 안의 전후 비교용이다. 실기기 성능이 아니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ROOT } from '../tools/app-files.mjs';
import { openSite, browserArgs } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const IDS = ['harbor-ring', 'aero-field', 'ridge-park', 'copper-works', 'salt-run', 'crescent-bay', 'red-quarry', 'lumen-city', 'glass-gate', 'meridian-gp'];
const ids = process.argv.slice(2).length ? process.argv.slice(2) : IDS;
assert.ok(ids.every((id) => IDS.includes(id)), '코스 ID 확인: ' + ids);
const root = resolve(process.env.AGP_RS_ROOT || ROOT), out = resolve(process.env.AGP_RS_OUT || '/tmp/render-speed');
const STEP = Number(process.env.AGP_RS_STEP || 5), PARTS = process.env.AGP_RS_PARTS === '1', SHOTS = process.env.AGP_RS_SHOTS === '1';

// 그래픽 카드로 넘어간 양을 센다: 텍스처·정점 바이트, 새 셰이더 수
function meter() {
  const P = WebGL2RenderingContext.prototype, m = window.__meter = { tex: 0, buf: 0, links: 0, texUp: 0, bufUp: 0, draws: 0 };
  const size = new WeakMap(), bound = new Map(), bytes = (f) => ({ 0x8D88: 8, 0x881A: 8, 0x8814: 16, 0x8229: 1, 0x822B: 2, 0x8C3A: 4 })[f] ?? 4;
  const wrap = (name, f) => { const old = P[name]; P[name] = function (...a) { f.call(this, a); return old.apply(this, a); }; };
  const set = (key, n, kind) => { if (!key) return; m[kind] += n - (size.get(key) ?? 0); size.set(key, n); };
  const face = (t) => (t >= 0x8515 && t <= 0x851A ? 0x8513 : t);
  wrap('bindTexture', ([t, x]) => bound.set(t, x));
  wrap('texStorage2D', ([t, levels, f, w, h]) => { let n = 0; for (let i = 0; i < levels; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * bytes(f); set(bound.get(t), n * (t === 0x8513 ? 6 : 1), 'tex'); });
  wrap('texImage2D', (a) => { const t = bound.get(face(a[0])); if (a.length >= 9 && a[1] === 0 && t && a[3] > 1) { const n = a[3] * a[4] * bytes(a[2]); set(t, face(a[0]) === a[0] ? n : (size.get(t) ?? 0) + n, 'tex'); } });
  wrap('texSubImage2D', (a) => { m.texUp += a.length >= 9 ? a[4] * a[5] * 4 : (a[6]?.width ?? 0) * (a[6]?.height ?? 0) * 4; });
  wrap('deleteTexture', ([x]) => set(x, 0, 'tex'));
  wrap('bindBuffer', ([t, x]) => bound.set(t, x));
  wrap('bufferData', ([t, d]) => { const n = typeof d === 'number' ? d : d?.byteLength ?? 0; m.bufUp += n; set(bound.get(t), n, 'buf'); });
  wrap('bufferSubData', ([, , d, , len]) => { m.bufUp += len ? len * (d.BYTES_PER_ELEMENT ?? 1) : d?.byteLength ?? 0; });
  wrap('deleteBuffer', ([x]) => set(x, 0, 'buf'));
  wrap('linkProgram', () => { m.links++; });
}

const api = `
  window.__rs={freeze:false,now:5000,
    // 세는 동안은 같은 비율의 작은 화면: 호출·삼각형·JS 는 그대로이고 소프트웨어 색칠만 줄어든다
    small(on){scene.resize(on?320:innerWidth,on?180:innerHeight,1);},
    async open(){
      this.freeze=true;this.small(true);
      const {poseAt}=await import('../sim/track.js');this.poseAt=poseAt;
      const q=drive.poses();this.grid={own:{...q.cur},others:drive.others().map(o=>({id:o.id,...o.cur,steer:o.curSteer,roll:o.curRoll,ghost:!!o.ghost}))};
      if(![this.grid.own,...this.grid.others].every(o=>Number.isFinite(o.x+o.y+o.heading)))throw Error('출발 자리를 읽지 못함');
      this.ids=this.grid.others.map(o=>o.id);
    },
    // gaps: 내 차 기준 다른 차 7대의 앞뒤 거리 (m)
    place(s,gaps,sway=1){
      const p=this.poseAt(track,s);this.own={x:p.x,y:p.y,heading:p.heading};
      this.others=gaps.map((d,i)=>{const q=this.poseAt(track,s+d),u=q.halfWidth*[-.45,.42,-.12,.38,-.4,.35,-.15][i]*sway;
        return {id:this.ids[i],x:q.x-Math.sin(q.heading)*u,y:q.y+Math.cos(q.heading)*u,heading:q.heading,steer:0,roll:0,ghost:false};});
    },
    start(){this.own=this.grid.own;this.others=this.grid.others;},
    draw(kind,dt=0){
      if(scene.view!==kind)scene.setView(kind);
      this.now+=100;const m=window.__meter,a={...m},h=canvas.height,t=performance.now();
      scene.frame(dt,{fps:20,now:this.now,box:{x:13,y:Math.max(0,h-90),width:232,height:77}});
      const ms=performance.now()-t,s=scene.stats(),r=s.rearMirror;
      if(!r?.updated)throw Error('후방 거울이 새로 그려지지 않음');
      return {calls:s.calls+r.extraCalls,triangles:s.triangles+r.extraTriangles,mirrorCalls:r.extraCalls,mirrorTriangles:r.extraTriangles,
        ms,links:m.links-a.links,texUp:m.texUp-a.texUp,bufUp:m.bufUp-a.bufUp};
    },
    finish(){const gl=scene.renderer.getContext();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));},
    // 같은 장면을 여러 번: JS 가 명령을 만드는 시간만 (그래픽 처리가 끝난 뒤 다시 잰다)
    time(kind,n){const v=[];let r;for(let i=0;i<n;i++){r=this.draw(kind);this.finish();v.push(r.ms);}v.sort((a,b)=>a-b);return {...r,ms:v[n>>1],msLow:v[Math.floor(n*.1)]};},
    parts(kind){
      const R=scene.renderer,old=R.renderBufferDirect,map=new Map();let pass='main';
      const oldTarget=R.setRenderTarget;R.setRenderTarget=function(t,...x){pass=t?'mirror':'main';return oldTarget.call(this,t,...x);};
      R.renderBufferDirect=function(cam,sc,g,mat,o,group){const i=R.info.render,c=i.calls,t=i.triangles;old.call(this,cam,sc,g,mat,o,group);
        const key=pass+'|'+(o.name||o.parent?.name||o.type);const row=map.get(key)??[0,0];row[0]+=i.calls-c;row[1]+=i.triangles-t;map.set(key,row);};
      try{this.draw(kind);}finally{R.renderBufferDirect=old;R.setRenderTarget=oldTarget;}
      return [...map].map(([k,[c,t]])=>[...k.split('|'),c,t]);
    },
    shot(kind){this.small(false);this.draw(kind);this.draw(kind);const p=canvas.toDataURL('image/png');this.small(true);return p;},
    corner(){let best=0;for(let k=0;k<track.count;k++)if(Math.abs(track.curvature[k])>Math.abs(track.curvature[best]))best=k;return track.cum[best];},
    art(){const s=scene.stats(),d=s.artDetail;return {art:s.art,model:d.vehicles.model,cars:d.vehicles.mounted,scenery:d.landscape.courseScenery??'ready'};},
    length:()=>track.length,meter:()=>({...window.__meter,...scene.stats().memory}),
  };
`;
const once = (s, a, b) => { assert.equal(s.split(a).length, 2, '시험용 연결 자리: ' + a); return s.replace(a, b); };
const PACK = [14, 26, 45, 72, -12, -25, -48];
const site = await openSite({ root }), browser = await chromium.launch(browserArgs), all = [];
await mkdir(out, { recursive: true });
try {
  for (const id of ids) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(180000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (/Shader Error|VALIDATE_STATUS false|unavailable/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript(meter);
    await page.route('**/js/ui/view3d.js*', async (route) => {
      const response = await route.fetch(); let src = await response.text();
      src = once(src, '  const resize = () => {', api + '\n  const resize = () => {');
      src = once(src, 'const a = drive.poses().alpha;\n          //', 'if(window.__rs?.others)return window.__rs.others;\n          const a = drive.poses().alpha;\n          //');
      src = once(src, 'const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);', 'if(window.__rs?.own)return window.__rs.own;\n          const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);');
      src = once(src, '  function loop(now) {', '  function loop(now) {\n    if(window.__rs&&(window.__rs.freeze||st.firstFrameMs!==null)){raf=0;return;}');
      await route.fulfill({ response, body: src });
    });
    await page.goto(site.url + '?view=3d&race=1&art=ag07&track=' + id + '&cam=cockpit&rear=1&dpr=1&seasonSeed=9&launchSeed=59', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return (s?.firstFrameMs != null && window.__rs) || s?.status === 'failed'; });
    await page.evaluate(() => __rs.open());
    const [art, ready] = await page.evaluate(() => { const v = []; __rs.start(); for (let i = 0; i < 3; i++) { const t = performance.now(), r = __rs.draw('cockpit'); __rs.finish(); v.push({ ms: performance.now() - t, js: r.ms, links: r.links }); } return [__rs.art(), v]; });
    assert.deepEqual(art, { art: 'ag07', model: 'race-car', cars: 8, scenery: 'ready' }, id + ': 대체 그래픽으로 열렸다. 측정하지 않는다');
    const row = { id, ready, scenes: {} };   // ready: 출발 전 첫 세 장 (셰이더 준비 포함)
    row.first = await page.evaluate(() => ({ ...__rs.meter() }));
    // 출발 자리에서 한 바퀴. 처음 보이는 물체의 업로드가 그대로 드러나도록 가장 먼저 잰다
    row.lap = await page.evaluate(async ([gaps, step]) => {
      const list = [], n = Math.ceil(__rs.length() / step);
      for (let i = 0; i < n; i++) { const s = i * step; __rs.place(s, gaps); const r = __rs.draw('cockpit'); if (i % 8 === 7) { __rs.finish(); await new Promise((ok) => setTimeout(ok)); }
        list.push([s, r.calls, r.triangles, r.mirrorCalls, r.mirrorTriangles, +r.ms.toFixed(2), r.links, r.texUp, r.bufUp]); }
      return list;
    }, [PACK, STEP]);
    // 경기 중 처음 생기는 상황: 셰이더를 그때 만들면 한 장이 길게 멈춘다
    row.events = await page.evaluate(([gaps]) => {
      const list = [], one = (name, kind, set) => { __rs.place(300, gaps); set(); __rs.finish(); const t = performance.now(), r = __rs.draw(kind); __rs.finish(); list.push({ name, ms: performance.now() - t, links: r.links, texUp: r.texUp, bufUp: r.bufUp }); };
      const ghosts = (n) => { __rs.others.slice(0, n).forEach((o) => { o.ghost = true; }); __rs.others[4].ghost = true; };
      one('기준', 'cockpit', () => {}); one('먼 차(앞 140m·뒤 118m)', 'cockpit', () => __rs.place(300, [14, 140, 160, 200, -118.5, -25, -48]));
      one('상대 고스트', 'cockpit', () => ghosts(2)); one('먼 고스트', 'cockpit', () => { __rs.place(300, [14, 140, 160, 200, -118.5, -25, -48]); __rs.others[1].ghost = true; });
      one('T-Cam 전환', 'tcam', () => {}); one('기준', 'cockpit', () => {});
      return list;
    }, [PACK]);
    row.memory = await page.evaluate(() => __rs.meter());
    const corner = await page.evaluate(() => __rs.corner()), worst = row.lap.reduce((a, b) => (b[2] > a[2] ? b : a))[0];
    for (const [name, s] of [['start', null], ['corner', corner], ['worst', worst]]) for (const kind of ['cockpit', 'tcam']) {
      row.scenes[name + '-' + kind] = await page.evaluate(([s, kind, gaps]) => { if (s === null) __rs.start(); else __rs.place(s, gaps); return __rs.time(kind, 31); }, [s, kind, PACK]);
      if (PARTS) row.scenes[name + '-' + kind].parts = await page.evaluate((k) => __rs.parts(k), kind);
      if (SHOTS) await writeFile(join(out, id + '-' + name + '-' + kind + '.png'), Buffer.from((await page.evaluate((k) => __rs.shot(k), kind)).split(',')[1], 'base64'));
    }
    if (process.env.AGP_RS_PROFILE) { // JS 시간이 어디에 쓰이는지 (Chrome 분석기)
      const cdp = await ctx.newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 }); await cdp.send('Profiler.start');
      await page.evaluate((gaps) => { __rs.place(__rs.corner(), gaps); __rs.time('cockpit', 60); }, PACK);
      await writeFile(join(out, id + '.cpuprofile'), JSON.stringify((await cdp.send('Profiler.stop')).profile));
    }
    if (SHOTS) for (let i = 0; i < 6; i++) await writeFile(join(out, id + '-lap' + i + '-cockpit.png'), Buffer.from((await page.evaluate(([i, gaps]) => { __rs.place(__rs.length() * (i + .5) / 6, gaps); return __rs.shot('cockpit'); }, [i, PACK])).split(',')[1], 'base64'));
    assert.deepEqual(errors, [], id + ' 오류');
    all.push(row); await ctx.close();
    await writeFile(join(out, id + '.json'), JSON.stringify(row));
    const max = (k) => Math.max(...row.lap.map((r) => r[k])), S = row.scenes['start-cockpit'], C = row.scenes['corner-cockpit'];
    console.log(`${id}: 출발 ${S.calls}회 ${Math.round(S.triangles)}개 ${S.ms.toFixed(1)}ms · 코너 ${C.calls}회 ${Math.round(C.triangles)}개 ${C.ms.toFixed(1)}ms · 한 바퀴 최대 ${max(1)}회 ${Math.round(max(2))}개 (거울 ${max(3)}회 ${Math.round(max(4))}개) · 텍스처 ${(row.memory.tex / 1048576).toFixed(1)}MB · 정점 ${(row.memory.buf / 1048576).toFixed(1)}MB`);
    const spikes = row.lap.filter((r) => r[6] || r[7] || r[8] > 2e6).map((r) => `${r[0]}m ${r[5]}ms 셰이더${r[6]} 텍스처${(r[7] / 1048576).toFixed(1)} 정점${(r[8] / 1048576).toFixed(1)}MB`);
    console.log('  출발 전 첫 세 장:', ready.map((r) => `${r.ms.toFixed(0)}ms(JS ${r.js.toFixed(0)}) 셰이더${r.links}`).join(' | '));
    console.log('  처음 생기는 상황:', row.events.map((e) => `${e.name} ${e.ms.toFixed(0)}ms 셰이더${e.links}`).join(' | '));
    console.log('  첫 등장이 있던 장:', spikes.length, spikes.slice(0, 40).join(' | '));
    if (process.env.AGP_RS_BASE) {
      const old = JSON.parse(await readFile(join(resolve(process.env.AGP_RS_BASE), id + '.json'), 'utf8'));
      assert.equal(old.lap.length, row.lap.length);
      row.lap.forEach((r, i) => { for (const k of [1, 2]) assert.ok(r[k] <= old.lap[i][k], `${id} ${r[0]}m ${k === 1 ? '호출' : '삼각형'} 증가 ${old.lap[i][k]} → ${r[k]}`); });
      for (const [k, v] of Object.entries(row.scenes)) assert.ok(v.calls <= old.scenes[k].calls && v.triangles <= old.scenes[k].triangles, id + ' ' + k + ' 증가');
      assert.ok(row.memory.tex <= old.memory.tex, id + ' 텍스처 증가');
      console.log('  이전 이하 확인');
    }
  }
} finally { await browser.close(); site.close(); }
