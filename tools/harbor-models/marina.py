"""요트 정박장: 잔교, 요트, 야자수, 카페, 산책로 가구."""
import math, random
from parts import *


def motor_yacht(m, L=19., B=5.2, stripe='navy', fly=True, seed=1, body='hull'):
    d = hull(m, L, B, 2.1, color=body, stripe=stripe, sheer=.28, n=10)
    k = L / 19
    w = B * .39
    tier(m, [(d, -w, w, -5.6 * k, 4.6 * k), (d + .75, -w, w, -5.6 * k, 4.2 * k), (d + 1.75, -w * .93, w * .93, -5.5 * k, 2.7 * k), (d + 2.05, -w * .93, w * .93, -5.6 * k, 2.5 * k)], ['hull', 'glass', 'hull'])
    m.box(0, d + 2.05, -2.2 * k, w * 2.25, .14, 9.6 * k, 'hull')
    top = d + 2.19
    if fly:
        tier(m, [(top, -w * .82, w * .82, -4.4 * k, 1.5 * k), (top + .5, -w * .82, w * .82, -4.4 * k, 1.2 * k), (top + 1.25, -w * .72, w * .72, -3.9 * k, .1)], ['hull', 'glass'], cap='hull')
        m.box(0, top + 2.05, -2.6 * k, w * 1.7, .12, 4.4 * k, 'hull')
        for s in (-1, 1):
            m.beam((s * w * .74, top + .2, -4.3 * k), (s * w * .7, top + 2.1, -3.7 * k), .11, 'hull')
            m.beam((s * w * .74, top + 1.2, -.9 * k), (s * w * .7, top + 2.1, -1.2 * k), .09, 'hull')
        top += 2.17
    m.beam((0, top, -3 * k), (0, top + 1.5, -3.4 * k), .12, 'white')
    m.tube(0, -2.6 * k, [(top, .3), (top + .3, .42), (top + .62, .3)], 'hull', 8)
    m.box(0, top + .85, -3.2 * k, 1.5, .1, .22, 'white')
    for s in (-1, 1):                                        # 뱃전 난간과 방현재
        pts = [(s * B * .47, d + .32, -1. * k), (s * B * .47, d + .42, 2.4 * k), (s * B * .40, d + .56, 5.2 * k), (s * B * .24, d + .72, 7.6 * k), (0, d + .85, 9.3 * k)]
        rail(m, pts, .75, 'white', .045)
        for z in (-6, -1, 3.6):
            m.tube(s * (B/2 + .1), z * k, [(.45, .1), (.65, .17), (1.25, .17), (1.45, .1)], 'navy', 6)
    m.box(0, .22, -L/2 - .55, B * .8, .18, 1.2, 'deck')
    m.box(0, d, -7.6 * k, B * .55, .45, .8, 'cream')
    m.box(0, d + .45, -7.9 * k, B * .55, .4, .2, 'cream')


def sailboat(m, L=13., stripe='teal', sails=False):
    d = hull(m, L, 3.7, 1.25, stripe=stripe, sheer=.22, full=.36, n=9, wall=.12, stern=.62)
    tier(m, [(d, -1.05, 1.05, -2.4, 2.8), (d + .35, -1.05, 1.05, -2.4, 2.6), (d + .62, -.85, .85, -2.3, 1.7)], ['glass', 'hull'], cap='hull')
    H = L * 1.22
    m.tube(0, .9, [(d, .11), (d + H, .06)], 'white', 6)
    m.beam((0, d + 1.55, .9), (0, d + 1.45, -4.6), .13, 'white')
    m.loft([[(q * math.cos(a), d + 1.72 + q * math.sin(a), z) for a in [i * 6.283 / 6 for i in range(6)]] for z, q in ((.6, .2), (-1.5, .24), (-4.4, .12))], 'navy' if stripe != 'navy' else 'teal', True, caps=('navy', 'navy'))
    for h in (.45, .72):
        m.beam((-1.05, d + H * h, .9), (1.05, d + H * h, .9), .05, 'white', 3)
    for p in ((0, d + .3, L/2 - .3), (0, d + .1, -L/2 + .2), (-1.7, d, .7), (1.7, d, .7)):
        m.beam(p, (0, d + H - .1, .9), .025, 'steel', 3)
    m.beam((-1.1, d + .75, -3.9), (1.1, d + .75, -3.9), .05, 'white', 3)
    for s in (-1, 1):
        rail(m, [(s * 1.5, d, -4.9), (s * 1.75, d, -1), (s * 1.55, d, 2.4), (s * .6, d + .12, 5.4)], .6, 'white', .035, mid=False)
    if sails:
        a, b, c = (0, d + H - .4, .75), (0, d + 1.9, .7), (.9, d + 1.8, -4.4)
        m.quad([a, b, c], 'white', (1, 0, 0)); m.quad([a, b, c], 'cream', (-1, 0, 0))
        a, b, c = (0, d + H * .92, 1.05), (.5, d + .9, 1.4), (0, d + .7, L/2 - .4)
        m.quad([a, b, c], 'white', (1, 0, 0)); m.quad([a, b, c], 'cream', (-1, 0, 0))


