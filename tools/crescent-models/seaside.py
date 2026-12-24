"""등대와 관리인 집, 전망대 광장, 모래사장과 배, 바다 다리."""
import math, random
from parts import hull, tier, rail, person, blob
from village import gable, hip, window, door
from plants import puff

TAU = math.tau


def lighthouse(m, lite=False):
    """붉은 띠 흰 등대 37m 와 관리인 집, 돌담 마당. 정면 +v."""
    m.reach(5.)
    r = random.Random(3)
    n = 12 if lite else 22
    m.tube(0, 0, [(-1.5, 8.2), (.5, 8), (.9, 7.6)], 'fort2', n)
    R = lambda h: 4.9 - 2.15 * (h / 28.5) ** .85
    lv = [.9, 2.4, 6.5, 11, 15.5, 20, 24.5, 28.5]
    m.tube(0, 0, [(h, R(h) + (.55 if h < 1 else 0)) for h in lv], lambda j, i: ('fort1', 'lime', 'red', 'lime', 'red', 'lime', 'red')[j], n)
    m.tube(0, 0, [(28.5, 2.9), (29.1, 4.2), (29.6, 4.2)], 'lime', n)
    m.tube(0, 0, [(29.6, 2.1), (30.5, 2.1), (33.6, 2.1)], lambda j, i: 'red' if j == 0 else ('lamp' if i % 2 else 'panel'), 8 if lite else 12, False)
    m.tube(0, 0, [(33.6, 2.9), (34, 2.9), (35.9, .5), (36.4, .55), (37, .05)], 'red', n)
    if not lite:
        for h, q, k in ((29.6, 4., 16),):
            rail(m, [(q * math.cos(i * TAU / k), h, q * math.sin(i * TAU / k)) for i in range(k + 1)], 1.15, 'dark', .08)
        for i in range(12):
            a = i * TAU / 12 + .26
            m.beam((2.14 * math.cos(a), 30.4, 2.14 * math.sin(a)), (2.14 * math.cos(a), 33.7, 2.14 * math.sin(a)), .12, 'red', 3)
        for h, a in ((5, .2), (9, 1.5), (13.5, .5), (18, 2.4), (22.5, .9), (13.5, 3.4), (22.5, 4.2), (5, 4.4)):
            q = R(h)
            m.box(q * math.sin(a), h, q * math.cos(a), .95, 1.7, .55, 'dark', turn=a); m.box(q * math.sin(a), h + 1.7, q * math.cos(a), 1.3, .22, .7, 'cream', turn=a)
        m.box(0, .5, 5, 2.4, 3.4, 1.4, 'lime'); gable(m, 0, 3.9, 5, 2.4, 1.6, .9, 'tile', .3); door(m, 0, .5, 5.72, 1.3, 2.6, 'sea')
    # 관리인 집: ㄱ자 두 채
    for u, v, w, d, t in ((-12, 2, 11, 7, 0), (11.5, -3.5, 7, 6.5, .3)):
        with m.moved(u, 0, v, t):
            m.box(0, -1.5, 0, w + .4, 1.8, d + .4, 'fort2'); m.box(0, .3, 0, w, 3.6, d, 'lime')
            if lite:
                hip(m, 0, 3.9, 0, w, d, 2.4)
                continue
            gable(m, 0, 3.9, 0, w, d, 2.3, 'tile')
            m.box(-w * .3, 5, -.9, .9, 2.4, .9, 'fort1'); m.box(-w * .3, 7.4, -.9, 1.2, .2, 1.2, 'tile3')
            door(m, 0, .3, d/2, 1.25, 2.4, 'sea')
            for k in (-1, 1):
                window(m, k * w * .31, 1.3, d/2, 1.1, 1.3, 'sea', r)
                m.box(k * w/2, 1.3, .5, .14, 1.3, 1.1, 'pane')
    if lite:
        return
    ring = [(17.5 * math.cos(a) * (1.02 if i % 2 else 1), 15 * math.sin(a)) for i, a in enumerate(i * TAU / 26 for i in range(26)) if not .9 < a < 2.1]
    for (x, z), (p, q) in zip(ring, ring[1:]):              # 마당 돌담
        if math.dist((x, z), (p, q)) < 6:
            m.beam((x, .45, z), (p, .45, q), 1.05, r.choice(('fort1', 'fort2')), 4)
    m.box(1.8, .02, 11, 2.2, .06, 9, 'fort1')
    m.beam((14, 0, 5), (14, 9, 5), .16, 'lime', 5); m.quad([(14, 8.8, 5), (14, 7.3, 5), (16.8, 8.1, 5.3)], 'red', (0, 0, 1)); m.quad([(14, 8.8, 5), (14, 7.3, 5), (16.8, 8.1, 5.3)], 'red', (0, 0, -1))
    for u, v in ((-6, 9), (6, 8), (-15, -6), (15, 2), (-4, -11)):
        puff(m, u, -.1, v, 1.2, 1.6, ('pine2', 'gr2', 'gr1'), r, 7)


