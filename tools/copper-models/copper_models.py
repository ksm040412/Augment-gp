"""코퍼 웍스 모델 모양. m 은 build.py 의 Works. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. 수치는 모두 제안."""
import math, random
import bmesh
from mathutils import Vector

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
COLORS = dict(
    b_red=0xb5533b, b_dark=0x8a3f30, b_light=0xcb7350, b_brown=0x99533b, b_white=0xe6e0d4, b_band=0xc23a2c,
    stone=0xd9cfbc, conc=0xbcbcb6, concd=0x8f928f, concl=0xd3d3cc, white=0xeceeea, black=0x23282b, iron=0x3c464c, ironl=0x67747b,
    s_silver=0xd3dade, s_mid=0xa3afb5, s_dark=0x66737a, s_copper=0xd58449, s_copperd=0xa45a33, s_copperl=0xf0ab6d,
    c_grey=0xaeb8bb, c_light=0xcfd6d6, c_blue=0x5d8299, c_rust=0xa7694a, c_slate=0x59646b, c_green=0x628476,
    c_kred=0xb8402f, c_kblue=0x2d6d9f, c_korange=0xdc7430, c_kgreen=0x3f8262, c_kwhite=0xdfe3df, c_kyellow=0xe0ac35,
    p_pane=0x35505f, p_sky=0x8fb9d1, g_hot=0xff7a1e, g_core=0xffc866, g_lamp=0xffe2a6,
    yellow=0xeab531, red=0xc93a2d, blue=0x2f6f9f, orange=0xdd7030, cream=0xf0e6cd, skin=0xc99c7c, green=0x4d8a62,
    wood=0xb48c58, woodd=0x80603d, gravel=0xaaa18f, graveld=0x847c6d, slag=0x55524f, sleeper=0x6c5a49,
    weed=0xb9a65c, weedg=0x86934b, leaf0=0x4f6f3a, leaf1=0x8a9f4c, bark=0x5d4a39, smoke=0xf4f4f1, smoked=0xccd1d4, hill0=0x7f9a86, hill1=0x9db3a0)
SHIRTS = ('red', 'blue', 'cream', 'orange', 'green', 'white', 'yellow')


# ---- 도우미 ----
class Wall:
    """벽 한 면. a = 벽을 따라, h = 높이, d = 벽에서 바깥으로."""
    def __init__(self, m, side, u, v):
        self.m, (self.ax, self.nx) = m, {'f': ((1, 0), (0, 1)), 'b': ((-1, 0), (0, -1)), 'r': ((0, -1), (1, 0)), 'l': ((0, 1), (-1, 0))}[side]
        self.o, self.flip = (u, v), side in 'lr'

    def p(self, a, h, d=0.):
        return (self.o[0] + self.ax[0] * a + self.nx[0] * d, h, self.o[1] + self.ax[1] * a + self.nx[1] * d)

    def face(self, pts, d, color):
        self.m.quad([self.p(a, h, d) for a, h in pts], color, (self.nx[0], 0, self.nx[1]))

    def rect(self, a, h, w, H, d, color):
        self.face(((a - w/2, h), (a + w/2, h), (a + w/2, h + H), (a - w/2, h + H)), d, color)

    def bar(self, a, h, w, H, t, color, bottom=True):
        q = self.p(a, h, t/2)
        self.m.box(q[0], h, q[2], t if self.flip else w, H, w if self.flip else t, color, bottom=bottom)


def window(w, a, h, W, H, arch=True, glass=('p_pane', 'p_sky'), trim='stone', cols=2, rows=3, far=False, n=6):
    """벽돌 공장 창: 아치 유리, 돌 창턱, 튀어나온 아치 테, 가는 창살."""
    r = W / 2
    spring = h + H - (r if arch else 0)
    top = [(a + r * cos(i * pi / n), spring + r * sin(i * pi / n)) for i in range(n + 1)] if arch else [(a + r, h + H), (a - r, h + H)]
    if far:
        top = [(a + r, h + H * .82), (a, h + H), (a - r, h + H * .82)] if arch else top
        return w.face([(a - r, h), (a + r, h)] + top, .06, glass)
    w.face([(a - r, h), (a + r, h)] + top, .04, glass)
    w.bar(a, h - .28, W + .6, .28, .3, trim)
    if arch:
        q = r + .34
        for i in range(n):
            s, e = i * pi / n, (i + 1) * pi / n
            pts = [(a + r * cos(s), spring + r * sin(s)), (a + q * cos(s), spring + q * sin(s)), (a + q * cos(e), spring + q * sin(e)), (a + r * cos(e), spring + r * sin(e))]
            w.face(pts, .2, trim)
            o = (cos((s + e) / 2), sin((s + e) / 2))
            for (x, y), sign in (((pts[1], pts[2]), 1), ((pts[0], pts[3]), -1)):
                N = (w.ax[0] * o[0] * sign, o[1] * sign, w.ax[1] * o[0] * sign)
                w.m.quad([w.p(*x, 0), w.p(*x, .2), w.p(*y, .2), w.p(*y, 0)], trim, N)
        for s in (-1, 1):
            w.bar(a + s * (r + .17), h, .34, spring - h, .2, trim)
    else:
        w.bar(a, h + H, W + .6, .34, .26, trim)
    for i in range(1, cols):
        w.rect(a - r + W * i / cols, h, .1, (H - r * .15) if arch else H, .09, 'iron')
    for j in range(1, rows):
        w.rect(a, h + (spring - h if arch else H) * j / (rows - (1 if arch else 0) or 1), W, .1, .09, 'iron') if h + (spring - h if arch else H) * j / (rows - (1 if arch else 0) or 1) < h + H - .2 else None


def gable(m, u, v, w, d, h, rise, over=.6, color='c_slate', wall='b_red', across=False):
    """박공지붕(용마루 u 방향, across 면 v 방향)과 박공 벽."""
    f = (lambda a, y, b: (u + b, y, v + a)) if across else (lambda a, y, b: (u + a, y, v + b))
    L, W = ((d, w) if across else (w, d))
    s, t = rise / (W / 2), .25
    e, l = W / 2 + over, L / 2 + over * .7
    o = lambda a, y, b: tuple(x - z for x, z in zip(f(a, y, b), f(0, 0, 0)))
    for k in (-1, 1):
        a = [f(-l, h + rise + t, 0), f(l, h + rise + t, 0), f(l, h - s * over + t, k * e), f(-l, h - s * over + t, k * e)]
        m.quad(a, color, o(0, 1, k))
        low = [(p[0], p[1] - t, p[2]) for p in a]
        m.quad(low, 'iron', (0, -1, 0))
        m.quad((a[3], a[2], low[2], low[3]), 'concl', o(0, 0, k))
        for i, j, g in ((0, 3, -1), (1, 2, 1)):
            m.quad((a[i], a[j], low[j], low[i]), 'concl', o(g, 0, 0))
    if wall:
        for g in (-1, 1):
            m.quad((f(g * L/2, h, -W/2), f(g * L/2, h, W/2), f(g * L/2, h + rise, 0)), wall, o(g, 0, 0))


def pipe(m, pts, r, color, n=10, bend=None, flange=0, fcolor='s_dark', caps=True):
    """꺾이는 곳을 둥글게 이은 관. flange > 0 이면 그 간격마다 이음 테."""
    P = [Vector(p) for p in pts]
    bend = r * 2.2 if bend is None else bend
    path = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        d0, d1 = (a - b), (c - b)
        q = min(bend, d0.length * .48, d1.length * .48)
        s, e = b + d0.normalized() * q, b + d1.normalized() * q
        k = 3 if n > 6 else 1
        for i in range(k + 1):
            t = i / k
            path.append(s * (1 - t) ** 2 + b * 2 * t * (1 - t) + e * t * t)
    path.append(P[-1])
    d = (path[1] - path[0]).normalized()
    x = d.cross(Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0))).normalized()
    rings = []
    for i, p in enumerate(path):
        t = ((path[min(i + 1, len(path) - 1)] - p).normalized() + (p - path[max(i - 1, 0)]).normalized()).normalized()
        x = (x - t * x.dot(t)).normalized()
        y = t.cross(x)
        rings.append([tuple(p + (x * cos(k * tau / n) + y * sin(k * tau / n)) * r) for k in range(n)])
    m.loft(rings, color, True, caps=(caps and color, caps and color))
    if flange:
        for a, b in zip(P, P[1:]):
            L = (b - a).length
            for i in range(1, int(L / flange) + 1):
                q = a + (b - a) * min(.985, (i * flange - flange * .5) / L)
                collar(m, q, (b - a).normalized(), r * 1.22, .16, fcolor, n)


def collar(m, c, d, r, w, color, n=10):
    x = d.cross(Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0))).normalized()
    y = d.cross(x)
    ring = lambda k: [tuple(c + d * k + (x * cos(i * tau / n) + y * sin(i * tau / n)) * r) for i in range(n)]
    m.loft([ring(-w/2), ring(w/2)], color, False, caps=(color, color))


def rail(m, pts, H=1.05, color='yellow', post=2.2, closed=False, mid=True):
    """난간."""
    P = [Vector(p) for p in pts] + ([Vector(pts[0])] if closed else [])
    for a, b in zip(P, P[1:]):
        for h in ((H, H * .55) if mid else (H,)):
            m.beam((a.x, a.y + h, a.z), (b.x, b.y + h, b.z), .075, color, 3)
        k = max(1, round((b - a).length / post))
        for i in range(k):
            q = a + (b - a) * i / k
            m.beam(tuple(q), (q.x, q.y + H, q.z), .075, color, 3)


def ladder(m, u, v, h0, h1, out=(0, 1), color='yellow', cage=True):
    s = (out[1], -out[0])
    for k in (-.25, .25):
        m.beam((u + s[0] * k, h0, v + s[1] * k), (u + s[0] * k, h1 + 1, v + s[1] * k), .07, color, 3)
    for i in range(int((h1 - h0) / .8)):
        h = h0 + .5 + i * .8
        m.beam((u - s[0] * .25, h, v - s[1] * .25), (u + s[0] * .25, h, v + s[1] * .25), .05, color, 3)


def ring_at(u, v, r, h, n, ph=0.):
    return [(u + r * sin((i + ph) * tau / n), h, v + r * cos((i + ph) * tau / n)) for i in range(n)]


def platform(m, u, v, r0, r1, h, n=14, color='s_dark', rails='yellow'):
    a, b = ring_at(u, v, r0, h, n), ring_at(u, v, r1, h, n)
    for i in range(n):
        k = (i + 1) % n
        m.quad((a[i], a[k], b[k], b[i]), color, (0, 1, 0))
        dn = lambda p: (p[0], p[1] - .18, p[2])
        m.quad((dn(a[i]), dn(a[k]), dn(b[k]), dn(b[i])), color, (0, -1, 0))
        m.quad((b[i], b[k], dn(b[k]), dn(b[i])), 'ironl', (b[i][0] - u, 0, b[i][2] - v))
    if rails:
        rail(m, ring_at(u, v, r1 - .08, h, n), 1.05, rails, 9, True)


def person(m, u, h, v, shirt, up=False, far=False, hat=None):
    if far:
        m.box(u, h, v, .44, 1.05, .3, shirt)
        return m.box(u, h + 1.05, v, .25, .32, .25, 'skin')
    m.tube(u, v, [(h, .15), (h + .72, .2)], 'iron', 5, False, False)
    m.tube(u, v, [(h + .7, .2), (h + 1.15, .25), (h + 1.3, .1)], shirt, 5, False)
    m.tube(u, v, [(h + 1.28, .1), (h + 1.42, .14), (h + 1.58, .08)], hat or 'skin', 5, False)
    if up:
        for s in (-1, 1):
            m.beam((u + s * .2, h + 1.12, v), (u + s * .36, h + 1.68, v + .1), .1, 'skin', 3)


def blob(m, u, h, v, size, seed, colors, sub=1, rough=.16, smooth=False):
    r = random.Random(seed)
    made = bmesh.ops.create_icosphere(m.bm, subdivisions=sub, radius=1)['verts']
    for p in made:
        q = p.co * (1 + r.uniform(-rough, rough))
        p.co = Vector((u + q.x * size[0], -v + q.y * size[2], h + q.z * size[1]))
    for f in {f for p in made for f in p.link_faces}:
        f.normal_update()
        m._paint([f], colors[1] if f.normal.z > .1 else colors[0], smooth)