def catamaran(m):
    for s in (-1, 1):
        rings = []
        for t in (0, .2, .5, .8, 1):
            w = .75 * (1 if t < .6 else math.sqrt(max(.01, 1 - ((t - .6) / .4) ** 2)))
            z = -6.5 + 13 * t
            rings.append([(s * 2.6 + a * w, h, z - .5 * r * t) for a, h, r in ((-1, 1.7, 0), (-.85, .4, .5), (-.4, -.5, 1), (.4, -.5, 1), (.85, .4, .5), (1, 1.7, 0))])
        m.loft(rings, lambda j, i: ['hull', 'teal', 'boot', 'teal', 'hull', 'hull'][i], True, caps=('hull', 'hull'))
    m.box(0, 1.25, -1.2, 5.2, .5, 8.6, 'hull')
    tier(m, [(1.75, -2.5, 2.5, -4.5, 2.4), (2.3, -2.5, 2.5, -4.5, 2.1), (3.1, -2.2, 2.2, -4.3, .9)], ['hull', 'glass'], cap='hull')
    m.box(0, 3.1, -2.3, 5.1, .14, 6.2, 'hull')
    m.tube(0, .8, [(3.1, .13), (18.5, .07)], 'white', 6)
    m.beam((0, 4.6, .8), (0, 4.5, -5.2), .14, 'white')
    m.beam((0, 4.85, .5), (0, 4.8, -5), .42, 'navy', 6)
    for p in ((-3, 1.8, .4), (3, 1.8, .4), (0, 1.9, 6.2)):
        m.beam(p, (0, 18.3, .8), .025, 'steel', 3)
    m.quad([(-1.9, 1.62, 3), (1.9, 1.62, 3), (1.9, 1.62, 5.6), (-1.9, 1.62, 5.6)], 'steel', (0, 1, 0))
    m.beam((-2.6, 1.7, 5.8), (2.6, 1.7, 5.8), .16, 'white')


def speedboat(m):
    d = hull(m, 7.2, 2.4, .95, stripe='red', sheer=.2, n=7, wall=.2)
    tier(m, [(d, -.85, .85, -.6, 1.6), (d + .32, -.85, .85, -.6, 1.3)], ['hull'])
    m.quad([(-.85, d + .3, 1.1), (.85, d + .3, 1.1), (.7, d + .95, .5), (-.7, d + .95, .5)], 'glasslt', (0, .5, 1))
    m.quad([(-.85, d + .3, 1.09), (.85, d + .3, 1.09), (.7, d + .95, .49), (-.7, d + .95, .49)], 'glasslt', (0, -.5, -1))
    m.box(0, d, -1.6, 1.6, .5, .6, 'terra'); m.box(0, d + .5, -1.85, 1.6, .35, .15, 'terra')
    m.box(0, .3, -3.85, .5, 1.2, .5, 'dark')


