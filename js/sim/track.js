// 코스 계산. 화면·DOM 없이 실행된다 (PRD 8·11쪽).
// 단위는 모두 m. 중심선은 닫힌 곡선이며 2m 간격 점으로 나눈다.
// controlPoints: [x, y, 도로 폭] 목록. 첫 점이 결승선이다.

const SAMPLE_STEP = 2; // m (제안)

// A loaded course owns its validated L05 metadata. Neither a card nor the
// generic selector can borrow coordinates by course name or from a different track.
const l05ZonesByTrack = new WeakMap();
export const powerZonesForTrack = track => l05ZonesByTrack.get(track) ?? null;
// The browser also checks the loaded course key. This opt-in is pinned to
// the approved Harbor geometry and both L05 windows, not a display name or
// merely well-formed test windows. Fingerprint of normalized game data (not
// an authentication boundary); intentional geometry/zone edits need review.
const approvedStage4Tracks=new WeakSet(), reviewCatalogTracks=new WeakMap();
// These exact shipped practice geometries are eligible for the opt-in
// catalog review. This does not grant permission to load a Power Bank zone.
const REVIEW_GEOMETRIES=new Map([
  [0xe4985a81e80bde2dn,'aero-field'],[0xcc8fdf1219669d59n,'ridge-park'],[0xe340aadf28fafa3fn,'copper-works'],
  [0x7fac5da97d542575n,'salt-run'],[0x80c98eb17fd49cdfn,'crescent-bay'],[0x2db54fa72c92bab5n,'red-quarry'],
  [0x99bbbe65d534bc8an,'lumen-city'],[0x538497919778437an,'glass-gate'],[0x3419d5b71b6b19ban,'meridian-gp'],
]);
export function isCatalog30Track(track,course){
  const branded=isStage4Harbor(track)?'harbor-ring':reviewCatalogTracks.get(track);
  return branded!==undefined&&(course===undefined||branded===course);
}
function geometryFingerprint(parts){
  const normalized=JSON.stringify(parts);
  let f=14695981039346656037n;
  for(let i=0;i<normalized.length;i++)f=BigInt.asUintN(64,(f^BigInt(normalized.charCodeAt(i)))*1099511628211n);
  return f;
}
const HARBOR_STAGE4_FINGERPRINT=0xf6221f70fa914f71n;
export const isStage4Harbor = track => approvedStage4Tracks.has(track);
function matchesStage4Harbor(def,zones) {
  if(def.name!=='하버 링'||zones?.length!==2)return false;
  return geometryFingerprint([def.controlPoints,def.grass,def.checkpoints,zones.map(z=>[z.id,z.brakeStart,z.brakeEnd,z.exitS])])===HARBOR_STAGE4_FINGERPRINT;
}

function validatePowerZones(input, length) {
  if (!Array.isArray(input) || !input.length) return null;
  const ids=new Set(), zones=[];
  for (const z of input) {
    if (!z || typeof z.id !== 'string' || !z.id || ids.has(z.id)
        || ![z.brakeStart,z.brakeEnd,z.exitS].every(Number.isFinite)
        || !(0 <= z.brakeStart && z.brakeStart < z.brakeEnd && z.brakeEnd <= z.exitS && z.exitS < length)) return null;
    ids.add(z.id);
    zones.push(Object.freeze({id:z.id,brakeStart:z.brakeStart,brakeEnd:z.brakeEnd,exitS:z.exitS}));
  }
  zones.sort((a,b)=>a.brakeStart-b.brakeStart);
  if (zones.some((z,i)=>i && z.brakeStart <= zones[i-1].exitS)) return null;
  return Object.freeze(zones);
}