def balustrade(m, L=12., lite=False):
    """전망 광장 난간: 돌기둥과 낮은 돌담, 흰 관"""
    m.box(0, -.6, 0, L, 1.05, .55, 'fort1' if not lite else 'fort2')
    if lite:
        return m.box(0, .8, 0, L, .2, .2, 'lime')
    for i in range(5):
        u = -L/2 + L * i / 4
        if i < 4:
            m.box(u, -.6, 0, .75, 1.9, .75, 'fort2'); m.box(u, 1.3, 0, .95, .16, .95, 'cream')
    for h in (.72, 1.08):
        m.beam((-L/2, h, 0), (L/2, h, 0), .1, 'lime', 5)


def parasols(seed):
    """파라솔 탁자 셋과 사람"""
    def f(m):
        r = random.Random(seed)
        for k, (u, v) in enumerate(((-3.6, .6), (0, -1), (3.6, .8))):
            c = (('red', 'lime'), ('yellow', 'lime'), ('sky', 'lime'))[(k + seed) % 3]
            m.beam((u, 0, v), (u, 3.1, v), .08, 'lime', 4); m.tube(u, v, [(.72, .75), (.8, .75)], 'plank', 8)
            m.tube(u, v, [(2.3, 1.95), (2.5, 1.95), (3.2, .06)], lambda j, i: c[i % 2], 10, False)
            m.tube(u, v, [(2.32, 1.9), (3.05, .05)], 'cream', 5, False)
            for a in (.6, 2.7, 4.5):
                x, z = u + 1.25 * math.cos(a), v + 1.25 * math.sin(a)
                m.box(x, 0, z, .45, .45, .45, 'plank')
                if r.random() < .75:
                    person(m, x, .45, z, r, True)
    return f


def flags(seed):
    """바람에 날리는 긴 깃발 셋"""
    def f(m):
        r = random.Random(seed)
        for k in range(3):
            u, H, c = (k - 1) * 3.2, 11.5 + .8 * (k == 1), (('red', 'sky', 'yellow'), ('sea', 'yellow', 'red'))[seed % 2][k]
            m.box(u, -.2, 0, .8, .5, .8, 'fort1'); m.tube(u, 0, [(.3, .1), (H, .06), (H + .2, .12), (H + .35, .03)], 'lime', 6)
            pts = [(u + .08 + t * 2.5, .34 * math.sin(t * 5.2 + k) * t) for t in (i / 6 for i in range(7))]
            for (x, z), (p, q) in zip(pts, pts[1:]):
                d = [(x, H - .1 - .1 * x + .1 * u, z), (p, H - .1 - .1 * p + .1 * u, q), (p, H - 4.2 - .1 * p + .1 * u, q), (x, H - 4.2 - .1 * x + .1 * u, z)]
                m.quad(d, c, (0, 0, 1)); m.quad(d, c, (0, 0, -1))
                e = [(a, h - 1.5 - (0 if w < 2 else -2.1), b) for w, (a, h, b) in enumerate(d)]
                for s in (.025, -.025):
                    m.quad([(a, h, b + s) for a, h, b in e], 'lime', (0, 0, s))
    return f


def viewer(m):
    """동전 망원경 둘과 긴 의자, 구경하는 사람"""
    r = random.Random(8)
    for u in (-2.2, 2.4):
        m.tube(u, 0, [(0, .22), (.1, .12), (1.15, .1)], 'steel', 6); m.beam((u, 1.32, .35), (u + .1, 1.42, -.5), .3, 'sea', 6); m.box(u, 1.1, 0, .3, .24, .3, 'steel')
    m.box(0, .42, 1.6, 2.4, .09, .5, 'plank'); m.box(0, .5, 1.9, 2.4, .5, .08, 'plank')
    for s in (-1, 1):
        m.box(s * .9, 0, 1.6, .14, .42, .5, 'dark')
    for u, v in ((-2.3, .9), (.4, -.1), (1.2, .1), (3.6, .4)):
        person(m, u, 0, v, r)


