"""에어로 필드 모델 모양. m 은 build.Model. 좌표 (u 옆, h 높이, v 앞) 미터, 바닥 h=0."""
import math

PANE = ('glass', 'sky')
sin, cos, pi = math.sin, math.cos, math.pi


def airliner(m):
    m.pad(44, 40, 12, 12, -1)
    n = 18
    # (v, 반폭, 중심 높이, 반높이): 앞은 둥글게 내려오고 꼬리는 위로 들린다
    prof = [(-18.4, .14, 4.05, .16), (-17, .48, 3.95, .52), (-14.2, 1.06, 3.72, 1.1), (-10.6, 1.66, 3.5, 1.68), (-7.4, 1.95, 3.42, 1.95),
            (-2.5, 1.98, 3.4, 1.98), (4, 1.98, 3.4, 1.98), (9.6, 1.98, 3.4, 1.98), (12.4, 1.88, 3.36, 1.86), (14.6, 1.6, 3.24, 1.56),
            (16.3, 1.17, 3.08, 1.13), (17.5, .66, 2.95, .66), (18.05, .2, 2.88, .22)]
    ring = lambda p: [(sin((i + .5) * 2 * pi / n) * p[1], p[2] - cos((i + .5) * 2 * pi / n) * p[3], p[0]) for i in range(n)]

    def skin(j, i):
        a = min(i, n - 1 - i) if i < n - 1 else 0          # 0 = 배, 9 = 등
        a = min((i + 1) % n, (n - 1 - i) % n)
        return 'belly' if a <= 2 else 'accent' if a == 3 and 1 < j < 11 else 'white'
    m.loft([ring(p) for p in prof], skin, True, caps=('grey', 'white'))
    at = lambda s, h, v, o=0.: (s * (math.sqrt(max(0, 1 - ((h - 3.4) / 1.98) ** 2)) * 1.98 + .03 + o), h, v)
    for s in (-1, 1):
        # 객실 창, 문, 비상구
        for k in range(17):
            v = -7.4 + k * 1.05
            if k in (8,):
                continue
            m.quad([at(s, 3.62, v - .2), at(s, 3.62, v + .2), at(s, 4.12, v + .2), at(s, 4.12, v - .2)], 'glass', (s, .2, 0))
        for v in (-8.9, 11.0):
            for a, b, c, d in ((-.46, -.38, 2.75, 4.5), (.38, .46, 2.75, 4.5), (-.46, .46, 4.42, 4.5)):
                m.quad([at(s, c, v + a), at(s, c, v + b), at(s, d, v + b), at(s, d, v + a)], 'steel', (s, .1, 0))
        # 조종석 창 (앞면 띠)
        f = lambda t, v, h: (s * t, h, v)
        m.quad([f(.05, 16.72, 3.78), f(.72, 16.42, 3.78), f(.58, 15.92, 4.3), f(.05, 16.1, 4.42)], PANE, (0, .5, 1))
        m.quad([f(.80, 16.36, 3.78), f(1.3, 15.6, 3.76), f(1.12, 15.2, 4.26), f(.67, 15.86, 4.3)], PANE, (s, .5, .6))
        # 주날개: 두께가 있는 단면 4곳 + 위로 꺾인 끝
        def foil(u, le, te, h, t):
            c = le - te
            return [(s * u, h, le), (s * u, h + t * .62, le - c * .22), (s * u, h + t * .5, le - c * .55), (s * u, h + .02, te),
                    (s * u, h - t * .28, le - c * .55), (s * u, h - t * .4, le - c * .2)]
        wing = [foil(1.2, 4.7, -4.6, 2.35, 1.0), foil(6.6, 1.4, -4.4, 2.85, .74), foil(13.5, -2.7, -6.7, 3.42, .46), foil(18.6, -5.8, -8.4, 3.86, .26)]
        m.loft(wing, lambda j, i: 'white' if i in (0, 5) else 'grey' if i < 3 else 'belly', True)
        m.loft([foil(18.6, -5.8, -8.4, 3.86, .26), [(s * (19.35 + (k % 5) * .02), 5.5, -7.7 - k * .28) for k in range(6)]], 'accent', False, caps=(False, 'accent'))
        for u in (5.1, 10.4):                                   # 플랩 레일 덮개
            m.loft([[(s * (u + .16 * sin(q)), 2.72 + (u - 5) * .09 + .2 * cos(q), v) for q in (0, 2.1, 4.2)] for v in (-2.6 - u * .22, -5.2 - u * .22)], 'belly', False, caps=('belly', 'belly'))
        tail = lambda u, le, te, h, t: [(s * u, h, le), (s * u, h + t, le - (le - te) * .4), (s * u, h, te), (s * u, h - t, le - (le - te) * .4)]
        m.loft([tail(.55, -12.7, -16.3, 4.15, .24), tail(7.3, -16.1, -18.1, 4.75, .1)], 'white', False, caps=(False, 'accent'))
        # 엔진: 바깥 덮개, 입구 테, 안쪽 어둠, 팬 원뿔, 배기구, 기둥
        U, H, N = s * 6.2, 1.72, 14
        pod = lambda v, r: [(U + r * sin(i * 2 * pi / N), H + r * cos(i * 2 * pi / N), v) for i in range(N)]
        m.loft([pod(2.55, 1.08), pod(2.8, 1.2), pod(2.72, 1.3), pod(1.5, 1.42), pod(-.6, 1.32), pod(-1.9, 1.0)],
               lambda j, i: 'grey' if j < 2 else 'accent' if j == 2 else 'white', True)
        m.loft([pod(2.56, 1.09), pod(1.8, 1.02), pod(1.75, .3), pod(2.3, .02)], lambda j, i: 'steel' if j == 0 else 'black' if j == 1 else 'grey', True)
        m.loft([pod(-1.85, 1.0), pod(-1.5, .7), pod(-2.6, .5), pod(-3.4, .06)], lambda j, i: 'dark' if j == 0 else 'steel', True)
        m.loft([[(U - .14, H + 1.2, 1.4), (U + .14, H + 1.2, 1.4), (U + .14, H + 1.15, -1.5), (U - .14, H + 1.15, -1.5)],
                [(U - .1, 3.0, .7), (U + .1, 3.0, .7), (U + .1, 2.8, -3.0), (U - .1, 2.8, -3.0)]], 'belly', False)
        # 주바퀴
        m.beam((s * 2.5, .6, -2.4), (s * 2.3, 2.4, -2.2), .3, 'grey')
        m.beam((s * 2.5, .56, -3.1), (s * 2.5, .56, -1.7), .2, 'steel')
        for v in (-3.05, -1.75):
            for d in (-.34, .34):
                m.wheel(s * 2.5 + d, .56, v, .56, .4, 10, 1 if d > 0 else -1)
    m.beam((0, .5, 12.9), (0, 2.0, 12.7), .22, 'grey')
    for d in (-.26, .26):
        m.wheel(d, .42, 12.9, .42, .3, 8, 1 if d > 0 else -1)
    # 배 덮개와 꼬리 날개(뿌리가 등으로 이어짐)
    m.loft([[(1.7 * sin(q) * k, 1.85 + .72 * cos(q) * k, v) for q in (i * pi / 5 for i in range(10))] for v, k in ((5.6, .3), (3.4, 1), (-4, 1), (-6.4, .3))], 'belly', True, caps=('belly', 'belly'))
    fin = lambda h, le, te, t: [(0, h, le), (t, h, le - (le - te) * .35), (0, h, te), (-t, h, le - (le - te) * .35)]
    m.loft([fin(4.7, -9.6, -17, .16), fin(5.9, -12.2, -17.2, .19), fin(11, -16.2, -18.8, .09)], 'accent', False, caps=(False, 'accent'))
    for s in (-1, 1):                                             # 꼬리 사선 무늬 (상표 아님)
        m.quad([(s * .2, 7.0, -13.7), (s * .2, 7.0, -16.9), (s * .19, 8.0, -17.2), (s * .19, 8.0, -14.5)], 'white', (s, 0, 0))
    m.box(0, 5.36, 2, .1, .5, .5, 'grey')
    m.box(0, 5.36, -5, .1, .4, .7, 'grey')


