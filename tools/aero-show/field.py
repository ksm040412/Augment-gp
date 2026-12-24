"""에어로 필드 건물·장비·장식 모양 (개발용). 모두 지어낸 것이다. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0.
비스듬한 땅 위에 놓이므로 건물 바닥은 1.5m 아래까지 이어 둔다."""
import math, random
from mathutils import Vector
import old
import planes

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
PANE = ('p_pane', 'p_sky')
SHIRTS = ('red', 'blue', 'cream', 'orange', 'green', 'white', 'yellow', 'c_teal')
DEEP = 1.5


def ring(u, h, v, r, n, axis='h', ph=0.):
    f = {'h': lambda a, b: (u + a, h, v + b), 'v': lambda a, b: (u + a, h + b, v), 'u': lambda a, b: (u, h + b, v + a)}[axis]
    return [f(r * sin((i + ph) * tau / n), r * cos((i + ph) * tau / n)) for i in range(n)]


def person(m, u, h, v, shirt, up=False, far=False, hat=None, legs='iron'):
    if far:
        m.box(u, h, v, .46, 1.12, .32, shirt)
        return m.box(u, h + 1.12, v, .26, .34, .26, 'skin')
    m.box(u, h, v, .34, .74, .26, legs)
    m.tube(u, v, [(h + .7, .2), (h + 1.14, .26), (h + 1.3, .1)], shirt, 5, False)
    m.tube(u, v, [(h + 1.28, .1), (h + 1.42, .15), (h + 1.6, .09)], hat or 'skin', 5, False)
    if up:
        for s in (-1, 1):
            m.beam((u + s * .22, h + 1.12, v), (u + s * .4, h + 1.72, v + .1), .1, 'skin', 3)


def rail(m, a, b, H=1.05, color='yellow', post=2.4):
    a, b = Vector(a), Vector(b)
    for h in (H, H * .5):
        m.beam((a.x, a.y + h, a.z), (b.x, b.y + h, b.z), .07, color, 3)
    k = max(1, round((b - a).length / post))
    for i in range(k + 1):
        q = a + (b - a) * i / k
        m.beam(tuple(q), (q.x, q.y + H, q.z), .07, color, 3)


def wheels(m, us, vs, r, w, n=8):
    for v in vs:
        for u in us:
            m.wheel(u, r, v, r, w, n, 1 if u > 0 else -1)


# ---- 건물 ----
def hangar(open_):
    def make(m, far=False):
        """둥근 지붕 격납고(36m). 앞선 시범 모델에 골함석 무늬와 넓은 문을 더했다. 열린 쪽에는 경비행기 둘과 정비대가 있다."""
        w, l, h, rise = 36, 28, 11.4, 5.6
        if not far:
            m.ribbed = True
            old.hangar(m, open_)
            m.ribbed = False
        else:
            arc = lambda i, k=1.02: (-w/2 * k * cos(i * pi / 8), h + sin(i * pi / 8) * rise * k)
            for s in (-1, 1):
                m.box(s * (w/2 - .3), 0, 0, .6, h + .3, l, 'c_wall')
            m.box(0, 0, -l/2 + .3, w - .6, h, .6, 'inner')
            m.loft([[(*arc(i), v) for i in range(9)] for v in (-l/2 - .7, l/2 + 1.1)], 'c_roof', True, closed=False, out=(0, 1, 0))
            for v, c in ((l/2, 'white'), (-l/2, 'c_wall')):
                m.quad([(-w/2, h, v)] + [(*arc(i, .97), v) for i in range(1, 8)] + [(w/2, h, v)], c, (0, 0, v))
            m.quad([(-w/2, 9.6, l/2 + .05), (w/2, 9.6, l/2 + .05), (w/2, 11.1, l/2 + .05), (-w/2, 11.1, l/2 + .05)], PANE, (0, 0, 1))
            m.box(0, 8.6, l/2 - .1, w, .9, 1.3, 'a_')
            for u, k in (((-13.4, 8.6), (13.4, 8.6)) if open_ else ((0, w - .8),)):
                m.box(u, 0, l/2 - .2, k, 8.6, .5, 'white' if open_ else 'grey')
            # 가까운 모델로 바뀔 때 눈에 띄지 않게 앞면의 색 띠·작은 창·문살을 남긴다
            m.loft([[(*arc(i, k), l/2 + v) for i in range(9)] for k, v in ((.95, 1.12), (1.05, 1.12))], 'a_', False, closed=False, out=(0, 0, 1))
            for u in (-4.6, 0, 4.6):
                m.quad([(u - 1.6, 12.6, l/2 + .06), (u + 1.6, 12.6, l/2 + .06), (u + 1.6, 14, l/2 + .06), (u - 1.6, 14, l/2 + .06)], PANE, (0, 0, 1))
            for u in ((-15.2, -11.6, 11.6, 15.2) if open_ else (-15, -9, -3, 3, 9, 15)):
                m.quad([(u - 1.3, 5.6, l/2 + .08), (u + 1.3, 5.6, l/2 + .08), (u + 1.3, 6.7, l/2 + .08), (u - 1.3, 6.7, l/2 + .08)], PANE, (0, 0, 1))
                m.box(u + (1.8 if u < 0 else -1.8), .2, l/2 + .05, .3, 8.2, .1, 'concd')
            m.box(w/2 + 2.1, 0, -4, 4.2, 3.7, 12, 'cream')
        m.box(0, -DEEP, 0, w + .4, DEEP + .1, l + .4, 'concd')
        if open_:
            for u, v, a in ((-4.6, 3.5, .35), (5.2, -3.2, -.4)):
                n0 = len(m.bm.verts)
                (planes.light if u < 0 else planes.biplane)(m, far)
                m.move(n0, u, .1, v, a)
            if not far:
                for u in (-9.5, 10.5):
                    m.box(u, 0, 5, 1.6, 1.1, 1.0, 'red', .06)
                    m.box(u, 0, 7.4, 2.6, .9, .9, 'c_teal', .06)
                    person(m, u + (1.8 if u < 0 else -1.8), .1, 6, 'orange', hat='yellow')
    return make


