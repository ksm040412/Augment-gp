"""글라스 게이트 모델 모양. m 은 build.py 의 Garden. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. 수치는 모두 제안."""
import math, random
from mathutils import Vector

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
COLORS = dict(
    a_petal=0xffffff, a_petald=0xc9bfc4,
    b_rock=0x8d877a, b_rockl=0xdcd5c4, b_moss=0x5f9438, b_mossl=0xa6cc58, b_stone=0xe2d8c3, b_stoned=0xb9ac94, b_red=0xb8643c, b_redl=0xe6a56a, b_terra=0xcf8a5c,
    c_dark=0x2c6428, c_mid=0x468f34, c_lite=0x86c449, c_lime=0xb1d655, c_hedge=0x2f7a35, c_hedgel=0x63ad45, c_wil=0x8dbb4a, c_wild=0x4d8337, c_oliv=0x6f8f3a, c_olivl=0xa9bf5a,
    c_cyp=0x23593a, c_cypl=0x4d8d4c, c_far0=0x5d9466, c_far1=0x94bf86, c_hill0=0x6ea07c, c_hill1=0xa7cba4, c_peak0=0x86aeb4, c_peak1=0xbfd8dc,
    g_palmd=0x2f7d2b, g_palm=0x93cf45, g_band=0x3b9233, g_ban=0xa5dc4f, g_bigd=0x1f6b39, g_big=0x5cb650, g_fernd=0x3f8f2f, g_fern=0xb0dc58, g_reed=0x7fa845, g_reedl=0xc5cf6c, g_pad=0x3f9a4b, g_padl=0x8fd062,
    g_agave=0x4f9b84, g_agavel=0xa9d9b4, g_cac=0x3f8a4a, g_cacl=0x86bf62, g_foam=0xf5fcff, g_fall=0x6fc6ec, g_yellow=0xffc928, g_orange=0xff8d1f, g_red=0xe23a2e, g_lamp=0xfff0c0,
    s_white=0xf6f8f4, s_grey=0xc3cdcb, p_sky=0xcdeef8, p_mint=0xb4e2d6, p_pale=0xe8f8fb, p_leaf=0x86bf8c, p_deep=0x5fa39c, p_water=0x2f9fae, p_waterl=0x7fd3cf, p_pane=0x3d6a70,
    bark=0x80603f, barkl=0xb08d5e, barkd=0x5b4531, wood=0xb9824c, woodd=0x855a33, woodl=0xdbab70, white=0xf4f2ea, cream=0xf3e6c8, black=0x2a3230, iron=0x46544f,
    red=0xd8433a, coral=0xf0785c, blue=0x3c7fc0, yellow=0xf2c23c, green=0x3f9358, teal=0x2f9b93, orange=0xef8f3a, pink=0xee8fb0, skin=0xd3a07c, sand=0xe3c48c, soil=0x6e5236, slate=0x7d8f8c)
SHIRTS = ('red', 'blue', 'cream', 'orange', 'teal', 'white', 'yellow', 'pink')