def _hangar(m, open_):
    w, l, h, rise = 36, 28, 11.4, 5.6
    m.pad(w + 8, l + 12, 14, 14, 1)
    seg = 14
    arc = lambda i, k=1., dy=0.: (-w/2 * k * cos(i * pi / seg), h + dy + sin(i * pi / seg) * rise * k)
    v0, v1 = -l/2, l/2
    roof = lambda v, k, dy: [(*arc(i, k, dy), v) for i in range(seg + 1)]
    # 두께 있는 지붕 껍질 + 처마 테두리
    m.loft([roof(v0 - .7, 1.025, .1), roof(v0 + 6.5, 1.025, .1), roof(v1 - 6.5, 1.025, .1), roof(v1 + 1.1, 1.025, .1)], 'roof', True, closed=False, out=(0, 1, 0))
    m.loft([roof(v1 + 1.1, 1.025, .1), roof(v1 + 1.1, .965, -.25)], 'accent', False, closed=False, out=(0, 0, 1))
    m.loft([roof(v0 - .7, 1.025, .1), roof(v0 - .7, .965, -.25)], 'steel', False, closed=False, out=(0, 0, -1))
    m.loft([roof(v0 - .7, .965, -.25), roof(v1 + 1.1, .965, -.25)], 'inner', True, closed=False, out=(0, -1, 0))
    for v in (-9.3, -3.1, 3.1, 9.3):                              # 지붕 갈비
        m.loft([roof(v - .22, 1.03, .1), roof(v - .22, 1.05, .16), roof(v + .22, 1.05, .16), roof(v + .22, 1.03, .1)], 'grey', False, closed=False, out=(0, 1, 0))
    for v in (-6.2, 6.2):                                          # 지붕 환기구
        m.box(0, h + rise + .1, v, 2.2, 1.0, 3.2, 'steel', .16)
        m.box(0, h + rise + 1.1, v, 2.8, .22, 3.8, 'white', .08)
    for s in (-1, 1):
        m.box(s * (w/2 - .3), 0, 0, .6, h + .3, l, 'roof', .12)
        for k in range(8):                                         # 옆벽 기둥
            m.box(s * (w/2 + .14), 0, -l * .45 + k * l * .1285, .5, h - .1, .5, 'belly')
        m.box(s * (w/2 + .12), h - .7, 0, .5, .5, l + .6, 'dark', .08)
    m.box(0, 0, v0 + .3, w - .6, h + .3, .6, 'inner')
    # 앞 박공: 상인방, 깊이 있는 채광창 띠, 반원 면
    lint = 8.6
    m.box(0, lint, v1 - .1, w, .8, 1.3, 'accent', .14)
    m.facade((-w/2 + .4, 0, v1), (1, 0, 0), (0, 0, 1), w - .8, [(lint + .8, lint + 1.0, None), (lint + 1.0, lint + 2.5, (10, .84, PANE)), (lint + 2.5, h, None)], 'steel', .35)
    for i in range(seg):
        (a, y), (b, z) = arc(i, .97), arc(i + 1, .97)
        for v, o, c in ((v1, 1, 'white'), (v0, -1, 'steel')):
            m.quad([(a, h, v), (b, h, v), (b, z, v), (a, max(y, h + .001), v)] if i < seg - 1 else [(a, h, v), (b, h, v), (a, y, v)], c, (0, 0, o))
    for u in (-5, 0, 5):
        m.box(u, h + 1.2, v1 + .02, 3.6, 1.5, .2, 'dark')
        m.quad([(u - 1.6, h + 1.35, v1 + .14), (u + 1.6, h + 1.35, v1 + .14), (u + 1.6, h + 2.55, v1 + .14), (u - 1.6, h + 2.55, v1 + .14)], PANE, (0, 0, 1))
    # 문: 레일 위 여러 겹. 열린 격납고는 양옆으로 모였다
    leaf = 5.6
    spots = [(-15, .95), (-13.4, .45), (-11.8, -.05), (15, .95), (13.4, .45), (11.8, -.05)] if open_ else [(-14.6 + 5.84 * k, .25 if k % 2 else .7) for k in range(6)]
    for u, dv in spots:
        z = v1 + dv - .6
        m.box(u, .15, z, leaf, lint - .15, .34, 'white' if open_ else 'grey', .1)
        for k in (-1.4, 1.4):
            m.box(u + k, .5, z + .2, .22, lint - 1.1, .14, 'steel')
        m.box(u, 5.6, z + .2, leaf - .9, 1.1, .1, 'dark')
        m.quad([(u - 2.2, 5.75, z + .27), (u + 2.2, 5.75, z + .27), (u + 2.2, 6.55, z + .27), (u - 2.2, 6.55, z + .27)], PANE, (0, 0, 1))
        m.box(u, .5, z + .19, leaf - .5, .7, .1, 'yellow')
    m.box(0, 0, v1 + .1, w - .8, .1, 2.1, 'steel')
    if open_:                                                      # 안: 작업대, 선반, 천장 등, 뒤 창
        for u in (-12, 12):
            m.box(u, 0, -9, 4.4, 1.2, 2.0, 'orange', .1)
            m.box(u, 1.2, -9.4, 4.4, 1.6, .5, 'dark', .06)
            m.box(u * 1.13, 0, -2, 2.0, 2.4, 3.2, 'cream', .1)
        for u in (-9, 0, 9):
            for v in (-7, 2, 10):
                m.box(u, h - .4, v, 3.2, .2, .7, 'lamp', bottom=True)
        for k in range(5):
            m.box(-12 + k * 6, 6.6, v0 + .66, 3.6, 1.7, .1, 'sky')
    # 옆 사무동: 우묵한 문과 창
    x = w/2 + 2.1
    m.box(x, 3.5, -4, 4.4, .4, 12.4, 'accent', .12)
    m.facade((w/2 + 4.0, 0, 2), (0, 0, -1), (1, 0, 0), 12, [(0, 1.1, None), (1.1, 2.7, (5, .66, PANE)), (2.7, 3.5, None)], 'cream', .25)
    m.facade((w/2, 0, 2), (1, 0, 0), (0, 0, 1), 4, [(0, 2.5, (1, .4, 'dark')), (2.5, 3.5, None)], 'cream', .3)
    m.quad([(w/2, 0, -10), (w/2 + 4, 0, -10), (w/2 + 4, 3.5, -10), (w/2, 3.5, -10)], 'cream', (0, 0, -1))
    m.cut(1.0, 3.6)