def pit(m, far=False):
    """격납고 피트(42m): 낮은 활 모양 지붕, 차고 문 여섯, 위층 유리 관람석."""
    W, D, H = 42, 17, 8.2
    m.box(0, -DEEP, 0, W, DEEP + H, D, 'c_wall')
    m.box(0, -DEEP, D/2 + 2.2, W + 1, DEEP + .12, 4.6, 'concl')
    for i in range(6):
        u = (i - 2.5) * 6.8
        m.box(u, .1, D/2 - .02, 5.6, 3.5, .14, 'black' if i % 3 != 1 else 'c_door')
        m.box(u, 3.55, D/2 + .12, 5.9, .5, .3, 'a_')
        if not far:
            for s in (-1, 1):
                m.box(u + s * 3.1, 0, D/2 + .15, .5, 4.0, .4, 'white')
            if i % 3 != 1:
                m.quad([(u - 2.5, .4, D/2 + .08), (u + 2.5, .4, D/2 + .08), (u + 2.5, 1.2, D/2 + .08), (u - 2.5, 1.2, D/2 + .08)], 'c_teal' if i % 2 else 'red', (0, 0, 1))
                m.box(u - 1.6, .1, D/2 + 1.6, 1.3, 1.0, .8, 'red' if i % 2 else 'blue', .05)
                person(m, u + .9, .1, D/2 + 1.9, SHIRTS[i], hat='white')
            m.box(u + 3.4, 2.9, D/2 + .4, .5, .3, .3, 'g_lamp', bottom=True)
    m.box(0, 4.4, D/2 + 1.1, W + .8, .35, 3.4, 'concl', bottom=True)
    m.quad([(-W/2 + .4, 4.9, D/2 + .06), (W/2 - .4, 4.9, D/2 + .06), (W/2 - .4, 7.6, D/2 + .06), (-W/2 + .4, 7.6, D/2 + .06)], PANE, (0, 0, 1))
    for i in range(3 if far else 13):
        m.box(-W/2 + .4 + i * (W - .8) / (2 if far else 12), 4.75, D/2 + .1, .28, 3.0, .24, 'white')
    seg = 6 if far else 12
    arc = lambda i, k, d=0: (-W/2 * k * cos(i * pi / seg), H + d + 2.7 * sin(i * pi / seg))
    m.loft([[(*arc(i, 1.02), v) for i in range(seg + 1)] for v in (-D/2 - .5, D/2 + 2.4)], 'c_roof', True, closed=False, out=(0, 1, 0))
    m.loft([[(*arc(i, 1.02, -.35), v) for i in range(seg + 1)] for v in (-D/2 - .5, D/2 + 2.4)], 'inner', True, closed=False, out=(0, -1, 0))
    m.loft([[(*arc(i, 1.02, d), D/2 + 2.4) for i in range(seg + 1)] for d in (-.45, .12)], 'a_', False, closed=False, out=(0, 0, 1))
    m.quad([(*arc(i, .98), D/2 + .1) for i in range(seg + 1)], 'white', (0, 0, 1))
    m.quad([(*arc(i, .98), -D/2 - .02) for i in range(seg + 1)], 'c_wall', (0, 0, -1))
    if not far:
        rail(m, (-W/2, 4.75, D/2 + 2.7), (W/2, 4.75, D/2 + 2.7), 1.05, 'white', 3)
        r = random.Random(5)
        for i in range(16):
            person(m, r.uniform(-19, 19), 4.75, D/2 + 1.9 + r.uniform(-.4, .4), SHIRTS[r.randrange(8)], r.random() < .5)
        m.text('AERO PIT', 0, 9.0, D/2 + .18, 1.15, 'c_navy')


def stand(m, far=False):
    """에어쇼 관중석(32m): 일곱 줄, 관중, 날개처럼 들린 지붕."""
    W, N = 32, 7
    r = random.Random(11)
    for j in range(N):
        v = 4.6 - j * 1.25
        m.box(0, -DEEP, v, W, DEEP + 1.1 + j * .72, 1.3, ('concl', 'conc')[j % 2])
        k = 26 if not far else 13
        for i in range(k):
            if r.random() < (.12 if not far else .05):
                continue
            u = -W/2 + (i + .5) * W / k + r.uniform(-.2, .2)
            c = SHIRTS[r.randrange(8)]
            y = 1.1 + j * .72
            if far:
                m.box(u, y, v, 1.5, .95, .5, c)
            else:
                up = r.random() < .2
                m.box(u, y, v, .5, .85 + .3 * up, .4, c)
                m.box(u, y + .85 + .3 * up, v, .28, .32, .28, 'skin' if i % 4 else 'cream')
    top = lambda v: 9.4 + (v + 5) * .19
    for i in range(3 if far else 5):
        u = -W/2 + .6 + i * (W - 1.2) / (2 if far else 4)
        m.beam((u, 0, -4.4), (u, top(-4.4), -4.4), .4, 'white')
        m.beam((u, 6.4, -4.4), (u, top(2.6) - .2, 2.6), .26, 'white')
    P = lambda s, v, d=0.: (s * (W/2 + .8), top(v) + d, v)
    m.quad([P(-1, -5.6, .25), P(1, -5.6, .25), P(1, 5.8, .25), P(-1, 5.8, .25)], 'c_white', (0, 1, 0))
    m.quad([P(-1, -5.6), P(1, -5.6), P(1, 5.8), P(-1, 5.8)], 'c_teal', (0, -1, 0))
    m.quad([P(-1, 5.8, -.45), P(1, 5.8, -.45), P(1, 5.8, .3), P(-1, 5.8, .3)], 'a_', (0, 0, 1))
    for s in (-1, 1):
        m.quad([P(s, -5.6, -.1), P(s, 5.8, -.1), P(s, 5.8, .3), P(s, -5.6, .3)], 'a_', (s, 0, 0))
        m.quad([(s * W/2, -DEEP, -4.4), (s * W/2, -DEEP, 5.2), (s * W/2, 1.1, 5.2), (s * W/2, 5.4, -4.4)], 'c_wall', (s, 0, 0))
    m.box(0, -DEEP, -4.6, W, DEEP + 8.6, .3, 'c_teal')
    if not far:
        rail(m, (-W/2, 1.1, 5.2), (W/2, 1.1, 5.2), 1.0, 'white', 4)
        m.text('AIR SHOW', 0, .05, 5.28, .85, 'c_navy')
        for i in range(7):
            u = -W/2 + 1 + i * (W - 2) / 6
            m.beam((u, top(5.4), 5.4), (u, top(5.4) + 3.2, 5.4), .08, 'white', 3)
            m.quad([(u, top(5.4) + 3.1, 5.4), (u, top(5.4) + 1.9, 5.4), (u + 1.7, top(5.4) + 2.2, 5.5), (u + 1.7, top(5.4) + 2.9, 5.5)], SHIRTS[i], (0, 0, 1))


def bleacher(m, far=False):
    """지붕 없는 낮은 관람대(14m)."""
    r = random.Random(3)
    for j in range(4):
        v = 2.2 - j * 1.2
        m.box(0, .5 + j * .6, v, 14, .14, 1.0, 's_mid', bottom=True)
        for i in range(7 if far else 13):
            if r.random() < .16:
                continue
            u = -6.6 + (i + .5) * 13.2 / (7 if far else 13)
            m.box(u, .64 + j * .6, v, 1.2 if far else .48, .85, .4, SHIRTS[r.randrange(8)])
            if not far:
                m.box(u, 1.49 + j * .6, v, .28, .32, .28, 'skin')
    for u in (-6.8, 0, 6.8):
        m.beam((u, -.8, 2.6), (u, 2.3, -1.6), .16, 'white', 4)
        m.beam((u, -.8, -1.6), (u, 3.5, -1.6), .16, 'white', 4)
    rail(m, (-7, 2.4, -1.9), (7, 2.4, -1.9), 1.0, 'white', 7) if not far else None