def jetty(m, L=30., W=3.2, fingers=True):
    """나무 잔교: v=0 이 물가 쪽 끝, -v 로 바다 위. 옆 발판이 배 자리마다 있다."""
    n = round(L / 1.5)
    for i in range(n):
        m.box(0, .02, -L * (i + .5) / n, W, .14, L / n - .06, 'deck' if i % 3 else 'plank')
    for s in (-1, 1):
        m.box(s * (W/2 - .1), -.28, -L/2, .2, .3, L, 'pile')
        for i in range(5):
            z = -1.2 - (L - 2.4) * i / 4
            m.tube(s * (W/2 + .12), z, [(-1.3, .17), (.95, .17), (1.12, .05)], lambda j, i: 'pile' if j == 0 else 'white', 7)
    if fingers:
        for s in (-1, 1):
            for i in range(3):
                z = -4 - (L - 5) * i / 2
                m.box(s * (W/2 + 4.3), .0, z, 8.6, .13, 1.1, 'plank')
                m.box(s * (W/2 + 4.3), -.25, z, 8.6, .25, .8, 'pile')
                m.tube(s * (W/2 + 8.5), z, [(-1.3, .15), (.9, .15), (1.05, .05)], lambda j, i: 'pile' if j == 0 else 'white', 6)
    for i in range(4):                                        # 전기·물 기둥
        z = -3 - (L - 6) * i / 3
        for s in (-1, 1):
            m.box(s * (W/2 - .35), .16, z, .28, .95, .28, 'white')
            m.box(s * (W/2 - .35), 1.11, z, .32, .14, .32, 'teal')


def cafe(m, W=15., D=9., wall='cream', roof='tile', aw=('red', 'white'), seed=3):
    r = random.Random(seed)
    f = D/2
    m.box(0, 0, 0, W + .6, .3, D + .6, 'stone')
    m.facade((-W/2, .3, f), (1, 0, 0), (0, 0, 1), W, [(0, .5, None), (.5, 3.1, (5, .74, ('warm', 'glasslt'))), (3.1, 3.9, None)], wall, .22)
    for s in (-1, 1):
        o = (s * W/2, .3, -s * f) if s > 0 else (s * W/2, .3, f * -1)
        m.facade((s * W/2, .3, f if s > 0 else -f), (0, 0, -s), (s, 0, 0), D, [(0, 1.1, None), (1.1, 2.9, (3, .5, ('glass', 'glasslt'))), (2.9, 3.9, None)], wall, .2)
    m.quad([(-W/2, .3, -f), (W/2, .3, -f), (W/2, 4.2, -f), (-W/2, 4.2, -f)], wall, (0, 0, -1))
    # 기와 지붕: 완만한 우진각
    e = .9
    base = [(-W/2 - e, 4.1, -f - e), (W/2 + e, 4.1, -f - e), (W/2 + e, 4.1, f + e), (-W/2 - e, 4.1, f + e)]
    a, b = (-W/2 + 3.4, 6.6, 0), (W/2 - 3.4, 6.6, 0)
    m.quad([base[3], base[2], b, a], roof, (0, 1, 1)); m.quad([base[1], base[0], a, b], roof, (0, 1, -1))
    m.quad([base[0], base[3], a], roof, (-1, 1, 0)); m.quad([base[2], base[1], b], roof, (1, 1, 0))
    m.box(0, 3.95, 0, W + 2 * e, .16, D + 2 * e, 'ivory')
    for k in range(1, 12):                                    # 기왓골
        x = -W/2 - e + (W + 2 * e) * k / 12
        t = min(1, (min(x + W/2 + e, W/2 + e - x)) / (3.4 + e))
        m.beam((x, 4.14, f + e - .05), (x, 4.12 + 2.5 * t, (f + e) * (1 - t) + .02), .13, 'terra', 3)
    awning(m, 0, 3.75, f + .02, W * .94, 2.3, aw, .75)
    m.box(-W/2 + 2.6, 5.2, -1.6, .9, 2.1, .9, 'brick'); m.box(-W/2 + 2.6, 7.3, -1.6, 1.15, .18, 1.15, 'stone')
    m.box(0, 4.35, f + .75, 5.2, .95, .16, 'navy'); m.box(0, 4.45, f + .85, 4.7, .75, .06, 'cream')
    for x in (-W/2 + .9, W/2 - .9):
        m.box(x, .3, f + 1.6, .8, .6, .8, 'terra'); blob(m, x, .85, f + 1.6, .62, 1.1, ('leaf3', 'leaf'), int(x * 9))