def terminal(m):
    w, l = 32, 20
    m.pad(w + 8, l + 20, 14, 14, 4)
    x0, z1 = -w/2, l/2
    rows = [(0, .7, None), (.7, 3.7, (8, .84, PANE)), (3.7, 5.3, None), (5.3, 9.0, (8, .8, PANE)), (9.0, 10.2, None)]
    side = [(0, .7, None), (.7, 3.7, (5, .7, PANE)), (3.7, 5.3, None), (5.3, 9.0, (5, .7, PANE)), (9.0, 10.2, None)]
    m.facade((x0, 0, z1), (1, 0, 0), (0, 0, 1), w, rows, 'cream', .6)
    m.facade((w/2, 0, -z1), (-1, 0, 0), (0, 0, -1), w, side, 'cream', .4)
    m.facade((w/2, 0, z1), (0, 0, -1), (1, 0, 0), l, side, 'cream', .45)
    m.facade((x0, 0, -z1), (0, 0, 1), (-1, 0, 0), l, side, 'cream', .45)
    for s in (-1, 1):                                              # 모서리 기둥
        for z in (-z1, z1):
            m.box(s * w/2, 0, z, 1.1, 10.2, 1.1, 'grey', .22)
    for z, d in ((z1 + .15, 1.1), (-z1 - .1, .7)):                 # 층 사이 띠
        m.box(0, 4.15, z, w + .4, .75, d, 'accent', .16)
    for s in (-1, 1):
        m.box(s * (w/2 + .1), 4.15, 0, .7, .75, l - 1, 'accent', .14)
    # 날개처럼 휘어 앞으로 나온 지붕: 두께와 둥근 윗면
    prof = [(-z1 - 1.2, 10.3, .5), (-z1 + 3, 11.2, .7), (0, 12.0, .75), (5, 12.3, .7), (z1, 12.2, .55), (z1 + 3.4, 11.75, .3)]
    top = [[(u, y + t, z) for u in (-w/2 - 1.2, -w/4, w/4, w/2 + 1.2)] for z, y, t in prof]
    low = [[(u, y, z) for u in (-w/2 - 1.2, -w/4, w/4, w/2 + 1.2)] for z, y, t in prof]
    m.loft(top, 'white', True, closed=False, out=(0, 1, 0))
    m.loft(low, 'white', True, closed=False, out=(0, -1, 0))
    for a, b, o in ((top[-1], low[-1], (0, 0, 1)), (top[0], low[0], (0, 0, -1))):
        for i in range(3):
            m.quad([a[i], a[i+1], b[i+1], b[i]], 'accent', o)
    for k, s in ((0, -1), (3, 1)):
        for j in range(5):
            m.quad([top[j][k], top[j+1][k], low[j+1][k], low[j][k]], 'accent', (s, 0, 0))
    m.box(0, 10.2, 0, w - 1.2, 1.6, l - 1.4, 'glass')              # 지붕 아래 그늘진 고측창 띠
    for u in (-13.2, -4.4, 4.4, 13.2):                             # 앞 처마를 받치는 비스듬한 기둥
        m.beam((u, 5, z1 + .4), (u, 11.8, z1 + 2.8), .34, 'steel')
    for u, z, a, b in ((-9, -4, 5, 3), (2, -5.4, 3.4, 3.4), (9.5, -3, 4, 5)):    # 옥상 설비
        m.box(u, 11.5, z, a, 1.9, b, 'grey', .18)
        m.box(u, 13.4, z, a * .6, .3, b * .6, 'steel', .08)
    # 탑승교: 회전통 → 두 겹 통로 → 꺾인 끝칸, 유리 띠, 바퀴 달린 기둥
    m.tube(7, z1 + 1.9, [(0, .62), (4.5, .62)], 'grey', 10, top=False)
    m.tube(7, z1 + 1.9, [(4.5, 2.05), (7.9, 2.05), (8.1, 1.8)], lambda j, i: 'white' if j else 'steel', 12)

    def tunnel(z0, z2, wd, y, ht, body):
        c = (z0 + z2) / 2
        m.box(7, y, c, wd, .95, z2 - z0, body, .1, bottom=True)
        m.box(7, y + .95, c, wd - .26, ht - 1.85, z2 - z0 - .1, PANE)
        m.box(7, y + ht - .9, c, wd, .9, z2 - z0, body, .16)
        n = max(2, round((z2 - z0) / 1.5))
        for s in (-1, 1):
            for k in range(0, n + 1):
                m.box(7 + s * (wd/2 - .06), y + .9, z0 + .15 + k * (z2 - z0 - .3) / n, .16, ht - 1.75, .16, body)
    tunnel(z1 + 3.2, z1 + 7.0, 2.7, 4.7, 3.0, 'grey')
    tunnel(z1 + 6.2, z1 + 10.8, 3.3, 4.5, 3.4, 'white')
    m.box(7, 4.3, z1 + 12.0, 3.9, 3.8, 2.5, 'accent', .28, bottom=True)
    m.box(7, 4.75, z1 + 13.2, 3.1, 2.9, .5, 'black', bottom=True)
    for s in (-1, 1):
        m.beam((7 + s * 1.15, .9, z1 + 9.4), (7 + s * 1.15, 4.6, z1 + 9.4), .34, 'steel')
        m.wheel(7 + s * 1.15, .55, z1 + 9.4, .55, .5, 8, s)
    m.box(7, .7, z1 + 9.4, 2.9, .45, .7, 'yellow', .08, bottom=True)
    m.beam((5.9, 1.1, z1 + 9.2), (8.1, 4.4, z1 + 9.2), .14, 'grey')
    m.box(-6, 2.9, z1 + 1.4, 9, .35, 3.0, 'accent', .1, bottom=True)   # 출입구 차양
    for u in (-10, -2):
        m.beam((u, 0, z1 + 2.6), (u, 2.9, z1 + 2.6), .2, 'steel')
    m.cut(1.6, 9.5)