def crowd(seed, n=9, w=9.):
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            person(m, -w/2 + w * (i + r.random()) / n, 0, r.uniform(-1, 1), r)
    return f


def stand(m, W=34., lite=False):
    """돌계단 관중석과 돛 모양 차양. 정면 +v."""
    r = random.Random(5)
    rows = 7
    m.box(0, -1, -5.2, W, 7, 1.2, 'lime')
    for k in range(rows):
        m.box(0, -1, 3.6 - k * 1.25, W, 1.7 + k * .72, 1.27, 'fort1' if k % 2 else 'cream')
        if not lite:
            for b in range(4):
                m.box(-W/2 + W * (b + .5) / 4, .7 + k * .72, 3.45 - k * 1.25, W / 4 - 1.3, .3, .55, ('sea', 'tile', 'sea', 'tile')[b])
                for i in range(6):
                    if r.random() < .62:
                        person(m, -W/2 + W * (b + .13 + .74 * (i + r.random() * .6) / 6) / 4, .98 + k * .72, 3.45 - k * 1.25, r, True)
        elif k % 2:
            m.box(0, .7 + k * .72, 3.4 - k * 1.25, W - 2, .75, .5, ('red', 'sky', 'yellow')[k % 3])
    n = 4
    for b in range(n):                                     # 차양: 앞이 들린 흰 돛
        a, c = -W/2 + W * b / n, -W/2 + W * (b + 1) / n
        p, q = [(a + .3, 9.4, -5.6), (c - .3, 9.4, -5.6), (c - .3, 9.9, 2.6), (a + .3, 9.9, 2.6)], ((a + c) / 2, 11.6, -1.6)
        for i in range(4):
            x, y = p[i], p[(i + 1) % 4]
            m.quad([x, y, q], 'lime' if b % 2 else 'tile', (0, 1, 0)); m.quad([(u, h - .08, v) for u, h, v in (x, y, q)], 'cream', (0, -1, 0))
    for b in range(n + 1):
        u = -W/2 + W * b / n
        m.beam((u, 5.6, -5.4), (u, 9.5, -5.6), .26, 'lime', 5); m.beam((u, 6, -5.4), (u, 9.9, 2.5), .16, 'lime', 4)


def pits(m, lite=False):
    """흰 벽 피트 건물 46m: 아치 차고 여섯, 옥상 테라스, 주황 지붕 관제탑"""
    r = random.Random(11)
    L, D, z = 46., 11., 5.5
    m.box(0, -.6, 0, L, 6, D, 'lime'); m.box(0, 5.4, 0, L + .6, .4, D + .9, 'cream')
    for i in range(6):
        u = -L/2 + 6.4 + i * 6.3
        if lite:
            m.box(u, 0, z, 4.6, 3.8, .1, 'dark')
        else:
            door(m, u, 0, z, 4.7, 4.3, 'dark'); m.box(u, .02, z + .12, 3.6, 1.1, .1, 'steel'); m.box(u, 4.55, z + .05, 1.5, .5, .1, ('red', 'sky', 'yellow', 'sea', 'tile', 'olive')[i])
    m.box(-L * .06, 5.8, -1.6, L * .62, 3.4, 6.4, 'lime')
    for i in range(9):
        m.box(-L * .06 - L * .29 + L * .58 * (i + .5) / 9, 6.6, 1.6, 2., 1.9, .1, ('pane', 'panel'))
    if lite:
        hip(m, -L * .06, 9.2, -1.6, L * .62, 6.4, 2.2)
    else:
        gable(m, -L * .06, 9.2, -1.6, L * .62, 6.4, 2.1, 'tile')
        rail(m, [(-L/2 + 46 * i / 12, 5.8, 5.4) for i in range(13)], 1., 'lime', .08)
        for u in (-20, -17, 14.4):
            m.beam((u, 5.8, 3), (u, 8.6, 3), .08, 'lime', 4); m.tube(u, 3, [(7.9, 1.6), (8.8, .05)], lambda j, i: ('red', 'lime')[i % 2], 8, False)
        for i in range(9):
            person(m, r.uniform(-20, 14), 5.8, r.uniform(2.4, 4.6), r)
    u = L/2 - 4.2
    m.box(u, 5.8, 0, 6.6, 8.6, 6.6, 'lime'); m.box(u, 14.4, 0, 8, .4, 8, 'cream'); m.box(u, 14.8, 0, 7, 2.6, 7, ('pane', 'panel')); hip(m, u, 17.6, 0, 7.4, 7.4, 2.8)
    if not lite:
        for a in (-1, 1):
            for b in (-1, 1):
                m.box(u + a * 3.45, 14.8, b * 3.45, .35, 2.7, .35, 'lime')
        for h in (7.4, 10.8):
            for k in (-1, 1):
                window(m, u + k * 1.6, h, 3.3, 1., 1.7, 'sea', r)


