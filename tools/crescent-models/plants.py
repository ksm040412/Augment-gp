"""소나무, 덤불, 꽃, 풀, 피크닉장, 돌 성벽과 망루, 갈매기."""
import math, random
from parts import blob, person

TAU = math.tau


def puff(m, u, h, v, r, hh, colors, q, n=8):
    """납작하고 각진 잎 덩어리: 밑면은 어둡고 위는 밝다."""
    lv = []
    for t, e in ((0, .55), (.28, 1.), (.62, .86), (1, .3)):
        lv.append([(u + r * e * k * math.cos(i * TAU / n + t), h + hh * t, v + r * e * k * math.sin(i * TAU / n + t)) for i in range(n) for k in [q.uniform(.84, 1.14)]])
    m.loft(lv, lambda j, i: colors[min(2, j)] if q.random() < .75 else colors[1], False, caps=(colors[0], colors[2]))


def stone_pine(H, seed, lean=0., lite=False):
    """우산처럼 퍼진 해안 소나무."""
    def f(m):
        r = random.Random(seed)
        n = 4 if lite else 6
        at = lambda t: (lean * t * t * H, H * .72 * t, .1 * lean * H * t)
        m.loft([[(at(t)[0] + q * math.cos(i * TAU / n), at(t)[1], at(t)[2] + q * math.sin(i * TAU / n)) for i in range(n)] for t, q in ((0, .034 * H), (.35, .022 * H), (.7, .018 * H), (1.08, .01 * H))], 'bark', True)
        x, y, z = at(1)
        tops = [(0, 0, .30, .2)] if lite else [(0, 0, .29, .23), (.23, .05, .19, .17), (-.2, .13, .2, .17), (.03, -.23, .19, .16), (-.12, -.1, .16, .3)]
        for dx, dz, R, hh in tops:
            c = (x + dx * H, y + r.uniform(-.02, .05) * H, z + dz * H)
            if not lite and (dx or dz):
                m.beam((at(.72)[0], at(.72)[1], at(.72)[2]), (c[0], c[1] + .02 * H, c[2]), .016 * H, 'bark', 3)
            puff(m, *c, R * H, hh * H, ('pine3', 'pine2', 'pine1'), r, 6 if lite else 9)
    return f


def fir(H, R, seed, tiers=5, n=8, lite=False):
    """층층이 뾰족한 소나무."""
    def f(m):
        r = random.Random(seed)
        k = 2 if lite else tiers
        m.tube(0, 0, [(0, .035 * H), (H * .3, .025 * H)], 'bark', 5, False, False)
        for j in range(k):
            t = j / k
            h0, top = H * (.14 + .8 * t), H * (.14 + .8 * t) + H * (.62 if lite else .34) * (1 - .25 * t)
            q = R * (1 - t) ** .8 + R * .12
            e = 5 if lite else n
            low = [(q * w * math.cos(i * TAU / e + j), h0 - q * .16 * w, q * w * math.sin(i * TAU / e + j)) for i in range(e) for w in [r.uniform(.78, 1.16)]]
            mid = [(x * .52, h0 + (top - h0) * .45, z * .52) for x, _, z in low]
            tip = [(x * .02, min(H, top), z * .02) for x, _, z in low]
            c = ('pine3', 'pine2', 'pine2', 'pine1')
            m.loft([low, mid, tip], lambda a, i: c[min(3, a + (i + j) % 3)], False, caps=('pine4', False))
    return f


def bush(seed, colors=('pine2', 'gr2', 'gr1'), R=1.1, n=3):
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            a = i * 2.4
            puff(m, math.cos(a) * R * .6 * (i > 0), -.1, math.sin(a) * R * .6 * (i > 0), R * r.uniform(.6, .95), R * r.uniform(.8, 1.15), colors, r, 7)
    return f


def flowers(seed, colors, n=11, R=1.7):
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            a, d = r.uniform(0, TAU), R * r.random() ** .6
            u, v, h, q = d * math.cos(a), d * math.sin(a), r.uniform(.2, .5), r.uniform(.14, .24)
            m.quad([(u - .09, 0, v), (u + .09, 0, v), (u, h, v)], 'gr3', (0, .2, 1))
            m.tube(u, v, [(h - .03, q * .5), (h + .06, q), (h + .13, q * .3)], r.choice(colors), 4, False)
    return f