def tower(m):
    m.pad(15, 15, 10, 10)
    m.tube(0, 0, [(0, 4.5), (3.1, 4.5), (3.4, 4.2)], lambda j, i: 'cream' if j == 0 else 'grey', 8, False, phase=.5)
    for i in range(8):                                             # 아래층 우묵한 창과 문
        a = i * pi / 4
        o = (sin(a), 0, cos(a))
        t = (cos(a), 0, -sin(a))
        R = 4.5 * cos(pi / 8)
        q = lambda x, y, d: (o[0] * (R + d) + t[0] * x, y, o[2] * (R + d) + t[2] * x)
        lo, hi, hw = (0, 2.3, .6) if i == 0 else (1.1, 2.3, 1.1)
        m.quad([q(-hw, lo, .03), q(hw, lo, .03), q(hw, hi, .03), q(-hw, hi, .03)], 'dark' if i == 0 else PANE, o)
        for x in (-hw, hw):
            m.beam(q(x, lo, .1), q(x, hi, .1), .16, 'white')
        m.beam(q(-hw, hi, .12), q(hw, hi, .12), .2, 'white')
    m.tube(0, 0, [(3.3, 2.75), (4.6, 2.5), (10, 2.25), (15.6, 2.2), (17.2, 2.7), (18.6, 4.3), (19.0, 5.2)], lambda j, i: 'accent' if j == 5 else 'concrete', 16, top=False)
    for i in range(4):                                             # 몸통의 세로 창 홈
        a = i * pi / 2 + pi / 4
        o, t = (sin(a), 0, cos(a)), (cos(a), 0, -sin(a))
        q = lambda x, y, r: (o[0] * r + t[0] * x, y, o[2] * r + t[2] * x)
        m.quad([q(-.34, 5, 2.51), q(.34, 5, 2.51), q(.34, 15.4, 2.25), q(-.34, 15.4, 2.25)], 'dark', o)
        for x in (-.42, .42):
            m.beam(q(x, 4.9, 2.53), q(x, 15.6, 2.27), .2, 'grey')
        for y in (7.5, 10, 12.5):
            m.beam(q(-.4, y, 2.46), q(.4, y, 2.46), .16, 'grey')
    m.tube(0, 0, [(18.9, 5.3), (19.3, 5.45), (19.55, 5.45), (19.56, 4.1)], 'grey', 16, top=False)
    post = lambda i, r, y, n=16: (sin(i * 2 * pi / n) * r, y, cos(i * 2 * pi / n) * r)
    for i in range(16):                                            # 난간
        m.beam(post(i, 5.3, 19.5), post(i, 5.3, 20.5), .07, 'white', 3)
        for y in (20.05, 20.5):
            m.beam(post(i, 5.3, y), post(i + 1, 5.3, y), .06, 'white', 3)
    N = 10                                                         # 밖으로 기운 유리 관제실
    g = lambda i, y, d=0.: (sin((i + .5) * 2 * pi / N) * (4.05 + (y - 19.5) * .24 + d), y, cos((i + .5) * 2 * pi / N) * (4.05 + (y - 19.5) * .24 + d))
    for i in range(N):
        mid = tuple(a + b for a, b in zip(g(i, 20), g(i + 1, 20)))
        o = (mid[0], -1, mid[2])
        m.quad([g(i, 19.5), g(i + 1, 19.5), g(i + 1, 20.4), g(i, 20.4)], 'white', o)
        m.quad([g(i, 20.4, -.12), g(i + 1, 20.4, -.12), g(i + 1, 23.3, -.12), g(i, 23.3, -.12)], PANE, o)
        m.beam(g(i, 20.3), g(i, 23.4), .2, 'dark')
        m.beam(g(i, 20.4), g(i + 1, 20.4), .16, 'dark')
    m.tube(0, 0, [(23.25, 4.7), (23.3, 5.75), (23.75, 5.95), (24.1, 5.6), (24.35, 3.3)], lambda j, i: 'belly' if j == 0 else 'accent' if j == 1 else 'white', 20)
    m.tube(0, 0, [(24.3, 1.9), (25.3, 1.9), (25.45, 1.7)], 'grey', 12)
    m.tube(1.0, .4, [(25.3, .55), (25.6, .95), (26.1, 1.05), (26.6, .8), (26.85, .35)], 'white', 12)
    for u, v, h in ((-1.1, -.6, 27.4), (-.5, .9, 26.9), (-1.6, .5, 26.4)):
        m.beam((u, 25.3, v), (u, h, v), .09, 'white', 3)
    m.box(-1.1, 27.3, -.6, .3, .3, .3, 'red', bottom=True)
    m.cut(1.0)


