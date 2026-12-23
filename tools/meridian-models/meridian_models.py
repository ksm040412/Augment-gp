"""메리디언 GP 모델 모양. m 은 build.py 의 Model. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. 수치는 모두 제안.
관중은 여기 없다. 자리(seats.json)만 함께 쓰고, 게임이 자리마다 사람(가까움)이나 색 덩어리(멂)를 그린다."""
import json, math, os, random
from copper_models import Wall, pipe, rail, ring_at, blob

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
SEATS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seats.json')))
COLORS = dict(
    a_full=0xffffff, a_dark=0x9c9c9c,                                        # 게임에서 팀 색을 곱한다
    white=0xf2f3f0, cream=0xeee6d2, conc=0xc3c4c0, concd=0x8f9497, grey=0x79848b, navy=0x1d2f55, navyl=0x3a548c, black=0x22272c, iron=0x47525a,
    s_gold=0xe8b43c, s_goldl=0xffdc7a, s_goldd=0xb87f22, s_steel=0xc6d0d5, s_mid=0x8c9aa2, s_water=0x3f94c4,
    c_white=0xe9ecea, c_grey=0xaab4b8, p_pane=0x2c4a66, p_sky=0x9acbe8, p_dark=0x1f3146,
    g_lamp=0xfff0c0, g_white=0xffffff, g_blue=0x2f86e8, g_sky=0x7cc4f7, g_gold=0xffc83d, g_red=0xf04a38, g_green=0x59b84f, g_dark=0x1c2c4c,
    gold=0xf0b93a, red=0xd5382f, blue=0x2f6fd0, teal=0x16a596, orange=0xf08a2c, yellow=0xf6cf45, pink=0xe56a9a, green=0x4d9a4a,
    skin=0xd7a27e, wood=0xb98d5c, woodd=0x7f6242, bark=0x6d5642, stone=0xd8d0bf, tyre=0x24282c,
    turf0=0x5d9a3a, turf1=0x7dbb48, leaf0=0x3d7d33, leaf1=0x72b043, pine0=0x2c6540, pine1=0x4b8b50, gleaf0=0xb3822a, gleaf1=0xeec04a,
    lakeb=0x2f98dc, g_fall=0x4aa9e2, g_foam=0xe8f6fd, g_foam2=0xb4def4, hill0=0x5f9a78, hill1=0x86b88a, hill2=0x7fa9b8, hill3=0xa3c4cc, wood0=0x3f7f52, wood1=0x63a062,
    city0=0x8fabc0, city1=0xb4c9d6, city2=0xd5e1e6)


def flat(m, pts, color, out=(0, 1, 0)):
    return m.quad(pts, color, out)


def steps(m, W, spec, tread='conc', nose='concd', far=False):
    """관중석 계단. 줄마다 앞면과 발판."""
    n, k = spec['rows'], 2 if far else 1
    for j in range(0, n, k):
        v, h = spec['v0'] + j * spec['dv'], spec['h0'] + j * spec['dh']
        f, d = v + .42, -spec['dv'] * k
        flat(m, [(-W/2, h, f), (W/2, h, f), (W/2, h, f - d), (-W/2, h, f - d)], tread)
        flat(m, [(-W/2, h - spec['dh'] * k, f), (W/2, h - spec['dh'] * k, f), (W/2, h, f), (-W/2, h, f)], nose, (0, 0, 1))
        if not far:
            for a in spec.get('aisles', []):
                flat(m, [(a - .5, h + .02, f + .01), (a + .5, h + .02, f + .01), (a + .5, h + .02, f - d), (a - .5, h + .02, f - d)], 'white')
    return spec['v0'] + n * spec['dv'] + .42, spec['h0'] + (n - 1) * spec['dh']


def banner(m, u, h, v, w, H, color='a_full', star=True):
    """세로 걸개: 팀 색 천에 금색 마름모."""
    for s in (1, -1):
        flat(m, [(u - w/2, h, v + s * .03), (u + w/2, h, v + s * .03), (u + w/2, h + H, v + s * .03), (u - w/2, h + H, v + s * .03)], color, (0, 0, s))
        if star:
            c, r = h + H * .62, w * .32
            flat(m, [(u, c - r * 1.5, v + s * .06), (u + r, c, v + s * .06), (u, c + r * 1.5, v + s * .06), (u - r, c, v + s * .06)], 'gold', (0, 0, s))
    flat(m, [(u - w/2, h, v + .06), (u + w/2, h, v + .06), (u + w/2, h + .3, v + .06), (u - w/2, h + .3, v + .06)], 'gold', (0, 0, 1))


def cloth(m, u, h, v, color, L=2.6, H=1.6, far=False, phase=0., pole=0, d=1):
    """물결치는 깃발. pole > 0 이면 그 높이의 깃대도 그린다."""
    if pole:
        m.beam((u, h, v), (u, h + pole, v), .1, 's_steel', 3 if far else 4)
        if not far:
            m.box(u, h + pole, v, .22, .22, .22, 's_gold')
    y = h + pole - H - .1
    n = 1 if far else 4
    P = [(u + d * L * i / n, .22 * sin(i * 1.9 + phase) * (i > 0) if not far else 0, -.12 * i) for i in range(n + 1)]
    for a, b in zip(P, P[1:]):
        q = [(a[0], y + a[2], v + a[1]), (b[0], y + b[2], v + b[1]), (b[0], y + H + b[2], v + b[1]), (a[0], y + H + a[2], v + a[1])]
        m.quad(q, color)


def star(m, u, h, v, r, color='s_gold', d=.2, n=5):
    P = [(u + (r if i % 2 == 0 else r * .42) * sin(i * pi / n), h + (r if i % 2 == 0 else r * .42) * cos(i * pi / n), v) for i in range(2 * n)]
    for i in range(2 * n):
        a, b = P[i], P[(i + 1) % (2 * n)]
        m.quad((a, b, (u, h, v + d)), color, (0, 0, 1))


# ---- 1. 출발: 2층 대형 관중석, 피트, 관제탑, 시상대, 대형 화면 ----
def seating(name, W=30):
    """2층 관중석의 공통 몸통. grand = 큰 지붕, arena = 흰 돛 지붕."""
    lo, up = SEATS[name]

    def make(m, far=False):
        bv, bh = steps(m, W, lo, far=far)
        flat(m, [(-W/2, 0, lo['v0'] + .5), (W/2, 0, lo['v0'] + .5), (W/2, lo['h0'] + .75, lo['v0'] + .5), (-W/2, lo['h0'] + .75, lo['v0'] + .5)], 'navy', (0, 0, 1))
        m.box(0, lo['h0'] + .62, lo['v0'] + .5, W, .16, .16, 's_gold')
        f = up['v0'] + .5
        # 중간 통로: 어두운 안쪽, 유리 라운지, 기둥
        flat(m, [(-W/2, bh, bv), (W/2, bh, bv), (W/2, up['h0'] - .2, bv - .1), (-W/2, up['h0'] - .2, bv - .1)], ('p_dark', 'p_pane'), (0, 0, 1))
        flat(m, [(-W/2, up['h0'] - 1.1, f), (W/2, up['h0'] - 1.1, f), (W/2, up['h0'] - .6, bv), (-W/2, up['h0'] - .6, bv)], 'conc', (0, -1, 0))
        # 위층 앞띠: 팀 색 전광 띠와 금색 테
        flat(m, [(-W/2, up['h0'] - 1.1, f), (W/2, up['h0'] - 1.1, f), (W/2, up['h0'] + .72, f), (-W/2, up['h0'] + .72, f)], 'a_full', (0, 0, 1))
        for y in (-1.1, .62):
            m.box(0, up['h0'] + y, f, W, .14, .14, 's_gold')
        if not far:
            for i in range(6):
                star(m, -W/2 + 2.5 + i * 5, up['h0'] - .18, f + .02, .52, 'white', .06)
        tv, th = steps(m, W, up, far=far)
        flat(m, [(-W/2, up['h0'] - .7, bv), (W/2, up['h0'] - .7, bv), (W/2, th - .5, tv), (-W/2, th - .5, tv)], 'concd', (0, -1, 0))
        # 뒷벽과 옆벽
        top = th + (5.8 if name == 'grand' else 3.2)
        flat(m, [(-W/2, 0, tv), (W/2, 0, tv), (W/2, top, tv), (-W/2, top, tv)], 'white', (0, 0, -1))
        flat(m, [(-W/2, th, tv + .02), (W/2, th, tv + .02), (W/2, top, tv + .02), (-W/2, top, tv + .02)], ('navyl', 'p_sky'), (0, 0, 1))
        for s in (-1, 1):
            u = s * W/2
            m.quad([(u, 0, lo['v0'] + .5), (u, lo['h0'] + .3, lo['v0'] + .5), (u, bh, bv), (u, 0, bv)], 'white', (s, 0, 0))
            m.quad([(u, 0, bv), (u, up['h0'] - .7, bv), (u, th, tv), (u, 0, tv)], 'white', (s, 0, 0))
            m.quad([(u, up['h0'] - 1.1, f), (u, up['h0'] + .6, f), (u, th, tv), (u, th - .8, tv)], 'conc', (s, 0, 0))
            # 옆벽 장식: 경사를 따라가는 팀 색 띠와 남색 뒤판
            e = u + s * .03
            m.quad([(e, 0, tv + 3.4), (e, up['h0'] - 1, tv + 3.4), (e, th - 1.4, tv + .2), (e, 0, tv + .2)], 'navy', (s, 0, 0))
            m.quad([(e, lo['h0'] - .7, lo['v0'] + .4), (e, lo['h0'] + .3, lo['v0'] + .4), (e, bh - .1, bv), (e, bh - 1.3, bv)], 'a_full', (s, 0, 0))
            m.quad([(e, bh - 1.3, bv), (e, bh - .1, bv), (e, up['h0'] - .9, tv + 3.4), (e, up['h0'] - 2.1, tv + 3.4)], 'a_full', (s, 0, 0))
        if not far:
            for i in range(7):
                u = -W/2 + i * W/6
                m.box(u, bh - .2, bv + .35, .3, up['h0'] - bh - .6, .3, 'white')
                m.box(u, 0, tv - .4, .5, top, .6, 'a_dark')
            rail(m, [(-W/2, bh, bv + .9), (W/2, bh, bv + .9)], 1.0, 's_steel', 3.75, mid=False)
        if name == 'grand':
            # 큰 외팔 지붕과 트러스(그림 기준: art/ag07/circuits/meridian-gp.webp)
            e = [(-W/2, top - .3, tv - 1.4), (W/2, top - .3, tv - 1.4), (W/2, top + 2.3, 2.2), (-W/2, top + 2.3, 2.2)]
            flat(m, e, 'c_white')
            flat(m, [(p[0], p[1] - .28, p[2]) for p in e], 'cream', (0, -1, 0))
            m.box(0, top + 1.75, 2.25, W, 1.05, .3, 'navy', bottom=True)
            m.box(0, top + 2.8, 2.3, W, .16, .4, 's_gold')
            y = lambda v: top - .55 + (v - tv + 1.4) * 2.6 / (3.6 - tv)
            for i in range(2 if far else 5):
                u = -W/2 + (W if far else W/4) * i
                m.beam((u, 0, tv - .9), (u, top + 4.2, tv - .9), .42, 's_steel', 4)
                m.beam((u, top + 4.0, tv - .9), (u, y(-3) + .3, -3), .16, 's_steel', 3)
                m.beam((u, top + 4.0, tv - .9), (u, y(-8) + .3, -8), .14, 's_steel', 3)
                if not far:
                    m.beam((u, y(tv) - 1.6, tv), (u, y(1.6) - .3, 1.6), .2, 's_steel', 4)
                    for k in range(4):
                        a = tv + (1.4 - tv) * k / 4
                        b = tv + (1.4 - tv) * (k + .5) / 4
                        m.beam((u, y(a) - 1.6 + (a - tv) / (1.6 - tv) * 1.3, a), (u, y(b), b), .09, 's_steel', 3)
            if not far:
                for i in range(6):
                    m.box(-12.5 + i * 5, top + 1.7, 1.4, 1.5, .16, .7, 'g_lamp', bottom=True)
                for u in (-W/2 + .1, 0):
                    banner(m, u, top - 5.2, 1.5, 1.7, 6.6)
            else:
                banner(m, 0, top - 5.2, 1.5, 1.7, 6.6, star=False)
        else:
            # 흰 돛 지붕 세 폭과 금색 기둥
            for i in range(3):
                u, w = -10 + i * 10, 10
                P = lambda a, v, y: (u + a, y, v)
                back, front, mid = top + .4, top + 1.6, top + 4.6
                N = 1 if far else 2
                for s in (-1, 1):
                    for k in range(N):
                        a0, a1 = s * w/2 * k / N, s * w/2 * (k + 1) / N
                        q = lambda a: abs(a) / (w/2)
                        hb = lambda a: back + (mid - back) * (1 - q(a)) ** 1.6
                        hf = lambda a: front + (mid + 1.2 - front) * (1 - q(a)) ** 1.6
                        for c, d, o in (('white', 0, 1), ('cream', -.08, -1)):
                            flat(m, [P(a0, tv - .8, hb(a0) + d), P(a1, tv - .8, hb(a1) + d), P(a1, 1.2, hf(a1) + d), P(a0, 1.2, hf(a0) + d)], c, (0, o, 0))
                m.beam((u, 0, tv - 1), (u, mid + 4.4, tv - 1), .4, 's_gold', 4)
                if not far:
                    m.beam((u, mid + 4.2, tv - 1), (u, mid + 1.2, 1.1), .1, 's_steel', 3)
                    m.beam((u - w/2, front, 1.2), (u, mid + 1.2, 1.2), .14, 's_gold', 3)
                    m.beam((u + w/2, front, 1.2), (u, mid + 1.2, 1.2), .14, 's_gold', 3)
                cloth(m, u, mid + 4.2, tv - 1, ('a_full', 'gold', 'a_full')[i], 2.4, 1.5, far, i, .1 + 1.9)
    return make


