"""컨테이너 항구와 출발 구간: 안벽 크레인, 야적장 크레인, 컨테이너 더미, 트럭, 대형 컨테이너선, 피트, 관중석, 문형 구조물."""
import math, random
from parts import *


def sts_crane(m, lite=False):
    """안벽 크레인. 바다가 -v, 뭍이 +v. 붐은 바다 쪽으로 나간다."""
    A, B, H = 13., 11., 36.
    sides = 4
    for u in (-A, A):
        for v in (-B, B):
            m.beam((u, 1.6, v), (u * .82, H, v * .86), 1.7, 'crane', sides)
            m.box(u, 0, v, 5.2, 1.7, 1.9, 'dark')
            if not lite:
                for k in (-1.7, -.6, .6, 1.7):
                    m.wheel(u + k, .45, v + 1.05, .45, .25, 8, 0)
        m.beam((u * .92, 15, -B * .93), (u * .92, 15, B * .93), 1.3, 'crane', sides)
        m.beam((u * .9, 16, -B * .92), (u * .83, H - 1, B * .86), .8, 'cranedk', sides)
    for v in (-B, B):
        m.beam((-A * .92, 15, v * .94), (A * .92, 15, v * .94), 1.3, 'crane', sides)
        m.beam((-A * .82, H, v * .86), (A * .82, H, v * .86), 1.8, 'crane', sides)
    for u in (-3.6, 3.6):                                  # 붐
        m.beam((u, H + 1.2, 25), (u, H + 1.2, -52), 1.9, 'crane', sides)
        m.beam((u, H + 1, -9.5), (u * .6, H + 17, -7), 1.1, 'crane', sides)
        m.beam((u, H + 1, 9), (u * .6, H + 17, -7), 1., 'crane', sides)
        for v in (-30, -50):
            m.beam((u * .6, H + 17, -7), (u, H + 1.8, v), .32, 'cranedk', 3)
        m.beam((u * .6, H + 17, -7), (u, H + 1.8, 23), .32, 'cranedk', 3)
    m.beam((-2.4, H + 17, -7), (2.4, H + 17, -7), 1.2, 'crane', sides)
    for v in ((-52, -26, 0, 25) if lite else range(-52, 26, 7)):
        m.beam((-3.6, H + 1.2, v), (3.6, H + 1.2, v), .6, 'cranedk', sides)
    m.box(0, H + 2.2, 15, 7.5, 4.2, 9, 'cream', bevel=0 if lite else .2)
    m.box(0, H + 6.4, 15, 7.9, .3, 9.4, 'cranedk')
    m.box(0, H - 2.6, -20, 3, 2.6, 3.2, 'cream'); m.box(0, H - 2, -21.62, 2.6, 1.5, .1, 'glass')
    for u in (-1.6, 1.6):
        m.beam((u, H - 1, -26), (u, 21, -26), .12, 'dark', 3)
    m.box(0, 20.2, -26, 12.4, .8, 2.5, 'yellow')
    container(m, 0, 17.6, -26, 'teal', not lite)
    if not lite:                                           # 계단
        for k in range(7):
            s = 1 if k % 2 else -1
            m.beam((A + 1.7, 1.6 + k * 4.6, -4 * s), (A + 1.5, 6.2 + k * 4.6, 4 * s), .5, 'cream')
            m.box(A + 1.6, 6 + k * 4.6, 4.6 * s, 1.6, .15, 1.6, 'steel')
        rail(m, [(-3.9, H + 2.2, z) for z in range(-50, 10, 12)], 1.1, 'yellow', .12, mid=False)
        rail(m, [(3.9, H + 2.2, z) for z in range(-50, 10, 12)], 1.1, 'yellow', .12, mid=False)


