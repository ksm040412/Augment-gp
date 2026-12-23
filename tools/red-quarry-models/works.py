"""레드 쿼리 장비·건물·식물. 바위를 뺀 모든 것. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. 수치는 모두 제안.
상표·실제 기종을 본뜨지 않은 지어낸 모양이다. 색은 장비 노랑, 건물 모래색·청록 지붕, 식물 초록으로 나눈다."""
import math, random
from kit import copper
from rocks import hull, stone, heap, tone, rubble

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
rail, ladder, person, pipe, Wall, platform, blob = copper.rail, copper.ladder, copper.person, copper.pipe, copper.Wall, copper.platform, copper.blob
COLORS = dict(yel=0xf2b01e, yeld=0xc98a14, yell=0xffcf4d, tyre=0x2a2c2e, hub=0xd9a522, plate=0x4b5257, soot=0x33383b,
              wallc=0xead9b8, wallt=0xd8bd90, teal=0x2f8f8c, teald=0x1f6a6b, tealt=0x59b3ab, cloth=0xf4efe2, signw=0xf3f3ee, signr=0xd3322c, blackp=0x26292b,
              plank=0xb98a58, plankd=0x8d6540, beamw=0x7a5434, canvas=0xe0cfa6,
              cact0=0x3d7a48, cact1=0x63a357, agav0=0x4f8a5c, agav1=0x9cc47c, bush0=0x3f7038, bush1=0x86ab4a, juni0=0x355f3b, juni1=0x5f8d49, bloom=0xe85f7a,
              str0=0x9c8a45, str1=0xdcc470, dirt=0xb07a55, ore=0xc98c62, visor=0x9fd2dc)
LOAD = ('orange', 'rust', 'sand')


def prof(m, pts, v0, v1, color, side=None):
    """(u, h) 옆모습을 v 방향으로 두껍게 만든 판."""
    n = len(pts)
    m.loft([[(u, h, v0) for u, h in pts], [(u, h, v1) for u, h in pts]], color, False, caps=(side or color, side or color))


def wheel(m, u, h, v, r, w, out=1, n=16, far=False):
    """v 축 바퀴: 타이어, 오목한 노란 휠."""
    n = 8 if far else n
    ring = lambda z, q: [(u + q * cos((i + .5) * tau / n), h + q * sin((i + .5) * tau / n), z) for i in range(n)]
    a, b = v - w/2, v + w/2
    if far:
        return m.loft([ring(a, r), ring(b, r)], 'tyre', False, caps=('tyre', 'hub'))
    f, k = (b, 1) if out > 0 else (a, -1)
    m.loft([ring(f - k * w, r * .92), ring(f - k * w * .85, r), ring(f - k * w * .15, r), ring(f, r * .9), ring(f, r * .58), ring(f - k * w * .3, r * .5), ring(f - k * w * .3, r * .2)],
           lambda j, i: 'tyre' if j < 4 else 'hub' if j == 4 else 'yeld', False, caps=('tyre', 'yel'))
    for i in range(n):                                                          # 굵은 트레드
        a0 = (i + .5) * tau / n
        m.box(u + r * cos(a0) * 1.0, h + r * sin(a0) - .06, v, .12 * r, .1 * r, w * .9, 'blackp', bottom=True) if r > 1.2 and i % 2 == 0 else None


def tracks(m, L, r, w, gap, far=False):
    """무한궤도 한 쌍."""
    for s in (-1, 1):
        n = 3 if far else 6
        pts = [(L/2 - r + r * sin(i * pi / n), r + r * cos(i * pi / n)) for i in range(n + 1)] + [(-L/2 + r - r * sin(i * pi / n), r - r * cos(i * pi / n)) for i in range(n + 1)]
        v = s * gap / 2
        prof(m, pts, v - w/2, v + w/2, 'tyre', 'plate')
        if far:
            continue
        for i in range(int(L / .42)):
            u = -L/2 + .25 + i * .42
            for h in (2 * r - .02, -.02):
                m.box(u, h, v, .16, .07, w + .06, 'soot', bottom=True)
        for i in range(5):
            u = -L/2 + r + (L - 2 * r) * i / 4
            q = r * (.72 if i in (0, 4) else .42)
            ring = [(u + q * cos(k * tau / 8), (r if i in (0, 4) else q + .05) + q * sin(k * tau / 8), v + s * (w/2 + .03)) for k in range(8)]
            m.quad(ring, 'yeld', (0, 0, s))


def limb(m, a, b, t0, t1, w, color, far=False, v=0.):
    """붐·암 한 마디: 두께가 t0 → t1 로 바뀌는 상자."""
    d = (b[0] - a[0], b[1] - a[1])
    l = math.hypot(*d)
    n = (-d[1] / l, d[0] / l)
    prof(m, [(a[0] + n[0] * t0/2, a[1] + n[1] * t0/2), (b[0] + n[0] * t1/2, b[1] + n[1] * t1/2), (b[0] - n[0] * t1/2, b[1] - n[1] * t1/2), (a[0] - n[0] * t0/2, a[1] - n[1] * t0/2)], v - w/2, v + w/2, color)


def ram(m, a, b, t, v=0.):
    """유압 실린더."""
    c = tuple(x + (y - x) * .55 for x, y in zip(a, b))
    m.beam((a[0], a[1], v), (c[0], c[1], v), t, 'plate', 6)
    m.beam((c[0], c[1], v), (b[0], b[1], v), t * .6, 's_silver', 6)


def cab(m, u, h, v, w, H, d, far=False, color='yel'):
    m.box(u, h, v, w, H * .42, d, color, 0 if far else .06, bottom=True)
    m.box(u, h + H * .42, v, w * .94, H * .46, d * .94, ('p_pane', 'visor'))
    m.box(u, h + H * .88, v, w * 1.08, H * .12, d * 1.08, color, 0 if far else .05, bottom=True)
    if not far:
        for a in (-1, 1):
            for b in (-1, 1):
                m.box(u + a * w * .46, h + H * .42, v + b * d * .46, .12, H * .46, .12, color)


def excavator(k=1., reach=1., bucket=1., dig=0.):
    """굴착기(궤도 길이 5.4m × k). reach = 팔을 뻗은 정도, dig = 버킷 높이를 내린 정도."""
    def make(m, far=False):
        tracks(m, 5.4 * k, .62 * k, .85 * k, 3.2 * k, far)
        m.box(0, .75 * k, 0, 2.6 * k, .5 * k, 2.4 * k, 'plate', bottom=True)
        b = 1.3 * k
        m.box(-.9 * k, b, 0, 4.4 * k, 1.35 * k, 3.1 * k, 'yel', 0 if far else .12 * k, bottom=True)
        m.box(-2.7 * k, b + .05 * k, 0, 1.0 * k, 1.6 * k, 3.0 * k, 'plate', 0 if far else .16 * k, bottom=True)
        cab(m, .7 * k, b + .1 * k, 1.0 * k, 1.6 * k, 2.3 * k, 1.15 * k, far)
        if not far:
            for i in range(5):
                m.box((-2.1 + i * .3) * k, b + 1.37 * k, -.6 * k, .14 * k, .06 * k, 1.4 * k, 'soot')
            m.tube(-1.5 * k, .3 * k, [(b + 1.3 * k, .12 * k), (b + 2.0 * k, .12 * k)], 'soot', 7)
            rail(m, [(-2.2 * k, b + 1.35 * k, -1.45 * k), (0, b + 1.35 * k, -1.45 * k)], .7 * k, 'soot', 1.1 * k, mid=False)
            for z in (-1, 1):
                m.quad([(p, b + q, z * 1.56 * k) for p, q in ((-2.2 * k, .5 * k), (.2 * k, .5 * k), (.2 * k, .75 * k), (-2.2 * k, .75 * k))], 'blackp', (0, 0, z))
        p0, p1 = (1.0 * k, b + .5 * k), ((3.2 + .7 * reach) * k, b + (4.3 - .5 * dig) * k)
        p2 = ((6.0 + 1.5 * reach) * k, b + (3.0 - 1.6 * dig) * k)
        p3 = (p2[0] + (.35 - .5 * dig) * k, p2[1] - 2.3 * k)
        for z in (0,):
            limb(m, p0, p1, .75 * k, .95 * k, .62 * k, 'yel', far, z - .1 * k)
            limb(m, (p1[0] - .1 * k, p1[1] + .1 * k), p2, .95 * k, .6 * k, .6 * k, 'yel', far, z - .1 * k)
            limb(m, (p2[0] - .25 * k, p2[1] + .45 * k), p3, .62 * k, .42 * k, .5 * k, 'yeld', far, z - .1 * k)
        if not far:
            for z in (-.55 * k, .35 * k):
                ram(m, (p0[0] + .7 * k, p0[1] - .1 * k), ((p0[0] + p1[0]) / 2 + .55 * k, (p0[1] + p1[1]) / 2 + .2 * k), .26 * k, z)
            ram(m, (p1[0] + .3 * k, p1[1] + .75 * k), (p2[0] - .3 * k, p2[1] + .85 * k), .26 * k, -.1 * k)
        s = 1.15 * bucket * k
        x, y = p3
        prof(m, [(x - .1 * k, y + .25 * k), (x + .35 * s, y - .1 * s), (x + .25 * s, y - 1.0 * s), (x - .55 * s, y - 1.25 * s), (x - 1.15 * s, y - .85 * s), (x - .75 * s, y - .6 * s), (x - .45 * s, y - .25 * s)], -.85 * s - .1 * k, .85 * s - .1 * k, 'plate')
        if not far:
            for i in range(5):
                z = (-.7 + i * .35) * s - .1 * k
                prof(m, [(x - 1.1 * s, y - .8 * s), (x - 1.4 * s, y - .72 * s), (x - 1.1 * s, y - .95 * s)], z - .07 * s, z + .07 * s, 's_silver')
    return make


