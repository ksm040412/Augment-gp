"""방파제와 등대: 테트라포드, 방파제 등, 어선·예인선, 바위섬, 등대, 산과 탑, 먼 도시."""
import math, random
from parts import *


def tetrapod(m, u, h, v, R, r, n=5):
    """다리 넷 달린 콘크리트 블록 하나"""
    a, b, c = (r.uniform(0, 6.283) for _ in range(3))
    ca, sa, cb, sb, cc, sc = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)

    def turn(p):
        x, y, z = p
        x, z = x * ca - z * sa, x * sa + z * ca
        y, z = y * cb - z * sb, y * sb + z * cb
        x, y = x * cc - y * sc, x * sc + y * cc
        return x, y, z
    col = r.choice(['tetra', 'tetra', 'stone', 'conc'])
    for d in ((0, 1, 0), (.943, -.333, 0), (-.471, -.333, .816), (-.471, -.333, -.816)):
        d = turn(d)
        o = (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)
        x = (d[1] * o[2] - d[2] * o[1], d[2] * o[0] - d[0] * o[2], d[0] * o[1] - d[1] * o[0])
        L = math.sqrt(sum(q * q for q in x)); x = tuple(q / L for q in x)
        y = (d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0])
        ring = lambda t, q: [(u + d[0] * t + (x[0] * math.cos(k) + y[0] * math.sin(k)) * q, h + d[1] * t + (x[1] * math.cos(k) + y[1] * math.sin(k)) * q, v + d[2] * t + (x[2] * math.cos(k) + y[2] * math.sin(k)) * q) for k in (i * 6.283 / n for i in range(n))]
        m.loft([ring(0, R * .46), ring(R * .92, R * .33), ring(R, R * .24)], col, False, caps=(False, col))


def tetra_bank(seed, L=16., lite=False):
    """벽 뒤 물가를 따라 쌓인 테트라포드. +v 가 도로 쪽, 바깥(-v)으로 낮아진다."""
    def f(m):
        r = random.Random(seed)
        for row, (v, h, R) in enumerate(((1.6, .15, 1.35), (-.8, -.35, 1.45), (-3.2, -.9, 1.5))):
            if lite and row == 1:
                continue
            n = round(L / 2.05)
            for i in range(n):
                tetrapod(m, -L/2 + L * (i + .5 + .3 * (row % 2)) / n, h + r.uniform(-.25, .3), v + r.uniform(-.4, .4), R * r.uniform(.92, 1.1), r, 3 if lite else 5)
    return f


def beacon(m, color='red'):
    """방파제 끝 등: 작은 원통 등대"""
    m.box(0, -1.5, 0, 9, 2.3, 9, 'conc', bevel=.2); m.tube(0, 0, [(.8, 2.3), (1.5, 2.2)], 'stone', 10)
    m.tube(0, 0, [(1.5, 1.35), (4, 1.2), (6.6, 1.05), (9.4, .95), (9.6, 1.6), (9.8, 1.6)], lambda j, i: (color, 'white', color, 'white', 'white')[j], 12)
    rail(m, [(1.5 * math.cos(k * .7854), 9.8, 1.5 * math.sin(k * .7854)) for k in range(9)], .8, 'white', .06, mid=False)
    m.tube(0, 0, [(9.8, .7), (11, .7)], ('lamp', 'white'), 8); m.tube(0, 0, [(11, .95), (11.8, .1)], color, 10)
    m.box(0, 1.5, 1.32, .8, 1.7, .12, 'dark')


def buoy(m, c='red'):
    m.tube(0, 0, [(-.4, 1.2), (.5, 1.25), (.7, 1.)], c, 9); m.tube(0, 0, [(.7, .7), (3, .3)], c, 6); m.tube(0, 0, [(3, .35), (3.5, .35), (3.7, .1)], 'lamp', 6); m.beam((-.6, 2.2, 0), (.6, 2.2, 0), .5, 'white')