def kiosk(m):
    """광장 매점"""
    m.box(0, -.4, 0, 5.4, 3.4, 3.8, 'lime'); hip(m, 0, 3, 0, 5.4, 3.8, 1.6); m.box(0, 1.05, 1.9, 3.8, 1.5, .1, 'pane'); m.box(0, .95, 2.15, 4.2, .12, .7, 'plank')
    for i in range(8):
        a = -2.1 + i * .525
        m.quad([(a, 2.7, 1.92), (a + .525, 2.7, 1.92), (a + .525, 2.2, 3.1), (a, 2.2, 3.1)], ('red', 'lime')[i % 2], (0, 1, 1))
    person(m, -.8, 0, 3.4, random.Random(1)); person(m, .9, 0, 3.8, random.Random(2))


def stone_wall(L=10., H=1.5, seed=1, lite=False):
    """낮은 돌담"""
    def f(m):
        r = random.Random(seed)
        if lite:
            return m.box(0, -.8, 0, L, H + .8, .7, 'fort2')
        m.box(0, -.9, 0, L, H + .6, .5, 'fort3')
        for j in range(3):
            x = -L/2
            while x < L/2 - .1:
                w = min(L/2 - x, r.uniform(.8, 1.7))
                m.box(x + w/2, -.3 + j * .6, r.uniform(-.05, .05), w - .06, .56, .8 + r.uniform(-.1, .1), r.choice(('fort1', 'fort2', 'fort1', 'fort3')))
                x += w
    return f


def dinghy(c, sail=False):
    """모래 위 받침대에 올린 작은 어선"""
    def f(m):
        with m.moved(0, .75, 0):
            d = hull(m, 7.4, 2.5, 1.25, color='lime', stripe=c, boot=c, deck='plank', sheer=.42, n=8, wall=.32, stern=.75, low=-.35)
            m.box(0, d, -1.1, 1.3, 1.5, 1.6, 'lime'); m.box(0, d + .75, -.28, 1.1, .55, .06, 'pane'); m.box(0, d + 1.5, -1.1, 1.6, .12, 2., c)
            m.beam((0, d + .2, 1.2), (0, d + 4.4, 1.1), .11, 'plank', 5); m.beam((0, d + 1, 1.1), (0, d + 3.4, -1.2), .07, 'plank', 3)
            for k in range(3):
                m.tube(-.5 + k * .5, 2.1, [(d, .2), (d + .35, .24), (d + .4, .1)], ('tile', 'yellow')[k % 2], 6)
        for v in (-2, 1.6):
            m.box(0, 0, v, 2.6, .4, .3, 'pile')
            for s in (-1, 1):
                m.beam((s * 1.25, 0, v), (s * .9, 1.3, v), .16, 'pile')
    return f


def yacht(c='sky', L=15.):
    """돛을 올린 요트. h=0 은 물 위."""
    def f(m):
        d = hull(m, L, 4., 1.5, color='lime', stripe=c, boot='red', sheer=.24, full=.36, n=8, wall=.15, stern=.6)
        tier(m, [(d, -1.1, 1.1, -3, 3), (d + .7, -.9, .9, -2.6, 2)], ['pane'], cap='lime')
        H = L * 1.25
        m.beam((0, d, 1), (0, d + H, 1), .22, 'cream', 5); m.beam((0, d + 1.6, 1), (.8, d + 1.5, -L * .42), .16, 'cream', 4)
        a, b, k = (0, d + H - .4, .8), (0, d + 1.8, .8), (1., d + 1.7, -L * .4)
        belly = (.9, d + H * .4, -L * .12)
        for tri in ((a, b, belly), (b, k, belly), (k, a, belly)):
            m.quad(tri, 'sail', (1, 0, 0)); m.quad(tri, 'sail', (-1, 0, 0))
        tri = ((0, d + H * .9, 1.1), (.7, d + 1, 1.7), (0, d + .8, L/2 - .4))
        m.quad(tri, c, (1, 0, 0)); m.quad(tri, c, (-1, 0, 0))
    return f