def bricks(m, u, h, v, w, H, d, color='b_red', roof='concd', parapet=.8, cap='stone', corners=True):
    """벽돌 몸통 + 돌 기단 + 난간벽. 돌아오는 값은 네 벽."""
    m.box(u, h - .6, v, w, H + .6, d, color)
    m.box(u, h - .6, v, w + .3, 1.2, d + .3, 'concd')
    if parapet:
        m.box(u, h + H, v, w + .5, .35, d + .5, cap, bottom=True)
    if corners:
        for s in (-1, 1):
            for t in (-1, 1):
                m.box(u + s * (w/2 - .3), h, v + t * (d/2 - .3), 1.0, H, 1.0, 'b_dark')
    return {'f': Wall(m, 'f', u, v + d/2), 'b': Wall(m, 'b', u, v - d/2), 'r': Wall(m, 'r', u + w/2, v), 'l': Wall(m, 'l', u - w/2, v)}


def door(w, a, W, H, color='c_blue', far=False):
    w.rect(a, .1, W, H, .07, color)
    if not far:
        w.bar(a, H + .1, W + .7, .4, .3, 'stone')
        for s in (-1, 1):
            w.bar(a + s * (W/2 + .2), 0, .35, H + .1, .3, 'stone')
        w.rect(a, .1, W, .35, .09, 'yellow')


# ---- 1. 벽돌 공장 ----
def hall(m, far=False):
    """아치창 벽돌 공장(38m): 큰 아치창 여덟, 벽기둥, 치아 모양 처마 띠, 박공지붕과 채광창."""
    W, D, H = 38, 17, 10.5
    w = bricks(m, 0, 0, 0, W, H, D, 'b_red', parapet=0, corners=not far)
    n = 8
    for i in range(n):
        a = (i - (n - 1) / 2) * W / n
        for side in 'fb':
            if i == 3 and side == 'f':
                door(w[side], a, 3.4, 4.6, 'c_green', far)
                window(w[side], a, 6.2, 2.6, 2.6, True, far=far)
            else:
                window(w[side], a, 2.0, 2.7, 6.2, True, far=far or side == 'b', rows=4)
        if not far and i:
            w['f'].bar(a - W / n / 2, 0, .7, H - .7, .34, 'b_dark')
            w['f'].bar(a - W / n / 2, H - 1.0, .95, .35, .5, 'stone')
    for side in 'lr':
        for a in (-5.2, 0, 5.2):
            window(w[side], a, 2.0, 2.7, 6.2, True, far=far, rows=4)
        w[side].face([(1.3 * cos(i * tau / 10), 12.2 + 1.3 * sin(i * tau / 10)) for i in range(10)], .06, ('p_pane', 'p_sky'))
    for s, k in (('f', W), ('b', W)):
        w[s].bar(0, H - .55, k, .55, .4, 'stone')
        if not far and s == 'f':
            for i in range(46):
                w[s].bar(-W/2 + .4 + i * (W - .8) / 45, H - .95, .32, .4, .28, 'b_light')
    gable(m, 0, 0, W, D, H, 4.6, .7)
    m.box(0, H + 3.4, 0, W * .72, 2.3, 3.6, ('p_pane', 'p_sky'))
    gable(m, 0, 0, W * .72, 3.6, H + 5.7, .8, .35, 'c_slate', 'iron')
    if not far:
        for i in range(13):
            for s in (-1, 1):
                m.box(-W * .36 + i * W * .06, H + 3.6, s * 1.84, .12, 2.1, .1, 'concl')
        for a in (-13, 13):
            pipe(m, [(a, 0, D/2 + .35), (a, H - .8, D/2 + .35)], .12, 's_copperd', 6)
            m.box(a * .45, 5.2, D/2 + .45, .5, .35, .5, 'g_lamp', bottom=True)


def mill(m, far=False, floors=3):
    """3층 벽돌 창고(26m): 층마다 낮은 아치창, 옥상 물탱크, 바깥 계단."""
    W, D, F = 26, 15, 4.3
    H = F * floors + .8
    w = bricks(m, 0, 0, 0, W, H, D, 'b_brown', corners=not far)
    for j in range(floors):
        for i in range(7):
            a = (i - 3) * 3.5
            if j == 0 and i in (1, 5):
                door(w['f'], a, 2.6, 3.2, 'c_korange', far)
            else:
                window(w['f'], a, 1.2 + j * F, 2.1, 2.5, True, far=far, n=4)
            if i % 2 == 0 or not far:
                window(w['b'], a, 1.2 + j * F, 2.1, 2.5, True, far=True)
        for i in range(4):
            for s in 'lr':
                window(w[s], (i - 1.5) * 3.5, 1.2 + j * F, 2.0, 2.5, True, far=far, n=4)
        for s, k in (('f', W), ('l', D), ('r', D)):
            w[s].bar(0, (j + 1) * F + .1, k + .2, .3, .2, 'b_light')
    m.box(0, H + .35, 0, W - 1.2, .1, D - 1.2, 'concd')
    tank_roof(m, 6.5, H, -1, far)
    m.box(-7.5, H + .3, -2, 5, 2.4, 4.5, 'c_grey')
    if not far:
        for i in range(3):
            m.tube(-9.2 + i * 1.7, -2, [(H + 2.6, .5), (H + 3.1, .5), (H + 3.2, .75), (H + 3.5, .75)], 's_mid', 8, False)
        for j in range(floors - 1):                         # 바깥 비상계단
            y0, y1 = .4 + j * F, .4 + (j + 1) * F
            x0, x1 = (W/2 + .9, W/2 + .9)
            a, b = (-3.4, 3.4) if j % 2 == 0 else (3.4, -3.4)
            m.beam((x0, y0, a), (x1, y1, b), .2, 'iron')
            m.beam((x0 + .9, y0, a), (x1 + .9, y1, b), .2, 'iron')
            for k in range(11):
                t = (k + .5) / 11
                m.box(x0 + .45, y0 + (y1 - y0) * t, a + (b - a) * t, .9, .06, .42, 's_dark', bottom=True)
            rail(m, [(x0 + .9, y0, a), (x1 + .9, y1, b)], 1.0, 'iron', 2)
            m.box(x0 + .45, y1 - .1, b + (.6 if b > 0 else -.6), 1.0, .12, 1.4, 's_dark', bottom=True)


def tank_roof(m, u, h, v, far=False):
    n = 8 if far else 14
    for i in range(4):
        a = (i + .5) * tau / 4
        m.beam((u + 1.7 * sin(a), h, v + 1.7 * cos(a)), (u + 1.5 * sin(a), h + 3.2, v + 1.5 * cos(a)), .24, 'iron')
    m.tube(u, v, [(h + 3.1, 2.1), (h + 3.3, 2.2), (h + 6.7, 2.2), (h + 6.8, 2.35), (h + 8.0, .3)], lambda j, i: 's_dark' if j in (0, 2, 3) else ('s_mid', 's_silver'), n, True)
    if not far:
        for k in (4.2, 5.4):
            m.tube(u, v, [(h + k, 2.26), (h + k + .15, 2.26)], 's_dark', n, False, False)


def sawtooth(m, far=False):
    """톱니지붕 공장(34m): 북쪽 빛을 받는 유리 톱니 다섯, 벽돌 아래 벽과 골함석 윗벽."""
    W, D, H = 34, 18, 6.4
    w = bricks(m, 0, 0, 0, W, 3.0, D, 'b_red', parapet=0, corners=False)
    m.box(0, 3.0, 0, W, H - 3, D, 'c_light')
    for s, k in (('f', W), ('b', W), ('l', D), ('r', D)):
        w[s].bar(0, 2.9, k + .2, .3, .22, 'stone')
    for i in range(6):
        a = (i - 2.5) * 5.4
        if i in (1, 4):
            door(w['f'], a, 4.0, 4.6, 'c_kblue', far)
        else:
            window(w['f'], a, 3.5, 4.4, 2.1, False, far=far, cols=4, rows=2)
            window(w['f'], a, .9, 3.6, 1.7, False, far=far, cols=3, rows=1)
    for s in 'lr':
        window(w[s], 0, 3.5, 12, 2.0, False, far=far, cols=8, rows=2)
    k = 5
    for i in range(k):
        a, b = -W/2 + W * i / k, -W/2 + W * (i + 1) / k
        m.quad(((a, H, -D/2), (a, H, D/2), (a, H + 3.4, D/2), (a, H + 3.4, -D/2)), ('p_pane', 'p_sky'), (-1, 0, 0))
        m.quad(((a, H + 3.4, -D/2), (a, H + 3.4, D/2), (b, H, D/2), (b, H, -D/2)), 'c_slate', (1, 1, 0))
        for z in (-1, 1):
            m.quad(((a, H, z * D/2), (b, H, z * D/2), (a, H + 3.4, z * D/2)), 'b_light', (0, 0, z))
        if not far:
            m.box(a - .02, H + 3.3, 0, .35, .25, D + .3, 'concl', bottom=True)
            for q in range(1, 6):
                m.box(a - .06, H, -D/2 + D * q / 6, .14, 3.4, .14, 'iron')
            m.box((a + b) / 2 + 1, H + 1.0, 3, 1.4, 1.3, 1.4, 's_mid')


def boiler(m, far=False):
    """보일러실(14m): 큰 아치창 하나와 은색 굴뚝관 둘, 옆으로 나온 관."""
    W, D, H = 14, 12, 9
    w = bricks(m, 0, 0, 0, W, H, D, 'b_light', corners=not far)
    window(w['f'], -1.4, 1.6, 5.2, 6.4, True, far=far, cols=5, rows=4, n=8)
    door(w['f'], 4.6, 2.0, 2.9, 'c_green', far)
    for s in 'lr':
        for a in (-3, 3):
            window(w[s], a, 2, 2.4, 5, True, far=far)
    m.box(0, H + .3, 0, W - 1, .1, D - 1, 'concd')
    for u in (-3.4, .2):
        m.tube(u, -2.4, [(H, .8), (H + 9, .72), (H + 9.1, .9), (H + 9.5, .9)], ('s_mid', 's_silver'), 6 if far else 12)
        if not far:
            for h in (3, 6):
                m.tube(u, -2.4, [(H + h, .86), (H + h + .2, .86)], 's_dark', 12, False, False)
    pipe(m, [(3.6, H - 1.5, D/2 - .4), (3.6, H - 1.5, D/2 + 1.3), (3.6, .2, D/2 + 1.3)], .42, 's_silver', 6 if far else 12, flange=0 if far else 2.6)
    m.box(3.8, H + .3, 1.6, 3.4, 1.7, 3, 'c_grey')


def clock(m, far=False):
    """출발 구간 벽돌 시계탑(27m)."""
    W, H = 6.2, 19
    w = bricks(m, 0, 0, 0, W, H, W, 'b_red', corners=not far)
    for s in 'fblr':
        for j in range(3):
            window(w[s], 0, 2.4 + j * 4.6, 1.8, 3.2, True, far=far, rows=3)
        c = [(1.75 * cos(i * tau / 16), H - 2.3 + 1.75 * sin(i * tau / 16)) for i in range(16)]
        w[s].face([(a * 1.18, H - 2.3 + (b - H + 2.3) * 1.18) for a, b in c], .1, 's_copperd')
        w[s].face(c, .16, 'white')
        for a, b, t in ((0, 1.3, .16), (.85, .45, .2)):
            d = Vector((a, b)).normalized()
            q = Vector((-d.y, d.x)) * t / 2
            w[s].face([(q.x, H - 2.3 + q.y), (a + q.x, H - 2.3 + b + q.y), (a - q.x, H - 2.3 + b - q.y), (-q.x, H - 2.3 - q.y)], .2, 'black')
        w[s].bar(0, H - .1, W + 1, .6, .6, 'stone')
    m.box(0, H + .4, 0, W - .8, 3.0, W - .8, 'b_dark')
    for s, (u, v) in dict(f=(0, W/2 - .4), b=(0, -W/2 + .4), r=(W/2 - .4, 0), l=(-W/2 + .4, 0)).items():
        window(Wall(m, s, u, v), 0, H + .7, 2.6, 2.4, True, ('black', 'iron'), far=far, cols=1, rows=1)
    e, y = W/2 + .1, H + 3.4
    for a, b in (((-e, -e), (e, -e)), ((e, -e), (e, e)), ((e, e), (-e, e)), ((-e, e), (-e, -e))):
        m.quad(((a[0], y, a[1]), (b[0], y, b[1]), (0, y + 5, 0)), ('s_copperd', 's_copper'), ((a[0] + b[0]), 2, (a[1] + b[1])))
    m.beam((0, y + 4.8, 0), (0, y + 7, 0), .16, 's_dark')