def hauler(load=True, k=1.):
    """거대한 광산 트럭(길이 12m, 높이 6.6m): 사람 키만 한 바퀴, 갈비뼈 적재함, 앞 계단."""
    def make(m, far=False):
        r = 1.75
        prof(m, [(-5.2, 1.7), (5.0, 1.7), (5.0, 2.7), (-5.2, 2.7)], -1.2, 1.2, 'plate')
        m.box(4.3, 1.5, 0, 2.6, 2.5, 5.0, 'yel', 0 if far else .14, bottom=True)            # 앞머리
        m.box(5.62, 1.75, 0, .12, 1.9, 2.9, 'soot', bottom=True)
        m.box(3.7, 4.0, 0, 3.6, .22, 6.6, 'yeld', bottom=True)                              # 발판
        cab(m, 3.4, 4.2, 1.7, 1.9, 2.0, 2.0, far)
        for s in (-1, 1):
            wheel(m, 3.4, r, s * 2.75, r, 1.15, s, 18, far)
            wheel(m, -3.1, r, s * 2.6, r, 1.9, s, 18, far)
            m.box(5.66, 2.0, s * 2.0, .1, .55, .7, 'g_lamp', bottom=True)
            if not far:
                rail(m, [(5.4, 4.2, s * 3.2), (2.0, 4.2, s * 3.2)], 1.0, 'yell', 1.7)
                m.beam((5.75, .7, s * 2.35), (5.5, 4.2, s * 1.5), .12, 'yell', 4)
                m.beam((5.75, .7, s * 1.65), (5.5, 4.2, s * .8), .12, 'yell', 4)
                for i in range(7):
                    q = i / 6
                    m.box(5.75 - .25 * q, .8 + 3.2 * q, s * (2.0 - .85 * q), .3, .06, .75, 'yeld', bottom=True)
        if not far:
            rail(m, [(5.4, 4.2, -3.2), (5.4, 4.2, 3.2)], 1.0, 'yell', 1.6)
            for i in range(8):
                m.box(5.7, 1.9 + i * .2, 0, .08, .08, 2.7, 's_mid', bottom=True)
        out = [(-6.6, 3.9), (-5.4, 2.7), (1.6, 3.0), (2.4, 5.4), (5.9, 6.1), (5.9, 6.4), (2.2, 6.3), (-6.7, 5.9)]
        for s in (-1, 1):                                                                   # 적재함 옆판
            prof(m, out[:4] + out[6:], s * 3.05 - .12, s * 3.05 + .12, 'yel')
            if not far:
                for i in range(7):
                    u = -5.6 + i * 1.12
                    m.beam((u, 3.0, s * 3.25), (u, 6.0, s * 3.25), .28, 'yeld')
                m.box(-2.2, 5.85, s * 3.18, 9.0, .3, .5, 'yell', bottom=True)
        floor = [(-6.6, 3.9), (-5.4, 2.8), (1.6, 3.1), (2.4, 5.5)]
        for a, b in zip(floor, floor[1:]):
            m.quad([(a[0], a[1], -3), (b[0], b[1], -3), (b[0], b[1], 3), (a[0], a[1], 3)], 'yeld', (0, -1, 0))
            m.quad([(a[0], a[1] + .2, -3), (b[0], b[1] + .2, -3), (b[0], b[1] + .2, 3), (a[0], a[1] + .2, 3)], 'plate', (0, 1, 0))
        prof(m, [(2.2, 5.4), (5.9, 6.1), (5.9, 6.4), (2.2, 6.3)], -3.17, 3.17, 'yel')       # 운전석 위 덮개
        if load:
            q = random.Random(8)
            n = 9
            ring = lambda s, h: [(-2.2 + 4.0 * s * cos(i * tau / n) * q.uniform(.9, 1.05), h + q.uniform(-.2, .2), 2.7 * s * sin(i * tau / n) * q.uniform(.9, 1.05)) for i in range(n)]
            m.loft([ring(1, 5.2), ring(.72, 6.2), ring(.3, 7.0)], lambda j, i: tone(q, LOAD[(i + j) % 3]), False, caps=(False, 'r_top1'))
            for i in range(0 if far else 5):
                hull(m, -4.4 + i * 1.1, 6.0 + .2 * (i % 2), q.uniform(-1.4, 1.4), (.7, .7, .6), 70 + i, (LOAD[i % 3], 'top'), 10)
    return make


def loader(m, far=False):
    """바퀴 로더(9m): 앞 버킷에 자갈."""
    for u in (-2.3, 1.6):
        for s in (-1, 1):
            wheel(m, u, 1.05, s * 1.35, 1.05, .8, s, 14, far)
    m.box(-2.3, 1.1, 0, 3.2, 1.5, 2.3, 'yel', 0 if far else .14, bottom=True)
    m.box(1.2, .9, 0, 2.6, .9, 1.4, 'yeld', bottom=True)
    cab(m, -.2, 1.7, 0, 1.6, 2.1, 1.8, far)
    for s in (-.6, .6):
        limb(m, (.9, 2.1), (3.9, 1.4), .45, .4, .26, 'yel', far, s)
    prof(m, [(3.8, .5), (5.4, .5), (5.2, .75), (4.2, .8), (4.1, 1.9), (3.7, 1.9)], -1.6, 1.6, 'plate')
    if not far:
        m.tube(-2.8, .5, [(2.5, .1), (3.3, .1)], 'soot', 6)
        for i in range(5):
            hull(m, 4.5 + .15 * (i % 2), .95, -1.2 + i * .6, (.45, .5, .4), 20 + i, ('sand', 'cream'), 9)


def dozer(m, far=False):
    """불도저(6m)."""
    tracks(m, 4.0, .6, .6, 2.2, far)
    m.box(.5, .9, 0, 2.6, 1.1, 1.6, 'yel', 0 if far else .12, bottom=True)
    cab(m, -1.0, .9, 0, 1.5, 2.4, 1.5, far)
    prof(m, [(2.7, .1), (3.1, .1), (2.85, .7), (3.05, 1.6), (2.75, 1.6), (2.6, .8)], -1.9, 1.9, 'yeld')
    for s in (-1, 1):
        limb(m, (.4, .6), (2.8, .5), .3, .3, .2, 'plate', far, s * 1.5)
    if not far:
        m.tube(1.0, .3, [(2.0, .09), (2.8, .09)], 'soot', 6)
        limb(m, (-2.0, 1.0), (-2.9, 1.1), .3, .3, 1.0, 'plate')
        limb(m, (-2.8, 1.2), (-3.0, .2), .35, .15, .3, 'plate')


def drill(m, far=False):
    """천공기(기둥 13m): 폭파 구멍을 뚫는 장비."""
    tracks(m, 4.6, .55, .6, 2.4, far)
    m.box(-.4, 1.1, 0, 4.4, 1.5, 2.2, 'yel', 0 if far else .1, bottom=True)
    cab(m, 1.1, 1.3, .8, 1.2, 2.0, 1.1, far, 'signw')
    for a in (2.35, 2.95):
        for b in (-.3, .3):
            m.beam((a, .3, b), (a, 13, b), .14, 'yel')
    for i in range(3 if far else 10):
        h = .8 + i * (4 if far else 1.25)
        m.beam((2.35, h, .3), (2.95, h + 1.1, .3), .08, 'yeld', 3)
        m.beam((2.95, h, -.3), (2.35, h + 1.1, -.3), .08, 'yeld', 3)
    m.tube(2.65, 0, [(0, .1), (12.4, .1)], 's_silver', 6)
    m.box(2.65, 9.4, 0, .9, 1.1, .9, 'plate', bottom=True)
    m.beam((-1.6, 2.6, 0), (2.4, 8.6, 0), .2, 'yeld')


def tanker(m, far=False):
    """살수차(8m): 물탱크와 물보라 막대."""
    m.box(0, .8, 0, 7.6, .3, 2.2, 'plate', bottom=True)
    m.box(3.1, .9, 0, 1.7, 2.1, 2.3, 'yel', 0 if far else .12, bottom=True)
    Wall(m, 'r', 3.96, 0).rect(0, 1.9, 2.0, .8, .03, 'p_pane')
    for s in (-1, 1):
        Wall(m, 'f' if s > 0 else 'b', 3.2, s * 1.15).rect(0, 1.9, 1.0, .75, .03, 'p_pane')
    n = 7 if far else 14
    ring = lambda u, r: [(u, 2.2 + r * cos(i * tau / n), 1.05 * r * sin(i * tau / n)) for i in range(n)]
    m.loft([ring(-3.8, .8), ring(-3.6, 1.15), ring(1.9, 1.15), ring(2.1, .8)], lambda j, i: 'teal' if j == 1 and n * .2 < i < n * .3 else 'cloth', True, caps=('teal', 'teal'))
    for u in (-2.9, -1.6, 2.9):
        for s in (-1, 1):
            wheel(m, u, .6, s * 1.0, .6, .4, s, 10, far)


