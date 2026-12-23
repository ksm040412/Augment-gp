"""바위: 해안 바위기둥, 바위섬, 곶, 자연 돌 아치, 절벽 덩어리, 땅 위 바위, 먼 섬과 초승달 만. 바다에 서는 것은 h=0 이 바다 밑 2m 다."""
import math, random

ROCK = ('rk1', 'rk2', 'rk2', 'rk3')
TAU = math.tau


def shade(r, t):
    """아래는 젖어 어둡고 위로 갈수록 밝은 바위 색."""
    if t < .1:
        return r.choice(('wet', 'wet', 'rk4'))
    return r.choice(ROCK if t > .5 else ('rk2', 'rk3', 'rk3', 'rk4'))


def skin(m, rings, pick, r, closed=True, out=None):
    """고리 사이를 삼각 조각으로 덮는다. 조각마다 색이 달라 깎인 바위처럼 보인다."""
    n = len(rings[0])
    for j in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            a, b, c, d = rings[j][i], rings[j][k], rings[j+1][k], rings[j+1][i]
            for t in (((a, b, c), (a, c, d)) if r.random() < .5 else ((a, b, d), (b, c, d))):
                if min(math.dist(t[0], t[1]), math.dist(t[1], t[2]), math.dist(t[2], t[0])) < 1e-3:
                    continue
                mid = [sum(p[q] for p in t) / 3 for q in range(3)]
                o = out(mid) if out else (mid[0], .35 * abs(mid[0]) + 1, mid[2])
                m.quad(list(t), pick(j, mid), o)


PROFILE = ((0, 1.13), (.07, 1.02), (.3, .95), (.36, .86), (.6, .82), (.67, .73), (.88, .7), (1, .66))
LOW = ((0, 1.12), (.12, 1.), (.55, .84), (.66, .68), (1, .5))


def crag(R, H, seed, n=16, squash=.8, grass=True, dome=.06, profile=PROFILE, tilt=.1, ao=9.):
    """바다에서 솟은 바위. 세로로 갈라진 기둥과 두 단의 턱, 꼭대기는 풀."""
    def f(m):
        m.reach(ao)
        r = random.Random(seed)
        ang = [(i + r.uniform(-.28, .28)) * TAU / n for i in range(n)]
        big = [r.uniform(.82, 1.14) for _ in range(5)]
        col = [big[int(i * 5 / n)] * r.uniform(.88, 1.12) * (.86 if i % 3 == 0 else 1.03) for i in range(n)]
        up = [1 + tilt * math.cos(a - seed) + r.uniform(-.045, .045) for a in ang]
        rings = []
        for j, (t, q) in enumerate(profile):
            ring = []
            for i, a in enumerate(ang):
                e = R * q * col[i] * r.uniform(.95, 1.05)
                h = H * t * (up[i] if t > .5 else 1) + (r.uniform(-.03, .03) * H if 0 < j < len(profile) - 1 else 0)
                ring.append((e * math.cos(a), h, e * squash * math.sin(a)))
            rings.append(ring)
        skin(m, rings, lambda j, p: shade(r, profile[j][0]), r)
        top = rings[-1]
        mean = sum(h for _, h, _ in top) / n
        cap = [[(x * k, h * k + mean * (1 - k) + H * dome * (1 - k) * (r.uniform(.7, 1.3) if k > .1 else 1), z * k) for x, h, z in top] for k in ((.97, .55, .02) if n > 10 else (.96, .02))]
        lip = [(x * 1.035, h - r.uniform(.2, 1.) * min(1.2, H * .035), z * 1.035) for x, h, z in top]
        green = lambda j, p: r.choice(('gr1', 'gr1', 'gr2', 'gr3'))
        if grass:
            skin(m, [lip] + cap, green, r)
        else:
            skin(m, [top] + cap, lambda j, p: r.choice(('rk1', 'rk1', 'rk2')), r)
    return f