def cafe_far(m):
    W, D, f = 15., 9., 4.5
    m.box(0, 0, 0, W, 4.1, D, 'cream')
    m.quad([(-W * .45, .8, f + .05), (W * .45, .8, f + .05), (W * .45, 3.1, f + .05), (-W * .45, 3.1, f + .05)], 'shop', (0, 0, 1))
    tier(m, [(4.1, -W/2 - .9, W/2 + .9, -f - .9, f + .9), (6.6, -W/2 + 3.4, W/2 - 3.4, -.05, .05)], ['tile'])
    m.quad([(-W * .47, 3.75, f), (W * .47, 3.75, f), (W * .47, 3., f + 2.3), (-W * .47, 3., f + 2.3)], 'red', (0, 1, 1))


def tables(m, seed=5):
    """파라솔 세 개와 탁자·의자·손님"""
    r = random.Random(seed)
    for i, u in enumerate((-4.2, 0, 4.2)):
        v = .7 * (-1) ** i
        parasol(m, u, 0, v, 1.75, (['red', 'white'], ['teal', 'white'], ['yellow', 'white'])[(i + seed) % 3])
        m.tube(u, v, [(.0, .3), (.05, .06), (.7, .06), (.72, .55), (.77, .55)], 'white', 8)
        for a in range(4):
            q = a * 1.571 + .5
            x, z = u + 1.05 * math.cos(q), v + 1.05 * math.sin(q)
            m.box(x, .0, z, .42, .45, .42, 'plank', turn=-q); m.box(x + .2 * math.cos(q), .45, z + .2 * math.sin(q), .07, .45, .42, 'plank', turn=-q)
            if r.random() < .55:
                person(m, x, .45, z, r, True)


def lamp(m, H=5.4):
    m.tube(0, 0, [(0, .22), (.35, .2), (.5, .09), (H, .06)], 'dark', 7)
    for s in (-1, 1):
        m.beam((0, H - .3, 0), (s * .75, H + .1, 0), .06, 'dark', 4)
        m.tube(s * .75, 0, [(H - .45, .08), (H - .35, .2), (H - .1, .24), (H + .1, .1)], 'lamp', 7)
    m.box(0, H * .55, .32, .06, 1.5, .62, 'teal')


def planter(m, seed=1, L=5.):
    r = random.Random(seed)
    m.box(0, 0, 0, L, .45, 1.3, 'stone', bevel=.05)
    for i in range(8):
        u = -L/2 + .45 + (L - .9) * i / 7
        blob(m, u, .4, r.uniform(-.2, .2), r.uniform(.36, .5), r.uniform(.35, .75), ('leaf3', 'leaf' if i % 2 else 'leaf2'), i + seed * 9, 6, 3)
    for i in range(16):
        u, v = r.uniform(-L/2 + .3, L/2 - .3), r.uniform(-.45, .5)
        m.tube(u, v, [(.8, .02), (.95, .13), (1.02, .02)], ['pink', 'yellow', 'white', 'red'][(i + seed) % 4], 5)


def bench(m):
    for k in range(3):
        m.box(0, .42, -.15 + .17 * k, 1.9, .06, .13, 'plank'); m.box(0, .6 + .15 * k, -.32, 1.9, .1, .05, 'plank')
    for s in (-.8, .8):
        m.box(s, 0, -.05, .1, .45, .5, 'dark'); m.box(s, .42, -.36, .08, .6, .06, 'dark')


def walkers(m, seed=1, n=7, w=7.):
    r = random.Random(seed)
    for i in range(n):
        person(m, -w/2 + w * (i + r.random() * .8) / n, 0, r.uniform(-1, 1), r)