def pickup(color):
    """작업용 소형 트럭(5.4m)."""
    def make(m, far=False):
        prof(m, [(-2.7, .5), (2.7, .5), (2.7, 1.15), (1.3, 1.3), (.75, 1.95), (-.7, 1.95), (-.9, 1.2), (-2.7, 1.2)], -.95, .95, color)
        for s in (-1, 1):
            m.quad([(1.1, 1.3, s * .97), (.7, 1.82, s * .97), (-.6, 1.82, s * .97), (-.75, 1.3, s * .97)], 'p_pane', (0, 0, s))
            for u in (-1.7, 1.7):
                wheel(m, u, .42, s * .82, .42, .3, s, 9, far)
        m.quad([(1.34, 1.32, -.8), (1.34, 1.32, .8), (.8, 1.9, .8), (.8, 1.9, -.8)], 'p_pane', (1, 1, 0))
        if not far:
            m.box(-1.8, 1.2, 0, 1.6, .1, 1.6, 'soot')
            m.box(-1.8, 1.25, .1, .9, .6, .9, 'teal')
            m.beam((-.8, 1.2, 0), (-.8, 3.1, 0), .05, 'blackp', 3)
            m.quad([(-.8, 2.6, 0), (-.8, 3.1, 0), (-1.4, 2.85, 0)], 'orange')
            m.box(0, 1.95, 0, .3, .16, 1.0, 'g_lamp')
    return make


# ---- 분쇄 공장 ----
def lattice(m, a, b, w, H, n, color, far=False):
    """a→b 로 가는 네모 격자보."""
    d = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
    l = math.hypot(d[0], d[2])
    s = (-d[2] / l * w/2, d[0] / l * w/2)
    p = lambda t, k, h: (a[0] + d[0] * t + s[0] * k, a[1] + d[1] * t + h, a[2] + d[2] * t + s[1] * k)
    for k in (-1, 1):
        for h in (0, H):
            m.beam(p(0, k, h), p(1, k, h), .22, color)
        for i in range(n):
            if not far or i % 2 == 0:
                m.beam(p(i / n, k, 0 if i % 2 else H), p((i + 1) / n, k, H if i % 2 else 0), .13, color, 3)
                m.beam(p(i / n, k, 0), p(i / n, k, H), .13, color, 3)


def belt(m, a, b, w, far=False, load=True, roof=True):
    """컨베이어 벨트: 격자보 위 검은 벨트와 실린 돌, 둥근 덮개."""
    n = max(3, round(math.dist(a, b) / 2.6))
    lattice(m, a, b, w, 1.3, n, 'yel', far)
    d = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
    l = math.hypot(d[0], d[2])
    s = (-d[2] / l, d[0] / l)
    p = lambda t, k, h: (a[0] + d[0] * t + s[0] * k, a[1] + d[1] * t + h, a[2] + d[2] * t + s[1] * k)
    m.quad([p(0, -w/2, 1.4), p(1, -w/2, 1.4), p(1, w/2, 1.4), p(0, w/2, 1.4)], 'soot', (0, 1, 0))
    m.quad([p(0, -w/2, 1.2), p(1, -w/2, 1.2), p(1, w/2, 1.2), p(0, w/2, 1.2)], 'plate', (0, -1, 0))
    if load:
        m.loft([[p(t, -w * .3, 1.42), p(t, 0, 1.95), p(t, w * .3, 1.42)] for t in (.01, .99)], 'r_sand1', False, closed=False, out=(0, 1, 0))
    if roof:
        k = 3 if far else 5
        m.loft([[p(t, w * .58 * cos(pi * i / k), 1.7 + 1.5 * sin(pi * i / k)) for i in range(k + 1)] for t in (0, 1)], 'tealt', True, closed=False, out=(0, 1, 0))
        if not far:
            for i in range(1, n, 2):
                m.loft([[p(i / n + e, w * .6 * cos(pi * q / k), 1.72 + 1.52 * sin(pi * q / k)) for q in range(k + 1)] for e in (-.12 / n, .12 / n)], 'teald', False, closed=False, out=(0, 1, 0))
    if not far:                                                                  # 옆 통로
        rail(m, [p(0, w * .5 + .8, 0), p(1, w * .5 + .8, 0)], 1.0, 'yell', 3)
        m.quad([p(0, w/2, .02), p(1, w/2, .02), p(1, w/2 + .85, .02), p(0, w/2 + .85, .02)], 'plate')


def bent(m, u, v, h, w, far=False, along=False):
    """컨베이어 받침 다리."""
    for s in (-1, 1):
        a = (u + (s * w * .9 if not along else 0), -.3, v + (s * w * .9 if along else 0))
        b = (u + (s * w * .4 if not along else 0), h, v + (s * w * .4 if along else 0))
        m.beam(a, b, .34, 'yeld')
        m.box(a[0], -.4, a[2], 1.0, .75, 1.0, 'conc')
    if not far:
        for t in (.3, .62):
            q = w * (.9 - .5 * t)
            m.beam((u - (0 if along else q), h * t, v - (q if along else 0)), (u + (0 if along else q), h * t, v + (q if along else 0)), .2, 'yeld')


def conveyor(m, far=False):
    """컨베이어 한 칸(24m, 수평 높이 7m). 이어 놓으면 길게 이어진다."""
    belt(m, (-12, 7, 0), (12, 7, 0), 2.0, far)
    for u in (-6, 6):
        bent(m, u, 0, 7, 1.8, far, True)


def conveyorup(m, far=False):
    """비스듬히 올라가 자갈 산을 쌓는 컨베이어(26m)."""
    belt(m, (-13, 1.0, 0), (12, 12.4, 0), 1.8, far, roof=False)
    bent(m, 2, 0, 7.8, 1.8, far, True)
    bent(m, -6, 0, 4.1, 1.5, far, True)
    m.box(-13.4, 0, 0, 3.2, 1.7, 3.0, 'yel', bottom=True)
    r = random.Random(5)
    n = 8 if far else 16
    rings = [[(13.6 + 6.6 * k * r.uniform(.94, 1.06) * sin(i * tau / n), -.4 + 8.6 * t, 6.4 * k * r.uniform(.94, 1.06) * cos(i * tau / n)) for i in range(n)] for k, t in ((1, 0), (.62, .4), (.28, .76), (.05, 1))]
    m.loft(rings, lambda j, i: tone(r, 'sand'), False, caps=(False, 'r_sand2'))
    if not far:
        m.tube(12.4, 0, [(9.6, .22), (12.6, .5)], 'plate', 8)


def conveyorbridge(m, far=False):
    """도로 위를 건너는 긴 컨베이어(기둥 안쪽은 왼쪽 25.6m·오른쪽 19.4m, 아래 높이 9.4m)."""
    belt(m, (0, 9.4, -30), (0, 9.4, 30), 2.4, far)
    for v in (-25.6, 19.4, 27):                                                  # 왼쪽 기둥은 헤어핀을 도는 차의 시선(왼쪽 24m 안) 밖에 둔다
        bent(m, 0, v, 9.4, 2.2, far)
    if not far:
        m.beam((-1.3, 1, 19.4), (-.9, 8.6, 27), .16, 'yeld')
        m.beam((1.3, 1, 27), (.9, 8.6, 19.4), .16, 'yeld')
    m.box(0, 8.4, 31.5, 5, 6.4, 4.6, 'wallc', bottom=True)
    m.box(0, -.4, 31.5, 4.2, 9, 3.8, 'plate')
    m.box(0, 14.8, 31.5, 5.6, .4, 5.2, 'teal', bottom=True)
    m.box(0, 8.4, -31.5, 4.4, 4.6, 4.0, 'yel', bottom=True)
    m.box(0, -.4, -31.5, 2.4, 9, 2.4, 'plate')
    if not far:
        for s in (-1, 1):                                                        # 높이 제한 줄무늬
            for i in range(20):
                m.box(s * 1.32, 9.32, -9.5 + i, .1, .55, 1.0, 'blackp' if i % 2 else 'yell', bottom=True)
            Wall(m, 'r' if s > 0 else 'l', s * 2.5, 31.5).rect(0, 10.4, 2.8, 2.0, .05, ('p_pane', 'visor'))