def _radar(m, h):
    m.pad(10, 10, 8, 8)
    m.box(0, 0, 0, 5.6, .55, 5.6, 'concrete', .14)
    m.box(-1.0, .55, -1.2, 2.4, 2.2, 1.6, 'cream', .12)
    m.box(-1.0, 1.0, -.38, .9, 1.5, .08, 'dark')
    top = h - 1.2
    leg = lambda a, b, y: (a * (2.2 - .75 * y / top), y, b * (2.2 - .75 * y / top))
    levels = [.55 + (top - .55) * k / (4 if h > 15 else 3) for k in range(5 if h > 15 else 4)]
    cs = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for a, b in cs:
        m.beam(leg(a, b, .5), leg(a, b, top), .32, 'steel')
    for j in range(len(levels) - 1):
        for k in range(4):
            p, q = cs[k], cs[(k + 1) % 4]
            m.beam(leg(*p, levels[j]), leg(*q, levels[j+1]), .14, 'grey', 3)
            m.beam(leg(*q, levels[j]), leg(*p, levels[j+1]), .14, 'grey', 3)
            m.beam(leg(*p, levels[j+1]), leg(*q, levels[j+1]), .2, 'steel')
    for d in (-.24, .24):                                          # 사다리
        m.beam((d, .6, 2.35), (d, top, 1.62), .08, 'white', 3)
    for k in range(int(top / .9)):
        y = 1 + k * .9
        m.beam((-.24, y, 2.35 - .73 * y / top), (.24, y, 2.35 - .73 * y / top), .06, 'white', 3)
    m.box(0, top, 0, 5.4, .4, 5.4, 'dark', .1, bottom=True)
    for a, b in cs:
        m.beam((a * 2.6, top + .4, b * 2.6), (a * 2.6, top + 1.4, b * 2.6), .09, 'yellow', 3)
    for k in range(4):
        (a, b), (c, d) = cs[k], cs[(k + 1) % 4]
        for y in (.9, 1.4):
            m.beam((a * 2.6, top + y, b * 2.6), (c * 2.6, top + y, d * 2.6), .08, 'yellow', 3)
    m.tube(0, 0, [(top + .3, .95), (h + .1, .8), (h + .5, .55)], 'grey', 12)
    # 휜 접시: 앞면(안쪽)과 뒷면이 있고 테두리가 두껍다
    W, H, cy = 5.4, 1.75, h + 2.1
    nu, nv = 10, 4
    def dish(i, j, d=0.):
        x, y = -1 + 2 * i / nu, -1 + 2 * j / nv
        sh = math.sqrt(max(0., 1 - .30 * x ** 4))
        return (x * W, cy + y * H * sh, -.9 + x * x * 1.55 + y * y * .4 - d)
    m.loft([[dish(i, j) for i in range(nu + 1)] for j in range(nv + 1)], 'white', True, closed=False, out=(0, 0, 1))
    m.loft([[dish(i, j, .2) for i in range(nu + 1)] for j in range(nv + 1)], lambda j, i: 'accent' if 0 < j < nv - 1 else 'white', True, closed=False, out=(0, 0, -1))
    rim = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(nu - i, nv) for i in range(nu)] + [(0, nv - j) for j in range(nv)]
    for k in range(len(rim)):
        a, b = rim[k], rim[(k + 1) % len(rim)]
        m.quad([dish(*a), dish(*b), dish(*b, .2), dish(*a, .2)], 'accent', (rim[k][0] - nu/2, rim[k][1] - nv/2, 0))
    for i in (2, 5, 8):                                            # 뒤 보강대
        for j in range(nv):
            m.beam(dish(i, j, .3), dish(i, j + 1, .3), .16, 'steel', 3)
    m.beam((0, h + .4, 0), (0, h + .7, 2.6), .22, 'steel')
    m.beam((0, h + .7, 2.6), (0, cy, 2.9), .2, 'steel')
    m.box(0, cy - .4, 2.8, 1.5, .8, .7, 'accent', .14, bottom=True)
    m.beam((0, h + .4, 0), (0, cy, -1.1), .5, 'steel')
    m.cut(.9)