def pit(m, far=False):
    """피트 건물(44m): 벽돌 기둥 차고 여덟 칸, 유리 관제층, 옥상 난간과 깃발."""
    W, D = 44, 13
    m.box(0, -.6, -D/2, W, 5.2, D, 'b_red')
    f = Wall(m, 'f', 0, 0)
    for i in range(8):
        u = -W/2 + W/8 * (i + .5)
        f.rect(u, 0, 4.4, 3.7, .05, ('black', 'iron'))
        f.bar(u, 3.7, 4.9, .55, .5, ('s_copper', 's_mid')[i % 2])
        if not far:
            f.bar(u - W/16, 0, .8, 4.6, .4, 'b_dark')
            f.rect(u, .1, 3.8, .9, .1, 'concl')
            m.box(u - 1.2, 0, .55, .8, 1.0, .6, ('red', 'blue', 'yellow', 'white')[i % 4])
            m.box(u + 1.1, 2.9, .3, 1.4, .18, .3, 'g_lamp', bottom=True)
            person(m, u + .5, 0, .8, SHIRTS[i % 7], hat=('yellow', 'white')[i % 2])
    m.box(0, 4.6, -D/2 + .5, W + .6, .5, D + 1.6, 'concl', bottom=True)
    m.box(0, 5.1, -D/2 - .5, W - 1, 3.2, D - 2, ('p_pane', 'p_sky'))
    m.box(0, 8.3, -D/2 + .2, W + 1, .55, D + .6, 'white', bottom=True)
    m.box(0, 8.42, 1.02 - .3, W + 1.1, .3, .2, 's_copper', bottom=True)
    if not far:
        g = Wall(m, 'f', 0, -1.5)
        for i in range(23):
            g.bar(-W/2 + .6 + i * (W - 1.2) / 22, 5.1, .18, 3.2, .16, 'white')
        g.bar(0, 6.0, W - 1, .14, .14, 'white')
        rail(m, [(-W/2, 5.1, .9), (W/2, 5.1, .9)], 1.05, 'ironl', 2)
        rail(m, [(-W/2, 8.85, .2), (W/2, 8.85, .2)], 1.05, 'ironl', 2)
        r = random.Random(3)
        for i in range(16):
            person(m, r.uniform(-W/2 + 1, W/2 - 1), 8.85, r.uniform(-4, -.4), SHIRTS[r.randrange(7)], r.random() < .3, r.random() < .5)
        for i in range(5):
            m.box(-16 + i * 8, 8.85, -8, 2.2, 1.2, 1.8, 's_mid')
    for i in range(6):
        u = -W/2 + 3 + i * (W - 6) / 5
        m.beam((u, 8.8, -4.6), (u, 13.4, -4.6), .12, 'white', 3)
        m.quad(((u, 13.3, -4.6), (u + 2.1, 13.1, -4.5), (u + 2.1, 11.9, -4.4), (u, 12.0, -4.6)), ('s_copper', 'white')[i % 2], (0, 0, 1))


def stand(m, far=False):
    """강철 관중석(36m): 벽돌 뒷벽, 계단 여덟 줄, 관중, 골함석 지붕과 트러스."""
    W, rows = 36, 8
    for j in range(rows):
        m.box(0, -.6, -.9 - j * 1.4, W, 1.7 + j * .8, 1.41, 'conc' if j % 2 else 'concl')
    r = random.Random(5)
    for j in range(rows):
        for i in range(26):
            if r.random() < .28:
                continue
            u, h, v = -W/2 + 1 + (W - 2) * i / 25 + r.uniform(-.2, .2), 1.1 + j * .8, -.9 - j * 1.4
            person(m, u, h, v, SHIRTS[r.randrange(7)], r.random() < .25, far or j > 3 or r.random() < .5) if not far or i % 2 else None
    back = -.9 - rows * 1.4
    m.box(0, -.6, back - .3, W, 11.4, .6, 'b_red')
    b = Wall(m, 'b', 0, back - .6)
    for i in range(7):
        window(b, (i - 3) * 5, 2, 2.4, 5.4, True, far=True)
    for i in range(7):
        u = -W/2 + .4 + (W - .8) * i / 6
        m.beam((u, 10.6, back), (u, 12.6, 2.2), .3, 's_dark')
        if not far:
            m.beam((u, 7.6, back), (u, 11.6, back + 6), .2, 's_dark')
            m.beam((u, 11.4, back + 1), (u, 13.6, back + 1), .2, 's_dark')
            m.beam((u, 13.6, back + 1), (u, 12.7, 1.6), .1, 's_dark', 3)
    e = [(-W/2 - .8, 11.0, back - 1), (W/2 + .8, 11.0, back - 1), (W/2 + .8, 12.9, 2.6), (-W/2 - .8, 12.9, 2.6)]
    m.quad(e, 'c_light', (0, 1, 0))
    m.quad([(p[0], p[1] - .3, p[2]) for p in e], 'c_grey', (0, -1, 0))
    m.box(0, 12.2, 2.6, W + 1.6, .9, .25, 's_copper', bottom=True)
    if not far:
        rail(m, [(-W/2, 1.1, -.25), (W/2, 1.1, -.25)], .9, 'yellow', 2)
        for i in range(9):
            m.box(-16 + i * 4, 11.7, 1.8, 1.2, .2, .6, 'g_lamp', bottom=True)


# ---- 2. 저장 구역 ----
def silos(m, far=False):
    """대형 은색 사일로 두 개(높이 21m): 깔때기 바닥, 강철 다리, 지붕 통로와 계단."""
    n = 10 if far else 24
    for u in (-5.6, 5.6):
        m.tube(u, 0, [(4.0, .8), (7.2, 4.7), (7.6, 4.9), (12, 4.9), (16.6, 4.9), (17.0, 5.05), (19.6, 1.0), (20.4, 1.0)], lambda j, i: 's_dark' if j in (1, 4) else ('s_mid', 's_silver') if j in (0, 5) else 's_silver', n)
        for i in range(4 if far else 8):
            a = (i + .5) * tau / (4 if far else 8)
            x, z = u + 4.5 * sin(a), 4.5 * cos(a)
            m.box(x, -.4, z, 1.0, .8, 1.0, 'conc')
            m.beam((x, .3, z), (x, 8.2, z), .4, 'ironl')
            if not far:
                b = (i + 1.5) * tau / 8
                y, w = u + 4.5 * sin(b), 4.5 * cos(b)
                m.beam((x, .6, z), (y, 4.4, w), .16, 'ironl', 3)
                m.beam((x, 4.4, z), (y, .6, w), .16, 'ironl', 3)
                m.beam((x, 4.5, z), (y, 4.5, w), .2, 'ironl')
        if not far:
            for h in (9.4, 11.7, 14.2):
                m.tube(u, 0, [(h, 4.96), (h + .2, 4.96)], 's_mid', n, False, False)
            platform(m, u, 0, 1.0, 5.4, 17.3, 16)
            pipe(m, [(u, 4.4, 0), (u, 1.6, 0)], .5, 's_dark', 8)
            m.box(u, 0, 0, 2.2, 1.5, 2.2, 'conc')
    m.box(0, 17.4, 0, 3, .2, 1.6, 's_dark', bottom=True)
    if not far:
        rail(m, [(-1.6, 17.5, .8), (1.6, 17.5, .8)], 1.05)
        spiral(m, -5.6, 0, 5.0, .4, 17.3, 2.4)
        pipe(m, [(5.6, 20.3, 0), (5.6, 22.0, 0), (-5.6, 22.0, 0), (-5.6, 20.3, 0)], .38, 's_copper', 10, flange=3)
        for u in (-5.6, 5.6):
            m.box(u + 2.6, 17.4, 2.4, 1.2, 1.4, 1.2, 'c_kblue')
    else:
        pipe(m, [(5.6, 20.3, 0), (5.6, 22.0, 0), (-5.6, 22.0, 0), (-5.6, 20.3, 0)], .38, 's_copper', 4)


def spiral(m, u, v, r, h0, h1, start, turns=.62, w=.95):
    """탱크를 감는 계단과 난간."""
    k = int((h1 - h0) / .42)
    out, base = [], []
    for i in range(k + 1):
        a, h = start + turns * tau * i / k, h0 + (h1 - h0) * i / k
        s, c = sin(a), cos(a)
        if i < k:
            q = lambda R, da, y: (u + R * sin(a + da), y, v + R * cos(a + da))
            d = turns * tau / k
            m.quad((q(r, 0, h), q(r + w, 0, h), q(r + w, d, h), q(r, d, h)), 's_dark', (0, 1, 0))
            m.quad((q(r, 0, h - .05), q(r + w, 0, h - .05), q(r + w, d, h - .05), q(r, d, h - .05)), 'iron', (0, -1, 0))
        out.append((u + (r + w) * s, h, v + (r + w) * c))
    pts = out[::3] + [out[-1]]
    rail(m, pts, 1.05, 'yellow', 9)
    for i, p in enumerate(pts[1:-1]):
        if i % 2 == 0:
            m.beam((u + r * (p[0] - u) / (r + w), p[1] - 1.1, v + r * (p[2] - v) / (r + w)), (p[0], p[1] - .05, p[2]), .1, 's_dark', 3)


def bigtank(m, far=False):
    """납작한 대형 저장 탱크(지름 21m, 높이 12m): 감는 계단, 지붕 난간, 둘레 방류벽."""
    R, H = 10.5, 12
    n = 14 if far else 36
    m.tube(0, 0, [(-.4, R + .5), (.35, R + .5)], 'conc', n, False)
    m.tube(0, 0, [(.3, R), (H * .33, R), (H * .66, R), (H, R), (H + .25, R + .15), (H + 1.9, 1.4), (H + 2.3, 1.2)], lambda j, i: 's_dark' if j == 3 else 's_silver' if j != 4 else ('s_mid', 's_silver'), n)
    m.tube(0, 0, [(H * .62, R + .04), (H * .74, R + .04)], 's_copper', n, True, False)
    if far:
        return
    for h in (2.4, 4.8, 7.2, 9.7):
        m.tube(0, 0, [(h, R + .07), (h + .14, R + .07)], 's_mid', n, False, False)
    spiral(m, 0, 0, R, .4, H, -.5, .28)
    rail(m, ring_at(0, 0, R - .1, H + .25, 26), 1.05, 'yellow', 9, True)
    pipe(m, [(-3, 1.4, R - .3), (-3, 1.4, R + 2.6), (-3, .5, R + 2.6)], .4, 's_mid', 10, flange=1.2)
    pipe(m, [(-1.4, 1.1, R - .3), (-1.4, 1.1, R + 2.6), (-1.4, .4, R + 2.6)], .28, 's_copper', 8, flange=1.2)
    m.box(0, H + 2.2, 0, 1.4, .9, 1.4, 's_dark')
    for i in range(3):
        a = i * 2.1 + 1
        m.tube(6 * sin(a), 6 * cos(a), [(H + .8, .35), (H + 1.7, .35), (H + 1.8, .6), (H + 2.1, .2)], 's_mid', 8)