def tower(m, far=False):
    """관제탑(29m). 앞선 시범 모델."""
    if not far:
        m.box(0, -DEEP, 0, 8.6, DEEP + .05, 8.6, 'conc')
        old.tower(m)
        m.box(8.5, -DEEP, -2, 9, DEEP + 4.2, 9, 'cream')
        m.box(8.5, 4.2, -2, 9.6, .4, 9.6, 'a_', bottom=True)
        m.quad([(4.8, 1.3, 2.56), (12.4, 1.3, 2.56), (12.4, 3.2, 2.56), (4.8, 3.2, 2.56)], PANE, (0, 0, 1))
        return
    m.tube(0, 0, [(-DEEP, 4.5), (3.4, 4.4), (3.5, 2.7), (15.6, 2.2), (18.6, 4.3), (19.4, 5.4)], lambda j, i: 'cream' if j == 0 else 'a_' if j == 4 else 'conc', 8, False, 'grey')
    m.tube(0, 0, [(19.5, 4.1), (20.4, 4.3), (23.3, 5.0), (23.4, 5.9), (24.3, 5.4), (24.4, 1.9), (26.4, 1.4)], lambda j, i: 'white' if j == 0 else 'p_pane' if j == 1 else 'a_' if j == 2 else 'white', 8, False)
    m.beam((-1.1, 25.3, -.6), (-1.1, 27.6, -.6), .14, 'red', 3)
    m.box(8.5, -DEEP, -2, 9, DEEP + 4.5, 9, 'cream')
    m.box(8.5, 1.3, -2, 9.1, 1.9, 9.1, 'p_pane', bottom=True)


def terminal(m, far=False):
    """여객 터미널(32m)과 탑승교. 앞선 시범 모델에 이름판과 버스 승강장을 더했다."""
    if not far:
        m.box(0, -DEEP, 0, 32.4, DEEP + .05, 20.4, 'conc')
        old.terminal(m)
        m.text('AERO FIELD', -4, 9.25, 10.5, .8, 'c_navy')
        return
    m.box(0, -DEEP, 0, 32, DEEP + 10.4, 20, 'cream')
    for h, H in ((.7, 3), (5.3, 3.7)):
        m.box(0, h, 0, 30.6, H, 20.2, 'p_pane', bottom=True)
        m.box(0, h, 0, 32.2, H, 18.4, 'p_pane', bottom=True)
    m.box(0, 4.15, 0, 32.8, .75, 21, 'a_', bottom=True)
    for v, y, V, Y in ((-11.2, 10.6, 5, 12.8), (5, 12.8, 13.4, 11.9)):
        m.quad([(-17.2, y, v), (17.2, y, v), (17.2, Y, V), (-17.2, Y, V)], 'white', (0, 1, 0))
    for s in (-1, 1):
        m.quad([(s * 17.2, 10.2, -11.2), (s * 17.2, 11.7, 13.4), (s * 17.2, 12, 13.4), (s * 17.2, 12.9, 5), (s * 17.2, 10.8, -11.2)], 'a_', (s, 0, 0))
    m.quad([(-17.2, 11.4, 13.4), (17.2, 11.4, 13.4), (17.2, 12, 13.4), (-17.2, 12, 13.4)], 'a_', (0, 0, 1))
    m.tube(7, 11.9, [(0, .7), (4.5, .7), (4.6, 2), (8, 2)], 'white', 6, False)
    m.box(7, 4.5, 17.5, 3.4, 3.4, 9, 'white', bottom=True)
    m.box(7, 5.4, 17.5, 3.5, 1.5, 8.6, 'p_pane', bottom=True)
    m.box(7, 4.3, 22, 3.9, 3.8, 2.5, 'a_', bottom=True)


def concourse(m, far=False):
    """유리 통로동(34m): 물결 지붕과 탑승구 번호."""
    W, D = 34, 13
    m.box(0, -DEEP, 0, W, DEEP + 1.0, D, 'conc')
    m.box(0, 1.0, 0, W - .8, 5.8, D - .8, PANE)
    k = 6 if far else 12
    for i in range(k + 1):
        u = -W/2 + .3 + i * (W - .6) / k
        for s in (-1, 1):
            m.box(u, 0, s * (D/2 - .2), .32, 6.8, .5, 'white')
    m.box(0, 3.6, 0, W + .1, .4, D - .1, 'white', bottom=True)
    for i in range(4):
        a, b = -W/2 - .6 + i * (W + 1.2) / 4, -W/2 - .6 + (i + 1) * (W + 1.2) / 4
        n = 2 if far else 5
        for s, h, c in ((1, .5, 'c_white'), (-1, 0, 'white')):
            pts = [(a + (b - a) * j / n, 6.7 + h + 1.3 * sin(pi * j / n)) for j in range(n + 1)]
            m.loft([[(*p, v) for p in pts] for v in (-D/2 - 1, D/2 + 1.6)], c, True, closed=False, out=(0, s, 0))
        pts = [(a + (b - a) * j / n, 6.7 + 1.3 * sin(pi * j / n)) for j in range(n + 1)]
        for v in (-D/2 - 1, D/2 + 1.6):
            for p, q in zip(pts, pts[1:]):
                m.quad([(*p, v), (*q, v), (q[0], q[1] + .5, v), (p[0], p[1] + .5, v)], 'a_', (0, 0, v))
        if not far:
            u = (a + b) / 2
            m.box(u, 4.3, D/2 + .5, 2.0, 1.7, .25, 'yellow', .05, bottom=True)
            m.text('ABCD'[i] if i < 4 else 'E', u, 4.55, D/2 + .65, 1.2, 'black')


def tanks(m, far=False):
    """항공유 탱크 셋(높이 10m)과 방유벽, 계단."""
    n = 10 if far else 18
    m.box(0, -DEEP, 0, 40, DEEP + .9, 15, 'conc')
    m.box(0, .9, 0, 39.2, .02, 14.2, 'concd')
    for i in range(3):
        u = (i - 1) * 12.8
        m.tube(u, 0, [(.6, 5.3), (4, 5.3), (5.3, 5.3), (9.8, 5.3), (10.1, 5.0), (11.0, 1.2)], lambda j, k: 'a_' if j == 1 else 'c_white', n, True, 'white')
        if not far:
            m.tube(u, 0, [(9.6, 5.42), (9.8, 5.42)], 's_dark', n, False, False)
            for k in range(13):                                             # 감아 오르는 계단
                a = -.6 + k * .13
                m.box(u + 5.75 * sin(a), 1.2 + k * .68, 5.75 * cos(a), .9, .1, .9, 's_dark', bottom=True, turn=a)
            for k in range(6):
                a, b = -.6 + k * .28, -.6 + (k + 1) * .28
                f = lambda q, o: (u + 6.2 * sin(q), 2.2 + (q + .6) / .13 * .68 + o, 6.2 * cos(q))
                m.beam(f(a, 0), f(b, 0), .08, 'yellow', 3)
            m.box(u, 1.4, 5.35, 2.6, 1.1, .1, 'red', bottom=True)
            m.beam((u, 1.4, 5.2), (u, 1.4, 8), .34, 's_mid', 6)
            m.box(u, .9, 7.4, .9, 1.0, .7, 'red')
    if not far:
        m.beam((-17, 1.4, 7.9), (17, 1.4, 7.9), .34, 's_mid', 6)


