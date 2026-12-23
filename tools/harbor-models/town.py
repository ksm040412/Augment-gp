"""항구 도시: 저마다 다른 건물 열두 채, 시계탑, 노점, 차, 나무, 광장."""
import math, random
from parts import *

AWN = [('red', 'white'), ('teal', 'white'), ('yellow', 'cream'), ('green', 'white'), ('navy', 'cream'), ('terra', 'ivory')]


def roof_flat(m, W, D, H, r, garden=False):
    m.box(0, H, 0, W + .5, .35, D + .5, 'ivory')
    for s in (-1, 1):
        m.box(s * (W/2 + .05), H + .35, 0, .25, .7, D + .5, 'ivory'); m.box(0, H + .35, s * (D/2 + .05), W + .5, .7, .25, 'ivory')
    if garden:
        for u in (-W * .28, W * .2):
            m.box(u, H + .35, D * .12, W * .3, .5, 1.3, 'stone'); blob(m, u, H + .8, D * .12, W * .11, 1.1, ('leaf3', 'leaf'), int(W * 7))
        parasol(m, 0, H + .35, D * .2, 1.5, ['yellow', 'white'], 6)
    else:
        m.tube(-W * .25, -D * .1, [(H + .35, .12), (H + 1.2, 1.15), (H + 3.1, 1.15), (H + 3.8, .1)], lambda j, i: ('dark', 'plank', 'dark')[j], 9)
    m.box(W * .22, H + .35, -D * .18, W * .26, 2.3, D * .34, 'cream'); m.box(W * .22, H + 2.65, -D * .18, W * .3, .18, D * .4, 'steel')
    for i in range(2):
        m.box(-W * .02 + i * 1.7, H + .35, -D * .3, 1.2, .9, 1., 'steel'); m.box(-W * .02 + i * 1.7, H + 1.25, -D * .3, .9, .08, .8, 'dark')
    m.beam((W * .3, H + 2.6, -D * .2), (W * .3, H + 5.2, -D * .2), .07, 'dark', 3); m.beam((W * .3 - .7, H + 4.7, -D * .2), (W * .3 + .7, H + 4.7, -D * .2), .06, 'dark', 3)


def roof_hip(m, W, D, H, color, rise=2.6, dormer=0):
    e = .7
    a, b = max(.1, W/2 - D * .42), .05
    ring = [(-W/2 - e, H, -D/2 - e), (W/2 + e, H, -D/2 - e), (W/2 + e, H, D/2 + e), (-W/2 - e, H, D/2 + e)]
    p, q = (-a, H + rise, 0), (a, H + rise, 0)
    m.box(0, H - .2, 0, W + 2 * e, .25, D + 2 * e, 'ivory')
    m.quad([ring[3], ring[2], q, p], color, (0, 1, 1)); m.quad([ring[1], ring[0], p, q], color, (0, 1, -1)); m.quad([ring[0], ring[3], p], color, (-1, 1, 0)); m.quad([ring[2], ring[1], q], color, (1, 1, 0))
    for i in range(dormer):
        u = -a * .8 + (1.6 * a) * (i + .5) / dormer
        m.box(u, H + .3, D/2 - 1.1, 1.5, 1.4, 1.8, 'ivory'); m.box(u, H + .5, D/2 - .19, 1., .95, .06, 'glass'); m.box(u, H + 1.7, D/2 - 1.1, 1.8, .18, 2.2, color)
    m.box(W * .3, H + .6, -D * .15, .9, rise + .7, .9, 'brick'); m.box(W * .3, H + rise + 1.3, -D * .15, 1.15, .2, 1.15, 'stone')