def stairs(m, far=False):
    """관중석 사이 계단탑(8m): 흰 틀, 유리, 금색 별과 긴 걸개."""
    m.box(0, 0, -6, 8, 21, 10, 'white')
    w = Wall(m, 'f', 0, -1)
    w.rect(0, 1, 5.6, 18.6, .05, ('p_pane', 'p_sky'))
    for i in range(1, 6 if not far else 3):
        w.bar(0, 1 + i * (3.1 if not far else 6.2), 5.8, .3, .4, 'navy')
    if not far:
        for i in range(5):
            m.beam((-2.6 if i % 2 else 2.6, 1.3 + i * 3.1, -.9), (2.6 if i % 2 else -2.6, 4.3 + i * 3.1, -.9), .22, 's_gold', 4)
    for s in (-1, 1):   # 옆면도 도로에서 보인다: 남색 판, 팀 색 띠, 창
        side = lambda v0, v1, h0, h1, d, c: flat(m, [(s * (4 + d), h0, v0), (s * (4 + d), h0, v1), (s * (4 + d), h1, v1), (s * (4 + d), h1, v0)], c, (s, 0, 0))
        side(-10.4, -1.6, 0, 20.4, .03, 'navy')
        side(-2.9, -1.6, 0, 20.4, .06, 'a_full')
        side(-3.3, -3.05, 0, 20.4, .06, 's_gold')
        for i in range(3 if far else 6):
            h = 2 + i * (6 if far else 3)
            side(-9.4, -4.2, h, h + (3.6 if far else 1.7), .06, ('p_pane', 'p_sky'))
    m.box(0, 21, -6, 8.6, .5, 10.6, 's_gold', bottom=True)
    star(m, 0, 24, -1.2, 2.2, 's_gold', .4)
    m.beam((0, 21, -1.4), (0, 23, -1.4), .3, 's_goldd')
    for s in (-1, 1):
        banner(m, s * 3.4, 9, -.55, 1.1, 10, star=not far)
        cloth(m, s * 3.8, 21.4, -9, 'a_full', 2.8, 1.7, far, s, 5)


def pit(m, far=False):
    """유리 피트 건물(30m): 차고 다섯 칸, 2층 통유리, 옥상 관람 테라스."""
    W, D = 30, 13
    flat(m, [(-W/2, 0, -D), (W/2, 0, -D), (W/2, 9.7, -D), (-W/2, 9.7, -D)], ('p_pane', 'p_sky'), (0, 0, -1))
    for s in (-1, 1):
        m.quad([(s * W/2, 0, -D), (s * W/2, 0, 0), (s * W/2, 9.7, 0), (s * W/2, 9.7, -D)], 'white', (s, 0, 0))
    m.box(0, 4.7, -D/2 + .9, W, .65, D + 1.8, 'white', bottom=True)
    m.box(0, 4.75, 1.82, W, .55, .1, 'a_full', bottom=True)
    m.box(0, 9.2, -D/2 + .7, W, .6, D + 1.4, 'white', bottom=True)
    m.box(0, 9.3, 1.42, W, .3, .12, 's_gold', bottom=True)
    f = Wall(m, 'f', 0, 0)
    n = 5
    for i in range(n):
        a = (i - 2) * 6
        # 차고: 안쪽 깊이, 불 켠 천장, 팀 색 문틀
        flat(m, [(a - 2.6, 0, -3.4), (a + 2.6, 0, -3.4), (a + 2.6, 4.3, -3.4), (a - 2.6, 4.3, -3.4)], ('black', 'navy'), (0, 0, 1))
        f.rect(a - 3, 0, .8, 4.7, .02, 'a_full')
        flat(m, [(a - 2.6, 4.3, 0), (a + 2.6, 4.3, 0), (a + 2.6, 4.3, -3.4), (a - 2.6, 4.3, -3.4)], 'cream', (0, -1, 0))
        f.rect(a, 4.1, 5.2, .6, .03, 'a_dark')
        if not far:
            m.box(a, 4.02, -1.6, 3.6, .1, .35, 'g_lamp', bottom=True)
            for s in (-1, 1):
                m.quad([(a + s * 2.6, 0, 0), (a + s * 2.6, 4.3, 0), (a + s * 2.6, 4.3, -3.4), (a + s * 2.6, 0, -3.4)], 'conc', (-s, 0, 0))
            for k in range(2):
                m.tube(a - 1.7 + k * .75, -2.6, [(0, .33), (1.3, .33)], 'tyre', 7)
            m.box(a + 1.5, 0, -2.7, 1.3, 1.1, .7, 'a_full')
            m.box(a + 1.5, 1.1, -2.7, 1.3, .1, .7, 's_gold')
    f.rect(W/2 - .2, 0, .4, 4.7, .02, 'a_full')
    # 2층 통유리와 세로 살
    flat(m, [(-W/2, 5.3, .2), (W/2, 5.3, .2), (W/2, 9.2, .5), (-W/2, 9.2, .5)], ('p_pane', 'p_sky'), (0, 0, 1))
    for i in range(7 if far else 16):
        u = -W/2 + W * i / (6 if far else 15)
        m.box(u, 5.3, .55, .14, 3.9, .4, 'white')
    # 옥상 난간, 차양, 깃발
    flat(m, [(-W/2, 9.8, 1.2), (W/2, 9.8, 1.2), (W/2, 10.8, 1.25), (-W/2, 10.8, 1.25)], 'p_sky')
    m.box(0, 10.8, 1.25, W, .1, .14, 's_gold')
    m.box(0, 12.9, -5.2, W * .8, .25, 5, 'white', bottom=True)
    m.box(0, 12.95, -2.65, W * .8, .3, .1, 'a_full')
    for u in (-11, -4, 4, 11):
        m.beam((u, 9.8, -4.5), (u, 12.9, -4.5), .18, 's_steel', 3)
    m.box(0, 9.8, -9.5, 14, 2.4, 4, 'white')
    for i in range(3):
        cloth(m, -13 + i * 12.5, 9.8, 1.0, ('a_full', 'gold', 'a_full')[i], 2.3, 1.4, far, i, 5.6)


def pitwall(m, far=False):
    """피트 월 지휘대(8m): 팀 색 차양, 화면, 의자."""
    m.box(0, 0, 0, 8, .5, 2.2, 'conc')
    for u in (-3.6, 3.6):
        m.beam((u, .5, -.7), (u, 3.2, -.7), .16, 's_steel', 3)
    m.box(0, 3.1, 0, 8.4, .25, 2.4, 'a_full', bottom=True)
    m.box(0, 3.35, 0, 8.4, .08, 2.4, 'white')
    m.box(0, .5, .5, 7, 1.0, .5, 'navy')
    for i in range(1 if far else 5):
        w = 6.4 if far else 1.1
        a = 0 if far else -2.7 + i * 1.35
        flat(m, [(a - w/2, 1.6, .3), (a + w/2, 1.6, .3), (a + w/2, 2.3, .45), (a - w/2, 2.3, .45)], ('g_blue', 'g_sky'), (0, 0, -1))
        flat(m, [(a - w/2, 1.6, .34), (a + w/2, 1.6, .34), (a + w/2, 2.3, .49), (a - w/2, 2.3, .49)], 'black', (0, 0, 1))
        if not far:
            m.tube(a, -.45, [(.5, .06), (1.1, .06), (1.12, .26), (1.22, .26)], 'iron', 6, False)


def tower(m, far=False):
    """관제탑(37m): 흰 몸통, 층마다 유리 고리, 넓어지는 관제실, 금색 고리."""
    m.box(0, 0, -5, 16, 5.4, 12, 'white')
    Wall(m, 'f', 0, 1).rect(0, .8, 13.6, 3.6, .05, ('p_pane', 'p_sky'))
    m.box(0, 5.4, -5, 16.6, .4, 12.6, 's_gold', bottom=True)
    m.box(0, 5.8, -5, 7.6, 18, 7.6, 'white')
    for i in range(5):
        m.box(0, 7.2 + i * 3.3, -5, 8.1, 1.5, 8.1, ('p_pane', 'p_sky'), bottom=True)
    m.box(-2.9, 5.8, -1.05, .9, 18, .5, 'a_full')
    n = 8 if far else 12
    ring = lambda h, r: ring_at(0, -5, r, h, n, .5)
    m.loft([ring(23.8, 4.6), ring(25.4, 7.8)], 'white', False)
    m.loft([ring(25.4, 7.9), ring(26.2, 7.9)], 's_gold', False)
    m.loft([ring(26.2, 7.5), ring(29.6, 8.2)], lambda j, i: ('p_pane', 'p_sky'), False)
    m.loft([ring(29.6, 8.8), ring(30.4, 8.8), ring(31.2, 6.6)], lambda j, i: 'white', False, caps=('white', 'white'))
    if not far:
        for p, q in zip(ring(26.2, 7.65), ring(29.6, 8.35)):
            m.beam(p, q, .2, 'white', 4)
        rail(m, ring(31.2, 6.0), 1.0, 's_steel', 9, True, False)
        m.tube(-2, -6, [(31.2, 1.0), (32.4, 1.0), (32.9, .3)], 'white', 8)
        m.box(2.2, 31.2, -5.5, 2.4, 1.3, 1.8, 'conc')
    m.beam((0, 31, -5), (0, 40, -5), .22, 's_steel', 4)
    star(m, 0, 40.6, -5, 1.2, 's_gold', .3)
    star(m, 0, 40.6, -5.02, 1.2, 's_gold', -.3)
    cloth(m, 0, 35, -5, 'a_full', 3.6, 2.2, far, 0, 4)