def fishing_boat(m, c='teal'):
    d = hull(m, 15, 4.6, 1.7, color='white', stripe=c, deck='sky2', sheer=.42, n=8, wall=.45, stern=.8)
    tier(m, [(d, -1.4, 1.4, -4.6, -.7), (d + 1.4, -1.4, 1.4, -4.6, -.7), (d + 2.4, -1.35, 1.35, -4.6, -1.), (d + 2.7, -1.6, 1.6, -4.9, -.4)], ['hull', 'glass', c])
    m.beam((0, d + 2.6, -3.4), (0, d + 7, -3.4), .16, 'cream'); m.beam((0, d, 3), (0, d + 5.6, 3), .16, 'cream'); m.beam((0, d + 5, 3), (0, d + 4, -.4), .1, 'cream', 3)
    for i in range(5):
        m.tube(0, 4.6 - i * .001, [(0, .01), (.01, .01)], c, 3) if False else m.box(-1.2 + i * .6, d, 1.2, .5, .5, .8, ['orange', 'blue', 'yellow'][i % 3])
    for i in range(4):
        m.tube(-1.5 + i, -6.1, [(d, .3), (d + .6, .35)], ['orange', 'red'][i % 2], 6)


def tug(m):
    d = hull(m, 22, 8, 2.7, color='navy', stripe='orange', deck='rust', sheer=.4, n=8, full=.45, wall=.6)
    m.box(0, d, -1, 5.4, 2.4, 9, 'white', bevel=.15); m.box(0, d + .9, 3.55, 4.4, .8, .08, 'glass')
    tier(m, [(d + 2.4, -2, 2, -1, 3), (d + 3.1, -2, 2, -1, 3), (d + 4.6, -1.9, 1.9, -.9, 2.8), (d + 5, -2.2, 2.2, -1.2, 3.2)], ['white', 'glass', 'orange'])
    m.tube(0, -3, [(d + 2.4, 1), (d + 5.6, .85), (d + 5.6, .6)], lambda j, i: 'orange', 10); m.beam((0, d + 5, 1), (0, d + 9, 1), .18, 'white')
    for s in (-1, 1):
        for i in range(6):
            m.tube(s * 4.05, -7 + i * 2.6, [(.8, .15), (1, .35), (1.8, .35), (2., .15)], 'black', 6)


def ferry(m):
    d = hull(m, 46, 11, 3.6, color='white', stripe='teal', sheer=.18, n=9, full=.62, wall=.5, stern=.95)
    for k, (w, a, b) in enumerate(((10, -20, 12), (9.4, -19, 8), (6.4, -6, 5))):
        h = d + k * 2.9
        m.box(0, h, (a + b) / 2, w, 2.9, b - a, 'white'); n = int((b - a) / 2.2)
        for s in (-1, 1):
            for i in range(n):
                m.box(s * w/2, h + 1., a + 1.6 + i * 2.15, .1, 1.1, 1.5, 'glass')
        m.box(0, h + 2.8, (a + b) / 2, w + .8, .16, b - a + .8, 'cream'); m.box(0, h + 1, b + .02, w * .86, 1.1, .1, 'glass')
    m.box(0, d + 5.8, -10, 3, 5.6, 4, 'orange'); m.box(0, d + 9.6, -10, 3.1, .8, 4.1, 'white'); m.beam((0, d + 8.7, 1), (0, d + 13, 1), .2, 'white')


def rocks(seed, n=9, R=7., big=2.6):
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            a, d = r.uniform(0, 6.283), R * r.random() ** .6
            q = big * r.uniform(.5, 1.1) * (1.15 - .5 * d / R)
            blob(m, d * math.cos(a), -1.6, d * math.sin(a), q, q * r.uniform(1.1, 1.7) + 1, ('rock', 'rock2'), seed * 31 + i, 7, 3)
    return f