# ---- 도우미 ----
def ico(level):
    f = (1 + 5 ** .5) / 2
    P = [Vector(p).normalized() for p in ((-1, f, 0), (1, f, 0), (-1, -f, 0), (1, -f, 0), (0, -1, f), (0, 1, f), (0, -1, -f), (0, 1, -f), (f, 0, -1), (f, 0, 1), (-f, 0, -1), (-f, 0, 1))]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(level):
        mid, G = {}, []

        def half(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                P.append(((P[a] + P[b]) / 2).normalized())
                mid[k] = len(P) - 1
            return mid[k]
        for a, b, c in F:
            x, y, z = half(a, b), half(b, c), half(c, a)
            G += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        F = G
    return P, F


ICO = [ico(i) for i in range(3)]


def blob(m, c, r, lo, hi, seed=0, level=1, rough=.16, smooth=True, cut=-.75):
    """울퉁불퉁한 덩어리(나무 갓·바위). r = 반지름 또는 (u, h, v). 아래쪽은 잘라 낸다."""
    q = random.Random(seed * 97 + 13)
    r = (r, r, r) if not isinstance(r, tuple) else r
    P, F = ICO[level]
    pts = []
    for p in P:
        k = 1 + rough * (q.random() * 2 - 1)
        pts.append((c[0] + p.x * r[0] * k, c[1] + max(cut, p.y) * r[1] * k, c[2] + p.z * r[2] * k))
    F = [f for f in F if not all(P[i].y < cut for i in f)]
    m.shape(pts, F, lo, hi, lambda p: (p[1] - c[1]) / r[1] * .55 + .45, smooth, c)


def rock(m, c, r, seed=0, level=0, lo='b_rock', hi='b_rockl', rough=.3):
    blob(m, c, r, lo, hi, seed, level, rough, False, -.6)


def leaf(m, base, az, length, width, rise, droop, n, lo, hi, fold=.35, tooth=False, tip=.12):
    """가운데 줄기가 휘어 내려오는 잎. tooth = 깃꼴(야자·고사리)."""
    a, s = (sin(az), cos(az)), (cos(az), -sin(az))
    P, x, y, ang = [], 0., 0., rise
    for i in range(n + 1):
        P.append((x, y))
        x += cos(ang) * length / n
        y += sin(ang) * length / n
        ang -= droop / n
    at = lambda i, w: (base[0] + a[0] * P[i][0] + s[0] * w, base[1] + P[i][1] - abs(w) * fold, base[2] + a[1] * P[i][0] + s[1] * w)
    W = [width * (tip if i == n else (.35 + .65 * sin(pi * min(1, (i / n) * 1.15 + .12)))) for i in range(n + 1)]
    pts, F = [], []
    reach = lambda p: ((p[0] - base[0]) * a[0] + (p[2] - base[2]) * a[1]) / max(.1, max(q[0] for q in P))
    if tooth:
        for i in range(n):
            for k in (-1, 1):
                j = len(pts)
                q = [(1 - .75) * u + .75 * w for u, w in zip(at(i, 0), at(i + 1, 0))]
                w = W[i] * k
                pts += [at(i, 0), at(i + 1, 0), (q[0] + s[0] * w + a[0] * width * .35, q[1] - abs(w) * fold, q[2] + s[1] * w + a[1] * width * .35)]
                F.append((j, j + 1, j + 2))
    else:
        for i in range(n + 1):
            pts += [at(i, -W[i]), at(i, 0), at(i, W[i])]
        for i in range(n):
            j = i * 3
            F += [(j, j + 1, j + 4, j + 3), (j + 1, j + 2, j + 5, j + 4)]
    m.shape(pts, F, lo, hi, lambda p: reach(p) * .9 + .1, True, 'up')


def stem(m, pts, radii, color, n=7, smooth=True):
    P = [Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        x = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
        y = d.cross(x)
        rings.append([tuple(p + (x * cos(k * tau / n) + y * sin(k * tau / n)) * radii[i]) for k in range(n)])
    m.loft(rings, color, smooth)


def bloom(m, c, r, out=(0, .5, 1), petals=5, color='a_petal', dark='a_petald', core='g_yellow', cup=.35, layers=1, stamen=True):
    """꽃 한 송이: 벌어진 꽃잎과 노란 술. out = 꽃이 보는 방향."""
    n = Vector(out).normalized()
    x = n.cross(Vector((0, 1, 0)) if abs(n.y) < .9 else Vector((1, 0, 0))).normalized()
    y = n.cross(x)
    C = Vector(c)
    for q in range(layers):
        R, up = r * (1 - .35 * q), cup + .45 * q
        for i in range(petals):
            t = (i + .5 * q) * tau / petals
            d, e = x * cos(t) + y * sin(t), -x * sin(t) + y * cos(t)
            w = R * 1.25 * sin(pi / petals)
            pts = [C, C + d * R * .62 + e * w + n * R * up * .6, C + d * R + n * R * up * .55, C + d * R * .62 - e * w + n * R * up * .6]
            m.shape([tuple(p) for p in pts], [(0, 1, 2), (0, 2, 3)], dark, color, lambda p: (Vector(p) - C).length / R * 1.4, False, tuple(C - n * 3))
    if stamen:
        a = [tuple(C + n * r * .02 + (x * cos(k * tau / 3) + y * sin(k * tau / 3)) * r * .13) for k in range(3)]
        m.shape(a + [tuple(C + n * r * .75)], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], core, smooth=False)


def person(m, u, h, v, shirt, far=False):
    m.tube(u, v, [(h, .17), (h + .62, .24), (h + .95, .13)], shirt, 4, False, True)
    if not far:
        m.tube(u, v, [(h + .96, .07), (h + 1.08, .14), (h + 1.24, .06)], 'skin', 5, True, True)


def ring(m, pts, t, color='s_white', sides=3, closed=False):
    for a, b in zip(pts, pts[1:] + ([pts[0]] if closed else [])):
        m.beam(a, b, t, color, sides)


# ---- 열대 식물 ----
def palm(seed, H, lean, fronds=11, size=4.2):
    def make(m, far=False):
        q = random.Random(seed)
        k = 3 if far else 9
        P = [(lean * (i / k) ** 1.8, H * i / k, lean * .25 * (i / k) ** 2) for i in range(k + 1)]
        R = [.34 * (1.35 if i == 0 else 1) * (1 - .42 * i / k) for i in range(k + 1)]
        stem(m, P, R, (lambda j, i: ('bark', 'barkl')[j % 2]), 4 if far else 7, far)
        top = P[-1]
        for i in range(6 if far else fronds):
            az = i * tau / (6 if far else fronds) + q.uniform(-.15, .15)
            up = i % 3 == 0
            if far:
                leaf(m, top, az, size, .85, .5, 1.9, 2, 'g_palmd', 'g_palm', .3)
            else:
                leaf(m, top, az, size * q.uniform(.88, 1.1), .98, (1.05 if up else .42) + q.uniform(-.1, .1), 1.9 if up else 1.75, 7, 'g_palmd', 'g_palm', .42, True)
        if not far:
            for i in range(4):
                blob(m, (top[0] + .34 * sin(i * 1.7), top[1] - .32, top[2] + .34 * cos(i * 1.7)), .19, 'woodd', 'wood', i, 0, 0)
    return make


def banana(m, far=False):
    q = random.Random(4)
    for k, (u, v, H) in enumerate(((0, 0, 2.7), (.95, -.5, 2.0), (-.9, -.3, 1.7))[:1 if far else 3]):
        stem(m, [(u, 0, v), (u, H, v)], [.24, .13], ('c_mid', 'g_ban'), 4 if far else 6)
        n = 5 if far else (8, 5, 5)[k]
        for i in range(n):
            leaf(m, (u, H - .1, v), i * tau / n + k + q.uniform(-.2, .2), q.uniform(2.6, 3.3) * (1 - .15 * k), .62, 1.15, 1.7, 2 if far else 6, 'g_band', 'g_ban', .3)
    if not far:
        for i in range(6):
            blob(m, (.35 + .12 * (i % 2), 1.9 - .16 * (i // 2), .3), (.1, .2, .1), 'yellow', 'g_yellow', i, 0, 0)


def bigleaf(m, far=False):
    q = random.Random(8)
    for i in range(5 if far else 11):
        az = i * 2.4
        L = q.uniform(1.5, 2.3)
        leaf(m, (.1 * sin(az), .15, .1 * cos(az)), az, L, .62, 1.25 - .06 * i, 1.7, 2 if far else 4, 'g_bigd', 'g_big', .25, tip=.06)


def fern(m):
    for i in range(9):
        leaf(m, (0, .1, 0), i * tau / 9, 1.35, .42, 1.0, 1.7, 5, 'g_fernd', 'g_fern', .2, True)


def hibiscus(m, far=False):
    q = random.Random(5)
    if far:
        blob(m, (0, .8, 0), (1.3, .95, 1.0), 'c_dark', 'c_lite', 1, 0)
        for i in range(4):
            u, h, v = (-.8, .1, .75, -.1)[i], (1.1, 1.6, 1.0, .8)[i], (.7, .6, .7, 1.0)[i]
            bloom(m, (u, h, v), .52, (u * .4, .4, 1), 4, stamen=False)
        return
    blob(m, (0, .75, -.1), (1.05, .85, .8), 'c_dark', 'c_mid', 3, 0)
    for i in range(20):
        t = i * 2.4
        z = q.uniform(.25, 1.3)
        leaf(m, (.75 * sin(t), z, .55 * cos(t)), t, q.uniform(.75, 1.05), .3, .7, 1.3, 2, 'g_band', 'g_ban', .3)
    for u, h, v, r in ((-.85, 1.25, .75, .52), (.15, 1.75, .6, .6), (.95, 1.2, .7, .5), (-.25, .95, 1.05, .46), (.55, .75, 1.05, .42)):
        bloom(m, (u, h, v), r, (u * .45, .35, 1))


def plume(m, far=False):
    """생강꽃·파초꽃 무더기: 키 큰 잎 사이로 솟은 꽃대."""
    for i in range(4 if far else 9):
        leaf(m, (.5 * sin(i * 2.4), 0, .4 * cos(i * 2.4)), i * 2.4, 1.7, .26, 1.4, 1.1, 2 if far else 4, 'g_band', 'g_palm', .25)
    for i in range(3 if far else 6):
        u, v, h = .75 * sin(i * 2.1), .5 * cos(i * 2.1), 1.5 + .22 * (i % 3)
        if not far:
            m.beam((u * .4, .2, v * .4), (u, h, v), .06, 'c_mid', 3)
        m.tube(u, v, [(h, .05), (h + .2, .19), (h + .5, .15), (h + .85, .02)], ('a_petald', 'a_petal'), 4 if far else 5, False)


def boulders(seed, lo='b_rock', hi='b_rockl'):
    def make(m, far=False):
        q = random.Random(seed)
        for i in range(2 if far else 5):
            r = q.uniform(.8, 1.5) * (1.3 if i == 0 else .75)
            rock(m, (q.uniform(-1.7, 1.7) * (i > 0), r * .4, q.uniform(-.8, .8) * (i > 0)), (r * 1.25, r, r), seed + i, 0 if far or i else 1, lo, hi)
    return make


def cascade(m, far=False):
    """폭포 절벽: 층층 바위, 세 갈래 물줄기, 앞 웅덩이와 물보라."""
    q = random.Random(21)
    for layer, (n, y, v, r, w) in enumerate(((9, 1.6, -1.4, 2.6, 15), (8, 4.6, -3.2, 2.9, 13), (6, 7.8, -4.8, 3.0, 10), (4, 10.8, -6.2, 2.8, 6.5))):
        for i in range(n):
            u = -w + 2 * w * (i + .5) / n + q.uniform(-.5, .5)
            if abs(u) < 2.4 and layer < 3:
                v0 = v - 1.9
            else:
                v0 = v + q.uniform(-.6, .6)
            if far and (i + layer) % 2:
                continue
            k = r * q.uniform(.85, 1.2) * (1.5 if far else 1)
            rock(m, (u, y + q.uniform(-.5, .5) - .06 * abs(u), v0), (k * 1.05, k * .95, k * .9), layer * 20 + i, 0 if far else 1, rough=.2)
            if (i + layer) % 3 != 1 and not (abs(u) < 2.4 and layer < 3):   # 바위 윗면의 이끼
                blob(m, (u + .2, y + k * .56 - .06 * abs(u), v0 + .25), (k * .86, k * .46, k * .74), 'b_moss', 'b_mossl', layer * 9 + i, 0 if far else 1, .22, True, -.2)

    def fall(u, w, pts, n):
        """가장자리가 고르지 않은 한 장짜리 물막. 세로 결은 점 색으로만 넣는다."""
        path = []
        for (h0, v0), (h1, v1) in zip(pts, pts[1:]):
            k = 1 if far or abs(h1 - h0) < 1 else 3
            path += [(h0 + (h1 - h0) * j / k, v0 + (v1 - v0) * j / k + .35 * sin(pi * j / k)) for j in range(k)]
        path.append(pts[-1])
        n = 2 if far else n
        P, T = [], {}
        for j, (h, v) in enumerate(path):
            wide = w * (1 + .22 * j / len(path) + q.uniform(-.09, .09))
            slip = q.uniform(-.12, .12) * w / 3
            for i in range(n + 1):
                x = i / n * 2 - 1
                P.append((u + slip + x * wide / 2, h, v + .3 * (1 - x * x) + (0 if far else .14 * ((i * 7 + 3) % 5 / 4 - .5))))
                T[P[-1]] = .5 + .5 * ((i * 3) % 5 / 4) if 0 < i < n else .9
        F = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(len(path) - 1) for i in range(n)]
        m.shape(P, F, 'g_fall', 'g_foam', lambda p: min(T.items(), key=lambda kv: sum((kv[0][k] - p[k]) ** 2 for k in range(3)))[1], True, (u, 5, -40))
    fall(0, 4.4, [(12.4, -5.6), (12.1, -3.6), (8.4, -2.7), (8.1, -1.9), (4.4, -1.2), (4.2, -.4), (1.0, .5)], 9)
    fall(-7.4, 1.5, [(6.6, -2.2), (6.4, -.9), (1.0, .3)], 3)
    fall(7.8, 1.2, [(6.9, -2.2), (6.6, -.8), (1.0, .4)], 3)
    # 웅덩이는 도로에서 수면이 보이게 앞이 조금 낮다
    N = 10 if far else 18
    rim = [(12.5 * cos(i * tau / N), 1.02 - .30 * sin(i * tau / N), 2.6 + 3.2 * sin(i * tau / N)) for i in range(N)]
    m.shape(rim, [tuple(range(N))], 'p_waterl', 'p_water', lambda p: (p[2] + .6) / 6, False, 'up')
    for i in range(0, N):
        x, y, z = rim[i]
        if z > 1.2 and not (far and i % 2):
            rock(m, (x * 1.03, .55, z + .35), (1.2, .8, .7), i + 60, 0)
    if far:
        return
    for i in range(8):
        blob(m, (-2.4 + .7 * i, 1.0, .9 + .25 * (i % 2)), (.6, .42, .45), 'g_fall', 'g_foam', i, 0, .2)
    for u in (-7.4, 7.8):
        for i in range(3):
            blob(m, (u - .5 + .5 * i, .95, .7), (.45, .32, .35), 'g_fall', 'g_foam', i, 0, .2)
    for i, (u, h, v) in enumerate(((-4.2, 7.2, -1.9), (4.4, 7.0, -1.9), (-10.5, 4.0, -.4), (10.8, 4.0, -.4), (-3.4, 12.6, -5.2), (3.6, 12.4, -5.2), (-6.3, 10.3, -3.6), (6.8, 10.2, -3.6))):
        for k in range(6):
            leaf(m, (u, h, v), k * tau / 6 + i, 1.7, .34, .9, 1.9, 3, ('g_bigd', 'g_fernd')[i % 2], ('g_big', 'g_fern')[i % 2], .25)
    for i in range(7):
        t = i * tau / 7
        disc(m, (5.5 * cos(t) * 1.4, .98 - .3 * (.2 + .3 * sin(t)), 3.4 + 1.6 * sin(t)), .7, i)


def disc(m, c, r, seed=0, tilt=.06, n=7):
    """물 위에 뜬 잎(한쪽이 트인 둥근 잎)."""
    a = seed * 1.9
    pts = [c] + [(c[0] + r * cos(a + .25 + i * (tau - .5) / (n - 1)), c[1] + .05 - tilt * r * sin(a + .25 + i * (tau - .5) / (n - 1)), c[2] + r * sin(a + .25 + i * (tau - .5) / (n - 1))) for i in range(n)]
    m.shape([(c[0], c[1] + .05, c[2])] + pts[1:], [tuple([0] + list(range(1, n + 1)))], 'g_pad', 'g_padl', lambda p: math.dist(p, c) / r, False, 'up')


# ---- 나무 ----
def tree(seed, H, R, lo='c_dark', hi='c_lite', blobs=5, bark='bark', trunk=.4, accent=False, level=1):
    def make(m, far=False):
        q = random.Random(seed)
        lo_, hi_ = ('a_petald', 'a_petal') if accent else (lo, hi)
        stem(m, [(0, -.6, 0), (.1, H * .35, 0), (0, H * .72, 0)], [trunk * .5 * 1.5, trunk * .5, trunk * .35], (lambda j, i: bark), 4 if far else 6)
        if far:
            blob(m, (0, H * .72, 0), (R * 1.02, R * .86, R), lo_, hi_, seed, 0, .12)
            return
        for i in range(blobs):
            t = i * tau / max(1, blobs - 1)
            c = (0, H * .84, 0) if i == 0 else (R * .52 * sin(t), H * .66 + R * .16 * (i % 2), R * .52 * cos(t))
            r = R * (.68 if i == 0 else q.uniform(.5, .62))
            blob(m, c, (r, r * .84, r), lo_, hi_, seed * 7 + i, level, .13)
        for i in range(2 if blobs > 3 and level else 0):
            t = i * 2.6 + 1
            m.beam((0, H * .38, 0), (R * .45 * sin(t), H * .62, R * .45 * cos(t)), trunk * .5, bark, 4)
    return make


def cypress(m, far=False):
    n = 5 if far else 8
    q = random.Random(2)
    lv = [(0, .5), (1.2, .95), (3.4, 1.05), (5.6, .8), (7.6, .4), (9, .02)] if not far else [(0, .8), (3.2, 1.05), (9, .02)]
    rings = [[(r * q.uniform(.86, 1.12) * cos(i * tau / n), h, r * q.uniform(.86, 1.12) * sin(i * tau / n)) for i in range(n)] for h, r in lv]
    P = [p for r in rings for p in r]
    F = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(lv) - 1) for i in range(n)]
    m.shape(P, F, 'c_cyp', 'c_cypl', lambda p: p[1] / 9, True, (0, 3, 0))


def willow(m, far=False):
    stem(m, [(0, -.6, 0), (.3, 2.6, 0), (-.1, 5.2, 0)], [.62, .42, .26], (lambda j, i: 'bark'), 4 if far else 7)
    blob(m, (0, 6.4, 0), (3.6, 2.0, 3.4), 'c_wild', 'c_wil', 5, 0 if far else 1, .12)
    n = 9 if far else 30
    q = random.Random(3)
    for i in range(n):
        t = i * tau / n
        r = 3.15 + .55 * (i % 2)
        w = (1.35 if far else .52)
        low = q.uniform(.9, 2.2)
        a, s = (sin(t), cos(t)), (cos(t), -sin(t))
        lv = [(6.9, r - .9, 1), (5.4, r + .25, 1), (low, r + .1, .25)] if far else [(7.0, r - .9, .8), (6.1, r + .1, 1), (4.0, r + .35, .9), (low, r + .15, .2)]
        pts = [(a[0] * d + s[0] * w * k * e, h, a[1] * d + s[1] * w * k * e) for h, d, k in lv for e in (-.5, .5)]
        m.shape(pts, [(2*j, 2*j+1, 2*j+3, 2*j+2) for j in range(len(lv) - 1)], 'g_fernd', 'g_fern', lambda p: 1.05 - p[1] / 8, True, (0, 4, 0))


def fruit(m, far=False):
    tree(33, 5.2, 2.5, 'c_dark', 'c_lite', 4, 'barkd', .36)(m, far)
    q = random.Random(9)
    for i in range(7 if far else 22):
        t, y = i * 2.4, q.uniform(-.55, .75)
        r = 2.42 * math.sqrt(1 - y * y * .8)
        blob(m, (r * sin(t), 3.75 + y * 1.75, r * cos(t)), .34 if far else .24, 'g_orange', 'g_orange', i, 0, 0)


# ---- 꽃 정원 ----
def bed(kind):
    """비스듬히 올라가는 꽃밭 12 × 7.5m. 줄마다 꽃 색이 바뀐다."""
    def make(m, far=False):
        lift = lambda v: .5 + (3.75 - v) * .24
        m.quad([(-6, lift(3.75), 3.75), (6, lift(3.75), 3.75), (6, lift(-3.75), -3.75), (-6, lift(-3.75), -3.75)], 'c_mid', (0, 1, 0))
        for a, b, o in (((-6, 3.75), (6, 3.75), (0, 0, 1)), ((-6, -3.75), (-6, 3.75), (-1, 0, 0)), ((6, 3.75), (6, -3.75), (1, 0, 0)), ((6, -3.75), (-6, -3.75), (0, 0, -1))):
            m.quad([(a[0], -.6, a[1]), (b[0], -.6, b[1]), (b[0], lift(b[1]) + .06, b[1]), (a[0], lift(a[1]) + .06, a[1])], 'b_stone', o)
        q = random.Random(kind)
        colors = (('a_petal', 'a_petal', 'white', 'a_petal', 'g_yellow'), ('g_yellow', 'a_petal', 'a_petal', 'white', 'a_petal'), ('white', 'a_petal', 'g_yellow', 'a_petal', 'a_petal'))[kind]
        for j in range(5):
            v = 2.95 - j * 1.45
            c = colors[j]
            d = 'a_petald' if c == 'a_petal' else c
            if far:
                y = lift(v)
                m.quad([(-5.7, y + .1, v + .5), (5.7, y + .1, v + .5), (5.7, y + .62, v - .1), (-5.7, y + .62, v - .1)], c, (0, 1, 1))
                m.quad([(-5.7, y + .62, v - .1), (5.7, y + .62, v - .1), (5.7, y + .2, v - .6), (-5.7, y + .2, v - .6)], d, (0, 1, -1))
                continue
            for i in range(11):
                u, w = -5.35 + i * 1.07 + q.uniform(-.13, .13), v + q.uniform(-.14, .14)
                y, r, n = lift(w), q.uniform(.46, .58), 5
                ph = q.random() * 6
                pts = [(u + r * cos(ph + k * tau / n), y + .16, w + r * sin(ph + k * tau / n)) for k in range(n)] + [(u + r * .55 * cos(ph + .6 + k * tau / n), y + .52, w + r * .55 * sin(ph + .6 + k * tau / n)) for k in range(n)] + [(u, y + .66, w)]
                m.shape(pts, [(k, (k + 1) % n, n + k) for k in range(n)] + [((k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)] + [(n + k, n + (k + 1) % n, 2 * n) for k in range(n)], d, c, lambda p, y=y: (p[1] - y) / .5, False, (u, y, w))
            for i in range(9):
                leaf(m, (-5.2 + i * 1.3, lift(v - .7), v - .72), i * 2.1, .6, .16, 1.1, 1.0, 1, 'g_band', 'g_ban', .1)
    return make


def hedge(m, far=False):
    m.box(0, -.6, 0, 8, 2.9, 1.3, ('c_hedge', 'c_hedgel'), 0 if far else .16)
    if not far:
        for u in (-3.6, 3.6):
            blob(m, (u, 2.75, 0), .72, 'c_hedge', 'c_hedgel', int(u), 1, .05)


def maze(m, far=False):
    """미로 울타리 24 × 16m. 뒤로 갈수록 높아져 도로에서 길 모양이 보인다."""
    H = lambda v: 1.45 + (8 - v) * .115
    W = [(-12, 8, -2, 8), (2, 8, 12, 8), (-12, 8, -12, -8), (12, 8, 12, -8), (-12, -8, 12, -8), (-8.5, 4.6, 4, 4.6), (8, 4.6, 8, -4.6), (-8.5, 4.6, -8.5, -1.2), (-5, 1.2, 4.4, 1.2), (4.4, 1.2, 4.4, -4.6), (-5, 1.2, -5, -4.6), (-8.5, -4.6, 1, -4.6), (-1.4, -1.6, 1.6, -1.6)]
    for a, b, c, d in W:
        h = H((b + d) / 2)
        m.box((a + c) / 2, -.6, (b + d) / 2, abs(c - a) + 1.0, h + .6, abs(d - b) + 1.0, ('c_hedge', 'c_hedgel'), 0 if far else .12)
    if far:
        return
    for u, v in ((-2, 8), (2, 8), (-12, 8), (12, 8), (-12, -8), (12, -8)):
        blob(m, (u, H(v) + .62, v), .78, 'c_hedge', 'c_lite', int(u + v), 1, .05)
    m.tube(0, -3.2, [(0, .5), (3.2, .4), (3.3, .75), (3.6, .75)], 'b_stone', 8)
    blob(m, (0, 4.2, -3.2), .8, 'a_petald', 'a_petal', 3, 1, .1)


def topiary(kind):
    def make(m, far=False):
        n = 6 if far else 10
        m.tube(0, 0, [(-.4, .62), (.7, .78), (.75, .85), (.9, .85)], 'b_terra', n, False)
        if kind == 0:
            for h, r in ((1.75, .95), (3.15, .7), (4.15, .46)):
                blob(m, (0, h, 0), r, 'c_hedge', 'c_hedgel', 1, 0 if far else 1, .03, cut=-1)
        else:
            for h, r in ((.95, 1.05), (2.15, .85), (3.25, .62), (4.2, .4)):
                m.tube(0, 0, [(h, r), (h + 1.25, r * .28)], ('c_hedge', 'c_hedgel'), n)
    return make


def flowerarch(m, far=False):
    """덩굴 아치: 흰 고리 넷에 잎과 꽃이 덮인다. 길이 6m, 폭 4.6m."""
    hoop = lambda v, n: [(2.3 * cos(t) * -1, 2.3 + 2.1 * sin(t), v) for t in (i * pi / n for i in range(n + 1))]
    for v in ((-2.7, 2.7) if far else (-2.7, -.9, .9, 2.7)):
        p = [(-2.3, -.4, v)] + hoop(v, 4 if far else 8) + [(2.3, -.4, v)]
        ring(m, p, .16, 's_white', 3)
    q = random.Random(6)
    for i in range(7 if far else 20):
        t = pi * (i + .5) / (7 if far else 20)
        for v in ((0,) if far else (-1.9, 0, 1.9)):
            c = (-2.45 * cos(t), 2.35 + 2.3 * sin(t), v + q.uniform(-.4, .4))
            if far or (i + int(v)) % 2 == 0:
                blob(m, c, (.75, .6, 2.6) if far else (.52, .42, .85), 'c_mid', 'c_lite', i + int(v * 3), 0, .25, cut=-1)
            if not far:
                bloom(m, (c[0] * 1.12, c[1] + .3 * sin(t), c[2] + .35), .34, (-cos(t), sin(t) + .1, .8), 5, stamen=False)
    for s in (-1, 1):
        blob(m, (s * 2.4, .9, 0), (.6, 1.4, 2.9), 'c_dark', 'c_lite', s + 4, 0 if far else 1, .16)


def gazebo(m, far=False):
    n = 6 if far else 8
    at = lambda i, r: (r * sin((i + .5) * tau / n), r * cos((i + .5) * tau / n))
    m.tube(0, 0, [(-.6, 4.0), (.45, 4.0), (.46, 3.6), (.85, 3.6)], 'b_stone', n, False)
    for i in range(n):
        u, v = at(i, 3.0)
        m.tube(u, v, [(.85, .2), (1.05, .14), (4.0, .13), (4.2, .24)], 'white', 4 if far else 6, False)
        if not far:
            a, b = at(i, 3.0), at(i + 1, 3.0)
            if i != n - 1 and i != 0:
                for h in (1.2, 1.75):
                    m.beam((a[0], h, a[1]), (b[0], h, b[1]), .09, 'white', 3)
                for k in range(1, 5):
                    p = [a[j] + (b[j] - a[j]) * k / 5 for j in (0, 1)]
                    m.beam((p[0], .85, p[1]), (p[0], 1.75, p[1]), .06, 'white', 3)
    m.tube(0, 0, [(4.2, 3.45), (4.5, 3.45)], 'white', n, False)
    m.tube(0, 0, [(4.5, 3.6), (5.2, 3.1), (6.0, 2.2), (6.5, 1.1), (6.7, .5)], lambda j, i: ('g_agave', 'teal')[i % 2], n, False)
    m.tube(0, 0, [(6.7, .5), (7.4, .45), (7.9, .1), (8.7, .03)], 's_white', 5 if far else 8)


def fountain(m, far=False):
    n = 8 if far else 16
    m.tube(0, 0, [(-.8, 6.2), (.95, 6.2), (1.15, 6.5), (1.35, 6.5), (1.35, 5.9)], 'b_stone', n, False, False)
    m.tube(0, 0, [(1.18, 5.95), (1.24, .1)], ('p_water', 'p_waterl'), n, False, False)
    m.tube(0, 0, [(1.0, 1.0), (1.5, 1.1), (1.9, .55), (2.9, .5), (3.1, 2.5), (3.45, 2.75), (3.45, 2.45)], 'b_stone', n, False, False)
    m.tube(0, 0, [(3.36, 2.5), (3.4, .1)], ('p_waterl', 'g_foam'), n, False, False)
    m.tube(0, 0, [(3.3, .4), (4.6, .32), (4.75, 1.25), (5.0, 1.4), (5.0, .1)], 'b_stone', n, False)
    m.tube(0, 0, [(4.9, .34), (6.4, .2), (7.6, .04)], ('g_fall', 'g_foam'), 5)
    k = 6 if far else 12

    def jet(t, r0, h0, r1, h1, up, w):
        P = [(r0 + (r1 - r0) * i / 5, h0 + (h1 - h0) * i / 5 + up * 4 * (i / 5) * (1 - i / 5)) for i in range(6)]
        a, s = (sin(t), cos(t)), (cos(t), -sin(t))
        m.shape([(a[0] * r + s[0] * w * e, h, a[1] * r + s[1] * w * e) for r, h in P for e in (-.5, .5)], [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(5)], 'g_foam', 'g_fall', lambda p: 1.3 - p[1] / 4, True)
    for i in range(k):
        jet(i * tau / k, 1.3, 5.0, 2.2, 3.4, .5, .3)
        jet((i + .5) * tau / k, 2.65, 3.4, 4.3, 1.25, .5, .34)
        if not far:
            jet(i * tau / k, 5.6, 1.25, 3.4, 1.25, 1.6, .16)


def urn(m):
    m.tube(0, 0, [(-.4, .5), (.35, .5), (.45, .26), (.8, .24), (1.0, .62), (1.55, .78), (1.62, .7)], 'b_stone', 9)
    for i in range(7):
        t = i * tau / 7
        blob(m, (.42 * sin(t), 1.85 + .1 * (i % 2), .42 * cos(t)), .32, 'a_petald', 'a_petal', i, 0, .1)
    blob(m, (0, 2.1, 0), .42, 'c_mid', 'c_lite', 3, 0, .1)


# ---- 연못 정원 ----
def pond(kind):
    """수련 연못 34 × 22m. 수면은 도로 쪽이 조금 낮아 낮은 눈높이에서도 보인다."""
    def make(m, far=False):
        q = random.Random(40 + kind)
        N = 14 if far else 24
        A, B = 17, 11
        edge = [(A * cos(t) * (1 + .1 * sin(3 * t + kind)), B * sin(t) * (1 + .08 * cos(2 * t + kind))) for t in (i * tau / N for i in range(N))]
        y = lambda v: .62 + (B - v) * .075
        pts = [(u * .55, y(v * .55), v * .55) for u, v in edge] + [(u, y(v), v) for u, v in edge]
        m.shape(pts, [tuple(range(N))] + [(i, (i + 1) % N, N + (i + 1) % N, N + i) for i in range(N)], 'p_water', 'p_waterl', lambda p: math.hypot(p[0] / A, p[2] / B) * 1.5 - .6, False, 'up')
        out = [(u * 1.12, -.6, v * 1.14) for u, v in edge]
        top = [(u * 1.045, y(v) + .12, v * 1.05) for u, v in edge]
        m.shape(pts[N:] + top + out, [(i, (i + 1) % N, N + (i + 1) % N, N + i) for i in range(N)] + [(N + i, N + (i + 1) % N, 2 * N + (i + 1) % N, 2 * N + i) for i in range(N)], 'c_wild', 'c_wil', lambda p: p[1], False, 'up')
        for i, (u, v) in enumerate(edge):
            if i % (3 if far else 2) == kind % 2 or (v > 5 and not far):
                r = q.uniform(.55, 1.0)
                rock(m, (u * 1.03, y(v) + .02, v * 1.04), (r * 1.3, r * .75, r), i + 90 * kind, 0)
        for i in range(12 if far else 34):
            t, r = i * 2.4, math.sqrt((i + 1) / (13 if far else 35)) * .86
            u, v = A * r * cos(t), B * r * sin(t)
            disc(m, (u, y(v), v), (1.5 if far else q.uniform(.75, 1.25)), i, -.075, 6 if far else 8)
            if i % 3 == 0:
                h = 0 if i % 2 else .55
                bloom(m, (u + .3, y(v) + .12 + h, v), .75 if far else .62, (0, 1, .35), 5 if far else 7, cup=.75, layers=1 if far else 2, stamen=not far)
        for i in range(0 if far else 5):
            reeds(m, (edge[(i * 5 + kind) % N][0] * .95, y(edge[(i * 5 + kind) % N][1]), edge[(i * 5 + kind) % N][1] * .95), i)
    return make


def reeds(m, c=(0, 0, 0), seed=0):
    q = random.Random(seed)
    for i in range(9):
        leaf(m, (c[0] + q.uniform(-.5, .5), c[1] - .2, c[2] + q.uniform(-.4, .4)), q.uniform(0, tau), q.uniform(1.7, 2.6), .1, 1.45, .7, 2, 'g_reed', 'g_reedl', 0)
    for i in range(3):
        u, v = c[0] + q.uniform(-.4, .4), c[2] + q.uniform(-.3, .3)
        m.beam((u, c[1], v), (u, c[1] + 2.0, v), .05, 'g_reed', 3)
        m.tube(u, v, [(c[1] + 1.9, .09), (c[1] + 2.4, .09)], 'woodd', 5)


def lotus(m, far=False):
    """키 큰 연잎과 연꽃 무리."""
    q = random.Random(15)
    for i in range(5 if far else 11):
        t = i * 2.4
        r = .35 * math.sqrt(i) * 1.1
        h = q.uniform(1.0, 2.1)
        u, v = r * sin(t) * 1.5, r * cos(t)
        if not far:
            m.beam((u * .6, -.2, v * .6), (u, h, v), .07, 'g_reed', 3)
        n = 6 if far else 8
        R = q.uniform(.65, .95) * (1.3 if far else 1)
        pts = [(u, h - .16, v)] + [(u + R * cos(k * tau / n), h + .12 * (1 + (k % 2)) - .1, v + R * sin(k * tau / n)) for k in range(n)]
        m.shape(pts, [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)], 'g_pad', 'g_padl', lambda p, u=u, v=v, R=R: math.hypot(p[0] - u, p[2] - v) / R, False, 'up')
    for i in range(3 if far else 5):
        t = i * 2.4 + 1
        u, v, h = .9 * sin(t) * (i > 0) * 1.4, .8 * cos(t) * (i > 0), 2.1 + .3 * (i % 2)
        if not far:
            m.beam((u * .6, 0, v * .6), (u, h, v), .06, 'g_reed', 3)
        bloom(m, (u, h, v), .52, (0, 1, .5), 5 if far else 7, cup=.8, layers=1 if far else 2, stamen=not far)


def bridge(m, far=False):
    """나무 아치 다리 16m."""
    n = 6 if far else 14
    P = [(-8 + 16 * i / n, .75 + 2.1 * sin(pi * i / n)) for i in range(n + 1)]
    for (a, h), (b, k) in zip(P, P[1:]):
        for v, o in ((1.3, 1), (-1.3, -1)):
            m.quad([(a, h - .4, v), (b, k - .4, v), (b, k, v), (a, h, v)], 'woodd', (0, 0, o))
        m.quad([(a, h, -1.35), (b, k, -1.35), (b, k, 1.35), (a, h, 1.35)], ('wood', 'woodl')[P.index((a, h)) % 2], (0, 1, 0))
        m.quad([(a, h - .4, -1.3), (b, k - .4, -1.3), (b, k - .4, 1.3), (a, h - .4, 1.3)], 'woodd', (0, -1, 0))
        for v in (-1.3, 1.3):
            for r in ((1.05,) if far else (.55, 1.05)):
                m.beam((a, h + r, v), (b, k + r, v), .14 if r > 1 else .08, 'red', 4 if r > 1 else 3)
    for i in range(0, n + 1, 1 if not far else 3):
        a, h = P[i]
        for v in (-1.3, 1.3):
            m.box(a, h - .2, v, .16, 1.42, .16, 'red')
    for u in (-8, -3.2, 3.2, 8):
        for v in (-1.1, 1.1):
            m.box(u, -1, v, .35, 1.9 if abs(u) > 5 else 3.0, .35, 'woodd')


def deck(m, far=False):
    """물가 나무 전망 마루와 정자 지붕."""
    m.box(0, -.8, 0, 9, 1.75, 5.5, 'wood', bottom=False)
    if not far:
        for i in range(12):
            m.box(-4.12 + i * .75, .95, 0, .62, .05, 5.5, ('wood', 'woodl')[i % 2])
    for u in (-4.2, 0, 4.2):
        for v in (-2.5, 2.5):
            m.box(u, .95, v, .22, 3.1 if u else 1.1, .22, 'woodd')
    for h in (1.5, 2.0):
        m.beam((-4.2, h, 2.5), (4.2, h, 2.5), .1, 'woodd', 4)
    for s in (-1, 1):
        m.quad([(-5.2, 3.85, s * 3.4), (5.2, 3.85, s * 3.4), (3.4, 5.7, 0), (-3.4, 5.7, 0)], 'g_agave', (0, 1, s))
        m.quad([(-5.2, 3.85, s * 3.4), (5.2, 3.85, s * 3.4), (5.2, 3.65, s * 3.4), (-5.2, 3.65, s * 3.4)], 'woodd', (0, 0, s))
        m.shape([(s * 5.2, 3.85, -3.4), (s * 5.2, 3.85, 3.4), (s * 3.4, 5.7, 0)], [(0, 1, 2)], 'g_agave', smooth=False)


# ---- 사막 온실과 숲 ----
def ribbed(m, path, R, n=8, lo='g_cac', hi='g_cacl'):
    P = [Vector(p) for p in path]
    rings = []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        x = d.cross(Vector((0, 0, 1))).normalized()
        y = d.cross(x)
        rings.append([tuple(p + (x * cos(k * pi / n) + y * sin(k * pi / n)) * R[i] * (1 if k % 2 == 0 else .74)) for k in range(2 * n)])
    N = 2 * n
    pts = [q for r in rings for q in r]
    F = [(j * N + i, j * N + (i + 1) % N, (j + 1) * N + (i + 1) % N, (j + 1) * N + i) for j in range(len(P) - 1) for i in range(N)]
    on = lambda p: min(1, max(0, min(abs((Vector(p) - c).length - r) for c, r in zip(P, R)) < R[len(R) // 2] * .12))
    m.shape(pts, F, lo, hi, on, True)


def saguaro(seed, H):
    def make(m, far=False):
        n = 3 if far else 5
        ribbed(m, [(0, -.4, 0), (0, H * .5, 0), (0, H * .88, 0), (0, H, 0), (0, H + .22, 0)], [.42, .5, .46, .3, .02], n)
        for s, h, k in (((1, .42, .82), (-1, .55, .9)) if seed % 2 else ((-1, .36, .7), (1, .6, .95))):
            p = [(s * .3, H * h, 0), (s * 1.0, H * h, 0), (s * 1.35, H * h + .45, 0), (s * 1.38, H * k, 0), (s * 1.38, H * k + .3, 0)]
            ribbed(m, p, [.28, .3, .31, .28, .02], n)
        if not far:
            for u, h in ((0, H + .2), (1.38 if seed % 2 else -1.38, H * (.82 if seed % 2 else .7) + .3)):
                bloom(m, (u, h, .1), .34, (0, 1, .4), 5)
    return make


def barrels(m, far=False):
    for i, (u, v, r) in enumerate(((0, 0, .85), (1.35, .35, .6), (-1.2, .45, .62), (.5, 1.05, .45), (-.45, 1.1, .4))[:3 if far else 5]):
        ribbed(m, [(u, -.2, v), (u, r * .5, v), (u, r * 1.15, v), (u, r * 1.55, v), (u, r * 1.6, v)], [r * .8, r, r * .85, r * .35, .02], 3 if far else 6)
        if not far:
            bloom(m, (u, r * 1.58, v), r * .42, (0, 1, .3), 6)


def agave(m, far=False):
    for i in range(7 if far else 16):
        t = i * 2.4
        k = 1 - i / 26
        leaf(m, (0, .05, 0), t, 1.9 * k, .24, .35 + .06 * i, .25, 1 if far else 2, 'g_agave', 'g_agavel', -.5, tip=.03)


def prickly(m, far=False):
    q = random.Random(3)
    pads = [(0, .7, 0, .75), (-.7, 1.6, .05, .6), (.75, 1.7, -.05, .62), (.1, 2.0, .1, .55), (-1.0, 2.6, 0, .45), (1.1, 2.7, .1, .45), (.35, 2.95, 0, .42)]
    for i, (u, h, v, r) in enumerate(pads[:4 if far else 7]):
        a = q.uniform(-.4, .4)
        n = 6 if far else 9
        f = [(u + r * .8 * cos(k * tau / n) * cos(a), h + r * sin(k * tau / n), v + r * .8 * cos(k * tau / n) * sin(a)) for k in range(n)]
        for s in (-1, 1):
            m.shape([(u - s * .13 * sin(a), h, v + s * .13 * cos(a))] + f, [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)], 'g_cacl', 'g_cac', lambda p, u=u, h=h, r=r: 1.1 - math.hypot(p[0] - u, p[1] - h) / r, True)
        if not far and i > 2:
            for k in (1, 2, 3):
                p = f[k]
                blob(m, (p[0], p[1] + .08, p[2]), .13, 'a_petald', 'a_petal', k, 0, 0)


def mesa(m, far=False):
    """붉은 바위 언덕과 자연 바위 아치. 사막 구간의 대표물."""
    q = random.Random(31)

    def layers(cx, cz, w, d, H, n, seed):
        r = random.Random(seed)
        base = [(1 + r.uniform(-.14, .14)) for _ in range(n)]
        lv = [(-.8, 1.12), (H * .22, 1.0), (H * .26, .93), (H * .52, .88), (H * .56, .8), (H * .84, .76), (H * .88, .68), (H, .6)]
        lv = lv if not far else [(-.8, 1.12), (H * .5, .9), (H, .62)]
        rings = [[(cx + w * k * base[i] * cos(i * tau / n), h, cz + d * k * base[(i + 1) % n] * sin(i * tau / n)) for i in range(n)] for h, k in lv]
        m.loft(rings, (lambda j, i: ('b_red', 'b_redl')[j % 2]), False, caps=(False, 'b_redl'))
    layers(-8.5, -1, 5, 3.6, 7.5, 7 if far else 10, 1)
    layers(8.0, -1.5, 4.2, 3.4, 9.5, 7 if far else 10, 2)
    layers(13.5, 1.5, 2.6, 2.2, 4.2, 6 if far else 8, 4)
    n = 5 if far else 11                                       # 아치
    path = [(-7.5 + 14.5 * i / n, 5.6 + 5.0 * sin(pi * i / n) ** .8, -1.2) for i in range(n + 1)]
    k = 5 if far else 8
    rings = []
    for i, p in enumerate(path):
        a = Vector(path[min(i + 1, n)]) - Vector(path[max(i - 1, 0)])
        a.normalize()
        y = Vector((-a.y, a.x, 0))
        r = 1.5 - .5 * sin(pi * i / n)
        rings.append([tuple(Vector(p) + y * cos(j * tau / k) * r * q.uniform(.85, 1.15) + Vector((0, 0, 1)) * sin(j * tau / k) * r * q.uniform(.9, 1.2)) for j in range(k)])
    m.loft(rings, (lambda j, i: ('b_red', 'b_redl')[(i // 2) % 2]), False)


def geodome(R):
    """작은 돔: 흰 뼈대에 유리는 절반만. 안쪽 식물이 보인다."""
    def make(m, far=False):
        P, F = ICO[1]
        F = [f for f in F if min(P[i].y for i in f) > -.25]
        at = lambda i: (P[i].x * R, max(0, P[i].y) * R * .95 + 1.0, P[i].z * R)
        edges = {tuple(sorted((f[i], f[(i + 1) % 3]))) for f in F for i in range(3)}
        for a, b in edges:
            m.beam(at(a), at(b), .22 if far else .19, 's_white', 3 if not far else 3)
        for k, f in enumerate(F):
            c = sum((P[i] for i in f), Vector()) / 3
            if c.y > .72 or (k * 7 + int(R)) % 5 < 2:
                m.shape([tuple(Vector(at(i)) * .995) for i in f], [(0, 1, 2)], 'p_mint', 'p_pale', lambda p: p[1] / R, False)
        m.tube(0, 0, [(-.8, R * 1.05), (1.0, R * 1.05), (1.05, R * .96)], 'b_stone', 8 if far else 14, False, False)
        if far:
            blob(m, (0, R * .35, 0), (R * .6, R * .35, R * .6), 'c_dark', 'c_lite', 1, 0)
            return
        for i in range(5):
            t = i * tau / 5
            saguaro(i, 2.2 + .5 * (i % 3))(Shift(m, R * .5 * sin(t), .9, R * .5 * cos(t)), True)
        banana(Shift(m, 0, 1.0, 0, R / 5), True)
    return make


class Shift:
    """모델 안에 다른 모델을 옮겨 넣는다."""
    def __init__(self, m, u=0., h=0., v=0., k=1., turn=0.):
        self.m, self.o, self.k, self.c, self.s = m, (u, h, v), k, cos(turn), sin(turn)

    def p(self, q):
        x, z = q[0] * self.k, q[2] * self.k
        return (self.o[0] + x * self.c + z * self.s, self.o[1] + q[1] * self.k, self.o[2] - x * self.s + z * self.c)

    def back(self, q):
        x, z = (q[0] - self.o[0]) / self.k, (q[2] - self.o[2]) / self.k
        return (x * self.c - z * self.s, (q[1] - self.o[1]) / self.k, x * self.s + z * self.c)

    def shape(self, P, F, lo, hi=None, t=None, smooth=True, out=None):
        return self.m.shape([self.p(q) for q in P], F, lo, hi, t and (lambda q: t(self.back(q))), smooth, out if out in (None, 'up') else self.p(out))

    def loft(self, rings, *a, **k):
        return self.m.loft([[self.p(q) for q in r] for r in rings], *a, **k)

    def beam(self, a, b, t, *r):
        return self.m.beam(self.p(a), self.p(b), t * self.k, *r)

    def tube(self, u, v, levels, color, n=16, smooth=True, top=True, phase=0.):
        rings = [[(u + r * sin((i + phase) * tau / n), h, v + r * cos((i + phase) * tau / n)) for i in range(n)] for h, r in levels]
        return self.loft(rings, color, smooth, caps=(False, top))


def walkway(m, far=False):
    """나무 위 산책로 한 칸(12m). 바닥 높이 6m."""
    y = 6.0
    m.box(0, y, 0, 12, .3, 2.2, 'wood', bottom=True)
    for v in (-1.05, 1.05):
        m.beam((-6, y + 1.35, v), (6, y + 1.35, v), .12, 'woodl', 4)
        if not far:
            m.beam((-6, y + .85, v), (6, y + .85, v), .06, 'cream', 3)
        for i in range(3 if far else 7):
            u = -6 + 12 * i / (3 if far else 7) + .3
            m.box(u, y + .3, v, .13, 1.1, .13, 'woodd')
    for s in (-1, 1):
        m.beam((0, 0, s * 1.5), (0, y, s * .8), .42, 'bark', 4 if far else 6)
        if not far:
            m.beam((0, y - 2.6, s * 1.15), (3, y, s * .9), .2, 'bark', 4)
            m.beam((0, y - 2.6, s * 1.15), (-3, y, s * .9), .2, 'bark', 4)


def treehouse(m, far=False):
    """산책로 쉼터: 큰 나무를 감싼 둥근 마루와 지붕, 나선 계단."""
    n = 6 if far else 10
    tree(51, 17, 5.2, 'c_dark', 'c_lite', 6, 'bark', 1.5)(m, far)
    m.tube(0, 0, [(5.95, 1.0), (6.0, 3.6), (6.3, 3.6)], 'wood', n, False)
    for i in range(n):
        a, b = [(3.45 * sin((i + k) * tau / n), 3.45 * cos((i + k) * tau / n)) for k in (0, 1)]
        m.beam((a[0], 7.5, a[1]), (b[0], 7.5, b[1]), .13, 'woodl', 3)
        m.beam((a[0], 6.2, a[1]), (a[0], 9.0 if i % 2 == 0 else 7.5, a[1]), .15, 'woodd', 4)
        m.beam((a[0] * .9, 6.0, a[1] * .9), (a[0] * .2, 3.4, a[1] * .2), .2, 'bark', 3)
    m.tube(0, 0, [(9.0, 4.1), (10.6, 1.0)], lambda j, i: ('g_reedl', 'yellow')[i % 2], n, False, False)
    for i in range(0 if far else 16):
        t = i * .42 + 2
        m.box(2.0 * sin(t), .37 * i, 2.0 * cos(t), 1.5, .14, .5, ('wood', 'woodl')[i % 2], turn=t + pi / 2 * 0, bottom=True)


# ---- 건물 ----
def glaze(m, P, na, nb, t=.12, seed=0, frame='s_white', far=False, sides=3, open_=0.):
    """곡면 유리벽. P(a 0~1, b 0~1) → 점. 창마다 하늘빛·안쪽 식물빛을 섞어 속이 비쳐 보이게 한다."""
    q = random.Random(seed)
    for i in range(na):
        for j in range(nb):
            b = (j + .5) / nb
            k = q.random()
            c = ('p_leaf' if k < .45 else 'p_deep' if k < .6 else 'p_mint') if b < .34 else ('p_mint' if k < .3 else 'p_leaf' if k < .38 else 'p_sky') if b < .7 else ('p_sky' if k < .6 else 'p_pale')
            if q.random() < open_:
                continue
            m.shape([P(i / na, j / nb), P((i + 1) / na, j / nb), P((i + 1) / na, (j + 1) / nb), P(i / na, (j + 1) / nb)], [(0, 1, 2, 3)], c, smooth=False)
    for i in range(0, na + 1):
        for j in range(nb):
            m.beam(P(i / na, j / nb), P(i / na, (j + 1) / nb), t * (1.5 if i in (0, na) else 1), frame, sides)
    for j in range(1 if far else 0, nb + 1, 1 if not far else max(1, nb // 2)):
        n = na if not far else 1
        for i in range(n):
            m.beam(P(i / n, j / nb), P((i + 1) / n, j / nb), t, frame, sides)


def vault(cu, w, d, base, wall, rise):
    """반원통 지붕 온실의 단면을 따라가는 면(앞 벽 → 지붕 → 뒤 벽)."""
    L = wall * 2 + pi * (d + rise * 2) / 4

    def P(a, b):
        u, s = cu - w/2 + w * a, b * L
        if s < wall:
            return (u, base + s, d/2)
        if s > L - wall:
            return (u, base + L - s, -d/2)
        t = (s - wall) / (L - 2 * wall) * pi
        return (u, base + wall + rise * sin(t), d/2 * cos(t))
    return P


def endwall(m, u, d, base, wall, rise, n, seed, out):
    pts = [(u, base, d/2), (u, base + wall, d/2)] + [(u, base + wall + rise * sin(i * pi / n), d/2 * cos(i * pi / n)) for i in range(1, n)] + [(u, base + wall, -d/2), (u, base, -d/2)]
    m.shape(pts, [tuple(range(len(pts)))], 'p_leaf', 'p_sky', lambda p: (p[1] - base) / (wall + rise), False)
    for i in range(1, n):
        p = pts[1 + i]
        m.beam((u + out * .05, base, p[2]), (u + out * .05, p[1], p[2]), .13, 's_white', 3)
    m.beam((u + out * .05, base + wall, -d/2), (u + out * .05, base + wall, d/2), .16, 's_white', 3)


def palmhouse(m, far=False):
    """입구 유리 건물 44m: 가운데 높은 돔 방과 양쪽 둥근 지붕 날개."""
    m.box(0, -1.2, 0, 45, 2.3, 12.6, 'b_stone')
    m.box(0, -1.2, 1.2, 17, 2.6, 15, 'b_stone')
    for s in (-1, 1):
        glaze(m, vault(s * 14.7, 14.4, 11, 1.1, 3.4, 4.2), 3 if far else 8, 4 if far else 9, .2 if far else .15, s + 3, far=far)
        endwall(m, s * 21.9, 11, 1.1, 3.4, 4.2, 4 if far else 6, 1, s)
    glaze(m, vault(0, 15, 13.4, 1.4, 6.6, 5.4), 4 if far else 9, 5 if far else 11, .24 if far else .18, 9, far=far)
    for s in (-1, 1):
        endwall(m, s * 7.5, 13.4, 1.4, 6.6, 5.4, 4 if far else 6, 2, s)
    m.tube(0, 0, [(12.9, 2.9), (14.4, 2.9), (14.6, 3.1)], 's_white', 8 if far else 12, False, False)
    m.tube(0, 0, [(14.6, 3.0), (15.9, 2.6), (16.9, 1.6), (17.4, .4)], lambda j, i: ('p_sky', 'p_pale', 'p_mint')[(i + j) % 3], 8 if far else 12, False)
    m.tube(0, 0, [(17.4, .35), (18.4, .3), (20.2, .03)], 's_white', 6)
    # 문: 흰 틀과 삼각 박공, 계단
    m.box(0, 1.4, 7.0, 6.4, 5.0, 1.2, 'white')
    m.box(0, 1.4, 7.65, 3.4, 3.9, .1, 'p_pane')
    m.shape([(-3.7, 6.4, 7.8), (3.7, 6.4, 7.8), (0, 8.4, 7.8), (-3.7, 6.4, 6.4), (3.7, 6.4, 6.4), (0, 8.4, 6.4)], [(0, 1, 2), (0, 2, 5, 3), (1, 4, 5, 2), (0, 3, 4, 1)], 'white', smooth=False)
    if not far:
        for i in range(4):
            m.box(0, -.6, 8.6 + .45 * i, 7 + .6 * i, 1.75 - .42 * i, .9, 'b_stone')
        for u in (-2.6, -.0, 2.6):
            m.box(u, 1.4, 7.75, .2, 3.9, .14, 's_white')
        for s in (-1, 1):
            urn(Shift(m, s * 5.4, 1.2, 8.2, 1.3))


def orangery(m, far=False):
    """돌기둥과 큰 아치창이 이어진 온실 별관 26m."""
    m.box(0, -1.2, 0, 26, 8.0, 8.5, 'cream')
    m.box(0, 6.8, 0, 27, .55, 9.4, 'white')
    n = 5
    for i in range(n):
        u = -10.4 + 5.2 * i
        k = 3 if far else 7
        w, h0, h1 = 1.75, .9, 4.0
        arc = [(u + w * cos(j * pi / k), h1 + w * sin(j * pi / k), 4.32) for j in range(k + 1)]
        m.shape([(u - w, h0, 4.32), (u + w, h0, 4.32)] + arc, [tuple(range(k + 3))], 'p_leaf', 'p_sky', lambda p: (p[1] - 1) / 4, False)
        if not far:
            ring(m, [(u + w, h0, 4.35)] + [(x, y, 4.35) for x, y, _ in arc] + [(u - w, h0, 4.35)], .2, 's_white')
            for x in (-.6, .6):
                m.beam((u + x, h0, 4.36), (u + x, h1 + 1.6, 4.36), .1, 's_white', 3)
            for y in (2.0, 3.1, 4.0):
                m.beam((u - w, y, 4.36), (u + w, y, 4.36), .1, 's_white', 3)
    for i in range(n + 1):
        u = -13 + 5.2 * i
        m.box(u * .985, -1.2, 4.35, .8, 8.0, .4, 'white')
    glaze(m, vault(0, 24, 7, 7.3, .5, 2.6), 4 if far else 10, 3 if far else 5, .2 if far else .14, 5, far=far)
    for s in (-1, 1):
        endwall(m, s * 12, 7, 7.3, .5, 2.6, 4, 2, s)


def pit(m, far=False):
    """피트 건물 24m: 흰 골조, 차고, 유리 2층, 옥상 정원."""
    m.box(0, -1.2, 0, 24, 5.6, 10, 'white')
    for i in range(4):
        u = -9 + 6 * i
        m.box(u, .1, 5.02, 4.9, 3.5, .1, 'black')
        m.box(u, 3.6, 5.08, 5.2, .55, .22, ('teal', 'coral', 'yellow', 'green')[i])
        if not far:
            m.box(u, .1, 4.9, 1.7, 1.0, .5, ('red', 'blue', 'orange', 'teal')[i])
            m.box(u - 1.6, .1, 4.95, .7, 1.7, .4, 'slate')
            person(m, u + 1.6, .1, 5.5, SHIRTS[i])
    P = lambda a, b: (-11.6 + 23.2 * a, 4.5 + 3.6 * b, 4.4 + .9 * b)
    glaze(m, P, 5 if far else 12, 1 if far else 2, .22 if far else .16, 7, far=far)
    m.box(0, 4.4, -.4, 23.4, 3.7, 9.2, 'p_mint')
    m.box(0, 8.1, .3, 25, .4, 11.4, 's_white')
    for i in range(5 if far else 9):
        blob(m, (-10.8 + (5.4 if far else 2.7) * i, 8.7, 4.4), (1.9 if far else 1.35, .75, 1.0), 'c_mid', 'c_lite', i, 0, .2)
    if not far:
        for i in range(8):
            blob(m, (-9.5 + 2.7 * i, 9.0, 4.9), .42, 'a_petald', 'a_petal', i, 0, .1)
        for u in (-7, 1, 8):
            tree(int(u) + 20, 4.4, 1.7, 'c_mid', 'c_lime', 3, 'bark', .3)(Shift(m, u, 8.4, -1.5))


def stand(m, far=False):
    """관중석 22m: 계단 자리, 관중, 흰 활 지붕."""
    rows = 5
    m.box(0, -1.2, 4.2, 22, 2.5, .5, 'white')
    for r in range(rows):
        m.box(0, -1.2, 3.4 - 1.3 * r, 22, 2.2 + .72 * r, 1.3, ('white', 'cream')[r % 2])
        if far:
            m.quad([(-10.6, 1.0 + .72 * r, 3.3 - 1.3 * r), (10.6, 1.0 + .72 * r, 3.3 - 1.3 * r), (10.6, 1.85 + .72 * r, 3.2 - 1.3 * r), (-10.6, 1.85 + .72 * r, 3.2 - 1.3 * r)], ('coral', 'teal', 'cream', 'blue', 'yellow')[r], (0, 0, 1))
    if not far:
        q = random.Random(17)
        for r in range(rows):
            for i in range(17):
                if q.random() < .74:
                    person(m, -10 + 1.25 * i + q.uniform(-.2, .2), 1.0 + .72 * r - .1, 3.3 - 1.3 * r, SHIRTS[q.randrange(8)])
    n = 3 if far else 6
    arc = lambda u: [(u, 5.6 + 3.0 * sin(.25 + 1.5 * t / 5), -4.2 + 9.4 * t / 5) for t in range(6)]
    P = lambda a, b: arc(-11.5 + 23 * a)[round(b * 5)]
    for i in range(n):
        for t in range(5):
            c = ('white', 'p_sky')[(i + t) % 2 if not far else t % 2]
            m.quad([P(i / n, t / 5), P((i + 1) / n, t / 5), P((i + 1) / n, (t + 1) / 5), P(i / n, (t + 1) / 5)], c, (0, 1, .3))
    for i in range(n + 1):
        u = -11.5 + 23 * i / n
        ring(m, [(p[0], p[1] - .12, p[2]) for p in arc(u)], .26, 's_white')
        m.beam((u * .98, -1, -4.0), (u, 6.4, -4.2), .34, 's_white', 4)
        if not far:
            m.beam((u * .98, 2.8, -4.0), (u, 8.3, -.4), .2, 's_white', 3)


def gallery(m, far=False):
    """낮은 유리 회랑 한 칸 12m: 흰 기둥, 둥근 유리 지붕, 안쪽 화분."""
    m.box(0, -1.0, 0, 12, 1.75, 5.6, 'b_stone')
    arch = lambda u, n: [(u, .75, 2.4), (u, 3.3, 2.4)] + [(u, 3.3 + 1.7 * sin(i * pi / n), 2.4 * cos(i * pi / n)) for i in range(1, n)] + [(u, 3.3, -2.4), (u, .75, -2.4)]
    k = 2 if far else 4
    n = 4 if far else 6
    for i in range(k + 1):
        ring(m, arch(-6 + 12 * i / k, n), .3 if i in (0, k) else .2, 's_white', 3)
    A = [arch(-6 + 12 * i / k, n) for i in range(k + 1)]
    q = random.Random(2)
    for i in range(k):
        for j in range(1, len(A[0]) - 2):
            c = 'p_pale' if q.random() < .4 else 'p_sky' if q.random() < .7 else 'p_mint'
            m.shape([A[i][j], A[i + 1][j], A[i + 1][j + 1], A[i][j + 1]], [(0, 1, 2, 3)], c, smooth=False)
        m.quad([(A[i][0][0], .75, -2.4), (A[i + 1][0][0], .75, -2.4), (A[i + 1][0][0], 3.3, -2.4), (A[i][0][0], 3.3, -2.4)], ('p_leaf', 'p_mint'), (0, 0, 1))
    for h, v in ((3.3, 2.4), (5.0, 0), (1.55, 2.4)):
        m.beam((-6, h, v), (6, h, v), .18 if h > 2 else .1, 's_white', 3)
    for i in range(2 if far else 4):
        u = -4.5 + (6 if far else 3) * i + (1.5 if far else 0)
        m.tube(u, .7, [(.75, .34), (1.35, .5)], 'b_terra', 5 if far else 8, False)
        blob(m, (u, 2.0, .7), .75, 'c_mid', 'c_lite', i, 0, .15)
        if not far:
            for j in range(4):
                blob(m, (u + .55 * sin(j * 1.6), 2.1 + .3 * (j % 2), .7 + .6 * cos(j * 1.6)), .18, 'a_petald', 'a_petal', j, 0, 0)


def rotunda(m, far=False):
    """회랑 모퉁이의 둥근 유리 정자."""
    n = 8 if far else 12
    m.tube(0, 0, [(-1, 5.2), (.75, 5.2)], 'b_stone', n, False)
    r = lambda a, b: ((4.4 * (1 if b < .5 else cos((b - .5) * pi * .93)) * sin(a * tau)), .75 + (b * 2 * 4.4 if b < .5 else 4.4 + 3.4 * sin((b - .5) * pi * .93)), 4.4 * (1 if b < .5 else cos((b - .5) * pi * .93)) * cos(a * tau))
    glaze(m, r, n, 4 if far else 6, .24 if far else .18, 11, far=False, open_=.0)
    m.tube(0, 0, [(8.4, .5), (9.3, .4), (10.8, .03)], 's_white', 6)


def cafe(m, far=False):
    """카페 12m: 유리 앞면, 줄무늬 차양, 화분."""
    m.box(0, -1, -1.5, 12, 5.0, 6, 'cream')
    m.box(0, 4.0, -1.5, 12.8, .5, 6.8, 'white')
    m.box(0, .5, 1.55, 10.6, 2.6, .1, ('p_leaf', 'p_sky'))
    for i in range(0 if far else 6):
        m.box(-5.3 + 2.12 * i, .5, 1.6, .16, 2.6, .16, 's_white')
    k = 4 if far else 12
    for i in range(k):
        a, b = -6 + 12 * i / k, -6 + 12 * (i + 1) / k
        c = 'white' if i % 2 else 'a_petal'
        m.quad([(a, 3.7, 1.5), (b, 3.7, 1.5), (b, 2.9, 3.6), (a, 2.9, 3.6)], c, (0, 1, .5))
        m.quad([(a, 2.9, 3.6), (b, 2.9, 3.6), (b, 2.55, 3.65), (a, 2.55, 3.65)], c, (0, 0, 1))
    m.box(0, 4.5, 1.2, 5.6, 1.25, .25, 'teal')
    if not far:
        m.box(-1.6, 4.85, 1.35, .9, .55, .06, 'g_yellow')
        m.box(.6, 4.85, 1.35, 2.6, .5, .06, 'white')
        for i in range(5):
            blob(m, (-5 + 2.5 * i, 4.9, -3.8 + .4 * i), (.9, .6, .8), 'c_mid', 'c_lite', i, 0, .2)


def terrace(m, far=False):
    """나무 마루 위 파라솔 세 개와 탁자."""
    m.box(0, -1, 0, 12, 1.55, 5.4, 'woodl')
    for i in range(3):
        u, v = -4 + 4 * i, .3 * (-1) ** i
        n = 6 if far else 8
        m.tube(u, v, [(3.0, 1.75), (3.9, .1)], (lambda j, i: ('a_petal', 'white')[i % 2]), n, False, False)
        m.beam((u, .55, v), (u, 4.1, v), .1, 'white', 3)
        if far:
            continue
        m.tube(u, v, [(1.28, .7), (1.36, .7)], 'white', 8, False)
        for k in range(3):
            t = k * 2.1 + i
            m.box(u + 1.15 * sin(t), .55, v + 1.15 * cos(t), .5, .5, .5, 'teal')
            if (i + k) % 3:
                person(m, u + 1.15 * sin(t), .95, v + 1.15 * cos(t), SHIRTS[(i * 3 + k) % 8])


def marshal(m, far=False):
    m.box(0, -1, 0, 3, 2.2, 2.4, 'white')
    m.box(0, 1.2, 0, 2.8, 1.1, 2.2, 'p_mint')
    for u in (-1.35, 1.35):
        m.box(u, 1.2, 1.1, .16, 1.2, .16, 's_white')
    m.box(0, 2.35, 0, 3.6, .22, 3.0, 'orange')
    if not far:
        person(m, 2.1, .5, .3, 'orange')


# ---- 작은 장식 ----
def lamp(m):
    m.tube(0, 0, [(-.5, .2), (.5, .16), (.6, .08), (4.2, .06)], 'iron', 6, False)
    m.beam((-.55, 4.0, 0), (.55, 4.0, 0), .07, 'iron', 3)
    for u in (-.55, .55):
        blob(m, (u, 4.3, 0), .27, 'g_lamp', 'g_lamp', 1, 1, 0, cut=-1)
    blob(m, (0, 4.75, 0), .27, 'g_lamp', 'g_lamp', 1, 1, 0, cut=-1)
    m.beam((0, 4.1, 0), (0, 4.6, 0), .07, 'iron', 3)


def walkers(seed):
    def make(m):
        q = random.Random(seed)
        for i in range(4):
            u, v = -1.6 + 1.05 * i, q.uniform(-.4, .4)
            m.tube(u, v, [(.3, .13), (1.05, .2)], ('blue', 'cream', 'slate', 'black')[(i + seed) % 4], 5, False)
            person(m, u, 1.0, v, SHIRTS[(i * 3 + seed) % 8])
            if (i + seed) % 3 == 0:
                m.tube(u, v, [(2.3, .75), (2.72, .05)], 'a_petal', 7, False, False)
                m.beam((u, 1.6, v), (u, 2.7, v), .05, 'white', 3)
    return make


def bench(m):
    for h, v, k in ((.95, 0, .5), (1.45, -.28, .1)):
        m.box(0, h, v, 2.4, .12 if h < 1 else .5, k, 'woodl')
    for u in (-.95, .95):
        m.box(u, -.2, -.05, .12, 1.2, .5, 'iron')


def tuft(kind):
    def make(m):
        q = random.Random(kind + 60)
        for i in range(8):
            leaf(m, (q.uniform(-.35, .35), -.1, q.uniform(-.3, .3)), i * 2.4, q.uniform(.8, 1.4), .1, 1.25, 1.1, 2, 'g_band', 'g_fern', 0)
        for i in range(5 if kind else 0):
            t = i * 2.4
            u, v, h = .45 * sin(t), .4 * cos(t), 1.05 + .14 * (i % 3)
            if kind == 1:
                m.tube(u, v, [(h, .06), (h + .16, .2), (h + .42, .13)], ('a_petald', 'a_petal'), 5, False, False)
            else:
                bloom(m, (u, h + .1, v), .3, (0, .7, .7), 6, cup=.1)
    return make


def crates(m):
    for u, v, t in ((-.8, 0, .1), (.55, .1, -.2), (-.1, -.8, 0)):
        m.box(u, .25, v, 1.15, .6, .8, 'woodl', turn=t)
        for i in range(5):
            blob(m, (u - .4 + .2 * i, .92, v + .2 * (-1) ** i), .2, ('g_orange', 'g_red', 'g_yellow')[i % 3], ('g_orange', 'g_red', 'g_yellow')[i % 3], i, 0, 0)


# ---- 먼 배경 ----
def ridge(seed, L, H, D, lo, hi, bumps, detail=22):
    """둥근 능선. 앞뒤 세 겹으로 겹치고 나무숲 같은 잔굴곡을 준다."""
    def make(m):
        q = random.Random(seed)
        ph = [q.uniform(0, tau) for _ in range(6)]
        prof = lambda x, k: (sin(pi * x) ** .55) * (.62 + .22 * sin(x * 9 + ph[k]) + .16 * sin(x * 21 + ph[k + 1]))
        rows = 6
        P = []
        for j in range(rows + 1):
            t = j / rows
            for i in range(detail + 1):
                x = i / detail
                h = H * prof(x, 0) * sin(t * pi / 2) ** .8 * (1 + bumps * (q.random() - .5) * (0 < j < rows))
                P.append((-L/2 + L * x, h - 3 * (j == 0), D * (1 - t) + D * .16 * sin(x * 13 + ph[3]) * (1 - abs(2 * t - 1))))
        n = detail + 1
        F = [f for j in range(rows) for i in range(detail) for f in ((j*n+i, j*n+i+1, (j+1)*n+i+1), (j*n+i, (j+1)*n+i+1, (j+1)*n+i))]
        m.shape(P, F, lo, hi, lambda p: p[1] / H * 1.05 + .08 * sin(p[0] * .2), True, 'up')
    return make


def forest(seed, lo, hi):
    """먼 숲 띠 120m: 둥근 갓이 겹친 두 줄."""
    def make(m):
        q = random.Random(seed)
        for row, (v, y, k) in enumerate(((0, 0, 1.), (-9, 4, 1.15))):
            u = -60
            while u < 60:
                r = q.uniform(5, 8.5) * k
                blob(m, (u, r * .55 + y, v + q.uniform(-2, 2)), (r, r * q.uniform(.8, 1.15), r * .7), lo, hi, int(u * 7) + row, 0, .14, cut=-.5)
                u += r * 1.25
    return make


def biome(m):
    """멀리 보이는 온실 돔 마을: 큰 돔 셋과 유리 회랑."""
    def dome(u, v, R, n, k):
        P = lambda i, j: (u + R * cos(j * pi / 2 / k) * cos(i * tau / n), R * .86 * sin(j * pi / 2 / k), v + R * cos(j * pi / 2 / k) * sin(i * tau / n))
        q = random.Random(int(R))
        for j in range(k):
            for i in range(n):
                if P(i + .5, 0)[2] < v - R * .35:
                    continue
                c = ('p_leaf', 'p_mint')[q.random() < .5] if j == 0 else ('p_mint', 'p_sky', 'p_pale')[q.randrange(3)]
                pts = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
                m.shape(pts[:3] if j == k - 1 else pts, [(0, 1, 2) if j == k - 1 else (0, 1, 2, 3)], c, smooth=False)
                m.beam(P(i, j), P(i, j + 1), R * .028, 's_white', 3)
                m.beam(P(i, j), P(i + 1, j), R * .028, 's_white', 3)
    dome(0, 0, 30, 14, 5)
    dome(-44, 4, 20, 12, 4)
    dome(41, 5, 17, 12, 4)
    for u in (-24, 26):
        m.box(u, 0, 6, 16, 7, 7, ('p_leaf', 'p_sky'))
    r = random.Random(4)
    for i in range(14):
        blob(m, (-66 + 10 * i, 3, 24 + r.uniform(-5, 5)), (6, 5.5, 5), 'c_dark', 'c_lite', i, 0, .15, cut=-.5)


PAIRS = dict(palma=palm(1, 8.2, 1.3), palmb=palm(2, 6.0, -.7, 10, 3.7), palmc=palm(3, 10.5, 2.0, 12, 4.6), banana=banana, bigleaf=bigleaf, hibiscus=hibiscus, plume=plume,
             rocks=boulders(3), cascade=cascade,
             treea=tree(11, 8.5, 3.3), treeb=tree(12, 7.2, 3.6, 'c_mid', 'c_lime', 6), treec=tree(13, 14, 4.4, 'c_dark', 'c_mid', 6, 'barkd', .7), blossom=tree(14, 6.6, 3.0, blobs=5, accent=True),
             # 벽에서 40m 넘게 떨어진 숲에만 쓰는 가벼운 나무
             woodsa=tree(11, 8.5, 3.5, level=0), woodsb=tree(12, 7.2, 3.8, 'c_mid', 'c_lime', 5, level=0), woodsc=tree(13, 14, 4.7, 'c_dark', 'c_mid', 6, 'barkd', .7, level=0), woodsp=tree(14, 6.6, 3.2, blobs=5, accent=True, level=0),
             cypress=cypress, willow=willow, fruit=fruit,
             beda=bed(0), bedb=bed(1), bedc=bed(2), hedge=hedge, maze=maze, topia=topiary(0), topib=topiary(1), flowerarch=flowerarch, gazebo=gazebo, fountain=fountain,
             ponda=pond(0), pondb=pond(1), lotus=lotus, bridge=bridge, deck=deck,
             cacta=saguaro(1, 5.2), cactb=saguaro(2, 3.8), barrels=barrels, agave=agave, prickly=prickly, mesa=mesa, redrocks=boulders(5, 'b_red', 'b_redl'), geodome=geodome(6.5), walkway=walkway, treehouse=treehouse,
             palmhouse=palmhouse, orangery=orangery, pit=pit, stand=stand, gallery=gallery, rotunda=rotunda, cafe=cafe, terrace=terrace, marshal=marshal)
TRIM = dict(fern=fern, urn=urn, reeds=reeds, lamp=lamp, walkersa=walkers(0), walkersb=walkers(1), bench=bench, tufta=tuft(0), tuftb=tuft(1), tuftc=tuft(2), crates=crates)
BACK = dict(hills=ridge(1, 330, 46, 70, 'c_hill0', 'c_hill1', .16), peaks=ridge(2, 460, 118, 120, 'c_peak0', 'c_peak1', .13, 26), foresta=forest(3, 'c_far0', 'c_far1'), forestb=forest(4, 'c_dark', 'c_lite'), biome=biome)
MODELS = {}
for _n, _f in PAIRS.items():
    MODELS[_n] = _f
    MODELS[_n + '-far'] = (lambda f: lambda m: f(m, far=True))(_f)
MODELS.update(TRIM)
MODELS.update(BACK)
