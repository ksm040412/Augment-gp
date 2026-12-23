"""하버 링 모델이 함께 쓰는 부품. 좌표 (u 옆, h 높이, v 앞) 미터. 배는 뱃머리가 +v, 건물은 정면이 +v 다."""
import math, random

COLORS = dict(
    hull=0xf4f6f4, navy=0x1d3552, teal=0x2f8f95, red=0xc4473a, rust=0x9a4638, boot=0x8f3630, wood=0xa9794f, deck=0xc79f6c, plank=0xb58c5f, pile=0x6d5642,
    crane=0xe8772e, cranedk=0xb9541c, cream=0xefe3c8, sand=0xe3cfa2, terra=0xcd7049, rose=0xd99a86, butter=0xefcf86, mint=0xa9cbb5, sky2=0xa8c6d6, ivory=0xf3ecdc,
    brick=0xb06a4e, tile=0xb9583d, slate=0x55636b, glass=0x3f7288, glasslt=0x9fcbd9, shop=0x33505c, warm=0xf0c987, leaf=0x4f8a3c, leaf2=0x78a844, leaf3=0x3b6d35, trunk=0x8d7253,
    skin=0xd9a27c, rock=0x8e8a80, rock2=0xa8a294, tetra=0xb5b6af, stone=0xc9c3b3, conc=0xb7b8b1, asphalt=0x565c60, line=0xeef0ea, steel=0x7c8d95, dark=0x2a3a43,
    yellow=0xf0bb41, orange=0xe0762f, green=0x3f8f6a, blue=0x2f6ea5, violet=0x75609a, pink=0xe58fa0, lamp=0xfff0c4, forest=0x4c7a45, forest2=0x5f8d4c, forest3=0x3f6b48, haze=0x9db7bd)
BOX = ['red', 'blue', 'orange', 'teal', 'green', 'yellow', 'rust', 'sky2', 'navy', 'grey', 'terra', 'cream']


def tier(m, levels, colors, smooth=False, cap=None):
    """네모 고리를 쌓은 덩어리. levels=[(h,u0,u1,v0,v1)], colors=띠마다 색."""
    rings = [[(a, h, c), (b, h, c), (b, h, d), (a, h, d)] for h, a, b, c, d in levels]
    m.loft(rings, lambda j, i: colors[j], smooth, caps=(False, cap or colors[-1]))


def hull(m, L, B, H, color='hull', stripe='navy', boot='boot', deck='deck', sheer=.3, rake=.12, full=.5, low=-.5, n=9, wall=.35, stern=.86):
    """뱃머리가 +v 인 선체와 갑판. 갑판 높이를 돌려준다."""
    rings, tops = [], []
    for j in range(n):
        t = j / (n - 1)
        k = max(0, (t - full) / (1 - full))
        half = B/2 * (stern + (1 - stern) * min(1, t / .25)) * math.sqrt(max(0, 1 - k ** 2.3)) + .04
        top = H * (1 + sheer * t * t)
        z = lambda r: -L/2 + L * t - L * rake * r * k ** 1.6
        prof = [(half, top, 0), (half * (1 - .05 * k), top * .72, .28), (half * (.97 - .22 * k), top * .5, .5), (half * (.93 - .4 * k), .12, .82), (half * (.72 - .4 * k), low, 1)]
        rings.append([(-a, h, z(r)) for a, h, r in prof] + [(a, h, z(r)) for a, h, r in reversed(prof)])
        tops.append((half, top, z(0)))
    band = [color, stripe, color, boot, boot, boot, color, stripe, color]
    m.loft(rings, lambda j, i: band[i], True, closed=False, out=(0, -1, 0))
    a = rings[0]
    m.quad([a[0], a[4], a[5], a[9]], color, (0, 0, -1))
    d = H - wall
    for (h0, t0, z0), (h1, t1, z1) in zip(tops, tops[1:]):
        y0, y1 = t0 - wall, t1 - wall
        m.quad([(-h0 * .96, y0, z0), (h0 * .96, y0, z0), (h1 * .96, y1, z1), (-h1 * .96, y1, z1)], deck, (0, 1, 0))
        for s in (-1, 1):
            m.quad([(s * h0 * .96, y0, z0), (s * h0, t0, z0), (s * h1, t1, z1), (s * h1 * .96, y1, z1)], color, (-s, .2, 0))
    m.quad([(-tops[0][0], tops[0][1], -L/2), (tops[0][0], tops[0][1], -L/2), (tops[0][0], d, -L/2 + .02), (-tops[0][0], d, -L/2 + .02)], color, (0, 0, 1))
    return d