def lighthouse(m, lite=False):
    """바위섬 위 큰 등대(28m)와 관리동. 정면 +v."""
    n = 10 if lite else 20
    m.tube(0, 0, [(-2, 17), (.4, 15.5), (1.2, 14.6)], 'rock', n, False)
    m.tube(0, 0, [(1.2, 13), (1.9, 12.8)], 'stone', n)
    if not lite:
        r = random.Random(3)
        for i in range(26):
            a = i * .2417 + r.random() * .1
            q = r.uniform(1.7, 3.4)
            blob(m, 15.5 * math.cos(a), -1.6, 15.5 * math.sin(a), q, q * 1.1 + 1.2, ('rock', 'rock2'), 60 + i, 7, 3)
        for i in range(9):
            a = r.uniform(0, 6.283); blob(m, 11.5 * math.cos(a), 1.7, 11.5 * math.sin(a), .8, 1., ('leaf3', 'leaf'), i, 6, 3)
        rail(m, [(12.4 * math.cos(i * .2618), 1.9, 12.4 * math.sin(i * .2618)) for i in range(25)], 1.1, 'white', .08)
    R = lambda h: 3.9 - 1.55 * ((h - 1.9) / 21) ** .8
    lv = [1.9, 3., 7., 11., 15., 19., 22.9]
    m.tube(0, 0, [(h, R(h) + (.5 if h == 1.9 else 0)) for h in lv], lambda j, i: ('stone', 'white', 'red', 'white', 'red', 'white')[j], n)
    m.tube(0, 0, [(22.9, 2.4), (23.3, 3.6), (23.7, 3.6)], 'white', n)
    m.tube(0, 0, [(23.7, 1.75), (24.4, 1.75), (26.9, 1.75)], lambda j, i: 'red' if j == 0 else ('lamp' if i % 2 else 'glasslt'), 10 if not lite else 8, False)
    m.tube(0, 0, [(26.9, 2.3), (27.2, 2.3), (28.9, .35), (29.3, .4), (29.8, .05)], 'red', n)
    if not lite:
        rail(m, [(3.4 * math.cos(i * .4488), 23.7, 3.4 * math.sin(i * .4488)) for i in range(15)], 1.1, 'red', .07)
        for i in range(10):
            a = i * .628; m.beam((1.8 * math.cos(a), 24.4, 1.8 * math.sin(a)), (1.8 * math.cos(a), 27, 1.8 * math.sin(a)), .1, 'red', 3)
        for k, (h, a) in enumerate(((5, 1.3), (9, 2.1), (13, 1.1), (17, 1.9), (20.5, 1.5))):
            q = R(h); m.box(q * math.cos(a), h, q * math.sin(a), .7, 1.2, .5, 'dark', turn=math.pi/2 - a)
        m.box(0, 1.9, 4.2, 1.7, 2.9, 1., 'stone'); m.box(0, 1.9, 4.72, 1.1, 2.3, .06, 'teal')
    # 관리동: 흰 벽 붉은 지붕
    for u, v, w, d, h in ((-7.4, 1.5, 6.4, 5, 3.2), (7, -2.5, 5, 6, 3)):
        m.box(u, 1.9, v, w, h, d, 'white')
        a, b = (u - w/2 - .4, 1.9 + h, v), (u + w/2 + .4, 1.9 + h, v)
        for s in (-1, 1):
            m.quad([(a[0], a[1] - .15, v + s * (d/2 + .5)), (b[0], b[1] - .15, v + s * (d/2 + .5)), (b[0], b[1] + 1.7, v), (a[0], a[1] + 1.7, v)], 'tile', (0, 1, s))
        for s, x in ((-1, u - w/2), (1, u + w/2)):
            m.quad([(x, 1.9 + h, v - d/2), (x, 1.9 + h, v + d/2), (x, 1.9 + h + 1.55, v)], 'white', (s, 0, 0))
        for k in (-1, 1):
            m.box(u + k * w * .25, 3, v + d/2, 1.1, 1.2, .1, 'teal'); m.box(u + k * w * .25, 3.1, v + d/2 + .03, .8, 1, .08, 'glasslt')


def hill(points, seed, base=-1.2, trees=0, colors=('forest', 'forest2', 'forest3'), rx=230., rz=120., H=95., nu=28, nv=12, cliff=False):
    """둥근 산. 격자를 봉우리들의 합으로 들어 올린다."""
    def f(m):
        r = random.Random(seed)
        grid = []
        for j in range(nv + 1):
            row = []
            t = j / nv
            for i in range(nu):
                a = i * 6.283 / nu
                wob = 1 + .14 * math.sin(a * 3 + seed) + .09 * math.sin(a * 5 + 2 * seed)
                x, z = rx * (1 - t) * wob * math.cos(a), rz * (1 - t) * wob * math.sin(a)
                h = max(H * k * math.exp(-((x - px * rx) / (w * rx)) ** 2 - ((z - pz * rz) / (w * 1.25 * rz)) ** 2) for px, pz, k, w in points)
                h = h * (1 - (1 - t) ** 3) + (base if j == 0 else 0) + (r.uniform(-.04, .04) * H if 0 < j < nv else 0)
                row.append((x, h, z))
            grid.append(row)
        m.loft(grid, lambda j, i: 'sand' if j == 0 and not cliff else ('rock2' if cliff and j < 2 else r.choice(colors)), False, caps=(False, colors[0]))
        for i in range(trees):
            a, t = r.uniform(0, 6.283), r.uniform(.18, .8)
            j, k = int(t * nv), int(a / 6.283 * nu) % nu
            x, h, z = grid[j][k]
            q = r.uniform(5, 9)
            m.tube(x + r.uniform(-6, 6), z + r.uniform(-4, 4), [(h - 3, q * .5), (h + q * .35, q), (h + q * 1.1, q * .25)], r.choice(colors), 6, False)
    return f


