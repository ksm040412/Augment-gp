"""산악 구간 모델: 거목 숲과 제재소, 호숫가, 목장, 산장 마을과 케이블카, 축제장. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0.
'-far' 는 먼 구역용. 사람은 자리마다 한 명이고 옷 색이 가까울 때와 멀 때 같다."""
import math, random
import ridge_models as old
from rocks import LOW, boulders, crag, skin

TAU, sin, cos, pi = math.tau, math.sin, math.cos, math.pi
SHIRT = ('red', 'white2', 'blue', 'yellow', 'teal', 'orange', 'cream', 'navy', 'lime2', 'pink')


def far(f, *a, **k):
    return lambda m: f(m, *a, lite=True, **k)


# ---- 나무 ----
def giant(H, R, seed, lo='giant0', hi='giant1', lite=False):
    """줄기가 드러난 거목. 뿌리가 벌어지고 가지는 위쪽 2/3 에 있다."""
    def f(m):
        r = random.Random(seed)
        q, n = H * .036, 6 if lite else 10
        prof = ((-1.2, 1.9), (0, 1.55), (1.6, 1.08), (H * .3, .8), (H * .72, .4)) if not lite else ((-1.2, 1.7), (2, 1.05), (H * .6, .5))
        rings = [[(q * k * (1 + (.32 if i % 2 and h < 1 else 0)) * cos(i * TAU / n), h, q * k * (1 + (.32 if i % 2 and h < 1 else 0)) * sin(i * TAU / n)) for i in range(n)] for h, k in prof]
        m.loft(rings, lambda j, i: ('bark2', 'bark3')[(i * 3 + j) % 2], not lite)
        if not lite:
            for i in range(5):                                # 이끼 낀 뿌리와 부러진 가지
                a = i * TAU / 5 + .4
                m.beam((q * cos(a), .7, q * sin(a)), (q * 2.9 * cos(a), -.5, q * 2.9 * sin(a)), .8, 'moss2', 4)
                a, h = r.uniform(0, TAU), H * r.uniform(.14, .3)
                m.beam((0, h, 0), (q * 2.6 * cos(a), h + .5, q * 2.6 * sin(a)), .28, 'bark2', 3)
        old.conifer(H, R, 4 if lite else 9, 6 if lite else 11, lo, hi, seed, .01, .27)(m)
    return f


def larch(H, R, seed, lo='larch0', hi='larch1', lite=False):
    return old.conifer(H, R, 4 if lite else 8, 6 if lite else 9, lo, hi, seed, skirt=.16)


def mound(m, u, v, R, H, c, r, n=9, h=0.):
    """둥글고 낮은 덩어리(덤불·꽃 무리·건초). 밑은 어둡고 위는 밝다."""
    a0 = r.random()
    lv = [[(u + R * k * r.uniform(.88, 1.1) * cos((i + a0) * TAU / n), h + H * t, v + R * k * r.uniform(.88, 1.1) * sin((i + a0) * TAU / n)) for i in range(n)] for t, k in ((-.1, .9), (.35, 1), (.75, .76), (1, .34))]
    m.loft(lv, lambda j, i: c[min(j, 2)], False, caps=(False, c[2]))


def bushes(seed, c=('bush0', 'bushm', 'bush1'), berries=None):
    def f(m):
        r = random.Random(seed)
        for k in range(4):
            a = k * 2.4
            mound(m, cos(a) * 1.1 * (k > 0), sin(a) * .8 * (k > 0), r.uniform(.8, 1.3), r.uniform(.8, 1.35), c, r, 8)
        if berries:
            for k in range(12):
                a, d = r.uniform(0, TAU), r.uniform(.3, 1.5)
                m.tube(d * cos(a), d * sin(a), [(1.05 - d * .3, .16), (1.25 - d * .3, .12)], berries, 5, False)
    return f


def blossom(seed, colors, R=2.6):
    """꽃밭 한 무리: 잎 바닥 위에 둥근 꽃송이. 뾰족한 잎 조각을 쓰지 않는다."""
    def f(m):
        r = random.Random(seed)
        for k in range(5):
            a, d = k * 2.4, R * .55 * (k > 0)
            mound(m, d * cos(a), d * sin(a) * .7, R * r.uniform(.4, .6), r.uniform(.22, .34), ('leafd', 'leafm', 'leafm'), r, 8)
        for k in range(26):
            a, d = r.uniform(0, TAU), R * r.random() ** .6
            u, v, q, h = d * cos(a), d * .72 * sin(a), r.uniform(.13, .21), r.uniform(.28, .46)
            m.tube(u, v, [(h - .06, q), (h + .1, q * .6)], colors[k % len(colors)], 6, False)
    return f


def mossrock(R, H, seed, lite=False):
    """이끼 낀 둥근 바위."""
    def f(m):
        m.reach(4.)
        crag(R, H, seed, 7 if lite else 12, .85, True, .16, LOW, .16, 4.)(m)
        if not lite:
            r = random.Random(seed)
            for k in range(5):
                a = k * TAU / 5 + r.random()
                with m.moved(R * 1.2 * cos(a), -.3, R * 1.05 * sin(a)):
                    crag(R * r.uniform(.2, .42), H * r.uniform(.2, .45), seed * 7 + k, 7, .85, k % 2 == 0, .2, LOW, .2, 3.)(m)
    return f