def bullets(m, far=False):
    """가로 누운 압력 탱크 세 개(12m)와 받침, 위로 이어진 관."""
    n = 8 if far else 16
    for k, v in enumerate((-4.2, 0, 4.2)):
        c = 's_silver' if k != 1 else 's_copper'
        ring = lambda u, r: [(u, 3.2 + r * cos(i * tau / n), v + r * sin(i * tau / n)) for i in range(n)]
        m.loft([ring(u, r) for u, r in ((-6.6, .25), (-6.2, 1.05), (-5.3, 1.65), (5.3, 1.65), (6.2, 1.05), (6.6, .25))], c, True, caps=(c, c))
        for u in (-3.6, 3.6):
            m.box(u, -.4, v, .8, 2.5, 2.4, 'conc')
        if not far:
            for u in (-3.6, 0, 3.6):
                m.loft([ring(u - .1, 1.7), ring(u + .1, 1.7)], 's_dark', False)
            pipe(m, [(2, 4.6, v), (2, 6.0, v)], .22, 's_mid', 8)
            m.box(-5, 4.7, v, .7, .5, .7, 'red', bottom=True)
    if not far:
        pipe(m, [(2, 6.0, -5.4), (2, 6.0, 6.6), (2, .2, 6.6)], .3, 's_mid', 10, flange=2.5)
        m.box(0, 4.9, 2.1, 12, .12, 1, 's_dark', bottom=True)
        rail(m, [(-6, 5.0, 2.6), (6, 5.0, 2.6)], 1.0)
        ladder(m, -6.2, 2.1, 0, 4.9, (-1, 0))


def drums(m, far=False):
    """중형 세로 탱크 셋(높이 9m)과 연결 통로."""
    n = 8 if far else 18
    for u, r, H, c in ((-5.4, 2.4, 9, 's_silver'), (0, 2.6, 7.4, 's_mid'), (5.6, 2.4, 9.6, 's_silver')):
        m.tube(u, 0, [(-.3, r + .3), (.4, r + .3)], 'conc', n, False)
        m.tube(u, 0, [(.3, r), (H, r), (H + .7, r * .6), (H + 1, .4)], c, n)
        if not far:
            for h in (H * .3, H * .6, H - .3):
                m.tube(u, 0, [(h, r + .06), (h + .16, r + .06)], 's_dark', n, False, False)
            ladder(m, u, r + .1, .4, H, (0, 1))
            m.tube(u, 0, [(H * .42, r + .03), (H * .5, r + .03)], 's_copper', n, True, False)
    if not far:
        pipe(m, [(-5.4, 9.9, 0), (-5.4, 11, 0), (5.6, 11, 0), (5.6, 10.4, 0)], .24, 's_copper', 8, flange=3)
        pipe(m, [(-5.4, 1.2, 2.2), (-5.4, 1.2, 3.8), (5.6, 1.2, 3.8), (5.6, 1.2, 2.2)], .26, 's_mid', 8, flange=2.4)
        for u in (-3, 3):
            m.box(u, -.2, 3.8, .5, 1.3, .5, 'concd')
            m.tube(u, 3.8, [(1.4, .08), (1.9, .08), (1.9, .34), (2.0, .34)], 'red', 8, False)


# ---- 3. 배관 구역 ----
def truss(m, a, b, h0, h1, u, k, color='ironl', t=.24):
    """v 방향으로 뻗은 옆 트러스 한 면."""
    m.beam((u, h0, a), (u, h0, b), t * 1.4, color)
    m.beam((u, h1, a), (u, h1, b), t * 1.4, color)
    for i in range(k + 1):
        v = a + (b - a) * i / k
        m.beam((u, h0, v), (u, h1, v), t, color)
        if i < k:
            w = a + (b - a) * (i + 1) / k
            m.beam((u, h0 if i % 2 else h1, v), (u, h1 if i % 2 else h0, w), t * .8, color)


def pipebridge(m, far=False):
    """대표 상징물: 도로 위를 지나는 배관 다리(기둥 안쪽 폭 35m, 아래 높이 8.6m)."""
    S, h0, h1, g = 19.6, 8.7, 11.4, 2.6
    n = 8 if far else 18
    for v in (-S, S):
        for u in (-g, g):
            for z in (-1.5, 1.5):
                m.box(u, -.5, v + z, 1.1, 1.5, 1.1, 'conc')
                m.beam((u, .9, v + z), (u, h1, v + z), .46, 'ironl')
                if not far:
                    m.box(u, 1.0, v + z, .62, 1.6, .62, 'yellow')
                    m.box(u, 1.45, v + z, .66, .35, .66, 'black', bottom=True)
                    m.box(u, 2.1, v + z, .66, .3, .66, 'black', bottom=True)
        for u in (-g, g):
            for a, b in ((1, 4.8), (4.8, 8.6)):
                if far:
                    continue
                m.beam((u, a, v - 1.5), (u, b, v + 1.5), .18, 'ironl')
                m.beam((u, b, v - 1.5), (u, a, v + 1.5), .18, 'ironl')
                m.beam((u, b, v - 1.5), (u, b, v + 1.5), .24, 'ironl')
        for z in (-1.5, 1.5):
            for a, b in ((1, 4.8), (4.8, 8.6)):
                if not far:
                    m.beam((-g, a, v + z), (g, b, v + z), .16, 'ironl')
                    m.beam((-g, b, v + z), (g, a, v + z), .16, 'ironl')
                m.beam((-g, b, v + z), (g, b, v + z), .24, 'ironl')
    for u in (-g, g):
        truss(m, -S - 1.6, S + 1.6, h0, h1, u, 6 if far else 12)
    for i in range(7 if far else 13):
        v = -S - 1.6 + (2 * S + 3.2) * i / (6 if far else 12)
        m.beam((-g, h0, v), (g, h0, v), .3, 'ironl')
        m.beam((-g, h1, v), (g, h1, v), .3, 'ironl')
    for s in (-1, 1):                                          # 노랑·검정 높이 제한 띠
        for i in range(28 if not far else 7):
            q = 24.0 / (28 if not far else 7)
            m.box(s * (g + .22), h0 - .55, -12 + q * (i + .5), .14, .7, q, ('yellow', 'black')[i % 2], bottom=True)
    # 큰 관 셋: 다리 위 두 줄, 트러스 안 한 줄. 양 끝은 땅으로 내려간다
    e = S + 4.4
    for u, r, y, c, q in ((-1.35, 1.05, h1 + 1.35, 's_silver', e), (1.35, 1.05, h1 + 1.35, 's_silver', e + 1.2), (0, .72, h0 + 1.25, 's_copper', e - .6)):
        pipe(m, [(u, .2, -q), (u, y, -q), (u, y, q), (u, .2, q)], r, c, n, r * 1.7, 0 if far else 4.4, 's_dark')
        for v in (-q, q):
            m.box(u, -.5, v, r * 2.6, 1.1, r * 2.6, 'conc')
    for u, y, r, c in ((-2.1, h0 + .5, .26, 's_mid'), (2.1, h0 + .5, .2, 'yellow'), (2.05, h0 + 1.2, .16, 'red')):
        pipe(m, [(u, y, -S - 2), (u, y, S + 2)], r, c, 4 if far else 8)
    if far:
        return
    for i in range(11):
        v = -S + 2 * S * i / 10
        for u in (-1.35, 1.35):
            m.box(u, h1 + .1, v, 1.5, .4, .4, 'iron')
    m.box(g + .75, h0, 0, 1.1, .12, 2 * S + 3, 's_dark', bottom=True)     # 점검 통로
    rail(m, [(g + 1.28, h0 + .1, -S - 1.5), (g + 1.28, h0 + .1, S + 1.5)], 1.1, 'yellow', 2.1)
    for s in (-1, 1):
        ladder(m, g + 1.0, s * (S + 1.9), .5, h0, (0, s))
        for v in (-9, 0, 9):
            m.box(s * (g + .35), h0 - .1, v, .5, .3, 1.1, 'iron', bottom=True)
            m.box(s * (g + .38), h0 - .16, v, .42, .07, 1.0, 'g_lamp', bottom=True)
        for u in (-1.35, 1.35):                               # 밸브 손잡이
            c = Vector((u, 4.2, s * (e + (1.2 if u > 0 else 0))))
            collar(m, c, Vector((0, 1, 0)), 1.3, .5, 's_dark', 14)
            m.beam((u, 4.2, c.z), (u, 4.2, c.z + s * 2.0), .2, 's_dark')
            collar(m, Vector((u, 4.2, c.z + s * 2.0)), Vector((0, 0, 1)), .75, .12, 'red', 12)


def rack(m, far=False):
    """배관 선반 한 칸(12m): 관 여섯 줄. 이어 놓으면 길게 이어진다."""
    for u in (-6, 0, 6) if not far else (-6, 6):
        if u == 6 and not far:
            continue
        for v in (-2, 2):
            m.box(u, -.5, v, .9, .9, .9, 'conc')
            m.beam((u, .3, v), (u, 7.2, v), .34, 'ironl')
        for h in (4.4, 6.9):
            m.beam((u, h, -2.4), (u, h, 2.4), .34, 'ironl')
        if not far:
            m.beam((u, 1, -2), (u, 4.3, 2), .14, 'ironl', 3)
            m.beam((u, 1, 2), (u, 4.3, -2), .14, 'ironl', 3)
    for v in (-2.2, 2.2):
        m.beam((-6, 5.6, v), (6, 5.6, v), .2, 'ironl')
    for v, h, r, c in ((-1.5, 5.05, .48, 's_silver'), (-.2, 4.95, .36, 's_copper'), (1.2, 5.0, .42, 's_mid'), (-1.3, 7.7, .62, 's_silver'), (.5, 7.5, .4, 's_silver'), (1.7, 7.4, .28, 'yellow')):
        pipe(m, [(-6, h, v), (6, h, v)], r, c, 5 if far else 12, flange=0 if far else 6)


def rackend(m, far=False):
    """배관 선반의 끝: 관이 땅과 밸브로 내려온다."""
    n = 5 if far else 12
    for v in (-2, 2):
        m.box(-2.5, -.5, v, .9, .9, .9, 'conc')
        m.beam((-2.5, .3, v), (-2.5, 7.2, v), .34, 'ironl')
    for h in (4.4, 6.9):
        m.beam((-2.5, h, -2.4), (-2.5, h, 2.4), .34, 'ironl')
    for i, (v, h, r, c) in enumerate(((-1.5, 5.05, .48, 's_silver'), (-.2, 4.95, .36, 's_copper'), (1.2, 5.0, .42, 's_mid'), (-1.3, 7.7, .62, 's_silver'), (.5, 7.5, .4, 's_silver'), (1.7, 7.4, .28, 'yellow'))):
        q = -1 + (i * 5 % 6) * .75
        pipe(m, [(-6, h, v), (q, h, v), (q, .1, v)], r, c, n, flange=0 if far else 3)
        m.box(q, -.4, v, r * 2.8, .8, r * 2.8, 'conc')


def lowpipe(m, far=False):
    """도로 옆 낮은 큰 관(12m)과 받침. 홍보 그림의 굵은 은색 관."""
    n = 6 if far else 16
    pipe(m, [(-6, 2.0, 0), (6, 2.0, 0)], .85, 's_silver', n, flange=0 if far else 4, caps=False)
    pipe(m, [(-6, 1.0, 1.35), (6, 1.0, 1.35)], .34, 's_copper', n - 2, flange=0 if far else 3, caps=False)
    for u in (-4, 0, 4) if not far else (0,):
        m.box(u, -.4, .3, .5, 1.6, 3.2, 'conc')
        m.box(u, 1.0, 0, .55, .5, 2.0, 'iron')


def lowend(m, far=False):
    """낮은 관이 위로 꺾여 뒤쪽 공장으로 넘어가는 끝."""
    n = 6 if far else 16
    pipe(m, [(-6, 2.0, 0), (0, 2.0, 0), (0, 7.2, 0), (0, 7.2, -7), (0, .2, -7)], .85, 's_silver', n, 1.7, 0 if far else 3.6)
    pipe(m, [(-6, 1.0, 1.35), (1.2, 1.0, 1.35), (1.2, .1, 1.35)], .34, 's_copper', n - 2)
    m.box(-4, -.4, .3, .5, 1.6, 3.2, 'conc')
    m.box(0, -.4, -7, 2.6, 1, 2.6, 'conc')
    for v in (-2, -5):
        m.beam((0, -.2, v), (0, 6.3, v), .36, 'ironl')
    if not far:
        collar(m, Vector((0, 4.4, 0)), Vector((0, 1, 0)), 1.1, .5, 's_dark', 14)
        m.beam((0, 4.4, 0), (0, 4.4, 1.7), .18, 's_dark')
        collar(m, Vector((0, 4.4, 1.7)), Vector((0, 0, 1)), .7, .12, 'red', 12)


