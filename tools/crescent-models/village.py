"""절벽 마을: 흰 벽과 주황 지붕 집, 예배당, 계단, 꽃 덩굴 담, 정자. 정면 +v, 바닥 h=0."""
import math, random
from parts import blob, rail, person
from plants import puff

SHUT = ('sea', 'sea', 'olive', 'sky')


def gable(m, u, h, v, w, d, rise, color, over=.45, wall='lime'):
    """용마루가 u 방향인 맞배지붕과 처마 밑 그늘."""
    a, b, e = u - w/2 - over, u + w/2 + over, d/2 + over
    n = max(3, round(w / 1.1))
    for s in (-1, 1):
        for i in range(n):                                 # 기왓골: 두 색을 번갈아
            x, y = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
            m.quad([(x, h - .16, v + s * e), (y, h - .16, v + s * e), (y, h + rise, v), (x, h + rise, v)], color if i % 2 else color + '2' if color == 'tile' else color, (0, 1, s))
        m.quad([(a, h - .16, v + s * e), (b, h - .16, v + s * e), (b, h - .4, v + s * e), (a, h - .4, v + s * e)], 'tile3', (0, 0, s))
        x = u + s * w/2
        m.quad([(x, h - .02, v - d/2), (x, h - .02, v + d/2), (x, h + rise * .93, v)], wall, (s, 0, 0))
        m.quad([(a, h - .4, v + s * e), (b, h - .4, v + s * e), (b, h - .1, v + s * d/2), (a, h - .1, v + s * d/2)], 'fort3', (0, -1, 0))
    m.box(u, h + rise - .1, v, w + 2 * over, .22, .3, 'tile3')


def hip(m, u, h, v, w, d, rise, color='tile', over=.5):
    e, q = over, min(w, d) * .46
    r = [(u - w/2 - e, h, v - d/2 - e), (u + w/2 + e, h, v - d/2 - e), (u + w/2 + e, h, v + d/2 + e), (u - w/2 - e, h, v + d/2 + e)]
    p, k = ((u - max(.05, w/2 - q), h + rise, v), (u + max(.05, w/2 - q), h + rise, v)) if w >= d else ((u, h + rise, v), (u, h + rise, v))
    m.box(u, h - .28, v, w + 2 * e, .28, d + 2 * e, 'tile3', bottom=True)
    m.quad([r[3], r[2], k, p], color, (0, 1, 1)); m.quad([r[1], r[0], p, k], color, (0, 1, -1)); m.quad([r[0], r[3], p], color + '2', (-1, 1, 0)); m.quad([r[2], r[1], k], color + '2', (1, 1, 0))


def window(m, u, h, v, w, H, shut, r, box=True):
    m.box(u, h, v - .12, w, H, .16, ('pane', 'panel'))
    m.box(u, h - .14, v + .06, w + .3, .14, .3, 'cream'); m.box(u, h + H, v + .04, w + .3, .16, .2, 'cream')
    if shut:
        for s in (-1, 1):
            m.box(u + s * (w * .78), h, v + .05, w * .5, H, .1, shut)
    if box and r.random() < .5:
        m.box(u, h - .1, v + .3, w, .2, .34, 'tile3'); m.box(u, h + .1, v + .3, w * .95, .26, .34, r.choice(('pink', 'red', 'pine1', 'yellow')))


def door(m, u, h, v, w, H, color):
    """둥근 위 문"""
    n = 6
    arc = [(u + w/2 * math.cos(math.pi * i / n), h + H - w/2 + w/2 * math.sin(math.pi * i / n), v + .05) for i in range(n + 1)]
    m.quad([(u - w/2, h, v + .05), (u + w/2, h, v + .05)] + arc, color, (0, 0, 1))
    for i in range(n):
        a, b = arc[i], arc[i + 1]
        o = lambda p: (u + (p[0] - u) * 1.28, h + H - w/2 + (p[1] - h - H + w/2) * 1.28, v + .1)
        m.quad([a[:2] + (v + .1,), b[:2] + (v + .1,), o(b), o(a)], 'cream', (0, 0, 1))