def house(W, D, floors, wall, n, roof, seed, style='punch', balcony=(), shut=None, aw=0, fh=3.15, trim='ivory', arch=False, corner=False):
    """1층 가게 + 위층. 정면 +v. style: punch=작은 창, wide=넓은 창, french=발코니 문."""
    def f(m):
        r = random.Random(seed)
        g = 3.9
        H = g + floors * fh
        z = D/2
        m.box(0, -.9, 0, W + .5, 1.05, D + .5, 'stone')
        # 1층: 진열창, 문, 차양
        ns = max(2, round(W / 4.2))
        m.facade((-W/2, .15, z), (1, 0, 0), (0, 0, 1), W, [(0, .45, None), (.45, 2.75, (ns, .8, ('warm', 'glasslt'))), (2.75, g - .15, None)], trim if arch else wall, .35)
        door = r.randrange(ns)
        for i in range(ns):
            u = -W/2 + W * (i + .5) / ns
            if i == door:
                m.box(u, .15, z - .3, 1.2, 2.35, .2, 'teal' if seed % 2 else 'wood'); m.box(u, 1.2, z - .17, .8, 1, .05, 'glasslt')
            elif r.random() < .7:
                for k in range(3):
                    m.box(u - 1 + k, .6, z - .25, .6, r.uniform(.4, .9), .2, r.choice(['red', 'yellow', 'teal', 'pink', 'green']))
            if (i + seed) % 3 != 2:
                awning(m, u, 3.05, z + .02, W / ns * .92, 1.35, AWN[(aw + (i % 2 if W > 14 else 0)) % 6], .5)
        m.box(0, 3.1, z + .06, W * .98, .62, .1, 'navy' if seed % 2 else 'shop')
        m.box(0, g - .15, z + .1, W + .3, .22, .45, trim)
        nw = n
        share = {'punch': .42, 'wide': .72, 'french': .5}[style]
        for k in range(floors):
            y = g + k * fh
            lo = .12 if style == 'french' else .8
            m.facade((-W/2, y, z), (1, 0, 0), (0, 0, 1), W, [(0, lo, None), (lo, 2.5, (nw, share, ('glass', 'glasslt'))), (2.5, fh, None)], wall, .22)
            for i in range(nw):
                u = -W/2 + W * (i + .5) / nw
                w = W / nw * share
                if shut:
                    for s in (-1, 1):
                        m.box(u + s * (w/2 + .3), y + lo, z + .04, .5, 2.5 - lo, .09, shut)
                if style == 'punch':
                    m.box(u, y + lo - .12, z + .08, w + .3, .12, .3, trim)
                    if (i * 3 + k + seed) % 5 == 0:
                        m.box(u, y + lo, z + .28, w, .22, .3, 'terra'); m.box(u, y + lo + .2, z + .28, w * .9, .28, .3, r.choice(['leaf', 'pink', 'red', 'leaf2']))
                if k in balcony and (style != 'punch' or i % 2 == seed % 2):
                    m.box(u, y - .08, z + .55, w + .9, .14, 1.1, trim)
                    rail(m, [(u - w/2 - .42, y + .06, z + .05), (u - w/2 - .42, y + .06, z + 1.05), (u + w/2 + .42, y + .06, z + 1.05), (u + w/2 + .42, y + .06, z + .05)], .95, 'dark', .05)
                    for q in range(4):
                        x = u - w/2 - .2 + (w + .4) * q / 3
                        m.beam((x, y + .06, z + 1.05), (x, y + 1., z + 1.05), .035, 'dark', 3)
                    if r.random() < .4:
                        blob(m, u + .4, y + .06, z + .7, .28, .6, ('leaf3', 'leaf2'), i + k, 5, 3)
            if k and k % 2 == 0:
                m.box(0, y - .1, z + .08, W + .2, .16, .3, trim)
        for s in (-1, 1):                                  # 옆벽
            o = (s * W/2, .15, D/2 * s)
            nd = max(1, round(D / 4.5))
            m.facade(o, (0, 0, -s), (s, 0, 0), D, [(0, g - .15, None)] + [(g - .15 + k * fh + a, g - .15 + k * fh + b, w) for k in range(floors) for a, b, w in ((0, .8, None), (.8, 2.4, (nd, .32, 'glass')), (2.4, fh, None))], wall, .18)
        m.quad([(-W/2, .15, -D/2), (W/2, .15, -D/2), (W/2, H, -D/2), (-W/2, H, -D/2)], wall, (0, 0, -1))
        m.box(0, H - .28, z + .12, W + .5, .3, .5, trim)
        if corner:                                         # 모서리 둥근 탑
            m.tube(W/2, D/2, [(.15, 1.9), (3.7, 1.9), (3.9, 2.1), (4.1, 1.9), (H + 1.8, 1.9), (H + 2., 2.3), (H + 2.2, 2.3)], lambda j, i: trim if j in (1, 2, 4, 5) else ('glass' if j == 3 and i % 4 == 0 else wall), 16)
            m.tube(W/2, D/2, [(H + 2.2, 2.2), (H + 3.4, 1.6), (H + 4.6, .5), (H + 6, .05)], roof if roof not in ('flat', 'garden') else 'slate', 14)
        if roof in ('flat', 'garden'):
            roof_flat(m, W, D, H, r, roof == 'garden')
        else:
            roof_hip(m, W, D, H, roof, 2.2 + W * .06, 2 if seed % 3 == 0 else 0)
    return f