def yard_crane(m, lite=False):
    """야적장 크레인: 컨테이너 더미를 타고 넘는다. u 방향이 레일."""
    H = 17
    for v in (-10, 10):
        for u in (-4, 4):
            m.beam((u, 1.2, v), (u * .55, H, v), .85, 'yellow')
            m.box(u, 0, v, 3, 1.2, 1., 'dark')
        m.beam((-4, 3, v), (4, 3, v), .7, 'yellow')
        m.beam((-3.1, 8, v), (2.4, H - 1, v), .4, 'yellow')
    for u in (-2.2, 2.2):
        m.beam((u, H + .6, -12.5), (u, H + .6, 12.5), 1.2, 'yellow')
    m.box(0, H + 1.2, 2, 5.6, 1.9, 3.6, 'cream'); m.box(1.2, H - 2.3, 4.9, 1.9, 2.1, 2, 'cream'); m.box(1.2, H - 1.8, 5.92, 1.6, 1.3, .08, 'glass')
    for u in (-1, 1):
        m.beam((u, H, 1), (u, 12.6, 1), .1, 'dark', 3)
    m.box(0, 12.1, 1, 12.3, .5, 2.4, 'rust')
    container(m, 0, 9.5, 1, 'orange', not lite)


def stack(cols, rows, tiers, seed, ribs=True):
    """컨테이너 더미. cols=길이 방향 칸, rows=폭 방향 줄. 보이는 면만 만든다."""
    def f(m):
        r = random.Random(seed)
        h = [[max(1, min(tiers, tiers - (r.random() < .4) - (r.random() < .25))) for _ in range(rows)] for _ in range(cols)]
        for i in range(cols):
            for j in range(rows):
                for k in range(h[i][j]):
                    c = r.choice(BOX)
                    if 0 < i < cols - 1 and 0 < j < rows - 1 and k < h[i][j] - 1:
                        continue
                    u, v = (i - (cols - 1) / 2) * 12.6, (j - (rows - 1) / 2) * 2.62
                    face = [s for s, jj in ((-1, j - 1), (1, j + 1)) if not (0 <= jj < rows and h[i][jj] > k)]
                    ends = any(not (0 <= ii < cols and h[ii][j] > k) for ii in (i - 1, i + 1))
                    detail = ribs and j == rows - 1 and k < 3
                    container(m, u, k * 2.6, v, c, detail, roof=k == h[i][j] - 1, ends=ends, sides=face)
                    if detail and r.random() < .6:                 # 꾸민 표시(글자 없음)
                        m.box(u - 3.4, k * 2.6 + 1.3, v + 1.22, 3.2, .6, .03, 'white'); m.box(u - 5.2, k * 2.6 + 1.1, v + 1.22, .9, .9, .03, 'yellow')
    return f


def port_truck(m, load='red'):
    """트랙터 + 컨테이너 섀시, +v 가 앞"""
    m.box(0, .75, 5.8, 2.4, .35, 5.2, 'dark')
    m.box(0, 1.1, 6.6, 2.4, 1.15, 3., 'orange', bevel=.08)
    tier(m, [(2.25, -1.15, 1.15, 5.1, 8.05), (3.05, -1.08, 1.08, 5.1, 7.7), (3.2, -1.05, 1.05, 5.1, 7.6)], ['glass', 'orange'])
    m.box(0, .55, 8.15, 2.5, .5, .25, 'white')
    for u in (-.85, .85):
        m.box(u, 1.2, 8.12, .4, .3, .08, 'lamp')
    m.box(0, 1.05, -1.8, 2.4, .3, 12.6, 'dark')
    for v in (6.9, 4., 2.9, -4.4, -5.7, -7.):
        for s in (-1, 1):
            m.wheel(s * 1.08, .52, v, .52, .42, 10, s)
    m.box(0, 1.35, -1.8, 2.44, 2.59, 12.19, load)
    for s in (-1, 1):
        for k in range(12):
            m.box(s * 1.24, 1.5, -7.4 + k * 1.02, .05, 2.3, .4, load)


