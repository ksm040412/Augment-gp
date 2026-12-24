"""폭포 협곡과 설산: 절벽, 폭포 바위, 돌 아치 철교, 산악 열차, 바위 언덕, 먼 봉우리. (u 옆, h 높이, v 도로 쪽) 미터.
폭포 바위의 턱 자리는 js/render/3d/ag07-ridge-land.js 의 FALLS 와 같은 숫자다. 물은 게임에서 그린다."""
import math, random
from mathutils import Vector, noise
from rocks import LOW, crag, skin

TAU = math.tau
GREY, WARM = ('rk1', 'rk2', 'rk2', 'rk3'), ('wr1', 'wr2', 'wr2', 'wr3')


def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def strata(r, h, H, palette):
    """층마다 밝기가 다른 바위: 아래는 어둡고 젖었고, 좁은 밝은 띠가 가로지른다."""
    if h < 1.2:
        return r.choice(('wet', 'rk4'))
    band = (h / 7.3 + .25 * math.sin(h)) % 1
    return palette[0] if band < .2 else palette[3] if band > .8 else r.choice(palette[1:3]) if h > H * .2 else r.choice((palette[2], palette[3]))


def wallrock(W, H, D, seed, nu=14, palette=GREY, lite=False):
    """세로로 갈라진 높은 절벽 한 판. 앞면이 v=0 근처, 뒤로 D 만큼. 양 끝은 물러나 옆 판과 이어진다."""
    def f(m):
        m.reach(7.)
        r = random.Random(seed)
        n = 5 if lite else nu
        us = [-W/2 + W * (i + (r.uniform(-.3, .3) if 0 < i < n else 0)) / n for i in range(n + 1)]
        col = [r.uniform(-1, 1) * 1.5 - (2.3 if i % 3 == 1 else 0) - 3.2 * abs(u * 2 / W) ** 3 for i, u in enumerate(us)]
        top = [H * r.uniform(.84, 1.06) * (1 - .16 * abs(u * 2 / W) ** 3) for u in us]
        prof = ((-.1, 1.), (.5, -.6), (1, -D * .5)) if lite else ((-.1, 1.6), (.03, 1.), (.1, .5), (.17, .3), (.235, 0), (.26, -1.8), (.33, -2.), (.41, -2.2), (.48, -2.5), (.505, -4.3), (.58, -4.5), (.66, -4.7), (.73, -5), (.755, -6.6), (.86, -6.9), (1, -7.4))
        rows = [[(u, top[i] * t + (r.uniform(-.018, .018) * H if 0 < t < 1 else 0), q * (D / 14) + col[i] * (1 - .35 * t) + r.uniform(-.45, .45)) for i, u in enumerate(us)] for t, q in prof]
        def paint(j, p):
            if not lite and j in (4, 8, 12) and r.random() < .7:
                return r.choice(('ms3', 'ms3', 'ms2'))
            return strata(r, p[1], H, palette)
        skin(m, rows, paint, r, False, lambda p: (p[0] * .02, .12, 1))
        last = rows[-1]
        back = [(u, h + r.uniform(-.4, 1.6), -D) for u, h, v in last]
        lip = [(u, h - r.uniform(.3, 1.5), v + .7) for u, h, v in last]
        skin(m, [lip, last, back], lambda j, p: r.choice(('ms1', 'gr1', 'gr2')), r, False, lambda p: (0, 1, .3))
        for i, s in ((0, -1), (n, 1)):                       # 옆면
            side = [row[i] for row in rows]
            skin(m, [side, [(p[0], p[1], -D) for p in side]], lambda j, p: strata(r, p[1], H, palette), r, False, lambda p: (s, .1, 0))
    return f


STEPS = dict(main=(25, [(-18, 47), (-16, 46.4), (-14.8, 30), (-9.6, 28.8), (-8.4, 14), (-1.4, 12.8), (0, -.9)]),
             veil=(11, [(-11, 35), (-9.6, 34.4), (-8.4, 17.6), (-3.6, 16.6), (-2.2, -.9)]))