def podium(m, far=False):
    """시상대(18m): 1·2·3 단, 금색 햇살 배경판, 월계관, 우승 컵."""
    m.box(0, 0, -5, 18, 3.4, 10, 'navy')
    m.box(0, 3.4, -5, 18.4, .3, 10.4, 's_gold', bottom=True)
    f = Wall(m, 'f', 0, 0)
    for i in range(6):
        f.rect(-7.5 + i * 3, .6, 2.4, 2.2, .04, 'a_full' if i % 2 else 'white')
    for u, h, c in ((0, 1.7, 's_gold'), (-3.2, 1.15, 's_steel'), (3.2, .75, 's_goldd')):
        m.box(u, 3.7, -4, 3.0, h, 2.4, 'white')
        m.box(u, 3.7 + h, -4, 3.1, .12, 2.5, c)
        if not far:   # 우승자 세 명
            y = 3.82 + h
            m.box(u, y, -4, .42, .8, .3, 'white')
            m.box(u, y + .8, -4, .56, .68, .36, 'a_full')
            m.box(u, y + 1.5, -4, .28, .32, .28, 'skin')
            for s in (-1, 1):
                m.beam((u + s * .3, y + 1.35, -4), (u + s * .55, y + 2.05, -3.9), .14, 'a_full', 3)
    # 배경판: 금색 햇살
    H, v = 9.4, -8.6
    flat(m, [(-8, 3.7, v), (8, 3.7, v), (8, 3.7 + H, v), (-8, 3.7 + H, v)], ('navy', 'navyl'), (0, 0, 1))
    flat(m, [(-8, 0, v - .3), (8, 0, v - .3), (8, 3.7 + H, v - .3), (-8, 3.7 + H, v - .3)], 'white', (0, 0, -1))
    k = 7 if far else 11
    for i in range(k):
        a = pi * (i + .5) / k
        b = pi * .28 / k
        R = 7.6
        m.quad([(0, 7.0, v + .06), (R * cos(a - b), 7.0 + R * .74 * sin(a - b), v + .06), (R * cos(a + b), 7.0 + R * .74 * sin(a + b), v + .06)], 'gold', (0, 0, 1))
    star(m, 0, 10.1, v + .15, 1.9, 's_goldl', .4)
    m.box(0, 3.7 + H, -7, 17.4, .5, 4.6, 'white', bottom=True)
    m.box(0, 3.8 + H, -4.65, 17.4, .55, .15, 's_gold', bottom=True)
    for s in (-1, 1):
        m.box(s * 8.3, 3.7, -7, .6, H, .6, 'white')
        m.beam((s * 8.3, 3.7, -4.9), (s * 8.3, 3.7 + H, -4.9), .4, 's_gold', 4)
        cloth(m, s * 8.4, 3.7 + H, -5, 'a_full', 2.8, 1.8, far, s, 5)
    if not far:
        rail(m, [(-9, 3.7, -.1), (9, 3.7, -.1)], 1.0, 's_gold', 3)


def screen(kind):
    """대형 화면 모형(16×9m): 달리는 차 두 대 또는 우승 컵 그림. 움직이지 않는다."""
    def make(m, far=False):
        y, v = 6.5, 0
        for s in (-1, 1):
            m.box(s * 5, 0, -1, 1.2, y + 8, 1.2, 'iron')
            if not far:
                m.beam((s * 5, 0, -4), (s * 5, y + 3, -1), .3, 'iron', 4)
        m.box(0, y - .5, -.45, 17, 10.2, .8, 'black', bottom=True)
        m.box(0, y + 9.7, -.45, 17.4, .3, 1, 's_gold', bottom=True)
        P = lambda pts, c, d=0.: flat(m, [(a, y + b, v + .02 + d) for a, b in pts], c, (0, 0, 1))
        if kind == 'race':
            P([(-8, 5.6), (8, 5.6), (8, 9.2), (-8, 9.2)], ('g_sky', 'g_blue'))
            P([(-8, 3.4), (8, 3.4), (8, 5.6), (-8, 5.6)], 'g_green')
            P([(-8, 0), (8, 0), (5, 4.6), (-8, 4.0)], 'g_dark')
            for a, b, k, c in ((-2.4, 1.2, 1.0, 'g_red'), (4.0, 3.2, .55, 'g_gold')):
                q = lambda pts, col, d=.03: P([(a + x * k, b + z * k) for x, z in pts], col, d)
                q([(-3.4, .5), (3.6, .35), (3.6, .7), (.8, 1.35), (-3.2, 1.4)], c)
                q([(-3.9, 1.5), (-2.7, 1.5), (-2.7, 2.2), (-3.9, 2.2)], 'g_white')
                q([(-.6, 1.3), (.7, 1.3), (.2, 1.95), (-.5, 2.0)], 'g_white', .05)
                for w in (-2.3, 2.3):
                    q([(w + .85 * cos(i * tau / 8), .6 + .85 * sin(i * tau / 8)) for i in range(8)], 'g_dark', .06)
            P([(-7.6, 8.1), (-2.4, 8.1), (-2.4, 8.9), (-7.6, 8.9)], 'g_white', .03)
            P([(-7.4, 8.25), (-6.4, 8.25), (-6.4, 8.75), (-7.4, 8.75)], 'g_red', .05)
        else:
            P([(-8, 0), (8, 0), (8, 9.2), (-8, 9.2)], ('g_dark', 'g_blue'))
            for i in range(9):
                a, b = pi * (i + .5) / 9, .09
                P([(0, 3), (11 * cos(a - b), 3 + 6.1 * sin(a - b)), (11 * cos(a + b), 3 + 6.1 * sin(a + b))], 'g_sky', .02) if abs(11 * cos(a)) < 7.5 else None
            P([(-1.9, 7.6), (-1.5, 5.2), (-.4, 4.2), (.4, 4.2), (1.5, 5.2), (1.9, 7.6)], 'g_gold', .06)
            P([(-.35, 2.4), (.35, 2.4), (.35, 4.3), (-.35, 4.3)], 'g_gold', .06)
            P([(-1.5, 1.6), (1.5, 1.6), (1.1, 2.5), (-1.1, 2.5)], 'g_gold', .06)
            for s in (-1, 1):
                P([(s * 1.8, 7.0), (s * 2.9, 7.0), (s * 2.6, 5.5), (s * 1.4, 5.0), (s * 1.5, 5.5), (s * 2.2, 5.9), (s * 2.3, 6.6), (s * 1.8, 6.6)], 'g_gold', .05)
        for i in range(2 if far else 5):
            cloth(m, -8 + i * (16 if far else 4), y + 9.9, -.45, ('a_full', 'gold', 'white')[i % 3], 1.7, 1.1, far, i, 2.6)
    return make


def flags(m, far=False):
    """깃발 다섯 개(16m)."""
    for i in range(5):
        cloth(m, -6.4 + i * 3.2, 0, 0, ('a_full', 'gold', 'white', 'gold', 'a_full')[i], 2.7, 1.9, far, i * 1.3, 9 + (i % 2) * .8)


def floodlight(m, far=False):
    """조명탑(31m)."""
    m.box(0, 0, 0, 2, 1, 2, 'conc')
    m.tube(0, 0, [(1, .55), (28, .3)], 's_steel', 5 if far else 8, True, False)
    m.box(0, 27, .2, 6.4, 4, .5, 'iron', bottom=True)
    if far:
        return flat(m, [(-2.9, 27.4, .5), (2.9, 27.4, .5), (2.9, 30.6, .5), (-2.9, 30.6, .5)], 'g_lamp', (0, 0, 1))
    for i in range(4):
        for j in range(3):
            flat(m, [(-2.9 + i * 1.5, 27.3 + j * 1.25, .5), (-1.7 + i * 1.5, 27.3 + j * 1.25, .5), (-1.7 + i * 1.5, 28.3 + j * 1.25, .5), (-2.9 + i * 1.5, 28.3 + j * 1.25, .5)], 'g_lamp', (0, 0, 1))
    m.box(0, 26.7, 0, 6.8, .15, 1.6, 's_steel', bottom=True)


# ---- 2. 첫 코너: 감싸는 관중석과 팬 축제 광장 ----
def bowl(m, far=False):
    """코너를 감싸는 한 층 관중석(12m). 뒤에 팀 색 벽과 깃발."""
    s, W = SEATS['bowl'][0], 12
    bv, bh = steps(m, W, s, far=far)
    flat(m, [(-W/2, 0, s['v0'] + .5), (W/2, 0, s['v0'] + .5), (W/2, s['h0'] + .75, s['v0'] + .5), (-W/2, s['h0'] + .75, s['v0'] + .5)], 'a_full', (0, 0, 1))
    m.box(0, s['h0'] + .62, s['v0'] + .5, W, .16, .16, 's_gold')
    for k in (-1, 1):
        m.quad([(k * W/2, 0, s['v0'] + .5), (k * W/2, s['h0'] + .3, s['v0'] + .5), (k * W/2, bh, bv), (k * W/2, 0, bv)], 'white', (k, 0, 0))
    m.box(0, 0, bv - .3, W, bh + 2.6, .5, 'white')
    flat(m, [(-W/2, bh + 1.1, bv), (W/2, bh + 1.1, bv), (W/2, bh + 2.4, bv), (-W/2, bh + 2.4, bv)], 'a_full', (0, 0, 1))
    m.box(0, bh + 2.6, bv - .3, W, .2, .7, 's_gold')
    for i in range(3):
        cloth(m, -5 + i * 4.4, bh + 2.6, bv - .3, ('a_full', 'gold', 'white')[i], 2.2, 1.4, far, i, 4)
    if not far:
        for u in (-4.5, 0, 4.5):
            m.beam((u, 0, bv - 3), (u, bh, bv - .4), .3, 's_steel', 4)