def crusher(m, far=False):
    """분쇄기 탑(24m): 철골 다섯 층, 깔때기, 체, 흘러내리는 슈트, 계단."""
    W, D, F = 11, 10, 4.4
    for u in (-W/2, W/2):
        for v in (-D/2, D/2):
            m.box(u, -.4, v, 1.3, 1.0, 1.3, 'conc')
            m.beam((u, .4, v), (u, F * 4.4, v), .5, 'yeld')
    for j in range(1, 5):
        h = j * F
        for v in (-D/2, D/2):
            m.beam((-W/2, h, v), (W/2, h, v), .42, 'yeld')
            if not far:
                m.beam((-W/2, h - F + .5, v), (0, h, v), .2, 'yeld')
                m.beam((W/2, h - F + .5, v), (0, h, v), .2, 'yeld')
        for u in (-W/2, W/2):
            m.beam((u, h, -D/2), (u, h, D/2), .42, 'yeld')
        m.box(0, h - .12, 0, W + 1.4, .16, D + 1.4, 'plate', bottom=True)
        if not far:
            rail(m, [(-W/2 - .6, h, D/2 + .6), (W/2 + .6, h, D/2 + .6), (W/2 + .6, h, -D/2 - .6), (-W/2 - .6, h, -D/2 - .6)], 1.0, 'yell', 2.6, True)
    sq = lambda w, d, h, u=0, v=0: [(u - w/2, h, v - d/2), (u + w/2, h, v - d/2), (u + w/2, h, v + d/2), (u - w/2, h, v + d/2)]
    m.loft([sq(2.6, 2.6, F * 3 + .2), sq(8.6, 7.8, F * 4 + 1.6), sq(9.0, 8.2, F * 4 + 2.6)], lambda j, i: 'tealt' if j else 'teal', False, caps=(False, 'r_sand0'))
    n = 10 if far else 20
    m.tube(0, 0, [(F * 2, 1.7), (F * 2 + 1.4, 2.6), (F * 2 + 2.6, 2.6), (F * 3, 1.5)], lambda j, i: 'yel' if j == 1 else 'plate', n)
    m.box(0, F + .1, 0, 7, 2.6, 5.4, 'yel', 0 if far else .15, bottom=True)
    for s in (-1, 1):
        m.loft([sq(1.7, 1.7, F * 1.6, s * 2.8), sq(1.5, 1.5, 1.4, s * 7.6)], 'plate', False)
    m.box(0, F * 4.4, 0, W + 2, .4, D + 2, 'teal', bottom=True) if far else copper.gable(m, 0, 0, W + 1, D + 1, F * 4.4 + 2.6, 2.4, .6, 'teal', 'wallc')
    if not far:
        for u in (-W/2, W/2):
            for v in (-D/2, D/2):
                m.beam((u, F * 4.4, v), (u, F * 4.4 + 2.6, v), .4, 'yeld')
        for j in range(4):
            a, b = (-4, 4) if j % 2 == 0 else (4, -4)
            y = j * F
            for z in (D/2 + .75, D/2 + 1.65):
                m.beam((a, y + .1, z), (b, y + F, z), .16, 'yell')
            for k in range(10):
                t = (k + .5) / 10
                m.box(a + (b - a) * t, y + F * t, D/2 + 1.2, .4, .06, .9, 'plate', bottom=True)
        for s in (-1, 1):
            heap_at(m, s * 8.4, 0, 2.6, 1.9, 80 + s)
        ladder(m, -W/2 - .2, 2, .4, F * 4, (-1, 0), 'yell')


def heap_at(m, u, v, R, H, seed, color='sand', top='sand', n=11):
    r = random.Random(seed)
    m.loft([[(u + R * k * r.uniform(.92, 1.08) * sin(i * tau / n), -.3 + (H + .3) * t, v + R * k * r.uniform(.92, 1.08) * cos(i * tau / n)) for i in range(n)] for k, t in ((1, 0), (.55, .5), (.08, 1))],
           lambda j, i: tone(r, color if (i + j) % 3 else top), False, caps=(False, tone(r, top)))


def silos(m, far=False):
    """자갈 사일로 셋(17m): 모래색 통에 청록 띠, 원뿔 바닥, 밑으로 트럭이 지나는 다리."""
    n = 9 if far else 20
    for k, u in enumerate((-6.4, 0, 6.4)):
        H = (16.5, 18, 16.5)[k]
        for i in range(6):
            a = (i + .5) * tau / 6
            m.beam((u + 2.5 * sin(a), -.3, 2.5 * cos(a)), (u + 2.5 * sin(a), 6.6, 2.5 * cos(a)), .42, 'plate')
        m.tube(u, 0, [(4.2, .6), (6.6, 2.85), (H - 3, 2.85), (H - 2.2, 2.85), (H, 1.0)], lambda j, i: 'plate' if j == 0 else 'wallc' if j == 1 else 'teal', n, True)
        if not far:
            for h in (8.4, 10.8, 13.2):
                m.tube(u, 0, [(h, 2.92), (h + .22, 2.92)], 'wallt', n, False, False)
            rail(m, copper.ring_at(u, 0, 2.6, H - 2.1, 12), .9, 'yell', 9, True, mid=False)
    m.box(0, 17.6, 0, 15.6, .3, 1.7, 'plate', bottom=True)
    if not far:
        rail(m, [(-7.6, 17.9, .8), (7.6, 17.9, .8)], 1.0, 'yell', 2.4)
        rail(m, [(-7.6, 17.9, -.8), (7.6, 17.9, -.8)], 1.0, 'yell', 2.4)
        ladder(m, 9.4, 0, 0, 17, (1, 0), 'yell')
        heap_at(m, 0, 0, 1.9, 1.5, 9)


def screener(m, far=False):
    """이동식 선별기(14m): 깔때기와 세 방향 짧은 벨트, 색이 다른 자갈 산 셋."""
    tracks(m, 5, .5, .6, 2.6, far)
    m.box(0, 1.1, 0, 7, 1.2, 2.6, 'teal', 0 if far else .12, bottom=True)
    sq = lambda w, d, h, u: [(u - w/2, h, -d/2), (u + w/2, h, -d/2), (u + w/2, h, d/2), (u - w/2, h, d/2)]
    m.loft([sq(1.6, 1.6, 2.2, -2.4), sq(4.2, 3.4, 4.4, -2.4)], 'yel', False, caps=(False, 'r_rust1'))
    limb(m, (-.6, 3.0), (2.8, 4.6), 1.2, 1.2, 2.2, 'plate', far)
    for a, b in (((2.4, 2.0, 0), (7.6, 4.8, 0)), ((.6, 2.0, 1.4), (.6, 4.0, 5.0)), ((1.4, 2.0, -1.4), (1.4, 4.0, -5.0))):
        m.beam(a, b, .7, 'yel')
    heap_at(m, 8.4, 0, 2.8, 3.6, 3, 'cream', 'cream', 7 if far else 12)
    heap_at(m, .6, 5.8, 2.2, 2.8, 4, 'orange', 'orange', 7 if far else 12)
    heap_at(m, 1.4, -5.8, 2.2, 2.8, 5, 'rust', 'rust', 7 if far else 12)


def headframe(m, far=False):
    """옛 갱도 권양탑(19m): 나무 다리 네 개와 큰 도르래, 광차."""
    H = 16
    for s in (-1, 1):
        for z in (-1, 1):
            m.beam((s * 3.2, -.3, z * 2.6), (s * 1.2, H, z * 1.1), .5, 'beamw')
        m.beam((7.6, -.3, s * 2.2), (1.2, H - 1, s * 1.0), .5, 'beamw')
    for j in range(1, 6):
        t = j / 6
        a, b = 3.2 - 2 * t, 2.6 - 1.5 * t
        for z in (-1, 1):
            m.beam((-a, H * t, z * b), (a, H * t, z * b), .32, 'plankd')
            if not far:
                q = t - 1/6
                m.beam((-(3.2 - 2 * q), H * q + .3, z * (2.6 - 1.5 * q)), (a, H * t, z * b), .2, 'plankd')
        for s in (-1, 1):
            m.beam((s * a, H * t, -b), (s * a, H * t, b), .32, 'plankd')
    m.box(0, H, 0, 4.4, .3, 3.6, 'plank', bottom=True)
    n = 8 if far else 18
    ring = lambda z, q: [(q * cos(i * tau / n), H + 1.7 + q * sin(i * tau / n), z) for i in range(n)]
    m.loft([ring(-.18, 1.5), ring(.18, 1.5)], 'plate', False, caps=('soot', 'soot'))
    m.loft([ring(-.24, .5), ring(.24, .5)], 'yel', False, caps=('yel', 'yel'))
    copper.gable(m, 0, 0, 5, 4.2, H + 3.4, 1.4, .3, 'teal', None)
    for s in (-1, 1):
        for z in (-1, 1):
            m.beam((s * 2, H, z * 1.6), (s * 2, H + 3.5, z * 1.6), .26, 'beamw')
    m.box(-6.4, -.3, 0, 5.2, 4.2, 5.4, 'plank')
    copper.gable(m, -6.4, 0, 5.2, 5.4, 3.9, 1.6, .5, 'teal', 'plank')
    if not far:
        for i in range(9):
            m.box(-6.4 - 2.5 + i * .63, 0, 2.74, .05, 3.8, .06, 'plankd')
        minecart(m, 4.2, 4.2)
        for z in (3.7, 4.7):
            m.beam((-2, .1, z), (9, .1, z), .1, 's_mid', 3)


def minecart(m, u, v):
    prof(m, [(u - 1.0, .6), (u + 1.0, .6), (u + 1.25, 1.7), (u - 1.25, 1.7)], v - .65, v + .65, 'plate')
    for a in (-.6, .6):
        for s in (-1, 1):
            wheel(m, u + a, .35, v + s * .55, .3, .12, s, 8, True)
    for i in range(4):
        hull(m, u - .8 + i * .5, 1.6, v + (.2 if i % 2 else -.2), (.42, .45, .4), 90 + i, (LOAD[i % 3], 'top'), 9)