def pier(m, L=40., lite=False):
    """나무 선착장: 긴 기둥(18m) 위 널다리(높이 2.2m)와 끝 오두막. v=0 이 뭍."""
    n = 6 if lite else 26
    for i in range(n):
        m.box(0, 2.05, -L * (i + .5) / n, 3.6, .16, L / n - (.0 if lite else .07), 'plank' if i % 3 else 'plank2')
    for i in range(3 if lite else 8):
        z = -1.5 - (L - 3) * i / (2 if lite else 7)
        for s in (-1, 1):
            m.beam((s * 2.3, -18, z), (s * 1.7, 3.2, z), .32, 'pile', 4 if lite else 6)
        m.box(0, 1.8, z, 4, .25, .3, 'pile')
        for q in (0, -8):
            m.beam((-1.9, q + 1.4, z), (2.1, q - 7, z), .2, 'pile', 3); m.beam((1.9, q + 1.4, z), (-2.1, q - 7, z), .2, 'pile', 3)
    m.box(0, 2.05, -L - 3, 8.5, .2, 7, 'plank'); m.box(.8, 2.2, -L - 3.4, 4.4, 2.8, 3.6, 'sea'); gable(m, .8, 5, -L - 3.4, 4.4, 3.6, 1.4, 'tile', wall='sea')
    if lite:
        return
    for s in (-1, 1):
        for t in (-1, 1):
            m.beam((s * 4.3, -18, -L - 3 + t * 3.2), (s * 3.9, 3.1, -L - 3 + t * 3.2), .34, 'pile', 6)
        m.beam((s * 1.7, 3.1, -1), (s * 1.7, 3.1, -L), .07, 'cream', 4)
    m.box(.8, 2.2, -L - 1.58, 1.1, 2.1, .08, 'lime'); person(m, -2.6, 2.25, -L - 1, random.Random(3)); person(m, -.6, 2.2, -L * .5, random.Random(4))
    for k in range(4):
        m.tube(-2.9 + k * .7, -L - 5.4, [(2.25, .28), (2.8, .33)], ('tile', 'yellow')[k % 2], 6)