def firehouse(m, far=False):
    """공항 소방대(22m): 빨간 문 셋과 훈련탑."""
    m.box(0, -DEEP, 0, 22, DEEP + 6, 12, 'white')
    m.box(0, 6, 0, 22.8, .5, 12.8, 'red', bottom=True)
    for i in range(3):
        u = -6.4 + i * 5.6
        m.box(u, .1, 6.02, 4.6, 4.6, .15, 'c_red' if i != 1 else 'black')
        if not far:
            for h in (1.6, 2.6, 3.6):
                m.box(u, h, 6.12, 3.8, .5, .06, 'p_pane' if i != 1 else 'black', bottom=True)
    m.box(8.4, -DEEP, -1, 4.6, DEEP + 12, 4.6, 'c_red')
    m.box(8.4, 9.4, -1, 4.8, 1.6, 4.8, 'p_pane', bottom=True)
    m.box(8.4, 12, -1, 5.4, .4, 5.4, 'white', bottom=True)
    if not far:
        m.text('RESCUE', -3, 5.0, 6.12, .8, 'red')


def office(m, far=False):
    """정비 사무동(20m, 2층)."""
    m.box(0, -DEEP, 0, 20, DEEP + 7.2, 10, 'cream')
    for h in (1.2, 4.6):
        for s in (-1, 1):
            m.quad([(-9.4, h, s * 5.04), (9.4, h, s * 5.04), (9.4, h + 1.8, s * 5.04), (-9.4, h + 1.8, s * 5.04)], PANE, (0, 0, s))
            m.quad([(s * 10.04, h, -4.2), (s * 10.04, h, 4.2), (s * 10.04, h + 1.8, 4.2), (s * 10.04, h + 1.8, -4.2)], PANE, (s, 0, 0))
    if not far:
        for i in range(8):
            m.box(-9.4 + i * 18.8 / 7, 0, 5.1, .3, 7.2, .3, 'white')
        m.box(-4, 7.6, -1, 4, 1.4, 3, 'c_wall')
        m.tube(4, -1, [(7.6, .9), (8.6, .9), (8.8, 1.3), (9.0, 1.3)], 's_mid', 8, False)
        m.box(0, 3.4, 5.8, 5, .25, 1.8, 'a_', bottom=True)
    m.box(0, 7.2, 0, 20.8, .45, 10.8, 'a_', bottom=True)


def shed(m, far=False):
    """반원 막사형 작은 격납고(16m)."""
    n = 6 if far else 12
    arc = lambda i, k=1.: (-8 * k * cos(i * pi / n), 7.4 * k * sin(i * pi / n) - .3)
    m.loft([[(*arc(i), v) for i in range(n + 1)] for v in (-9, -3, 3, 9)], 'c_roof', True, closed=False, out=(0, 1, 0))
    for v in (-8.9, 8.6):
        m.quad([(*arc(i, .97), v) for i in range(n + 1)], 'white', (0, 0, v))
    m.box(0, -DEEP, 0, 16.4, DEEP + .3, 18, 'conc')
    m.box(0, 0, 8.65, 9.4, 5.0, .2, 'c_teal')
    m.box(0, 5.0, 8.7, 10, .5, .4, 'a_', bottom=True)
    if not far:
        for v in (-6, 0, 6):
            m.loft([[(*arc(i, 1.02), v + d) for i in range(n + 1)] for d in (-.2, .2)], 'grey', False, closed=False, out=(0, 1, 0))
        for u in (-2.3, 0, 2.3):
            m.box(u, .1, 8.78, .14, 4.8, .1, 'white')


def enginestand(m, far=False):
    """엔진 정비대: 받침 위 제트 엔진, 옆의 발판과 정비사."""
    n = 8 if far else 16
    E = lambda u, r: ring(u, 2.2, 0, r, n, 'u')
    m.loft([E(-2.6, .5), E(-1.9, .95), E(-.3, 1.05), E(1.5, 1.32), E(2.2, 1.4), E(2.5, 1.25)], lambda j, i: ('s_dark', 's_mid', 's_silver', 'white', 'a_')[j], True, caps=('black', False))
    m.loft([E(2.5, 1.25), E(2.1, 1.1), E(2.05, .2)], lambda j, i: 's_mid' if j == 0 else 'black', True)
    m.loft([E(2.05, .3), E(2.6, .03)], 's_silver', True)
    m.box(0, .5, 0, 5.4, .22, 1.7, 'yellow', bottom=True)
    for u in (-1.6, 1.5):
        for s in (-1, 1):
            m.beam((u, .6, s * .8), (u, 1.5, s * .5), .18, 'yellow')
    for u in (-2.2, 2.2):
        for s in (-1, 1):
            m.box(u, 0, s * .8, .5, .5, .24, 'black')
    if not far:
        for i in range(12):
            a = i * tau / 12
            m.beam((2.2, 2.2 + .25 * cos(a), .25 * sin(a)), (2.25, 2.2 + 1.1 * cos(a), 1.1 * sin(a)), .13, 's_silver', 3)
        for i in range(6):
            a = i * tau / 6
            m.beam((-1.6, 2.2 + 1.02 * cos(a), 1.02 * sin(a)), (.8, 2.2 + 1.16 * cos(a), 1.16 * sin(a)), .12, 's_copper', 4)
        m.box(-3.8, 0, .6, 1.3, 1.1, 1.3, 'red', .06)
        for k in range(4):
            m.box(.4, 0, 2.7 - k * .4, 2.2, .3 + k * .3, .4, 's_mid')
        person(m, .4, 1.2, 1.5, 'orange', True, hat='yellow')
        person(m, -2.4, 0, 1.9, 'blue', hat='yellow')


def radar(m, far=False):
    if not far:
        m.box(0, -DEEP, 0, 6, DEEP + .05, 6, 'conc')
        return old.radar(m, 14)
    m.box(0, -DEEP, 0, 5.6, DEEP + .6, 5.6, 'conc')
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        m.beam((a * 2.2, .5, b * 2.2), (a * 1.45, 12.8, b * 1.45), .36, 'steel', 3)
        m.beam((a * 2.2, .5, b * 2.2), (-b * 1.7, 9, a * 1.7), .2, 'grey', 3)
    m.box(0, 12.8, 0, 5.4, .8, 5.4, 'dark', bottom=True)
    f = lambda u, h: (u, h, -.9 + (u / 5.4) ** 2 * 1.5)
    for a, b in ((-5.2, -1.8), (-1.8, 1.8), (1.8, 5.2)):
        for h, H, c in ((14.4, 15.5, 'white'), (15.5, 16.7, 'a_'), (16.7, 17.8, 'white')):
            m.quad([f(a, h), f(b, h), f(b, H), f(a, H)], c, (0, 0, 1))


