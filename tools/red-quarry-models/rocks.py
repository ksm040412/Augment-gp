"""레드 쿼리 바위: 층무늬 절벽, 채석 벽, 돌 아치, 버섯바위, 돌덩이. (u 옆, h 높이, v 도로 쪽) 미터. 수치는 모두 제안.

절벽은 '층'을 쌓아 만든다. 층 경계 높이(STRATA)는 모든 모델이 함께 쓰므로 이웃한 절벽의 줄무늬가 이어진다.
층마다 돌덩이 폭·튀어나온 정도·물러난 턱을 따로 뽑아서 같은 계단이 되풀이되지 않는다."""
import math, random
import bmesh
from mathutils import Vector
from kit import V

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
BASE = dict(cream=0xf0d5a8, sand=0xe4ab72, orange=0xda7f49, rust=0xc65c37, red=0xab4531, dark=0x87392c, pink=0xdc977a, dust=0xcf8c60, top=0xe2a878, cut=0xeec294,
            l0=0xb196bd, l1=0xc3a3bd, l2=0xd3b2bf, l3=0xe0c6c8)
COLORS = {}
for _n, _h in BASE.items():
    for _i, _k in enumerate((.9, 1., 1.07)):
        COLORS['r_%s%d' % (_n, _i)] = sum(min(255, round((_h >> s & 255) * _k)) << s for s in (16, 8, 0))
# 아래에서 위로: (윗 높이, 색, 두드러지는 얇은 띠인지)
STRATA = [(3.0, 'rust', 0), (7.0, 'orange', 0), (8.0, 'cream', 1), (11.6, 'red', 0), (12.6, 'sand', 1), (17.4, 'orange', 0), (18.9, 'cream', 1),
          (22.6, 'rust', 0), (23.6, 'sand', 1), (28.6, 'orange', 0), (29.8, 'cream', 1), (34.5, 'red', 0), (36.0, 'sand', 1), (42.0, 'orange', 0), (43.4, 'cream', 1), (50.0, 'rust', 0), (60.0, 'orange', 0)]


def tone(r, name):
    return 'r_%s%d' % (name, r.choice((0, 1, 1, 2)))


def ellipse(W, D, n=72, p=3.2, front=0.):
    """모서리가 둥근 네모 바닥선. 앞면이 v = front 에 닿는다."""
    f = lambda x: math.copysign(abs(x) ** (2 / p), x)
    return [(W/2 * f(sin(i * tau / n)), front - D/2 + D/2 * f(cos(i * tau / n))) for i in range(n)]


class Path:
    """닫힌 바닥선. at(t) = 길이 t 에서의 점과 바깥 방향."""
    def __init__(self, pts):
        self.p = pts
        self.s = [0.]
        for a, b in zip(pts, pts[1:] + pts[:1]):
            self.s.append(self.s[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        self.L = self.s[-1]
        self.c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))

    def at(self, t):
        t %= self.L
        i = max(k for k in range(len(self.p)) if self.s[k] <= t + 1e-9)
        a, b = self.p[i], self.p[(i + 1) % len(self.p)]
        k = (t - self.s[i]) / max(1e-9, self.s[i + 1] - self.s[i])
        d = (b[0] - a[0], b[1] - a[1])
        n = (d[1], -d[0])
        x, y = a[0] + d[0] * k, a[1] + d[1] * k
        if n[0] * (x - self.c[0]) + n[1] * (y - self.c[1]) < 0:
            n = (-n[0], -n[1])
        l = math.hypot(*n) or 1
        return (x, y), (n[0] / l, n[1] / l)


def blocks(path, r, size, out, notch, coarse_back=None):
    """바닥선을 따라 돌덩이 폭으로 나눈다. (점, 바깥 방향, 튀어나온 정도, 틈인지)"""
    t, start, rows = 0., r.uniform(0, size[1]), []
    while t < path.L - size[0] * .5:
        p, n = path.at(start + t)
        back = coarse_back is not None and p[1] < coarse_back
        w = r.uniform(*size) * (2.6 if back else 1)
        w = min(w, path.L - t)
        o = r.uniform(-out, out)
        a, b = path.at(start + t + .12), path.at(start + t + w - .12)
        rows += [(a[0], a[1], o, 0), (b[0], b[1], o + r.uniform(-.25, .25) * out, 0)]
        if not back and r.random() < notch:
            q = path.at(start + t + w)
            rows.append((q[0], q[1], -out - r.uniform(.5, 1.1), 1))
        t += w
    return rows