def stage(m, far=False):
    """축제 무대(24m): 조명 트러스, 화면, 스피커 탑, 금색 별."""
    W = 24
    m.box(0, 0, -5, W, 1.6, 10, 'navy')
    m.box(0, 1.6, -5, W + .3, .15, 10.3, 's_gold', bottom=True)
    P = lambda a, b, c, d, col, v: flat(m, [(a, b, v), (c, b, v), (c, d, v), (a, d, v)], col, (0, 0, 1))
    P(-10, 1.8, 10, 10, 'g_dark', -9.2)
    for i in range(5):
        P(-9.4 + i * 3.8, 2.4, -6.0 + i * 3.8, 9.4 - abs(i - 2) * 1.1, (('g_blue', 'g_sky'), ('g_red', 'g_gold'))[i % 2], -9.1)
    star(m, 0, 6, -9, 2.2, 'g_white', .1)
    for s in (-1, 1):
        for v in (-9.4, -.6):
            m.beam((s * 11.4, 0, v), (s * 11.4, 11.6, v), .5, 's_steel', 4)
        for i in range(2 if far else 5):
            m.box(s * 13.4, 1 + i * (3.2 if far else 1.3), -1.4, 1.9, 3 if far else 1.2, 1.6, 'black', bottom=True)
        cloth(m, s * 11.4, 12, -.6, 'a_full', 2.6, 1.7, far, s, 4)
    m.loft([[(-12.6, 11, v), (-6, 13.2, v), (0, 14, v), (6, 13.2, v), (12.6, 11, v)] for v in (-10.4, .8)], lambda j, i: 'a_full' if i % 2 else 'white', False, closed=False, out=(0, 1, 0))
    m.loft([[(-12.6, 10.8, v), (0, 13.7, v), (12.6, 10.8, v)] for v in (-10.4, .8)], 'cream', False, closed=False, out=(0, -1, 0))
    m.beam((-11.4, 11, -.6), (11.4, 11, -.6), .4, 's_steel', 4)
    if not far:
        for i in range(9):
            m.tube(-9.6 + i * 2.4, -.6, [(10.2, .32), (10.8, .2)], 'black', 6, False)
            flat(m, ring_at(-9.6 + i * 2.4, -.6, .3, 10.19, 6), ('g_gold', 'g_red', 'g_sky')[i % 3], (0, -1, 0))
        for u, c in ((-4, 'red'), (0, 'gold'), (4, 'teal')):
            m.box(u, 1.75, -4, .4, .85, .3, 'navy')
            m.box(u, 2.6, -4, .52, .66, .34, c)
            m.box(u, 3.28, -4, .27, .3, .27, 'skin')
        m.box(6.5, 1.75, -6.4, 3.4, 1.1, 1.4, 'white')
        m.tube(-6.5, -6.5, [(1.75, .9), (2.7, .9)], 'red', 9)


def marquee(m, far=False):
    """뾰족 지붕 천막(9m): 팀 색과 흰색 줄무늬, 금색 꼭대기."""
    n, R = 8 if far else 12, 4.8
    lo, hi = ring_at(0, 0, R, 2.7, n, .5), ring_at(0, 0, 1.4, 5.2, n, .5)
    lip = ring_at(0, 0, R + .05, 2.1, n, .5)
    for i in range(n):
        k, c = (i + 1) % n, 'a_full' if i % 2 else 'white'
        o = (lo[i][0] + lo[k][0], 3, lo[i][2] + lo[k][2])
        m.quad((lo[i], lo[k], hi[k], hi[i]), c, o)
        m.quad((hi[i], hi[k], (0, 7.6, 0)), c, o)
        m.quad((lip[i], lip[k], lo[k], lo[i]), 'white' if i % 2 else 'a_full', (o[0], 0, o[2]))
    m.beam((0, 0, 0), (0, 8.4, 0), .14, 's_gold', 3)
    cloth(m, 0, 8.2, 0, 'gold', 1.3, .7, far, 0, .8)
    if not far:
        for i in range(0, n, 2):
            m.beam((lo[i][0], 0, lo[i][2]), lo[i], .1, 's_steel', 3)
        m.box(0, 0, 0, 3.4, 1.05, 1.6, 'wood')
        m.box(0, 1.05, 0, 3.6, .1, 1.8, 'white')
        for i in range(6):
            m.box(-1.4 + i * .55, 1.15, .1, .32, .34, .32, ('red', 'gold', 'teal')[i % 3])


def bigtop(m, far=False):
    """큰 흰 천막(22m): 봉우리 셋, 금색 테, 유리 앞면."""
    W, D = 22, 11
    for i in range(3):
        u = -W/3 + i * W/3
        a = [(u - W/6, 3.6, -D/2), (u + W/6, 3.6, -D/2), (u + W/6, 3.6, D/2), (u - W/6, 3.6, D/2)]
        q = 1.1
        b = [(u - q, 6.6, -q), (u + q, 6.6, -q), (u + q, 6.6, q), (u - q, 6.6, q)]
        for k in range(4):
            j = (k + 1) % 4
            o = (a[k][0] + a[j][0] - 2 * u, 4, a[k][2] + a[j][2])
            m.quad((a[k], a[j], b[j], b[k]), 'white' if (i + k) % 2 else 'cream', o)
            m.quad((b[k], b[j], (u, 9.0, 0)), 'white', o)
        cloth(m, u, 8.8, 0, 'a_full', 1.8, 1.0, far, i, 1.6)
    m.box(0, 3.2, 0, W + .2, .45, D + .2, 's_gold', bottom=True)
    for s, k in (('f', D/2), ('b', -D/2)):
        w = Wall(m, s, 0, k - (.2 if s == 'f' else -.2))
        w.rect(0, 0, W - .4, 3.2, 0, ('p_pane', 'p_sky'))
        for i in range(0 if far else 9):
            w.bar(-W/2 + .3 + i * (W - .6) / 8, 0, .16, 3.2, .2, 'white')
    for s in (-1, 1):
        m.quad([(s * (W/2 - .2), 0, -D/2), (s * (W/2 - .2), 0, D/2), (s * (W/2 - .2), 3.2, D/2), (s * (W/2 - .2), 3.2, -D/2)], 'white', (s, 0, 0))


def wheel(m, u, v, r, w=.3, far=False, hub='s_steel'):
    n = 6 if far else 10
    ring = lambda z, q: [(u + q * cos(i * tau / n), r + q * sin(i * tau / n), z) for i in range(n)]
    s = 1 if v > 0 else -1
    m.loft([ring(v - w/2, r), ring(v + w/2, r)], 'tyre', True, caps=('tyre', 'tyre'))
    if not far:
        m.quad(ring(v + s * (w/2 + .01), r * .55), hub, (0, 0, s))