def vine(m, u, h, v, w, H, seed, colors=('pine2', 'pink', 'pink')):
    """벽을 타고 오르는 꽃 덩굴"""
    r = random.Random(seed)
    for i in range(int(w * H / 1.5) + 3):
        q = r.uniform(.3, .62)
        x, y = u + r.uniform(-.5, .5) * w, h + H * (1 - r.random() ** 1.5 * .95)
        with m.moved(x, y, v + .08):
            c = r.choice(colors)
            m.loft([[(q * k * math.cos(a), q * k * .8 * math.sin(a), z) for a in (i * math.tau / 6 for i in range(6))] for z, k in ((0, 1), (q * .5, .5))], c, False, caps=(False, c))


def cottage(W, D, floors, seed, wall='lime', roof='gable', shut='sea', wing=0, terrace=False, creeper=False, tower=False):
    def f(m):
        r = random.Random(seed)
        fh, z = 3., D/2
        H = floors * fh + .3
        m.box(0, -1.4, 0, W + .3, 1.7, D + .3, 'fort2'); m.box(0, .3, 0, W, H - .3, D, wall)
        n = max(2, round(W / 3.1))
        gate = r.randrange(n)
        for k in range(floors):
            for i in range(n):
                u = -W/2 + W * (i + .5) / n
                if k == 0 and i == gate:
                    door(m, u, .3, z, 1.25, 2.4, shut or 'wood'); m.box(u, 0, z + .5, 1.9, .3, 1., 'fort1')
                else:
                    window(m, u, 1.2 + k * fh, z, .95, 1.35, shut, r)
            for s in (-1, 1):
                for q in (-.24, .24):
                    if r.random() < .75:
                        m.box(s * W/2, 1.2 + k * fh, q * D, .12, 1.25, .9, ('pane', 'panel')); m.box(s * (W/2 + .05), 1.06 + k * fh, q * D, .16, .14, 1.2, 'cream')
        if roof == 'gable':
            gable(m, 0, H, 0, W, D, D * .27, 'tile', wall=wall)
        elif roof == 'hip':
            hip(m, 0, H, 0, W, D, 1.5 + D * .14)
        else:                                              # 옥상 마당
            for s in (-1, 1):
                m.box(s * (W/2 - .12), H, 0, .28, .9, D, wall); m.box(0, H, s * (D/2 - .12), W, .9, .28, wall)
            m.box(0, H, 0, W - .3, .06, D - .3, 'tile2')
            for u in (-W * .3, 0, W * .3):
                m.beam((u, H, -D * .3), (u, H + 2.5, -D * .3), .14, 'plank'); m.beam((u, H, D * .25), (u, H + 2.5, D * .25), .14, 'plank'); m.beam((u, H + 2.55, -D * .38), (u, H + 2.55, D * .34), .12, 'plank')
            for q in range(6):
                m.beam((-W * .36, H + 2.68, -D * .34 + q * D * .13), (W * .36, H + 2.68, -D * .34 + q * D * .13), .09, 'plank', 3)
            with m.moved(-W * .1, H + 2.6, 0):
                puff(m, 0, 0, 0, W * .2, .7, ('pine2', 'pink', 'pink'), r, 7)
        m.box(W * .3, H + .2, -D * .16, .8, D * .27 + 1.1, .8, wall); m.box(W * .3, H + D * .27 + 1.25, -D * .16, 1.05, .18, 1.05, 'tile3')
        if wing:                                           # 옆으로 붙은 낮은 채
            w = W * .55
            u = wing * (W/2 + w/2 - .1)
            m.box(u, -1.4, -.6, w, 4.6, D * .76, wall); gable(m, u, 3.2, -.6, w, D * .76, 1.5, 'tile', .35, wall)
            window(m, u, 1.1, -.6 + D * .38, 1.1, 1.3, shut, r)
        if terrace:                                        # 정면 난간 마당과 파라솔
            m.box(0, -1.4, z + 2, W * .9, 1.55, 4, 'fort1'); rail(m, [(-W * .44, .15, z + .3), (-W * .44, .15, z + 3.9), (0, .15, z + 3.9), (W * .44, .15, z + 3.9), (W * .44, .15, z + .3)], .95, 'lime', .07)
            m.box(-W * .22, .15, z + 2.4, 1., .75, 1., 'plank'); m.beam((-W * .22, .15, z + 2.4), (-W * .22, 2.7, z + 2.4), .07, 'lime', 4)
            m.tube(-W * .22, z + 2.4, [(2.2, 1.5), (2.8, .05)], lambda j, i: ('yellow', 'lime')[i % 2], 8, False)
            person(m, W * .16, .15, z + 2.8, r)
        if floors > 1 and not terrace:                     # 발코니
            u = -W/2 + W * ((gate + 1) % n + .5) / n
            m.box(u, .3 + fh - .05, z + .6, 2.6, .16, 1.2, 'cream'); rail(m, [(u - 1.25, fh + .4, z + .1), (u - 1.25, fh + .4, z + 1.15), (u + 1.25, fh + .4, z + 1.15), (u + 1.25, fh + .4, z + .1)], .9, shut or 'wood', .06)
        if creeper:
            vine(m, W * .3, .4, z, W * .3, H * .8, seed)
        if tower:
            m.box(-W/2 + 1.6, 0, -D/2 + 1.6, 3.4, H + 3.6, 3.4, wall); hip(m, -W/2 + 1.6, H + 3.6, -D/2 + 1.6, 3.4, 3.4, 1.8)
            m.box(-W/2 + 1.6, H + 1.6, -D/2 + 3.32, 1., 1.3, .1, 'pane')
    return f


