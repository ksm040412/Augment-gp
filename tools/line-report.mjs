// node tools/line-report.mjs before.json after.json > docs/AI-LINE.md
import { readFileSync, writeFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { CAR_SIZE } from '../js/sim/params.js';
const read = path => JSON.parse(readFileSync(path));
const track = buildTrack(read('data/tracks.json').tracks['harbor-ring']);
const pair = process.argv.slice(2, 4).map(read);
const f = (x, digits = 1) => x.toFixed(digits);
const row = a => console.log('| ' + a.join(' | ') + ' |');
const table = a => { row(a); row(a.map(() => '---')); };
const compare = (a, b, digits) => f(a, digits) + ' → ' + f(b, digits);
// 마지막 랩 틱별 [진행 거리, x, y, km/h, 횡거리, 조향, 제동, 가속]. 구간 지정은 하버 링 보고서 전용이다.
const trace = pair.map(data => data.runs.find(r => r.tier === 'top' && r.round === 1 && r.diff === 'normal').trace);
const zones = [[740,900,1140,1], [1190,1240,1340,-1], [1970,2170,2302,1]];
function stats(t, [from, start, end, side]) {
  const zone = t.filter(p => p[0] >= from && p[0] <= end);
  const turn = zone.filter(p => p[0] >= start);
  const brake = zone.find(p => p[6] > 0.05);
  const last = zone.findLastIndex(p => p[6] > 0.05);
  const accel = last < 0 ? null : zone.slice(last + 1).find(p => p[7] > 0.05);
  const apex = turn.reduce((p,q) => p[4]*side > q[4]*side ? p : q);
  return { brake, accel, apex, speeds: [turn[0][3],Math.min(...turn.map(p => p[3])),turn.at(-1)[3]] };
}
console.log(`# 하버 링 AI 주행 비교 · 2-3b-2a

![하버 링 주행선과 페달 입력](images/ai-line.svg)

Codex 개발 세션 자체 측정 · v0.2.49 → v0.2.50 · Node 24 · 60Hz. 1번 그리드에서 같은 차로 단독 6랩 중 2~6랩 평균(초). 잔디·벽 접촉은 전체 6랩의 틱 수, 복구는 횟수다. 조향 전환은 마지막 랩에서 절댓값 0.05를 넘는 입력의 부호 변화다. 정상 코너 전환도 포함한다.

`.trimEnd());
console.log();
table(['라운드','난이도','등급','평균 초','단축 초','조향 전환','잔디/벽/복구 전 → 후']);
const safety = r => [r.grass,r.wall,r.recoveries].join('/');
pair[0].runs.forEach((r,i) => {
  const s = pair[1].runs[i];
  if (s.pace !== r.pace || s.tier !== r.tier || s.diff !== r.diff || s.round !== r.round) throw Error('조건 불일치');
  row([r.round,r.diff,r.tier,compare(r.avg,s.avg,3),f(r.avg-s.avg,3),compare(r.flips,s.flips,0),safety(r)+' → '+safety(s)]);
});
console.log('\n## 1전 보통 상위 AI 6번째 랩\n\n코스 진행 거리 m 기준 측정 구간이다. 첫 제동과 마지막 제동 뒤 첫 가속을 0.05 초과 입력으로 기록했다. 속도는 km/h다. 정점은 회전 구간에서 안쪽 횡변위가 가장 큰 표본이다.\n');
table(['진입~탈출 m','진입','최저','탈출','첫 제동 m','가속 재개 m','새 정점 m']);
for (const z of zones) {
  const [a,b] = trace.map(t => stats(t,z));
  row([z[1]+'~'+z[2], ...a.speeds.map((v,i)=>compare(v,b.speeds[i])),
    ...['brake','accel'].map(key => [a,b].map(x=>x[key]?f(x[key][0]):'없음').join(' → ')),f(b.apex[0])]);
}
// 정상 코너 전환과 미세한 좌우 왕복을 구별하기 위한 보조 지표. 랩 경계도 포함한다.
function changes(t, key) {
  const states = t.map(p => Math.abs(p[key]) > 0.05 ? Math.sign(p[key]) : 0);
  const active = states.flatMap((sign,i) => sign ? [i] : []);
  if (!active.length) return [];
  return active.filter((i,j) => {
    const prev = key === 5 ? active[(j + active.length - 1) % active.length] : (i + t.length - 1) % t.length;
    return states[i] !== states[prev];
  });
}
function quick(t) {
  const turns = changes(t, 5);
  return turns.filter((i,j) => (i - turns[(j + turns.length - 1) % turns.length] + t.length) % t.length <= 30).length;
}
console.log('\n조향 흔들림의 보조 지표로 0.5초 안에 방향을 다시 바꾼 횟수를 센다. 정상 진입을 포함할 수 있다. 마지막 랩의 차폭 여유는 반폭에서 차 중심 횡변위 절댓값과 차폭 절반을 뺀 값이다. 회전한 차체 모서리는 포함하지 않는다.\n');
table(['버전','15조건 빠른 재전환 합계','최소 차폭 여유 m','1전 보통 상위 제동 개시 횟수','가속 개시 횟수']);
pair.forEach(({runs},i) => {
  let room = Infinity;
  for (const r of runs) for (const p of r.trace) {
    room = Math.min(room,poseAt(track,p[0]).halfWidth - Math.abs(p[4]) - CAR_SIZE.width / 2);
  }
  row(['0.2.'+(49+i),runs.reduce((a,r)=>a+quick(r.trace),0),f(room,2),changes(trace[i],6).length,changes(trace[i],7).length]);
});
console.log('\n## AI 8대 10랩\n\n1전 보통 7대와 8번 자리 계수 1 AI, 충돌 켬, 시드 1. 첫 경기 예열 제외 3회 중앙값(경기 전체 계산과 안전 집계 포함, 렌더링 제외). 동일 빌드 4회의 기록과 순서를 비교했다.\n');
table(['버전','완주 순서(car ID)','마지막 완주 초','접촉/스핀','잔디/벽/복구','같은 결과','µs/틱']);
pair.forEach(({races},i)=>{
  const r = races[0];
  const stable = new Set(races.map(({us,...result})=>JSON.stringify(result))).size === 1;
  row(['0.2.'+(49+i),r.order.map(x=>x.slice(4)).join(' '),f(Math.max(...r.times),3),
    r.contacts+'/'+r.spins,safety(r),stable?'예':'아니오',f(races.slice(1).map(x=>x.us).sort((a,b)=>a-b)[1],2)]);
});
console.log(`
초기 비교는 62.43 → 70.22µs/틱이었다. 위 표는 브라우저 종료 뒤 최종 비교다. 측정마다 증감 방향이 달라 실행 시간 개선 여부는 미확정이다.

## 재측정

저장소 루트에서 실행한다. 비교 대상은 같은 자료 구조와 60Hz 설정을 사용한다.

\x60\x60\x60sh
base=$(mktemp -d)
git archive 71dcf3c js data | tar -x -C "$base"
node tools/line-run.mjs "$base" > "$base/before.json"
node tools/line-run.mjs > "$base/after.json"
node tools/line-report.mjs "$base/before.json" "$base/after.json" > docs/AI-LINE.md
\x60\x60\x60
`.trimEnd());

// 실행 코드와 분리된 실제 마지막 랩 궤적. 전체 지도 아래에서 횡거리만 확대한다.
const teal = '#00ccca', white = '#f0f5ff', muted = '#97adbf';
const colors = ['#ff816b','#ffd167','#92ed86'];
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 870" width="1440" height="870">
<title>Harbor Ring — AI racing line, lap 6</title>
<rect width="1440" height="870" fill="#11151b"/>
<g font-family="DejaVu Sans, sans-serif" fill="${white}">`;
function label(x,y,str,size=16,color=white) {
  svg += `<text x="${x}" y="${y}" fill="${color}" font-size="${size}">${str}</text>\n`;
}
function line(points, color, w, dash = '') {
  svg += `<polyline stroke="${color}" stroke-width="${w}" fill="none" ${dash} points="${points.map(([x,y])=>f(x)+','+f(y)).join(' ')}"/>\n`;
}
function mark(x,y,i) {
  const d = ['M-6 -6h12v12h-12z','M0 -9L9 0 0 9 -9 0Z','M-6 -8L9 0 -6 8Z'][i];
  svg += `<path transform="translate(${f(x)} ${f(y)})" d="${d}" fill="${colors[i]}" stroke="#11151b" stroke-width="1.5"/>\n`;
}
label(48,48,'AUGMENT GP   /   HARBOR RING',26);
label(1020,48,'R01    NORMAL    TOP AI    LAP 06',18,teal);
for (const [i,name] of ['0.2.49  Center pursuit','0.2.50  Racing line'].entries()) {
  line([[48+i*280,88],[96+i*280,88]],i?teal:white,3,i?'':'stroke-dasharray="7 4"');
  label(110+i*280,94,name);
}
['Brake','Apex','Exit throttle'].forEach((s,i)=>{mark(870+i*175,88,i);label(890+i*175,94,s);});
const map = (x,y) => [160+1.23*x,168+1.23*y];
for (const side of [-1,1]) {
  const points = Array.from(track.xs,(x,i)=>map(x-side*track.ty[i]*track.hw[i],track.ys[i]+side*track.tx[i]*track.hw[i]));
  line([...points,points[0]],'#748599',1.6);
}
function draw(paths, project, events) {
  line(paths[0].map(project),white,2,'stroke-dasharray="6 4"');
  line(paths[1].map(project),teal,2.6);
  for (const event of events) {
    const pins = [event.brake,event.apex,event.accel];
    pins.forEach((p,i)=>{
      if (!p) return;
      const [x,y] = project(p);
      const close = pins.some(q => {
        if (!q || p === q) return false;
        const [u,v] = project(q);
        return Math.hypot(u-x,v-y) < 20;
      });
      const offset = close ? [-20,0,20][i] : 0;
      if (offset) {
        line([[x,y],[x+offset,y+offset]],colors[i],1.5);
        svg += `<circle cx="${f(x)}" cy="${f(y)}" r="2.5" fill="${colors[i]}"/>`;
      }
      mark(x+offset,y+offset,i);
    });
  }
}
draw(trace, p=>map(p[1],p[2]),zones.map(z=>stats(trace[1],z)));
label(158,140,'START   →',14,muted);
label(560,315,'5-LAP MEAN    /    SECONDS',16,muted);
label(535,366,pair.map(d=>f(d.runs[3].avg,3)).join('   →   '),32);
label(48,596,'LATERAL OFFSET   /   METRES FROM CENTER',17,muted);
zones.forEach((z,i)=>{
  const x = 48+460*i, [lo,,hi] = z;
  label(x,640,['01   HAIRPIN','02   LINK','03   FINAL TURN'][i],18);
  for (const d of [3,0,-3]) {
    const y = 732-d*19;
    line([[x+30,y],[x+420,y]],'#354456',1);
    label(x,y+5,d>0?'+3':d,13,muted);
  }
  const paths = trace.map(t=>t.filter(p=>p[0]>=lo && p[0]<=hi));
  draw(paths,p=>[x+30+390*(p[0]-lo)/(hi-lo),732-19*p[4]],[stats(trace[1],z)]);
  label(x+30,836,lo+' m',14,muted);
  label(x+365,836,hi+' m',14,muted);
});
writeFileSync('docs/images/ai-line.svg',svg+'</g></svg>\n');