def column(m, far=False):
    """증류탑 둘(26m·18m): 층마다 발판, 사다리, 감싼 관과 열교환기."""
    n = 8 if far else 18
    for u, r, H, c in ((-2.6, 1.7, 25, 's_silver'), (3.4, 1.35, 17.5, 's_mid')):
        m.tube(u, 0, [(-.4, r + .8), (1.0, r + .8)], 'conc', n, False)
        m.tube(u, 0, [(1, r + .25), (2.6, r), (H * .55, r), (H * .55 + .8, r * .82), (H, r * .82), (H + .9, r * .3)], c, n)
        for k in (.3, .58, .85) if not far else (.58,):
            if far:
                m.tube(u, 0, [(H * k, r + 1.1), (H * k + .3, r + 1.1)], 's_dark', 8, False)
            else:
                platform(m, u, 0, r * .8, r + 1.2, H * k, 14)
        if not far:
            ladder(m, u, r + .15, 1, H * .86, (0, 1))
    pipe(m, [(-2.6, 25.6, 0), (-2.6, 27, 0), (-.2, 27, 0), (-.2, 3, 0), (3.4, 3, 0)], .34, 's_copper', 4 if far else 10, flange=0 if far else 4)
    pipe(m, [(3.4, 18, 0), (3.4, 19.2, 0), (6.2, 19.2, 0), (6.2, .3, 0)], .28, 's_silver', 4 if far else 10, flange=0 if far else 4)
    if not far:
        for h in (1.6, 3.6):
            pipe(m, [(5.4, h, 3.2), (10.4, h, 3.2)], .72, 's_mid', 14, flange=2.4)
        for u in (6.4, 9.4):
            m.box(u, -.3, 3.2, .4, 3.4, 1.8, 'ironl')
        m.box(-6.8, 0, 2.6, 2.6, 2.2, 1.6, 'c_kgreen')
        m.box(-6.8, 2.2, 2.6, 2.8, .2, 1.8, 'iron')


def pumps(m, far=False):
    """펌프장(10m): 콘크리트 바닥 위 펌프 넷과 관·밸브."""
    m.box(0, -.3, 0, 11, .6, 6, 'conc')
    for i in range(4):
        u = -3.9 + i * 2.6
        m.box(u, .3, 0, 1.2, .35, 2.4, 'iron')
        if far:
            m.box(u, .6, 0, .9, 1, 2, 'blue')
            continue
        pipe(m, [(u, 1.1, -1.1), (u, 1.1, .3)], .42, 'blue', 10)
        pipe(m, [(u, 1.1, .3), (u, 1.1, 1.0)], .55, 's_mid', 12)
        pipe(m, [(u, 1.1, .7), (u, 3.0, .7), (u, 3.0, -2.2)], .2, 's_silver', 8)
        m.tube(u, .7, [(2.0, .3), (2.2, .3)], 'red', 8, False)
    pipe(m, [(-5, 3.0, -2.2), (5, 3.0, -2.2), (5, .2, -2.2)], .42, 's_silver', 5 if far else 12, flange=0 if far else 2.4)
    for u in (-4.4, 0):
        m.beam((u, .2, -2.2), (u, 2.8, -2.2), .26, 'ironl')


# ---- 4. 제련 구역 ----
def furnace(m, far=False):
    """용광로(34m): 배흘림 몸통, 층층이 발판, 꼭대기 관과 내려오는 큰 관, 원료 경사로, 열풍로 셋, 은은한 주황 불빛."""
    n = 10 if far else 22
    m.tube(0, 0, [(-.4, 7), (1.6, 7)], 'conc', n, False)
    m.tube(0, 0, [(1.4, 5.0), (6.0, 5.0), (6.4, 5.5), (12, 5.0), (21, 3.2), (24, 3.0), (25.4, 1.6), (28, 1.6)], lambda j, i: 's_dark' if j in (0, 1) else 'c_rust' if j in (2, 3) else 's_mid', n)
    m.tube(0, 0, [(24.6, 2.75), (25.5, 1.95)], ('g_hot', 'g_core'), n, False, False)   # 목 부분 불빛
    for i in range(8 if far else 12):                          # 바람구멍 불빛
        a = (i + .5) * tau / (8 if far else 12)
        s, c = sin(a), cos(a)
        t = (c, -s)
        q = lambda k, h, R: (R * s + t[0] * k, h, R * c + t[1] * k)
        m.quad((q(-.55, 2.6, 5.1), q(.55, 2.6, 5.1), q(.55, 4.2, 5.1), q(-.55, 4.2, 5.1)), ('g_hot', 'g_core'), (s, 0, c))
    if not far:
        for h, r in ((7.4, 5.6), (13, 4.9), (18.6, 3.9), (24.2, 3.1)):
            platform(m, 0, 0, r - .3, r + 1.7, h, 18)
        pipe(m, ring_at(0, 0, 6.6, 5.4, 12) + [ring_at(0, 0, 6.6, 5.4, 12)[0]], .45, 's_dark', 8, 1.2)
        for i in range(4):
            a = (i + .5) * tau / 4
            pipe(m, [(1.2 * sin(a), 26.6, 1.2 * cos(a)), (2.6 * sin(a), 28.6, 2.6 * cos(a)), (2.2 * sin(a), 32, 2.2 * cos(a)), (0, 33.4, 0)], .5, 's_mid', 8)
        for a, b in ((-3.4, -3.4), (3.4, -3.4)):
            m.beam((a * 1.9, 0, b * 1.9), (a, 26, b), .4, 'ironl')
    else:
        for h, r in ((7.4, 7.0), (13, 6.4), (18.6, 5.4)):
            m.tube(0, 0, [(h, r), (h + .3, r)], 's_dark', n, False)
        m.tube(0, 0, [(28, 1.6), (33, 1.2)], 's_mid', 6)
    pipe(m, [(0, 33.4, 0), (4, 34, 0), (13, 18, -1), (13, 6, -1)], .95, 's_silver', 5 if far else 14, 2.6, 0 if far else 5)
    m.tube(13, -1, [(0, .8), (3, 2.6), (8.6, 2.6), (10, 1.0)], ('s_dark', 's_mid'), n)
    # 원료 경사로
    a, b = Vector((-19, .5, -3)), Vector((-1.8, 27.5, 0))
    for z in (-1.1, 1.1):
        for y in (0, 1.9):
            m.beam((a.x, a.y + y, a.z + z), (b.x, b.y + y, b.z + z), .24, 'ironl')
        for i in range(0 if far else 12):
            p, q = a + (b - a) * i / 12, a + (b - a) * (i + 1) / 12
            m.beam((p.x, p.y, p.z + z), (q.x, q.y + 1.9, q.z + z), .14, 'ironl', 3)
    p = a + (b - a) * .45
    m.box(p.x, p.y + .4, p.z, 2.2, 1.7, 1.8, 's_copperd', bottom=True)
    for t in (.35, .68):
        p = a + (b - a) * t
        m.beam((p.x, 0, p.z), tuple(p), .4, 'ironl')
    for k, u in enumerate((19, 24, 29)):                       # 열풍로
        m.tube(u, -2, [(-.3, 2.5), (.6, 2.5)], 'conc', n, False)
        m.tube(u, -2, [(.5, 2.0), (15, 2.0), (16.2, 1.7), (17.2, 1.0), (17.7, .2)], ('s_mid', 's_silver') if k != 1 else ('b_dark', 'b_red'), 8 if far else 16)
        if not far:
            platform(m, u, -2, 1.9, 3.0, 14.6, 12)
            pipe(m, [(u, 3.0, -.2), (u, 3.0, 2.0)], .5, 's_mid', 10)
    pipe(m, [(30.5, 3.0, 2.0), (16.5, 3.0, 2.0), (6.5, 5.4, 1.5)], .7, 's_silver', 5 if far else 12, flange=0 if far else 3.4)
    cast(m, -2, 11.5, far)


def cast(m, u, v, far=False):
    """출선장: 앞이 트인 지붕 아래 쇳물 길과 쇳물 통의 불빛."""
    W, D = 22, 10
    for x in (-W/2, -W/6, W/6, W/2):
        for z in (-D/2, D/2):
            m.beam((u + x, 0, v + z), (u + x, 6.6, v + z), .42, 'ironl')
    m.box(u, -.4, v, W + 1, .9, D + 1, 'concd')
    gable(m, u, v, W + 1, D + 1, 6.6, 2.4, .6, 'c_rust', 'c_grey')
    m.box(u, 3.4, v - D/2, W, 3.2, .3, 'c_grey', bottom=True)
    m.quad(((u - 8, .54, v - .55), (u + 7, .54, v - .55), (u + 7, .54, v + .55), (u - 8, .54, v + .55)), 'g_hot', (0, 1, 0))
    m.quad(((u - 8, .56, v - .2), (u + 7, .56, v - .2), (u + 7, .56, v + .2), (u - 8, .56, v + .2)), 'g_core', (0, 1, 0))
    m.quad(((u - 9, .7, v - 4.7), (u + 9, .7, v - 4.7), (u + 9, 3.3, v - 4.7), (u - 9, 3.3, v - 4.7)), ('g_hot', 's_copperd'), (0, 0, 1))
    if far:
        return
    for s in (-1, 1):
        m.box(u - .5, .5, v + s * .85, 15.4, .5, .5, 'slag')
    for x in (-7, 4.5):
        m.tube(u + x, v + 2.6, [(.6, 1.0), (2.9, 1.35)], 'iron', 12, True, False)
        m.tube(u + x, v + 2.6, [(2.6, 1.25), (2.62, .05)], 'g_core', 12, False, False)
    for x in (-3, 1.6, 8.6):
        person(m, u + x, .5, v + 3, 'orange', hat='yellow')
    m.box(u, 5.6, v + 1, W, .4, .5, 'yellow', bottom=True)
    m.box(u + 4.5, 4.4, v + 1, 1.5, 1.4, 1.3, 'yellow', bottom=True)
    m.beam((u + 4.5, 2.9, v + 2.2), (u + 4.5, 4.6, v + 1.2), .1, 'iron', 3)


def casthouse(m, far=False):
    cast(m, 0, 0, far)


def smelter(m, far=False):
    """제련 건물(36m): 벽돌 아래 벽, 골함석 윗벽, 열린 문 안의 주황 불빛, 지붕 환기 통."""
    W, D, H = 36, 18, 13
    w = bricks(m, 0, 0, 0, W, 5, D, 'b_dark', parapet=0, corners=False)
    m.box(0, 5, 0, W, H - 5, D, 'c_rust')
    gable(m, 0, 0, W, D, H, 3.6, .6, 'c_grey', 'c_rust')
    for i in range(5):
        a = (i - 2) * 7
        if i in (1, 3):
            w['f'].rect(a, .1, 4.6, 5.4, .05, ('g_core', 'g_hot'))
            if not far:
                w['f'].bar(a, 5.5, 5.4, .5, .5, 's_dark')
                for s in (-1, 1):
                    w['f'].bar(a + s * 2.6, 0, .5, 5.5, .5, 'yellow')
                m.box(a, 0, D/2 - .2, 2.2, 1.7, .9, 'iron')
        else:
            window(w['f'], a, 1.4, 4, 2.8, False, far=far, cols=4, rows=2)
        window(w['f'], a, 8.2, 4.8, 2.2, False, ('p_pane', 'g_lamp'), 'ironl', far=far, cols=5, rows=2)
    for s in 'lr':
        window(w[s], 0, 8, 11, 2.4, False, far=far, cols=8, rows=2)
        door(w[s], 0, 4, 4.4, 'c_kyellow', far)
    for i in range(5):
        u = (i - 2) * 7
        m.box(u, H + 3.2, 0, 3.4, 2.0, 2.6, 'c_slate')
        if not far:
            m.box(u, H + 5.2, 0, 4.0, .25, 3.4, 'iron', bottom=True)
            for k in (-1, 1):
                m.box(u, H + 3.9, k * 1.32, 3.0, .12, .1, 'concl')
    for u in (-13, 13):
        m.tube(u, -5, [(H, 1.1), (H + 11, .9), (H + 11.2, 1.1), (H + 11.8, 1.1)], ('s_dark', 's_mid'), 6 if far else 12)
    if not far:
        pipe(m, [(-15.5, H - 2, D/2), (-15.5, H - 2, D/2 + 1.6), (-15.5, .2, D/2 + 1.6)], .7, 's_silver', 14, flange=3)