def boathouse(c='sea', lite=False, seed=1):
    """널벽 배 창고와 그물 걸이"""
    def f(m):
        r = random.Random(seed)
        m.box(0, -1, 0, 7.4, 1.25, 10.4, 'fort2'); m.box(0, .25, 0, 7, 3.6, 10, c)
        with m.moved(0, 0, 0, math.pi / 2):
            gable(m, 0, 3.85, 0, 10, 7, 2.4, 'tile', wall=c) if not lite else hip(m, 0, 3.85, 0, 10, 7, 2.4)
        m.box(0, .25, 5, 4.4, 3.2, .1, 'lime')
        if lite:
            return
        for k in range(12):
            m.box(-3.4 + k * .62, .25, 5.03, .07, 3.5, .08, 'cream')
        for s in (-1, 1):
            m.box(s * 1.05, .3, 5.1, 2., 3., .1, 'plank'); m.beam((s * 1.9, .4, 5.18), (s * .2, 3.1, 5.18), .1, 'cream')
            for k in range(3):
                m.box(s * 3.5, 1.4, -3 + k * 3, .12, 1.2, 1.1, 'pane')
        m.quad([(.9 * math.cos(i * TAU / 8), 4.9 + .5 * math.sin(i * TAU / 8), 5.06) for i in range(8)], 'pane', (0, 0, 1))
        for u in (5, 6.6, 8.2):
            m.beam((u, 0, 2.4), (u, 2.3, 2.4), .12, 'pile')
        m.beam((4.8, 2.25, 2.4), (8.4, 2.25, 2.4), .1, 'pile')
        for i in range(8):
            u = 5 + i * .42
            for s in (1, -1):
                m.quad([(u, 2.2, 2.4), (u + .4, 2.2, 2.4), (u + .5, r.uniform(.4, .9), 2.6), (u - .05, r.uniform(.4, .9), 2.6)], 'sky' if i % 2 else 'sea', (0, 0, s))
        for i in range(5):
            m.box(5 + (i % 3) * .95, (i // 3) * .55, 3.9, .85, .5, .6, ('plank', 'tile', 'yellow')[i % 3])
        for i in range(4):
            m.tube(4.4, -1 + i * .8, [(1.2, .1), (1.5, .26), (1.8, .1)], ('red', 'yellow', 'lime')[i % 3], 6)
    return f


def beach_set(seed):
    """모래 위 파라솔과 돗자리, 사람"""
    def f(m):
        r = random.Random(seed)
        for k in range(3):
            u, v = -4.5 + k * 4.4, r.uniform(-1.4, 1.4)
            c = (('red', 'lime'), ('sky', 'lime'), ('yellow', 'tile'))[(k + seed) % 3]
            m.beam((u, 0, v), (u + .3, 2.5, v), .07, 'lime', 4); m.tube(u + .3, v, [(1.95, 1.7), (2.6, .05)], lambda j, i: c[i % 2], 9, False); m.tube(u + .3, v, [(1.93, 1.65), (2.5, .05)], 'cream', 5, False)
            for s in (-1, 1):
                m.quad([(u + s * .95 - .4, .06, v - 1), (u + s * .95 + .4, .06, v - 1), (u + s * .95 + .4, .06, v + 1), (u + s * .95 - .4, .06, v + 1)], r.choice(('sky', 'pink', 'yellow', 'lime')), (0, 1, 0))
            person(m, u + 1, .05, v + .2, r, True)
            if r.random() < .6:
                person(m, u - 1.6, 0, v + 1.2, r)
    return f


def bridge(m, spans=6, S=46., H=46., lite=False):
    """바다를 건너는 아치 다리. 상판 높이 46m, 길이 약 280m."""
    m.reach(14.)
    L = spans * S
    top, w = H, 5.
    m.box(0, top, 0, L + 24, 1.1, 2 * w + 1.4, 'fort1')
    for s in (-1, 1):
        m.box(0, top + 1.1, s * (w + .3), L + 24, 1.2, .5, 'cream')
    for i in range(spans + 1):
        u = -L/2 + i * S
        m.box(u, -1, 0, 9, 6, 2 * w + 3, 'rk3'); m.box(u, 5, 0, 6, top - 5, 2 * w, 'fort1'); m.box(u, top - 17, 0, 7, 1., 2 * w + .8, 'cream')
        for s in (-1, 1):
            m.box(u, 5, s * w, 2.6, top - 5, 1.6, 'fort2'); m.box(u, top + 1.1, s * (w + .3), 2.2, 2.4, 1.6, 'fort1')
    n = 9
    for i in range(spans):
        c, R = -L/2 + (i + .5) * S, S/2 - 3
        arc = [(c - R * math.cos(math.pi * k / n), top - 18 + 15 * math.sin(math.pi * k / n)) for k in range(n + 1)]
        for (x, y), (p, q) in zip(arc, arc[1:]):
            for s in (-1, 1):
                m.quad([(x, y, s * w), (p, q, s * w), (p, top, s * w), (x, top, s * w)], 'fort1', (0, 0, s))
                k = lambda a, b: (c + (a - c) * 1.05, top - 18 + (b - top + 18) * 1.09)
                (a, b), (d, e) = k(x, y), k(p, q)
                m.quad([(x, y, s * (w + .25)), (p, q, s * (w + .25)), (d, e, s * (w + .25)), (a, b, s * (w + .25))], 'cream', (0, 0, s))
            m.quad([(x, y, -w), (p, q, -w), (p, q, w), (x, y, w)], 'fort3', (0, -1, 0))


SEASIDE = {
    'lighthouse': lighthouse, 'lighthouse-far': lambda m: lighthouse(m, True), 'balustrade': balustrade, 'balustrade-far': lambda m: balustrade(m, lite=True),
    'parasols-a': parasols(1), 'parasols-b': parasols(2), 'flags-a': flags(1), 'flags-b': flags(2), 'viewer': viewer, 'crowd-a': crowd(1), 'crowd-b': crowd(2, 6, 6),
    'stand': stand, 'stand-far': lambda m: stand(m, lite=True), 'pits': pits, 'pits-far': lambda m: pits(m, True), 'kiosk': kiosk,
    'wall-a': stone_wall(), 'wall-b': stone_wall(10, 1.3, 2), 'wall-a-far': stone_wall(lite=True), 'wall-b-far': stone_wall(10, 1.3, lite=True),
    'dinghy-a': dinghy('sea'), 'dinghy-b': dinghy('tile'), 'dinghy-c': dinghy('yellow'), 'yacht-a': yacht(), 'yacht-b': yacht('red', 13.), 'pier': pier, 'pier-far': lambda m: pier(m, lite=True),
    'boathouse-a': boathouse(), 'boathouse-b': boathouse('sky', seed=2), 'boathouse-a-far': boathouse(lite=True), 'boathouse-b-far': boathouse('sky', True),
    'beach-a': beach_set(1), 'beach-b': beach_set(2), 'bridge': bridge,
}