def tuft(seed, colors=('gr2', 'gr1', 'gr3'), n=11, H=.75):
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            a, d = r.uniform(0, TAU), r.uniform(0, .55)
            u, v, b, h = d * math.cos(a), d * math.sin(a), r.uniform(0, math.pi), H * r.uniform(.5, 1.1)
            x, z = .11 * math.cos(b), .11 * math.sin(b)
            t = (u + r.uniform(-.25, .25), h, v + r.uniform(-.25, .25))
            c = r.choice(colors)
            m.quad([(u - x, 0, v - z), (u + x, 0, v + z), t], c, (z, .4, -x)); m.quad([(u - x, 0, v - z), (u + x, 0, v + z), t], c, (-z, .4, x))
    return f


def picnic(m):
    r = random.Random(3)
    for u, v, t in ((-3, 0, .2), (3, 1, -.25)):
        with m.moved(u, 0, v, t):
            for k in range(4):
                m.box(0, .74, -.39 + k * .26, 2.3, .07, .22, 'plank')
            for s in (-1, 1):
                m.box(0, .42, s * .85, 2.3, .07, .34, 'plank')
                m.beam((s * .8, 0, -.95), (s * .8, .74, -.2), .09, 'pile'); m.beam((s * .8, 0, .95), (s * .8, .74, .2), .09, 'pile'); m.beam((s * .8, .4, -.9), (s * .8, .4, .9), .08, 'pile')
            for k in range(3):
                m.box(-.7 + k * .6, .81, r.uniform(-.2, .2), .26, .16, .22, r.choice(('red', 'yellow', 'lime')))
    person(m, -3.4, .45, 1.05, r, True); person(m, 2.6, .45, .2, r, True); person(m, .2, 0, -1.6, r)
    m.quad([(-1.5, .03, 3), (1.1, .03, 3.2), (1.2, .03, 5.2), (-1.4, .03, 5)], 'red', (0, 1, 0))
    for k in range(3):
        m.quad([(-1.45 + k * .9, .045, 3), (-1.05 + k * .9, .045, 3), (-.95 + k * .9, .045, 5.05), (-1.35 + k * .9, .045, 5.05)], 'lime', (0, 1, 0))
    m.box(-.6, .05, 4.2, .6, .4, .4, 'plank')


def courses(m, u0, u1, h0, h1, v, d, r, broken=0.):
    """돌을 쌓은 벽: 줄마다 어긋난 큰 돌."""
    rows = max(1, round((h1 - h0) / 1.15))
    for j in range(rows):
        a, b = h0 + (h1 - h0) * j / rows, h0 + (h1 - h0) * (j + 1) / rows
        x = u0
        while x < u1 - .05:
            w = min(u1 - x, r.uniform(1.5, 2.9))
            if w > u1 - x - .7:
                w = u1 - x
            if not (j >= rows - 2 and r.random() < broken):
                m.box(x + w/2, a, v + r.uniform(-.06, .06), w - .05, b - a - .04, d + r.uniform(-.12, .1), r.choice(('fort1', 'fort2', 'fort2', 'fort3')))
            x += w


def rampart(seed, L=16., H=5.2, broken=.25, lite=False):
    """오래된 돌 성벽 한 칸. 위에는 이 빠진 톱니."""
    def f(m):
        r = random.Random(seed)
        if lite:
            m.box(0, -.6, 0, L, H + .6, 1.5, 'fort2')
        else:
            m.box(0, -.8, 0, L, H * .9, 1.1, 'fort3'); courses(m, -L/2, L/2, -.5, H, 0, 1.6, r, broken)
        for i in range(int(L / 2.4)):
            if lite or r.random() > broken:
                m.box(-L/2 + 1.2 + i * 2.4, H - .06, .25, 1.35, 1.15, .75, r.choice(('fort1', 'fort2')))
        if not lite:
            for i in range(3):
                blob(m, r.uniform(-L/2, L/2), r.uniform(.5, H - 1.4), .8, .7, 1.5, ('pine2', 'gr2'), seed * 5 + i, 6, 3)
    return f