def rail(m, pts, h=1., color='white', t=.05, posts=True, mid=True):
    for a, b in zip(pts, pts[1:]):
        m.beam((a[0], a[1] + h, a[2]), (b[0], b[1] + h, b[2]), t, color)
        if mid:
            m.beam((a[0], a[1] + h * .55, a[2]), (b[0], b[1] + h * .55, b[2]), t * .7, color, 3)
    if posts:
        for p in pts:
            m.beam(p, (p[0], p[1] + h, p[2]), t, color, 3)


def person(m, u, h, v, r, sit=False):
    c = r.choice(['red', 'white', 'blue', 'yellow', 'teal', 'cream', 'navy', 'orange', 'pink', 'green'])
    H = r.uniform(.5, .62) if sit else r.uniform(.62, .72)
    if not sit:
        m.box(u, h, v, .26, .78, .2, r.choice(['navy', 'dark', 'steel', 'cream']))
        h += .78
    m.box(u, h, v, .4, H, .26, c)
    m.tube(u, v, [(h + H + .03, .09), (h + H + .16, .13), (h + H + .29, .07)], r.choice(['skin', 'skin', 'trunk']), 5)
    if r.random() < .35:
        m.box(u, h + H + .24, v + .02, .25, .07, .3, r.choice(['white', 'red', 'teal', 'yellow']))


def leafy(m, rib, w, colors):
    """양면 야자 잎: rib = 잎대 점들, w(t)=반폭"""
    n = len(rib)
    for side in (-1, 1):
        for i in range(n - 1):
            a, b = rib[i], rib[i + 1]
            dx, dz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(dx, dz) or 1
            nx, nz = -dz / L * side, dx / L * side
            wa, wb = w(i / (n - 1)), w((i + 1) / (n - 1))
            q = [a, b, (b[0] + nx * wb, b[1] - wb * .55, b[2] + nz * wb), (a[0] + nx * wa, a[1] - wa * .55, a[2] + nz * wa)]
            q = q if wb > .02 else [q[0], q[1], q[3]]
            q = q if wa > .02 else [q[0], q[1], q[2]]
            c = colors[(i + (side > 0)) % len(colors)]
            m.quad(q, c, (0, 1, 0), True)
            m.quad([(p[0], p[1] - .012, p[2]) for p in q], 'leaf3', (0, -1, 0), True)


def palm(m, H, lean, seed, fronds=13, seg=5, n=7):
    r = random.Random(seed)
    at = lambda t: (lean * t * t, H * t, .25 * lean * t)
    rings = []
    for j in range(8):
        t = j / 7
        c, q = at(t), (.27 - .13 * t) * (1.35 if j == 0 else 1)
        rings.append([(c[0] + q * math.cos(i * 6.283 / n), c[1], c[2] + q * math.sin(i * 6.283 / n)) for i in range(n)])
    m.loft(rings, lambda j, i: 'trunk' if j % 2 else 'pile', True)
    top = at(1)
    m.tube(top[0], top[2], [(H - .3, .16), (H + .1, .34), (H + .5, .12)], 'leaf3', n)
    for i in range(fronds):
        a = i * 2.399 + r.random() * .3
        R, up = r.uniform(2.3, 3.3), r.uniform(.3, 1.5) if i % 3 else r.uniform(1.3, 1.9)
        rib = []
        for k in range(seg + 1):
            t = k / seg
            rib.append((top[0] + R * t * math.cos(a), H + .25 + up * 1.9 * t - (up * 1.3 + 1.7) * t * t, top[2] + R * t * math.sin(a)))
        leafy(m, rib, lambda t: .62 * math.sin(math.pi * min(1, .12 + .9 * t)) ** .7 if t < 1 else 0, ['leaf2', 'leaf'] if i % 2 else ['leaf', 'leaf2'])