def house_far(W, D, floors, wall, n, roof, seed, fh=3.15, **_):
    def f(m):
        H, z = 3.9 + floors * fh, D/2
        m.box(0, -.9, 0, W, H + .9, D, wall)
        m.box(0, .5, z, W * .9, 2.3, .1, 'warm'); c = AWN[_.get('aw', 0) % 6][0]
        m.quad([(-W * .46, 3.1, z), (W * .46, 3.1, z), (W * .46, 2.5, z + 1.3), (-W * .46, 2.5, z + 1.3)], c, (0, 1, 1))
        for k in range(floors):
            for i in range(n):
                m.box(-W/2 + W * (i + .5) / n, 4.6 + k * fh, z, W / n * .5, 1.6, .1, 'glass')
            if k in _.get('balcony', ()):
                m.box(0, 3.9 + k * fh, z + .5, W * .9, .9, .9, 'steel')
        if roof in ('flat', 'garden'):
            m.box(0, H, 0, W + .5, .8, D + .5, 'ivory'); m.box(W * .22, H + .8, -D * .18, W * .28, 2, D * .36, 'cream')
        else:
            roof_hip(m, W, D, H, roof, 2.2 + W * .06)
        if _.get('corner'):
            m.tube(W/2, D/2, [(.1, 1.9), (H + 2.2, 1.9)], wall, 8); m.tube(W/2, D/2, [(H + 2.2, 2.3), (H + 6, .05)], 'slate', 8)
    return f


HOUSES = {
    'house-a': (dict(W=13., D=10., floors=3, wall='butter', n=4, roof='tile', seed=1, balcony=(0, 1), style='french', shut='green', aw=0)),
    'house-b': (dict(W=9., D=10., floors=4, wall='rose', n=3, roof='tile', seed=2, shut='white', aw=1)),
    'house-c': (dict(W=17., D=11., floors=2, wall='ivory', n=5, roof='garden', seed=3, style='wide', aw=2)),
    'house-d': (dict(W=11., D=11., floors=5, wall='terra', n=4, roof='flat', seed=4, balcony=(1, 2, 3), style='french', aw=3)),
    'house-e': (dict(W=14., D=10., floors=3, wall='mint', n=5, roof='slate', seed=5, shut='ivory', corner=True, aw=4)),
    'house-f': (dict(W=8., D=9., floors=2, wall='sky2', n=2, roof='tile', seed=6, style='french', balcony=(0,), aw=5)),
    'house-g': (dict(W=19., D=12., floors=6, wall='ivory', n=7, roof='garden', seed=7, balcony=(0, 1, 2, 3, 4), style='french', aw=4, trim='sand')),   # 바다 전망 호텔
    'house-h': (dict(W=12., D=10., floors=3, wall='brick', n=4, roof='flat', seed=8, style='wide', aw=1, trim='cream')),
    'house-i': (dict(W=10., D=9., floors=3, wall='cream', n=3, roof='terra', seed=9, shut='teal', balcony=(1,), aw=0)),
    'house-j': (dict(W=15., D=11., floors=4, wall='rose', n=5, roof='flat', seed=10, corner=True, balcony=(0, 2), style='french', aw=2)),
}


def clock_tower(m, lite=False):
    """항구 도시 시계탑 31m"""
    n = 1 if lite else 5
    m.box(0, 0, 0, 9, .8, 9, 'stone'); m.box(0, .8, 0, 7, 4.6, 7, 'sand'); m.box(0, 5.4, 0, 7.8, .5, 7.8, 'ivory')
    m.box(0, 5.9, 0, 5.6, 13, 5.6, 'butter'); m.box(0, 18.9, 0, 6.6, .5, 6.6, 'ivory')
    for s, (x, z) in enumerate(((0, 1), (1, 0), (0, -1), (-1, 0))):
        if not lite:
            m.box(x * 3.5, .8, z * 3.5, 2.2 if z else .1, 3.2, .1 if z else 2.2, 'wood')
            for k in range(3):
                m.box(x * 2.82, 7.4 + k * 3.2, z * 2.82, 1.1 if z else .1, 1.9, .1 if z else 1.1, 'glass')
            for q in (-1, 1):
                m.box(x * 2.85 + (q * 2.6 if z else 0), 5.9, z * 2.85 + (q * 2.6 if x else 0), .5, 13, .5, 'ivory')
        c = (x * 2.95, 21.6, z * 2.95)
        ring = lambda R, d: [(c[0] + x * d + (R * math.cos(a) if z else 0), c[1] + R * math.sin(a), c[2] + z * d + (R * math.cos(a) if x else 0)) for a in (i * 6.283 / 16 for i in range(16))]
        m.quad(ring(2.05, .02), 'dark', (x, 0, z)); m.quad(ring(1.8, .05), 'white', (x, 0, z))
        for a, L, t in ((1.05, 1.45, .13), (2.6, 1.05, .17)):
            m.beam((c[0] + x * .1, c[1], c[2] + z * .1), (c[0] + x * .1 + (L * math.cos(a) if z else 0), c[1] + L * math.sin(a), c[2] + z * .1 + (L * math.cos(a) if x else 0)), t, 'dark', 3)
    m.box(0, 19.4, 0, 5.9, 4.6, 5.9, 'sand'); m.box(0, 24, 0, 6.8, .5, 6.8, 'ivory')
    for u in (-2.2, 2.2):
        for v in (-2.2, 2.2):
            m.box(u, 24.5, v, .8, 2.8, .8, 'ivory')
    m.tube(0, 0, [(24.6, .3), (25, 1.1), (26, .8), (26.7, .2)], 'yellow', 10)
    m.box(0, 27.3, 0, 5.8, .4, 5.8, 'ivory'); tier(m, [(27.7, -2.7, 2.7, -2.7, 2.7), (29.4, -1.5, 1.5, -1.5, 1.5), (33.4, -.08, .08, -.08, .08)], ['tile', 'tile'])