def forklift(m):
    m.box(0, .5, 0, 2.6, 1.4, 5.2, 'yellow', bevel=.1); m.box(0, 1.9, -1.7, 2.4, .8, 1.6, 'dark')
    tier(m, [(1.9, -1, 1, -.7, 1.3), (3.2, -.9, .9, -.6, 1), (3.35, -.95, .95, -.7, 1.1)], ['glass', 'yellow'])
    for s in (-1, 1):
        m.beam((s * .8, .4, 2.9), (s * .8, 7, 2.9), .25, 'dark'); m.wheel(s * 1.4, .85, 1.7, .85, .5, 10, s); m.wheel(s * 1.4, .65, -1.8, .65, .45, 10, s)
    m.box(0, 5, 3.4, 5.8, .5, .7, 'yellow'); m.box(0, 2.6, 3.9, 6.06, 2.4, 2.4, 'blue')


def ship(m, lite=False):
    """대형 컨테이너선, 길이 176m. 뱃머리 +v."""
    L, B, H = 176., 27., 12.
    d = hull(m, L, B, H, color='navy', stripe='navy', boot='boot', deck='steel', sheer=.1, rake=.07, full=.78, low=-1.2, n=9 if not lite else 7, wall=1.1, stern=.94)
    for s in (-1, 1):
        m.box(s * 13.45, 9.6, -8, .12, .7, 118, 'white')
    r = random.Random(77)
    bays = [-58 + i * 13.4 for i in range(10)]
    for i, z in enumerate(bays):
        if i == 2:
            continue
        top = 3 + (i % 3 != 0) + (i in (5, 6)) - (i == 9) * 2
        for j in range(10):
            u = (j - 4.5) * 2.55
            hh = max(1, top - (r.random() < .35))
            for k in range(hh):
                if k < hh - 1 and 0 < j < 9 and not (z in (bays[-1], bays[1])):
                    continue
                c = r.choice(BOX)
                y = d + .2 + k * 2.6
                m.box(u, y, z, 2.44, 2.56, 12.2, c)
        for u in (-12.9, 12.9):
            if not lite:
                m.beam((u, d, z - 6.6), (u, d + top * 2.6, z - 6.6), .4, 'steel')
    z = bays[2]                                            # 조타실
    m.facade((-12, d, z + 5), (1, 0, 0), (0, 0, 1), 24, [(0, 2, None)] + [(2 + 3 * k + e, 2 + 3 * k + f, w) for k in range(5) for e, f, w in ((0, .9, None), (.9, 2.1, (9, .55, 'glass')), (2.1, 3, None))], 'white', .2) if not lite else None
    m.box(0, d, z, 24, 17, 9.8, 'white')
    for k in range(6):
        m.box(0, d + 2 + k * 3, z, 25, .22, 10.8, 'cream')
    m.box(0, d + 17, z + .5, 30, 3.1, 7, 'white'); m.box(0, d + 18, z + 4.03, 29, 1.4, .1, 'glass'); m.box(0, d + 20.1, z, 31, .3, 8.4, 'cream')
    m.box(0, d + 20.4, z - 2, 6, 5.5, 5, 'orange'); m.box(0, d + 23, z - 2, 6.1, 1.2, 5.1, 'white')
    m.beam((0, d + 20, z + 3), (0, d + 28, z + 3), .5, 'white'); m.box(0, d + 25, z + 3, 5, .25, .5, 'white')
    m.beam((0, H, L/2 - 9), (0, H + 12, L/2 - 9), .6, 'yellow')


def warehouse(m):
    m.box(0, 0, 0, 34, 7, 14, 'sky2')
    for i in range(17):
        m.box(-16 + i * 2, .1, 7.03, .22, 6.8, .12, 'steel')
    m.quad([(-17.4, 6.9, 7.6), (17.4, 6.9, 7.6), (17.4, 9, 0), (-17.4, 9, 0)], 'blue', (0, 1, .3)); m.quad([(-17.4, 6.9, -7.6), (17.4, 6.9, -7.6), (17.4, 9, 0), (-17.4, 9, 0)], 'blue', (0, 1, -.3))
    for s in (-1, 1):
        m.quad([(s * 17, 7, 7), (s * 17, 7, -7), (s * 17, 9, 0)], 'sky2', (s, 0, 0))
    for i, c in enumerate(('dark', 'orange', 'orange', 'orange')):
        m.box(-12 + i * 8, 0, 7.12, 5.4, 4.8, .2, c); m.box(-12 + i * 8, 4.9, 7.5, 6, .2, 1.2, 'white')
        if i:
            for k in range(5):
                m.box(-12 + i * 8, .5 + k * .9, 7.24, 5.3, .08, .06, 'cranedk')
    for i in range(5):
        m.box(-13 + i * 6.5, 8.1, 3, 1.4, .8, 1.4, 'steel')