def coil(m, u, h, v, r, w, color='s_copper', n=18):
    """옆으로 누운 구리 코일 한 개(축 u)."""
    q = r * .42
    ring = lambda x, R: [(u + x, h + r + R * cos(i * tau / n), v + R * sin(i * tau / n)) for i in range(n)]
    m.loft([ring(-w/2, r), ring(w/2, r)], (color, 's_copperl') if color == 's_copper' else color, True)
    for s in (-1, 1):
        a, b = ring(s * w/2, r), ring(s * w/2, q)
        for i in range(n):
            k = (i + 1) % n
            m.quad((a[i], a[k], b[k], b[i]), 's_copperl' if i % 3 == 0 else color, (s, 0, 0))
    m.loft([ring(-w/2, q), ring(w/2, q)][::-1], 'black', False)


def coils(m, far=False):
    """구리 코일 더미: 아래 다섯, 위 넷, 받침목."""
    n = 8 if far else 18
    for i in range(5):
        coil(m, 0, .25, -5 + i * 2.5, 1.22, 2.0, 's_copper', n)
    for i in range(4):
        coil(m, 0, 2.38, -3.75 + i * 2.5, 1.22, 2.0, 's_copper' if i % 2 else 's_copperl', n)
    if not far:
        for u in (-.7, .7):
            m.box(u, -.2, 0, .3, .5, 13, 'woodd')
        for i in range(5):
            m.box(1.03, 1.3, -5 + i * 2.5, .04, .34, .5, 'white', bottom=True)


def coilrow(m, far=False):
    """도로 쪽을 보는 코일 한 줄(12m). 둥근 면이 보인다."""
    n = 8 if far else 18
    for row, k in ((0, 5), (1, 4)):
        for i in range(k):
            u = (i - (k - 1) / 2) * 2.55
            r, h = 1.22, .25 + row * 2.14
            ring = lambda z, R: [(u + R * cos(j * tau / n), h + r + R * sin(j * tau / n), z) for j in range(n)]
            c = ('s_copper', 's_copperl') if (i + row) % 3 else ('s_copperd', 's_copper')
            m.loft([ring(-1, r), ring(1, r)], c, True)
            a, b = ring(1, r), ring(1, .52)
            for j in range(n):
                z = (j + 1) % n
                m.quad((a[j], a[z], b[z], b[j]), 's_copperl' if j % 4 == 0 else 's_copper', (0, 0, 1))
            m.quad(ring(.7, .56), 'black', (0, 0, 1))
    m.box(0, -.2, 0, 13, .45, .4, 'woodd')


def ingots(m, far=False):
    """구리 주괴 더미 셋."""
    for k, (u, lay) in enumerate(((-3.2, 5), (0, 7), (3.2, 4))):
        m.box(u, -.1, 0, 2.6, .3, 2.6, 'woodd')
        if far:
            m.box(u, .2, 0, 2.4, lay * .34, 2.4, 's_copper')
            continue
        for j in range(lay):
            for i in range(4):
                q = (i - 1.5) * .6
                m.box(u + (q if j % 2 else 0), .2 + j * .34, 0 if j % 2 else q, .5 if j % 2 else 2.4, .3, 2.4 if j % 2 else .5, 's_copperl' if (i + j) % 3 == 0 else 's_copper', .05)


def slag(m, far=False):
    """원광·슬래그 더미."""
    r = random.Random(9)
    n = 7 if far else 14
    for u, v, q, h, c in ((-3.4, 0, 4.6, 3.4, 'slag'), (3.2, .6, 3.9, 2.8, 's_copperd'), (.4, 2.6, 2.6, 1.7, 'graveld')):
        rings = [[(u + q * k * r.uniform(.88, 1.1) * sin(i * tau / n), -.3 + (h + .3) * t + r.uniform(-.1, .1), v + q * k * r.uniform(.88, 1.1) * cos(i * tau / n)) for i in range(n)] for k, t in ((1, 0), (.72, .36), (.38, .74), (.08, 1))]
        m.loft(rings, c.replace('s_copperd', 'graveld') if c == 's_copperd' else c, False, caps=(False, c.replace('s_copperd', 'graveld')))


# ---- 5. 화물 구역 ----
def track(m, far=False):
    """철로 한 칸(12m)."""
    a = [(-6, -.3, 2.4), (-6, .18, 1.6), (-6, .18, -1.6), (-6, -.3, -2.4)]
    m.loft([a, [(6, h, v) for _, h, v in a]], ('graveld', 'gravel'), False, closed=False, out=(0, 1, 0))
    if not far:
        for i in range(17):
            m.box(-5.65 + i * .706, .14, 0, .28, .16, 2.6, 'sleeper')
    for v in (-.75, .75):
        m.box(0, .22 if far else .3, v, 12, .18, .12, 's_mid')


def bogies(m, L, far):
    for u in (-L/2 + 2, L/2 - 2):
        m.box(u, .75, 0, 2.6, .35, 1.9, 'iron', bottom=True)
        if far:
            continue
        for x in (-.8, .8):
            for s in (-1, 1):
                ring = lambda z, r: [(u + x + r * cos(i * tau / 10), .92 + r * sin(i * tau / 10), z) for i in range(10)]
                m.loft([ring(s * .68, .46), ring(s * .84, .46)], 'iron', True, caps=('iron', 'ironl'))
    for s in (-1, 1):
        m.box(s * (L/2 + .3), 1.05, 0, .6, .3, .5, 'iron', bottom=True)


def boxcar(color):
    def make(m, far=False):
        L = 11.2
        m.box(0, 1.1, 0, L, .3, 2.7, 'iron', bottom=True)
        m.box(0, 1.4, 0, L, 2.8, 2.7, color)
        m.quad(((-L/2, 4.2, 1.4), (L/2, 4.2, 1.4), (L/2, 4.65, 0), (-L/2, 4.65, 0)), 'c_grey', (0, 1, .3))
        m.quad(((-L/2, 4.2, -1.4), (L/2, 4.2, -1.4), (L/2, 4.65, 0), (-L/2, 4.65, 0)), 'c_grey', (0, 1, -.3))
        bogies(m, L, far)
        if not far:
            for s in (-1, 1):
                w = Wall(m, 'f' if s > 0 else 'b', 0, s * 1.35)
                w.bar(0, 1.5, 2.8, 2.5, .1, color)
                w.bar(0, 4.05, 6, .12, .16, 'iron')
                w.bar(1.2, 2.5, .1, .8, .2, 'white')
                w.rect(-3.8, 2.6, 1.6, .7, .04, 'white')
                for u in (-L/2 + .3, L/2 - .3):
                    w.bar(u, 1.4, .12, 2.7, .1, 'iron')
    return make


def tankcar(m, far=False):
    L, n = 11.2, 8 if far else 16
    m.box(0, 1.1, 0, L, .25, 1.6, 'iron', bottom=True)
    bogies(m, L, far)
    ring = lambda u, r: [(u, 2.75 + r * cos(i * tau / n), r * sin(i * tau / n)) for i in range(n)]
    m.loft([ring(u, r) for u, r in ((-5.3, .3), (-5.0, 1.0), (-4.5, 1.36), (4.5, 1.36), (5.0, 1.0), (5.3, .3))], 's_silver', True, caps=('s_silver', 's_silver'))
    m.loft([ring(-.9, 1.39), ring(.9, 1.39)], 's_copper', True)
    m.tube(0, 0, [(4.0, .5), (4.5, .5)], 's_mid', n, False)
    if not far:
        for u in (-3.4, 3.4):
            m.loft([ring(u - .1, 1.42), ring(u + .1, 1.42)], 's_dark', False)
        m.box(0, 4.3, 0, 4.4, .08, 1.3, 's_dark', bottom=True)
        rail(m, [(-2.2, 4.35, .6), (2.2, 4.35, .6)], .8, 'yellow', 1.5)
        ladder(m, 1.6, 1.42, 1.2, 4.2, (0, 1))


def flatcar(m, far=False):
    L = 11.2
    m.box(0, 1.1, 0, L, .35, 2.7, 'iron', bottom=True)
    bogies(m, L, far)
    for u in (-3.6, 0, 3.6):
        coil(m, u, 1.45, 0, 1.15, 2.0, 's_copper', 8 if far else 18)
        if not far:
            for s in (-1, 1):
                m.box(u, 1.45, s * .95, 2.1, .4, .35, 'woodd')


def loco(m, far=False):
    """입환 기관차(12m)."""
    L = 11.6
    m.box(0, 1.0, 0, L, .4, 2.8, 'iron', bottom=True)
    bogies(m, L, far)
    m.box(-1.8, 1.4, 0, 7.0, 2.1, 1.9, 'orange', .12)
    m.box(3.2, 1.4, 0, 2.8, 3.1, 2.7, 'orange', .12)
    m.box(3.2, 4.5, 0, 3.2, .2, 3.0, 'iron', bottom=True)
    for s in (-1, 1):
        w = Wall(m, 'f' if s > 0 else 'b', 3.2, s * 1.35)
        w.rect(0, 3.0, 2.0, 1.0, .03, ('p_pane', 'p_sky'))
        w.rect(-s * 5, 1.45, 7, .3, -.38, 'white')
        q = Wall(m, 'r' if s > 0 else 'l', 3.2 + s * 1.4, 0)
        q.rect(0, 3.2, 2.0, .95, .03, ('p_pane', 'p_sky'))
        if not far:
            for i in range(6):
                Wall(m, 'f' if s > 0 else 'b', -1.8, s * .95).bar(-2.6 + i * 1.0, 1.9, .6, 1.1, .06, 'iron')
            rail(m, [(-L/2, 1.4, s * 1.3), (1.7, 1.4, s * 1.3)], 1.0, 'yellow', 1.4)
    m.tube(-3.4, 0, [(3.4, .28), (4.3, .28)], 'iron', 8, False)
    m.box(-L/2 + .02, 1.05, 0, .2, .7, 2.6, 'yellow', bottom=True)
    m.box(-5.32, 2.8, 0, .12, .35, .6, 'g_lamp', bottom=True)


def container(m, u, h, v, color, L=6.1, far=False, turn=False):
    w, d = (2.44, L) if turn else (L, 2.44)
    m.box(u, h, v, w, 2.55, d, color, bottom=h > 0)
    if far:
        return
    for a in (-1, 1):
        for b in (-1, 1):
            m.box(u + a * (w/2 - .07), h, v + b * (d/2 - .07), .2, 2.58, .2, 'iron')
        for y in (0, 2.43):
            if turn:
                m.box(u + a * (w/2 - .05), h + y, v, .14, .15, d, 'iron', bottom=True)
            else:
                m.box(u, h + y, v + a * (d/2 - .05), w, .15, .14, 'iron', bottom=True)
    s = Wall(m, 'f', u, v + d/2) if turn else Wall(m, 'r', u + w/2, v)
    for a in (-.75, -.25, .25, .75):
        s.bar(a, h + .2, .07, 2.15, .09, 'concl')


KCOL = ('c_kred', 'c_kblue', 'c_korange', 'c_kgreen', 'c_kwhite', 'c_kyellow', 'c_rust')


def stack(seed, cols, rows, deep, L=6.1):
    """컨테이너 더미. 줄마다 높이와 색이 다르다."""
    def make(m, far=False):
        r = random.Random(seed)
        last = None
        for i in range(cols):
            for k in range(deep):
                top = r.randint(1, rows)
                for j in range(top):
                    c = r.choice([x for x in KCOL if x != last])
                    last = c
                    container(m, (i - (cols - 1) / 2) * (L + .35) + r.uniform(-.1, .1), j * 2.58, (k - (deep - 1) / 2) * 2.75, c, L, far)
    return make