def cottage_far(W, D, floors, seed, wall='lime', roof='gable', shut='sea', wing=0, terrace=False, creeper=False, tower=False):
    def f(m):
        H, z = floors * 3. + .3, D/2
        m.box(0, -1.4, 0, W, H + 1.4, D, wall)
        n = max(2, round(W / 3.1))
        for k in range(floors):
            for i in range(n):
                m.box(-W/2 + W * (i + .5) / n, 1.2 + k * 3, z, 1.1, 1.4, .08, 'pane')
        if roof == 'flat':
            m.box(0, H, 0, W, .8, D, wall); m.box(-W * .1, H + 2.5, 0, W * .6, .5, D * .5, 'pink')
        else:
            hip(m, 0, H, 0, W, D, 1.5 + D * .14)
        if wing:
            u = wing * (W/2 + W * .27)
            m.box(u, -1.4, -.6, W * .55, 4.6, D * .76, wall); hip(m, u, 3.2, -.6, W * .55, D * .76, 1.5)
        if tower:
            m.box(-W/2 + 1.6, 0, -D/2 + 1.6, 3.4, H + 3.6, 3.4, wall); hip(m, -W/2 + 1.6, H + 3.6, -D/2 + 1.6, 3.4, 3.4, 1.8)
        if terrace:
            m.box(0, -1.4, z + 2, W * .9, 2.2, 4, 'fort1')
    return f