# ---- 활주로 장비 ----
def windsock(m, far=False):
    """바람 자루(7m)."""
    m.tube(0, 0, [(-.6, .14), (6.4, .09)], 'white', 6)
    n, L = 7 if not far else 5, 4
    for i in range(L):
        a, b = i / L, (i + 1) / L
        R = lambda t: [(.3 + 3.6 * t, 6.15 - .7 * t * t + (.52 - .26 * t) * cos(k * tau / n), (.52 - .26 * t) * sin(k * tau / n)) for k in range(n)]
        m.loft([R(a), R(b)], 'white' if i % 2 else 'orange', True)
    m.box(0, -.5, 0, 1.6, .7, 1.6, 'orange')


def edgelight(m):
    m.tube(0, 0, [(-.2, .22), (.1, .22), (.14, .12), (.5, .12)], 'yellow', 6, False, False)
    m.tube(0, 0, [(.48, .2), (.78, .17), (.88, .06)], 'g_lamp', 6, False)


def bluelight(m):
    m.tube(0, 0, [(-.2, .18), (.35, .1)], 'iron', 5, False, False)
    m.tube(0, 0, [(.33, .17), (.6, .15), (.68, .05)], 'g_blue', 6, False)


def approach(m, far=False):
    """진입등 받침 줄(가로 9m, 높이 3m)."""
    m.beam((-4.5, 2.6, 0), (4.5, 2.6, 0), .2, 'orange')
    for u in (-3.6, 0, 3.6):
        m.beam((u, -.8, 0), (u, 2.6, 0), .16, 'orange', 4)
    for i in range(5):
        u = -4 + i * 2
        m.box(u, 2.7, .1, .55, .5, .4, 'iron', bottom=True)
        m.quad(ring(u, 2.95, .32, .2, 6, 'v'), 'g_lamp', (0, 0, 1))


def papi(m):
    """진입각 표시등 넷."""
    for i in range(4):
        u = -3.6 + i * 2.4
        m.box(u, .3, 0, 1.1, .55, .9, 'orange', bottom=True)
        for s in (-.35, .35):
            m.beam((u + s, -.2, 0), (u + s, .4, 0), .08, 'iron', 3)
        m.quad([(u - .42, .4, .47), (u + .42, .4, .47), (u + .42, .75, .47), (u - .42, .75, .47)], 'g_red' if i > 1 else 'g_white', (0, 0, 1))


def sign(text, back, ink):
    def make(m, far=False):
        """유도로 표지판."""
        w = .75 * len(text) + .7
        m.box(0, .45, 0, w, 1.25, .28, back, .04, bottom=True)
        for s in (-1, 1):
            m.beam((s * w * .35, -.5, 0), (s * w * .35, .5, 0), .12, 'iron', 3)
        if not far:
            m.text(text, 0, .68, .16, .8, ink)
    return make


def localizer(m, far=False):
    """활주로 끝 안테나 줄(18m)."""
    for i in range(5 if far else 9):
        u = -8 + i * 16 / (4 if far else 8)
        m.beam((u, -.6, 0), (u, 2.4, 0), .14, 'orange' if i % 2 else 'white', 3)
        m.box(u, 1.7, .5, .12, .5, 1.6, 'orange', bottom=True)
    m.beam((-8.6, 1.5, 0), (8.6, 1.5, 0), .16, 'white')


# ---- 지상 차량 ----
def fueltruck(m, far=False):
    if not far:
        return old.fuel_truck(m)
    m.box(0, .5, 0, 2.3, .6, 7, 'black', bottom=True)
    m.box(0, .8, 2.45, 2.4, 2.0, 1.9, 'white', bottom=True)
    m.box(0, 1.65, 2.5, 2.46, .85, 1.96, 'p_pane', bottom=True)
    m.box(0, .95, -1, 2.4, 1.9, 4.7, 'white', .3, bottom=True)
    m.box(0, .95, -1, 2.44, 1.94, 1.4, 'a_', .3, bottom=True)


def baggage(m, far=False):
    """수하물 견인차와 수레 셋."""
    if not far:
        old.gear_tug(m)
        z = -9.2
        m.box(0, .5, z, 1.7, .14, 3.2, 'steel', bottom=True)
        for a in (-.68, .68):
            for v in (z - 1, z + 1):
                m.wheel(a, .27, v, .27, .2, 6, 0)
        for u, v, c, h in ((-.4, -1, 'red', .8), (.4, -.9, 'blue', .6), (-.35, .5, 'yellow', .6), (.4, .6, 'c_teal', .9)):
            m.box(u, .64, z + v, .75, h, 1.15, c)
        return person(m, 0, 1.0, 2.6, 'orange', hat='white')
    m.box(0, .2, 3.2, 1.6, .8, 2.8, 'a_', bottom=True)
    m.box(0, 1.0, 2.6, 1.5, 1.0, 1.6, 'white', bottom=True)
    for z, c in ((-.8, 'cream'), (-5, 'orange'), (-9.2, 'red')):
        m.box(0, .3, z, 1.7, 1.1, 3.0, c, bottom=True)


def stairs(m, far=False):
    """탑승 계단차(높이 4.6m)."""
    m.box(0, .5, -.4, 2.1, .5, 6.4, 'white', bottom=True)
    m.box(0, 1.0, 2.2, 2.0, 1.2, 1.6, 'white', .1)
    m.box(0, 1.5, 2.3, 2.06, .65, 1.45, 'p_pane', bottom=True)
    wheels(m, (-.95, .95), (-2.4, 1.9), .42, .3, 6 if far else 8)
    A, B = (0, .9, 1.4), (0, 3.7, -3.4)
    for s in (-1, 1):
        for y, t, c in ((0, .28, 'a_'), (1.0, .1, 'yellow')):
            m.beam((s * .95, A[1] + y, A[2]), (s * .95, B[1] + y, B[2]), t, c, 4)
    k = 3 if far else 11
    for i in range(k):
        t = (i + .5) / k
        m.box(0, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, 1.8, .12, 5.0 / k, 's_mid', bottom=True)
    m.box(0, 3.65, -4.2, 2.1, .16, 1.7, 's_mid', bottom=True)
    m.beam((0, .9, -3), (0, 3.6, -3.8), .3, 's_dark')
    for s in (-1, 1):
        m.beam((s * .95, 4.7, -3.4), (s * .95, 4.7, -5), .1, 'yellow', 3)