def fuel_truck(m):
    m.pad(6.6, 10.4, 6, 9)
    m.box(0, .72, 0, 1.5, .34, 6.8, 'dark', .06, bottom=True)
    # 앞으로 기운 운전실
    side = [(3.42, .62), (3.42, 1.55), (3.02, 2.78), (1.55, 2.78), (1.55, .62)]
    ring = lambda x, k: [(x, 1.7 + (y - 1.7) * k, 2.5 + (z - 2.5) * k) for z, y in side]
    m.loft([ring(-1.22, .94), ring(-1.1, 1), ring(1.1, 1), ring(1.22, .94)], 'white', False, caps=('white', 'white'))
    m.quad([(-1.0, 1.62, 3.44), (1.0, 1.62, 3.44), (.92, 2.6, 3.12), (-.92, 2.6, 3.12)], PANE, (0, .3, 1))
    for s in (-1, 1):
        m.quad([(s * 1.235, 1.7, 1.95), (s * 1.235, 1.7, 3.1), (s * 1.235, 2.48, 2.86), (s * 1.235, 2.48, 1.95)], PANE, (s, 0, 0))
        m.beam((s * 1.2, 2.1, 3.3), (s * 1.42, 2.1, 3.36), .1, 'black', 3)
        m.box(s * 1.42, 1.85, 3.36, .12, .55, .22, 'black', bottom=True)
        m.box(s * .8, .92, 3.44, .42, .24, .08, 'lamp', bottom=True)
        for v in (2.35, -1.35, -2.55):
            m.wheel(s * 1.05, .52, v, .52, .42, 10, s)
        m.box(s * 1.2, 1.12, -1.95, .4, .12, 2.6, 'steel', .04, bottom=True)
        m.beam((s * 1.02, 2.92, -2.9), (s * 1.02, 2.92, .9), .07, 'steel', 3)
        for v in (-2.9, -1, .9):
            m.beam((s * .82, 2.55, v), (s * 1.02, 2.92, v), .06, 'steel', 3)
    m.box(0, .5, 3.5, 2.4, .42, .26, 'steel', .08, bottom=True)
    # 둥근 탱크: 접시형 끝, 색 띠
    tank = lambda v, k: [(1.2 * k * sin(i * pi / 9), 1.86 + .98 * k * cos(i * pi / 9), v) for i in range(18)]
    m.loft([tank(-3.38, .3), tank(-3.3, .72), tank(-3.08, .95), tank(-2.9, 1), tank(-1.7, 1), tank(-.3, 1), tank(.9, 1), tank(1.12, .95), tank(1.3, .7), tank(1.36, .3)],
           lambda j, i: 'accent' if j == 4 else 'white', True, caps=('white', 'white'))
    for v in (-2.1, .1):
        m.tube(0, v, [(2.75, .36), (3.02, .36)], 'steel', 10)
    m.box(0, 2.82, -1, .7, .06, 3.9, 'dark')
    m.box(-1.22, .75, .35, .5, 1.2, 1.3, 'accent', .08, bottom=True)   # 호스함
    for y in (.95, 1.3, 1.65):
        m.box(-1.5, y, .35, .1, .16, .95, 'black', bottom=True)
    m.box(1.22, .75, .35, .5, 1.0, 1.3, 'grey', .08, bottom=True)
    m.beam((.5, .8, -3.5), (.5, 2.8, -3.25), .07, 'steel', 3)
    m.beam((.1, .8, -3.5), (.1, 2.8, -3.25), .07, 'steel', 3)
    for k in range(5):
        m.beam((.1, 1 + k * .4, -3.48 + k * .045), (.5, 1 + k * .4, -3.48 + k * .045), .06, 'steel', 3)
    m.tube(0, 2.1, [(2.78, .2), (3.02, .16)], 'orange', 8)