# ---- 관리 본부 ----
def office(m, far=False):
    """관리 사무동(30m): 흙벽 두 층, 깊은 차양, 청록 창띠, 옥상 태양판과 안테나."""
    m.box(-3, -.5, -5, 24, 4.3, 10, 'wallc')
    m.box(5, 3.8, -5.6, 14, 3.8, 9, 'wallt')
    m.box(11.5, -.5, -5.4, 7, 6.2, 11, 'r_orange1', 0 if far else .2)
    for (w, u, h, n, v) in ((22, -3, 1.0, 9, 0), (12.5, 5, 4.7, 5, -1.1)):
        f = Wall(m, 'f', u, v)
        f.rect(0, h, w, 1.9, .05, ('p_pane', 'visor'))
        for i in range(n + 1 if not far else 0):
            f.bar(-w/2 + w * i / n, h, .22, 1.9, .24, 'teal')
        b = Wall(m, 'b', u, -10 if v == 0 else -10.1)
        b.rect(0, h, w * .8, 1.6, .05, ('p_pane', 'visor'))
    m.box(-3, 3.7, -3.4, 25.4, .35, 15.4, 'teal', bottom=True)
    m.box(5, 7.6, -5.4, 15.4, .35, 11, 'teal', bottom=True)
    for i in range(6 if not far else 3):
        m.beam((-14.4 + i * (4.6 if not far else 11), 0, 3.6), (-14.4 + i * (4.6 if not far else 11), 3.7, 3.6), .26, 'beamw')
    m.box(11.5, 5.7, -5.4, 7.3, .3, 11.3, 'wallc', bottom=True)
    Wall(m, 'f', 11.5, .1).rect(0, 0, 2.4, 2.9, .05, ('p_pane', 'visor'))
    if not far:
        for i in range(5):                                                       # 태양판
            u = -13 + i * 3.2
            m.quad(((u, 4.3, -3.2), (u + 2.7, 4.3, -3.2), (u + 2.7, 5.3, -6.2), (u, 5.3, -6.2)), 'p_pane', (0, 1, .4))
            m.beam((u + 1.3, 4.0, -6.0), (u + 1.3, 5.2, -6.0), .12, 's_mid', 3)
        m.beam((9, 7.9, -8), (9, 14.5, -8), .16, 'signw')
        for h in (10.5, 12.5):
            m.beam((8.2, h, -8), (9.8, h, -8), .1, 'signw', 3)
        m.box(2, 7.95, -6, 2.4, 1.1, 1.8, 's_mid')
        for i in range(4):
            potted(m, -12 + i * 5.6, 1.4, i)
        for i in range(3):
            person(m, -7 + i * 4.2, 0, 2.2 + .5 * (i % 2), ('orange', 'cream', 'blue')[i], hat=('yellow', 'white', 'yellow')[i])


def potted(m, u, v, k):
    m.tube(u, v, [(0, .4), (.7, .5)], 'r_rust1', 7, False)
    agave_at(m, u, .6, v, .8, k)


def workshop(m, far=False):
    """대형 정비소(32m): 높은 문 셋, 안에 서 있는 광산 트럭, 천장 크레인, 청록 지붕."""
    W, D, H = 32, 17, 9.4
    m.box(0, -.5, -D + .3, W, H + .5, .6, 'wallt')
    for s in (-1, 1):
        m.box(s * (W/2 - .3), -.5, -D/2, .6, H + .5, D, 'wallt')
    m.box(0, 7.6, -.3, W, 1.8, .6, 'wallc', bottom=True)
    for i in range(4):
        m.box(-W/2 + .5 + i * (W - 1) / 3, -.5, -.4, 1.2, H + .4, 1.0, 'wallc')
    m.quad([(-W/2, .06, 0), (W/2, .06, 0), (W/2, .06, -D), (-W/2, .06, -D)], 'conc', (0, 1, 0))
    copper.gable(m, 0, -D/2, W, D, H, 2.6, .8, 'teal', 'wallc')
    f = Wall(m, 'f', 0, 0)
    for i in range(3):
        u = (i - 1) * 10.3
        f.rect(u, 6.1 if i != 2 else .1, 8.6, 1.5 if i != 2 else 7.5, .02, 'tealt' if i != 2 else 'teal')
        if not far:
            for k in range(3 if i != 2 else 9):
                f.rect(u, 6.4 + k * .45 if i != 2 else .6 + k * .8, 8.6, .07, .05, 'teald')
            f.bar(u, .1, .5, .3, .3, 'yell')
    hauler_small(m, -10.3, -7.5, far)
    if not far:
        for s in (-1, 1):
            m.beam((-15, 7.2, -8 + s), (15, 7.2, -8 + s), .3, 'yel')
        m.box(1, 6.6, -8, 1.4, .8, 2.4, 'yeld', bottom=True)
        m.beam((1, 6.6, -8), (1, 4.2, -8), .07, 'blackp', 3)
        m.box(0, 0, -5, 3.2, 1.0, 1.2, 'signr')
        m.box(3.4, 0, -13, 2.4, 2.2, .9, 'teal')
        for i in range(3):
            wheel(m, 4.4 + i * .1, .5 + i * .9, -6, 1.5, .8, 1, 14) if i == 0 else None
        for i in range(4):
            person(m, -4 + i * 3.1, .06, -2.6 - (i % 2) * 3, ('orange', 'blue')[i % 2], i == 2, hat='yellow')
        for i in range(9):
            m.box(-W/2 - .02, .1 + i, -D/2, .1, .08, D, 'wallc')
        for u in (-15.8, 15.8):
            pipe(m, [(u, 0, .4), (u, H - .5, .4)], .12, 'teald', 6)


def hauler_small(m, u, v, far):
    """정비소 안에 앞모습만 보이는 트럭."""
    m.box(u, 1.5, v, 5.0, 2.4, 3, 'yel', 0 if far else .12, bottom=True)
    m.box(u, 1.8, v + 1.55, 2.9, 1.7, .12, 'soot', bottom=True)
    m.box(u, 4.0, v - .6, 6.4, .25, 4, 'yeld', bottom=True)
    cab(m, u + 1.6, 4.2, v - .4, 2.0, 1.9, 1.8, far)
    for s in (-1, 1):
        m.wheel(u + s * 2.6, 1.7, v - .4, 1.7, 1.1, 8 if far else 16, s)
        m.box(u + s * 1.9, 2.1, v + 1.58, .7, .5, .1, 'g_lamp', bottom=True)


def watertower(m, far=False):
    """물탱크 탑(21m): 모래색 통, 붉은 물결 띠, 원뿔 지붕."""
    n = 10 if far else 22
    for i in range(4):
        a = (i + .5) * tau / 4
        p = lambda h, k: (k * sin(a), h, k * cos(a))
        m.box(3.9 * sin(a), -.4, 3.9 * cos(a), 1.2, .9, 1.2, 'conc')
        m.beam(p(.3, 3.9), p(13, 2.5), .42, 'signw')
        b = (i + 1.5) * tau / 4
        for j, h in enumerate((4.4, 8.6)):
            k = 3.9 - 1.4 * h / 13
            m.beam((k * sin(a), h, k * cos(a)), (k * sin(b), h, k * cos(b)), .22, 'signw')
            if not far:
                g, q = h - 4, 3.9 - 1.4 * (h - 4) / 13
                m.beam((q * sin(a), g, q * cos(a)), (k * sin(b), h, k * cos(b)), .1, 's_mid', 3)
                m.beam((q * sin(b), g, q * cos(b)), (k * sin(a), h, k * cos(a)), .1, 's_mid', 3)
    m.tube(0, 0, [(11.6, .5), (13, 3.1), (13.6, 3.5), (15.0, 3.5), (16.2, 3.5), (17.6, 3.5), (20.4, .25)], lambda j, i: ('wallt', 'wallc', 'wallc', 'signr' if i % 4 < 2 else 'orange', 'wallc', 'teal')[j], n, True)
    m.tube(0, 0, [(0, .4), (11.8, .4)], 'wallt', 8)
    if not far:
        platform(m, 0, 0, 3.4, 4.3, 13.2, 16, 'plate', 'signw')
        ladder(m, 2.9, 2.9, 0, 13, (.7, .7), 'signw')


def stand(m, far=False):
    """관중석(36m): 붉은 돌 기단, 여덟 줄 좌석, 천막 지붕 여섯."""
    W, rows = 36, 8
    for j in range(rows):
        m.box(0, -.6, -.9 - j * 1.4, W, 1.7 + j * .8, 1.41, ('wallc', 'wallt')[j % 2])
    r = random.Random(15)
    for j in range(rows):
        for i in range(26):
            if r.random() < .26 or (far and i % 2):
                continue
            person(m, -W/2 + 1 + (W - 2) * i / 25 + r.uniform(-.2, .2), 1.1 + j * .8, -.9 - j * 1.4, copper.SHIRTS[r.randrange(7)], r.random() < .25, far or j > 1 or r.random() < .5)
    back = -.9 - rows * 1.4
    m.box(0, -.6, back - .5, W + 1, 8.4, 1.0, 'r_orange1', 0 if far else .2)
    for i in range(6):
        u = -W/2 + 3 + i * 6
        top, a, b = (u, 14.2, -5.4), 3.0, (2.2, back - .4)
        c = [(u - a, 11.0, b[0]), (u + a, 11.0, b[0]), (u + a, 11.6, b[1]), (u - a, 11.6, b[1])]
        for k in range(4):
            p, q = c[k], c[(k + 1) % 4]
            m.quad((p, q, top), ('cloth', 'teal')[i % 2], ((p[0] + q[0]) / 2 - u, 2, (p[2] + q[2]) / 2 + 5.4))
            m.quad([(x[0], x[1] - .05, x[2]) for x in (p, q, top)], 'canvas', (0, -1, 0))
        for x in (u - a, u + a) if i == 5 else (u - a,):
            m.beam((x, 6 if far else .5, b[1]), (x, 11.6, b[1]), .26, 'signw')
            m.beam((x, -.2, b[0] - .2), (x, 11.0, b[0]), .2, 'signw')
    rail(m, [(-W/2, 1.1, -.3), (W/2, 1.1, -.3)], .9, 'signw', 3) if not far else None