def prism(m, low, high, h0, h1, color, top, cham=0., bottom=False, jag=None):
    """층 하나: 아래 윤곽 low, 위 윤곽 high. cham = 윗모서리를 깎는 폭."""
    n = len(low)
    rings = [[(u, h0, v) for u, v in low], [(u, h1 - cham, v) for u, v in high]]
    if cham:
        c = (sum(p[0] for p in high) / n, sum(p[1] for p in high) / n)
        inner = []
        for i in range(n):
            a, b = high[i - 1], high[(i + 1) % n]
            d = (b[1] - a[1], a[0] - b[0])
            if d[0] * (high[i][0] - c[0]) + d[1] * (high[i][1] - c[1]) < 0:
                d = (-d[0], -d[1])
            l = math.hypot(*d) or 1
            inner.append((high[i][0] - d[0] / l * cham * 1.2, high[i][1] - d[1] / l * cham * 1.2))
        rings.append([(u, h1, v) for u, v in inner])
    pick = lambda j, i: color(i) if j == 0 else top
    m.loft(rings, pick, False, caps=(top if bottom else False, top))


def crag(m, seed, W, D, H, u=0., v=0., far=False, size=(2.6, 5.4), out=.55, ledges=1., back=None, p=3.2, talus=True, strata=STRATA, lift=0., notch=.42, turn=0.):
    """절벽 덩어리 하나. v 는 앞면 위치. ledges = 턱이 물러나는 정도."""
    r, ledge = random.Random(seed), random.Random(seed + 5000)        # 턱과 색은 따로 뽑아 가까운 모델과 먼 모델이 같은 윤곽이 되게 한다
    path = Path([(u + x * cos(turn) + y * sin(turn), v + y * cos(turn) - x * sin(turn)) for x, y in ellipse(W, D, p=p)])
    if far:
        size, notch, out = (size[0] * 1.7, size[1] * 1.7), 0, out * .3
    h0, inset = -.8, 0.
    keep = None
    for k, (top, color, band) in enumerate(strata):
        h1 = min(top + lift, H)
        if h1 <= h0 + .3:
            continue
        slope = talus and k == 0
        if keep is None or (not far and (r.random() < .62 or slope)):
            keep = blocks(path, r, size, out * (.5 if band else 1), 0 if slope else notch, back)
        push = .35 if band else 0
        lean = (h1 - h0) * (.62 if slope else ledge.uniform(.03, .09))
        wide = min(W, D) * .34                                    # 이보다 더 물러나지 않는다(위가 다시 벌어지는 일을 막는다)
        ring = lambda x: [(q[0] + n[0] * (o * 1.0 - min(x, wide)), q[1] + n[1] * (o * 1.0 - min(x, wide))) for q, n, o, g in keep]
        low = ring(inset - push - (1.9 if slope else 0))
        high = ring(inset - push + lean - (1.9 if slope else 0))
        shades = {}
        def paint(i, c=color, s=shades):
            j = i // 2
            if j not in s:
                s[j] = tone(r, c if r.random() < .86 else ('pink' if c in ('orange', 'cream') else 'dark' if c == 'red' else 'orange'))
            return s[j]
        prism(m, low, high, h0, h1, paint, tone(r, 'dust' if slope else 'top'), 0 if far else min(.34, (h1 - h0) * .22))
        inset += lean * .75 + (ledge.choice((.15, .3, .5, 1.3, 2.3)) * ledges if not band else .5) - push * .2
        if slope:
            inset = max(0, inset - 1.3)
        h0 = h1
        inset = min(inset, wide)
        if h1 >= H - .01:
            break
    return h0