def silo(m):
    for i in range(4):
        u = -9 + i * 6
        m.tube(u, 0, [(0, 2.8), (13, 2.8), (13.4, 2.6), (15, .5)], lambda j, i: ('ivory', 'steel', 'steel')[j], 14)
        for h in (3, 6, 9, 12):
            m.tube(u, 0, [(h, 2.86), (h + .2, 2.86)], 'steel', 14)
    m.box(0, 15.2, 0, 24, 1.6, 2, 'orange'); m.beam((13, 0, 3), (11, 16, 0), 1.4, 'steel')
    m.box(-9, 5, 2.85, 1.2, 4, .1, 'teal')


def port_tower(m):
    """항만 관제탑"""
    m.box(0, 0, 0, 14, 5, 10, 'white', bevel=.15); m.box(0, 1.2, 5.05, 12, 2.2, .1, 'glass')
    m.tube(0, 0, [(5, 2.9), (24, 2.3)], 'white', 12); m.tube(0, 0, [(9, 2.86), (10.2, 2.82)], 'orange', 12); m.tube(0, 0, [(12, 2.78), (13.2, 2.75)], 'orange', 12)
    m.tube(0, 0, [(24, 2.4), (25.6, 5), (26.2, 5), (29.2, 5.7), (29.8, 5.9), (30.2, 4)], lambda j, i: ('white', 'white', 'glasslt' if i % 3 else 'glass', 'orange', 'white')[j], 12, False)
    m.beam((0, 30, 0), (0, 38, 0), .25, 'white'); m.tube(2, 1, [(30.2, .7), (31.4, 1.1), (32.2, .4)], 'white', 8)


def floodlight(m, H=22):
    m.beam((0, 0, 0), (0, H, 0), .5, 'steel', 6); m.box(0, H, 0, 4.4, .25, .5, 'steel')
    for k in range(4):
        m.box(-1.65 + k * 1.1, H + .2, .25, .8, .8, .35, 'lamp')