def cluster(parts):
    """바위 여러 개를 한 모델로. parts = [(u, v, R, H, seed, n, grass)]"""
    def f(m):
        m.reach(6.)
        for u, v, R, H, seed, n, grass in parts:
            with m.moved(u, 0, v):
                crag(R, H, seed, n, .85, grass, .08, LOW if H < R * 1.5 else PROFILE, .14, 6.)(m)
    return f


def boulders(seed, n=6, R=3.4, big=1.9):
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            a, d = r.uniform(0, TAU), R * (i / n) ** .8
            q = big * r.uniform(.55, 1.) * (1.1 - .5 * i / n)
            with m.moved(d * math.cos(a), -.25 * q, d * math.sin(a)):
                crag(q, q * r.uniform(1., 1.5), seed * 17 + i, 7, .8, False, .1, ((0, 1.), (.5, .95), (.8, .7), (1, .42)), .2, 3.)(m)
    return f


def bluff(W, H, D, seed, n=9, grass=True):
    """땅에 박힌 절벽 덩어리. 정면 +v, 뒤쪽은 비탈에 묻힌다."""
    def f(m):
        m.reach(5.)
        r = random.Random(seed)
        us = [-W/2 + W * (i + (r.uniform(-.25, .25) if 0 < i < n else 0)) / n for i in range(n + 1)]
        bay = [D * (.5 + (.26 if i % 2 else -.1) + r.uniform(-.14, .14)) * (1 - .55 * abs(u * 2 / W) ** 3) for i, u in enumerate(us)]
        top = [H * r.uniform(.86, 1.08) * (1 - .3 * abs(u * 2 / W) ** 4) for u in us]
        rows = [[(u, top[i] * t + (r.uniform(-.05, .05) * H if 0 < t < 1 else 0), bay[i] * q + r.uniform(-.25, .25)) for i, u in enumerate(us)] for t, q in ((-.12, 1.16), (.1, 1.08), (.38, 1.), (.44, .84), (.72, .78), (.78, .6), (1, .5))]
        rows = [[(-W/2 - .3, a[0][1], -D/2)] + a + [(W/2 + .3, a[-1][1], -D/2)] for a in rows]
        skin(m, rows, lambda j, p: r.choice(ROCK if j > 1 else ('rk3', 'rk3', 'rk4')), r, False, lambda p: (p[0] / W, .1, 1.2))
        last = rows[-1]
        back = [(u, h + .9 * r.random(), -D/2 - 1.5) for u, h, v in last]
        lip = [(u * 1.01, h - r.uniform(.1, .8), v + .35) for u, h, v in last]
        skin(m, [lip, last, back], lambda j, p: r.choice(('gr1', 'gr2', 'gr3')) if grass else 'rk1', r, False, lambda p: (0, 1, .3))
    return f


def cape(m):
    """등대가 서는 바위 곶. 꼭대기 고원은 바다에서 31m, 등대·집 자리(반지름 17m)는 평평하다."""
    crag(43, 31, 8, 30, .82, True, .02, ((0, 1.16), (.06, 1.06), (.2, .98), (.25, .92), (.44, .88), (.5, .81), (.7, .78), (.76, .72), (.93, .7), (1, .67)), .0, 12.)(m)
    r = random.Random(4)
    for i in range(9):
        a = i * TAU / 9 + r.uniform(-.2, .2)
        with m.moved(math.cos(a) * r.uniform(45, 53), 0, math.sin(a) * r.uniform(37, 45)):
            crag(r.uniform(4, 8), r.uniform(5, 14), 40 + i, 9, .85, False, .1, LOW, .2, 6.)(m)