def clubhouse(m):
    """정박장 사무실: 둥근 전망층과 돛 모양 차양"""
    m.box(0, 0, 0, 20.6, .35, 11.6, 'stone')
    m.facade((-10, .35, 5.5), (1, 0, 0), (0, 0, 1), 20, [(0, .4, None), (.4, 3.2, (8, .86, ('glass', 'glasslt'))), (3.2, 3.9, None)], 'white', .3)
    for s in (-1, 1):
        m.facade((s * 10, .35, 5.5 * s), (0, 0, -s), (s, 0, 0), 11, [(0, .9, None), (.9, 3.1, (4, .7, ('glass', 'glasslt'))), (3.1, 3.9, None)], 'white', .3)
    m.quad([(-10, .35, -5.5), (10, .35, -5.5), (10, 4.25, -5.5), (-10, 4.25, -5.5)], 'white', (0, 0, -1))
    m.box(0, 4.25, 0, 21.4, .3, 12.4, 'white')
    m.tube(-3.5, 0, [(4.55, 4.2), (5.2, 4.2), (7.2, 4.2), (7.5, 4.2)], lambda j, i: ('white', 'glasslt' if i % 3 else 'white', 'white')[j], 18, smooth=False)
    m.tube(-3.5, 0, [(7.5, 5.1), (7.8, 5.1), (8.3, .4)], 'teal', 18)
    m.beam((-3.5, 8.3, 0), (-3.5, 14, 0), .12, 'white')
    m.quad([(-3.4, 13.8, 0), (-3.4, 12.6, 0), (-1.2, 13.2, .3)], 'red', (0, 0, 1)); m.quad([(-3.4, 13.8, 0), (-3.4, 12.6, 0), (-1.2, 13.2, .3)], 'red', (0, 0, -1))
    rail(m, [(1.2, 4.55, 5.8), (5.6, 4.55, 5.8), (10.2, 4.55, 5.8), (10.2, 4.55, 0), (10.2, 4.55, -5.8)], 1., 'white', .06)
    for u in (3.5, 7.5):
        parasol(m, u, 4.55, 1.5, 1.6, ['teal', 'white'])
        m.box(u, 4.55, 1.5, 1., .7, 1., 'plank')
    awning(m, 0, 3.7, 5.52, 7, 2.6, ('teal', 'white'), .5)


MARINA = {
    'yacht-a': lambda m: motor_yacht(m),
    'yacht-b': lambda m: motor_yacht(m, 15., 4.5, 'teal', False),
    'yacht-c': lambda m: motor_yacht(m, 23., 6., 'dark', True),
    'sail-a': lambda m: sailboat(m), 'sail-b': lambda m: sailboat(m, 11., 'navy'), 'sail-up': lambda m: sailboat(m, 13., 'red', True),
    'cat': catamaran, 'speed': speedboat, 'jetty': jetty,
    'palm-a': lambda m: palm(m, 8.2, .9, 3), 'palm-b': lambda m: palm(m, 6.4, -.6, 8, 12), 'palm-c': lambda m: palm(m, 9.6, 1.5, 14, 14),
    'cafe-a': cafe, 'cafe-b': lambda m: cafe(m, 12.5, 8., 'rose', 'slate', ('teal', 'white'), 7), 'clubhouse': clubhouse,
    'tables': tables, 'tables-b': lambda m: tables(m, 12), 'lamp': lamp, 'planter-a': planter, 'planter-b': lambda m: planter(m, 2), 'bench': bench,
    'walkers-a': walkers, 'walkers-b': lambda m: walkers(m, 5),
}


def boat_far(L, B, H, color, mast):
    def f(m):
        m.loft([[(-B/2 * w, h, z), (B/2 * w, h, z), (B/2 * w * .8, -.4, z * .96), (-B/2 * w * .8, -.4, z * .96)] for z, w, h in ((-L/2, .85, H), (L * .12, 1, H * 1.05), (L * .5, .06, H * 1.28))], lambda j, i: ('deck', 'hull', 'boot', 'hull')[i], False, caps=('hull', False))
        if mast:
            m.beam((0, H, .8), (0, H + L * 1.2, .8), .1, 'white', 3); m.box(0, H + 1.3, -1.8, .3, .4, 4.6, 'navy'); m.box(0, H, 0, 1.9, .5, 4, 'hull')
        else:
            tier(m, [(H - .2, -B * .38, B * .38, -L * .29, L * .24), (H + .5, -B * .38, B * .38, -L * .29, L * .22), (H + 1.6, -B * .35, B * .35, -L * .29, L * .14), (H + 1.9, -B * .35, B * .35, -L * .29, L * .13)], ['hull', 'glass', 'hull'])
            m.box(0, H + 1.9, -L * .12, B * .6, 1.3, L * .26, color)
    return f