PIT_ACCENT = ['teal', 'orange', 'blue', 'green', 'red', 'yellow']
def pit_bay(m, k=0, lite=False):
    """피트 한 칸 12m: 차고 두 칸, 발코니 관람석, 유리 휴게실, 물결 지붕. 정면 +v."""
    c = PIT_ACCENT[k]
    f = 8.
    m.box(0, 0, 0, 12, .2, 16.6, 'stone')
    for s in (-1, 1):                                      # 열린 차고
        u = s * 2.9
        m.quad([(u - 2.5, .2, 1.5), (u + 2.5, .2, 1.5), (u + 2.5, 3.5, 1.5), (u - 2.5, 3.5, 1.5)], 'cream', (0, 0, 1))
        m.quad([(u - 2.5, .2, 1.5), (u - 2.5, .2, f), (u - 2.5, 3.5, f), (u - 2.5, 3.5, 1.5)], 'cream', (1, 0, 0))
        m.quad([(u + 2.5, .2, 1.5), (u + 2.5, .2, f), (u + 2.5, 3.5, f), (u + 2.5, 3.5, 1.5)], 'cream', (-1, 0, 0))
        m.box(u, 3.1, f - .1, 5, .5, .2, c)
        if not lite:
            m.box(u, 3.3, 4.5, 3.4, .1, .4, 'lamp'); m.box(u - 1.6, .2, 2.2, 1.2, 1.1, .8, c); m.box(u + 1.5, .2, 2.1, 1.3, .9, .7, 'red')
            for t in range(3):
                m.tube(u + 1.9, 4 + t * .8, [(.2, .36), (.95, .36)], 'black', 8)
            m.box(u, 2.4, 1.6, 2.4, .7, .08, 'glass')
    for u in (-5.7, 0, 5.7):
        m.box(u, .2, 4.75, .8, 3.5, 6.5, 'white')
    m.box(0, 3.55, 4.6, 12, .75, 7.6, 'white'); m.box(0, 3.7, 8.42, 12, .42, .06, c)
    m.box(0, 4.3, 8.3, 11.9, .12, .1, 'steel')
    m.quad([(-6, 4.3, 8.3), (6, 4.3, 8.3), (6, 5.35, 8.3), (-6, 5.35, 8.3)], 'glasslt', (0, 0, 1)); m.box(0, 5.32, 8.3, 12, .08, .1, 'white')
    m.facade((-6, 4.3, 5.4), (1, 0, 0), (0, 0, 1), 12, [(0, .3, None), (.3, 3., (4, .88, ('glass', 'glasslt'))), (3., 3.6, None)], 'white', .2)
    if not lite:
        r = random.Random(k + 40)
        for i in range(7):
            person(m, -5.2 + i * 1.6 + r.random() * .6, 4.3, 7.3 + r.random() * .5, r)
    m.box(0, 4.3, -1.3, 12, 3.6, 13.4, 'white'); m.box(0, .2, -3.2, 12, 4.1, 9.4, 'cream')
    n = 7                                                  # 물결 지붕
    prof = [(-8.2 + 18 * i / n, 8.2 + .9 * math.sin(i / n * math.pi * 1.35) + .12 * i) for i in range(n + 1)]
    m.loft([[(u, h, v) for v, h in prof] + [(u, h - .35, v) for v, h in reversed(prof)] for u in (-6, 6)], lambda j, i: 'terra' if i < n else 'white', False, caps=('white', 'white'))
    for u in (-5.7, 5.7):
        m.beam((u, 4.3, 8), (u, 8.9, 8.8), .22, 'white')


def pit_wall(m):
    """피트 벽 위 작전석"""
    m.box(0, 0, 0, 8, .5, 2.2, 'conc'); m.box(0, .5, .6, 7.6, 1., .5, 'navy')
    for i in range(5):
        m.box(-3 + i * 1.5, 1.5, .55, 1.2, .7, .1, 'dark'); m.box(-3 + i * 1.5, 1.55, .49, 1.05, .55, .04, 'glasslt')
    r = random.Random(4)
    for i in range(4):
        person(m, -2.8 + i * 1.8, .5, -.4, r, True)
    for u in (-3.8, 3.8):
        m.beam((u, .5, .8), (u, 3.2, .8), .14, 'white')
    m.box(0, 3.2, .1, 8.6, .16, 2.6, 'teal')