def falls_rock(kind, left, right, flank, extra, seed, lite=False):
    """물줄기 뒤의 계단 바위와 앞으로 나온 양쪽 절벽."""
    def f(m):
        m.reach(9.)
        r = random.Random(seed)
        W, steps = STEPS[kind]
        path = []
        for (v0, h0), (v1, h1) in zip(steps, steps[1:]):
            k = max(1, round(abs(h0 - h1) / (14 if lite else 4.6)))
            path += [(v0 + (v1 - v0) * i / k, h0 + (h1 - h0) * i / k) for i in range(k)]
        path += [steps[-1], (steps[-1][0] + .6, -5)]
        path = [(steps[0][0] - 14, steps[0][1] + 1.)] + path
        n = 11 if lite else 30
        us = [-left + (left + right) * i / n + (r.uniform(-.5, .5) if 0 < i < n else 0) for i in range(n + 1)]
        jag = [r.uniform(-1.3, 1.3) - (2 if i % 4 == 1 else 0) for i in range(n + 1)]
        rows = []
        for v, h in path:
            row = []
            for i, u in enumerate(us):
                e = abs(u) - W / 2
                q = smooth(-1.5, 9, e)
                row.append((u + r.uniform(-.3, .3), h + q * (extra * smooth(0, steps[0][1], h) * (1 + .1 * jag[i])) + (r.uniform(-.7, .7) if q > .1 and h > 0 else 0),
                            v - 1.1 + q * (flank * (.62 + .38 * smooth(steps[0][1], 0, h)) + jag[i]) + r.uniform(-.35, .35)))
            rows.append(row)
        def paint(j, p):
            wet = abs(p[0]) < W / 2 + 2.5
            if j == 0:
                return r.choice(('ms1', 'gr1', 'gr2'))
            if not wet and r.random() < .05:
                return 'ms3'
            return r.choice(('rk3', 'rk4', 'wet')) if wet else strata(r, p[1], steps[0][1], GREY)
        skin(m, rows, paint, r, False, lambda p: (p[0] * .01, .6, 1))
        for i, s in ((0, -1), (n, 1)):
            side = [row[i] for row in rows]
            skin(m, [side, [(p[0], p[1], p[2] - 16) for p in side]], lambda j, p: strata(r, p[1], steps[0][1], GREY), r, False, lambda p: (s, .1, 0))
        if lite:
            return
        for k, (v, h) in enumerate(steps[1:-1]):             # 물살을 가르는 턱 바위
            if k % 2:
                for q in (-.36, .1, .43):
                    with m.moved(q * W, h - 1.2, v + .3):
                        crag(r.uniform(1., 1.7), r.uniform(1.8, 3.2), seed * 9 + k * 5 + int(q * 10), 7, .8, False, .1, LOW, .2, 3.)(m)
        for q in range(9):                                   # 웅덩이 가장자리 바위
            a = math.pi * (q + .5) / 9
            with m.moved(math.cos(a) * (W * .74 + 1), -2.8, 5 + math.sin(a) * 9):
                crag(r.uniform(1.6, 3.2), r.uniform(2.4, 5), seed * 31 + q, 8, .85, False, .1, LOW, .2, 3.)(m)
    return f


# ---- 돌 아치 철교 ----
MAIN = dict(span=41., spring=9., rise=9.)                  # 큰 아치: 폭 41m, 꼭대기 밑면 18m
DECK, THICK, SIDE = 21.4, 6.4, (13., 4)                        # 다리 위 높이, 두께, 옆 아치(폭, 개수)


def arches():
    """아치마다 (가운데 u, 폭, 시작 높이, 솟음)."""
    out = [(0, MAIN['span'], MAIN['spring'], MAIN['rise'])]
    u = MAIN['span'] / 2 + 5.2
    for k in range(SIDE[1]):
        for s in (-1, 1):
            out.append((s * (u + SIDE[0] / 2), SIDE[0], 11.6, 6.1))
        u += SIDE[0] + 3.4
    return out, u