def hull(m, u, h, v, size, seed, colors=('orange', 'top'), n=13):
    """모난 돌덩이 하나(점들의 볼록 껍질)."""
    r = random.Random(seed)
    pts = []
    while len(pts) < n:
        p = Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)))
        if .72 < p.length < 1.12:
            pts.append(p)
    vs = [m.bm.verts.new(V((u + p.x * size[0], h + (p.y * .5 + .42) * size[1], v + p.z * size[2]))) for p in pts]
    made = bmesh.ops.convex_hull(m.bm, input=vs)
    junk = {g for k in ('geom_interior', 'geom_unused') for g in made[k] if isinstance(g, bmesh.types.BMVert)}
    faces = [g for g in made['geom'] if isinstance(g, bmesh.types.BMFace)]
    bmesh.ops.delete(m.bm, geom=list(junk), context='VERTS')
    faces = [f for f in faces if f.is_valid]
    bmesh.ops.recalc_face_normals(m.bm, faces=faces)
    c = V((u, h + .42 * size[1], v))
    for f in faces:
        f.normal_update()
        if (f.calc_center_median() - c).dot(f.normal) < 0:
            f.normal_flip()
        m._paint([f], tone(r, colors[1] if f.normal.z > .55 else colors[0]), False)


def rubble(m, seed, spots, far=False, colors=('orange', 'rust', 'sand')):
    r = random.Random(seed)
    for k, (u, v, s) in enumerate(spots):
        if far and s < 1.1:
            continue
        hull(m, u, -.15 * s, v, (s * r.uniform(.8, 1.2), s * r.uniform(.8, 1.15), s * r.uniform(.8, 1.15)), seed * 31 + k, (r.choice(colors), 'top'), 8 if far else 13)


# ---- 절벽 ----
def cliff(seed, W, parts, foot=()):
    """도로 옆 층무늬 절벽. parts = [(u, 앞면 v, 폭, 깊이, 높이, 턱)]"""
    def make(m, far=False):
        for k, (u, v, w, d, h, led) in enumerate(parts):
            crag(m, seed * 17 + k, w, d, h, u, v, far, ledges=led, back=v - d * .55)
        rubble(m, seed + 90, foot, far)
    return make


CLIFFS = dict(
    cliffa=cliff(1, 38, [(-10, 0, 20, 15, 18.9, .8), (8, -1.6, 21, 16, 23.6, 1), (-1, -7, 22, 14, 29.8, .7)], [(-16, 2.2, 1.5), (-13.6, 2.8, .8), (2, 1.8, 1.7), (4.4, 2.6, .9), (15, 1.4, 1.2)]),
    cliffb=cliff(2, 34, [(-8, -2, 19, 15, 12.6, 1.2), (9, 0, 17, 14, 22.6, .6), (2, -7, 24, 14, 23.6, 1)], [(-2, 1.4, 1.9), (-5, .8, 1.1), (.4, 3, .8), (16, 1.6, 1.4)]),
    cliffc=cliff(3, 30, [(0, 0, 27, 15, 17.4, 1), (-4, -6, 18, 13, 28.6, .6), (10, -4, 10, 11, 11.6, .6)], [(-12, 1.8, 1.4), (8, 2.4, 1.8), (10.6, 2.9, .9)]),
    cliffd=cliff(4, 42, [(-13, -1, 17, 14, 23.6, .7), (4, 0, 19, 13, 12.6, 1.1), (15, -2.4, 14, 15, 18.9, .8), (1, -9, 30, 13, 22.6, 1.2)], [(-4, 1.8, 1.6), (-6.4, 1.2, .9), (13, 1, 1.3)]),
    lowcliff=cliff(5, 26, [(-5, 0, 16, 10, 7, .8), (6, -1, 14, 10, 8, .9), (0, -3, 16, 9, 11.6, .8)], [(-12, 1.2, 1.5), (3, 1.8, 1.2), (5, 2.4, .7), (11.6, 1.4, 1.0)]),
)