def catering(m, far=False):
    """기내식 차(상자를 들어 올린 모습)."""
    m.box(0, .5, 0, 2.2, .45, 7, 'iron', bottom=True)
    m.box(0, .9, 2.6, 2.3, 1.9, 1.8, 'white', .12, bottom=True)
    m.box(0, 1.7, 2.7, 2.36, .8, 1.75, 'p_pane', bottom=True)
    wheels(m, (-1, 1), (-2, 2.4), .48, .34, 6 if far else 9)
    for a, b in ((-2.6, .4), (.4, -2.6)):
        for s in (-1, 1):
            m.beam((s * .9, 1.0, a), (s * .9, 2.9, b), .16, 's_mid', 4)
    m.box(0, 2.9, -1.1, 2.4, 2.3, 4.8, 'white', .08, bottom=True)
    m.box(0, 3.5, -1.1, 2.46, .7, 4.86, 'a_', bottom=True)


def pushback(m, far=False):
    """견인차."""
    m.box(0, .3, 0, 2.5, .95, 5.4, 'yellow', .12, bottom=True)
    m.box(0, 1.25, 1.3, 1.9, .95, 1.6, ('p_pane', 'p_sky'))
    m.box(0, 2.2, 1.3, 2.1, .12, 1.8, 'white', bottom=True)
    m.tube(0, 1.3, [(2.3, .16), (2.55, .12)], 'g_orange', 6)
    wheels(m, (-1.2, 1.2), (-1.7, 1.7), .5, .36, 6 if far else 9)
    m.beam((0, .5, -2.7), (0, .5, -5.6), .16, 'red', 4)


def bus(m, far=False):
    """공항 셔틀버스(13m)."""
    m.box(0, .3, 0, 2.9, 2.75, 12.6, 'white', .16, bottom=True)
    m.box(0, 1.25, 0, 2.96, 1.2, 12.2, 'p_pane', bottom=True)
    m.box(0, 1.35, 0, 2.6, 1.3, 12.68, 'p_pane', bottom=True)
    m.box(0, .55, 0, 2.98, .45, 12.3, 'a_', bottom=True)
    if not far:
        for i in range(6):
            m.box(0, 1.2, -5.2 + i * 2.1, 3.0, 1.3, .16, 'white', bottom=True)
        m.box(0, 3.05, -2, 1.6, .3, 3, 'grey')
    wheels(m, (-1.25, 1.25), (-4, 4.2), .46, .34, 6 if far else 9)


def firetruck(m, far=False):
    """공항 화학 소방차(10m)."""
    m.box(0, .7, -.8, 2.9, 2.3, 7.6, 'k_red', .16, bottom=True)
    m.box(0, .7, 3.9, 2.9, 1.1, 2.0, 'k_red', .1, bottom=True)
    m.box(0, 1.8, 3.8, 2.75, 1.25, 1.9, PANE)
    m.box(0, 3.05, 3.7, 2.9, .16, 2.0, 'white', bottom=True)
    m.box(0, 1.25, -.8, 2.96, .35, 7.4, 'yellow', bottom=True)
    m.beam((0, 3.3, 2.6), (0, 3.7, 5.4), .22, 's_mid', 5)
    wheels(m, (-1.2, 1.2), (-3.2, -1.6, 3.3), .66, .5, 7 if far else 10)
    if not far:
        for s in (-1, 1):
            m.box(s * .8, 3.2, 3.9, .7, .22, .4, 'g_blue', bottom=True)
            for k in range(3):
                m.box(s * 1.47, 1.75, -3.2 + k * 1.9, .06, 1.0, 1.5, 's_mid', bottom=True)
        m.beam((.9, 3.1, -4.4), (.9, 3.1, 1.8), .1, 's_silver', 3)
        m.beam((.4, 3.1, -4.4), (.4, 3.1, 1.8), .1, 's_silver', 3)


def power(m):
    old.gear_power(m)


def flood(m, far=False):
    if not far:
        m.box(0, -1, 0, 1.3, 1.02, 1.3, 'conc')
        return old.gear_floodlight(m)
    m.box(0, -1, 0, 1.3, 1.7, 1.3, 'conc')
    m.beam((0, .6, 0), (0, 10.6, 0), .34, 'steel', 4)
    m.box(0, 10.5, 0, 4.3, .8, .4, 'dark', bottom=True)
    m.quad([(-2, 10.75, .22), (2, 10.75, .22), (2, 11.2, .22), (-2, 11.2, .22)], 'g_lamp', (0, 0, 1))


# ---- 에어쇼 장식 ----
def feather(m, far=False):
    """날개 모양 세로 깃발(6m)."""
    m.beam((0, -.6, 0), (0, 6.2, 0), .1, 'white', 3 if far else 4)
    pts = [(.06, 1.0), (1.0, 1.2), (1.25, 3.2), (1.15, 5.0), (.75, 5.9), (.06, 6.2)]
    for a, b, c, d in ((0, 1, 2, 5), (2, 3, 4, 5)):
        q = [(pts[i][0], pts[i][1], .12 * sin(pts[i][1])) for i in (a, b, c, d)]
        m.quad(q, 'a_', (0, 0, 1))
    if not far:
        m.quad([(.2, 2.2, .16), (1.05, 2.3, .16), (1.1, 2.9, .14), (.2, 2.8, .14)], 'white', (0, 0, 1))
        m.quad([(.2, 3.3, .1), (1.12, 3.4, .1), (1.1, 3.7, .06), (.2, 3.6, .06)], 'white', (0, 0, 1))


def bunting(m, far=False):
    """만국기 줄(18m). 특정 나라 깃발이 아닌 색 세모."""
    for u in (-9, 9):
        m.beam((u, -.6, 0), (u, 5.4, 0), .13, 'white', 4)
        m.tube(u, 0, [(5.4, .14), (5.7, .05)], 'yellow', 5)
    k = 8 if far else 18
    y = lambda t: 5.2 - 1.5 * (1 - (2 * t - 1) ** 2)
    for i in range(k):
        a, b = i / k, (i + 1) / k
        m.beam((-9 + 18 * a, y(a), 0), (-9 + 18 * b, y(b), 0), .04, 'white', 3) if not far else None
        w = .8 / k
        t = (a + b) / 2
        m.quad([(-9 + 18 * (t - w * .5), y(t), .02), (-9 + 18 * (t + w * .5), y(t), .02), (-9 + 18 * t, y(t) - .85, .02)], SHIRTS[i * 3 % 8], (0, 0, 1))