def foodtruck(kind):
    """푸드트럭(7m): 팀 색 차체, 줄무늬 차양, 지붕 위 큰 음식 모형."""
    def make(m, far=False):
        m.box(-.5, .55, 0, 5.6, 2.5, 2.4, 'a_full', .0 if far else .12, bottom=True)
        m.box(3.0, .55, 0, 1.7, 1.9, 2.3, 'white', .0 if far else .2, bottom=True)
        m.box(-.5, .75, 0, 5.66, .3, 2.46, 'white', bottom=True)
        Wall(m, 'r', 3.86, 0).rect(0, 1.4, 1.9, .85, .01, ('p_pane', 'p_sky'))
        for s in ('f', 'b'):
            w = Wall(m, s, 3.1, 1.16 if s == 'f' else -1.16)
            w.rect(0, 1.4, 1.1, .8, .01, ('p_pane', 'p_sky'))
        f = Wall(m, 'f', -.7, 1.2)
        f.rect(0, 1.35, 3.6, 1.2, .03, 'g_lamp')
        f.bar(0, 1.2, 3.9, .12, .7, 'wood')
        n = 3 if far else 8
        for i in range(n):
            a, b = -2.7 + 4 * i / n, -2.7 + 4 * (i + 1) / n
            for d, o in ((0, 1), (-.04, -1)):
                flat(m, [(a, 2.75 + d, 1.2), (b, 2.75 + d, 1.2), (b, 2.3 + d, 2.6), (a, 2.3 + d, 2.6)], 'white' if i % 2 else 'a_dark', (0, o, 0))
        for u in (-2.2, 2.6):
            for v in (-1.0, 1.0):
                wheel(m, u, v, .48, .3, far)
        if kind == 'burger':
            m.tube(-.8, 0, [(3.05, .9), (3.4, .98)], 'wood', 6 if far else 10)
            m.tube(-.8, 0, [(3.4, 1.05), (3.6, 1.05)], 'green', 6 if far else 10)
            m.tube(-.8, 0, [(3.6, .98), (3.85, .98)], 'woodd', 6 if far else 10)
            m.tube(-.8, 0, [(3.85, 1.02), (4.25, .9), (4.6, .3)], 'orange', 6 if far else 10)
        elif kind == 'ice':
            m.tube(-.8, 0, [(3.05, .12), (4.5, .6)], 'orange', 6 if far else 9)
            m.tube(-.8, 0, [(4.5, .75), (5.0, .85), (5.5, .5), (5.9, .08)], 'pink', 6 if far else 9)
        else:
            m.tube(-.8, 0, [(3.05, .5), (4.4, .68), (4.5, .75), (4.6, .7)], lambda j, i: ('red', 'white')[(i // 2) % 2], 8)
            m.beam((-.7, 4.5, 0), (-.3, 5.5, 0), .14, 'white', 4)
        if not far:
            for i in range(3):
                m.box(-2 + i * 1.2, 1.32, 1.35, .25, .35, .25, ('red', 'gold', 'white')[i])
            m.box(-3.2, 0, 2.9, .8, 1.2, .08, 'navy', bottom=True)
    return make


def balloon(m, far=False):
    """열기구: 팀 색·흰색·금색 조각 무늬, 바구니, 불꽃. 배치할 때 높이를 준다."""
    n = 10 if far else 20
    prof = [(3.6, 1.6), (5.4, 3.3), (8.2, 5.6), (11.2, 6.9), (14.2, 7.0), (16.8, 5.8), (18.6, 3.6), (19.5, .5)]
    if far:
        prof = [prof[i] for i in (0, 2, 4, 6, 7)]
    def pick(j, i):
        if not far and j == 3:
            return 'gold' if i % 2 else 'white'
        return ('a_full', 'white', 'a_full', 'gold')[(i // (1 if far else 2)) % 4]
    m.tube(0, 0, prof, pick, n, not far)
    m.box(0, 0, 0, 1.5, 1.2, 1.5, 'wood', bottom=True)
    m.box(0, 1.15, 0, 1.7, .16, 1.7, 'woodd', bottom=True)
    for a in (-1, 1):
        for b in (-1, 1):
            m.beam((a * .7, 1.2, b * .7), (a * 1.05, 3.7, b * 1.05), .05, 'iron', 3)
    if not far:
        m.tube(0, 0, [(2.4, .25), (3.2, .3), (4.6, .05)], 'g_gold', 6)
        for u, c in ((-.35, 'red'), (.35, 'blue')):
            m.box(u, .9, 0, .4, .8, .3, c)
            m.box(u, 1.7, 0, .26, .3, .26, 'skin')


def gate(m, far=False):
    """축제 입구 공기 아치(16m): 팀 색 관과 금색 별."""
    n = 6 if far else 12
    path = [(8 * cos(pi * i / n), 9.0 * sin(pi * i / n) ** .8 if 0 < i < n else 0, 0) for i in range(n + 1)]
    k = 5 if far else 8
    rings = []
    for i, p in enumerate(path):
        a, b = path[max(0, i - 1)], path[min(n, i + 1)]
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        q = (-(b[1] - a[1]) / d, (b[0] - a[0]) / d)
        rings.append([(p[0] + q[0] * 1.0 * cos(t * tau / k), p[1] + q[1] * 1.0 * cos(t * tau / k), 1.0 * sin(t * tau / k)) for t in range(k)])
    m.loft(rings, lambda j, i: 'white' if (j % 4) == 1 else 'a_full', True)
    star(m, 0, 11.4, .1, 1.7, 's_gold', .5)
    star(m, 0, 11.4, .1, 1.7, 's_gold', -.5)
    m.box(0, 7.0, 0, 9, 1.5, .3, 'navy', bottom=True)
    if not far:
        for i in range(7):
            star(m, -3.6 + i * 1.2, 7.75, .16, .42, 'gold', .05)


def kiosk(m, far=False):
    """기념품 매대(5m): 팀 색 지붕, 모자와 셔츠."""
    m.box(0, 0, 0, 5, 1.05, 2.4, 'white')
    m.box(0, 1.05, 0, 5.2, .1, 2.6, 'wood')
    for a in (-1, 1):
        for b in (-1, 1):
            m.beam((a * 2.4, 1.1, b * 1.1), (a * 2.4, 2.9, b * 1.1), .1, 'white', 3)
    a = [(-2.9, 2.8, -1.7), (2.9, 2.8, -1.7), (2.9, 2.8, 1.7), (-2.9, 2.8, 1.7)]
    for k in range(4):
        p, q = a[k], a[(k + 1) % 4]
        m.quad((p, q, (.9 if q[0] > 0 else -.9, 4.0, 0), (.9 if p[0] > 0 else -.9, 4.0, 0)) if p[0] != q[0] else (p, q, (.9 if q[0] > 0 else -.9, 4.0, 0)), 'a_full', (p[0] + q[0], 2, p[2] + q[2]))
        m.quad((p, q, (q[0], 2.4, q[2]), (p[0], 2.4, p[2])), 'white', (p[0] + q[0], 0, p[2] + q[2]))
    flat(m, [(-2.4, 1.1, -1.1), (2.4, 1.1, -1.1), (2.4, 2.7, -1.1), (-2.4, 2.7, -1.1)], 'navy', (0, 0, 1))
    if not far:
        for i in range(6):
            m.box(-2 + i * .8, 1.7, -1.0, .5, .65, .08, ('red', 'gold', 'teal', 'white', 'orange', 'blue')[i], bottom=True)
            m.box(-2 + i * .8, 1.15, .6, .4, .2, .4, ('gold', 'red', 'white')[i % 3])


# ---- 3. 스타디움: 챔피언 트로피 ----
def trophy(m, far=False):
    """대표 상징물(43m): 자오선 고리가 도는 공을 올린 거대한 챔피언 컵. 받침에 계단과 별."""
    n = 14 if far else 28
    oct_ = lambda r, h: ring_at(0, 0, r, h, 8, .5)
    for r, a, b, c in ((13, 0, 1.0, 'stone'), (11.4, 1.0, 2.0, 'stone'), (9.8, 2.0, 3.0, 'stone')):
        m.loft([oct_(r, a), oct_(r, b)], c, False, caps=(False, c))
    m.loft([oct_(7.6, 3), oct_(6.4, 10.2)], 'navy', False)
    m.loft([oct_(7.0, 10.2), oct_(7.0, 11.0)], 's_gold', False, caps=(False, 's_gold'))
    m.loft([oct_(7.9, 3), oct_(7.9, 3.7)], 's_gold', False, caps=(False, 's_gold'))
    for i in range(8):
        a = i * tau / 8
        c, s = cos(a), sin(a)
        if far:
            continue
        r = 7.0 * cos(pi / 8)
        P = [((1.6 if k % 2 == 0 else .68) * sin(k * pi / 5), 6.8 + (1.6 if k % 2 == 0 else .68) * cos(k * pi / 5)) for k in range(10)]
        at = lambda x, y, d: (s * (r + d - (y - 6.8) * .16) + c * x, y, c * (r + d - (y - 6.8) * .16) - s * x)
        for k in range(10):
            m.quad((at(*P[k], .06), at(*P[(k + 1) % 10], .06), at(0, 6.8, .5)), 's_goldl', (s, 0, c))
    # 컵: 아래부터 받침, 가는 목, 넓은 몸통, 입술
    cup = [(11, 4.6), (11.7, 4.4), (12.4, 2.9), (13.6, 1.5), (15.4, 1.15), (16.6, 1.75), (17.2, 1.75), (17.8, 1.3), (18.8, 2.6), (20.6, 4.7), (23.4, 6.0), (27.0, 6.7), (30.4, 7.3), (31.0, 7.75), (31.6, 7.7)]
    pick = lambda j, i: 's_goldl' if j in (5, 12, 13) else ('s_goldd' if j in (3, 7) else ('s_gold' if j < 9 or i % 2 or j > 11 else 's_goldl'))
    m.tube(0, 0, cup, pick, n, True, 's_goldd')
    for s in (-1, 1):   # 두 귀 손잡이
        pipe(m, [(s * 6.5, 28.6, 0), (s * 10.6, 29.8, 0), (s * 11.4, 25.4, 0), (s * 8.8, 21.4, 0), (s * 4.6, 20.8, 0)], .55, 's_gold', 5 if far else 8, bend=3)
    # 위: 공과 자오선 고리
    ball = [(31.6 + 5.0 + 4.0 * sin(-pi/2 + pi * k / (6 if far else 10)), 4.0 * cos(-pi/2 + pi * k / (6 if far else 10)) + .02) for k in range((6 if far else 10) + 1)]
    m.tube(0, 0, [(31.0, 1.4), (32.8, 1.0)], 's_gold', 8)
    m.tube(0, 0, ball, lambda j, i: 'navyl' if (i // 2 + j) % 3 else 's_steel', n, True)
    N = 14 if far else 32
    for tilt, R in ((0., 5.3), (1.05, 5.0), (-1.05, 5.0)):
        P = []
        for i in range(N):
            a = i * tau / N
            x, y = R * cos(a), R * sin(a)
            P.append((x * cos(tilt), 36.6 + y, x * sin(tilt)))
        k = 4
        rings = []
        for i in range(N):
            a = i * tau / N
            e = (cos(a) * cos(tilt), sin(a), cos(a) * sin(tilt))
            f = (-sin(tilt), 0, cos(tilt))
            rings.append([tuple(P[i][c] + (e[c] * cos(t * tau / k + pi/4) + f[c] * sin(t * tau / k + pi/4)) * .34 for c in range(3)) for t in range(k)])
        m.loft(rings + [rings[0]], 's_goldl', False)
    if not far:
        for i in range(8):
            a = (i + .5) * tau / 8
            q = (12.2 * sin(a), 12.2 * cos(a))
            m.beam((q[0], 1, q[1]), (q[0], 9, q[1]), .16, 's_steel', 4)
            cloth(m, q[0], 1, q[1], ('a_full', 'gold')[i % 2], 2.2, 1.5, False, i, 8)


def ribbon(m, far=False):
    """바닥에서 솟은 금색 조형 띠(14m): 트로피로 이어지는 길 장식."""
    n = 6 if far else 14
    for k, c in ((0, 's_gold'), (1, 'a_full')):
        rows = [[(-7 + 14 * i / n, 1.0 + 3.4 * (1 + sin(i / n * tau + k * 2.2)) * .5 + w * .9, -1 + 2 * k + .7 * cos(i / n * tau)) for i in range(n + 1)] for w in (0, 1)]
        m.loft(rows, c, True, closed=False)
    for i in range(3):
        m.beam((-5 + i * 5, 0, 0), (-5 + i * 5, 2.4, 0), .2, 's_steel', 3)


# ---- 4. 연속 코너: 언덕 관중, 야영장, 호수 ----
def hill(m, far=False):
    """관중이 앉는 잔디 언덕(38m). 앞 경사는 seats.json 의 hill 줄과 같은 기울기."""
    s = SEATS['hill'][0]
    W, n = 38, 6 if far else 12
    top = s['h0'] + s['rows'] * s['dh']
    prof = [(1.2, -.25), (s['v0'] + .9, s['h0'] - .45), (s['v0'] + s['rows'] * s['dv'] * .5, s['h0'] + s['rows'] * s['dh'] * .5), (s['v0'] + s['rows'] * s['dv'], top - .06), (s['v0'] + s['rows'] * s['dv'] - 3, top + .3), (-23, 2.4), (-28, -.25)]
    r = random.Random(4)
    g = []
    for i in range(n + 1):
        x = -1 + 2 * i / n
        k = min(1, max(0, 1 - max(0, abs(x) - .8) / .2)) ** .8
        g.append([(x * W/2, -.25 + (h + .25) * k, v * (.75 + .25 * k)) for v, h in prof])
    for i in range(n):
        for j in range(len(prof) - 1):
            m.quad((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]), ('turf0', 'turf1') if (i + j) % 2 else ('turf1', 'turf0'), (0, 1, .2), True)
    # 능선 위 깃발과 작은 매점
    for i in range(2 if far else 4):
        cloth(m, -12 + i * (24 if far else 8), top, -15.2, ('a_full', 'gold')[i % 2], 2.4, 1.6, far, i, 5.5)
    if not far:
        for i in range(5):       # 돗자리
            u, j = -12 + i * 6, (i * 3) % 6 + 1
            v, h = s['v0'] + j * s['dv'], s['h0'] + j * s['dh'] + .04
            q = -s['dh'] / s['dv'] * .75
            flat(m, [(u - 1.1, h - q, v + .75), (u + 1.1, h - q, v + .75), (u + 1.1, h + q, v - .75), (u - 1.1, h + q, v - .75)], ('red', 'white', 'gold', 'teal', 'orange')[i])


def camper(m, far=False):
    """캠핑카(7.5m): 흰 차체, 팀 색 띠, 펼친 차양."""
    m.box(-.6, .6, 0, 6.2, 2.5, 2.4, 'white', 0 if far else .16, bottom=True)
    m.box(3.2, .6, 0, 1.6, 1.4, 2.3, 'white', 0 if far else .16, bottom=True)
    m.box(2.6, 2.1, 0, 2.0, 1.0, 2.36, 'white', 0 if far else .16, bottom=True)
    m.quad([(3.55, 2.0, -1), (3.55, 2.0, 1), (3.0, 2.75, 1), (3.0, 2.75, -1)], ('p_pane', 'p_sky'), (1, .4, 0))
    for s in (-1, 1):
        w = Wall(m, 'f' if s > 0 else 'b', 0, s * 1.2)
        w.rect(-.6, 1.05, 6.2, .42, .02, 'a_full')
        for a in (-2.6, .4):
            w.rect(a if s > 0 else -a, 1.75, 1.3, .8, .02, ('p_pane', 'p_sky'))
        w.rect(-1.1 if s > 0 else 1.1, .7, .75, 1.9, .03, 'cream')
        for u in (-2.2, 2.7):
            wheel(m, u, s * 1.02, .46, .3, far)
    for d, o in ((0, 1), (-.04, -1)):
        flat(m, [(-3.2, 2.9 + d, 1.2), (1.4, 2.9 + d, 1.2), (1.4, 2.4 + d, 3.6), (-3.2, 2.4 + d, 3.6)], 'a_full' if o > 0 else 'cream', (0, o, 0))
    if not far:
        for u in (-3.1, 1.3):
            m.beam((u, 0, 3.5), (u, 2.45, 3.5), .06, 's_steel', 3)
        m.box(-1, 0, 2.8, 1.4, .72, .8, 'wood')
        for u, c in ((-2.3, 'red'), (.4, 'blue')):
            m.box(u, .15, 2.8, .6, .35, .6, c, bottom=True)
            m.box(u + (-.27 if u < 0 else .27), .5, 2.8, .08, .55, .6, c)
        m.box(-1.5, 3.1, 0, 1.4, .25, 1.0, 'conc')


def caravan(m, far=False):
    """둥근 이동 숙소(5m)와 작은 깃발."""
    n = 4 if far else 9
    side = [(-2.4, .5)] + [(-2.4 + .8 * (1 - cos(pi/2 * i / n)), 1.9 + .8 * sin(pi/2 * i / n)) for i in range(n + 1)] + [(1.5 + .9 * sin(pi/2 * i / n), 1.8 + .9 * cos(pi/2 * i / n)) for i in range(n + 1)] + [(2.4, .5)]
    rings = [[(x, y, v) for x, y in side] for v in (-1.1, 1.1)]
    m.loft(rings, lambda j, i: 'white', True, caps=('white', 'white'))
    for s in ('f', 'b'):
        w = Wall(m, s, 0, 1.12 if s == 'f' else -1.12)
        w.rect(0, .7, 4.5, .6, .01, 'a_full')
        w.rect(-1.2, 1.5, 1.0, .7, .01, ('p_pane', 'p_sky'))
        w.rect(.4, .75, .8, 1.6, .02, 'cream')
    for v in (-1, 1):
        wheel(m, 0, v, .4, .25, far)
    m.beam((2.4, .55, 0), (3.6, .5, 0), .12, 'iron', 3)
    cloth(m, -2.2, 0, 1.6, 'gold', 1.6, 1.0, far, 0, 4.6)


def tents(m, far=False):
    """작은 둥근 텐트 셋."""
    for u, v, c, r in ((-3.4, 0, 'a_full', 1.7), (.4, -1.4, 'gold', 1.5), (3.6, .3, 'a_dark', 1.8)):
        n = 6 if far else 8
        m.tube(u, v, [(0, r), (r * .45, r * .88), (r * .78, r * .5), (r * .88, .05)], lambda j, i: 'white' if i % 4 == 0 else c, n, False)
        if not far:
            m.quad([(u - .45, 0, v + r + .02), (u + .45, 0, v + r + .02), (u, 1.0, v + r * .82)], 'navy', (0, .3, 1))


def lake(m, far=False):
    """계단 호수(56×34m): 낮은 운전 시점에서도 물이 보이도록 네 단으로 올라가며 물이 흘러내린다. 가운데 물기둥, 오리배, 버드나무 둔덕."""
    n = 8 if far else 16
    # 단마다 (물 높이, 앞면 v, 뒤 v, 반폭). 앞면은 둥글게 휜다
    T = ((1.15, 17, 5, 25), (2.5, 5, -3, 21), (4.0, -3, -10, 16.5), (5.7, -10, -16, 11.5))
    arc = lambda w, v, i, k=4.0: (w * (2 * i / n - 1), v - k * (2 * i / n - 1) ** 2)
    low = -.3
    for j, (h, v0, v1, w) in enumerate(T):
        f = [arc(w, v0, i) for i in range(n + 1)]
        g = [(w * (2 * i / n - 1), v1 - 4.6) for i in range(n + 1)]
        for i in range(n):
            m.quad([(f[i][0], h, f[i][1]), (f[i + 1][0], h, f[i + 1][1]), (g[i + 1][0], h, g[i + 1][1]), (g[i][0], h, g[i][1])], 'lakeb', (0, 1, 0))
            # 앞면: 바깥 단은 돌, 안쪽 단은 흘러내리는 물
            A, B = f[i], f[i + 1]
            fall = j > 0 and abs(2 * (i + .5) / n - 1) < .82
            m.quad([(A[0], low, A[1] + .02), (B[0], low, B[1] + .02), (B[0], h, B[1]), (A[0], h, A[1])], 'g_fall' if fall else 'stone', (0, 0, 1))
            if fall:
                for q in ((.3,) if far else (.2, .62)):   # 하얀 물줄기
                    c, d = A[0] + (B[0] - A[0]) * q, A[1] + (B[1] - A[1]) * q + .1
                    m.quad([(c, low, d), (c + (B[0] - A[0]) * .2, low, d), (c + (B[0] - A[0]) * .16, h, d), (c + (B[0] - A[0]) * .04, h, d)], 'g_foam', (0, 0, 1))
                m.box((A[0] + B[0]) / 2, low, (A[1] + B[1]) / 2 + .5, (B[0] - A[0]) * .95, .28, 1.0, 'g_foam')
            m.beam((A[0], h + .06, A[1] + .12), (B[0], h + .06, B[1] + .12), .3 if j else .42, 's_gold' if j == 0 else 'stone', 4)
        # 옆 둔덕
        for s in (-1, 1):
            u, vv = s * w, v0 - 4
            m.quad([(u, -.3, vv + .6), (u, h, vv), (u, h, v1 - 4.6), (u, -.3, v1 - 4.6)], 'stone', (s, 0, 0))
            blob(m, s * (w + 1.6), h * .4, (vv + v1 - 4) / 2, (3.2, 1.5 + h * .55, (vv - v1 + 5) / 2 + 1), j * 2 + s, ('leaf0', 'leaf1'), 1, .16)
        low = h
    m.quad([(-11.5, 0, -20.6), (11.5, 0, -20.6), (11.5, 5.7, -20.6), (-11.5, 5.7, -20.6)], 'stone', (0, 0, -1))
    # 물기둥: 맨 위 큰 것과 앞 못의 작은 것들
    J = [(0, 5.7, -14.5, 10, 1.3)] + [(u, 1.15, 10.5 - abs(u) * .12, 4.6, .55) for u in ((-15, 15) if far else (-18, -9, 9, 18))]
    for u, h, v, H, r in J:
        m.tube(u, v, [(h, r * .7), (h + H * .45, r * .42), (h + H * .8, r * .5), (h + H, r * .05)], ('g_foam', 'g_foam2'), 5 if far else 6, True)
    if not far:
        for u, v, c in ((-13, 12, 'white'), (3, 13.2, 'gold'), (13.5, 11.5, 'white')):   # 오리배
            m.box(u, 1.15, v, 2.8, .8, 1.5, c, .2)
            m.beam((u + 1.1, 1.8, v), (u + 1.3, 3.2, v), .34, c, 4)
            m.box(u + 1.45, 3.1, v, .7, .45, .4, c)
            m.box(u - .3, 2.8, v, 1.6, .14, 1.4, 'red', bottom=True)
            for k in (-.9, .4):
                m.beam((u + k, 1.9, v), (u + k, 2.8, v), .1, 'white', 3)


def fountain(m, far=False):
    """분수(17m): 3단 돌 수반과 물기둥, 둘레 물줄기 열두 개."""
    n = 10 if far else 18
    for r, h, H in ((8, 0, 1.2), (4.6, 1.2, 1.6), (2.4, 2.8, 1.6)):
        m.tube(0, 0, [(h, r), (h + H, r * 1.04)], 'stone', n, False, False)
        flat(m, ring_at(0, 0, r * 1.02, h + H - .1, n), 'lakeb')
        m.tube(0, 0, [(h + H - .05, r * 1.08), (h + H + .12, r * 1.08)], 's_gold', n, False, False)
        if h:
            m.tube(0, 0, [(h - .3, r * 1.12), (h + H, r * 1.06)], 'g_foam2', n, False, False)
    m.tube(0, 0, [(4.4, .5), (9, .34), (13, .5), (15.6, .75), (17, .1)], ('g_foam2', 'g_foam'), 6 if far else 9, True)
    m.tube(0, 0, [(4.4, 1.5), (6.4, 1.0), (9.4, .3)], ('g_foam', 'g_foam2'), 6 if far else 9, True, False)
    for i in range(6 if far else 12):
        a = i * tau / (6 if far else 12)
        P = [((7.2 - 5.6 * t) * sin(a), 1.2 + 9.6 * t * (1.32 - t) * 1.5, (7.2 - 5.6 * t) * cos(a)) for t in (0, .25, .5, .75, 1)]
        for p, q in zip(P, P[1:]):
            m.beam(p, q, .22, 'g_foam', 3)


def tree(seed, kind='round'):
    def make(m, far=False):
        r = random.Random(seed)
        c = ('gleaf0', 'gleaf1') if kind == 'gold' else ('leaf0', 'leaf1')
        if kind == 'poplar':
            m.tube(0, 0, [(-.3, .22), (2, .18)], 'bark', 4 if far else 6, False, False)
            n = 5 if far else 7
            lv = [(1.3, .7), (3.2, 1.5), (6.2, 1.45), (9.4, .9), (11.4, .1)]
            m.loft([[(q * r.uniform(.85, 1.15) * sin(i * tau / n), h, q * r.uniform(.85, 1.15) * cos(i * tau / n)) for i in range(n)] for h, q in lv], lambda j, i: c[1] if (i + j) % 3 == 0 else c[0], False, caps=(c[0], c[1]))
        elif kind == 'pine':
            m.tube(0, 0, [(-.3, .25), (2.4, .2)], 'bark', 4 if far else 6, False, False)
            n = 5 if far else 8
            for h, q, H in ((1.8, 2.7, 3.4), (3.9, 2.1, 3.0), (5.9, 1.45, 3.2))[: 2 if far else 3]:
                m.tube(0, 0, [(h, q), (h + H, .05)], ('pine0', 'pine1'), n, False)
        else:
            m.tube(0, 0, [(-.3, .3), (3.0, .2)], 'bark', 4 if far else 6, False, False)
            for i in range(2 if far else 5):
                a = i * 2.4
                q = 0 if i == 0 else 1.35
                blob(m, q * cos(a), 4.4 + (i % 3) * .75, q * sin(a), (2.2 - i * .12, 1.75, 2.1 - i * .12), seed * 7 + i, c, 1, .18)
    return make


def hedge(m, far=False):
    """다듬은 울타리 나무와 꽃 띠(10m): 금색·흰색·빨강."""
    m.box(0, -.1, -.6, 10, 1.3, 1.1, ('leaf0', 'leaf1'), 0 if far else .15)
    for i, c in enumerate(('gold', 'white', 'red')):
        flat(m, [(-5, .22 + i * .14, .95 - i * .35), (5, .22 + i * .14, .95 - i * .35), (5, .36 + i * .14, .6 - i * .35), (-5, .36 + i * .14, .6 - i * .35)], c, (0, 1, .5))
    m.box(0, -.1, .98, 10, .3, .12, 'stone')
    for u in (() if far else (-4, 0, 4)):
        blob(m, u, 1.7, -.6, (.75, .8, .75), int(u) + 9, ('leaf0', 'leaf1'), 1, .06)


# ---- 5. 팀 마을 ----
def hauler(m, far=False):
    """팀 수송 트럭(16m): 팀 색 짐칸, 흰 물결 띠, 금색 줄."""
    m.box(-1.6, 1.0, 0, 12.4, 3.0, 2.55, 'a_full', bottom=True)
    for s in ('f', 'b'):
        w = Wall(m, s, -1.6, 1.29 if s == 'f' else -1.29)
        k = 1 if s == 'f' else -1
        w.face([(-6.1, 1.3), (k * 1 - 1, 1.3), (k * 1 + 2.4, 3.9), (-6.1, 3.9)] if k > 0 else [(6.1, 1.3), (0, 1.3), (-3.4, 3.9), (6.1, 3.9)], .01, 'white')
        w.rect(0, 1.02, 12.3, .2, .02, 's_gold')
        star(m, 1.9, 2.6, k * 1.31, .85, 's_goldl', k * .1)
    m.box(-1.6, 4.0, 0, 12.4, .1, 2.6, 'white')
    m.box(6.3, .7, 0, 2.5, 2.9, 2.5, 'a_dark', 0 if far else .2, bottom=True)
    Wall(m, 'r', 7.56, 0).rect(0, 2.1, 2.1, 1.1, .01, ('p_pane', 'p_sky'))
    for s in ('f', 'b'):
        Wall(m, s, 6.5, 1.26 if s == 'f' else -1.26).rect(0, 2.1, 1.2, .9, .01, ('p_pane', 'p_sky'))
    m.box(7.5, .45, 0, .3, .5, 2.5, 's_steel', bottom=True)
    for u in (-6.4, -5.2, 3.6, 6.6):
        for v in (-1.05, 1.05):
            wheel(m, u, v, .55, .35, far)


def motorhome(m, far=False):
    """팀 접대관(14m): 통유리 두 층, 팀 색 지붕 날개, 옥상 난간."""
    m.box(0, 0, -5, 14, .35, 11, 'conc')
    m.box(0, .35, -5, 12.8, 3.0, 9, ('p_pane', 'p_sky'))
    m.box(0, 3.35, -4.6, 14.2, .5, 11, 'a_full', bottom=True)
    m.box(0, 3.85, -5.4, 12.2, 2.7, 8, ('p_pane', 'p_sky'))
    m.box(0, 6.55, -5, 14, .45, 10.4, 'white', bottom=True)
    m.box(0, 6.62, .25, 14, .3, .1, 's_gold', bottom=True)
    for s in (-1, 1):
        m.quad([(s * 7, 0, .7), (s * 7, 0, -1.6), (s * 7, 8.6, -3.6), (s * 7, 8.6, -1.2)], 'a_full', (s, 0, 0))
        m.quad([(s * 6.7, 0, .7), (s * 6.7, 0, -1.6), (s * 6.7, 8.6, -3.6), (s * 6.7, 8.6, -1.2)], 'a_dark', (-s, 0, 0))
        m.quad([(s * 7, 0, .7), (s * 6.7, 0, .7), (s * 6.7, 8.6, -1.2), (s * 7, 8.6, -1.2)], 's_gold', (0, .2, 1))
    for i in range(3 if far else 8):
        m.box(-6.2 + i * 12.4 / (2 if far else 7), .35, -.45, .18, 3.0, .2, 'white')
        m.box(-5.9 + i * 11.8 / (2 if far else 7), 3.85, -1.35, .18, 2.7, .2, 'white')
    flat(m, [(-6.6, 7, 0), (6.6, 7, 0), (6.6, 8.0, 0), (-6.6, 8.0, 0)], 'p_sky')
    m.box(0, 8.0, 0, 13.2, .08, .1, 's_gold')
    m.box(2.5, 9.6, -5.5, 6, .2, 4, 'a_full', bottom=True)
    for a in (-.2, 5.2):
        m.beam((a, 7, -5.5), (a, 9.6, -5.5), .14, 's_steel', 3)
    if not far:
        for u in (-4, -1, 3):
            m.tube(u, 1.6, [(0, .05), (.95, .05), (1.0, .5), (1.05, .5)], 'white', 7, False)
        m.box(0, .35, .15, 2.6, .12, .9, 'a_dark')
    for i in range(2):
        cloth(m, -5 + i * 9.4, 7, -9, ('a_full', 'gold')[i], 2.4, 1.5, far, i, 5)


def paddocktent(m, far=False):
    """정비 천막(12m): 팀 색 지붕 아래 전시 경주차와 타이어 탑, 공구함."""
    W, D = 12, 8
    for s in (-1, 1):
        flat(m, [(-W/2, 3.4, s * D/2), (W/2, 3.4, s * D/2), (W/2, 5.4, 0), (-W/2, 5.4, 0)], 'a_full', (0, 1, s))
        flat(m, [(-W/2, 3.35, s * D/2), (W/2, 3.35, s * D/2), (W/2, 5.35, 0), (-W/2, 5.35, 0)], 'cream', (0, -1, 0))
        flat(m, [(-W/2, 2.8, s * D/2), (W/2, 2.8, s * D/2), (W/2, 3.4, s * D/2), (-W/2, 3.4, s * D/2)], 'white')
        m.quad([(s * W/2, 3.4, -D/2), (s * W/2, 3.4, D/2), (s * W/2, 5.4, 0)], 'white', (s, 0, 0))
        for v in (-D/2, D/2):
            m.beam((s * (W/2 - .1), 0, v), (s * (W/2 - .1), 3.4, v), .16, 's_steel', 3 if far else 4)
    flat(m, [(-W/2, 0, -D/2 + .1), (W/2, 0, -D/2 + .1), (W/2, 3.4, -D/2 + .1), (-W/2, 3.4, -D/2 + .1)], 'navy', (0, 0, 1))
    if far:
        return m.box(0, 0, 0, 5, 1, 2, 'a_dark')
    # 단순한 전시 차
    m.box(0, .3, .6, 4.6, .3, 1.1, 'a_dark', bottom=True)
    m.box(-.6, .55, .6, 2.4, .55, .7, 'a_full', .12)
    m.box(1.9, .45, .6, 1.8, .3, .42, 'a_full', .08)
    m.box(-2.3, .85, .6, .5, .12, 1.7, 'white', bottom=True)
    m.box(2.7, .22, .6, .5, .1, 1.8, 'white', bottom=True)
    for u in (-1.6, 1.6):
        for v in (-.95, .95):
            wheel(m, u, .6 + v, .34, .34, False)
    for i in range(4):
        m.tube(-5 + i * .8, -2.9, [(0, .36), (1.5 if i % 2 else 1.1, .36)], 'tyre', 8)
    for i in range(3):
        m.box(1.4 + i * 1.4, 0, -3.1, 1.2, 1.1, .7, ('red', 'a_full', 'gold')[i])


def dish(m, u, h, v, r, a=.8, far=False, color='white', tilt=.7):
    """접시 안테나. a = 수평 방향, tilt = 위로 드는 각."""
    n = 7 if far else 12
    d = (cos(tilt) * sin(a), sin(tilt), cos(tilt) * cos(a))
    x = (cos(a), 0, -sin(a))
    y = (-sin(tilt) * sin(a), cos(tilt), -sin(tilt) * cos(a))
    P = lambda q, k: [(u + d[0] * k + (x[0] * cos(i * tau / n) + y[0] * sin(i * tau / n)) * q, h + d[1] * k + y[1] * sin(i * tau / n) * q, v + d[2] * k + (x[2] * cos(i * tau / n) + y[2] * sin(i * tau / n)) * q) for i in range(n)]
    m.loft([P(r * .12, 0), P(r * .6, r * .1), P(r, r * .34)], color, True, caps=(color, False))
    if not far:
        m.beam((u, h, v), (u + d[0] * r * .8, h + d[1] * r * .8, v + d[2] * r * .8), .1, 'iron', 3)


def obvan(m, far=False):
    """방송 중계차(12m): 흰 차체에 파란 띠, 지붕 접시 안테나 셋, 펼친 옆칸."""
    m.box(-1, .8, 0, 9.6, 3.1, 2.5, 'white', 0 if far else .12, bottom=True)
    m.box(4.9, .6, 0, 1.9, 2.5, 2.4, 'white', 0 if far else .2, bottom=True)
    Wall(m, 'r', 5.86, 0).rect(0, 1.8, 2.0, 1.0, .01, ('p_pane', 'p_sky'))
    m.box(-1, 1.5, 0, 9.66, .7, 2.56, 'blue', bottom=True)
    m.box(-1, 2.2, 0, 9.66, .16, 2.56, 's_gold', bottom=True)
    m.box(-1.6, 1.0, 1.7, 4.6, 2.5, 1.0, 'white', bottom=True)
    Wall(m, 'f', -1.6, 2.2).rect(0, 1.9, 3.6, 1.0, .01, ('g_blue', 'g_sky'))
    for u in (-4.6, -3.4, 4.6):
        for v in (-1.02, 1.02):
            wheel(m, u, v, .52, .34, far)
    for u, r in ((-4.2, 1.5), (-.6, 1.8), (2.6, 1.1)):
        m.tube(u, 0, [(3.9, .22), (4.7, .16)], 'iron', 5, False)
        dish(m, u, 4.8, 0, r, .6 + u * .1, far)


def mast(m, far=False):
    """중계 안테나 탑(34m): 빨강·흰색 격자와 접시."""
    H, n = 32, 4 if far else 8
    for i in range(n):
        a, b = H * i / n, H * (i + 1) / n
        p, q = 1.7 - 1.3 * i / n, 1.7 - 1.3 * (i + 1) / n
        c = 'white' if i % 2 else 'red'
        K = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for k in range(4):
            x, y = K[k], K[(k + 1) % 4]
            m.beam((x[0] * p, a, x[1] * p), (x[0] * q, b, x[1] * q), .2, c, 3)
            m.beam((x[0] * p, a, x[1] * p), (y[0] * q, b, y[1] * q), .1, c, 3)
    m.beam((0, H, 0), (0, H + 4, 0), .12, 'white', 3)
    m.box(0, H + 4, 0, .5, .5, .5, 'g_red')
    for h, a, r in ((17, .3, 1.6), (22, 1.9, 1.3), (26, -.9, 1.1), (29, .8, .9)):
        dish(m, sin(a) * 1.1, h, cos(a) * 1.1, r, a, far, tilt=.1)


def heli(m, far=False):
    """헬리콥터 착륙장(16m)과 헬리콥터(12m)."""
    n = 12 if far else 20
    m.loft([ring_at(0, 0, 8.4, 0, n), ring_at(0, 0, 8, .5, n)], 'conc', False)
    flat(m, ring_at(0, 0, 8, .5, n), 'grey')
    for i in range(n):
        a, b = ring_at(0, 0, 7.4, .53, n), ring_at(0, 0, 6.7, .53, n)
        flat(m, [a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]], 'yellow')
    for u, w, L in ((-1.6, .7, 5.2), (1.6, .7, 5.2), (0, 2.6, .8)):
        flat(m, [(u - w/2, .54, -L/2), (u + w/2, .54, -L/2), (u + w/2, .54, L/2), (u - w/2, .54, L/2)], 'white')
    k = 6 if far else 10
    body = [(-3.2, .5, 2.6), (-2.2, 1.05, 2.35), (-.6, 1.3, 2.25), (1.2, 1.3, 2.2), (2.5, .95, 2.0), (3.2, .25, 1.8)]
    rings = [[(x, h + r * sin(i * tau / k), r * .82 * cos(i * tau / k)) for i in range(k)] for x, r, h in body]
    m.loft(rings, lambda j, i: ('p_pane', 'p_sky') if j >= 2 and 0 <= i < k * .5 else ('a_full' if j < 3 else 'white'), True, caps=('a_full', 'white'))
    m.beam((-2.8, 2.8, 0), (-7.4, 3.3, 0), .5, 'a_full', 5)
    m.quad([(-6.9, 3.2, 0), (-7.7, 3.2, 0), (-8.2, 5.0, 0), (-7.4, 5.0, 0)], 's_gold')
    m.tube(0, 0, [(3.4, .5), (3.9, .35), (4.4, .15)], 'iron', 6)
    for i in range(4):
        a = i * tau / 4 + .4
        p = (cos(a) * 5.6, sin(a) * 5.6)
        q = (-sin(a) * .2, cos(a) * .2)
        flat(m, [(q[0], 4.4, q[1]), (p[0] + q[0], 4.25, p[1] + q[1]), (p[0] - q[0], 4.25, p[1] - q[1]), (-q[0], 4.4, -q[1])], 'iron')
    for s in (-1, 1):
        m.beam((-2, .75, s * 1.2), (2.2, .75, s * 1.2), .14, 's_steel', 4)
        for u in (-1.2, 1.2):
            m.beam((u, .75, s * 1.2), (u, 1.5, s * .7), .1, 's_steel', 3)


def footbridge(m, far=False):
    """도로 위 보행교: 바닥 높이 7.5m, 아래 끝 6.7m. 기둥과 계단탑은 벽 바깥(옆 19m 밖). 금색 아치와 팀 색 띠."""
    X = 21.6
    m.box(0, 6.7, 0, X * 2, .8, 3.6, 'white', bottom=True)
    for s in (-1, 1):
        flat(m, [(-X, 6.62, s * 1.84), (X, 6.62, s * 1.84), (X, 8.5, s * 1.84), (-X, 8.5, s * 1.84)], 'navy', (0, 0, s))
        m.box(0, 8.5, s * 1.84, X * 2, .14, .2, 's_gold', bottom=True)
        m.box(0, 6.6, s * 1.88, X * 2, .22, .12, 'a_full', bottom=True)
        for i in range(3 if far else 7):
            star(m, (-14 + i * 14) if far else (-15 + i * 5), 7.62, s * 1.88, .62, 's_goldl', s * .08)
        n = 8 if far else 18
        A = [(-X + 2 * X * i / n, 8.4 + 5.2 * (1 - (2 * i / n - 1) ** 2), s * 1.84) for i in range(n + 1)]
        for a, b in zip(A, A[1:]):
            m.beam(a, b, .42, 's_gold', 4)
        for p in A[1:-1:1 if not far else 3]:
            m.beam((p[0], 8.5, p[2]), p, .09, 's_steel', 3)
        # 계단탑
        u = s * 23.4
        m.box(u, 0, 0, 4.4, 9.4, 5.4, 'white')
        for f in ('f', 'b'):
            Wall(m, f, u, 2.7 if f == 'f' else -2.7).rect(0, .8, 3.0, 7.6, .04, ('p_pane', 'p_sky'))
        m.box(u, 9.4, 0, 5.0, .4, 6, 'a_full', bottom=True)
        m.box(u, 9.8, 0, 5.0, .12, 6, 's_gold')
        cloth(m, u - 2, 9.8, 0, ('a_full', 'gold')[s > 0], 3.0, 1.9, far, s, 5.5)


# ---- 작은 장식 ----
def lamp(m):
    """깃발이 달린 가로등(8m)."""
    m.box(0, -.2, 0, .6, .7, .6, 'navy')
    m.tube(0, 0, [(.4, .11), (7.8, .08)], 'navy', 5)
    m.beam((0, 7.6, 0), (0, 8.0, 1.3), .1, 'navy', 3)
    m.box(0, 7.75, 1.3, .5, .2, .9, 'g_lamp', bottom=True)
    banner(m, .55, 4.4, 0, .9, 2.3, star=False)


def parasols(m):
    """파라솔 탁자 셋."""
    for u, v, c in ((-3, 0, 'a_full'), (.2, 1.2, 'gold'), (3.2, -.2, 'a_full')):
        m.beam((u, 0, v), (u, 2.6, v), .07, 'white', 3)
        m.tube(u, v, [(2.1, 1.5), (2.75, .05)], lambda j, i, c=c: 'white' if i % 2 else c, 8, False)
        m.tube(u, v, [(.68, .55), (.74, .55)], 'white', 7, False)
        for k in (-1, 1):
            m.box(u + k * .95, 0, v, .4, .45, .4, 'navy')


def barrier(m):
    """행사용 울타리(9m)."""
    m.box(0, .2, 0, 9, .8, .06, 'a_full', bottom=True)
    m.box(0, 1.0, 0, 9, .08, .1, 's_steel', bottom=True)
    for i in range(4):
        m.box(-4.4 + i * 2.93, 0, 0, .1, 1.05, .5, 's_steel')


def fans(m, far=False):
    """서서 보는 관중 자리(9m): 앞 울타리와 가운데 깃발. 사람은 게임이 그린다."""
    barrier(m)
    cloth(m, -3.6, 0, -1.6, 'a_full', 2.2, 1.4, far, 0, 4.2)


def parterre(m, far=False):
    """무늬 정원(26×16m): 벽보다 낮은 울타리(0.7m), 금색 별 꽃밭, 팀 색 꽃 띠. 시선을 막지 않아 코너 안쪽을 채운다."""
    for s in (-1, 1):
        m.box(0, 0, s * 7.6, 26, .7, .9, 'leaf0')
        m.box(s * 12.6, 0, 0, .9, .7, 14.4, 'leaf0')
        for k, c in ((0, 'a_full'), (1, 'gold')):   # 비스듬한 꽃 띠: 도로 쪽으로 기울어 낮은 시점에서도 색이 보인다
            u = s * (6.6 + k * 2.9)
            m.quad([(u - 1.2, .1, 6.6), (u + 1.2, .1, 6.6), (u + 1.2, .66, -6.6), (u - 1.2, .66, -6.6)], c, (0, 1, 0))
            if not far:
                m.box(u, 0, -6.7, 2.4, .66, .3, 'leaf1')
    P = [((4.9 if k % 2 == 0 else 2.0) * sin(k * pi / 5), (4.9 if k % 2 == 0 else 2.0) * cos(k * pi / 5)) for k in range(10)]
    m.quad([(-5.2, .12, 6.4), (5.2, .12, 6.4), (5.2, .5, -6.4), (-5.2, .5, -6.4)], 'white', (0, 1, 0))
    for k in range(10):
        a, b = P[k], P[(k + 1) % 10]
        m.quad((( a[0], .36 - a[1] * .03, a[1]), (b[0], .36 - b[1] * .03, b[1]), (0, .74, 0)), 'gold' if k % 2 else 's_goldl', (0, 1, 0))
    if not far:
        for u in (-11, 11):
            for v in (-6, 6):
                blob(m, u, .4, v, (.8, .36, .8), int(u + v), ('leaf0', 'leaf1'), 1, .1)


def flowers(m):
    """둥근 화단(3m)."""
    m.tube(0, 0, [(0, 1.6), (.5, 1.6)], 'stone', 9, False)
    m.tube(0, 0, [(.5, 1.45), (.85, 1.1)], 'red', 9, False, False)
    m.tube(0, 0, [(.85, 1.1), (1.2, .6)], 'gold', 9, False, False)
    m.tube(0, 0, [(1.2, .6), (1.6, .1)], 'white', 9, False)


def camp(m):
    """접이의자, 그릴, 아이스박스."""
    for u, v, c in ((-1.6, .3, 'red'), (-.6, -.5, 'a_full'), (.6, .4, 'gold')):
        m.box(u, .38, v, .55, .08, .5, c, bottom=True)
        m.box(u, .42, v - .26, .55, .55, .06, c)
        for s in (-.22, .22):
            m.beam((u + s, 0, v + .2), (u - s, .8, v - .24), .05, 's_steel', 3)
    m.tube(1.9, 0, [(.5, .2), (.75, .42), (.95, .42)], 'black', 7, False)
    m.box(2.8, 0, .2, .8, .45, .5, 'blue')
    m.box(2.8, .45, .2, .84, .1, .54, 'white')


def carts(m):
    """전동 카트와 타이어 수레."""
    m.box(-1.2, .3, 0, 2.4, .5, 1.2, 'a_full', .08, bottom=True)
    m.box(-1.2, 1.9, 0, 1.9, .08, 1.25, 'white', bottom=True)
    for a in (-2, -.4):
        for b in (-.5, .5):
            m.beam((a, .8, b), (a, 1.9, b), .06, 's_steel', 3)
    for i in range(3):
        m.tube(1.3 + i * .8, 0, [(.25, .34), (1.35, .34)], 'tyre', 7)
    m.box(2.1, .12, 0, 2.7, .12, .9, 's_steel', bottom=True)


# ---- 먼 배경 ----
def cityline(m):
    """먼 도시 윤곽(200m): 높고 낮은 건물, 유리 탑, 돔."""
    r = random.Random(33)
    u = -100
    while u < 98:
        w = r.uniform(7, 16)
        x = 1 - abs(u + w/2) / 110
        h = r.uniform(9, 20) + 34 * x * r.random() ** 1.5
        c = r.choice(('city0', 'city1', 'city1', 'city2'))
        z = r.uniform(-10, 10)
        k = r.random()
        if k < .16:
            m.tube(u + w/2, z, [(-2, w * .45), (h, w * .45), (h + w * .3, w * .3), (h + w * .42, .1)], c, 8, False)
        else:
            m.box(u + w/2, -2, z, w, h + 2, 10, (c, 'city2'))
            if k < .5:
                m.box(u + w/2, h, z, w * .6, h * .22, 6, c)
            if k > .85:
                m.beam((u + w/2, h, z), (u + w/2, h + 12, z), .7, 'city1', 3)
        u += w * r.uniform(.8, 1.05)


def ridge(seed, H, c0, c1, L=340):
    """먼 산 한 덩어리."""
    def make(m):
        r = random.Random(seed)
        N = 13
        top = [(-L/2 + L * i / N, -3 + max(0, sin(pi * i / N)) ** .55 * H * (1 + .35 * sin(i * 1.7 + seed) + r.uniform(-.12, .12)), r.uniform(-14, 14)) for i in range(N + 1)]
        mid = [(u + r.uniform(-6, 6), h * .55 - 1, 32 + r.uniform(-9, 9)) for u, h, _ in top]
        low = [(u, -3, 66) for u, _, _ in top]
        for a, b in ((low, mid), (mid, top)):
            for i in range(N):
                m.quad((a[i], a[i + 1], b[i]), (c0, c1), (0, .5, 1))
                m.quad((a[i + 1], b[i + 1], b[i]), (c0, c1), (0, .5, 1))
    return make


def woods(m):
    """숲 띠(150m): 둥근 나무 머리와 뾰족한 나무."""
    r = random.Random(19)
    for i in range(34):
        u, v = -75 + i * 4.5 + r.uniform(-1.5, 1.5), r.uniform(-7, 7)
        if i % 4 == 0:
            m.tube(u, v, [(0, 3.2), (r.uniform(12, 16), .1)], ('pine0', 'wood1'), 5, False)
        else:
            q, h = r.uniform(3.2, 5), r.uniform(6, 10)
            m.tube(u, v, [(-1, q * .8), (h * .45, q), (h * .85, q * .7), (h, .2)], ('wood0', 'wood1'), 5, False)


PAIRS = dict(grand=seating('grand'), arena=seating('arena'), stairs=stairs, pit=pit, pitwall=pitwall, tower=tower, podium=podium, screena=screen('race'), screenb=screen('cup'), flags=flags,
             floodlight=floodlight, bowl=bowl, stage=stage, marquee=marquee, bigtop=bigtop, burger=foodtruck('burger'), icecream=foodtruck('ice'), drinks=foodtruck('drink'), balloon=balloon,
             gate=gate, kiosk=kiosk, trophy=trophy, ribbon=ribbon, hill=hill, camper=camper, caravan=caravan, tents=tents, lake=lake, fountain=fountain, oak=tree(3), oakb=tree(11),
             goldtree=tree(5, 'gold'), poplar=tree(7, 'poplar'), pine=tree(9, 'pine'), hedge=hedge, parterre=parterre, hauler=hauler, motorhome=motorhome, paddocktent=paddocktent, obvan=obvan, mast=mast, heli=heli,
             footbridge=footbridge, fans=fans)
TRIM = dict(lamp=lamp, parasols=parasols, barrier=barrier, flowers=flowers, camp=camp, carts=carts)
MODELS = {}
for _n, _f in PAIRS.items():
    MODELS[_n] = _f
    MODELS[_n + '-far'] = (lambda f: lambda m: f(m, far=True))(_f)
MODELS.update(TRIM)
MODELS.update(cityline=cityline, hills=ridge(7, 34, 'hill0', 'hill1'), mountains=ridge(3, 74, 'hill2', 'hill3', 460), woods=woods)