def gear_tug(m):
    """짐수레를 끄는 작은 차 + 수레 두 대."""
    m.pad(4.6, 13.5, 4, 9, -1.6)
    m.box(0, .34, 3.2, 1.6, .62, 2.8, 'accent', .14, bottom=True)
    m.box(0, .96, 2.3, 1.5, .5, .9, 'accent', .1)
    m.box(0, 1.9, 2.7, 1.6, .1, 1.9, 'white', .04, bottom=True)
    for a in (-.7, .7):
        for v in (1.9, 3.5):
            m.beam((a, .9, v), (a, 1.92, v), .09, 'dark', 3)
        for v in (2.2, 4.1):
            m.wheel(a, .33, v, .33, .28, 7, 1 if a > 0 else -1)
    for z, c in ((-.8, 'cream'), (-5.0, 'grey')):
        m.box(0, .5, z, 1.7, .14, 3.2, 'steel', .04, bottom=True)
        m.beam((0, .45, z + 1.6), (0, .45, z + 2.6), .1, 'dark', 3)
        for a in (-.68, .68):
            for v in (z - 1, z + 1):
                m.wheel(a, .27, v, .27, .2, 6, 0)
        for k, (u, w, h) in enumerate(((-.38, .8, .75), (.42, .75, .5), (-.3, .9, .5), (.4, .7, .8))):
            m.box(u, .64, z - 1 + (k // 2) * 1.5, w, h, 1.2, (c, 'orange', 'dark', 'steel')[k])


def gear_power(m):
    """지상 전원차, 바퀴 굄목, 고깔."""
    m.pad(5.5, 5.5, 5, 5)
    m.box(0, .45, 0, 1.6, 1.25, 2.6, 'yellow', .14, bottom=True)
    m.box(0, 1.7, .5, 1.1, .16, 1.0, 'dark', .04)
    for s in (-1, 1):
        for k in range(3):
            m.box(s * .82, .75 + k * .26, -.35, .06, .12, 1.3, 'dark', bottom=True)
        for v in (-.8, .8):
            m.wheel(s * .7, .3, v, .3, .22, 7, s)
        m.tube(s * 1.9, 1.7, [(0, .3), (.07, .19), (.3, .12), (.45, .08), (.7, .03)], lambda j, i: 'white' if j == 2 else 'orange', 6)
        m.tube(s * 1.9, -1.7, [(0, .3), (.07, .19), (.3, .12), (.45, .08), (.7, .03)], lambda j, i: 'white' if j == 2 else 'orange', 6)
    m.beam((0, .4, 1.3), (0, .35, 2.3), .1, 'dark', 3)


def gear_floodlight(m):
    """주기장 조명탑."""
    m.pad(3.6, 3.6, 4, 4)
    m.box(0, 0, 0, 1.3, .7, 1.3, 'concrete', .12)
    m.tube(0, 0, [(.7, .26), (10.6, .14)], 'steel', 8)
    m.box(0, 10.5, 0, 4.2, .22, .3, 'dark', .05, bottom=True)
    for u in (-1.75, -.6, .6, 1.75):
        m.box(u, 10.72, .1, .85, .62, .4, 'dark', .06, bottom=True)
        m.quad([(u - .34, 10.8, .32), (u + .34, 10.8, .32), (u + .34, 11.26, .32), (u - .34, 11.26, .32)], 'lamp', (0, 0, 1))


MODELS = {
    'airliner': airliner,
    'hangar-open': lambda m: _hangar(m, True),
    'hangar-closed': lambda m: _hangar(m, False),
    'terminal': terminal,
    'tower': tower,
    'radar': lambda m: _radar(m, 18),
    'radio': lambda m: _radar(m, 12),
    'fuel-truck': fuel_truck,
    'gear-tug': gear_tug,
    'gear-power': gear_power,
    'gear-floodlight': gear_floodlight,
}