def palm_far(H, lean):
    def f(m):
        m.loft([[(lean * t * t + q * math.cos(a), H * t, q * math.sin(a)) for a in (0, 2.09, 4.19)] for t, q in ((0, .3), (.55, .2), (1, .14))], 'trunk', True)
        for i in range(8):
            a = i * .785 + .2
            rib = [(lean + R * math.cos(a), H + h, R * math.sin(a)) for R, h in ((0, .3), (1.6, .75 if i % 2 else 1.3), (2.9, -.7 if i % 2 else .2))]
            leafy(m, rib, lambda t: (.3, .65, 0)[round(t * 2)], ['leaf2', 'leaf'])
    return f


def far_simple(kind):
    def f(m):
        if kind == 'jetty':
            m.box(0, .02, -15, 3.2, .14, 30, 'deck')
            for s in (-1, 1):
                m.box(s * 1.65, -1.2, -15, .2, 1.3, 30, 'pile')
                for z in (-4, -16.5, -29):
                    m.box(s * 5.9, 0, z, 8.6, .13, 1.1, 'plank')
        elif kind == 'tables':
            for i, u in enumerate((-4.2, 0, 4.2)):
                m.tube(u, .7 * (-1) ** i, [(2.1, 1.75), (2.7, .05)], ('red', 'teal', 'yellow')[i], 6, False); m.beam((u, 0, .7 * (-1) ** i), (u, 2.5, .7 * (-1) ** i), .08, 'white', 3)
        elif kind == 'planter':
            m.box(0, 0, 0, 5, .45, 1.3, 'stone'); m.box(0, .45, 0, 4.6, .45, .9, 'leaf')
        elif kind == 'lamp':
            m.beam((0, 0, 0), (0, 5.4, 0), .13, 'dark', 3); m.box(0, 5, 0, 1.8, .4, .35, 'lamp')
        elif kind == 'walkers':
            r = random.Random(1)
            for i in range(7):
                m.box(-3.3 + i, 0, r.uniform(-1, 1), .36, 1.6, .26, ['red', 'white', 'blue', 'yellow'][i % 4])
        elif kind == 'clubhouse':
            m.box(0, 0, 0, 20.6, 4.5, 11.6, 'white'); m.quad([(-9.6, .8, 5.85), (9.6, .8, 5.85), (9.6, 3.5, 5.85), (-9.6, 3.5, 5.85)], 'glass', (0, 0, 1))
            m.tube(-3.5, 0, [(4.5, 4.2), (5.2, 4.2), (7.2, 4.2)], lambda j, i: ('white', 'glasslt')[j], 10); m.tube(-3.5, 0, [(7.2, 5.1), (8.3, .4)], 'teal', 10)
    return f


MARINA.update({'yacht-a-far': boat_far(19, 5.2, 2.1, 'hull', False), 'yacht-b-far': boat_far(15, 4.5, 2.1, 'hull', False), 'yacht-c-far': boat_far(23, 6, 2.1, 'hull', False),
    'sail-a-far': boat_far(13, 3.7, 1.25, 'hull', True), 'sail-b-far': boat_far(11, 3.7, 1.25, 'hull', True), 'cat-far': boat_far(13, 6.4, 1.8, 'hull', True), 'speed-far': boat_far(7.2, 2.4, .95, 'hull', False),
    'palm-a-far': palm_far(8.2, .9), 'palm-b-far': palm_far(6.4, -.6), 'palm-c-far': palm_far(9.6, 1.5), 'cafe-a-far': cafe_far,
    **{k + '-far': far_simple(k) for k in ('jetty', 'tables', 'planter', 'lamp', 'walkers', 'clubhouse')}})