def pit(m, far=False):
    """경기 본부·차고(44m): 흙벽 차고 여덟 칸, 유리 관제층, 청록 차양."""
    W, D = 44, 12
    m.box(0, -.6, -D/2, W, 5.2, D, 'wallc')
    f = Wall(m, 'f', 0, 0)
    for i in range(8):
        u = -W/2 + W/8 * (i + .5)
        f.rect(u, 0, 4.4, 3.6, .05, ('blackp', 'plate'))
        f.bar(u, 3.6, 4.9, .55, .4, ('teal', 'orange')[i % 2])
        if not far:
            f.bar(u - W/16, 0, .8, 4.6, .4, 'r_rust1')
            m.box(u - 1.2, 0, .55, .8, 1.0, .6, ('signr', 'blue', 'yellow', 'white')[i % 4])
            m.box(u + 1.1, 2.9, .3, 1.4, .18, .3, 'g_lamp', bottom=True)
            person(m, u + .5, 0, .8, copper.SHIRTS[i % 7], hat=('yellow', 'white')[i % 2])
    m.box(0, 4.6, -D/2 + .5, W + .6, .45, D + 1.6, 'teal', bottom=True)
    m.box(-6, 5.05, -D/2 - .5, W - 14, 3.0, D - 3, ('p_pane', 'visor'))
    m.box(-6, 8.05, -D/2, W - 11, .45, D, 'cloth', bottom=True)
    m.box(16, 5.05, -D/2 - .5, 9, 1.0, 7, 'r_orange1')
    if not far:
        g = Wall(m, 'f', -6, -1.98)
        for i in range(16):
            g.bar(-15 + i * 2, 5.05, .2, 3.0, .16, 'signw')
        rail(m, [(-W/2, 5.05, 1.0), (W/2, 5.05, 1.0)], 1.0, 'signw', 2.4)
        for i in range(5):
            person(m, 12 + i * 1.9, 5.05, .2, copper.SHIRTS[(i + 2) % 7], i % 2 == 0)
        flags(m, 21, -3, 6)


def flags(m, u, v, h, n=1):
    for i in range(n):
        x = u + i * 2.4
        m.beam((x, h - .2, v), (x, h + 6.4, v), .12, 'signw')
        for k in range(3):
            c = ('orange', 'cloth', 'teal')[(k + i) % 3]
            m.quad([(x + .06, h + 4.2 + k * .7, v), (x + 2.2, h + 4.0 + k * .7, v + .4), (x + 2.2, h + 4.7 + k * .7, v + .4), (x + .06, h + 4.9 + k * .7, v)], c)


def flagrow(m, far=False):
    """깃발 넷(9m)."""
    flags(m, -3.6, 0, 0, 4)


def gate(m, far=False):
    """광산 정문 겸 안내판(12m): 돌기둥 둘과 큰 나무판, 곡괭이 무늬."""
    for s in (-1, 1):
        stone(m, s * 5, -.4, 0, 2.0, 3.2, 2.0, 3 + s, far)
        stone(m, s * 5, 2.8, 0, 1.6, 2.6, 1.6, 6 + s, far)
    m.box(0, 3.4, 0, 9, 2.6, .5, 'plank', bottom=True)
    m.box(0, 3.2, 0, 9.4, .3, .7, 'beamw', bottom=True)
    m.box(0, 6.0, 0, 9.4, .3, .7, 'beamw', bottom=True)
    if not far:
        for s in (-1, 1):
            m.beam((-1.1 * s, 3.8, .36), (1.0 * s, 5.5, .36), .2, 'cloth', 4)
            m.quad([(s * .5, 5.75, .4), (s * 1.3, 5.7, .4), (s * 1.55, 4.8, .4), (s * 1.15, 5.35, .4)], 'cloth', (0, 0, 1))
        for x in (-3.3, 3.3):
            hull(m, x, 4.0, .3, (.75, 1.1, .2), 8, ('orange', 'cream'), 12)


def camp(m, far=False):
    """작업자 숙소(16m): 컨테이너 집 셋과 차양, 탁자."""
    for k, (u, h, v, c) in enumerate(((-4.4, 0, -2, 'wallc'), (3.4, 0, -2, 'teal'), (-1.6, 2.75, -2, 'orange'))):
        m.box(u, h, v, 7.2, 2.7, 2.8, c, bottom=h > 0)
        f = Wall(m, 'f', u, v + 1.4)
        f.rect(-1.9, h + 1.0, 1.7, 1.0, .04, ('p_pane', 'visor'))
        f.rect(1.6, h + 1.0, 1.7, 1.0, .04, ('p_pane', 'visor'))
        f.rect(0, h + .05, 1.0, 2.1, .04, 'signw')
        if not far:
            for i in range(9):
                f.rect(-3.4 + i * .85, h, .06, 2.7, .02, 'wallt' if c == 'wallc' else 'teald' if c == 'teal' else 'r_rust1')
    m.quad([(-8, 2.7, -.6), (6.8, 2.7, -.6), (6.8, 2.3, 2.6), (-8, 2.3, 2.6)], 'canvas', (0, 1, .1))
    for i in range(4):
        m.beam((-7.8 + i * 4.8, -.2, 2.5), (-7.8 + i * 4.8, 2.3, 2.5), .12, 'beamw')
    if not far:
        for u in (-4, 2.6):
            m.box(u, .7, 1.2, 1.8, .1, .9, 'plank', bottom=True)
            m.box(u, 0, 1.2, .2, .7, .2, 'plankd')
            person(m, u - .6, 0, 2.1, 'orange', hat='yellow')
            person(m, u + 1.3, 0, 1.1, 'blue', hat='white')