def gantry(m, far=False):
    """컨테이너 문형 크레인(폭 24m, 높이 17m): 노란 다리, 상자보, 운전실, 매달린 컨테이너."""
    S, H = 12, 15
    for u in (-S, S):
        for v in (-4, 4):
            m.beam((u, 1.2, v * 1.15), (u, H, v * .55), .9, 'yellow')
            m.box(u, .1, v * 1.15, 1.0, 1.1, 2.4, 'iron')
        m.box(u, 1.2, 0, .8, .8, 10.4, 'yellow', bottom=True)
        m.beam((u, 8, -3.3), (u, 8, 3.3), .5, 'yellow')
        if not far:
            m.beam((u, 1.9, -4), (u, 7.8, 3.2), .26, 'yellow')
            ladder(m, u + (.7 if u > 0 else -.7), 3.6, 1.2, H, (1 if u > 0 else -1, 0), 'ironl')
    for v in (-2, 2):
        m.box(0, H, v, 2 * S + 10, 1.7, .9, 'yellow', bottom=True)
        if not far:
            m.box(0, H + 1.7, v, 2 * S + 10, .12, .4, 'iron')
    for u in (-S - 4.6, S + 4.6):
        m.box(u, H, 0, .8, 1.5, 4.6, 'yellow', bottom=True)
    m.box(3.5, H + 1.7, 0, 4.4, 1.7, 4.8, 'iron')
    m.box(6.8, H - 2.6, 1.4, 2.2, 2.4, 2.0, ('p_pane', 'white'), bottom=True)
    y = 8.6
    for a in (-2, 2):
        for b in (-.8, .8):
            m.beam((3.5 + a, y + 3, b), (3.5 + a * .5, H + 1.8, b), .08, 'iron', 3)
    m.box(3.5, y + 2.6, 0, 6, .4, 2.2, 'orange', bottom=True)
    container(m, 3.5, y, 0, 'c_kblue', 6.1, far)
    if not far:
        rail(m, [(-S - 4.8, H + 1.7, 2.5), (S + 4.8, H + 1.7, 2.5)], 1.05, 'ironl', 3)
        for u in (-9, -3, 9):
            m.box(u, H - .1, 2.6, .8, .25, .4, 'g_lamp', bottom=True)


def tower(m, far=False):
    """타워 크레인(34m). 높은 실루엣 하나."""
    H = 31
    k = 5 if far else 15
    for a in (-1, 1):
        for b in (-1, 1):
            m.beam((a, 0, b), (a, H, b), .26, 'yellow')
    for i in range(k):
        h0, h1 = H * i / k, H * (i + 1) / k
        for (a, b), (c, d) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            m.beam((a, h0, b), (c, h1, d), .14, 'yellow', 3)
    m.box(0, -.4, 0, 5, 1.2, 5, 'conc')
    m.box(0, H, 0, 2.6, 1.0, 2.6, 'yellow', bottom=True)
    m.box(1.9, H + .4, 1.0, 1.8, 2.1, 1.6, ('p_pane', 'white'), bottom=True)
    top = (0, H + 7.5, 0)
    m.beam((-.6, H + 1, 0), top, .3, 'yellow')
    m.beam((.6, H + 1, 0), top, .3, 'yellow')
    for z in (-.8, .8):
        m.beam((-10, H + 1.2, z), (27, H + 1.2, z), .22, 'yellow')
        for i in range(0 if far else 18):
            u = i * 1.5
            m.beam((u, H + 1.2, z), (u + .75, H + 2.5, 0), .1, 'yellow', 3)
            m.beam((u + .75, H + 2.5, 0), (u + 1.5, H + 1.2, z), .1, 'yellow', 3)
    m.beam((0, H + 2.5, 0), (27, H + 2.5, 0), .22, 'yellow')
    m.beam(top, (19, H + 2.5, 0), .1, 'iron', 3)
    m.beam(top, (-9.4, H + 1.3, 0), .12, 'iron', 3)
    m.box(-8.6, H - 1.2, 0, 2.6, 2.4, 1.6, 'concd', bottom=True)
    m.beam((16, H + 1, 0), (16, 13, 0), .09, 'iron', 3)
    m.box(16, 11.6, 0, 3.4, 1.2, 1.2, 's_copper', bottom=True)


def freight(m, far=False):
    """화물 승강장(24m): 벽돌 사무동과 골함석 처마, 하역문."""
    W = 24
    w = bricks(m, 0, 0, -3, W, 5.6, 9, 'b_brown', parapet=.5, corners=not far)
    m.box(0, -.4, 3.4, W + 2, 1.5, 4.4, 'conc')
    for i in range(5):
        a = (i - 2) * 4.6
        w['f'].rect(a, 1.1, 3.2, 3.2, .06, ('c_kblue', 'c_kgreen', 'black', 'c_kblue', 'c_korange')[i])
        if not far:
            w['f'].bar(a, 4.3, 3.8, .35, .3, 'stone')
            m.box(a + 1.0, 1.1, 3.4 + (i % 2), 1.2, 1.1 + (i % 3) * .4, 1.2, ('wood', 's_copper', 'woodd')[i % 3])
            m.box(a, .2, 5.66, .7, .7, .3, 'black', bottom=True)
    m.quad(((-W/2 - 1, 5.6, 1.4), (W/2 + 1, 5.6, 1.4), (W/2 + 1, 5.0, 6.0), (-W/2 - 1, 5.0, 6.0)), 'c_kwhite', (0, 1, .1))
    m.quad(((-W/2 - 1, 5.4, 1.4), (W/2 + 1, 5.4, 1.4), (W/2 + 1, 4.8, 6.0), (-W/2 - 1, 4.8, 6.0)), 'c_grey', (0, -1, 0))
    m.box(0, 4.75, 6.0, W + 2, .3, .15, 's_copper', bottom=True)
    for i in range(5):
        m.beam((-W/2 + i * W/4, 1, 5.3), (-W/2 + i * W/4, 5.0, 5.3), .2, 'ironl')
    for s in 'lr':
        for a in (-2.5, 2.5):
            window(w[s], a, 1.8, 1.7, 2.6, True, far=far)
    m.box(-6, 6.0, -4, 4, 1.5, 3, 'c_grey')


# ---- 6. 굴뚝과 연기 ----
def chimney(H, R, bands, base=True, striped=True):
    """벽돌 굴뚝. striped 면 붉은·흰 줄무늬."""
    def make(m, far=False):
        n = 10 if far else 20
        if base:
            w = bricks(m, 0, 0, 0, R * 3.4, 5.2, R * 3.4, 'b_red', corners=False, parapet=.4)
            if not far:
                for s in 'fblr':
                    window(w[s], 0, 1.2, R * 1.3, 3.0, True)
        k = bands
        lv = [(4.6 if base else -.5, R * 1.12)] + [(5 + (H - 5) * i / k, R * (1.05 - .4 * i / k)) for i in range(k + 1)]
        def paint(j, i):
            return 'b_red' if j == 0 or not striped else ('b_band', 'b_white')[(k - j) % 2]
        m.tube(0, 0, lv, paint, n, True)
        r = R * .65
        m.tube(0, 0, [(H - .1, r), (H + .1, r * 1.2), (H + 1.0, r * 1.2), (H + 1.1, r * .8)], 'b_dark' if striped else 'stone', n, False, 'black')
        if not far:
            for i in range(1, k):
                q = R * (1.05 - .4 * i / k) + .05
                h = 5 + (H - 5) * i / k
                m.tube(0, 0, [(h - .1, q), (h + .12, q)], 's_dark', n, False, False)
            ladder(m, 0, R * .9, 5, H * .5, (0, 1), 'ironl')
            platform(m, 0, 0, r, r + 1.3, H - 3.4, 14, 's_dark', 'ironl')
            for i in range(4):
                a = (i + .5) * tau / 4
                m.box((r + 1.2) * sin(a), H - 2.3, (r + 1.2) * cos(a), .4, .4, .4, 'red', bottom=True)
    return make


def plume(seed, size, count, far=False):
    """바람(+u)에 실린 로우폴리 연기. 불투명한 덩어리라 화면을 덮는 투명 효과가 없다."""
    def make(m):
        r = random.Random(seed)
        for i in range(count):
            t = i / (count - 1)
            s = size * (.55 + 1.5 * t ** .8) * (1 if t < .75 else 1.75 - t)
            u = size * 7.5 * t ** 1.35 + r.uniform(-.3, .3) * size * t
            h = size * (.35 + 3.6 * t ** .62) + r.uniform(-.3, .3) * size * t
            v = r.uniform(-.55, .55) * size * t
            for k in range(1 if far or i < 2 else 2):
                q = s * (1 if k == 0 else .68)
                blob(m, u + k * s * .5, h + k * s * (.5 if i % 2 else -.35), v + k * s * (.6 if i % 2 else -.6), (q * 1.12, q * .92, q), seed * 31 + i * 3 + k, ('smoked', 'smoke'), 1 if far else 2, .09 if not far else .06, True)
    return make


def cooling(m, far=False):
    """냉각탑 모양 배경(38m)."""
    n = 12 if far else 26
    lv = [(38 * t, 15 * (1 - .42 * sin(min(1, t * 1.25) * pi / 2) + .06 * max(0, t - .8) * 5)) for t in (0, .12, .28, .45, .62, .8, .92, 1)]
    m.tube(0, 0, [(-.5, 15.6)] + lv, ('conc', 'concl'), n, True, 'iron')
    m.tube(0, 0, [(34.4, lv[6][1] + .08), (36.6, lv[7][1] + .08)], 'b_band', n, True, False)


# ---- 작은 장식 ----
def barrels(m):
    r = random.Random(2)
    for i, (u, v) in enumerate(((-1.6, 0), (-.9, .5), (-.2, -.1), (.55, .45), (1.3, 0), (-.55, -.7), (.9, -.7))):
        c = ('blue', 's_copper', 'red', 'blue', 'yellow', 's_mid', 's_copper')[i]
        m.tube(u, v, [(0, .33), (.3, .33), (.32, .35), (.6, .35), (.62, .33), (.95, .33)], c, 9, False)
    m.tube(-.2, .15, [(.97, .33), (1.9, .33)], 'orange', 9, False)


def pallets(m):
    for k, (u, n) in enumerate(((-1.8, 6), (0, 3), (1.9, 8))):
        for j in range(n):
            m.box(u, j * .17, 0, 1.3, .06, 1.1, 'woodd')
            m.box(u, j * .17 + .06, 0, 1.3, .1, 1.1, 'wood')
    m.box(0, .51, 0, 1.1, .9, .9, 's_copper')


def crates(m):
    for u, h, v, s, c in ((-1.4, 0, 0, 1.4, 'wood'), (.2, 0, .1, 1.3, 'c_kgreen'), (-.7, 1.4, 0, 1.1, 'wood'), (1.7, 0, -.1, 1.1, 'woodd'), (1.6, 1.1, 0, .9, 'wood')):
        m.box(u, h, v, s, s, s, c)
        for x in (-1, 1):
            m.box(u + x * (s/2 - .06), h, v + s/2, .14, s, .06, 'woodd')
        m.box(u, h + s - .16, v + s/2, s, .14, .06, 'woodd')


def bollards(m):
    for i in range(6):
        u = -5 + i * 2
        m.tube(u, 0, [(0, .16), (.5, .16)], 'yellow', 7, False, False)
        m.tube(u, 0, [(.5, .165), (.68, .165)], 'black', 7, False, False)
        m.tube(u, 0, [(.68, .16), (1.0, .16), (1.08, .08)], 'yellow', 7, False)


def lamp(m):
    """공장 가로등(8m)."""
    m.box(0, -.2, 0, .7, .6, .7, 'conc')
    m.tube(0, 0, [(.3, .13), (7.6, .09)], 'iron', 6)
    m.beam((0, 7.5, 0), (0, 7.9, 1.4), .1, 'iron', 4)
    m.tube(0, 1.4, [(7.45, .5), (7.6, .5), (7.95, .1)], 'iron', 8)
    m.quad(ring_at(0, 1.4, .42, 7.44, 8), 'g_lamp', (0, -1, 0))