def blob(m, u, h, v, r, hh, colors, seed=0, n=7, rings=4):
    """울퉁불퉁한 덩어리(덤불·바위). colors=(아래, 위)"""
    q = random.Random(seed)
    lv = []
    for j in range(rings + 1):
        t = j / rings
        e = math.sin(math.pi * (.18 + .82 * t)) if j < rings else .0
        lv.append([(u + r * e * k * math.cos(i * 6.283 / n), h + hh * t ** .8, v + r * e * k * math.sin(i * 6.283 / n)) for i in range(n) for k in [q.uniform(.78, 1.16)]])
    lv[-1] = [(u + .12 * r * math.cos(i * 6.283 / n), h + hh, v + .12 * r * math.sin(i * 6.283 / n)) for i in range(n)]
    m.loft(lv, lambda j, i: colors[0] if j < rings / 2 else colors[1], False, caps=(False, colors[1]))


def parasol(m, u, h, v, R, colors, n=8, H=2.5):
    m.beam((u, h, v), (u, h + H + .3, v), .05, 'white', 4)
    ring = [(u + R * math.cos((i + .5) * 6.283 / n), h + H - .35, v + R * math.sin((i + .5) * 6.283 / n)) for i in range(n)]
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        c = colors[i % len(colors)]
        o = ((a[0] + b[0]) / 2 - u, 1.2, (a[2] + b[2]) / 2 - v)
        m.quad([a, b, (u, h + H + .2, v)], c, o)
        m.quad([a, b, (b[0], b[1] - .2, b[2]), (a[0], a[1] - .2, a[2])], c, (o[0], 0, o[2]))
        m.quad([a, b, (u, h + H + .17, v)], 'cream', (0, -1, 0))


def awning(m, u, h, v, w, d, colors, drop=.7, n=None):
    """줄무늬 차양: 벽 v 에서 앞으로 d"""
    n = n or max(3, round(w / .55))
    for i in range(n):
        a, b = u - w/2 + w * i / n, u - w/2 + w * (i + 1) / n
        c = colors[i % len(colors)]
        m.quad([(a, h, v), (b, h, v), (b, h - drop, v + d), (a, h - drop, v + d)], c, (0, 1, .5))
        m.quad([(a, h - drop, v + d), (b, h - drop, v + d), (b, h - drop - .22, v + d), (a, h - drop - .22, v + d)], c, (0, 0, 1))
        m.quad([(a, h - .04, v), (b, h - .04, v), (b, h - drop - .04, v + d), (a, h - drop - .04, v + d)], 'cream', (0, -1, -.3))


def container(m, u, h, v, color, ribs=True, L=12.19, roof=True, ends=True, sides=(-1, 1)):
    W, H = 2.44, 2.59
    if not ribs:
        for s in sides:
            m.quad([(u - L/2, h, v + s * W/2), (u + L/2, h, v + s * W/2), (u + L/2, h + H, v + s * W/2), (u - L/2, h + H, v + s * W/2)], color, (0, 0, s))
    else:
        n = 26
        for s in sides:
            z = lambda k: v + s * (W/2 - (.05 if k % 4 in (1, 2) else 0))
            pts = [(u - L/2 + .14 + (L - .28) * k / n, z(k)) for k in range(n + 1)]
            m.loft([[(x, h + .16, q) for x, q in pts], [(x, h + H - .12, q) for x, q in pts]], color, False, closed=False, out=(0, 0, s))
            m.box(u, h, v + s * (W/2 - .04), L, .16, .08, color)
            m.box(u, h + H - .12, v + s * (W/2 - .04), L, .12, .08, color)
    if ends:
        for s in (-1, 1):
            x = u + s * L/2
            m.quad([(x, h, v - W/2), (x, h, v + W/2), (x, h + H, v + W/2), (x, h + H, v - W/2)], color, (s, 0, 0))
            if ribs:
                for k in (-.62, -.2, .2, .62):
                    m.box(x + s * .02, h + .15, v + k, .05, H - .3, .05, 'steel')
                m.box(x + s * .02, h + H * .5, v, .06, .05, W * .9, 'white')
    if roof:
        m.quad([(u - L/2, h + H, v - W/2), (u + L/2, h + H, v - W/2), (u + L/2, h + H, v + W/2), (u - L/2, h + H, v + W/2)], color, (0, 1, 0))


def stripe_wall(m, pts, levels, colors):
    m.loft([[(x, h, z) for x, z in pts] for h in levels], lambda j, i: colors[j], False)