def watchtower(m, lite=False):
    """언덕 위 둥근 돌 망루 17m."""
    r = random.Random(9)
    n = 9 if lite else 16
    lv = [(-1, 5.3), (0, 5.1), (2.2, 4.75), (4.6, 4.5), (7, 4.35), (9.4, 4.2), (11.8, 4.15), (12.6, 4.9), (13.6, 4.9)]
    m.tube(0, 0, lv, (lambda j, i: 'fort2') if lite else (lambda j, i: ('fort1', 'fort2', 'fort2', 'fort3')[r.randrange(4)]), n, False, 'fort3')
    for i in range(8 if not lite else 6):
        a = i * TAU / (8 if not lite else 6)
        m.box(4.45 * math.sin(a), 13.6, 4.45 * math.cos(a), 1.7, 1.3, .8, 'fort1', turn=a)
    m.tube(0, 0, [(13.6, 2.5), (15.2, 2.4), (15.2, 3.1), (18.2, .1)], lambda j, i: ('fort2', 'fort2', 'tile')[j], 8, False)
    if not lite:
        for h, a in ((3.6, 0), (7.6, .5), (7.6, -.9), (10.4, .1)):
            q = 4.5 - h * .035
            m.box(q * math.sin(a), h, q * math.cos(a), .7, 1.6, .5, 'dark', turn=a)
        m.box(0, 0, 4.75, 1.8, 2.9, .5, 'wood'); m.box(0, 2.9, 4.8, 2.4, .5, .7, 'fort1')
        m.beam((0, 18, 0), (0, 22, 0), .1, 'pile', 4)
        for k, c in ((-1, 'red'), (1, 'red')):
            m.quad([(0, 21.9, 0), (0, 20.5, 0), (2.6, 21, .3)], c, (0, 0, k))


def gulls(seed, n=9):
    """날개를 편 갈매기 떼(멈춘 모양)."""
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            u, h, v = r.uniform(-15, 15), r.uniform(4, 13), r.uniform(-9, 9)
            a, s, up = r.uniform(-.7, .7), r.uniform(1., 1.35), r.uniform(.15, .5)
            with m.moved(u, h, v, a):
                m.loft([[(k * math.cos(q), k * math.sin(q), z) for q in (i * TAU / 5 for i in range(5))] for z, k in ((-.75 * s, .03), (-.2 * s, .17 * s), (.35 * s, .15 * s), (.72 * s, .03))], 'lime', False)
                for e in (-1, 1):
                    p = [(0, .08, .3 * s), (0, .08, -.25 * s), (e * .8 * s, up * s, -.2 * s), (e * .8 * s, up * s, .32 * s)]
                    q = [p[3], p[2], (e * 1.75 * s, up * .7 * s, -.3 * s)]
                    for face, c in ((p, 'lime'), (q, 'gull')):
                        m.quad(face, c, (0, 1, 0)); m.quad(face, 'gull', (0, -1, 0))
    return f


VINE, MEADOW = ('pink', 'pink', 'violet'), ('yellow', 'yellow', 'lime', 'red')
PLANTS = {
    'pine-a': stone_pine(15, 1, .1), 'pine-b': stone_pine(12, 2, -.16), 'pine-c': stone_pine(17.5, 3, .04),
    'pine-a-far': stone_pine(15, 1, .1, True), 'pine-b-far': stone_pine(12, 2, -.16, True), 'pine-c-far': stone_pine(17.5, 3, .04, True),
    'fir-a': fir(14, 3.6, 1), 'fir-b': fir(18, 4.2, 2, 6), 'fir-c': fir(9.5, 2.9, 3, 4),
    'fir-a-far': fir(14, 3.6, 1, lite=True), 'fir-b-far': fir(18, 4.2, 2, lite=True), 'fir-c-far': fir(9.5, 2.9, 3, lite=True),
    'bush-a': bush(1), 'bush-b': bush(2, ('pine3', 'pine2', 'gr2'), 1.5, 4), 'broom': bush(4, ('pine2', 'gr2', 'yellow'), 1.2, 3),
    'flower-a': flowers(1, MEADOW), 'flower-b': flowers(2, ('pink', 'lime', 'violet')), 'tuft-a': tuft(1), 'tuft-b': tuft(2, ('straw', 'gr2', 'straw'), 9, .95),
    'picnic': picnic, 'rampart-a': rampart(1), 'rampart-b': rampart(2, 16, 4., .5), 'rampart-a-far': rampart(1, lite=True), 'rampart-b-far': rampart(2, 16, 4., 0, True),
    'watchtower': watchtower, 'watchtower-far': lambda m: watchtower(m, True), 'gulls-a': gulls(1), 'gulls-b': gulls(2, 6),
}