function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function buildTrack(def) {
  const cp = def.controlPoints;
  const n = cp.length;
  // 1) 곡선을 촘촘히 그린다
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = cp[(i - 1 + n) % n], p1 = cp[i], p2 = cp[(i + 1) % n], p3 = cp[(i + 2) % n];
    const seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(8, Math.ceil(seg / 0.5));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      dense.push([
        catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        catmullRom(p0[1], p1[1], p2[1], p3[1], t),
        p1[2] + (p2[2] - p1[2]) * t,
      ]);
    }
  }
  // 2) 길이 기준으로 2m 간격 다시 나누기
  const dcum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    dcum.push(dcum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const totalDense = dcum[dense.length];
  const count = Math.round(totalDense / SAMPLE_STEP);
  const xs = new Float64Array(count), ys = new Float64Array(count), hw = new Float64Array(count);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = (i * totalDense) / count;
    while (dcum[j + 1] < target) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length];
    const t = (target - dcum[j]) / (dcum[j + 1] - dcum[j] || 1);
    xs[i] = a[0] + (b[0] - a[0]) * t;
    ys[i] = a[1] + (b[1] - a[1]) * t;
    hw[i] = (a[2] + (b[2] - a[2]) * t) / 2;
  }
  // 3) 누적 거리, 진행 방향, 곡률
  const cum = new Float64Array(count + 1);
  const tx = new Float64Array(count), ty = new Float64Array(count), heading = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const k = (i + 1) % count;
    const dx = xs[k] - xs[i], dy = ys[k] - ys[i];
    const len = Math.hypot(dx, dy);
    cum[i + 1] = cum[i] + len;
    tx[i] = dx / len; ty[i] = dy / len;
    heading[i] = Math.atan2(dy, dx);
  }
  const length = cum[count];
  const curvature = new Float64Array(count);
  const W = 5; // ±10m 범위로 부드럽게
  for (let i = 0; i < count; i++) {
    const a = heading[(i - W + count) % count], b = heading[(i + W) % count];
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    curvature[i] = d / (2 * W * (length / count));
  }
  const cpCount = def.checkpoints;
  const checkpoints = Array.from({ length: cpCount }, (_, k) => (k * length) / cpCount);

  const track = Object.freeze({
    name: def.name, count, xs, ys, hw, tx, ty, heading, cum, length, curvature,
    grass: def.grass, checkpoints,
  });
  const l05Zones = validatePowerZones(def.l05PowerZones,length);
  if (l05Zones) l05ZonesByTrack.set(track,l05Zones);
  if (matchesStage4Harbor(def,l05Zones)) approvedStage4Tracks.add(track);
  else if (!Object.hasOwn(def,'l05PowerZones')){
    const course=REVIEW_GEOMETRIES.get(geometryFingerprint([def.name,def.controlPoints,def.grass,def.checkpoints]));
    if(course)reviewCatalogTracks.set(track,course);
  }
  return track;
}

// s(m)를 0~length 범위로
export function wrapS(track, s) {
  const L = track.length;
  return ((s % L) + L) % L;
}

// 두 진행 거리 차이를 -L/2~L/2 로
export function deltaS(track, from, to) {
  const L = track.length;
  let d = (to - from) % L;
  if (d > L / 2) d -= L;
  if (d < -L / 2) d += L;
  return d;
}

// 진행 거리 s 지점의 위치·방향·반폭
export function poseAt(track, s) {
  s = wrapS(track, s);
  let i = Math.min(track.count - 1, Math.floor((s / track.length) * track.count));
  while (track.cum[i] > s) i--;
  while (track.cum[i + 1] <= s) i++;
  const t = (s - track.cum[i]) / (track.cum[i + 1] - track.cum[i]);
  const k = (i + 1) % track.count;
  return {
    x: track.xs[i] + (track.xs[k] - track.xs[i]) * t,
    y: track.ys[i] + (track.ys[k] - track.ys[i]) * t,
    heading: track.heading[i],
    halfWidth: track.hw[i],
    index: i,
  };
}

// 점 (x, y)를 중심선에 투영한다. hint 주변 ±window 구간만 찾는다 (평행한 다른 구간과 헷갈리지 않게).
// 결과: index(구간), s(진행 거리), lateral(화면에서 진행 방향 오른쪽 +, y가 아래로 커지는 좌표라서), halfWidth
export function project(track, x, y, hint = -1, window = 20) {
  const n = track.count;
  let best = null;
  const scan = (from, to) => {
    for (let q = from; q <= to; q++) {
      const i = ((q % n) + n) % n;
      const k = (i + 1) % n;
      const ax = track.xs[i], ay = track.ys[i];
      const dx = track.xs[k] - ax, dy = track.ys[k] - ay;
      const len2 = dx * dx + dy * dy;
      let t = ((x - ax) * dx + (y - ay) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * t, py = ay + dy * t;
      const d2 = (x - px) ** 2 + (y - py) ** 2;
      if (!best || d2 < best.d2) best = { i, t, d2, px, py, dx, dy };
    }
  };
  if (hint < 0) scan(0, n - 1);
  else scan(hint - window, hint + window);
  const len = Math.sqrt(best.dx * best.dx + best.dy * best.dy);
  const cross = (best.dx * (y - best.py) - best.dy * (x - best.px)) / len;
  const k = (best.i + 1) % n;
  return {
    index: best.i,
    s: track.cum[best.i] + best.t * (track.cum[best.i + 1] - track.cum[best.i]),
    lateral: cross,
    halfWidth: track.hw[best.i] + (track.hw[k] - track.hw[best.i]) * best.t,
  };
}