def sky_tower(m):
    """산꼭대기 전망탑: 이 게임을 위해 지은 가상의 탑. 돛처럼 휜 흰 날개 셋이 어긋난 두 고리를 받친다."""
    for i in range(3):
        a = i * 2.094 + .5
        fin = [(0, 17), (14, 10.5), (32, 6.6), (54, 5.2), (78, 7.6), (92, 11.5)]
        for (h0, r0), (h1, r1) in zip(fin, fin[1:]):
            m.beam((r0 * math.cos(a), h0, r0 * math.sin(a)), (r1 * math.cos(a), h1, r1 * math.sin(a)), 3.4 - h0 * .02, 'white')
    m.tube(0, 0, [(0, 4), (70, 2.6), (74, 2.2)], 'ivory', 10)
    m.tube(0, 0, [(46, 5), (49, 9.5), (52, 9.5), (54, 5)], lambda j, i: ('orange', 'glass' if i % 3 else 'white', 'white')[j], 15, False)
    m.tube(0, 0, [(66, 4), (70, 14.5), (72, 15.5), (76, 15.5), (78, 12), (79, 4)], lambda j, i: ('white', 'orange', 'glass' if i % 3 else 'white', 'white', 'orange')[j], 18, False)
    m.tube(0, 0, [(79, 1.8), (108, .3)], 'orange', 6)


def far_town(seed, W=150., n=16, tall=1.):
    """먼 해안 도시 한 덩어리. 높이·지붕·색이 다르다."""
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            u = -W/2 + W * (i + r.uniform(.2, .8)) / n
            v, w, d = r.uniform(-16, 12), r.uniform(8, 15), r.uniform(8, 13)
            h = r.choice([9, 12, 15, 18, 24, 32]) * tall * r.uniform(.85, 1.15)
            c = r.choice(['ivory', 'cream', 'sky2', 'butter', 'rose', 'white', 'mint', 'sand'])
            m.box(u, -1, v, w, h + 1, d, c)
            for s in range(1, int(h / 3.4)):
                m.box(u, s * 3.4 - .6, v + d/2, w * .86, 1.25, .16, 'glass')
            k = r.random()
            if k < .45:
                tier(m, [(h, u - w/2 - .4, u + w/2 + .4, v - d/2 - .4, v + d/2 + .4), (h + 3, u - .3, u + .3, v - .3, v + .3)], [r.choice(['tile', 'terra', 'slate'])])
            else:
                m.box(u, h, v, w * .5, 2.6, d * .5, 'conc')
                if k > .85:
                    m.beam((u, h + 2, v), (u, h + 11, v), .5, 'white', 3)
    return f


COAST = {
    'tetra-a': tetra_bank(1), 'tetra-b': tetra_bank(2), 'tetra-a-far': tetra_bank(1, lite=True), 'tetra-b-far': tetra_bank(2, lite=True),
    'beacon-red': beacon, 'beacon-green': lambda m: beacon(m, 'green'), 'buoy-red': buoy, 'buoy-green': lambda m: buoy(m, 'green'),
    'fishing-a': fishing_boat, 'fishing-b': lambda m: fishing_boat(m, 'red'), 'tug': tug, 'ferry': ferry,
    'rocks-a': rocks(1), 'rocks-b': rocks(2, 7, 5.5, 2.1), 'lighthouse': lighthouse, 'lighthouse-far': lambda m: lighthouse(m, True),
    'hill-main': hill([(0, 0, 1, .42), (-.45, .1, .55, .3), (.5, -.1, .45, .28)], 1, trees=110), 'hill-low': hill([(0, 0, .5, .5), (.5, 0, .36, .3)], 2, trees=50, rx=260), 'hill-cape': hill([(-.3, 0, .55, .35), (.35, .1, .4, .4)], 5, trees=60, rx=200, rz=90, cliff=True),
    'sky-tower': sky_tower, 'far-town-a': far_town(1), 'far-town-b': far_town(2, 150, 15, 1.35), 'far-town-c': far_town(3, 120, 13, .75),
}