def grandstand(m, W=36., rows=8, seed=1, lite=False, roof='white', seat=('teal', 'orange')):
    """지붕 있는 관중석, 정면 +v(도로 쪽)"""
    r = random.Random(seed)
    D = rows * .95
    z = lambda k: D/2 - k * .95
    y = lambda k: 1.5 + k * .55
    m.quad([(-W/2, 0, D/2 + .3), (W/2, 0, D/2 + .3), (W/2, 1.5, D/2 + .3), (-W/2, 1.5, D/2 + .3)], 'navy', (0, 0, 1))
    if lite:
        m.quad([(-W/2, 1.5, D/2 + .3), (W/2, 1.5, D/2 + .3), (W/2, y(rows), -D/2), (-W/2, y(rows), -D/2)], seat[0], (0, 1, 1))
        for i in range(26):
            k = i % rows
            m.box(-W/2 + 1 + (W - 2) * ((i * .618) % 1), y(k), z(k) - .4, 1.3, .75, .4, ['red', 'white', 'yellow', 'blue', 'cream'][i % 5])
    else:
        for k in range(rows):
            m.quad([(-W/2, y(k), z(k) + .3), (W/2, y(k), z(k) + .3), (W/2, y(k), z(k) - .65), (-W/2, y(k), z(k) - .65)], 'conc', (0, 1, 0))
            m.quad([(-W/2, y(k), z(k) - .65), (W/2, y(k), z(k) - .65), (W/2, y(k + 1), z(k) - .65), (-W/2, y(k + 1), z(k) - .65)], 'conc', (0, 0, 1))
            n = int(W / 3.5)
            for i in range(n):                             # 의자 묶음
                u = -W/2 + W * (i + .5) / n
                if i % 5 == 2:
                    continue
                m.box(u, y(k) + .35, z(k) - .35, W / n - .15, .1, .42, seat[(i // 5 + k // 4) % 2]); m.box(u, y(k) + .45, z(k) - .55, W / n - .15, .38, .06, seat[(i // 5 + k // 4) % 2])
        for i in range(int(W * rows * .32)):
            k = r.randrange(rows)
            u = r.uniform(-W/2 + .6, W/2 - .6)
            c = r.choice(['red', 'white', 'blue', 'yellow', 'teal', 'cream', 'navy', 'orange', 'pink', 'green'])
            h = y(k) + .45
            m.box(u, h, z(k) - .32, .42, .58, .28, c); m.box(u, h + .6, z(k) - .3, .23, .27, .23, r.choice(['skin', 'skin', 'trunk', 'white']))
        rail(m, [(-W/2 + W * i / 8, 1.5, D/2 + .25) for i in range(9)], 1., 'white', .07)
    for s in (-1, 1):
        m.quad([(s * W/2, 0, D/2 + .3), (s * W/2, 0, -D/2 - .3), (s * W/2, y(rows) + .8, -D/2 - .3), (s * W/2, 1.5, D/2 + .3)], 'white', (s, 0, 0))
    m.quad([(-W/2, 0, -D/2 - .3), (W/2, 0, -D/2 - .3), (W/2, y(rows) + .8, -D/2 - .3), (-W/2, y(rows) + .8, -D/2 - .3)], 'cream', (0, 0, -1))
    top = y(rows) + 3.6
    n = 4 if lite else 6
    for i in range(n + 1):
        u = -W/2 + .3 + (W - .6) * i / n
        m.beam((u, 0, -D/2 - .8), (u, top + .9, -D/2 - .8), .3, 'steel'); m.beam((u, top + .9, -D/2 - .8), (u, top + .2, D/2), .26, 'steel')
        if not lite:
            m.beam((u, top - 2, -D/2 - .8), (u, top + .5, -D/2 + 3), .18, 'steel')
    m.quad([(-W/2 - .5, top + .45, D/2 + .8), (W/2 + .5, top + .45, D/2 + .8), (W/2 + .5, top + 1.3, -D/2 - 1.4), (-W/2 - .5, top + 1.3, -D/2 - 1.4)], roof, (0, 1, 0))
    m.quad([(-W/2 - .5, top + .4, D/2 + .8), (W/2 + .5, top + .4, D/2 + .8), (W/2 + .5, top + 1.25, -D/2 - 1.4), (-W/2 - .5, top + 1.25, -D/2 - 1.4)], 'cream', (0, -1, 0))
    m.box(0, top + .05, D/2 + .85, W + 1, .5, .14, seat[1])
    if not lite:
        for i in range(7):
            u = -W/2 + W * i / 6
            m.beam((u, top + .8, -D/2 - 1), (u, top + 4.2, -D/2 - 1), .08, 'white', 3)
            m.quad([(u, top + 4.1, -D/2 - 1), (u, top + 3.1, -D/2 - 1), (u + 1.7, top + 3.4, -D/2 - .8)], seat[i % 2], (0, 0, 1)); m.quad([(u, top + 4.1, -D/2 - 1), (u, top + 3.1, -D/2 - 1), (u + 1.7, top + 3.4, -D/2 - .8)], seat[i % 2], (0, 0, -1))


def gantry(m, half, height, plate, lamps, color='navy'):
    """도로를 가로지르는 문형 구조물. u=도로 폭 방향, 정면 +v 가 달려오는 차."""
    for s in (-1, 1):
        m.box(s * half, -.6, 0, 1.6, 1.3, 1.8, 'conc')
        for v in (-.45, .45):
            m.beam((s * half, .5, v), (s * half, height + .7, v), .24, 'steel')
        for k in range(5):
            a = .8 + k * (height - .6) / 5
            m.beam((s * half, a, -.45 if k % 2 else .45), (s * half, a + (height - .6) / 5, .45 if k % 2 else -.45), .13, 'steel', 3)
    for h in (height + .65, height - .45):
        for v in (-.45, .45):
            m.beam((-half, h, v), (half, h, v), .2, 'steel')
    n = round(half * 2 / 1.9)
    for i in range(n):
        a, b = -half + 2 * half * i / n, -half + 2 * half * (i + 1) / n
        m.beam((a, height - .45 if i % 2 else height + .65, -.45), (b, height + .65 if i % 2 else height - .45, -.45), .12, 'steel', 3)
    m.box(0, height - plate/2, .2, (lamps or 20.) , plate, .5, color)


def marshal(m):
    m.box(0, 0, 0, 3.4, .25, 3., 'conc')
    for u in (-1.5, 1.5):
        for v in (-1.2, 1.2):
            m.beam((u, .2, v), (u, 2.7, v), .1, 'white')
    m.box(0, .25, 1.15, 3., .95, .1, 'orange'); m.box(0, 2.7, 0, 3.8, .14, 3.4, 'orange'); m.box(0, .25, -1.2, 3, 2.3, .1, 'white')
    r = random.Random(9)
    person(m, -.7, .25, .3, r); person(m, .7, .25, .1, r)


def gate_house(m):
    """항만 정문: 검문소 두 곳과 지붕"""
    m.box(0, 4.8, 0, 22, .6, 6, 'white'); m.box(0, 5.4, 0, 22.2, .25, 6.2, 'orange')
    for u in (-10, -3.4, 3.4, 10):
        m.box(u, 0, 0, .6, 4.8, .6, 'white')
    for u in (-6.7, 6.7):
        m.box(u, 0, 0, 2, 2.9, 3.4, 'cream'); m.box(u, 1.2, 0, 2.1, 1.2, 3.5, 'glass')
        m.beam((u + 1.2, 1.1, 1.9), (u + 5.2, 1.2, 1.9), .14, 'red')


PORT = {
    'sts-crane': sts_crane, 'sts-crane-far': lambda m: sts_crane(m, True), 'yard-crane': yard_crane, 'yard-crane-far': lambda m: yard_crane(m, True),
    'stack-a': stack(3, 4, 4, 1), 'stack-b': stack(2, 4, 3, 2), 'stack-c': stack(4, 3, 3, 3), 'stack-d': stack(2, 3, 2, 14), 'stack-e': stack(3, 5, 5, 25),
    'stack-a-far': stack(3, 4, 4, 1, False), 'stack-b-far': stack(2, 4, 3, 2, False), 'stack-c-far': stack(4, 3, 3, 3, False), 'stack-d-far': stack(2, 3, 2, 14, False), 'stack-e-far': stack(3, 5, 5, 25, False),
    'port-truck-a': port_truck, 'port-truck-b': lambda m: port_truck(m, 'teal'), 'forklift': forklift,
    'ship': ship, 'ship-far': lambda m: ship(m, True), 'warehouse': warehouse, 'silo': silo, 'port-tower': port_tower, 'floodlight': floodlight, 'gate-house': gate_house,
    **{f'pit-{k}': (lambda k: lambda m: pit_bay(m, k))(k) for k in range(6)}, **{f'pit-{k}-far': (lambda k: lambda m: pit_bay(m, k, True))(k) for k in range(6)}, 'pit-wall': pit_wall,
    'stand-a': grandstand, 'stand-a-far': lambda m: grandstand(m, lite=True),
    'stand-b': lambda m: grandstand(m, 28., 9, 2, roof='terra', seat=('blue', 'yellow')), 'stand-b-far': lambda m: grandstand(m, 28., 9, 2, True, 'terra', ('blue', 'yellow')),
    'stand-c': lambda m: grandstand(m, 40., 6, 3, roof='sky2', seat=('red', 'cream')), 'stand-c-far': lambda m: grandstand(m, 40., 6, 3, True, 'sky2', ('red', 'cream')),
    'marshal': marshal,
}