def fuel(m, far=False):
    """급유소(10m): 누운 기름통 둘과 주유기, 방유벽."""
    m.box(0, -.3, 0, 11, .7, 6.4, 'conc')
    n = 7 if far else 14
    for v in (-1.5, 1.2):
        ring = lambda u, r: [(u, 2.0 + r * cos(i * tau / n), v + r * sin(i * tau / n)) for i in range(n)]
        m.loft([ring(-4.4, .7), ring(-4.1, 1.15), ring(3.6, 1.15), ring(3.9, .7)], lambda j, i, v=v: ('cloth', 'signr')[int(j == 1 and (i % n) in (n // 4, n // 4 + 1))], True, caps=('teal', 'teal'))
        for u in (-2.8, 2.4):
            m.box(u, .4, v, .5, .8, 2.0, 'plate')
    if not far:
        rail(m, [(-5.3, .4, 3), (5.3, .4, 3), (5.3, .4, -3), (-5.3, .4, -3)], 1.0, 'yell', 2.6, True)
        m.box(4.9, .4, 2.0, .7, 1.7, .6, 'signr')


# ---- 작업장 소품 ----
def scaffold(m, far=False):
    """비계(12m, 네 단): 파이프, 나무 발판, 안전망, 사다리, 작업자."""
    W, n, F = 12, 5, 2.4
    for j in range(5):
        h = j * F
        for v in (-1.2, 0):
            if j:
                m.beam((-W/2, h, v), (W/2, h, v), .12, 's_silver', 3)
                m.beam((-W/2, h + 1, v), (W/2, h + 1, v), .09, 's_silver', 3) if v == 0 and not far and j < 5 else None
        if 0 < j:
            m.box(0, h, -.6, W, .1, 1.3, 'plank', bottom=True)
    for i in range(n):
        u = -W/2 + W * i / (n - 1)
        for v in (-1.2, 0):
            m.beam((u, -.3, v), (u, F * 4 + 1.1, v), .13, 's_silver', 3 if far else 4)
        if i < n - 1 and not far:
            for j in range(4):
                a, b = (0, 1) if (i + j) % 2 else (1, 0)
                m.beam((u + a * W/4, j * F, .02), (u + b * W/4, (j + 1) * F, .02), .08, 'yel', 3)
    m.quad([(-W/2, F * 2, .1), (-W/4, F * 2, .1), (-W/4, F * 4, .1), (-W/2, F * 4, .1)], 'orange')
    m.quad([(W/4, F, .1), (W/2, F, .1), (W/2, F * 3, .1), (W/4, F * 3, .1)], 'tealt')
    if not far:
        for u, j in ((-1.6, 2), (1.6, 3), (3.2, 4), (-3.6, 1)):
            person(m, u, j * F + .1, -.6, 'orange', j == 4, hat='yellow')
        ladder(m, 0, .3, 0, F * 4, (0, 1), 'yel')


def blast(m, far=False):
    """폭파 구역 표지(8m): 붉은 테 세모판, 폭발 무늬, 줄무늬 차단대, 폭약 상자, 경광등."""
    for u, h in ((-2.4, 2.0), (2.6, 1.7)):
        m.beam((u, -.3, -.1), (u, h, -.1), .16, 'signw')
        for q, c, d in ((1.25, 'signr', 0), (.98, 'yell', .03)):
            m.quad([(u - q, h - .3 + (1.25 - q) * .5, d), (u + q, h - .3 + (1.25 - q) * .5, d), (u, h - .3 + (1.25 - q) * .5 + q * 1.72, d)], c, (0, 0, 1))
        k = 8 if far else 14
        m.quad([(u + (.44 if i % 2 else .2) * sin(i * tau / k), h + .32 + (.44 if i % 2 else .2) * cos(i * tau / k), .06) for i in range(k)], 'blackp', (0, 0, 1))
        m.quad([(u - 1.25, h - .3, -.04), (u + 1.25, h - .3, -.04), (u, h + 1.86, -.04)], 's_mid', (0, 0, -1))
    for u in (-4.6, 0, 4.6):
        m.box(u, .75, .3, 3.4, .35, .1, 'signw', bottom=True)
        for i in range(4):
            m.quad([(u - 1.5 + i * .85, .75, .36), (u - 1.1 + i * .85, .75, .36), (u - .8 + i * .85, 1.1, .36), (u - 1.2 + i * .85, 1.1, .36)], 'signr', (0, 0, 1))
        for s in (-1.4, 1.4):
            m.beam((u + s, -.2, 0), (u + s, 1.2, .3), .09, 'plate', 3)
            m.box(u + s, 1.15, .3, .2, .28, .2, 'g_hot') if not far else None
    if not far:
        for i in range(3):
            m.box(-.6 + i * .75, 0, -1.6, .7, .5, .5, 'signr')
        m.box(-.2, .5, -1.6, .7, .5, .5, 'signr')


def lightmast(m, far=False):
    """이동식 조명탑(9m)."""
    m.box(0, .4, 0, 2.2, 1.2, 1.3, 'yel', 0 if far else .08, bottom=True)
    wheel(m, -.2, .4, .75, .4, .25, 1, 9, True)
    m.beam((.5, 1.5, 0), (.5, 8.6, 0), .16, 's_mid')
    for a in (-1, 1):
        for h in (8.2, 9.0):
            m.box(.5 + a * .55, h, .1, .8, .6, .25, 'plate', bottom=True)
            m.quad([(.5 + a * .55 - .34, h + .06, .24), (.5 + a * .55 + .34, h + .06, .24), (.5 + a * .55 + .34, h + .54, .24), (.5 + a * .55 - .34, h + .54, .24)], 'g_lamp', (0, 0, 1))


def tyres(m, far=False):
    """트럭 바퀴 더미(7m)."""
    n = 8 if far else 16
    for u, h, r in ((-2.4, 0, 1.6), (-2.4, 1.1, 1.6), (1.0, 0, 1.6), (1.0, 1.1, 1.5), (1.0, 2.2, 1.5)):
        m.tube(u, 0, [(h, r * .9), (h + .15, r), (h + .9, r), (h + 1.05, r * .85), (h + 1.05, r * .5), (h + .5, r * .45)], lambda j, i: 'blackp' if j > 3 else 'tyre', n, False, 'blackp')
    if not far:
        ring = lambda z, q: [(3.6 + q * cos(i * tau / n), 1.55 + q * sin(i * tau / n), z) for i in range(n)]
        m.loft([ring(-.4, 1.3), ring(-.2, 1.6), ring(.5, 1.6), ring(.7, 1.35), ring(.7, .8), ring(.2, .7)], 'tyre', False, caps=('blackp', 'hub'))


def showpad(m, far=False):
    """전시장 바닥(18m): 콘크리트 받침, 줄무늬 테, 설명판, 조명, 구경꾼."""
    m.box(0, -.4, 0, 18, .75, 11, 'conc')
    for i in range(18 if not far else 0):
        m.box(-8.5 + i, .1, 5.52, 1.0, .22, .06, 'blackp' if i % 2 else 'yell', bottom=True)
    for u in (-8.2, 8.2):
        m.box(u, .35, 4.8, .5, 1.0, .5, 'plate')
        m.quad([(u - .22, 1.36, 5.0), (u + .22, 1.36, 5.0), (u + .22, 1.36, 4.6), (u - .22, 1.36, 4.6)], 'g_lamp', (0, 1, 0))
    if not far:
        m.box(6.6, .35, 5.0, 1.8, .9, .2, 'teal')
        m.quad([(5.8, .55, 5.12), (7.4, .55, 5.12), (7.4, 1.15, 5.12), (5.8, 1.15, 5.12)], 'signw', (0, 0, 1))


def woodbridge(m, far=False):
    """도로 위 나무 다리(기둥 안쪽 폭 36m, 아래 높이 8.6m): 통나무 버팀목과 밧줄 난간, 광차 길."""
    h0, S = 8.7, 19.6
    for s in (-1, 1):
        for v in (S, S + 6.4, S + 12.8):
            top = h0
            for u in (-1, 1):
                m.beam((u * 2.7, -.4, s * v), (u * 1.4, top, s * v), .5, 'beamw', 4 if far else 6)
            for t in (.3, .62):
                q = 2.7 - 1.3 * t
                m.beam((-q - .3, top * t, s * v), (q + .3, top * t, s * v), .3, 'plankd')
            if not far:
                m.beam((-2.3, top * .3, s * v), (1.9, top * .62, s * v), .22, 'plankd')
                m.beam((2.3, top * .3, s * v), (-1.9, top * .62, s * v), .22, 'plankd')
        for u in (-1.4, 1.4):
            if not far:
                m.beam((u * 1.5, 1.6, s * S), (u * 1.1, top, s * (S + 6.4)), .24, 'plankd')
            m.beam((u, top - 3.0, s * S), (u, top + .1, s * (S - 6)), .34, 'beamw')          # 도로 쪽 빗버팀
    for u in (-1.5, 1.5):
        m.beam((u, h0 + .2, -33.5), (u, h0 + .2, 33.5), .6, 'beamw')
        m.beam((u, h0 + 2.9, -14), (u, h0 + 2.9, 14), .36, 'beamw')                          # 윗보
        for s in (-1, 1):
            m.beam((u, h0 + .4, s * 21), (u, h0 + 2.9, s * 14), .36, 'beamw')
        for i in range(5):
            v = -14 + i * 7
            m.beam((u, h0 + .4, v), (u, h0 + 2.9, v), .28, 'plankd')
            if i < 4 and not far:
                m.beam((u, h0 + .4, v), (u, h0 + 2.9, v + 7), .18, 'plankd', 3)
    n = 22 if far else 67
    r = random.Random(3)
    for i in range(n):
        v = -33.3 + 66.6 * (i + .5) / n
        m.box(0, h0 + .5, v, 3.9 + r.uniform(-.2, .2), .14, 66.6 / n * .88, ('plank', 'plankd', 'plank')[i % 3], bottom=True)
    if not far:
        for u in (-1.8, 1.8):
            for i in range(17):
                v = -33 + i * 66 / 16
                m.beam((u, h0 + .6, v), (u, h0 + 1.7, v), .13, 'beamw', 3)
                if i < 16 and abs(v + 2) > 15:
                    m.beam((u, h0 + 1.65, v), (u, h0 + 1.65, v + 66 / 16), .08, 'canvas', 3)
        for u in (-.5, .5):
            m.beam((u, h0 + .72, -33), (u, h0 + .72, 33), .1, 's_mid', 3)


def lookout(m, far=False):
    """협곡 전망대(8m): 나무 단, 난간, 망원경, 구경꾼."""
    for u in (-3.4, 3.4):
        for v in (-2.2, 2.2):
            m.beam((u, -.6, v), (u, 2.4, v), .3, 'beamw')
    m.box(0, 2.3, 0, 8, .25, 5.4, 'plank', bottom=True)
    if not far:
        rail(m, [(-3.9, 2.55, 2.6), (3.9, 2.55, 2.6), (3.9, 2.55, -2.6), (-3.9, 2.55, -2.6)], 1.0, 'beamw', 2, True)
        for i in range(7):
            m.box(4.3 + i * .4, 2.2 - i * .34, -1.4, .42, .1, 1.4, 'plankd', bottom=True)
        for i in range(5):
            person(m, -2.8 + i * 1.4, 2.55, .6 + .7 * (i % 2), copper.SHIRTS[i], i % 2 == 0)
    m.quad([(-4.2, 5.4, 2.8), (4.2, 5.4, 2.8), (4.2, 5.9, -2.8), (-4.2, 5.9, -2.8)], 'canvas', (0, 1, 0))
    for u in (-3.8, 3.8):
        for v in (-2.4, 2.4):
            m.beam((u, 2.5, v), (u, 5.6, v), .16, 'beamw')


def windpump(m, far=False):
    """바람개비 물펌프(11m)."""
    for i in range(4):
        a = (i + .5) * tau / 4
        m.beam((1.7 * sin(a), -.3, 1.7 * cos(a)), (.2 * sin(a), 9.6, .2 * cos(a)), .16, 's_mid', 3)
        b = (i + 1.5) * tau / 4
        for h in (2.6, 5.2) if not far else (4,):
            k = 1.7 - 1.5 * h / 9.6
            m.beam((k * sin(a), h, k * cos(a)), (k * sin(b), h, k * cos(b)), .1, 's_mid', 3)
    n = 8 if far else 14
    for i in range(n):
        a, b = i * tau / n, (i + .62) * tau / n
        m.quad([(.4 * sin(a), 9.8 + .4 * cos(a), .4), (1.9 * sin(a), 9.8 + 1.9 * cos(a), .5), (1.9 * sin(b), 9.8 + 1.9 * cos(b), .3), (.4 * sin(b), 9.8 + .4 * cos(b), .3)], ('signw', 'signr')[i % 2])
    m.quad([(0, 9.5, -.6), (0, 9.4, -2.6), (0, 10.6, -2.6), (0, 10.1, -.6)], 'teal')
    m.tube(2.8, 0, [(-.3, 1.2), (1.2, 1.2)], 'plankd', 8 if far else 12, False, 'p_sky')


# ---- 식물 ----
def leaf(m, a, b, c, w, lo, hi):
    """접힌 잎 하나: 밑 a, 가운데 b, 끝 c."""
    d = (c[0] - a[0], c[2] - a[2])
    l = math.hypot(*d) or 1
    s = (-d[1] / l * w, d[0] / l * w)
    for k in (-1, 1):
        m.quad([a, (b[0] + s[0] * k, b[1] + w * .35, b[2] + s[1] * k), c, (b[0], b[1] - w * .1, b[2])], (lo, hi), (0, 1, 0))


def agave_at(m, u, h, v, s, seed, n=11):
    r = random.Random(seed)
    for i in range(n):
        a, t = i * 2.4 + r.uniform(-.2, .2), .35 + .6 * i / n
        q = s * (1.15 - .4 * i / n)
        out, up = q * cos(t), q * sin(t) * 1.25
        leaf(m, (u, h, v), (u + out * .5 * cos(a), h + up * .62, v + out * .5 * sin(a)), (u + out * cos(a), h + up, v + out * sin(a)), .17 * s, 'agav0', 'agav1')


def agave(seed):
    """용설란 둘(홍보 그림의 뾰족한 잎)."""
    return lambda m, far=False: [agave_at(m, x, -.05, z, s, seed + k, 7 if far else 13) for k, (x, z, s) in enumerate(((0, 0, 1.7), (1.9, .5, 1.1)))]


def bush(seed, tones=('bush0', 'bush1')):
    """덤불: 뾰족한 잎다발을 겹친 초록 덩어리."""
    def make(m, far=False):
        r = random.Random(seed)
        for k, (u, v, s) in enumerate(((0, 0, 1.25), (1.3, .3, .9), (-1.1, .4, .8))[:2 if far else 3]):
            blob(m, u, s * .5, v, (s, s * .82, s * .95), seed * 5 + k, tones, 0 if far else 1, .24)
            for i in range(0 if far else 7):
                a, t = i * 2.4 + k, r.uniform(.7, 1.3)
                leaf(m, (u, s * .4, v), (u + s * .8 * cos(a), s * (.7 + .3 * t), v + s * .8 * sin(a)), (u + s * 1.3 * cos(a), s * (.75 + .5 * t), v + s * 1.3 * sin(a)), .24 * s, *tones)
    return make


def cactus(seed, H, arms):
    """기둥 선인장: 골이 진 몸통과 굽은 팔."""
    def make(m, far=False):
        n = 6 if far else 12
        def stem(pts, r0):
            rings = []
            for k, (u, h, v, q) in enumerate(pts):
                rings.append([(u + r0 * q * (1 if i % 2 or far else .8) * cos(i * tau / n), h, v + r0 * q * (1 if i % 2 or far else .8) * sin(i * tau / n)) for i in range(n)])
            m.loft(rings, lambda j, i: ('cact0', 'cact1') if i % 2 else 'cact0', False, caps=(False, 'cact1'))
        stem([(0, -.3, 0, .9), (0, H * .3, 0, 1), (0, H * .85, 0, .95), (0, H * .97, 0, .7), (0, H, 0, .3)], .42)
        for a, h, l, up in arms:
            x, z = cos(a), sin(a)
            m.beam((.3 * x, h, .3 * z), (l * x, h + .15, l * z), .5, 'cact0', 4 if far else 6)
            stem([(l * x, h - .1, l * z, .7), (l * x, h + .3, l * z, 1), (l * x, h + up * .85, l * z, .95), (l * x, h + up, l * z, .35)], .28)
        if not far:
            blob(m, 0, H + .05, 0, (.16, .12, .16), seed, ('bloom', 'bloom'), 0, .1)
    return make


def pear(m, far=False):
    """부채 선인장 무더기(2.4m)."""
    r = random.Random(6)
    n = 6 if far else 9
    def pad(u, h, v, s, a):
        for k in (-1, 1):
            m.quad([(u + s * .62 * sin(i * tau / n) * cos(a) + k * .06 * sin(a), h + s * (.82 + .9 * -cos(i * tau / n)) , v + s * .62 * sin(i * tau / n) * sin(a) - k * .06 * cos(a)) for i in range(n)], ('cact0', 'cact1'), (sin(a) * k, 0, -cos(a) * k))
    for i in range(5):
        u, v, a = r.uniform(-1.2, 1.2), r.uniform(-.6, .6), r.uniform(-.9, .9)
        pad(u, -.1, v, .7, a)
        pad(u + .3 * cos(a), 1.0, v, .52, a + .6)
        if not far:
            pad(u - .35 * cos(a), .95, v, .45, a - .7)
            blob(m, u + .3 * cos(a), 1.95, v, (.1, .1, .1), i, ('bloom', 'bloom'), 0, .1)


def juniper(seed):
    """비틀린 향나무(4.5m)."""
    def make(m, far=False):
        r = random.Random(seed)
        for a, b in (((0, -.3, 0), (.4, 1.5, .1)), ((.4, 1.5, .1), (-.2, 2.7, -.2)), ((.4, 1.5, .1), (1.5, 2.4, .5))):
            m.beam(a, b, .3, 'beamw', 4 if far else 5)
        for i, (u, h, v, s) in enumerate(((-.3, 3.1, -.2, 1.5), (1.6, 2.7, .5, 1.1), (.4, 3.9, .2, 1.05), (-1.3, 2.4, .5, .8))[:2 if far else 4]):
            blob(m, u, h, v, (s, s * .7, s * .95), seed * 9 + i, ('juni0', 'juni1'), 0 if far else 1, .26)
    return make


# ---- 작은 장식(한꺼번에 끌 수 있는 것) ----
def straw(seed):
    """마른 풀 무더기."""
    def make(m):
        r = random.Random(seed)
        for k in range(12):
            u, v, h, a = r.uniform(-1.3, 1.3), r.uniform(-.7, .7), r.uniform(.35, .85), r.random() * pi
            for s in (0, 1.4):
                e = (cos(a + s) * .13, sin(a + s) * .13)
                m.quad(((u - e[0], -.05, v - e[1]), (u + e[0], -.05, v + e[1]), (u + r.uniform(-.25, .25), h, v + r.uniform(-.2, .2))), ('str0', 'str1') if k % 4 else ('bush0', 'str1'))
    return make


def pebbles(m):
    for k, (u, v, s) in enumerate(((-1.2, 0, .42), (0, .4, .3), (.7, -.2, .5), (1.7, .3, .26), (-.4, -.5, .22))):
        hull(m, u, -.05, v, (s, s, s), 700 + k, (LOAD[k % 3], 'top'), 8)


def crew(m):
    """안전모와 형광 조끼의 작업자 넷."""
    for u, v, c, h in ((-1.6, 0, 'orange', 'yellow'), (-.6, .5, 'yell', 'white'), (.8, 0, 'orange', 'yellow'), (1.7, .4, 'yell', 'white')):
        person(m, u, 0, v, c, .5 < u < 1, hat=h)


def cones(m):
    for i in range(5):
        u = -4 + i * 2
        m.box(u, 0, 0, .5, .06, .5, 'blackp')
        m.tube(u, 0, [(.05, .2), (.32, .13), (.48, .1), (.72, .04)], lambda j, i: 'signw' if j == 1 else 'orange', 7, False)


def cratesq(m):
    for u, h, v, s, c in ((-1.4, 0, 0, 1.4, 'plank'), (.2, 0, .1, 1.3, 'teal'), (-.7, 1.4, 0, 1.1, 'plank'), (1.7, 0, -.1, 1.1, 'plankd')):
        m.box(u, h, v, s, s, s, c)
        for t in (.02, s - .14):
            m.box(u, h + t, v + s/2, s + .06, .12, .08, 'beamw', bottom=True)


def drumsq(m):
    for i, (u, v) in enumerate(((-1.3, 0), (-.6, .5), (.1, -.1), (.8, .4))):
        c = ('teal', 'signr', 'yel', 'teal')[i]
        m.tube(u, v, [(0, .3), (.3, .3), (.34, .32), (.38, .3), (.88, .3)], c, 9, False, 'plate')


def pole(m):
    """나무 전봇대(9m)와 등."""
    m.tube(0, 0, [(-.3, .16), (9, .11)], 'beamw', 6)
    m.box(0, 8.2, 0, 2.6, .18, .18, 'plankd', bottom=True)
    for u in (-1.1, 0, 1.1):
        m.box(u, 8.38, 0, .14, .24, .14, 'signw')
    m.beam((0, 6.8, 0), (0, 7.1, 1.3), .09, 'plate', 3)
    m.tube(0, 1.3, [(6.75, .42), (6.95, .3), (7.15, .08)], 'teal', 8, False)
    m.quad(copper.ring_at(0, 1.3, .36, 6.74, 8), 'g_lamp', (0, -1, 0))


PAIRS = dict(digger=excavator(1., 1., 1., 0), diggerdig=excavator(1., .7, 1., 1.), shovel=excavator(2.1, .55, 1.35, .35), hauler=hauler(True), haulerempty=hauler(False), loader=loader, dozer=dozer, drill=drill, tanker=tanker,
             pickupw=pickup('cloth'), pickupo=pickup('orange'), conveyor=conveyor, conveyorup=conveyorup, conveyorbridge=conveyorbridge, crusher=crusher, silos=silos, screener=screener, headframe=headframe,
             office=office, workshop=workshop, watertower=watertower, stand=stand, pit=pit, gate=gate, camp=camp, fuel=fuel, flagrow=flagrow, scaffold=scaffold, blast=blast, lightmast=lightmast, tyres=tyres, showpad=showpad,
             woodbridge=woodbridge, lookout=lookout, windpump=windpump, agavea=agave(3), busha=bush(4), bushb=bush(9, ('juni0', 'bush1')), cactusa=cactus(1, 5.6, ((.3, 2.2, 1.2, 2.2), (3.4, 2.9, 1.0, 1.5))), cactusb=cactus(2, 4.2, ((2.8, 1.7, .95, 1.5),)),
             cactusc=cactus(3, 6.6, ((0, 2.8, 1.3, 2.4), (2.2, 2.2, 1.1, 1.8), (4.2, 3.6, 1.1, 1.6))), pear=pear, juniper=juniper(5))
TRIM = dict(strawa=straw(1), strawb=straw(2), pebbles=pebbles, crew=crew, cones=cones, cratesq=cratesq, drumsq=drumsq, pole=pole)