def mesa(seed, W, D, H, extra=(), z=1.):
    """따로 선 바위산(멀리서 보이는 실루엣). 꼭대기 높이가 서로 다르다."""
    def make(m, far=False):
        crag(m, seed, W, D, H, 0, D/2, far, size=(6.5 * z, 12 * z), out=1.0, ledges=1.6, notch=.12)
        for k, (u, v, w, d, h) in enumerate(extra):
            crag(m, seed * 7 + k, w, d, h, u, v, far, size=(5.5 * z, 11 * z), out=.9, ledges=1.1, notch=.12)
    return make


def spire(seed, parts):
    """버섯바위와 돌기둥."""
    def make(m, far=False):
        r = random.Random(seed)
        for k, (u, v, w, h, cap) in enumerate(parts):
            top = crag(m, seed * 13 + k, w, w * .9, h, u, v + w * .45, far, size=(1.5, 2.6), out=.28, ledges=.2, p=2.4, notch=.2)
            if cap:
                hull(m, u + r.uniform(-.3, .3), top - .5, v, (w * .62, w * .55, w * .6), seed * 5 + k, ('cream', 'top'), 10 if far else 16)
        rubble(m, seed + 60, [(parts[0][0] + 3.4, 1.8, 1.0), (parts[0][0] - 3.6, 1.2, 1.3), (parts[-1][0] + 1.6, 2.6, .7)], far)
    return make