def tent(m, far=False):
    """흰 뾰족 천막 둘과 전시대."""
    for u in (-5.2, 5.2):
        b, e = 4.6, 3.0
        c = [(u - b, e, -b), (u + b, e, -b), (u + b, e, b), (u - b, e, b)]
        t = [(u + x * .9, e + 1.5, z * .9) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        top = (u, e + 4.0, 0)
        for i in range(4):
            j = (i + 1) % 4
            col = 'k_white' if i % 2 == 0 else 'cream'
            m.quad([c[i], c[j], t[j], t[i]], col, (c[i][0] + c[j][0] - 2 * u, .5, c[i][2] + c[j][2]))
            m.quad([t[i], t[j], top], col, (c[i][0] + c[j][0] - 2 * u, 2, c[i][2] + c[j][2]))
            m.quad([c[i], c[j], (c[j][0], e - .5, c[j][2]), (c[i][0], e - .5, c[i][2])], 'a_', (c[i][0] + c[j][0] - 2 * u, 0, c[i][2] + c[j][2]))
            m.beam((c[i][0], -.8, c[i][2]), c[i], .14, 'white', 4)
        m.beam(top, (u, e + 5.0, 0), .08, 'white', 3)
        m.quad([(u, e + 5, 0), (u, e + 4.5, 0), (u + .9, e + 4.7, 0)], 'a_', (0, 0, 1))
        m.box(u, -.5, 1.5, 6, 1.45, 1.2, 'a_')
        if not far:
            m.box(u, .95, 1.5, 6.3, .12, 1.5, 'white', bottom=True)
            for k in range(4):
                person(m, u - 2.6 + k * 1.7, 0, 3.0 + (k % 2) * .7, SHIRTS[(k * 3 + (u > 0)) % 8])
            person(m, u - 1, 0, .2, 'white', hat='red')
            person(m, u + 1.4, 0, .2, 'white', hat='red')


def stall(m, far=False):
    """줄무늬 차양 간식 가게(4m)."""
    m.box(0, -.8, 0, 4, 1.9, 2.4, 'a_')
    m.box(0, 1.1, -1.0, 4, 1.5, .3, 'cream')
    for s in (-1, 1):
        m.box(s * 1.9, 1.1, 0, .2, 1.5, 2.3, 'white')
    m.box(0, 1.1, .9, 4.2, .1, .9, 'white', bottom=True)
    k = 4 if far else 8
    for i in range(k):
        a, b = -2.2 + 4.4 * i / k, -2.2 + 4.4 * (i + 1) / k
        c = 'white' if i % 2 else 'red'
        m.quad([(a, 3.2, -1.2), (b, 3.2, -1.2), (b, 2.5, 1.9), (a, 2.5, 1.9)], c, (0, 1, .2))
        m.quad([(a, 2.5, 1.9), (b, 2.5, 1.9), (b, 2.15, 1.95), (a, 2.15, 1.95)], c, (0, 0, 1))
    m.tube(0, -.2, [(3.0, .1), (3.4, .1), (3.5, .5), (4.0, .62), (4.6, .4), (4.75, .1)], lambda j, i: 'white' if j < 2 else 'pink', 6 if far else 9, True)
    if not far:
        person(m, .5, .3, 0, 'white', hat='red')
        for u, v, c in ((-1.2, 2.7, 'blue'), (.2, 2.9, 'yellow'), (1.3, 3.3, 'green')):
            person(m, u, 0, v, c)


def crowd(seed, W=13):
    def make(m, far=False):
        """난간 앞에 선 관람객."""
        r = random.Random(seed)
        for h in (.55, 1.05):
            m.beam((-W/2, h, 2.0), (W/2, h, 2.0), .08, 'white', 3)
        for i in range(5):
            m.beam((-W/2 + i * W/4, -.6, 2.0), (-W/2 + i * W/4, 1.05, 2.0), .09, 'white', 3)
        for i in range(22):
            u, v = r.uniform(-W/2 + .3, W/2 - .3), 1.5 - abs(r.gauss(0, 1.1))
            person(m, u, -.05, max(-2, v), SHIRTS[r.randrange(8)], r.random() < .3, far or i % 3 == 0, legs=('iron', 'c_navy', 'cream')[i % 3])
        if not far:
            for u, v, c in ((-3.2, -.6, 'red'), (3.6, .1, 'blue')):          # 어깨 위 아이와 풍선
                m.beam((u, 1.6, v), (u + .2, 3.4, v), .03, 'white', 3)
                m.tube(u + .2, v, [(3.3, .05), (3.55, .3), (3.85, .36), (4.15, .22), (4.22, .02)], c, 7)
    return make


def barrier(m):
    """붉은 흰 막음대와 안전 고깔."""
    for i in range(6):
        m.box(-3 + i * 1.2, .5, 0, 1.2, .34, .14, 'red' if i % 2 else 'white', bottom=True)
    for u in (-2.8, 0, 2.6):
        m.beam((u, -.2, -.35), (u, .95, 0), .09, 'iron', 3)
        m.beam((u, -.2, .35), (u, .95, 0), .09, 'iron', 3)
    for u in (-4.4, 4.2):
        m.tube(u, 0, [(-.1, .32), (.05, .3), (.07, .2), (.3, .13), (.45, .09), (.75, .03)], lambda j, i: 'white' if j == 3 else 'orange', 6)


def crew(m):
    """형광 조끼를 입은 지상 요원. 가운데 사람은 유도봉을 들었다."""
    for u, v, c in ((-1.8, 0, 'orange'), (.2, .4, 'yellow'), (2.0, -.2, 'orange')):
        person(m, u, 0, v, c, c == 'yellow', hat='white')
    for s in (-1, 1):
        m.beam((.2 + s * .4, 1.72, .5), (.2 + s * .75, 2.35, .6), .1, 'g_orange', 4)


def flowers(kind):
    a, b = dict(white=('white', 'yellow'), pink=('pink', 'violet'), gold=('yellow', 'orange'))[kind]

    def make(m):
        """들꽃 무더기(4m)."""
        r = random.Random(kind)
        for k in range(26):
            u, v, h, q = r.uniform(-2, 2), r.uniform(-.8, .8), r.uniform(.25, .62), r.random() * pi
            d = (cos(q) * .13, sin(q) * .13)
            m.quad([(u - d[0], -.15, v - d[1]), (u + d[0], -.15, v + d[1]), (u + r.uniform(-.1, .1), h, v)], ('leaf0', 'leaf1'))
            s = r.uniform(.09, .17)
            for p in (0, pi/2):
                e = (cos(q + p) * s, sin(q + p) * s)
                m.quad([(u - e[0], h - s * .5, v - e[1]), (u + e[0], h - s * .5, v + e[1]), (u + e[0], h + s, v + e[1]), (u - e[0], h + s, v - e[1])], a if k % 4 else b)
    return make


def tuft(m):
    """긴 풀 무더기."""
    r = random.Random(4)
    for k in range(15):
        u, v, h, q = r.uniform(-1.6, 1.6), r.uniform(-.6, .6), r.uniform(.35, .8), r.random() * pi
        d = (cos(q) * .16, sin(q) * .16)
        m.quad([(u - d[0], -.15, v - d[1]), (u + d[0], -.15, v + d[1]), (u + r.uniform(-.2, .2), h, v + r.uniform(-.1, .1))], ('leaf0', 'leaf2'))


def blob(m, u, h, v, size, seed, colors, sub=1, rough=.16):
    import bmesh
    r = random.Random(seed)
    made = bmesh.ops.create_icosphere(m.bm, subdivisions=sub, radius=1)['verts']
    for p in made:
        q = p.co * (1 + r.uniform(-rough, rough))
        p.co = Vector((u + q.x * size[0], -v + q.y * size[2], h + q.z * size[1]))
    for f in {f for p in made for f in p.link_faces}:
        f.normal_update()
        m._paint([f], colors[1] if f.normal.z > .15 else colors[0], False)


def tree(seed, pine=False):
    def make(m, far=False):
        """나무(7m)."""
        r = random.Random(seed)
        m.tube(0, 0, [(-.9, .24), (2.6, .15)], 'bark', 4 if far else 6, False, False)
        if pine:
            n = 5 if far else 8
            for i in range(2 if far else 4):
                y = 1.4 + i * (2.6 if far else 1.5)
                q = 2.0 - i * (.8 if far else .42)
                m.tube(0, 0, [(y, q), (y + (3.6 if far else 2.4), .05)], 'leafd' if i % 2 else 'leaf0', n, False, False)
            return
        for i in range(2 if far else 5):
            blob(m, r.uniform(-1, 1) * (i > 0), 3.4 + i * (.9 if far else .62), r.uniform(-1, 1) * (i > 0), (2.1 - i * .2, 1.6, 2.0 - i * .2), seed * 7 + i, ('leaf0', 'leaf1'), 1, .18)
    return make


# ---- 하늘과 먼 배경 ----
def balloon(style):
    def make(m, far=False):
        """열기구(높이 22m)."""
        n = 12 if far else 20
        prof = [(4.2, 1.5), (6.5, 3.4), (9.5, 6.0), (13, 7.7), (16.4, 7.9), (19.4, 6.3), (21.4, 3.4), (22.1, .2)]
        A, B, C = (('red', 'white', 'yellow'), ('blue', 'yellow', 'white'), ('orange', 'c_teal', 'cream'))[style]
        col = lambda j, i: (A if i % 2 else B) if style == 0 else (A, B, C)[(i + j) % 3] if style == 1 else (B if j in (2, 4) else A if i % 4 < 2 else C)
        m.tube(0, 0, prof, col, n, True, A)
        for a in range(4):
            q = (a + .5) * pi / 2
            m.beam((.8 * sin(q), 1.6, .8 * cos(q)), (1.4 * sin(q), 4.3, 1.4 * cos(q)), .07, 'iron', 3)
        m.box(0, 0, 0, 1.7, 1.5, 1.7, 'wood', bottom=True)
        m.box(0, 1.4, 0, 1.9, .2, 1.9, 'woodd', bottom=True)
        for u in (-.4, .4):
            m.box(u, 1.5, 0, .4, .8, .4, 'red' if u > 0 else 'blue')
        m.tube(0, 0, [(2.7, .25), (3.7, .06)], 'g_orange', 5)
    return make


def ridge(seed, W, H, D, forest, rock, snow=False):
    def make(m):
        """먼 산줄기. 굴곡진 능선과 골짜기, 숲과 바위 색."""
        import mathutils.noise as N
        nu, nv = 40, 9
        def y(i, j):
            t, k = i / nu, j / nv
            env = sin(pi * t) ** .7
            p = Vector((t * W / 95 + seed * 7.3, k * 2.1, seed * 1.7))
            peak = .62 + .55 * N.noise(p * .8) + .3 * N.noise(p * 2.1) + .13 * N.noise(p * 4.6)
            spur = .16 * abs(N.noise(Vector((t * W / 26 + seed, k * .9, 3.1))))
            rise = k ** 1.12
            return max(-2, H * env * (peak * rise - spur * rise * (1.25 - k)) - 2 * (1 - k))
        P = [[(-W/2 + W * i / nu + (3 * sin(i * 5.1 + j) if 0 < i < nu else 0), y(i, j), D/2 - D * j / nv + 6 * sin(i * 1.7 + j * 2.3) * (j > 0)) for i in range(nu + 1)] for j in range(nv + 1)]
        r = random.Random(seed)
        for j in range(nv):
            for i in range(nu):
                a, b, c, d = P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]
                for tri in (((a, b, c), (a, c, d)) if (i + j) % 2 else ((a, b, d), (b, c, d))):
                    h = sum(p[1] for p in tri) / 3 / H
                    steep = abs(tri[0][1] - tri[2][1]) / (D / nv)
                    k = h + r.uniform(-.09, .09)
                    m.quad(tri, 'snow' if snow and k > .74 else rock if k > .6 and steep > .55 else forest[int(r.random() * 1.6 + max(0, k) * 2.2) % len(forest)], (0, 1, .6))
        back = [(p[0], -2, p[2] - D * .3) for p in P[-1]]
        for i in range(nu):
            m.quad([P[-1][i], P[-1][i + 1], back[i + 1], back[i]], forest[0], (0, .3, -1))
    return make