def chapel(m, lite=False):
    """푸른 둥근 지붕과 종탑이 있는 예배당 20m"""
    r = random.Random(2)
    m.box(0, -1.6, 0, 10.6, 1.9, 15.6, 'fort2'); m.box(0, .3, 0, 10, 6.6, 15, 'lime')
    with m.moved(0, 0, 0, math.pi / 2):
        gable(m, 0, 6.9, 0, 15, 10, 3., 'tile')
    m.tube(0, -3.4, [(8, 3.5), (10.8, 3.5), (11, 3.8), (11.3, 3.5)], 'lime', 8 if lite else 14)
    m.tube(0, -3.4, [(11.3, 3.5), (12.8, 3.1), (14, 2.2), (14.7, 1), (15, .1)], 'sea', 8 if lite else 14)
    m.box(-6.6, -1.6, 5, 3.6, 14.6, 3.6, 'lime'); m.box(-6.6, 13, 5, 4.2, .35, 4.2, 'cream')
    for s in (-1, 1):
        for t in (-1, 1):
            m.box(-6.6 + s * 1.45, 13.3, 5 + t * 1.45, .6, 2.6, .6, 'lime')
    m.box(-6.6, 15.9, 5, 4, .35, 4, 'cream'); hip(m, -6.6, 16.25, 5, 3.5, 3.5, 2.6)
    if lite:
        return m.box(0, .3, 7.55, 2, 3.4, .1, 'wood')
    m.tube(-6.6, 5, [(14, .7), (14.5, .55), (15.2, .35), (15.4, .1)], 'brass', 8)
    door(m, 0, .3, 7.5, 2.2, 3.7, 'wood')
    n = 12
    m.quad([(1.05 * math.cos(i * math.tau / n), 5.9 + 1.05 * math.sin(i * math.tau / n), 7.56) for i in range(n)], 'cream', (0, 0, 1)); m.quad([(.8 * math.cos(i * math.tau / n), 5.9 + .8 * math.sin(i * math.tau / n), 7.6) for i in range(n)], 'pane', (0, 0, 1))
    for s in (-1, 1):
        for k in range(4):
            m.box(s * 5, 2.4, -5 + k * 3.2, .14, 2.4, .9, ('pane', 'panel')); m.box(s * 5.05, 2.25, -5 + k * 3.2, .3, .16, 1.3, 'cream')
        m.box(s * 2.2, .3, 8.2, .9, .6, .9, 'tile3'); puff(m, s * 2.2, .9, 8.2, .6, 1., ('pine2', 'pine1', 'pink'), r, 6)
    for k in range(3):
        m.box(0, -.35 + k * .22, 9.2 - k * .4, 4.6 - k * .4, .22, 2.4 - k * .5, 'fort1')


def stairs(H=11., W=2.6, seed=1, lite=False):
    """바위벽에 붙어 옆으로 오르는 돌계단(두 번 꺾임). 위쪽 끝이 -v."""
    def f(m):
        r = random.Random(seed)
        runs = [(-7, 6.5, 0, H * .5, 1.5), (6.5, -7, H * .5, H, -1.4)]
        for a, b, h0, h1, v in runs:
            n = 4 if lite else 11
            for i in range(n):
                x, h = a + (b - a) * (i + .5) / n, h0 + (h1 - h0) * (i + 1) / n
                m.box(x, h0 - 1.4, v, abs(b - a) / n + .02, h - h0 + 1.4, W, r.choice(('fort1', 'fort1', 'lime')))
            if not lite:
                for q in range(6):
                    x, h = a + (b - a) * q / 5, h0 + (h1 - h0) * q / 5
                    m.beam((x, h, v + W/2 - .15), (x, h + 1.15, v + W/2 - .15), .12, 'lime')
                m.beam((a, h0 + 1.15, v + W/2 - .15), (b, h1 + 1.15, v + W/2 - .15), .13, 'lime')
        m.box(7.8, -1.4, 0, 2.8, H * .5 + 1.4, 5.6, 'fort2')
        m.box(-8.4, H * .5, -1.4, 2.8, H * .5, 2.6, 'fort2')
        if not lite:
            for k in range(4):
                m.tube(7.2 + k % 2 * 1.4, -1.8 + k * 1.2, [(H * .5, .28), (H * .5 + .5, .36)], 'tile3', 6); puff(m, 7.2 + k % 2 * 1.4, H * .5 + .45, -1.8 + k * 1.2, .42, .6, ('pine2', 'pink', 'red'), r, 6)
            vine(m, -1, .4, 2.75, 6, H * .28, seed)
    return f