# ---- 사람과 관중석 ----
def human(m, u, h, v, r, sit=False, lite=False, pick=None):
    c = pick or r.choice(SHIRT)
    H = .62 if sit else 1.32
    if lite:
        return m.quad([(u - .24, h, v), (u + .24, h, v), (u + .2, h + H + .22, v), (u - .2, h + H + .22, v)], c, (0, 0, 1))
    if sit:                                                  # 앉은 사람은 앞·옆만 보인다
        m.loft([[(u + a * w, h + y, v + b * d) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, w, d in ((0, .22, .15), (H, .15, .1))], c, False, caps=(False, c))
        return m.tube(u, v, [(h + H, .1), (h + H + .27, .09)], 'skin', 4, False)
    if not sit:
        m.box(u, h, v, .3, .74, .22, r.choice(('navy', 'dark', 'steel2')))
        h, H = h + .72, .6
    m.loft([[(u + a * w, h + y, v + b * d) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, w, d in ((0, .2, .14), (H * .75, .25, .15), (H, .1, .08))], c, False, caps=(False, c))
    m.tube(u, v, [(h + H, .08), (h + H + .13, .13), (h + H + .27, .06)], 'skin', 5, False)
    if r.random() < .16:
        for s in (-1, 1):
            m.beam((u + s * .2, h + H * .8, v), (u + s * .3, h + H + .5, v + .06), .09, 'skin', 3)


def roof_beams(m, W, v0, v1, h0, h1, n, lite):
    """뒤가 높은 외쪽 지붕과 서까래."""
    p = [(-W/2 - 1, h1, v1), (W/2 + 1, h1, v1), (W/2 + 1, h0, v0), (-W/2 - 1, h0, v0)]
    m.quad(p, 'shingle', (0, 1, 0)); m.quad([(a, b - .4, c) for a, b, c in p], 'timberlight', (0, -1, 0))
    m.quad([p[3], p[2], (p[2][0], h0 - .8, v0), (p[3][0], h0 - .8, v0)], 'red', (0, 0, 1))
    for s, i, j in ((-1, 0, 3), (1, 1, 2)):
        m.quad([p[i], p[j], (p[j][0], h0 - .8, v0), (p[i][0], h1 - .8, v1)], 'timberdark', (s, 0, 0))
    if not lite:
        k = 14
        for i in range(k):                                   # 지붕 끝 삼각 깃발
            u = -W/2 + W * (i + .5) / k
            m.quad([(u - .75, h0 - .8, v0 + .04), (u + .75, h0 - .8, v0 + .04), (u, h0 - 2., v0 + .04)], ('red', 'white2', 'yellow', 'white2')[i % 4], (0, 0, 1))


def stand(m, lite=False):
    """꽉 찬 목조 관중석(34m, 아홉 줄)."""
    W, rows, seats = 34, 9, 38
    r = random.Random(5)
    m.box(0, -1, .1, W, 2.5, .3, ('timberdark', 'timber')); m.box(0, 1.5, .1, W + .3, .16, .5, 'timberlight')
    for j in range(rows):
        h, v = 1.05 + j * .62, -.8 - j * 1.02
        if lite:
            m.quad([(-W/2, h, v), (W/2, h, v), (W/2, h + .05, v - 1.02), (-W/2, h + .05, v - 1.02)], 'timber', (0, 1, 0))
            for i in range(17):                               # 옷 색 덩어리
                m.quad([(-W/2 + i * 2 + .1, h, v - .55), (-W/2 + i * 2 + 1.95, h, v - .55), (-W/2 + i * 2 + 1.9, h + .92, v - .6), (-W/2 + i * 2 + .15, h + .92, v - .6)], SHIRT[(i * 7 + j * 3) % 10], (0, .2, 1))
            continue
        m.box(0, h - .62, v - .51, W, .62, 1.02, ('timberdark', 'timber'))
        for i in range(seats):
            if r.random() < .05:
                continue
            human(m, -W/2 + .7 + (W - 1.4) * i / (seats - 1) + r.uniform(-.1, .1), h + .02 + r.uniform(0, .1), v - .55, r, True, pick=SHIRT[(i // 2 * 7 + j * 3 + r.randrange(3) * (r.random() < .5)) % 10])
    back = -.8 - rows * 1.02
    m.box(0, -1, back - .2, W, 9.4, .4, old.WOOD)
    for s in (-1, 1):
        m.quad([(s * W/2, -1, 0), (s * W/2, 1.2, 0), (s * W/2, 7, back), (s * W/2, -1, back)], 'timberdark', (s, 0, 0))
    for i in range(6):
        u = -W/2 + .6 + (W - 1.2) * i / 5
        m.beam((u, -1, back), (u, 12.4, back), .45, 'timberdark')
        if not lite:
            m.beam((u, 8.6, back + .2), (u, 11., back + 6.2), .28, 'timber')
    roof_beams(m, W, .6, back - 1.2, 10.4, 12.6, 6, lite)


def cheer(m, seed=21, n=22, W=11, lite=False):
    """풀밭의 서 있는 관중."""
    r = random.Random(seed)
    for i in range(n):
        human(m, r.uniform(-W/2, W/2), -.05, r.uniform(-2, 2), r, lite=lite)


def flag(m, u, H, a, b, v=0.):
    m.beam((u, -.6, v), (u, H, v), .16, 'white2', 5)
    n = 5
    for i in range(n - 1):
        x, y = u + i * .75, u + (i + 1) * .75
        z = lambda q: v + .28 * sin((q - u) * 1.9)
        for k, c in ((0, a), (1, b), (2, a)):
            t, w = H - .2 - k * .8 - (x - u) * .08, H - .2 - k * .8 - (y - u) * .08
            q = [(x, t, z(x)), (y, w, z(y)), (y, w - .8, z(y)), (x, t - .8, z(x))]
            m.quad(q, c, (0, 0, 1)); m.quad([(p[0], p[1], p[2] - .03) for p in q], c, (0, 0, -1))


def flags(colors, H=12.5):
    def f(m):
        for i, (a, b) in enumerate(colors):
            flag(m, (i - (len(colors) - 1) / 2) * 5.5, H, a, b)
    return f


def tents(m, lite=False):
    """축제 천막 세 채와 긴 탁자, 사람."""
    r = random.Random(8)
    for u, a, b in ((-7.4, 'red', 'white2'), (0, 'white2', 'yellow'), (7.4, 'blue', 'white2')):
        n = 8
        ring = lambda h, q: [(u + q * cos((i + .5) * TAU / n), h, q * sin((i + .5) * TAU / n)) for i in range(n)]
        m.loft([ring(2.5, 3.6), ring(3.1, 3.7), ring(3.9, 2.1), ring(6.3, .12)], lambda j, i: a if (i + (j == 0)) % 2 else b, False)
        for i in range(0, n, 1 if not lite else 4):
            x, _, z = ring(0, 3.45)[i]
            m.beam((x, -.6, z), (x, 2.6, z), .12, 'white2', 4)
        m.beam((u, 6.2, 0), (u, 7.6, 0), .07, 'steel2', 3); m.quad([(u, 7.6, 0), (u, 7., 0), (u + 1.1, 7.3, 0)], 'red', (0, 0, 1))
        if not lite:
            m.box(u, .7, .6, 3.6, .1, .8, 'timberlight', bottom=True)
            for s in (-1, 1):
                m.box(u, .42, .6 + s * .85, 3.6, .08, .34, 'timber', bottom=True); human(m, u + s, .45, .6 + s * .85, r, True); human(m, u - s * .6, .45, .6 + s * .85, r, True)
    if not lite:
        for k in range(7):
            human(m, r.uniform(-10, 10), 0, r.uniform(3.6, 5.6), r)


def pole(m):
    """축제 기둥: 꽃 고리와 색 리본."""
    m.tube(0, 0, [(-1, .3), (0, .28), (20, .13)], lambda j, i: ('white2', 'blue')[(i + j) % 2], 8, True)
    for h, q in ((17, 1.5), (13.6, 2.2)):
        n = 14
        for i in range(n):
            a, b = i * TAU / n, (i + 1) * TAU / n
            m.beam((q * cos(a), h, q * sin(a)), (q * cos(b), h, q * sin(b)), .42, ('leafm', 'red', 'leafm', 'yellow')[i % 4], 5)
        for i in range(4):
            a = i * TAU / 4
            m.beam((q * cos(a), h, q * sin(a)), (0, h + 1.9, 0), .08, 'yellow', 3)
    mound(m, 0, 0, .8, 1.6, ('leafd', 'leafm', 'leafm'), random.Random(2), 8, 19.4)
    for i in range(8):
        a = i * TAU / 8
        m.beam((2.2 * cos(a), 13.4, 2.2 * sin(a)), (6.5 * cos(a), .4, 6.5 * sin(a)), .09, ('red', 'yellow', 'blue', 'white2')[i % 4], 3)


# ---- 헬기장 ----
def helicopter(m, lite=False):
    """산악 구조 헬기와 둥근 착륙대. 글자·표장 없음."""
    m.tube(0, 0, [(-3, 11.6), (1.0, 11.2), (1.4, 11.)], ('st3', 'st2'), 12 if lite else 26, False, 'st1')
    ring = lambda q, n=26: [(q * cos(i * TAU / n), 1.43, q * sin(i * TAU / n)) for i in range(n)]
    for a, b, c in ((9.6, 10.3, 'yellow'), (6.2, 6.8, 'white2')):
        m.loft([ring(a), ring(b)], c, False, out=(0, 1, 0))
    n = 6 if lite else 12
    body = [(-3.6, 3.1, .25, .3), (-3.0, 3.0, 1.0, 1.0), (-1.4, 3.15, 1.45, 1.5), (.8, 3.3, 1.5, 1.6), (2.4, 3.45, 1.15, 1.2), (3.6, 3.75, .5, .55), (8.2, 4.35, .2, .24)]
    rings = [[(b * cos(i * TAU / n), h + 1.2 + c * sin(i * TAU / n), -x) for i in range(n)] for x, h, b, c in body]
    def tone(j, i):
        up = sin((i + .5) * TAU / n)
        return 'pane' if j < 2 and up > -.1 else 'white2' if (j >= 2 and -.45 < up < -.05) or j == 5 else 'red'
    m.loft(rings, tone, True, caps=('pane', 'red'))
    for s in (-1, 1):
        m.beam((s * 1.35, 1.7, 2.6), (s * 1.35, 1.7, -2.4), .16, 'dark', 4)
        for v in (1.4, -1.2):
            m.beam((s * 1.3, 1.7, v), (s * .8, 3.2, v), .12, 'dark', 3)
        m.box(s * 1.05, 5.0, -8.1, 1.1, .1, .7, 'white2', bottom=True)
    m.quad([(0, 5.4, -7.3), (0, 5.4, -8.4), (0, 7.4, -9.1), (0, 7.4, -8.5)], 'red', (1, 0, 0)); m.quad([(.02, 5.4, -7.3), (.02, 5.4, -8.4), (.02, 7.4, -9.1), (.02, 7.4, -8.5)][::-1], 'red', (-1, 0, 0))
    m.box(0, 5.9, -.6, 1.5, .7, 2.6, 'white2', .2); m.beam((0, 6.4, -.4), (0, 7.3, -.4), .2, 'dark')
    for k in range(4):
        a = k * TAU / 4 + .5
        p, q, w = (cos(a), sin(a)), 6.8, .24
        c = [(p[0] * t - p[1] * e, 7.25 - .05 * t, -.4 + p[1] * t + p[0] * e) for t, e in ((.3, -w), (q, -w), (q, w), (.3, w))]
        m.quad(c, 'dark', (0, 1, 0)); m.quad([(x, h - .05, z) for x, h, z in c], 'dark', (0, -1, 0))
    if not lite:
        r = random.Random(4)
        m.box(5.4, 1.4, 3.6, 1.4, .9, .9, 'orange'); human(m, 4.4, 1.4, 4.4, r, pick='orange'); human(m, -4.8, 1.4, 3.4, r, pick='orange')
        m.beam((-9.8, 1.4, -4), (-9.8, 6.4, -4), .1, 'steel2'); m.tube(-9.8, -4, [(5.6, .3), (6.3, .3)], 'orange', 6, False)


# ---- 산장 ----
def flowerbox(m, u, h, v, w, r):
    m.box(u, h, v, w, .26, .34, 'timberdark')
    n = max(3, round(w / .42))
    for i in range(n):
        x = u - w/2 + w * (i + .5) / n
        m.tube(x, v + .05, [(h + .2, .2), (h + .5, .13)], ('red', 'pink', 'red', 'white2')[(i + int(u * 3)) % 4] if i % 3 else 'leafm', 5, False)


def chalet(W, D, floors, seed, base='plaster2', roof='shingle', shut='red', across=True, wing=0, sign=False, lite=False):
    """돌·회벽 1층 위에 목조 층, 넓은 처마, 꽃 발코니. 정면 +v."""
    def f(m):
        r = random.Random(seed)
        fh, z = 3., D/2
        H = 3.2 + (floors - 1) * fh
        m.box(0, -2.4, 0, W + .5, 2.9, D + .5, 'st3'); m.box(0, .5, 0, W, 2.7, D, base); m.box(0, 3.2, 0, W + .3, H - 3.2 + .1, D + .3, old.WOOD)
        rise = (W if across else D) * .27
        old.gable(m, 0, 0, W + .3, D + .3, H, rise, 1.6, roof, across, old.WOOD)
        f0 = z + .15
        n = max(2, round(W / 3.1))
        if lite:
            for k in range(floors):
                m.quad([(-W/2 + 1, 1.2 + k * fh, f0 + .04), (W/2 - 1, 1.2 + k * fh, f0 + .04), (W/2 - 1, 2.5 + k * fh, f0 + .04), (-W/2 + 1, 2.5 + k * fh, f0 + .04)], 'pane', (0, 0, 1))
                if k:
                    m.box(0, .3 + k * fh, f0 + .5, W - .6, .9, 1., 'timberlight'); m.box(0, 1.15 + k * fh, f0 + 1.05, W - 1, .3, .3, 'red')
        else:
            door = r.randrange(n)
            for k in range(floors):
                for i in range(n):
                    u, v = -W/2 + W * (i + .5) / n, z if k == 0 else f0
                    if k == 0 and i == door:
                        m.box(u, .2, v, 1.4, 2.4, .16, 'timberdark'); m.box(u, 2.7, v + .5, 2.2, .16, 1.2, 'timberlight'); m.box(u, -.2, v + .7, 2., .5, 1.4, 'st1')
                        continue
                    old.window(m, u, 1.3 + k * fh, v, 1.15, 1.35, shut, 'lampglass' if r.random() < .3 else 'pane')
                    if k == 0:
                        flowerbox(m, u, .92, v + .22, 1.5, r)
                if k:
                    old.balcony(m, 0, .12 + k * fh, f0, W - .4, 1.35)
                    for i in range(n):
                        flowerbox(m, -W/2 + W * (i + .5) / n, .88 + k * fh, f0 + 1.45, W / n * .82, r)
            if across:
                old.window(m, 0, H + .45, f0, 1.3, 1.2, None, 'lampglass')
            for s in (-1, 1):
                for k in range(floors):
                    for q in (-.25, .25):
                        x = s * (W/2 + (.05 if k == 0 else .2))
                        m.quad([(x, 1.2 + k * fh, q * D - .55), (x, 1.2 + k * fh, q * D + .55), (x, 2.5 + k * fh, q * D + .55), (x, 2.5 + k * fh, q * D - .55)], 'pane', (s, 0, 0))
                if across:                                    # 처마 받침
                    m.beam((s * (W/2 - .1), H - 1.5, f0), (s * (W/2 + .9), H - .1, f0 + 1.1), .2, 'timberlight')
            for k in range(4):                                # 장작더미
                m.box(W/2 + .7, -.3 + k * .4, -D * .2, .9, .38, 2.6, ('timberlight', 'timber')[k % 2])
        m.box(W * .24, H + rise * .3, -D * .2, 1.1, rise * .7 + 1.5, 1.1, 'st2'); m.box(W * .24, H + rise + 1.7, -D * .2, 1.4, .25, 1.4, 'shingle')
        if wing:
            w = W * .62
            u = wing * (W/2 + w/2 - .2)
            m.box(u, -2.4, -.8, w, 5.6, D * .8, base); old.gable(m, u, -.8, w, D * .8, 3.2, 1.9, .9, roof, False)
            if not lite:
                old.window(m, u, 1.1, -.8 + D * .4, 1.3, 1.3, shut, 'pane'); flowerbox(m, u, .75, -.6 + D * .4, 1.6, r)
    return f


def grandlodge(m, lite=False):
    """첫 코너 정면의 큰 산장 호텔(44m): 세 박공과 시계탑."""
    with m.moved(0, 0, 0, 0, 1.45):
        chalet(17, 12, 4, 3, 'st2', 'shingle', 'red', lite=lite)(m)
    for s in (-1, 1):
        with m.moved(s * 16.5, 0, -2.5, 0, 1.25):
            chalet(11, 10, 3, 5 + s, 'plaster2', 'shinglered', 'pine1', lite=lite)(m)
    m.box(-9.5, 0, -8, 5, 27, 5, 'st2'); m.box(-9.5, 27, -8, 5.7, .5, 5.7, 'timberlight')
    m.tube(-9.5, -8, [(27.5, 3.9), (30.5, 2.4), (37, .1)], 'shinglered', 4, False, True, .5)
    for t, u, v in ((0, 0, 2.55), (pi / 2, 2.55, 0)):
        with m.moved(-9.5 + u, 23.8, -8 + v, t):
            m.loft([[(1.5 * cos(i * TAU / 12), 1.5 * sin(i * TAU / 12), q) for i in range(12)] for q in (0, .12)], 'cream', False, caps=(False, 'cream'))
            m.beam((0, 0, .16), (0, 1.1, .16), .14, 'dark', 3); m.beam((0, 0, .16), (.8, .2, .16), .14, 'dark', 3)
    m.box(0, -2.4, 10.5, 52, 3.2, 5, 'st2')
    if not lite:
        old.balcony(m, 0, .7, 11.6, 52, 1.4)
        r = random.Random(7)
        for k in range(20):
            human(m, r.uniform(-25, 25), .8, r.uniform(9.6, 12.2), r)
        for k in range(8):
            u = -22.5 + k * 6.4
            m.beam((u, .8, 10), (u, 3.2, 10), .08, 'steel2', 4); m.tube(u, 10, [(2.8, 1.6), (3.5, .05)], lambda j, i: ('red', 'white2')[i % 2], 8, False)


def pit(m, lite=False):
    """목조 산장 피트(38m): 돌 차고 여섯 칸, 꽃 발코니, 큰 박공 셋."""
    W, D = 38, 13
    r = random.Random(4)
    m.box(0, -.8, -D/2, W, 5.2, D, ('st2', 'plaster2'))
    for i in range(6):
        u = -W/2 + W/6 * (i + .5)
        m.quad([(u - 2.5, 0, .05), (u + 2.5, 0, .05), (u + 2.5, 3.3, .05), (u - 2.5, 3.3, .05)], ('dark', 'pane'), (0, 0, 1)); m.box(u, 3.4, .1, 5.4, .55, .34, ('red', 'blue', 'yellow', 'teal', 'orange', 'navy')[i])
        if not lite:
            m.box(u - W/12, -.8, .15, .7, 5.2, .6, 'st1'); m.box(u, 0, .5, 1.1, .9, .5, 'red'); human(m, u + 1.6, 0, .9, r)
    m.box(0, 4.4, -D/2 - .3, W + .5, 3.3, D - .6, old.WOOD)
    if lite:
        m.quad([(-W/2 + 1, 5.3, -.55), (W/2 - 1, 5.3, -.55), (W/2 - 1, 6.7, -.55), (-W/2 + 1, 6.7, -.55)], 'pane', (0, 0, 1)); m.box(0, 4.4, .2, W, 1.1, 1.4, 'timberlight')
    else:
        old.balcony(m, 0, 4.4, -.6, W, 1.6)
        for i in range(12):
            u = -W/2 + W/12 * (i + .5)
            old.window(m, u, 5.4, -.6, 1.3, 1.4, 'red' if i % 4 in (0, 3) else 'pine1', 'lampglass' if i % 3 == 0 else 'pane'); flowerbox(m, u, 5.2, 1.1, 2.5, r)
            if i % 2:
                human(m, u + .4, 4.6, .4, r)
    old.gable(m, 0, -D/2 - .3, W, D - .6, 7.7, 3.8, 1.4)
    for u in (-W/3, 0, W/3):
        old.gable(m, u, -2.9, 8.4, 6.4, 7.5, 4.3, 1., 'shinglered', True, ('timber', 'timberlight'))
        if not lite:
            old.window(m, u, 8.2, .32, 1.8, 1.4, None, 'lampglass')


def church(m, lite=False):
    """마을 교회: 흰 벽, 34m 종탑과 뾰족한 붉은 지붕."""
    r = random.Random(3)
    m.box(0, -2.4, -4, 10.6, 2.8, 17.6, 'st3'); m.box(0, .4, -4, 10, 6.8, 17, 'plaster2')
    old.gable(m, 0, -4, 10, 17, 7.2, 5.6, .8, 'shinglered', True, 'plaster2')
    m.box(0, -2.4, 6, 6, 23, 6, 'plaster2'); m.box(0, 20.6, 6, 6.8, .5, 6.8, 'st1')
    n = 4 if lite else 8
    m.tube(0, 6, [(21.1, 4.5), (24.2, 2.7), (34, .1)], 'shinglered', n, False, True, .5)
    m.beam((0, 33.6, 6), (0, 36.4, 6), .16, 'brass'); m.tube(0, 6, [(34.2, .1), (34.6, .4), (35, .1)], 'brass', 6)
    for a in range(4):
        with m.moved(0, 0, 6, a * TAU / 4):
            m.box(0, 15.4, 3.02, 2.3, 3.6, .1, 'dark'); m.box(0, 15.1, 3.1, 2.9, .3, .4, 'st1')
            if not lite:
                m.tube(0, 3.0, [(16.1, .95), (16.5, .8), (17.3, .5), (17.8, .2)], 'brass', 10)
                m.loft([[(1.25 * cos(i * TAU / 12), 12.2 + 1.25 * sin(i * TAU / 12), q) for i in range(12)] for q in (3., 3.12)], 'cream', False, caps=(False, 'cream')); m.beam((0, 12.2, 3.16), (0, 13.1, 3.16), .13, 'dark', 3); m.beam((0, 12.2, 3.16), (.7, 12.4, 3.16), .13, 'dark', 3)
    m.box(0, .4, 9.05, 2., 3.4, .1, 'timberdark')
    if lite:
        return
    m.box(0, 3.8, 9.4, 3., .3, 1.2, 'shinglered'); m.box(0, -.6, 10, 3.6, 1., 2., 'st1')
    for s in (-1, 1):
        for k in range(4):
            m.box(s * 5.03, 2.4, -10 + k * 3.6, .1, 3.2, 1.1, ('pane', 'panel')); m.box(s * 5.1, 2.1, -10 + k * 3.6, .3, .25, 1.6, 'st1')
        flowerbox(m, s * 2, .4, 9.4, 1.4, r)


def fountain(m, lite=False):
    """마을 우물 분수와 꽃."""
    r = random.Random(6)
    n = 8 if lite else 12
    m.tube(0, 0, [(-.8, 2.9), (.8, 2.8), (.85, 2.4)], 'st2', n, False, 'panel'); m.tube(0, 0, [(.8, .4), (3, .3), (3.1, 1.1), (3.4, 1.1)], 'st1', 8, False, 'panel')
    if lite:
        return
    for i in range(12):
        a = i * TAU / 12
        mound(m, 3.6 * cos(a), 3.6 * sin(a), .55, .6, ('leafd', ('red', 'pink', 'yellow')[i % 3], ('red', 'pink', 'yellow')[i % 3]), r, 7)
    for i in range(6):
        a = r.uniform(0, TAU)
        human(m, 5.4 * cos(a), -.05, 5.4 * sin(a), r)


def stalls(m, lite=False):
    """마을 장터 네 칸."""
    r = random.Random(12)
    for i in range(4):
        u, c = -8.4 + i * 5.6, ('red', 'blue', 'yellow', 'teal')[i]
        m.box(u, -.6, 0, 4.4, 1.6, 1.5, ('timberdark', 'timber'))
        for s in (-1, 1):
            m.beam((u + s * 2.1, 0, -.9), (u + s * 2.1, 3.1, -.9), .12, 'timberdark'); m.beam((u + s * 2.1, 0, 1.1), (u + s * 2.1, 2.6, 1.1), .12, 'timberdark')
        for k in range(1 if lite else 6):
            w = 4.6 if lite else 4.6 / 6
            x = u if lite else u - 2.3 + w * (k + .5)
            m.quad([(x - w/2, 3.3, -1.1), (x + w/2, 3.3, -1.1), (x + w/2, 2.6, 1.5), (x - w/2, 2.6, 1.5)], c if k % 2 == 0 else 'white2', (0, 1, 1)); m.quad([(x - w/2, 2.6, 1.5), (x + w/2, 2.6, 1.5), (x + w/2, 2.25, 1.52), (x - w/2, 2.25, 1.52)], c if k % 2 == 0 else 'white2', (0, 0, 1))
        if not lite:
            for k in range(5):
                mound(m, u - 1.7 + k * .85, .1, .34, .34, ('orange', ('red', 'yellow', 'lime2', 'orange')[(k + i) % 4], ('red', 'yellow', 'lime2', 'orange')[(k + i) % 4]), r, 6, 1.02)
            human(m, u, 0, -1.3, r); human(m, u + r.uniform(-1.5, 1.5), 0, 2.4, r)


# ---- 케이블카: v 는 줄 방향, 도로 가운데가 v=0. 앞쪽(+v)이 산 아래 정류장이다 ----
ROPE = [(-190, 74), (-34, 19.5), (36, 17.8), (62, 11.5)]
SAG = (7, 1.6, .5)


def rope(v):
    k = next(i for i in range(3) if v <= ROPE[i + 1][0])
    (a, h), (b, g) = ROPE[k], ROPE[k + 1]
    t = (v - a) / (b - a)
    return h + (g - h) * t - SAG[k] * 4 * t * (1 - t)


def cabin(m, lite=False):
    """큰 곤돌라 한 칸(5.4m). 기준점은 줄에 매달린 곳(h=0), 바닥은 -6.3m."""
    m.beam((0, .1, 0), (0, -2.2, 0), .22, 'steel2'); m.box(0, -.1, 0, .5, .5, 2.2, 'dark', bottom=True)
    n = 6 if lite else 14
    ring = lambda h, a, b: [(a * (1 if abs(cos(t)) > .3 else .96) * cos(t), h, b * sin(t)) for t in ((i + .5) * TAU / n for i in range(n))]
    levels = [(-6.3, 1.3, 2.), (-5.9, 1.75, 2.6), (-4.6, 1.9, 2.75), (-3., 1.75, 2.6), (-2.45, 1.2, 1.9)]
    m.loft([ring(*q) for q in levels], lambda j, i: 'red' if j == 0 else ('red' if i % 7 else 'white2') if j == 1 else 'pane' if j == 2 else 'white2', False, caps=('dark', 'white2'))
    if not lite:
        m.loft([ring(-4.72, 1.93, 2.79), ring(-4.5, 1.94, 2.8)], 'white2', False)
        for i in range(0, n, 2):
            t = (i + .5) * TAU / n
            m.beam((1.9 * cos(t), -4.6, 2.75 * sin(t)), (1.76 * cos(t), -3., 2.61 * sin(t)), .12, 'red', 3)


def pylon(m, v, h, deep, lite):
    for s in (-1, 1):
        for e in (-1, 1):
            m.beam((s * 2.6, -deep, v + e * 2.2), (s * .7, h - .4, v + e * .5), .5, 'white2', 4)
        if not lite:
            k = 5
            for i in range(k):
                t, w = i / k, (i + 1) / k
                y0, y1 = -deep + (h + deep) * t, -deep + (h + deep) * w
                a, b = 2.6 - 1.9 * t, 2.6 - 1.9 * w
                m.beam((-a * s, y0, v + s * (2.2 - 1.7 * t)), (b * s, y1, v + s * (2.2 - 1.7 * w)), .18, 'steel2', 3); m.beam((s * a, y0, v - s * (2.2 - 1.7 * t)), (s * b, y1, v + s * (2.2 - 1.7 * w)), .18, 'steel2', 3)
    m.box(0, h - .3, v, 9.6, .6, 1.2, 'red', bottom=True)
    for s in (-1, 1):
        m.box(s * 4, h, v, .7, .5, 4.4, 'steel2', bottom=True)


def ropeway(m, lite=False):
    m.reach(3.)
    pylon(m, ROPE[1][0], ROPE[1][1], 8, lite); pylon(m, ROPE[2][0], ROPE[2][1], 8, lite)
    for s in (-1, 1):
        n = 9 if lite else 30
        pts = [(s * 4, rope(v) + .35, v) for v in (ROPE[0][0] + (ROPE[3][0] - ROPE[0][0]) * i / n for i in range(n + 1))]
        for a, b in zip(pts, pts[1:]):
            m.beam(a, b, .16, 'dark', 3)
    for s, v in ((-1, -7), (1, 14), (1, -62), (-1, -104), (-1, 47), (1, -146)):
        with m.moved(s * 4, rope(v) + .3, v):
            cabin(m, lite)
    # 정류장: 돌 1층, 목조 승강장, 큰 박공
    v = ROPE[3][0] + 6
    m.box(0, -3, v, 17, 7.6, 14, ('st3', 'st1')); m.box(0, 4.6, v + 3.5, 17.4, 5.6, 7, old.WOOD)
    for u in (-8.2, 0, 8.2):
        m.beam((u, 4.6, v - 6.4), (u, 13.6, v - 6.4), .55, 'timberdark')
    old.gable(m, 0, v, 17.4, 14.4, 13.4, 5.2, 1.8, 'shinglered', True, ('timber', 'timberlight'))
    m.box(0, 4.6, v - 6.9, 17, 1., .2, 'timberlight')
    for e in (-1, 1):
        m.quad([(e * 8.72, 5.6, v + 1), (e * 8.72, 5.6, v + 6), (e * 8.72, 8.6, v + 6), (e * 8.72, 8.6, v + 1)], 'pane', (e, 0, 0)); m.quad([(e * 8.55, .3, v - 5), (e * 8.55, .3, v + 5), (e * 8.55, 3, v + 5), (e * 8.55, 3, v - 5)], ('dark', 'pane'), (e, 0, 0))
    if not lite:
        m.loft([[(4. * cos(a), 13. - k * .5, v - 2 + 4. * sin(a)) for a in (i * TAU / 20 for i in range(20))] for k in (0, 1)], 'steel2', False, caps=('steel2', 'steel2'))
        r = random.Random(3)
        for k in range(14):
            human(m, r.uniform(-7.5, 7.5), 4.6, v - r.uniform(3.4, 6), r)


# ---- 제재소 ----
def sawmill(m, lite=False):
    """개울가 제재소: 지름 13m 물레방아, 물길, 톱질 마당, 통나무 더미."""
    r = random.Random(9)
    m.box(0, -2.4, -4, 20, 5.2, 11, ('st3', 'st2')); m.box(0, 2.8, -4, 20.4, 4.6, 11.4, old.WOOD)
    old.gable(m, 0, -4, 20.4, 11.4, 7.4, 4.6, 1.6, 'shinglered', False)
    m.box(-13.4, -2.4, -3, 7.4, 6.4, 8.4, ('timberdark', 'timber')); old.gable(m, -13.4, -3, 7.4, 8.4, 4., 2.6, 1., 'shingle', False)
    if lite:
        m.quad([(-8, .4, 1.55), (8, .4, 1.55), (8, 2.4, 1.55), (-8, 2.4, 1.55)], 'dark', (0, 0, 1)); m.quad([(-8.5, 4, 1.75), (8.5, 4, 1.75), (8.5, 5.6, 1.75), (-8.5, 5.6, 1.75)], 'pane', (0, 0, 1))
    else:
        for i in range(5):
            u = -8 + i * 4
            m.box(u, -.2, 1.5, 2.9, 2.6, .1, 'dark'); old.window(m, u, 4., 1.7, 1.4, 1.4, 'red' if i % 2 else 'pine1', 'lampglass' if i == 2 else 'pane'); flowerbox(m, u, 3.62, 1.95, 1.8, r)
            m.beam((u - 2, 2.7, 1.7), (u - 2, 7.3, 1.7), .3, 'timberdark')
    R, u0, h0, v0, n = 6.5, 13., 4.6, -1.4, 10 if lite else 20           # 물레방아(축은 u 방향, 정면에서 비스듬히 보이게 앞으로 뺀다)
    with m.moved(u0, h0, v0, pi / 2 - .32):
        for x in (-1.1, 1.1):
            for q, w in ((R, .75), (R * .62, .35)):
                a = [[(x + e, k * cos(i * TAU / n), k * sin(i * TAU / n)) for i in range(n)] for e, k in ((-.14, q), (.14, q), (.14, q - w), (-.14, q - w), (-.14, q))]
                m.loft(a, 'timber2', False)
            for i in range(6 if lite else 10):
                t = i * TAU / (6 if lite else 10)
                m.beam((x, 0, 0), (x, (R - .4) * cos(t), (R - .4) * sin(t)), .32, 'timberlight', 4)
        for i in range(n):
            t = (i + .5) * TAU / n
            p, q = (cos(t), sin(t)), (cos(t + .22), sin(t + .22))
            c = [(-1.1, (R - 1.3) * q[0], (R - 1.3) * q[1]), (1.1, (R - 1.3) * q[0], (R - 1.3) * q[1]), (1.1, R * p[0], R * p[1]), (-1.1, R * p[0], R * p[1])]
            m.quad(c, 'timber', (0, p[1], -p[0])); m.quad([(a, b * .995, d * .995) for a, b, d in c], 'timberdark', (0, -p[1], p[0]))
        m.beam((-3.4, 0, 0), (3, 0, 0), .8, 'timberdark', 8)
    m.box(u0 + .4, 11.3, -9, 2., .3, 15, 'timberdark', bottom=True)                    # 위 물길과 떨어지는 물
    for s in (-1, 1):
        m.box(u0 + .4 + s, 11.5, -9, .2, .9, 15, 'timberlight')
    m.box(u0 + .4, 11.6, -9, 1.8, .4, 15, 'foam')
    m.loft([[(u0 + .4 + x, h, z) for x in (-.85, 0, .85)] for h, z in ((12, -1.6), (11.3, -.6), (6, 1.4), (-1.4, 2.6))], 'foam', False, closed=False, out=(0, 0, 1))
    for v in (-15, -10, -5):
        for s in (-1, 1):
            m.beam((u0 + .4 + s * 2.2, -3, v), (u0 + .4 + s * .9, 11.3, v), .36, 'timberdark')
    piles = ((-13, 5.4, 4), (-5, 6.2, 5), (3.4, 6., 4))
    for u, v, k in piles:
        for row in range(k if not lite else 1):
            if lite:
                m.box(u, -.4, v, 6.6, .62 * k, k * .8, ('bark2', 'timberlight'))
                break
            for i in range(k - row):
                h, z, q = .4 + row * .68, v + (i - (k - row - 1) / 2) * .82, .4
                ring = lambda x: [(x, h + q * cos(a), z + q * sin(a)) for a in (b * TAU / 8 for b in range(8))]
                m.loft([ring(u - 3.3 + r.uniform(-.2, .2)), ring(u + 3.3 + r.uniform(-.2, .2))], 'bark2', True, caps=('timberlight', 'timberlight'))
    if not lite:
        for k in range(6):
            m.box(-19, -.4 + k * .3, 2., 2.6, .22, 5.6, ('timberlight', 'timber')[k % 2])
        human(m, -1, -.05, 4., r, pick='red'); human(m, 7.6, -.05, 4.6, r, pick='yellow')


# ---- 호숫가 ----
def boat(m, u, h, v, L, hull, turn=0., sail=None, lite=False):
    with m.moved(u, h, v, turn):
        n = 3 if lite else 6
        half = [(-L/2 + L * i / n, L * .16 * math.sqrt(max(0, 1 - abs(2 * i / n - 1) ** 2.4)) + .03) for i in range(n + 1)]
        for s in (-1, 1):
            m.loft([[(s * w * .6, -.35, z * .92) for z, w in half], [(s * w, .55, z) for z, w in half]], hull, False, closed=False, out=(s, 0, 0))
            m.loft([[(s * w * .55, .1, z * .9) for z, w in half], [(s * w, .55, z) for z, w in half]], 'timberlight', False, closed=False, out=(-s, 1, 0))
        m.quad([(w * .56, .1, z * .9) for z, w in half] + [(-w * .56, .1, z * .9) for z, w in reversed(half)], 'timber', (0, 1, 0))
        if sail:
            m.beam((0, .1, .3), (0, L * 1.25, .3), .1, 'white2', 4)
            for a, b in ((.2, -L * .45), (.5, L * .45)):
                t = [(0, .9, a), (.25, .9, b), (0, L * (1.2 if b < 0 else .95), a)]
                m.quad(t, sail if b < 0 else 'white2', (1, 0, 0)); m.quad([(x - .02, y, z) for x, y, z in t], sail if b < 0 else 'white2', (-1, 0, 0))
        elif not lite:
            for z in (-L * .2, L * .16):
                m.box(0, .3, z, L * .26, .07, .3, 'timberlight', bottom=True)


def boathouse(m, lite=False):
    """물 위 보트하우스 두 칸(13m). 정면은 도로, 배 드나드는 문은 호수(-v) 쪽과 옆."""
    r = random.Random(4)
    for u in (-6.4, 0, 6.4):
        for v in (-5.6, 0, 5.6):
            m.box(u, -4.4, v, .5, 5.2, .5, 'timberdark')
    m.box(0, .6, 0, 15.4, .4, 13.4, 'timberlight', bottom=True); m.box(0, 1, -.4, 13, 4.2, 10, ('barnred0', 'barnred1'))
    old.gable(m, 0, -.4, 13, 10, 5.2, 3.8, 1.3, 'shingle', True, 'barnred1')
    for u in (-3.2, 3.2):
        m.box(u, 1, 4.62, 4.4, 3.2, .12, 'dark'); m.box(u, 4.2, 4.72, 4.8, .3, .16, 'white2')
        for s in (-1, 1):
            m.box(u + s * 2.3, 1, 4.72, .3, 3.3, .16, 'white2')
        if not lite:
            boat(m, u, 1.3, 5.2, 4.6, ('teal', 'white2')[u > 0], .1)
    m.box(0, 6.2, 4.7, 1.8, 1.4, .12, 'lampglass')
    for s in (-1, 1):
        m.box(s * 6.55, 2.4, -.4, .1, 1.4, 6, 'pane')
    if lite:
        return
    old.balcony(m, 0, 5.2, 4.6, 4, 1.)
    for k in range(4):
        m.beam((-7.4 + k * .7, 1., 5.6), (-7.2 + k * .7, 3.6, 4.9), .1, ('red', 'yellow', 'teal', 'white2')[k], 4)
    human(m, 6.9, 1., 5.4, r); human(m, -.2, 1., 6.1, r)


def dock(m, lite=False):
    """호수로 뻗은 나무 선착장(28m)과 배, 끝의 정자. 도로 쪽 +v 가 뭍."""
    r = random.Random(6)
    for v in range(-26, 3, 5):
        for u in (-1.5, 1.5):
            m.box(u, -4.4, v, .34, 5.6, .34, 'timberdark')
    if lite:
        m.box(0, .5, -12, 3.6, .25, 28, 'timberlight', bottom=True); m.box(0, .5, -27, 11, .25, 6, 'timberlight', bottom=True)
    else:
        for i in range(28):
            m.box(0, .5, 1.6 - i, 3.6, .2, .92, ('timberlight', 'timber2')[i % 3 == 0], bottom=True)
        for i in range(11):
            m.box(-5 + i, .5, -27, .92, .2, 6, ('timberlight', 'timber2')[i % 3 == 1], bottom=True)
    for u in (-4.6, 4.6):
        for v in (-29.4, -24.6):
            m.beam((u, -4, v), (u, 3.8, v), .3, 'timberdark')
    old.gable(m, 0, -27, 9.4, 5.2, 3.8, 2.4, .8, 'shinglered', False)
    for u, v, c, t in ((-4., -8, 'red', .06), (4.1, -13, 'white2', -.05), (-4.2, -17, 'teal', .1), (4., -4, 'yellow', .04)):
        boat(m, u, -.75, v, 6., c, t, None, lite)
    if not lite:
        for k in range(12):
            human(m, r.uniform(-1.2, 1.2) if k < 7 else r.uniform(-4, 4), .7, -r.uniform(1, 20) if k < 7 else -r.uniform(25, 29), r)


def sailboats(seed):
    def f(m):
        r = random.Random(seed)
        for k in range(3):
            boat(m, r.uniform(-14, 14), .1, k * 13 - 13, r.uniform(6.5, 8.5), ('white2', 'teal', 'red')[(k + seed) % 3], r.uniform(-.8, .8), ('red', 'yellow', 'white2', 'blue')[(k * 2 + seed) % 4])
    return f


def island(m, lite=False):
    """호수 섬과 작은 흰 예배당. 물 위 26m."""
    m.reach(6.)
    r = random.Random(2)
    crag(24, 7.6, 6, 14 if lite else 26, .74, True, .1, ((0, 1.1), (.3, 1.02), (.45, .93), (.8, .9), (1, .82)), .0, 6.)(m)
    with m.moved(-2, 7.2, 0, .5, .74):
        church(m, lite)
    for k in range(5 if lite else 17):
        a, q = k * 2.4, 13 + (k % 4) * 1.9
        with m.moved(q * cos(a) + 1, 6.9, q * .7 * sin(a), 0, r.uniform(.55, .95)):
            old.conifer(12, 3., 2 if lite else 5, 5 if lite else 8, 'pine0', 'pine1', k)(m)
    if not lite:
        m.box(17, 1.6, 13, 3, .3, 9, 'timberlight', bottom=True); boat(m, 20.4, 2., 15, 5, 'red', .1)


def camp(m, lite=False):
    """캠핑장: 둥근 천막과 삼각 천막, 모닥불, 사람."""
    r = random.Random(14)
    for u, v, q, a, b in ((-7.5, -1.6, 2.7, 'orange', 'white2'), (6.8, -2.2, 3., 'teal', 'yellow')):
        n = 6 if lite else 10
        m.loft([[(u + q * k * cos(i * TAU / n), h * q, v + q * k * sin(i * TAU / n)) for i in range(n)] for h, k in ((-.1, 1), (.35, .95), (.68, .66), (.86, .1))], lambda j, i: a if i % 2 else b, False, caps=(False, a))
        m.quad([(u - .8, .05, v + q * 1.0), (u + .8, .05, v + q * 1.0), (u + .5, q * .58, v + q * .84), (u - .5, q * .58, v + q * .84)], 'dark', (0, .3, 1))
    for u, v, c in ((-.8, -3, 'red'), (13, .4, 'yellow'), (-13.6, .8, 'blue')):
        p = [(u - 2.1, 0, v - 2.2), (u + 2.1, 0, v - 2.2), (u + 2.1, 0, v + 2.2), (u - 2.1, 0, v + 2.2)]
        a, b = (u, 2.9, v - 2.2), (u, 2.9, v + 2.2)
        m.quad([p[0], p[3], b, a], c, (-1, 1, 0)); m.quad([p[1], p[2], b, a], c, (1, 1, 0)); m.quad([p[3], p[2], b], 'white2', (0, 0, 1)); m.quad([p[0], p[1], a], c, (0, 0, -1))
        m.quad([(u - .7, .02, v + 2.24), (u + .7, .02, v + 2.24), (u, 2., v + 2.24)], 'dark', (0, 0, 1))
    if lite:
        return
    for i in range(9):
        a = i * TAU / 9
        with m.moved(.4 + 1.1 * cos(a), -.1, 3.2 + 1.1 * sin(a)):
            crag(.36, .5, i + 3, 6, .9, False, .1, LOW, .1, 2.)(m)
    m.tube(.4, 3.2, [(.05, .5), (.5, .34), (1.1, .05)], 'orange', 6, False)
    for i in range(6):
        a = i * TAU / 6
        human(m, .4 + 2.6 * cos(a), 0, 3.2 + 2. * sin(a), r, i % 2 == 0)
    m.box(-4.6, .7, 3.6, 2.4, .1, 1.1, 'timberlight', bottom=True); m.box(-4.6, 0, 3.6, 1.8, .7, .16, 'timberdark')


# ---- 목장 ----
def barn(m, lite=False):
    """큰 붉은 헛간(26m)과 저장탑, 바람개비 펌프."""
    r = random.Random(2)
    W, D = 17, 26
    m.box(0, -2, -D/2, W + .4, 2.8, D + .4, 'st2'); m.box(0, .8, -D/2, W, 6.2, D, ('barnred0', 'barnred1'))
    prof = [(-W/2 - 1., 6.2), (-W/2 + 2.4, 11.4), (0, 14.4), (W/2 - 2.4, 11.4), (W/2 + 1., 6.2)]          # 꺾인 지붕
    for (a, h), (b, g) in zip(prof, prof[1:]):
        m.quad([(a, h, 1.4), (b, g, 1.4), (b, g, -D - 1.4), (a, h, -D - 1.4)], 'shingle', (a + b, 12, 0)); m.quad([(a, h - .4, 1.4), (b, g - .4, 1.4), (b, g - .4, -D - 1.4), (a, h - .4, -D - 1.4)], 'timberdark', (-(a + b), -12, 0))
        m.quad([(a, h, 1.42), (b, g, 1.42), (b, g - .7, 1.42), (a, h - .7, 1.42)], 'white2', (0, 0, 1))
    for v, s in ((.02, 1), (-D - .02, -1)):
        m.quad([(-W/2, 7, v), (W/2, 7, v), (W/2 - 2.4, 11.1, v), (0, 14, v), (-W/2 + 2.4, 11.1, v)], 'barnred1', (0, 0, s))
    m.box(0, -.4, .1, 6.4, 5.6, .16, 'barnred0')
    for a, b in (((-3.2, 0), (3.2, 5.2)), ((3.2, 0), (-3.2, 5.2)), ((-3.2, 5.2), (3.2, 5.2)), ((-3.2, 0), (-3.2, 5.2)), ((3.2, 0), (3.2, 5.2)), ((0, 0), (0, 5.2))):
        m.beam((a[0], a[1], .24), (b[0], b[1], .24), .3, 'white2')
    m.box(0, 8.2, .1, 3., 2.8, .14, 'dark'); m.box(0, 7.9, .3, 3.6, .3, .5, 'white2'); m.box(0, 8.2, .3, 2.6, 1.1, .5, 'hay1')
    for s in (-1, 1):
        for k in range(5):
            m.box(s * W/2, 3, -3 - k * 5, .16, 1.6, 1.8, 'pane')
            if not lite:
                m.box(s * (W/2 + .06), 2.8, -3 - k * 5, .2, .2, 2.2, 'white2'); m.box(s * (W/2 + .06), 4.6, -3 - k * 5, .2, .2, 2.2, 'white2')
        if not lite:
            old.window(m, s * 5.8, 2.6, .02, 1.5, 1.7, 'white2', 'pane')
    m.box(0, 13.6, -D/2, 2.4, 2.4, 2.4, 'white2'); m.tube(0, -D/2, [(16, 2.2), (18, .1)], 'shinglered', 4, False, True, .5)
    n = 8 if lite else 14
    m.tube(13, -7, [(-2, 3.2), (15, 3.2)], lambda j, i: ('st1', 'st2')[i % 2], n, False, False); m.tube(13, -7, [(15, 3.4), (17, 2.5), (18.2, .1)], 'steel2', n, False)
    for s in (-1, 1):                                                                   # 바람개비 펌프
        for e in (-1, 1):
            m.beam((-14 + s * 1.7, -2, -4 + e * 1.7), (-14 + s * .3, 14, -4 + e * .3), .24, 'steel2')
    k = 8 if lite else 14
    for i in range(k):
        a = i * TAU / k
        p = lambda q, t: (-14 + q * cos(a + t), 14.4 + q * sin(a + t), -3.1)
        m.quad([p(.5, -.1), p(2.9, -.13), p(2.9, .13), p(.5, .1)], ('white2', 'red')[i % 2], (0, 0, 1)); m.quad([(x, y, z - .04) for x, y, z in (p(.5, -.1), p(2.9, -.13), p(2.9, .13), p(.5, .1))], 'white2', (0, 0, -1))
    m.beam((-14, 14.4, -3.1), (-14, 14.4, -6.4), .16, 'steel2'); m.quad([(-14, 15.4, -6.2), (-14, 13.4, -6.2), (-14, 13.8, -8), (-14, 15., -8)], 'red', (1, 0, 0)); m.quad([(-14.03, 15.4, -6.2), (-14.03, 13.4, -6.2), (-14.03, 13.8, -8), (-14.03, 15., -8)], 'red', (-1, 0, 0))


def cow(m, u, v, turn, r, graze=False, lite=False, k=1.):
    c, d = r.choice((('white2', 'cowbrown'), ('cowbrown', 'white2'), ('white2', 'dark')))
    with m.moved(u, 0, v, turn, k):
        m.box(0, .75, 0, .8, .95, 2., c, 0 if lite else .16, True)
        m.box(.1, 1.02, .3, .82, .5, .75, d); m.box(-.06, .95, -.62, .82, .56, .5, d)
        for x in (-.27, .27):
            for z in (-.75, .75):
                m.box(x, -.15, z, .2, .95, .22, c)
        h, z = (.35, 1.45) if graze else (1.45, 1.3)
        m.beam((0, 1.4, .85), (0, h + .25, z), .42, c, 4); m.box(0, h, z + .2, .4, .44, .7, c, 0 if lite else .08, True); m.box(0, h, z + .56, .36, .28, .12, 'pink')
        if not lite:
            for s in (-1, 1):
                m.beam((s * .16, h + .42, z), (s * .34, h + .66, z), .08, 'cream', 3); m.box(s * .32, h + .3, z - .02, .24, .12, .08, d)
            m.beam((0, 1.5, -1.), (0, .6, -1.12), .08, d, 3); m.tube(0, 1.18 if not graze else 1.05, [(.62, .13), (.86, .07)], 'brass', 6)


def herd(seed, n=5, lite=False):
    def f(m):
        r = random.Random(seed)
        for i in range(n):
            cow(m, (i - (n - 1) / 2) * 3.8 + r.uniform(-.8, .8), r.uniform(-2.6, 2.6), r.uniform(-1.9, 1.9), r, r.random() < .55, lite, 1.18)
    return f


def fence(m, lite=False):
    """통나무 울타리 한 칸 12m."""
    for i in range(3 if lite else 5):
        u = -6 + 12 * i / (2 if lite else 4)
        m.beam((u, -.8, 0), (u, 1.45, 0), .26, 'timberdark', 4 if lite else 6)
    for h in (.5, 1.1):
        m.beam((-6, h, .16), (6, h + .05, .16), .17, 'timberlight', 4)


def bales(seed, lite=False):
    """둥글게 만 건초 네 개와 쌓은 건초."""
    def f(m):
        r = random.Random(seed)
        n = 8 if lite else 14
        for u, h, v, t in ((-3.4, 0, 0, .1), (-.9, 0, .5, -.1), (-2.2, 1.55, .2, 0), (3.6, 0, -.4, 1.2)):
            with m.moved(u, h + .85, v, t):
                m.loft([[(x, .92 * k * cos(i * TAU / n), .92 * k * sin(i * TAU / n)) for i in range(n)] for x, k in ((-.75, .86), (-.68, 1), (.68, 1), (.75, .86))], lambda j, i: ('hay1', 'hay2')[(i + j) % 2], False, caps=('hay3', 'hay3'))
    return f


def wagon(m, lite=False):
    """건초 수레."""
    m.box(0, 1., 0, 2.6, .3, 5.6, 'timberdark', bottom=True)
    r = random.Random(4)
    for s in (-1, 1):
        m.box(s * 1.3, 1.3, 0, .14, 1., 5.6, 'timberlight')
        for v in (-1.7, 1.7):
            n = 10
            m.loft([[(s * 1.6 + x, .95 + .95 * cos(i * TAU / n), v + .95 * sin(i * TAU / n)) for i in range(n)] for x in (-.1, .1)], 'timberdark', False, caps=('red', 'red'))
    mound(m, 0, -.9, 1.7, 2.4, ('hay2', 'hay1', 'hay1'), r, 9, 1.2); mound(m, 0, 1.1, 1.6, 2., ('hay2', 'hay1', 'hay3'), r, 9, 1.2)
    m.beam((0, 1, 2.8), (0, .4, 5.4), .16, 'timberdark')


GOLD = ('larch0', 'larch1'), ('larch2', 'larch3')
CH = {'chalet-a': dict(W=12, D=10, floors=3, seed=1), 'chalet-b': dict(W=10, D=9, floors=2, seed=2, roof='shinglered', shut='pine1', wing=1),
      'chalet-c': dict(W=14, D=10, floors=3, seed=3, shut='blue', across=False), 'chalet-d': dict(W=9, D=8.5, floors=2, seed=4, base='st1', shut='red'),
      'chalet-e': dict(W=16, D=11, floors=4, seed=5, roof='shinglered', shut='pine1'), 'chalet-f': dict(W=11, D=9, floors=3, seed=6, base='st1', roof='shinglered', shut='blue', wing=-1)}
ALPINE = {n: old.MODELS[n] for n in old.MODELS if n.startswith('pine-')}
ALPINE.update({n: chalet(**k) for n, k in CH.items()})
ALPINE.update({n + '-far': chalet(**k, lite=True) for n, k in CH.items()})
for n, f in dict(stand=stand, tents=tents, helicopter=helicopter, grandlodge=grandlodge, pit=pit, church=church, fountain=fountain, stalls=stalls, ropeway=ropeway, sawmill=sawmill,
                 boathouse=boathouse, dock=dock, island=island, camp=camp, barn=barn, fence=fence, wagon=wagon).items():
    ALPINE[n] = f
    ALPINE[n + '-far'] = far(f)
for n, a in {'giant-a': (36, 7.6, 1), 'giant-b': (29, 6.6, 2), 'giant-c': (44, 8.6, 3)}.items():
    ALPINE[n], ALPINE[n + '-far'] = giant(*a), giant(*a, lite=True)
for n, a in {'larch-a': (16, 4.1, 4, *GOLD[0]), 'larch-b': (20, 4.6, 5, *GOLD[1]), 'larch-c': (11, 3.3, 6, *GOLD[0])}.items():
    ALPINE[n], ALPINE[n + '-far'] = larch(*a), larch(*a, lite=True)
for n, a in {'mossrock-a': (3.6, 4., 1), 'mossrock-b': (5.6, 6.4, 2)}.items():
    ALPINE[n], ALPINE[n + '-far'] = mossrock(*a), mossrock(*a, lite=True)
ALPINE.update({
    'boulder-a': boulders(1), 'boulder-b': boulders(2, 4, 2.4, 1.4), 'boulder-c': boulders(3, 3, 1.6, 2.6),
    'bush-a': bushes(1), 'bush-b': bushes(2, berries='red'), 'bush-gold': bushes(3, ('larch0', 'larch2', 'larch1')), 'bush-fern': bushes(4, ('moss2', 'leafd', 'leafm')),
    'blossom-a': blossom(1, ('yellow', 'white2', 'yellow')), 'blossom-b': blossom(2, ('pink', 'violet', 'white2')), 'blossom-c': blossom(3, ('red', 'yellow', 'white2')), 'blossom-d': blossom(4, ('violet', 'blue', 'white2')),
    'crowd-a': lambda m: cheer(m), 'crowd-b': lambda m: cheer(m, 5, 14, 7), 'flags-a': flags((('red', 'white2'), ('blue', 'white2'), ('yellow', 'red'))), 'flags-b': flags((('teal', 'white2'), ('red', 'yellow'), ('navy', 'white2'))),
    'pole': pole, 'sail-a': sailboats(1), 'sail-b': sailboats(2), 'herd-a': herd(1), 'herd-b': herd(2, 4), 'herd-a-far': herd(1, lite=True), 'herd-b-far': herd(2, 4, True),
    'bales-a': bales(1), 'bales-a-far': bales(1, True), 'people-dock': lambda m: cheer(m, 9, 9, 5),
})