def fountain(m):
    m.tube(0, 0, [(0, 4.6), (.75, 4.6), (.75, 4.1), (.5, 4.1)], lambda j, i: ('stone', 'ivory', 'stone')[j], 18, False); m.tube(0, 0, [(.55, 4.1), (.56, .1)], 'glasslt', 18)
    m.tube(0, 0, [(.5, .7), (1.8, .4), (2, 2.1), (2.25, 2.1), (2.1, .4), (3.2, .25), (3.4, .9), (3.55, .9), (3.5, .1)], 'ivory', 12)
    for i in range(8):
        a = i * .785; m.beam((.8 * math.cos(a), 3.5, .8 * math.sin(a)), (2.4 * math.cos(a), .7, 2.4 * math.sin(a)), .06, 'white', 3)


def car(m, c='red', kind=0):
    m.loft([[(s * w, h, z) for s, w, h in ((-1, .82, .28), (-1, .88, .62), (-1, .8, .88), (1, .8, .88), (1, .88, .62), (1, .82, .28))] for z in (-2.05, 2.05)], c, False, caps=(c, c))
    back = -1.9 if kind else -1.3
    tier(m, [(.88, -.78, .78, back, 1.05), (1.38, -.64, .64, back + .25, .3), (1.46, -.62, .62, back + .3, .25)], ['glass', c])
    for u in (-.78, .78):
        for v in (-1.3, 1.35):
            m.wheel(u, .32, v, .32, .22, 9, 1 if u > 0 else -1)
    for u in (-.6, .6):
        m.box(u, .56, 2.06, .34, .16, .04, 'lamp'); m.box(u, .56, -2.07, .34, .16, .04, 'red')


def van(m):
    m.box(0, .35, -.3, 1.9, 1.9, 4.4, 'cream', bevel=.12); m.box(0, .35, 2.2, 1.85, .95, .9, 'teal', bevel=.1)
    m.quad([(-.85, 1.3, 2.45), (.85, 1.3, 2.45), (.8, 2.1, 1.93), (-.8, 2.1, 1.93)], 'glass', (0, 1, 2))
    for s in (-1, 1):
        m.box(s * .96, .95, -.6, .02, .5, 3, 'teal'); m.box(s * .955, 1.35, 1.35, .02, .6, .8, 'glass')
        for v in (-1.6, 1.7):
            m.wheel(s * .85, .36, v, .36, .24, 9, s)


def kiosk(m, k=0):
    """과일·꽃 노점"""
    r = random.Random(k)
    for u in (-1.7, 1.7):
        for v in (-1, 1):
            m.beam((u, 0, v), (u, 2.5, v), .08, 'white')
    m.box(0, 0, .3, 3.4, .85, 1.5, 'plank')
    for i in range(6):
        u = -1.4 + i * .56
        for j in range(2):
            m.box(u, .85, -.1 + j * .55, .48, .2, .48, 'wood'); m.box(u, 1.02, -.1 + j * .55, .4, .16, .4, ['red', 'orange', 'leaf2', 'yellow', 'pink', 'violet'][(i + j + k) % 6])
    awning(m, 0, 2.95, -1.2, 4., 2.9, AWN[k % 6], .5); person(m, -.6, 0, -.9, r); person(m, 1.1, 0, 1.6, r)