def wall_vine(L=14., H=2.4, seed=1, lite=False):
    """흰 담과 흘러내리는 꽃 덩굴. 집 앞마당 끝에 놓는다."""
    def f(m):
        r = random.Random(seed)
        m.box(0, -1.2, 0, L, H + .2, .6, 'fort2'); m.box(0, H - 1, 0, L + .2, .22, .8, 'cream')
        for i in range(3 if lite else 9):
            u = -L/2 + L * (i + r.uniform(.2, .8)) / (3 if lite else 9)
            q = r.uniform(.7, 1.15) * (1.7 if lite else 1)
            puff(m, u, H - 1.3, .25, q, 1., ('pine2', 'pink', 'pink') if (i + seed) % 3 else ('pine2', 'violet', 'pink'), r, 6)
            if not lite:
                puff(m, u + .3, H - 2.6, .55, q * .75, 1.3, ('pine2', 'pink', 'pink'), r, 6)
    return f


def pergola(m):
    """나무 정자와 꽃 지붕, 탁자"""
    r = random.Random(6)
    m.box(0, -1, 0, 9, 1.15, 6, 'fort1')
    for u in (-4, 0, 4):
        for v in (-2.5, 2.5):
            m.box(u, .15, v, .32, 2.9, .32, 'lime')
    for v in (-2.5, 2.5):
        m.box(0, 3.05, v, 9.4, .24, .24, 'plank')
    for k in range(9):
        m.box(-4.4 + k * 1.1, 3.28, 0, .16, .18, 6.4, 'plank')
    for k in range(9):
        puff(m, r.uniform(-4, 4), 3.3, r.uniform(-2.4, 2.8), r.uniform(.7, 1.2), .7, ('pine2', 'pink', 'violet' if k % 3 == 0 else 'pink'), r, 6)
    for u in (-2, 2):
        m.box(u, .15, 0, 1.7, .75, .9, 'plank'); m.box(u, .15, -1, 1.7, .45, .4, 'plank'); m.box(u, .15, 1, 1.7, .45, .4, 'plank'); person(m, u, .5, 1, r, True)


KINDS = {
    'cot-a': dict(W=9.5, D=7.5, floors=2, seed=1, shut='sea', creeper=True), 'cot-b': dict(W=7.5, D=7., floors=2, seed=2, roof='hip', shut='olive', wing=1),
    'cot-c': dict(W=11., D=8., floors=2, seed=3, roof='flat', shut='sky', terrace=True), 'cot-d': dict(W=8., D=7.5, floors=3, seed=4, wall='cream', shut='olive', creeper=True),
    'cot-e': dict(W=12.5, D=8., floors=1, seed=5, shut='sea', terrace=True, wing=-1), 'cot-f': dict(W=9., D=8., floors=2, seed=6, wall='ochre', roof='hip', shut='sea', tower=True),
    'cot-g': dict(W=14., D=9., floors=3, seed=7, roof='hip', shut='sky', creeper=True, tower=True), 'cot-h': dict(W=7., D=6.5, floors=1, seed=8, shut='olive'),
}
VILLAGE = {**{n: cottage(**k) for n, k in KINDS.items()}, **{n + '-far': cottage_far(**k) for n, k in KINDS.items()},
           'chapel': chapel, 'chapel-far': lambda m: chapel(m, True), 'stairs-a': stairs(), 'stairs-a-far': stairs(lite=True),
           'vine-a': wall_vine(), 'vine-b': wall_vine(10, 2.4, 2), 'vine-a-far': wall_vine(lite=True), 'vine-b-far': wall_vine(10, 2.4, 2, True), 'pergola': pergola}