def viaduct(m, lite=False):
    m.reach(6.)
    r = random.Random(5)
    spans, end = arches()
    T, tone = THICK / 2, ('st1', 'st2', 'st2', 'st3')
    for u0, w, spring, rise in spans:
        n = (9 if lite else 22) if w > 20 else (4 if lite else 9)
        arc = [(u0 - w/2 * math.cos(math.pi * i / n), spring + rise * math.sin(math.pi * i / n)) for i in range(n + 1)]
        for (a, h0), (b, h1) in zip(arc, arc[1:]):
            m.quad([(a, h0, -T), (b, h1, -T), (b, h1, T), (a, h0, T)], r.choice(('st2', 'st3')), (u0 - (a + b) / 2, spring - 8 - (h0 + h1) / 2, 0))   # 밑면
            for s in (-1, 1):
                if lite:
                    m.quad([(a, h0, s * T), (b, h1, s * T), (b, DECK, s * T), (a, DECK, s * T)], 'st2', (0, 0, s))
                    continue
                q = 1.5 if w > 20 else .8                      # 아치 테두리 돌
                o = [(u0 + (x - u0) * (1 + 2 * q / w), spring + (h - spring) * (1 + q / rise) + (.0 if h > spring + .1 else 0)) for x, h in ((a, h0), (b, h1))]
                m.quad([(a, h0, s * (T + .22)), (b, h1, s * (T + .22)), (o[1][0], o[1][1], s * (T + .22)), (o[0][0], o[0][1], s * (T + .22))], r.choice(('st1', 'st1', 'st2')), (0, 0, s))
                m.quad([(o[0][0], o[0][1], s * (T + .22)), (o[1][0], o[1][1], s * (T + .22)), (o[1][0], o[1][1], s * T), (o[0][0], o[0][1], s * T)], 'st3', ((a + b) / 2 - u0, 6, 0))
                lv = [max(h0, h1) + (DECK - max(h0, h1)) * k / 3 for k in range(4)]
                for k in range(3):
                    p = [(a, h0 if k == 0 else lv[k], s * T), (b, h1 if k == 0 else lv[k], s * T), (b, lv[k + 1], s * T), (a, lv[k + 1], s * T)]
                    m.quad(p, r.choice(tone), (0, 0, s))
    piers = [(s * (MAIN['span'] / 2 + 2.6), 5.2, 11.6) for s in (-1, 1)]
    for k in range(1, SIDE[1] + 1):
        piers += [(s * (MAIN['span'] / 2 + 5.2 + k * (SIDE[0] + 3.4) - 1.7), 3.4, 11.6) for s in (-1, 1)]
    for u, w, h in piers:
        if lite:
            m.box(u, -8, 0, w, DECK + 8, THICK, 'st2')
            continue
        y = -8.
        while y < DECK - .1:
            q = min(1.65, DECK - y)
            e = .34 * max(0, 1 - (y + 8) / 24)
            m.box(u, y, 0, w + e * 2, q, THICK + e * 2, r.choice(tone)); y += q
        m.box(u, h - .5, 0, w + .9, .8, THICK + 1., 'st1'); m.box(u, 0, 0, w + 1.5, 1.8, THICK + 1.8, 'st3')
        for s in (-1, 1):
            m.box(u, DECK - 4.2, s * T, 1.9, 5.3, 1.1, 'st1')
    L = 2 * end
    m.box(0, DECK, 0, L, .7, THICK + 1.5, 'st1', bottom=True)
    for s in (-1, 1):
        m.box(0, DECK + .7, s * (T + .45), L, 1.0, .5, 'st2'); m.box(0, DECK + 1.7, s * (T + .45), L, .22, .8, 'st1')
    m.box(0, DECK + .7, 0, L, .25, THICK - 1, 'ballast')
    for s in (-1, 1):
        m.box(0, DECK + .95, s * .75, L, .2, .14, 'iron')


def rounded(m, u0, u1, h, w, H, color, roof, n=6):
    """기차 몸통: 옆면과 둥근 지붕."""
    m.box((u0 + u1) / 2, h, 0, u1 - u0, H, w, color, bottom=True)
    ring = lambda u: [(u, h + H + .62 * math.sin(math.pi * i / n), -(w/2 + .12) * math.cos(math.pi * i / n)) for i in range(n + 1)]
    m.loft([ring(u0 - .2), ring(u1 + .2)], roof, True, closed=False, out=(0, 1, 0))
    for u, s in ((u0 - .2, -1), (u1 + .2, 1)):
        m.quad(ring(u), roof, (s, 0, 0))