def woods(m):
    """먼 숲띠(90m)."""
    r = random.Random(8)
    for i in range(26):
        u, v = -45 + i * 3.6 + r.uniform(-1, 1), r.uniform(-7, 7)
        q = r.uniform(3.2, 5.0)
        if r.random() < .35:
            m.tube(u, v, [(-1, q * .62), (q * 2.6, .1)], 'leafd', 5, False, False)
        else:
            blob(m, u, q * .85, v, (q, q * r.uniform(.9, 1.25), q * .9), i, ('leafd', 'leaf0' if r.random() < .5 else 'leaf1'), 1, .2)


def farm(m):
    """먼 마을과 농장(110m)."""
    r = random.Random(6)
    for i in range(9):
        u, v, w = -50 + i * 12 + r.uniform(-3, 3), r.uniform(-9, 9), r.uniform(6, 11)
        h, d = r.uniform(3.4, 6), r.uniform(5, 7)
        m.box(u, -1, v, w, h + 1, d, ('white', 'cream', 'c_red', 'cream')[i % 4])
        for s in (-1, 1):
            m.quad([(u - w/2 - .4, h - .2, v + s * (d/2 + .5)), (u + w/2 + .4, h - .2, v + s * (d/2 + .5)), (u + w/2 + .4, h + 2.4, v), (u - w/2 - .4, h + 2.4, v)], ('rooft', 'c_roof')[i % 2], (0, 1, s))
        for s in (-1, 1):
            m.quad([(u + s * w/2, h, v - d/2), (u + s * w/2, h, v + d/2), (u + s * w/2, h + 2.3, v)], 'white', (s, 0, 0))
        if i % 3 == 1:
            m.tube(u + w * .8, v, [(-1, 1.8), (9, 1.8), (10.6, .3)], 's_silver', 8)
    for i in range(7):
        q = r.uniform(2.6, 3.8)
        blob(m, r.uniform(-52, 52), q * .9, 10 + r.uniform(-2, 3), (q, q, q), i + 90, ('leafd', 'leaf0'), 1, .2)