def weeds(seed):
    """마른 풀 무더기."""
    def make(m):
        r = random.Random(seed)
        for k in range(13):
            u, v, h, a = r.uniform(-1.5, 1.5), r.uniform(-.7, .7), r.uniform(.3, .75), r.random() * pi
            d = (cos(a) * .16, sin(a) * .16)
            c = ('weedg', 'weed') if k % 3 else ('weed', 'weed')
            for s in (0, 1.4):
                e = (cos(a + s) * .16, sin(a + s) * .16)
                m.quad(((u - e[0], -.05, v - e[1]), (u + e[0], -.05, v + e[1]), (u + d[0] * 1.2 + r.uniform(-.1, .1), h, v + d[1])), c)
    return make


def tree(seed):
    """공장 마당의 작은 활엽수(6m)."""
    def make(m, far=False):
        r = random.Random(seed)
        m.tube(0, 0, [(-.3, .2), (2.6, .13)], 'bark', 4 if far else 6, False, False)
        for i in range(2 if far else 4):
            blob(m, r.uniform(-.8, .8) * (i > 0), 3.4 + i * .75, r.uniform(-.8, .8) * (i > 0), (1.75 - i * .2, 1.35, 1.7 - i * .2), seed * 7 + i, ('leaf0', 'leaf1'), 1, .2)
    return make


def gravel(m, far=False):
    r = random.Random(4)
    n = 7 if far else 12
    rings = [[(2.4 * k * r.uniform(.88, 1.1) * sin(i * tau / n), -.2 + 1.7 * t, 1.9 * k * r.uniform(.88, 1.1) * cos(i * tau / n)) for i in range(n)] for k, t in ((1, 0), (.62, .5), (.1, 1))]
    m.loft(rings, ('graveld', 'gravel'), False, caps=(False, 'gravel'))


def truck(m, far=False):
    """작업 트럭(7m): 평판에 구리 코일."""
    m.box(-.6, .7, 0, 6.2, .3, 2.2, 'iron', bottom=True)
    m.box(2.7, .8, 0, 1.9, 1.9, 2.2, 'white', .12, bottom=True)
    Wall(m, 'r', 3.65, 0).rect(0, 1.75, 1.9, .75, .03, 'p_pane')
    for s in (-1, 1):
        Wall(m, 'f' if s > 0 else 'b', 2.8, s * 1.1).rect(0, 1.75, 1.0, .7, .03, 'p_pane')
    m.box(-1.2, 1.0, 0, 5.2, .25, 2.3, 'orange', bottom=True)
    coil(m, -.2, 1.25, 0, .85, 1.5, 's_copper', 8 if far else 16)
    coil(m, -2.4, 1.25, 0, .85, 1.5, 's_copperl', 8 if far else 16)
    for u in (-2.6, -1.4, 2.6):
        for s in (-1, 1):
            ring = lambda z, r: [(u + r * cos(i * tau / 10), .5 + r * sin(i * tau / 10), z) for i in range(10)]
            m.loft([ring(s * .78, .5), ring(s * 1.12, .5)], 'black', True, caps=('black', 'black'))
            if not far:
                m.quad(ring(s * 1.13, .25), 'concl', (0, 0, s))


def forklift(m, far=False):
    m.box(0, .35, 0, 1.9, 1.0, 1.2, 'yellow', .08, bottom=True)
    for a in (-.6, .5):
        for b in (-.5, .5):
            m.beam((a, 1.3, b), (a, 2.3, b), .08, 'iron', 3)
    m.box(-.05, 2.3, 0, 1.4, .08, 1.2, 'iron', bottom=True)
    for b in (-.4, .4):
        m.beam((1.1, .1, b), (1.1, 2.6, b), .12, 'iron')
        m.box(1.7, .15, b, 1.2, .07, .14, 'iron', bottom=True)
    m.box(1.75, .25, 0, 1.1, .9, 1.1, 's_copper', bottom=True)
    for a in (-.65, .7):
        for s in (-1, 1):
            ring = lambda z: [(a + .3 * cos(i * tau / 8), .3 + .3 * sin(i * tau / 8), z) for i in range(8)]
            m.loft([ring(s * .5), ring(s * .7)], 'black', True, caps=('black', 'black'))
    person(m, -.1, .8, 0, 'orange', hat='white')


def crew(m):
    """안전모를 쓴 작업자 넷."""
    for u, v, c, h in ((-1.6, 0, 'orange', 'yellow'), (-.6, .5, 'blue', 'white'), (.8, 0, 'orange', 'yellow'), (1.7, .4, 'green', 'white')):
        person(m, u, 0, v, c, u > .5 and u < 1, hat=h)


def crowd(m, far=False):
    r = random.Random(21)
    m.box(0, -.4, 0, 12, .8, 4, 'conc')
    rail(m, [(-6, .4, 1.9), (6, .4, 1.9)], 1.0, 'ironl', 2) if not far else None
    for i in range(24):
        person(m, r.uniform(-5.6, 5.6), .4, r.uniform(-1.6, 1.5), SHIRTS[r.randrange(7)], r.random() < .4, far or i % 3 == 0)


def pipepile(m, far=False):
    """쌓아 둔 강관 더미(8m)."""
    n = 5 if far else 9
    for row, k in ((0, 5), (1, 4), (2, 3)):
        for i in range(k):
            v, h = (i - (k - 1) / 2) * .92, .5 + row * .8
            ring = lambda u, r: [(u, h + r * cos(j * tau / n), v + r * sin(j * tau / n)) for j in range(n)]
            m.loft([ring(-4, .45), ring(4, .45)], 's_mid' if (i + row) % 3 else 's_copper', True)
            for s in (-4, 4):
                m.quad(ring(s, .45), 'black', (s, 0, 0))
    for u in (-2.8, 2.8):
        for s in (-1, 1):
            m.box(u, -.2, s * 2.5, .18, 2.0, .18, 'ironl')


def yardwall(m, far=False):
    """낮은 콘크리트 담과 위쪽 철망 기둥(12m)."""
    m.box(0, -.4, 0, 12, 2.4, .4, ('concd', 'conc'))
    m.box(0, 2.0, 0, 12.1, .18, .6, 'concl', bottom=True)
    if not far:
        for i in range(5):
            m.box(-6 + i * 3, -.4, .1, .45, 2.5, .5, 'conc')
            m.beam((-6 + i * 3, 2.1, 0), (-6 + i * 3, 3.5, 0), .09, 'iron', 3)
        for h in (2.6, 3.0, 3.4):
            m.beam((-6, h, 0), (6, h, 0), .05, 'iron', 3)


def booth(m, far=False):
    """경비실(4m)."""
    m.box(0, -.2, 0, 4, 1.3, 3, 'b_red')
    m.box(0, 1.1, 0, 3.9, 1.5, 2.9, ('p_pane', 'p_sky'))
    for a in (-1, 1):
        for b in (-1, 1):
            m.box(a * 1.9, 1.1, b * 1.4, .2, 1.5, .2, 'white')
    m.box(0, 2.6, 0, 4.8, .3, 3.8, 's_copper', bottom=True)


def substation(m, far=False):
    """변전 설비(9m)."""
    m.box(0, -.3, 0, 10, .5, 6, 'gravel')
    for u in (-2.8, 1.2):
        m.box(u, .2, 0, 2.4, 2.4, 2.0, 's_mid')
        if not far:
            for i in range(6):
                for s in (-1, 1):
                    m.box(u - 1 + i * .4, .5, s * 1.2, .14, 1.8, .45, 'ironl')
            for i in range(3):
                m.tube(u - .7 + i * .7, 0, [(2.6, .14), (2.8, .24), (3.0, .14), (3.2, .24), (3.5, .1)], 's_copperd', 7, False)
    for u in (-4.4, 0, 4.4):
        m.beam((u, 0, -2.2), (u, 6.6, -2.2), .24, 'ironl')
    m.beam((-5, 6.4, -2.2), (5, 6.4, -2.2), .24, 'ironl')
    for i in range(0 if far else 6):
        m.tube(-4 + i * 1.6, -2.2, [(5.6, .1), (5.8, .22), (6.0, .1), (6.3, .1)], 'b_white', 6, False)
    m.box(4, .2, .8, 1.4, 1.9, 1.0, 'green')


def skyline(m):
    """먼 지평선 공장 줄(160m): 낮은 건물, 굴뚝, 탱크 윤곽."""
    r = random.Random(12)
    u = -80
    while u < 78:
        w, h = r.uniform(9, 22), r.uniform(6, 17)
        k = r.random()
        if k < .55:
            m.box(u + w/2, -1, r.uniform(-9, 9), w, h, 14, r.choice(('b_red', 'b_brown', 'conc', 'c_grey', 'b_light')))
        elif k < .8:
            m.tube(u + w/2, 0, [(-1, w * .42), (h, w * .42), (h + 2, w * .1)], 's_silver', 10)
        else:
            for q in (.3, .7):
                m.tube(u + w * q, 0, [(-1, 1.9), (15, 1.6), (22, 1.4), (30, 1.2)], lambda j, i: ('b_white', 'b_band')[j % 2], 7)
            m.box(u + w/2, -1, 0, w, 6, 12, 'b_brown')
        u += w * r.uniform(.85, 1.1)


def hills(m):
    """먼 언덕 한 덩어리(320m). 하늘빛을 띤 낮은 능선."""
    r = random.Random(7)
    N = 14
    ridge = [(-160 + 320 * i / N, max(0, sin(pi * i / N)) ** .6 * (24 + 15 * sin(i * 1.7) + r.uniform(-4, 4)), r.uniform(-14, 14)) for i in range(N + 1)]
    front = [(u, -2, 60 + r.uniform(-8, 8)) for u, _, _ in ridge]
    mid = [(u, h * .5, 26 + r.uniform(-9, 9)) for u, h, _ in ridge]
    for a, b, c in ((front, mid, ('hill0', 'hill1')), (mid, ridge, ('hill0', 'hill1'))):
        for i in range(N):
            m.quad((a[i], a[i + 1], b[i]), c, (0, .5, 1))
            m.quad((a[i + 1], b[i + 1], b[i]), c, (0, .5, 1))


PAIRS = dict(hall=hall, mill=mill, sawtooth=sawtooth, boiler=boiler, clock=clock, pit=pit, stand=stand, silos=silos, bigtank=bigtank, bullets=bullets, drums=drums,
             pipebridge=pipebridge, rack=rack, rackend=rackend, lowpipe=lowpipe, lowend=lowend, column=column, pumps=pumps, furnace=furnace, casthouse=casthouse,
             smelter=smelter, coils=coils, coilrow=coilrow, ingots=ingots, slag=slag, track=track, boxred=boxcar('c_kred'), boxgreen=boxcar('c_kgreen'), tankcar=tankcar,
             flatcar=flatcar, loco=loco, stacka=stack(1, 3, 3, 2), stackb=stack(4, 2, 4, 2), stackc=stack(8, 4, 2, 1), gantry=gantry, tower=tower, freight=freight,
             chimney=chimney(40, 2.5, 7), chimneyb=chimney(31, 2.1, 5, striped=False), cooling=cooling, tree=tree(3), truck=truck, crowd=crowd, pipepile=pipepile,
             yardwall=yardwall, booth=booth, substation=substation, gravel=gravel)
TRIM = dict(barrels=barrels, pallets=pallets, crates=crates, bollards=bollards, lamp=lamp, weeda=weeds(1), weedb=weeds(2), forklift=forklift, crew=crew)
MODELS = {}
for _n, _f in PAIRS.items():
    MODELS[_n] = _f
    MODELS[_n + '-far'] = (lambda f: lambda m: f(m, far=True))(_f)
MODELS['smoke'], MODELS['smoke-far'] = plume(5, 2.6, 9), plume(5, 2.6, 6, True)
MODELS.update(TRIM)
MODELS.update(skyline=skyline, hills=hills)