def train(m, lite=False):
    """빨간 기관차와 크림색 객차 세 량. 바닥 h=0 은 철길 윗면."""
    m.reach(3.)
    def bogies(u0, u1):
        for u in (u0 + 2, u1 - 2):
            m.box(u, .3, 0, 3., .6, 2., 'iron', bottom=True)
            if not lite:
                for q in (-.9, .9):
                    for s in (-1, 1):
                        m.box(u + q, 0, s * .85, .9, .9, .2, 'black')
    x = 27.
    rounded(m, x - 12, x, .9, 2.9, 2.75, 'red', 'ironlt'); bogies(x - 12, x)                                       # 기관차
    m.quad([(x + .02, 2.1, -1.25), (x + .02, 2.1, 1.25), (x + .02, 3.4, 1.1), (x + .02, 3.4, -1.1)], 'pane', (1, 0, 0))
    for s in (-1, 1):
        m.box(x - 6, 1.7, s * 1.46, 11.9, .34, .06, 'cream')
        for q in range(1 if lite else 4):
            m.box(x - 2 - q * 2.7, 2.35, s * 1.46, 1.6 if not lite else 9, .95, .06, 'pane')
    if not lite:
        m.box(x + .1, 1.0, 0, .3, .5, 2.6, 'yellow')
        for s in (-.8, .8):
            m.box(x + .05, 1.75, s, .14, .3, .3, 'lampglass')
        for q in (x - 3, x - 8.5):                                                                                 # 집전 장치
            m.beam((q, 4.2, 0), (q + 1.2, 5.1, 0), .08, 'iron'); m.beam((q + 1.2, 5.1, 0), (q, 5.8, 0), .08, 'iron'); m.box(q, 5.8, 0, .12, .1, 2., 'iron')
    for k in range(3):
        b = x - 13 - k * 15.
        rounded(m, b - 14, b, .9, 2.9, 2.75, 'cream' if k != 1 else 'red', 'ironlt'); bogies(b - 14, b)
        for s in (-1, 1):
            m.box(b - 7, .95, s * 1.46, 13.9, .85, .06, 'red' if k != 1 else 'cream')
            for q in range(1 if lite else 6):
                m.box(b - 1.7 - q * 2.1 if not lite else b - 7, 2.15, s * 1.46, 1.45 if not lite else 12.4, 1.15, .06, ('pane', 'panel'))


def abutment(m):
    """철교 끝 돌 굴 입구."""
    m.reach(5.)
    r = random.Random(3)
    for y in range(9):
        for s in (-1, 1):
            m.box(s * 5.4, DECK - 12 + y * 2.3, -3, 4.6, 2.25, 9, r.choice(('st1', 'st2', 'st3')))
    m.box(0, DECK + 7.2, -3, 15.4, 2.6, 9.4, 'st2'); m.box(0, DECK + 9.8, -3, 16.6, .7, 10, 'st1')
    n = 9
    arc = [(-3.1 * math.cos(math.pi * i / n), DECK + 3.9 + 3.1 * math.sin(math.pi * i / n)) for i in range(n + 1)]
    for a, b in zip(arc, arc[1:]):
        m.quad([(a[0], a[1], 1.5), (b[0], b[1], 1.5), (b[0], DECK + 7.3, 1.5), (a[0], DECK + 7.3, 1.5)], 'st1', (0, 0, 1))
        m.quad([(a[0], a[1], 1.5), (b[0], b[1], 1.5), (b[0], b[1], -3), (a[0], a[1], -3)], 'st3', (0, -1, 0))
    m.quad([(-3.1, DECK + .9, -2.9), (3.1, DECK + .9, -2.9)] + [(u, h, -2.9) for u, h in reversed(arc)], 'dark', (0, 0, 1))