def tree(m, H=6.5, seed=1, lite=False):
    r = random.Random(seed)
    m.tube(0, 0, [(0, .22), (H * .55, .13)], 'trunk', 5 if lite else 7)
    if lite:
        m.tube(0, 0, [(H * .35, H * .2), (H * .62, H * .32), (H, H * .1)], 'leaf', 6, False); return
    m.box(0, 0, 0, 1.7, .08, 1.7, 'dark')
    for i in range(6):
        a = i * 1.047
        q = H * r.uniform(.19, .25)
        blob(m, H * .15 * math.cos(a), H * r.uniform(.36, .5), H * .15 * math.sin(a), q, q * 1.7, ('leaf3', 'leaf' if i % 2 else 'leaf2'), seed * 9 + i, 7, 4)
    blob(m, 0, H * .6, 0, H * .23, H * .4, ('leaf', 'leaf2'), seed, 8, 4)


def cypress(m):
    m.tube(0, 0, [(0, .15), (.6, .15)], 'trunk', 5); m.tube(0, 0, [(.5, .4), (1.6, .95), (4, .85), (6.6, .45), (8.2, .05)], lambda j, i: ('leaf3', 'forest3', 'leaf3', 'forest3')[j], 8, False)


def wheel_ride(m, lite=False):
    """바닷가 관람차 34m. 정면 +v."""
    H, R, n = 18.5, 15., 16
    for s in (-1.6, 1.6):
        for u in (-8, 8):
            m.beam((u, 0, s * 2), (0, H, s), .7, 'white')
        ring = [(R * math.cos(i * 6.283 / n), H + R * math.sin(i * 6.283 / n), s) for i in range(n + 1)]
        for a, b in zip(ring, ring[1:]):
            m.beam(a, b, .3, 'white', 3 if lite else 4)
        for i in range(0, n, 2 if lite else 1):
            m.beam((0, H, s), ring[i], .13, 'teal', 3)
    m.beam((0, H, -2.4), (0, H, 2.4), 1.6, 'orange', 8)
    for i in range(n):
        a = i * 6.283 / n
        u, h = (R + .3) * math.cos(a), H + (R + .3) * math.sin(a)
        c = ['red', 'yellow', 'teal', 'orange'][i % 4]
        m.beam((u, h, -1.7), (u, h, 1.7), .18, 'steel', 3)
        if lite:
            m.box(u, h - 2.2, 0, 1.9, 1.9, 1.9, c)
        else:
            m.box(u, h - 2.5, 0, 1.9, .8, 1.9, c); m.box(u, h - 1.7, 0, 1.75, .8, 1.75, 'glasslt'); m.box(u, h - .9, 0, 2., .3, 2., c)
    m.box(0, 0, 0, 20, .5, 7, 'stone'); m.box(0, .5, 2.6, 6, 1.6, 1.4, 'teal')


def bunting(m, W=9.):
    """가게 앞 깃발 줄"""
    for u in (-W/2, W/2):
        m.beam((u, 0, 0), (u, 4.3, 0), .09, 'white', 4)
    n = 12
    p = [(-W/2 + W * i / n, 4.2 - 1. * (1 - (2 * i / n - 1) ** 2), 0) for i in range(n + 1)]
    for i, (a, b) in enumerate(zip(p, p[1:])):
        c = ['red', 'yellow', 'teal', 'white', 'orange'][i % 5]
        t = [a, b, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - .6, .05)]
        m.quad(t, c, (0, 0, 1)); m.quad(t, c, (0, 0, -1))


TOWN = {k: house(**v) for k, v in HOUSES.items()}
TOWN.update({k + '-far': house_far(**v) for k, v in HOUSES.items()})
TOWN.update({'clock-tower': clock_tower, 'clock-tower-far': lambda m: clock_tower(m, True), 'fountain': fountain, 'car-a': car, 'car-b': lambda m: car(m, 'sky2', 1), 'car-c': lambda m: car(m, 'yellow'), 'van': van,
    'kiosk-a': kiosk, 'kiosk-b': lambda m: kiosk(m, 3), 'tree-a': tree, 'tree-b': lambda m: tree(m, 5.2, 4), 'tree-a-far': lambda m: tree(m, 6.5, 1, True), 'tree-b-far': lambda m: tree(m, 5.2, 4, True), 'cypress': cypress,
    'wheel-ride': wheel_ride, 'wheel-ride-far': lambda m: wheel_ride(m, True), 'bunting': bunting})