# ---- 채석 벽: 네모나게 떠낸 계단 ----
def bench(seed, W=34, H=20.4, spoil=True):
    """기계로 깎은 채석 벽. 층마다 색이 한 가지(같은 지층)이고, 칸마다 떠낸 깊이가 달라 큰 네모 계단이 된다. 일부 면에만 천공 자국."""
    def make(m, far=False):
        r = random.Random(seed)
        cols, x = [], -W/2
        while x < W/2 - 2.5:
            w = min(W/2 - x, r.uniform(4.2, 9.5))
            cols.append((x, x + w))
            x += w
        back, h0 = -20., -.8
        depth = [r.choice((0, 0, -1.6, -3.4)) for _ in cols]
        names = ('rust', 'orange', 'cut', 'red', 'orange', 'sand', 'rust', 'cream', 'orange')
        cut = [0, 3.8, 7.0, 8.4, 11.9, 15.2, 16.6, 20.4, 23.8]
        cut = [c for c in cut if c < H - .4] + [H]
        for j, (b0, h1) in enumerate(zip(cut, cut[1:])):
            h0 = b0 if j else -.8
            if j:
                step = r.choice((0, 2.6, 3.4)) if j % 2 else r.choice((.4, 3.2))      # 층 전체가 물러나는 턱
                depth = [max(-11.5, d - step - r.choice((0, 0, 0, 1.4, 2.8))) for d in depth]
            name, pts = names[j], []
            for k, ((a, b), d) in enumerate(zip(cols, depth)):
                e = 0 if far else .06
                pts += [(a + (e if k else 0), d), (b - (e if k < len(cols) - 1 else 0), d)]
                if not far and k < len(cols) - 1:
                    pts.append((b, min(d, depth[k + 1]) - .3))
            pts += [(W/2, back), (-W/2, back)]
            shade = {}
            paint = lambda i, s=shade: s.setdefault(i // 3, tone(r, name if r.random() < .93 else 'pink'))
            prism(m, pts, pts, h0, h1, paint, tone(r, 'cut' if j % 3 == 1 else 'top'), 0 if far else .2)
            if far:
                continue
            for (a, b), d in zip(cols, depth):                      # 천공 자국: 세로로 나란한 가는 홈
                if r.random() < .3 and h1 - b0 > 2:
                    for i in range(int((b - a - 1) / 1.25)):
                        x = a + .8 + i * 1.25
                        m.quad(((x, b0 + .3, d + .02), (x + .09, b0 + .3, d + .02), (x + .09, h1 - .35, d + .02), (x, h1 - .35, d + .02)), 'r_red0', (0, 0, 1))
        if spoil:                                                   # 무너져 쌓인 돌과 흙
            rubble(m, seed + 40, [(r.uniform(-W/2 + 2, W/2 - 2), r.uniform(1.0, 3.4), r.uniform(.6, 1.7)) for _ in range(9)], far, ('orange', 'rust', 'red'))
            n = 9
            for q in range(2):
                u, w, h = r.uniform(-W/2 + 7, W/2 - 7), r.uniform(4, 6.5), r.uniform(2.2, 3.6)
                rings = [[(u + w * k * sin(i * tau / n) * r.uniform(.9, 1.1), -.3 + (h + .3) * t, .4 + (3.2 * k * cos(i * tau / n) if cos(i * tau / n) > 0 else 0)) for i in range(n)] for k, t in ((1, 0), (.55, .55), (.08, 1))]
                m.loft(rings, lambda j, i: tone(r, 'rust' if (i + j) % 3 else 'orange'), False)
    return make


def stone(m, u, h, v, w, H, d, seed, far=False, turn=0.):
    """떠낸 네모 돌덩이."""
    r = random.Random(seed)
    m.box(u, h, v, w, H, d, tone(r, r.choice(('cut', 'sand', 'orange', 'cream'))), 0 if far else .12, True, turn)


def blockpile(m, far=False):
    """네모 돌덩이 야적(12m): 받침목 위 돌과 번호표."""
    r = random.Random(12)
    for k, (u, h, v, w, H, d) in enumerate(((-4.6, 0, 0, 3.0, 1.9, 2.4), (-1.3, 0, .1, 2.8, 1.9, 2.4), (2.0, 0, -.1, 3.0, 1.9, 2.4), (5.0, 0, 0, 2.2, 1.6, 2.2), (-3.1, 1.95, 0, 3.0, 1.8, 2.2), (.6, 1.95, 0, 2.7, 1.8, 2.2), (-4.0, 0, -3, 3, 1.9, 2.3), (-.4, 0, -3.1, 2.8, 2.0, 2.3), (3.1, 0, -3, 2.6, 1.8, 2.3))):
        stone(m, u, h + .08, v, w, H, d, k + 3, far, r.uniform(-.05, .05))
        if not far:
            m.quad(((u - .3, h + 1.0, v + d/2 + .08), (u + .3, h + 1.0, v + d/2 + .08), (u + .3, h + 1.4, v + d/2 + .08), (u - .3, h + 1.4, v + d/2 + .08)), ('white', 'yellow', 'orange')[k % 3], (0, 0, 1))


# ---- 대표 상징물: 도로 위 자연 돌 아치 ----
SPAN, CROWN = 19.2, 17.2            # 안쪽 반폭(도로 가운데에서, 벽 바깥면은 약 16.6m), 안쪽 꼭대기 높이


def arch(m, far=False):
    """대표 상징물. u 는 진행 방향, v 는 도로를 가로지르는 방향. 층마다 안쪽 면이 곡선을 따라 휘어 하나의 굽은 천장이 된다."""
    r = random.Random(77)
    levels = [-.8, 2.6, 5.4, 6.4, 9.0, 11.4, 12.4, 14.4, 16.0, CROWN]
    names = ['rust', 'orange', 'cream', 'red', 'orange', 'sand', 'orange', 'rust', 'cream']
    if far:
        levels, names = [-.8, 5.4, 6.4, 11.4, 12.4, 16.0, CROWN], ['rust', 'cream', 'red', 'sand', 'orange', 'cream']
    inner = lambda h: SPAN * max(0, 1 - (max(0, h) / CROWN) ** 2.5) ** (1 / 2.2)
    outer = lambda h, s: (39 if s < 0 else 36) - .52 * h - (1.4 if h > 8 else 0) - (1.6 if h > 14 else 0)
    deep = lambda h, z: 6.6 - .13 * h - 1.3 * max(0, 1 - abs(z) / 17)       # 도로 방향 반두께: 가운데가 조금 얇다
    cuts = 3 if far else 6
    def outline(s, h, seed):
        """다리 한 쪽의 바닥선: 앞면 → 바깥 끝 → 뒷면 → 안쪽 면"""
        q = random.Random(seed)
        a, b = inner(h), outer(h, s)
        zs = [a + (b - a) * i / cuts for i in range(cuts + 1)]
        rough = lambda: 0 if far else q.uniform(-.55, .45)
        pts = []
        for z in zs:
            o = rough()
            pts += [(deep(h, z) + o, s * z)] if z in (zs[0], zs[-1]) or far else [(deep(h, z) + o, s * (z - .5)), (deep(h, z) + rough(), s * (z + .1))]
        pts += [(deep(h, b) * .35, s * (b + 1.6)), (-deep(h, b) * .4, s * (b + 1.4))]
        for z in reversed(zs):
            pts += [(-deep(h, z) - rough(), s * z)]
        pts += [(-deep(h, a) * .33, s * (a + q.uniform(-.1, .3))), (deep(h, a) * .33, s * (a + q.uniform(-.1, .3)))]
        return pts
    for j, name in enumerate(names):
        h0, h1 = levels[j], levels[j + 1]
        for s in (-1, 1):
            low, high = outline(s, h0, j * 9 + s), outline(s, h1 if h1 < CROWN else CROWN - .02, j * 9 + s)
            shade = {}
            prism(m, low, high, h0, h1, lambda i, c=name, d=shade: d.setdefault(i // 2, tone(r, c if r.random() < .85 else 'pink')), tone(r, 'top'))
    # 천장 위 상판: 가운데를 잇는 큰 돌 층. 아랫면이 보인다
    for k, (h0, h1, a, b, w, name) in enumerate(((CROWN - .15, 19.4, 30.5, 28.5, 5.0, 'orange'), (19.4, 20.5, 29.6, 27.6, 5.3, 'cream'), (20.5, 23.4, 27.5, 25.6, 4.7, 'rust'), (23.4, 25.2, 9.5, 20, 3.9, 'orange'))):
        n = 5 if far else 13
        front, rear = [], []
        for i in range(n + 1):
            z = -a + (a + b) * i / n
            o = 0 if far else r.uniform(-.55, .5)
            front += [(w + o, z)] if far or i in (0, n) else [(w + o, z - .2), (w + r.uniform(-.55, .5), z + .2)]
            rear += [(-w - (0 if far else r.uniform(-.5, .5)), z)]
        pts = front + [(w * .3, b + 1.2), (-w * .3, b + 1.1)] + rear[::-1] + [(-w * .3, -a - 1.1), (w * .3, -a - 1.2)]
        shade = {}
        prism(m, pts, [(x * .97, z * .985) for x, z in pts], h0, h1, lambda i, c=name, d=shade: d.setdefault(i // 2, tone(r, c if r.random() < .85 else 'pink')), tone(r, 'top'), 0 if far else .3, bottom=k == 0)
    # 발치의 바위와 어깨
    for k, (z, u, w, d, h) in enumerate(((-34, 1, 13, 12, 11.6), (33, -1, 12, 12, 8), (-31, -6, 11, 9, 7), (30, 6.4, 10, 8, 7))):
        crag(m, 300 + k, w, d, h, u, z + d/2, far, size=(2, 4), ledges=.8)
    for k, (u, z, s) in enumerate(((8.4, -22, 1.5), (9.6, -25, 1.0), (-8.6, -21.8, 1.3), (8.8, 22.4, 1.3), (-8.4, 23.4, 1.7), (-10, 21.6, .8), (10.4, 28, 1.6))):
        hull(m, u, -.2, z, (s, s, s), 400 + k, ('orange', 'top'), 8 if far else 13)


# ---- 돌덩이와 흙더미 ----
def boulders(seed, spots, colors=('orange', 'rust', 'sand')):
    return lambda m, far=False: rubble(m, seed, spots, far, colors)


def heap(seed, W, H, color, top):
    """자갈 산(뿔 모양)."""
    def make(m, far=False):
        r = random.Random(seed)
        n = 9 if far else 18
        rings = [[(W/2 * k * r.uniform(.93, 1.07) * sin(i * tau / n), -.4 + (H + .4) * t, W/2 * .92 * k * r.uniform(.93, 1.07) * cos(i * tau / n)) for i in range(n)] for k, t in ((1, 0), (.66, .36), (.33, .7), (.06, 1))]
        m.loft(rings, lambda j, i: tone(r, color if (i + j) % 3 else top), False, caps=(False, tone(r, top)))
    return make


def range_(seed, L, H, colors):
    """먼 바위산 줄기(보랏빛 분홍). 층마다 옅은 띠, 꼭대기는 평평하거나 뾰족하게 섞는다."""
    def make(m):
        r = random.Random(seed)
        x = -L/2
        while x < L/2:
            w, h, d = r.uniform(.1, .26) * L, H * r.uniform(.45, 1), r.uniform(26, 52)
            path = ellipse(w * 1.12, d, 12, 2.8, r.uniform(-14, 10))
            path = [(p[0] + r.uniform(-.03, .03) * w, p[1] + r.uniform(-2.5, 2.5)) for p in path]
            c = (0, sum(p[1] for p in path) / 12)
            at = lambda k: [(x + w/2 + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k) for p in path]
            levels = ((-12, 1.28), (h * .34, .98), (h * .36, .9), (h * .7, .84), (h * .72, .74), (h, .68))
            for j, ((a, k0), (b, k1)) in enumerate(zip(levels, levels[1:])):
                rings = [[(u, a, v) for u, v in at(k0)], [(u, b, v) for u, v in at(k1)]]
                m.loft(rings, lambda _, i, q=colors[j % len(colors)]: 'r_%s%d' % (q, (i * 5 % 3)), False, caps=(False, 'r_l3%d' % 1 if j == 4 else False))
            x += w * r.uniform(.8, 1.15)
    return make


ROCKS = dict(CLIFFS, mesaa=mesa(21, 56, 44, 36, [(-20, 25, 24, 20, 18.9), (22, 21, 20, 20, 12.6)]), mesab=mesa(22, 40, 34, 43.4, [(16, 20, 22, 20, 23.6)]),
             spirea=spire(31, [(-1.6, 0, 5.4, 15.2, 1), (4.0, -1.2, 4.2, 9.4, 1)]), spireb=spire(32, [(0, 0, 6.4, 20.5, 1), (-5.4, .4, 3.8, 7.4, 0), (4.8, -1, 4.4, 12, 1)]),
             bencha=bench(41), benchb=bench(42, 30, 17), benchc=bench(43, 38, 23.8), benchd=bench(44, 26, 10.2), blockpile=blockpile, arch=arch,
             rocka=boulders(51, [(-2.6, 0, 1.9), (.6, .5, 2.5), (3.4, -.3, 1.5), (2.2, 2.0, .8), (-1.0, 2.0, .9), (-4.4, 1.0, .8)]), rockb=boulders(52, [(-1.2, 0, 1.6), (1.4, .2, 1.2), (.2, 1.4, .7), (2.8, .8, .6)]),
             rockc=boulders(53, [(0, 0, 3.2), (-3.6, .6, 1.8), (3.8, .4, 2.2), (1.8, 2.6, 1.0), (-1.8, 2.8, .8), (5.8, 1.4, 1.0)]),
             heapa=heap(61, 17, 7.4, 'sand', 'sand'), heapb=heap(62, 13, 5.4, 'rust', 'rust'), heapc=heap(63, 21, 9.6, 'pink', 'pink'))
# 멀리서만 보이는 것: 단순 모델 하나만 만든다
lone = lambda *a: lambda m: mesa(*a, z=1.7)(m, True)
FAR = dict(lonea=lone(21, 56, 44, 36, [(-20, 25, 24, 20, 18.9), (22, 21, 20, 20, 12.6)]), loneb=lone(22, 40, 34, 43.4, [(16, 20, 22, 20, 23.6)]), lonec=lone(23, 74, 40, 23.6, [(-16, 18, 30, 24, 34.5), (30, 22, 18, 16, 12.6)]),
           rangea=range_(71, 330, 92, ('l0', 'l1', 'l0', 'l2')), rangeb=range_(72, 280, 66, ('l1', 'l2', 'l1', 'l3')))