# ---- 설산 ----
def peak(R, H, seed, n=34, line=.2, trees=.09, sharp=1.25):
    """능선이 뻗은 설산: 아래 숲, 가운데 바위, 위는 눈. 눈 경계는 높이와 기울기를 따라 불규칙하다."""
    def f(m):
        m.reach(30.)
        r = random.Random(seed)
        off = Vector((seed * 7.31, seed * 3.7, 0))
        tops = [(0, 0, 1.)] + [(R * .42 * math.cos(seed + i * 2.2) * r.uniform(.7, 1.2), R * .42 * math.sin(seed + i * 2.2) * r.uniform(.7, 1.2), r.uniform(.5, .78)) for i in range(3)]
        step = 2 * R / n
        P = {}
        for i in range(n + 1):
            for j in range(n + 1):
                x, z = -R + i * step, -R + j * step
                x, z = x + r.uniform(-.27, .27) * step, z + r.uniform(-.27, .27) * step
                d = math.hypot(x, z) / R
                rough = noise.ridged_multi_fractal(Vector((x / R * 2.1, z / R * 2.1, .3)) + off, 1., 2.1, 4, 1., 2.)
                h = 0
                for a, b, k in tops:
                    q = max(0, 1 - math.hypot(x - a, z - b) / (R * (.52 + .5 * k)))
                    h = max(h, k * q ** sharp)
                h = H * (h * (.62 + .30 * rough) + .05 * rough * smooth(1, .6, d)) * smooth(1.02, .72, d)
                P[i, j] = (x, h - 14 * smooth(.8, 1., d), z)
        for i in range(n):
            for j in range(n):
                a, b, c, d = P[i, j], P[i, j+1], P[i+1, j+1], P[i+1, j]
                for t in (((a, b, c), (a, c, d)) if abs(a[1] - c[1]) < abs(b[1] - d[1]) else ((a, b, d), (b, c, d))):
                    if max(p[1] for p in t) < -6:
                        continue
                    e, g = Vector(t[1]) - Vector(t[0]), Vector(t[2]) - Vector(t[0])
                    nn = e.cross(g).normalized()
                    up, y = abs(nn.y), sum(p[1] for p in t) / 3 / H
                    mx, mz = sum(p[0] for p in t) / 3, sum(p[2] for p in t) / 3
                    w = noise.noise(Vector((mx / R * 5, mz / R * 5, 1.7)) + off) * .13
                    if y > line + w + (.72 - up) * .24:
                        c0 = 'sn1' if nn.y * math.copysign(1, nn.y) * .4 + (nn.x * -.5 + nn.z * .4) * math.copysign(1, nn.y) > .12 else 'sn2'
                    elif y > trees + w * .7 or up < .52:
                        c0 = ('mr1', 'mr2', 'mr3')[int(3 * ((y * 9 + w * 6 + r.random() * .9) % 1))]
                    else:
                        c0 = r.choice(('fo1', 'fo2', 'fo2', 'fo3'))
                    m.quad(list(t), c0, (0, 1, 0))
    return f


CANYON = {
    'wall-a': wallrock(27, 42, 14, 1), 'wall-b': wallrock(24, 50, 15, 2), 'wall-c': wallrock(25, 35, 13, 3), 'wall-d': wallrock(30, 58, 17, 4, 15),
    'wall-a-far': wallrock(27, 42, 14, 1, lite=True), 'wall-b-far': wallrock(24, 50, 15, 2, lite=True), 'wall-c-far': wallrock(25, 35, 13, 3, lite=True), 'wall-d-far': wallrock(30, 58, 17, 4, lite=True),
    'falls-main': falls_rock('main', 36, 24, 9, 9, 11), 'falls-main-far': falls_rock('main', 36, 24, 9, 9, 11, True), 'falls-veil': falls_rock('veil', 22, 14, 6, 8, 12), 'falls-veil-far': falls_rock('veil', 22, 14, 6, 8, 12, True),
    'viaduct': viaduct, 'viaduct-far': lambda m: viaduct(m, True), 'train': train, 'train-far': lambda m: train(m, True), 'portal': abutment,
    'mesa-a': crag(15, 40, 31, 15, .85), 'mesa-b': crag(11, 28, 32, 13, .8), 'mesa-c': crag(8, 18, 33, 11, .85),
    'mesa-a-far': crag(15, 40, 31, 8, .85, True, .06, LOW), 'mesa-b-far': crag(11, 28, 32, 7, .8, True, .06, LOW), 'mesa-c-far': crag(8, 18, 33, 7, .85, True, .06, LOW),
    'peak-a': peak(330, 270, 1, 40), 'peak-b': peak(290, 215, 2, 36), 'peak-c': peak(380, 330, 3, 42), 'peak-d': peak(240, 150, 4, 30, .55, .3), 'ridge-e': peak(260, 95, 5, 28, 1.5, .62, 1.),
}