def arch(m):
    """파도가 뚫은 자연 돌 아치. 폭 74m, 높이 약 45m."""
    m.reach(10.)
    r = random.Random(12)
    path = [(-29, 0, 11.5), (-28.5, 9, 10), (-26, 19, 9), (-19.5, 28.5, 8.3), (-10, 34.2, 7.4), (0, 36.4, 7), (10, 35, 7.4), (18, 30.2, 8), (23, 21, 8.8), (25.2, 10, 9.6), (26, 0, 11)]
    n, rings = 10, []
    for j, (x, y, q) in enumerate(path):
        a, b = path[max(0, j - 1)], path[min(len(path) - 1, j + 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        L = math.hypot(tx, ty)
        nx, ny = -ty / L, tx / L
        ring = []
        for i in range(n):
            t = i * TAU / n + .3
            e = q * r.uniform(.84, 1.13)
            c, s = math.cos(t) * e, math.sin(t) * e
            c *= 1.18 if ny > .3 and c > 0 else 1
            ring.append((x + nx * c, y + ny * c, s * .92))
        rings.append(ring)
    cen = [(x, y) for x, y, _ in path]

    def out(p):
        x, y = min(cen, key=lambda c: math.hypot(c[0] - p[0], c[1] - p[1]))
        return (p[0] - x, p[1] - y, p[2])
    skin(m, rings, lambda j, p: 'gr1' if p[1] > 40.6 else shade(r, min(1, p[1] / 36)), r, True, out)
    for u, v, R, H, s in ((-41, 6, 9, 15, 3), (39, -5, 10, 21, 5), (47, 8, 5, 7, 6), (-50, -4, 4.5, 6, 7), (31, 11, 5, 8, 9)):
        with m.moved(u, 0, v):
            crag(R, H, s + 70, 10, .85, H > 12, .1, LOW, .2, 6.)(m)


def isle(R, H, seed, n=22, squash=.5, trees=0):
    """먼 섬·먼 해안: 바위 띠 위로 초록 언덕."""
    def f(m):
        m.reach(20.)
        r = random.Random(seed)
        ang = [i * TAU / n for i in range(n)]
        wob = [1 + .16 * math.sin(3 * a + seed) + .1 * math.sin(5 * a + 2 * seed) + r.uniform(-.05, .05) for a in ang]
        cliff = [H * r.uniform(.22, .36) for _ in ang]
        lv = [[(R * w * math.cos(a) * 1.02, 0, R * w * squash * math.sin(a) * 1.02) for a, w in zip(ang, wob)],
              [(R * w * math.cos(a) * .985, c, R * w * squash * math.sin(a) * .985) for a, w, c in zip(ang, wob, cliff)]]
        px, pz = R * .28 * math.cos(seed), R * squash * .28 * math.sin(seed)
        for k, h in ((.8, .5), (.55, .74), (.3, .92), (.02, 1.)):
            lv.append([(px * (1 - k) + R * w * k * math.cos(a), H * h * r.uniform(.9, 1.1), pz * (1 - k) + R * w * k * squash * math.sin(a)) for a, w in zip(ang, wob)])
        skin(m, lv, lambda j, p: r.choice(('rk1', 'rk2', 'rk3')) if j == 0 else r.choice(('hill1', 'hill2', 'hill3')), r)
        for i in range(trees):
            a, k = r.uniform(0, TAU), r.uniform(.2, .85)
            x, z = px * (1 - k) + R * k * math.cos(a), pz * (1 - k) + R * squash * k * math.sin(a)
            h, q = H * (1 - .62 * k ** 1.6), r.uniform(4, 7)
            m.tube(x, z, [(h - 5, q * .8), (h + q * .4, q), (h + q * 1.5, q * .2)], r.choice(('pine2', 'pine3', 'hill3')), 6, False)
    return f


def bay_arm(m):
    """만 건너편 초승달 모래사장(안쪽 반지름 175m)과 언덕, 작은 집들. 가운데는 만의 중심, 열린 쪽은 -v."""
    m.reach(16.)
    r = random.Random(21)
    n, rows = 46, []
    sec = ((0, -1), (22, 14), (40, 25), (54, 33), (60, 34.5), (80, 43), (108, 48), (130, 32), (138, 22), (142, -1))
    for off, h in sec:
        row = []
        for i in range(n + 1):
            t = i / n
            a = math.radians(-22 + 224 * t)
            e = min(1, math.sin(math.pi * min(1, max(0, t))) * 2.3 + .12)
            hh = h * (min(1, e + .15) if h > 0 else 1)
            if off in (80, 108):
                hh *= 1 + .3 * math.sin(t * 11 + 1) + r.uniform(-.08, .08)
            q = 175 + off * e + (r.uniform(-3, 3) if off > 40 else 0)
            row.append((q * math.cos(a), hh, q * math.sin(a)))
        rows.append(row)
    kind = lambda j, p: (('sandw', 'sand', 'sand')[j] if j < 3 else r.choice(('gr1', 'gr2', 'gr3')) if j < 7 else r.choice(('rk1', 'rk2', 'rk3')))
    skin(m, rows, kind, r, False, lambda p: (p[0] * .001, 1, p[2] * .001) if math.hypot(p[0], p[2]) < 298 else (p[0], 40, p[2]))
    for i in range(26):
        t = r.uniform(.2, .8)
        a, q = math.radians(-22 + 224 * t), 175 + r.uniform(60, 78)
        w, d, h = r.uniform(8, 12), r.uniform(7, 9), r.uniform(5, 9)
        x, z = q * math.cos(a), q * math.sin(a)
        with m.moved(x, 33.5 + (q - 235) * .42, z, -a - math.pi / 2):
            m.box(0, -3, 0, w, h + 3, d, r.choice(('lime', 'lime', 'cream', 'ochre')))
            for s in (-1, 1):
                m.quad([(-w/2 - .4, h, s * (d/2 + .5)), (w/2 + .4, h, s * (d/2 + .5)), (w/2 + .4, h + 2.6, 0), (-w/2 - .4, h + 2.6, 0)], r.choice(('tile', 'tile2')), (0, 1, s))
            for k in (-1, 1):
                m.box(k * w * .25, h * .4, d/2, 1.3, 1.6, .2, 'pane')
    for i in range(70):
        t, off = r.uniform(.12, .9), r.uniform(62, 118)
        a, q = math.radians(-22 + 224 * t), 175 + off
        h, s = (38 if off < 78 else 45) * (1 - max(0, off - 100) * .012), r.uniform(4, 7)
        m.tube(q * math.cos(a), q * math.sin(a), [(h - 5, s * .7), (h + s * .5, s), (h + s * 1.7, s * .15)], r.choice(('pine1', 'pine2', 'pine3')), 6, False)


ROCKS = {
    'stack-a': crag(12, 40, 1, 15, .82), 'stack-b': crag(15, 33, 2, 17, .7), 'stack-c': crag(9, 30, 5, 13, .85, True, .1),
    'stack-d': cluster([(0, 0, 11, 34, 11, 14, True), (15, 5, 6.5, 19, 12, 10, True), (-12, 7, 5, 10, 13, 9, False), (6, -11, 4.5, 8, 14, 8, False)]),
    'islet-a': cluster([(0, 0, 9, 12, 21, 12, True), (12, 3, 5, 6, 22, 9, False), (-10, -4, 4, 5, 23, 8, False), (-4, 9, 3, 4, 24, 7, False)]),
    'islet-b': cluster([(0, 0, 6, 8, 31, 10, False), (8, -3, 4, 5, 32, 8, False), (-7, 3, 3.4, 4.4, 33, 8, False)]),
    'head-a': crag(26, 27, 7, 24, .75, True, .1, tilt=.12), 'head-b': crag(20, 25, 9, 20, .9, True, .14, tilt=.16),
    'cape': cape, 'arch': arch, 'bay-arm': bay_arm,
    'bluff-a': bluff(24, 9, 8, 1), 'bluff-b': bluff(17, 7, 7, 2, 7), 'bluff-c': bluff(13, 4.6, 5, 3, 6),
    'boulder-a': boulders(1), 'boulder-b': boulders(2, 4, 2.4, 1.4), 'boulder-c': boulders(3, 3, 1.6, 2.6),
    'isle-a': isle(170, 74, 1, 24, .42, 34), 'isle-b': isle(110, 46, 2, 20, .5, 18), 'isle-c': isle(240, 104, 3, 28, .4, 46),
}
