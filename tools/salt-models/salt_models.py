"""솔트 런 모델 모양. m 은 build.py 의 Works. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. 수치는 모두 제안."""
import math, random
from mathutils import Matrix, Vector
from copper_models import COLORS as BASE, Wall, person, rail, ladder, blob, pipe, ring_at, bogies

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
COLORS = dict(BASE,
    cloth=0xf6f3ea, clothd=0xd9d3c6, teal=0x2aa9ad, coral=0xdb4a35, sun=0xf2b632, navy=0x27405c, sky=0x7cc0de, pole=0xd9dcdc, char=0x31383d,
    wood=0x9a6641, woodd=0x6b4229, woodl=0xb98457, wooda=0x8b7a68, roofw=0x7a4a30,
    a_white=0xfaf6f3, a_shade=0xe2dde4, a_pink=0xf7dbd8, a_pinkd=0xecc0c1, a_dirty=0xddcdb9, a_blue=0xd3dfe8,
    h_salt=0xf3eeea, h_edge=0xdccbb4, h_pink=0xf2dfda,
    w_teal=0x4fc4ba, w_deep=0x2f9fa6, w_pink=0xee9aa6, w_rose=0xdd6f88, w_amber=0xf0b68a, w_sky=0xa9cbdc,
    sand=0xcdb48e, sandd=0xb0946d, rock0=0x86695a, rock1=0xb08e78, rock2=0xc9a88f, bush0=0xb99a48, bush1=0xf2da70, bushd=0xa08c55,
    c_rust=0xa85c38, c_rustd=0x7d422b, c_tin=0xc9ccc8, c_teal=0x4d9a9a, c_cream=0xe5d9bd, rust=0x9c5637, rustd=0x6a3a28, rustl=0xbd744c,
    s_white=0xe9ecec, s_dish=0xdfe2df, s_tin=0xb9c2c5, s_rust=0x8f5c42, g_red=0xff4a30, g_led=0xffd24a, g_ledc=0x6fe6e0, g_lamp=0xffefc4,
    mnt0=0x86789a, mnt1=0xa38a98, mnt2=0xbf9f98, far0=0x9a97bf, far1=0xb3b0d2)
SHIRTS = ('coral', 'teal', 'cloth', 'sun', 'navy', 'white', 'sky')


# ---- 도우미 ----
FONT = dict(zip('ABCDEFGHIKLMNOPRSTUVWXY0123456789./- ', (
    '01110 10001 10001 11111 10001 10001 10001', '11110 10001 10001 11110 10001 10001 11110', '01111 10000 10000 10000 10000 10000 01111',
    '11110 10001 10001 10001 10001 10001 11110', '11111 10000 10000 11110 10000 10000 11111', '11111 10000 10000 11110 10000 10000 10000',
    '01111 10000 10000 10011 10001 10001 01111', '10001 10001 10001 11111 10001 10001 10001', '111 010 010 010 010 010 111',
    '10001 10010 10100 11000 10100 10010 10001', '10000 10000 10000 10000 10000 10000 11111', '10001 11011 10101 10101 10001 10001 10001',
    '10001 11001 10101 10011 10001 10001 10001', '01110 10001 10001 10001 10001 10001 01110', '11110 10001 10001 11110 10000 10000 10000',
    '11110 10001 10001 11110 10100 10010 10001', '01111 10000 10000 01110 00001 00001 11110', '11111 00100 00100 00100 00100 00100 00100',
    '10001 10001 10001 10001 10001 10001 01110', '10001 10001 10001 10001 10001 01010 00100', '10001 10001 10001 10101 10101 11011 10001',
    '10001 01010 00100 00100 00100 01010 10001', '10001 01010 00100 00100 00100 00100 00100',
    '01110 10001 10001 10001 10001 10001 01110', '00100 01100 00100 00100 00100 00100 01110', '01110 10001 00001 00110 01000 10000 11111',
    '11110 00001 00001 01110 00001 00001 11110', '00010 00110 01010 10010 11111 00010 00010', '11111 10000 11110 00001 00001 00001 11110',
    '01110 10000 10000 11110 10001 10001 01110', '11111 00001 00010 00100 00100 00100 00100', '01110 10001 10001 01110 10001 10001 01110',
    '01110 10001 10001 01111 00001 00001 01110', '0 0 0 0 0 0 1', '00001 00001 00010 00100 01000 10000 10000', '000 000 000 111 000 000 000', '000 000 000 000 000 000 000')))


def text(m, s, u, h, v, px, color, N=(0, 0, 1)):
    """점 글자. (u, h) 는 글 가운데, 앞면은 +v. 가로로 이어진 점은 네모 하나로 그린다."""
    rows = [FONT[c].split() for c in s]
    W = sum(len(r[0]) + 1 for r in rows) - 1
    x = u - W * px / 2
    for r in rows:
        for j, line in enumerate(r):
            i = 0
            while i < len(line):
                if line[i] == '1':
                    k = i
                    while k < len(line) and line[k] == '1':
                        k += 1
                    y = h + (3.5 - j) * px
                    m.quad(((x + i * px, y - px, v), (x + k * px, y - px, v), (x + k * px, y, v), (x + i * px, y, v)), color, N)
                    i = k
                i += 1
        x += (len(r[0]) + 1) * px


def turned(m, start, at, roll=0., yaw=0., pitch=0., move=(0, 0, 0)):
    """start 번째 뒤에 만든 점만 돌리고 옮긴다. roll: u 축, pitch: v 축, yaw: h 축."""
    c = Vector((at[0], -at[2], at[1]))
    M = Matrix.Translation(c + Vector((move[0], -move[2], move[1]))) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(-pitch, 4, 'Y') @ Matrix.Rotation(roll, 4, 'X') @ Matrix.Translation(-c)
    m.bm.verts.ensure_lookup_table()
    for p in m.bm.verts[start:]:
        p.co = M @ p.co


def mark(m):
    return len(m.bm.verts)


def wheel(m, u, h, v, r, w, n=10, hub='pole', side=0):
    """v 축 바퀴."""
    ring = lambda z, q: [(u + q * cos((i + .5) * tau / n), h + q * sin((i + .5) * tau / n), z) for i in range(n)]
    m.loft([ring(v - w/2, r), ring(v + w/2, r)], 'black', True, caps=('black', 'black'))
    for s in ((side,) if side else (-1, 1)):
        if hub:
            m.quad(ring(v + s * (w/2 + .012), r * .55), hub, (0, 0, s))


def drift(m, u, v, ru, rv, H, seed, colors=('a_shade', 'a_white'), n=9, lift=-.25):
    """쌓인 소금: 낮고 비뚤어진 무더기."""
    r = random.Random(seed)
    k = [r.uniform(.82, 1.15) for _ in range(n)]
    rings = [[(u + ru * t * k[i] * sin(i * tau / n), lift + (H - lift) * y, v + rv * t * k[(i + 2) % n] * cos(i * tau / n)) for i in range(n)] for t, y in ((1, 0), (.72, .55), (.36, .9), (.06, 1))]
    m.loft(rings, lambda j, i: colors[1] if j else (colors[0], colors[1]), True, caps=(False, colors[1]))


def rockat(m, u, h, v, s, seed, sub=2, cols=('rock0', 'rock1')):
    blob(m, u, h, v, s, seed, cols, sub, .22 if sub == 1 else .11)


def bush(m, u, v, r0, H, seed, n=9, cols=('bush0', 'bush1')):
    """마른 덤불: 밖으로 벌어진 잎 다발."""
    r = random.Random(seed)
    for i in range(n):
        a = (i + r.uniform(-.3, .3)) * tau / n
        q, h, w = r0 * r.uniform(.6, 1.1), H * r.uniform(.6, 1.1), r0 * .2
        c, s = cos(a), sin(a)
        m.quad(((u - s * w, -.08, v + c * w), (u + s * w, -.08, v - c * w), (u + c * q + s * w * .3, h, v + s * q - c * w * .3), (u + c * q - s * w * .3, h, v + s * q + c * w * .3)), cols)
    for i in range(max(3, n // 3)):
        a = i * 2.1 + seed
        m.quad(((u - .3 * r0 * cos(a), -.08, v - .3 * r0 * sin(a)), (u + .3 * r0 * cos(a), -.08, v + .3 * r0 * sin(a)), (u + .12 * r0, H * 1.12, v)), cols)


def peak(m, u, v, w, d, h, H, a='cloth', b='cloth', valance=True, far=False):
    """뾰족한 천막 지붕 하나 (폭 w, 깊이 d, 처마 높이 h, 꼭대기 H)."""
    def ring(k, y):
        return [(u + k * w/2 * x, y, v + k * d/2 * z) for x, z in ((-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0))]
    steps = ((1.04, h), (.62, h + (H - h) * .22), (.26, h + (H - h) * .55), (.03, H)) if not far else ((1.04, h), (.03, H))
    m.loft([ring(k, y) for k, y in steps], lambda j, i: a if i // 2 % 2 == 0 else b, False)
    if valance:
        lo = [(p[0], p[1] - .38, p[2]) for p in ring(1.04, h)]
        m.loft([lo, ring(1.04, h)], a if a != 'cloth' else b, False)
    if not far:
        m.beam((u, H - .1, v), (u, H + 1.3, v), .07, 'pole', 3)
        m.quad(((u, H + 1.25, v), (u, H + .75, v), (u + 1.0, H + 1.0, v + .1)), 'coral')


def posts(m, u, v, w, d, h, color='pole', t=.12):
    for a in (-1, 1):
        for b in (-1, 1):
            m.beam((u + a * w/2, -.1, v + b * d/2), (u + a * w/2, h, v + b * d/2), t, color, 4)


def liner(m, u, h, v, color='coral', band='cloth', L=8.4, far=False):
    """속도 기록 도전차: 길고 낮은 물방울 차체, 꼬리 날개. 앞은 +u."""
    n = 6 if far else 12
    S = ((-.5, .05, .3), (-.42, .34, .42), (-.2, .58, .5), (.1, .62, .5), (.32, .46, .4), (.46, .2, .28), (.5, .04, .22))
    ring = lambda x, r, y: [(u + x * L, h + y + r * .62 * sin(i * tau / n), v + r * 1.05 * cos(i * tau / n)) for i in range(n)]
    m.loft([ring(*q) for q in S], lambda j, i: band if j == 3 else color, True, caps=(color, color))
    m.loft([[(u + x * L, h + .5 + y + r * .6 * sin(i * tau / 8), v + r * cos(i * tau / 8)) for i in range(8)] for x, r, y in ((-.12, .05, .3), (-.04, .32, .42), (.06, .3, .4), (.14, .05, .26))], ('p_pane', 'p_sky'), True)
    m.quad(((u - .48 * L, h + .5, v), (u - .28 * L, h + .9, v), (u - .42 * L, h + 1.9, v), (u - .5 * L, h + 1.9, v)), band)
    if not far:
        for x in (-.3, .3):
            for s in (-1, 1):
                wheel(m, u + x * L, h + .3, v + s * .52, .32, .2, 8, 'pole', s)


def lattice(m, u, v, w0, w1, h0, h1, k, color, t=.12, far=False):
    """네 다리 격자 탑."""
    at = lambda i: (h0 + (h1 - h0) * i / k, w0 + (w1 - w0) * i / k)
    C = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    for a, b in C:
        m.beam((u + a * w0/2, h0, v + b * w0/2), (u + a * w1/2, h1, v + b * w1/2), t * 1.4, color, 4)
    for i in range(k):
        (y0, q0), (y1, q1) = at(i), at(i + 1)
        for j in range(4):
            a, b = C[j], C[(j + 1) % 4]
            if far and (i + j) % 2:
                continue
            p, q = (a, b) if (i + j) % 2 else (b, a)
            m.beam((u + p[0] * q0/2, y0, v + p[1] * q0/2), (u + q[0] * q1/2, y1, v + q[1] * q1/2), t, color, 3)
            if not far:
                m.beam((u + a[0] * q1/2, y1, v + a[1] * q1/2), (u + b[0] * q1/2, y1, v + b[1] * q1/2), t, color, 3)


def raised(f, H, W, D, color, v=0.):
    """벽(1m)에 가리지 않게 받침 위로 올린다. 받침 = 색 상자, color 가 a_ 로 시작하면 소금 언덕."""
    def make(m, *a, **k):
        f(m, *a, **k)
        for p in m.bm.verts:
            p.co.z += H
        if color.startswith('a_'):
            drift(m, 0, v, W * .8, D * .9, H + .12, 7, ('a_shade', color), 9)
        else:
            m.box(0, -.2, v, W, H + .2, D, color)
    return make


# ---- 1. 기록 도전 본부 ----
def garage(m, far=False):
    """천막 정비소(20m): 뾰족지붕 세 칸, 앞은 열려 있고 안에 기록차·공구함·타이어·정비사."""
    cols = (('cloth', 'teal'), ('cloth', 'cloth'), ('cloth', 'coral'))
    m.box(0, -.3, 0, 20.6, .42, 8.4, 'clothd')
    for i, (a, b) in enumerate(cols):
        u = (i - 1) * 6.8
        peak(m, u, 0, 6.6, 7.6, 3.1, 5.9, a, b, far=far)
        posts(m, u, 0, 6.4, 7.3, 3.1)
        m.quad(((u - 3.2, .1, -3.6), (u + 3.2, .1, -3.6), (u + 3.2, 3.1, -3.6), (u - 3.2, 3.1, -3.6)), ('clothd', 'cloth'), (0, 0, 1))
        m.quad(((u - 3.2, 1.9, -3.55), (u + 3.2, 1.9, -3.55), (u + 3.2, 2.35, -3.55), (u - 3.2, 2.35, -3.55)), ('teal', 'navy', 'coral')[i], (0, 0, 1))
    for s in (-1, 1):
        m.quad(((s * 10, .1, -3.6), (s * 10, .1, 2.2), (s * 10, 3.1, 2.2), (s * 10, 3.1, -3.6)), ('clothd', 'cloth'), (s, 0, 0))
    liner(m, -.2, .15, .4, 'coral', 'cloth', 7.6, far)
    if far:
        return
    for i, c in enumerate(('coral', 'teal', 'sun', 'navy', 'coral')):
        m.box(-9.0 + i * 1.15, .12, -2.9, 1.0, 1.15, .7, c)
        for h in (.45, .8):
            m.box(-9.0 + i * 1.15, h, -2.54, .8, .05, .04, 'pole', bottom=True)
    for j in range(4):
        for i in range(3):
            m.tube(5.2 + i * 1.0, -2.6, [(.12 + j * .34, .42), (.42 + j * .34, .42)], 'black', 8, True, True)
    m.box(7.6, .12, .6, 3.0, .9, 1.0, 'woodl')
    m.box(7.2, 1.02, .6, .7, .5, .4, 'char')
    m.box(8.1, 1.02, .5, .5, .3, .5, 'sun')
    for u, v, c in ((-6.6, 1.6, 'teal'), (-4.6, 2.2, 'coral'), (3.9, 1.9, 'teal'), (5.4, 1.2, 'cloth'), (8.8, 2.1, 'coral')):
        person(m, u, .12, v, c, hat='cloth')
    for u in (-10.4, -3.4, 3.4, 10.4):                                   # 당김줄
        m.beam((u, 3.1, 3.9), (u, -.1, 5.6), .04, 'cloth', 3)


def marquee(m, far=False):
    """손님 천막(9m): 큰 줄무늬 지붕, 탁자와 사람."""
    m.box(0, -.3, 0, 9.4, .4, 9.4, 'woodl')
    peak(m, 0, 0, 9, 9, 3.2, 7.4, 'cloth', 'sun', far=far)
    posts(m, 0, 0, 8.6, 8.6, 3.2)
    if not far:
        rail(m, [(-4.4, .1, 4.4), (4.4, .1, 4.4)], .9, 'cloth', 2.2)
        for u, v in ((-2.4, 1.2), (2.3, .4), (0, -2.2)):
            m.tube(u, v, [(.1, .08), (.95, .08), (.96, .6), (1.02, .6)], 'cloth', 8, False)
            for k in range(3):
                person(m, u + cos(k * 2.1) * 1.0, .1, v + sin(k * 2.1) * 1.0, SHIRTS[(k + int(u + 5)) % 7])


def stand(m, far=False):
    """임시 관중석(24m): 비계 다리, 일곱 줄 의자와 관중, 천 차양과 깃발."""
    r = random.Random(5)
    L, R = 24, 7
    for j in range(R):
        h, v = .9 + j * .62, 3.6 - j * 1.05
        m.box(0, h - .16, v, L, .16, 1.05, 'wooda', bottom=True)
        m.box(0, h, v - .22, L, .34, .38, ('teal', 'cloth')[j % 2])
        k = 0 if far else 25
        for i in range(k):
            if r.random() < .74:
                person(m, -L/2 + .7 + i * .94 + r.uniform(-.2, .2), h + .06, v - .1, SHIRTS[r.randrange(7)], r.random() < .3, i % 4 == 0 and j > 3)
        if far:
            for i in range(6):
                m.box(-L/2 + 2.2 + i * 3.9, h + .3, v - .1, 2.9, .85, .35, SHIRTS[(i * 3 + j) % 7])
    H = .9 + R * .62
    for i in range(7 if not far else 4):
        u = -L/2 + L * i / (6 if not far else 3)
        m.beam((u, -.2, -3.4), (u, 9.0, -3.4), .16, 's_tin')
        m.beam((u, 9.0, -3.4), (u, 8.2, 3.8), .14, 's_tin')
        if not far:
            m.beam((u, -.2, 3.9), (u, .8, 3.9), .12, 's_tin')
            m.beam((u, -.2, 0), (u, 3.0, 0), .12, 's_tin')
            m.beam((u, .1, 3.6), (u, H - .4, -3.2), .1, 's_tin', 3)
            m.beam((u, .1, -3.3), (u, 3.0, .2), .1, 's_tin', 3)
            m.beam((u, 6.4, -3.4), (u, 8.5, .4), .1, 's_tin', 3)
    k = 12
    for i in range(k):                                                     # 줄무늬 차양: 가운데가 처진 천
        a, b = -L/2 + L * i / k - .001, -L/2 + L * (i + 1) / k
        P = [(9.1, -3.7), (8.35, .2), (8.15, 4.3)]
        for (y0, z0), (y1, z1) in zip(P, P[1:]):
            m.quad(((a, y0, z0), (b, y0, z0), (b, y1, z1), (a, y1, z1)), ('cloth', 'coral')[i % 2], (0, 1, 0))
        m.quad(((a, 8.15, 4.3), (b, 8.15, 4.3), (b, 7.7, 4.32), (a, 7.7, 4.32)), ('coral', 'cloth')[i % 2], (0, 0, 1))
    m.quad(((-L/2, .1, -3.7), (L/2, .1, -3.7), (L/2, 6.4, -3.7), (-L/2, 6.4, -3.7)), 'clothd', (0, 0, -1))
    rail(m, [(-L/2, 1.0, 4.15), (L/2, 1.0, 4.15)], 1.0, 'pole', 3, mid=not far)


def ministand(m, far=False):
    """작은 관중석(11m): 다섯 줄 벤치, 뒤 난간."""
    r = random.Random(9)
    for j in range(5):
        h, v = .5 + j * .5, 2.0 - j * .9
        m.box(0, h - .12, v, 11, .12, .8, 'woodl', bottom=True)
        for i in range(4 if far else 11):
            if far:
                m.box(-4 + i * 2.7, h, v, 1.9, .95, .35, SHIRTS[(i + j * 2) % 7])
            elif r.random() < .75:
                person(m, -4.9 + i * .98, h, v, SHIRTS[r.randrange(7)], r.random() < .3)
    for u in (-5.3, -1.8, 1.8, 5.3):
        m.beam((u, -.2, 2.2), (u, 2.4, -1.8), .12, 'ironl')
        m.beam((u, -.2, -2), (u, 3.6, -2), .12, 'ironl')
    rail(m, [(-5.4, 2.5, -2.1), (5.4, 2.5, -2.1)], 1.1, 'cloth', 2.7)
    peak(m, -8.4, -.5, 3.2, 3.2, 2.5, 4.2, 'sun', 'cloth', far=far)
    posts(m, -8.4, -.5, 3, 3, 2.5)


def timing(m, far=False):
    """계측 탑(17m): 격자 다리, 유리 계측실, 시계판, 안테나."""
    m.box(0, -.4, 0, 5.4, .6, 5.4, 'conc')
    lattice(m, 0, 0, 4.4, 3.4, .1, 10, 4 if not far else 2, 's_white', .13, far)
    m.box(0, 10, 0, 6.2, .3, 6.2, 'navy', bottom=True)
    m.box(0, 10.3, 0, 5.0, .9, 5.0, 'coral')
    m.box(0, 11.2, 0, 4.8, 1.8, 4.8, ('p_pane', 'p_sky'))
    m.box(0, 13.0, 0, 6.4, .35, 6.4, 'cloth', bottom=True)
    for a in (-1, 1):
        for b in (-1, 1):
            m.box(a * 2.4, 11.2, b * 2.4, .22, 1.8, .22, 'cloth')
    rail(m, [(-3, 10.3, -3), (3, 10.3, -3), (3, 10.3, 3), (-3, 10.3, 3)], 1.0, 'cloth', 1.6 if not far else 6, True, not far)
    m.box(0, 5.4, 2.35, 4.6, 2.5, .3, 'char', bottom=True)
    text(m, '88.4', 0, 6.65, 2.52, .19, 'g_led')
    m.beam((0, 13.3, 0), (0, 18.2, 0), .12, 'pole', 4)
    if not far:
        for h, w in ((15, 1.1), (15.9, .8), (16.8, .5)):
            m.beam((-w, h, 0), (w, h, 0), .06, 'pole', 3)
        m.tube(1.9, 1.5, [(13.35, .1), (13.8, .1), (14.2, .8)], 's_white', 10, True, False)
        ladder(m, 2.6, 0, .2, 10, (1, 0), 'sun')
        text(m, 'TIMING', 0, 10.77, 2.52, .09, 'cloth')


def speedboard(m, far=False):
    """대형 속도 전광판(16m): 트러스 다리, 검은 판, 점 글자 속도."""
    for u in (-6.6, 6.6):
        lattice(m, u, -1.2, 1.3, 1.1, -.2, 12.4, 6 if not far else 3, 's_tin', .1, far)
        m.box(u, -.3, -1.2, 2.4, .7, 2.6, 'conc')
    m.box(0, 5.0, 0, 16, 6.6, .8, 'char', bottom=True)
    m.box(0, 11.6, 0, 16.4, 1.5, 1.0, 'coral', bottom=True)
    m.box(0, 4.7, 0, 16.4, .35, 1.0, 'coral', bottom=True)
    text(m, 'SALT RUN', 0, 12.35, .52, .155, 'cloth')
    text(m, '412.6', -1.95, 8.75, .42, .43, 'g_led')
    text(m, 'KM/H', 5.9, 7.7, .42, .15, 'g_ledc')
    text(m, 'RECORD RUN', 0, 5.75, .42, .11, 'g_ledc')
    m.quad(((-8, 5, -.42), (8, 5, -.42), (8, 11.6, -.42), (-8, 11.6, -.42)), 'navy', (0, 0, -1))
    if not far:
        for i in range(6):
            m.box(-6.5 + i * 2.6, 13.1, .3, .7, .45, .5, 'g_lamp', bottom=True)
            m.beam((-7 + i * 2.8, 5, -.7), (-5.6 + i * 2.2, 11.6, -.7), .1, 's_tin', 3)


def camper(m, far=False):
    """캠핑카(7.5m)와 줄무늬 차양, 의자, 자전거 선반."""
    b = 0 if far else .16
    m.box(-.6, .55, 0, 5.9, 2.3, 2.3, 'cloth', b, bottom=True)
    m.box(-.6, 1.25, 0, 5.95, .35, 2.34, 'teal', bottom=True)
    m.box(3.0, .55, 0, 1.6, 1.15, 2.15, 'cloth', b, bottom=True)
    m.quad(((2.35, 2.6, 1.0), (2.35, 2.6, -1.0), (3.35, 1.7, -1.0), (3.35, 1.7, 1.0)), ('p_pane', 'p_sky'), (1, 1, 0))
    m.box(1.6, 2.3, 0, 2.2, .75, 2.2, 'cloth', b, bottom=True)
    for s in (-1, 1):
        w = Wall(m, 'f' if s > 0 else 'b', -.6, s * 1.16)
        for a in (-1.9, 1.4):
            w.rect(a * s, 1.75, 1.3, .7, .03, ('p_pane', 'p_sky'))
        for u in (-2.4, 2.6):
            wheel(m, u, .42, s * .95, .42, .28, 8 if far else 11, 'pole', s)
    m.box(-.2, .6, 1.17, .75, 1.75, .05, 'clothd', bottom=True)
    for i in range(6):                                                     # 차양
        a, c = -3.0 + i * .75, -3.0 + (i + 1) * .75
        m.quad(((a, 2.75, 1.15), (c, 2.75, 1.15), (c, 2.3, 3.5), (a, 2.3, 3.5)), ('coral', 'cloth')[i % 2], (0, 1, .2))
    for u in (-2.95, 1.45):
        m.beam((u, 0, 3.45), (u, 2.3, 3.45), .06, 'pole', 3)
    if not far:
        m.box(-1.6, .62, 2.5, 1.3, .06, .8, 'woodl', bottom=True)
        m.beam((-1.6, 0, 2.5), (-1.6, .62, 2.5), .08, 'pole', 3)
        for u, c in ((-2.6, 'teal'), (-.6, 'sun')):
            m.box(u, .38, 2.6, .5, .07, .5, c, bottom=True)
            m.box(u + (-.22 if u < -1 else .22), .4, 2.6, .06, .6, .5, c, bottom=True)
        person(m, .6, 0, 2.7, 'coral', hat='cloth')
        m.box(-1.6, 2.85, 0, 1.4, .3, 1.2, 'pole')
        m.box(-3.62, 1.2, 0, .1, .9, 1.4, 'char', bottom=True)


def silver(m, far=False):
    """은색 둥근 캠핑 트레일러(6.5m)."""
    n = 8 if far else 14
    ring = lambda u, k: [(u, 1.75 + k * 1.2 * sin(i * tau / n), k * 1.15 * cos(i * tau / n)) for i in range(n)]
    m.loft([ring(u, k) for u, k in ((-3.2, .25), (-2.9, .72), (-2.2, .97), (2.2, .97), (2.9, .72), (3.2, .25))], 's_white', True, caps=('s_white', 's_white'))
    for s in (-1, 1):
        for a in (-1.7, .1, 1.7):
            m.box(a, 1.8, s * 1.13, .85, .55, .06, 'p_pane', bottom=True)
        m.box(0, 1.28, s * 1.12, 4.4, .12, .08, 'teal', bottom=True)
        wheel(m, -.4, .42, s * .95, .42, .25, 8, 'pole', s)
        wheel(m, .5, .42, s * .95, .42, .25, 8, 'pole', s)
    m.beam((3.1, .7, 0), (4.6, .5, 0), .12, 'iron', 4)
    m.beam((4.5, 0, 0), (4.5, .6, 0), .1, 'iron', 4)
    if not far:
        m.box(-1.9, 2.92, 0, .9, .22, .7, 's_tin')
        for i in range(5):
            m.quad(((-2 + i * .8, 2.55, .95), (-1.2 + i * .8, 2.55, .95), (-1.2 + i * .8, 2.2, 3.2), (-2 + i * .8, 2.2, 3.2)), ('sun', 'cloth')[i % 2], (0, 1, .2))
        for u in (-1.95, 1.95):
            m.beam((u, 0, 3.15), (u, 2.2, 3.15), .06, 'pole', 3)
        person(m, 1.0, 0, 2.3, 'teal')


def hauler(m, far=False):
    """팀 운반 트럭(14m)."""
    m.box(-1.8, .95, 0, 10.4, 3.0, 2.5, 'cloth', bottom=True)
    for s in (-1, 1):
        w = Wall(m, 'f' if s > 0 else 'b', -1.8, s * 1.25)
        w.rect(0, 1.3, 10.2, .7, .02, 'coral')
        w.rect(0, 2.0, 10.2, .22, .02, 'sun')
        for u in (-6, -4.9, 3.2, 5.4):
            wheel(m, u, .5, s * .98, .5, .34, 8 if far else 11, 'pole', s)
    text(m, 'RECORD TEAM', -1.8, 3.05, 1.28, .105, 'navy')
    m.box(5.0, .7, 0, 2.4, 2.9, 2.4, 'coral', 0 if far else .15, bottom=True)
    m.quad(((6.23, 2.2, -1.0), (6.23, 2.2, 1.0), (6.23, 3.2, 1.0), (6.23, 3.2, -1.0)), ('p_pane', 'p_sky'), (1, 0, 0))
    for s in (-1, 1):
        m.quad(((4.3, 2.2, s * 1.22), (5.9, 2.2, s * 1.22), (5.9, 3.1, s * 1.22), (4.3, 3.1, s * 1.22)), ('p_pane', 'p_sky'), (0, 0, s))
    m.box(-1.8, .6, 0, 9.4, .35, 1.6, 'iron', bottom=True)
    if not far:
        m.quad(((4.0, 3.6, -1.1), (4.0, 3.6, 1.1), (4.0, 4.5, 1.0), (4.0, 4.5, -1.0)), 'coral')
        m.quad(((4.0, 4.5, -1.0), (4.0, 4.5, 1.0), (5.6, 3.6, 1.0), (5.6, 3.6, -1.0)), 'coral', (.3, 1, 0))
        m.box(-5.2, .1, 2.2, 1.6, 1.0, 1.0, 'navy')
        m.box(-3.2, .1, 2.2, 1.2, .7, 1.0, 'sun')


def flag(m):
    """깃발(9m 깃대). 천은 흰색이고 게임에서 색을 곱한다."""
    m.tube(0, 0, [(-.3, .09), (8.9, .05)], 'cloth', 5)
    N, pts = 6, lambda y: [(.05 + i * .52, y - .04 * i + .12 * sin(i * 1.3), .22 * sin(i * 1.25 + .4)) for i in range(7)]
    m.loft([pts(6.9), pts(8.75)], 'cloth', True, closed=False, out=(0, 0, 1))


def feather(m):
    """세로 깃발(4.6m). 천은 흰색이고 게임에서 색을 곱한다."""
    m.beam((0, -.1, 0), (0, 4.4, 0), .06, 'cloth', 3)
    L = [(.9, .62), (2.2, .78), (3.4, .72), (4.1, .5), (4.6, .08)]
    for (y0, a), (y1, b) in zip(L, L[1:]):
        m.quad(((0, y0, 0), (a, y0, .1), (b, y1, .1), (0, y1, 0)), 'cloth', (0, 0, 1))
    m.box(0, -.1, 0, .7, .15, .7, 'char')


def twinlamp(m):
    """도로 전등(9m): 홍보 그림처럼 네모등 두 개."""
    m.box(0, -.3, 0, .8, .55, .8, 'conc')
    m.tube(0, 0, [(.2, .13), (8.6, .08)], 'ironl', 6)
    m.beam((-.9, 8.5, 0), (.9, 8.5, 0), .1, 'ironl', 4)
    for s in (-1, 1):
        m.box(s * .7, 8.55, .15, .75, .6, .3, 'char', bottom=True)
        m.quad(((s * .7 - .32, 8.6, .31), (s * .7 + .32, 8.6, .31), (s * .7 + .32, 9.1, .31), (s * .7 - .32, 9.1, .31)), 'g_lamp', (0, 0, 1))


def crew(m):
    """기록 도전단: 삼각대 계측기와 사람 셋."""
    person(m, -1.1, 0, 0, 'teal', hat='cloth')
    person(m, .2, 0, .4, 'coral', True, hat='cloth')
    person(m, 1.4, 0, -.2, 'cloth', hat='sun')
    for a in range(3):
        m.beam((-.4 + .35 * cos(a * 2.1), 0, .9 + .35 * sin(a * 2.1)), (-.4, 1.25, .9), .05, 'sun', 3)
    m.box(-.4, 1.25, .9, .3, .25, .4, 'char', bottom=True)


def gear(m):
    """정비 물건: 연료통, 타이어, 상자."""
    for i, c in enumerate(('coral', 'teal', 'coral')):
        m.tube(-1.6 + i * .75, .1 * (i % 2), [(0, .32), (.86, .32)], c, 8, True)
    for j in range(3):
        m.tube(1.0, 0, [(j * .33, .42), (.3 + j * .33, .42)], 'black', 8, True)
    m.box(2.2, 0, 0, 1.0, .75, .8, 'sun')
    m.box(2.2, .75, 0, .7, .45, .6, 'navy')


def crowd(m, far=False):
    r = random.Random(21)
    m.box(0, -.4, 0, 12, .8, 3.6, 'woodl')
    if not far:
        rail(m, [(-6, .4, 1.7), (6, .4, 1.7)], 1.0, 'pole', 2)
    for i in range(20):
        person(m, r.uniform(-5.6, 5.6), .4, r.uniform(-1.4, 1.3), SHIRTS[r.randrange(7)], r.random() < .35, far)
    if not far:
        for u, c in ((-3.5, 'coral'), (2.4, 'sun')):
            m.beam((u, .4, -.6), (u, 2.7, -.6), .05, 'pole', 3)
            m.tube(u, -.6, [(2.3, 1.3), (2.9, .05)], lambda j, i: (c, 'cloth')[i % 2], 8, False)


# ---- 2. 첫 직선 ----
def watchtower(m, far=False):
    """나무 감시탑(13m): 벌어진 다리와 X 버팀목, 계단, 난간 있는 발코니, 창 있는 방, 네모뿔 지붕."""
    H, C = 6.6, ((-1, -1), (1, -1), (1, 1), (-1, 1))
    q = lambda h: 3.0 - .95 * h / H
    P = lambda c, h: (c[0] * q(h), h, c[1] * q(h))
    for c in C:
        m.beam(P(c, -.3), P(c, H), .46, 'wood')
        m.box(c[0] * q(0), -.3, c[1] * q(0), .95, .55, .95, 'conc')
    for i in range(4):
        a, b = C[i], C[(i + 1) % 4]
        for h0, h1 in ((.5, 3.3), (3.5, 6.2)):
            m.beam(P(a, h0), P(b, h1), .24, 'woodd')
            if not far:
                m.beam(P(b, h0), P(a, h1), .24, 'woodd')
                m.beam(P(a, h1), P(b, h1), .26, 'wood')
    m.box(0, H, 0, 6.6, .32, 6.6, 'woodd', bottom=True)
    y = H + .32
    if not far:
        for i in range(8):
            m.box(-2.9 + i * .83, y, 0, .74, .06, 6.7, 'woodl', bottom=True)
        for a in (-1, 1):
            for b in (-1, 1):
                m.beam((a * 1.9, H - 1.4, b * 1.9), (a * 3.1, H, b * 3.1), .18, 'wood')
    rail(m, [(-3.15, y, -3.15), (3.15, y, -3.15), (3.15, y, 3.15), (-3.15, y, 3.15)], 1.1, 'woodl', .8 if not far else 3.2, True)
    m.box(0, y, 0, 4.0, 1.05, 4.0, 'wood')
    m.box(0, y + 1.05, 0, 3.8, 1.25, 3.8, ('p_pane', 'p_sky'))
    m.box(0, y + 2.3, 0, 4.1, .35, 4.1, 'woodd', bottom=True)
    for a, b in C:
        m.box(a * 1.9, y, b * 1.9, .3, 2.4, .3, 'woodd')
    if not far:
        for s, n in (('f', 1), ('b', 1), ('l', 1), ('r', 1)):
            w = Wall(m, s, 2 if s == 'r' else -2 if s == 'l' else 0, 2 if s == 'f' else -2 if s == 'b' else 0)
            w.bar(0, y + 1.0, 4.1, .14, .2, 'woodl')
            for a in (-.65, .65):
                w.bar(a, y + 1.05, .14, 1.25, .16, 'woodd')
            for h in (.35, .7):
                w.bar(0, y + h, 4.0, .05, .06, 'woodd')
    e = y + 2.6
    base = [(a * 3.3, e, b * 3.3) for a, b in C]
    for i in range(4):
        a, b = base[i], base[(i + 1) % 4]
        n = ((a[0] + b[0]) / 2, 2, (a[2] + b[2]) / 2)
        k = 1 if far else 4                                                 # 널지붕 층
        for j in range(k):
            f, g = 1 - j / k, 1 - (j + 1) / k
            up = lambda p, t, d=0: (p[0] * t, e + 2.2 * (1 - t) + d, p[2] * t)
            m.quad((up(a, f, .1), up(b, f, .1), up(b, g, .02), up(a, g, .02)) if j < k - 1 else (up(a, f, .1), up(b, f, .1), (0, e + 2.25, 0)), ('roofw', 'woodd')[j % 2] if not far else 'roofw', n)
            if not far:
                m.quad((up(a, f, .1), up(b, f, .1), up(b, f, -.06), up(a, f, -.06)), 'woodl', (n[0], 0, n[2]))
        m.quad((a, b, (0, e + .1, 0)), 'woodd', (0, -1, 0))
    m.beam((0, e + 2.1, 0), (0, e + 3.6, 0), .09, 'iron', 4)
    m.quad(((0, e + 3.5, 0), (0, e + 2.9, 0), (1.3, e + 3.2, .15)), 'coral')
    # 계단
    a, b = Vector((-6.8, 0, -1.2)), Vector((-3.0, H + .2, -1.2))
    for z in (-.55, .55):
        m.beam((a.x, a.y, a.z + z), (b.x, b.y, b.z + z), .2, 'woodd')
        if not far:
            m.beam((a.x, a.y + 1, a.z + z), (b.x, b.y + 1, b.z + z), .09, 'woodl')
            for i in range(4):
                p = a + (b - a) * (i + .3) / 4
                m.beam((p.x, p.y, p.z + z), (p.x, p.y + 1, p.z + z), .08, 'woodl', 3)
    for i in range(0 if far else 15):
        p = a + (b - a) * (i + .5) / 15
        m.box(p.x, p.y, p.z, .34, .07, 1.1, 'woodl', bottom=True)


def windsock(m, far=False):
    """바람 자루(8m): 빨강·흰 줄무늬."""
    m.tube(0, 0, [(-.3, .12), (7.8, .07)], 'cloth', 5)
    n = 6 if far else 10
    R = [(0.15, .55, 0), (1.0, .5, -.06), (1.9, .45, -.16), (2.8, .39, -.32), (3.6, .33, -.55), (4.3, .28, -.85)]
    ring = lambda u, r, d: [(u, 7.4 + d + r * sin(i * tau / n), r * cos(i * tau / n)) for i in range(n)]
    m.loft([ring(*q) for q in R], lambda j, i: ('coral', 'cloth')[j % 2], True)
    m.beam((0, 7.9, 0), (.15, 7.4, .5), .05, 'iron', 3)
    m.beam((0, 7.9, 0), (.15, 7.4, -.5), .05, 'iron', 3)
    for h in (1.5, 3.0) if not far else ():
        m.tube(0, 0, [(h, .13), (h + .7, .13)], 'coral', 5, False, False)


def distpost(label, color):
    """거리 표지(4m): 나무 기둥 둘과 색 판."""
    def make(m):
        for u in (-.9, .9):
            m.beam((u, -.3, -.1), (u, 3.7, -.1), .2, 'wood')
        m.box(0, 1.9, 0, 2.6, 1.5, .14, color, bottom=True)
        m.box(0, 3.4, 0, 2.7, .16, .24, 'woodl', bottom=True)
        text(m, label, 0, 2.65, .085, .092, 'cloth')
        rockat(m, -1.0, 0, .3, (.5, .35, .4), 3)
        rockat(m, .95, 0, .2, (.4, .3, .45), 4)
    return make


def picket(m, far=False):
    """낮은 나무 울타리(12m)."""
    for i in range(0, 7, 3 if far else 1):
        u = -6 + i * 2
        m.beam((u, -.3, 0), (u + .05 * (i % 3 - 1), 2.15 + .15 * (i % 2), 0), .2, ('wooda', 'woodl')[i % 2], 4)
    for h in (1.35, 1.85):
        m.beam((-6, h, .08), (6, h + .05, .08), .12, 'wooda', 4 if not far else 3)


def rocks(seed):
    """갈색 바위 무리와 마른 덤불."""
    def make(m, far=False):
        r = random.Random(seed)
        for i in range(2 if far else 5):
            s = r.uniform(.5, 1.25)
            rockat(m, r.uniform(-1.8, 1.8), .1, r.uniform(-.7, .7), (s, s * .72, s * .85), seed * 11 + i, 1 if far else 2)
        for i in range(1 if far else 5):
            bush(m, r.uniform(-2.2, 2.2), r.uniform(-.2, 1.2), .6, .75, seed + i, 4 if far else 14)
    return make


def shrub(seed, k=1.):
    def make(m, far=False):
        r = random.Random(seed)
        for i in range(1 if far else 4):
            bush(m, (i - 1.5) * .8 * k + r.uniform(-.3, .3) if not far else 0, r.uniform(-.4, .4), (.75 if not far else 1.3) * k, .95 * k * r.uniform(.7, 1.1), seed * 5 + i, 6 if far else 17, ('bush0', 'bush1') if i % 3 else ('bushd', 'bush1'))
        if not far:
            drift(m, .2, 0, 1.6 * k, .9 * k, .12, seed, ('sandd', 'sand'), 9, -.1)
    return make


def saltlump(seed, pink=False):
    """도로 옆 소금 덩이."""
    def make(m, far=False):
        r = random.Random(seed)
        c = ('a_pinkd', 'a_pink') if pink else ('a_shade', 'a_white')
        if not far:
            drift(m, 0, 0, 1.7, 1.1, .4, seed, c, 12)
        for i in range(2 if far else 6):
            s = r.uniform(.35, .8)
            blob(m, r.uniform(-1, 1), .3, r.uniform(-.5, .5), (s, s * .8, s), seed * 3 + i, c, 1 if far else 2, .2 if far else .1)
    return make


# ---- 3. 소금물과 소금 결정 ----
def crystal(m, u, v, r, h, lean, turn, colors, far=False, base=-.2):
    """소금 결정 기둥 하나: 네모에 가까운 각기둥, 비스듬한 머리."""
    n = 4 if far else 6
    at = lambda t, q: [(u + lean[0] * t + q * r * cos(turn + i * tau / n) * (1.12 if i % 2 else .92), base + h * t, v + lean[1] * t + q * r * sin(turn + i * tau / n)) for i in range(n)]
    top = [(p[0], p[1] + h * .1 * sin(turn + i * 1.7), p[2]) for i, p in enumerate(at(.82, .84))]
    tip = [(p[0], p[1] + h * .05 * cos(turn + i * 2.1), p[2]) for i, p in enumerate(at(1.0, .28))]
    m.loft([at(0, 1.05), top, tip], lambda j, i: (colors[0], colors[1]) if j == 0 else colors[1], False, caps=(False, colors[1]))


def crystals(seed, pink=False, k=1.):
    """소금 결정 무리: 크고 작은 결정이 저마다 다른 쪽으로 벌어지고 밑에 소금이 쌓여 있다."""
    def make(m, far=False):
        r = random.Random(seed)
        A = ('a_shade', 'a_white')
        B = ('a_pinkd', 'a_pink')
        drift(m, 0, 0, 3.4 * k, 2.2 * k, .9 * k, seed, A, 7 if far else 11)
        n = 5 if far else 17
        for i in range(n):
            a = i * 2.4 + r.uniform(-.4, .4)
            q = (.35 + 2.0 * (i / n)) * k
            h = (3.3 - 2.2 * (i / n)) * k * r.uniform(.6, 1.25)
            crystal(m, q * cos(a), q * .62 * sin(a), (.8 - .34 * i / n) * k * r.uniform(.75, 1.25), h, (cos(a) * h * r.uniform(.05, .5), sin(a) * h * r.uniform(.05, .4)), r.random() * tau, B if (i % 3 == 1) != pink else A, far)
        for i in range(0 if far else 16):                                  # 흩어진 네모 조각
            a, s = r.random() * tau, r.uniform(.3, .95) * k
            m.box(2.7 * k * cos(a), .1, 1.8 * k * sin(a), s, s * r.uniform(.7, 1.5), s, B[1] if i % 3 == 0 else A[1], turn=r.random() * 3)
    return make


def slab(m, W, D, rise, nu, nv, seed, color='h_salt', edge='h_edge', bump=.12, front=0., u0=0.):
    """도로 쪽으로 조금 기운 넓은 소금판. (앞 가장자리 v=front, 뒤로 갈수록 높다)"""
    r = random.Random(seed)
    g = [[(u0 + -W/2 + W * i / nu + (r.uniform(-1, 1) if 0 < i < nu else 0), (-.35 if j == 0 else rise * (j / nv) ** .85 + r.uniform(-bump, bump)) if 0 < i < nu else -.35, front - D * j / nv + (r.uniform(-1.4, 1.4) if j else r.uniform(-1, 0))) for i in range(nu + 1)] for j in range(nv + 1)]
    g.append([(p[0], -.4, p[2] - 5) for p in g[-1]])
    for j in range(nv + 1):
        for i in range(nu):
            m.quad((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]), edge if j in (0, nv) or i in (0, nu - 1) else color, (0, 1, 0), True)
    at = lambda u, v: rise * max(0, min(1, (front - v) / D)) ** .85
    return at


def flat(seed, color='h_salt'):
    """육각형 균열이 난 소금판(44×30m)."""
    def make(m, far=False):
        slab(m, 44, 28, 3.0, 5 if far else 11, 3 if far else 7, seed, color)
        if not far:
            r = random.Random(seed)
            for i in range(7):
                drift(m, r.uniform(-19, 19), r.uniform(-24, -4), r.uniform(1, 2.6), r.uniform(.7, 1.5), 1.2 + r.uniform(0, 1.6), seed + i, n=8, lift=-.2)
    return make


def pool(seed, col='w_sky'):
    """얕은 소금물 웅덩이(46×30m): 조금 기운 소금판 위 비뚤비뚤한 물, 흰 소금 테."""
    def make(m, far=False):
        r = random.Random(seed)
        at = slab(m, 48, 30, 3.7, 5 if far else 10, 3 if far else 6, seed, bump=.03)
        for u, v, a, b in ((-12, -10, 8.5, 5), (6, -14.5, 9.5, 6.5), (16, -6, 5, 2.8), (-3, -23, 9, 3.6), (-17.5, -21, 4, 3)):
            n = 9 if far else 16
            k = [r.uniform(.8, 1.15) for _ in range(n)]
            P = lambda t, d: [(u + a * t * k[i] * sin(i * tau / n), at(0, v + b * t * k[i] * cos(i * tau / n)) + d, v + b * t * k[i] * cos(i * tau / n)) for i in range(n)]
            m.loft([P(1.16, .06), P(1.05, .34), P(.98, .22)], 'a_white', True)
            m.quad(P(.985, .23), col, (0, 1, 0))
    return make


def pier(m, far=False):
    """소금물 위 나무 전망 다리(16m)와 구경하는 사람."""
    for i in range(3 if far else 9):
        for z in (-1, 1):
            u = -7.6 + i * (7.6 if far else 1.9)
            m.beam((u, -.5, z), (u, 1.6, z), .18, 'woodd')
    m.box(0, .75, 0, 16, .16, 2.3, 'woodl', bottom=True)
    if not far:
        for i in range(26):
            m.box(-7.8 + i * .62, .91, 0, .54, .05, 2.4, ('woodl', 'wood')[i % 3 == 0], bottom=True)
        for z in (-1.05, 1.05):
            rail(m, [(-7.8, .92, z), (7.8, .92, z)], 1.0, 'woodl', 1.95)
        for u, c in ((-4.5, 'coral'), (-3.6, 'sun'), (2.0, 'teal'), (5.4, 'cloth')):
            person(m, u, .95, .2, c, u == 2.0)


# ---- 4. 소금 채취장 ----
def heap(m, u, v, R, H, seed, n=22, colors=('a_shade', 'a_white'), lift=-.3):
    """안식각으로 쌓인 소금 산. 빗물 골이 세로로 난다."""
    r = random.Random(seed)
    k = [1 + .07 * sin(i * 2.3 + seed) + r.uniform(-.05, .05) for i in range(n)]
    L = ((1.06, 0), (.93, .07), (.66, .36), (.36, .68), (.12, .94), (.02, 1))
    rings = [[(u + R * t * (k[i] if t > .2 else 1) * sin(i * tau / n), lift + (H - lift) * y, v + R * t * (k[i] if t > .2 else 1) * cos(i * tau / n)) for i in range(n)] for t, y in L]
    m.loft(rings, lambda j, i: colors[1] if (i % 3 and j) else (colors[0], colors[1]), True)


def saltpile(seed, k=1.):
    def make(m, far=False):
        n = 9 if far else 34
        heap(m, 0, 0, 9.5 * k, 7.2 * k, seed, n)
        heap(m, 8.6 * k, .5, 6.2 * k, 4.6 * k, seed + 1, n)
        heap(m, -8.2 * k, -.8, 5.4 * k, 3.7 * k, seed + 2, n)
        if not far:
            for i in range(6):
                drift(m, -13 * k + i * 5.2 * k, (6.5 + (i % 2) * 1.6) * k, 1.6, 1.1, .8, seed + i, n=7)
    return make


def cones(m, far=False):
    """줄지어 말리는 작은 소금 무더기 열넷."""
    r = random.Random(3)
    for i in range(7):
        for j in range(1 if far else 2):
            heap(m, -13.5 + i * 4.5 + r.uniform(-.4, .4), 1.6 - j * 4.4, 1.45, 1.7 + r.uniform(-.2, .3), i * 2 + j, 5 if far else 18, ('a_shade', 'a_pink' if (i + j) % 5 == 0 else 'a_white'), -.15)


def conveyor(m, far=False):
    """소금 쌓는 컨베이어(27m): 비스듬한 격자보, 벨트, 바퀴 다리, 끝에서 떨어진 소금 산."""
    a, b = Vector((-14, 1.6, 0)), Vector((8.5, 11.2, 0))
    P = lambda t, h=0., z=0.: (a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + h, z)
    for z in (-.75, .75):
        for h in (0, 1.1):
            m.beam(P(0, h, z), P(1, h, z), .16, 'sun')
        k = 6 if far else 16
        for i in range(k):
            m.beam(P(i / k, 0, z), P((i + 1) / k, 1.1, z), .09, 'sun', 3)
            if not far:
                m.beam(P(i / k, 0, z), P(i / k, 1.1, z), .09, 'sun', 3)
    m.quad((P(0, 1.0, -.6), P(0, 1.0, .6), P(1, 1.0, .6), P(1, 1.0, -.6)), 'char', (0, 1, 0))
    m.quad((P(.02, 1.08, -.32), P(.02, 1.08, .32), P(.99, 1.08, .32), P(.99, 1.08, -.32)), 'a_white', (0, 1, 0))
    m.box(-14.6, .2, 0, 3.0, 2.6, 3.0, 'c_teal')
    m.loft([[(-14.6 + x * k, h, z * k) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for k, h in ((1.4, 2.8), (2.3, 4.3))], 'c_teal', False)
    m.quad(((-16.7, 4.0, -2.1), (-12.5, 4.0, -2.1), (-12.5, 4.0, 2.1), (-16.7, 4.0, 2.1)), 'a_white', (0, 1, 0))
    for t, w in ((.36, 1.6), (.7, 2.2)):
        p = P(t)
        for z in (-1, 1):
            m.beam((p[0], p[1], z * .75), (p[0] - .6, .6, z * w), .22, 'ironl')
            m.beam((p[0], p[1], z * .75), (p[0] + 1.3, .6, z * w), .22, 'ironl')
            wheel(m, p[0] + .4, .55, z * w, .55, .35, 8 if far else 12)
        m.beam((p[0], 1.2, -w), (p[0], 1.2, w), .16, 'ironl')
    m.box(9.0, 10.8, 0, 1.6, 1.7, 2.0, 'c_teal', bottom=True)
    if not far:
        m.beam((9.2, 10.8, 0), (9.6, 7.2, 0), .55, 'a_white', 5)
        rail(m, [P(.05, .1, 1.35), P(.95, .1, 1.35)], 1.0, 'cloth', 2.4)
        m.quad((P(.05, .1, .8), P(.05, .1, 1.4), P(.95, .1, 1.4), P(.95, .1, .8)), 'ironl', (0, 1, 0))
        person(m, -12.2, 0, 2.6, 'coral', hat='sun')
    heap(m, 9.8, 0, 8.6, 7.4, 31, 9 if far else 34)


def dumper(m, far=False):
    """소금 나르는 덤프트럭(8m)."""
    m.box(0, .85, 0, 7.6, .35, 1.5, 'iron', bottom=True)
    m.box(2.9, .9, 0, 1.9, 2.1, 2.5, 'sun', 0 if far else .14, bottom=True)
    m.quad(((3.87, 1.95, -1.0), (3.87, 1.95, 1.0), (3.87, 2.75, 1.0), (3.87, 2.75, -1.0)), ('p_pane', 'p_sky'), (1, 0, 0))
    m.box(3.9, 1.0, 0, .15, .5, 2.3, 'char', bottom=True)
    q = lambda k, h, s=0: [(-1.3 + x * (2.7 + k) + s * (x > 0), h, z * (1.1 + k * .5)) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    m.loft([q(0, 1.2), q(.35, 2.7)], 'sun', False, caps=('iron', False))
    heap(m, -1.4, 0, 1.45, 3.5, 5, 7 if far else 12, lift=2.2)
    heap(m, -2.5, 0, 1.2, 3.2, 6, 7 if far else 10, lift=2.2)
    for s in (-1, 1):
        m.quad(((2.2, 2.0, s * 1.27), (3.6, 2.0, s * 1.27), (3.6, 2.75, s * 1.27), (2.2, 2.75, s * 1.27)), ('p_pane', 'p_sky'), (0, 0, s))
        for u in (-3.0, -1.7, 2.8):
            wheel(m, u, .62, s * 1.02, .62, .42, 8 if far else 12, 'sun', s)
        if not far:
            for i in range(5):
                m.box(-3.6 + i * 1.15, 1.3, s * 1.24, .14, 1.3, .16, 'woodl', bottom=True)


def loader(m, far=False):
    """바퀴 굴착 적재기(7m)."""
    m.box(-1.2, .8, 0, 2.9, 1.3, 1.7, 'coral', 0 if far else .12, bottom=True)
    m.box(.7, .8, 0, 1.4, .7, 1.5, 'coral', bottom=True)
    m.box(-.3, 2.1, 0, 1.5, 1.45, 1.4, ('p_pane', 'p_sky'))
    m.box(-.3, 3.5, 0, 1.8, .16, 1.7, 'coral', bottom=True)
    for z in (-.7, .7):
        m.beam((.7, 1.6, z), (2.9, .9, z), .24, 'coral')
    B = [(2.7, .25), (4.1, .2), (3.6, .1), (2.7, .1)]
    m.loft([[(2.7, .2, z), (4.2, .15, z), (3.9, 1.0, z), (2.8, 1.4, z)] for z in (-1.4, 1.4)], 'ironl', False, caps=('ironl', 'ironl'))
    heap(m, 3.4, 0, 1.0, 1.75, 8, 8, lift=.8)
    for s in (-1, 1):
        for u in (-1.6, 1.4):
            wheel(m, u, .78, s * 1.05, .78, .5, 8 if far else 12, 'sun', s)
    if not far:
        m.tube(-2.0, .4, [(2.1, .09), (3.0, .09)], 'iron', 6)
        m.box(-.3, 3.66, 0, .3, .2, .3, 'g_lamp')


def saltmill(m, far=False):
    """소금 풍차(14m): 둥근 회벽 탑, 갈색 고깔지붕, 천 날개 여섯."""
    n = 9 if far else 18
    m.tube(0, 0, [(-.4, 3.5), (.5, 3.4), (.55, 3.2), (4.6, 2.75), (4.7, 2.95), (5.0, 2.95), (5.05, 2.65), (8.6, 2.3), (8.7, 2.6), (8.95, 2.6)], lambda j, i: 'conc' if j < 2 else 'woodd' if j in (4, 5, 8) else 'cloth', n, True)
    m.tube(0, 0, [(8.9, 2.9), (10.4, 1.5), (11.9, .1)], lambda j, i: ('rust', 'roofw')[i % 2], n, False)
    for h, a in ((1.0, 0), (5.6, .5), (5.6, -.9), (2.4, 1.2)):
        c, s = sin(a), cos(a)
        r = 3.22 if h < 1.5 else 2.98 if h < 4 else 2.6
        w, H = (.65, 2.2) if h == 1.0 else (.45, 1.0)
        m.quad([(c * r + s * x, h - .55 + y, s * r - c * x) for x, y in ((-w, 0), (w, 0), (w, H), (-w, H))], 'woodd' if h == 1.0 else ('p_pane', 'p_sky'), (c, 0, s))
    y, z = 8.0, 3.35
    m.beam((0, y, 1.8), (0, y, z + .5), .4, 'woodd', 6)
    R = 6.4
    for i in range(6):
        a = i * tau / 6 + .22
        c, s = cos(a), sin(a)
        m.beam((0, y, z), (R * c, y + R * s, z), .15, 'woodd')
        e = a + tau / 6 * .72
        m.quad(((1.3 * c, y + 1.3 * s, z + .03), (R * .97 * c, y + R * .97 * s, z + .03), (R * .62 * cos(e), y + R * .62 * sin(e), z + .5)), 'cloth' if i % 2 else 'clothd', (0, 0, 1))
        if not far:
            q = a + tau / 6
            m.beam((R * c, y + R * s, z), (R * cos(q), y + R * sin(q), z), .04, 'wooda', 3)
    if not far:
        drift(m, -2.5, 2.4, 2.4, 1.2, .8, 4)
        drift(m, 3.0, 1.6, 1.8, 1.2, .6, 5)


def windpump(m, far=False):
    """물 퍼 올리는 풍차(12m): 격자 다리, 많은 날개, 꼬리 판, 물탱크."""
    lattice(m, 0, 0, 3.0, .5, -.2, 10.2, 5 if not far else 2, 's_rust', .1, far)
    n = 8 if far else 16
    for i in range(n):
        a = i * tau / n
        t = tau / n * .36
        P = lambda r, q, d: (r * cos(a + q), 10.6 + r * sin(a + q), .7 + d)
        m.quad((P(.55, -t, 0), P(.55, t, .12), P(1.95, t, .22), P(1.95, -t, -.05)), 's_tin' if i % 4 else 'coral')
    m.beam((0, 10.6, .7), (0, 10.6, -1.8), .13, 's_rust', 4)
    m.quad(((0, 10.2, -1.6), (0, 11.0, -1.6), (0, 11.5, -3.3), (0, 9.8, -3.3)), 'coral')
    m.tube(3.6, .2, [(-.2, 1.6), (1.9, 1.6), (1.9, 1.45), (1.7, 1.45)], ('c_rustd', 'c_rust'), 8 if far else 14, True, False)
    m.quad(ring_at(3.6, .2, 1.46, 1.72, 8 if far else 14), 'w_teal', (0, 1, 0))
    if not far:
        ladder(m, 0, 1.35, .2, 9.6, (0, 1), 's_rust')
        pipe(m, [(0, .2, 0), (0, 2.3, 0), (2.5, 2.3, .2)], .09, 's_rust', 6)


def ponds(cols):
    """증발 연못(52×44m): 뒤로 갈수록 조금씩 높아지는 네모 연못, 흰 소금 둑."""
    def make(m, far=False):
        W, rows = 52, (8.5, 9.5, 10.5, 11.5)
        v, h = 0., 0.
        for j, d in enumerate(rows):
            n = (3, 2, 3, 2)[j]
            rise = .78 + .2 * j
            for i in range(n):
                a, b = -W/2 + W * i / n + .7, -W/2 + W * (i + 1) / n - .7
                c = cols[(i * 2 + j) % len(cols)]
                m.quad(((a, h + .1, v - .8), (b, h + .1, v - .8), (b, h + rise, v - d + .5), (a, h + rise, v - d + .5)), c, (0, 1, 0))
                for e in ((-W/2 + W * i / n,) if i else ()):             # 가운데 둑
                    m.loft([[(e - .85, y - .3, z), (e - .4, y + .42, z), (e + .4, y + .42, z), (e + .85, y - .3, z)] for z, y in ((v - .4, h), (v - d, h + rise))], ('a_shade', 'a_white'), True, closed=False, out=(0, 1, 0))
            for z, y in ((v, h),):                                          # 앞 둑
                m.loft([[(e, y - .75, z + 1.0), (e, y + .42, z + .25), (e, y + .42, z - .45), (e, y - .1, z - 1.0)] for e in ((-W/2, -W/6, W/6, W/2) if not far else (-W/2, W/2))], ('a_shade', 'a_white'), True, closed=False, out=(0, 1, .4))
            if not far and j % 2 == 0:
                for i in range(4):
                    drift(m, -W/2 + 6 + i * 12 + j * 1.5, v - .1, 1.3, .8, h + 1.0, i + j * 5, n=7, lift=h - .2)
            v, h = v - d, h + rise
        for e in (-W/2, W/2):
            m.loft([[(e - 1.3, -.4, z), (e - .4, y + .42, z), (e + .4, y + .42, z), (e + 1.3, -.4, z)] for z, y in ((.8, 0), (v, h))], ('a_shade', 'a_white'), True, closed=False, out=(0, 1, 0))
        m.quad(((-W/2 - 1, h + .4, v), (W/2 + 1, h + .4, v), (W/2 + 1, -.4, v - 6), (-W/2 - 1, -.4, v - 6)), 'a_shade', (0, 1, -1))
    return make


def works(m, far=False):
    """소금 공장(26m): 녹슨 골함석 창고, 높은 분쇄 탑, 깔때기 통, 소금 더미."""
    m.box(0, -.4, 0, 24, .8, 11.6, 'conc')
    m.box(-2, .4, 0, 19, 5.2, 11, 'c_tin')
    for s in (-1, 1):
        m.quad(((-12, 5.5, s * 6.0), (8, 5.5, s * 6.0), (8, 8.0, 0), (-12, 8.0, 0)), 'c_rust', (0, 1, s * .5))
        m.quad(((-11.5, 5.6, 5.5), (-11.5, 5.6, -5.5), (-11.5, 7.8, 0)) if s < 0 else ((7.5, 5.6, 5.5), (7.5, 5.6, -5.5), (7.5, 7.8, 0)), 'c_cream', (s, 0, 0))
    m.box(9.2, .4, -.8, 5.4, 10.2, 7, 'c_teal')
    m.quad(((6.2, 10.4, 3.1), (12.2, 10.4, 3.1), (12.2, 12.0, -.8), (6.2, 12.0, -.8)), 'c_rustd', (0, 1, 1))
    m.quad(((6.2, 10.4, -4.7), (12.2, 10.4, -4.7), (12.2, 12.0, -.8), (6.2, 12.0, -.8)), 'c_rustd', (0, 1, -1))
    for x, s in ((6.5, -1), (11.9, 1)):
        m.quad(((x, 10.5, 2.7), (x, 10.5, -4.3), (x, 11.9, -.8)), 'c_teal', (s, 0, 0))
    f = Wall(m, 'f', -2, 5.5)
    f.rect(-5.5, .4, 4.2, 4.0, .05, 'char')
    f.rect(2.6, .4, 4.2, 4.0, .05, 'c_teal')
    for a in (-1.6, 6.4, 8.2, -8.7):
        f.rect(a, 2.7, 1.2, 1.1, .05, ('p_pane', 'p_sky'))
    t = Wall(m, 'f', 9.2, 2.7)
    for y in (3.4, 6.6):
        for a in (-1.5, 0, 1.5):
            t.rect(a, y, .9, 1.2, .05, ('p_pane', 'p_sky'))
    text(m, 'SALT WORKS', 9.2, 9.35, 2.78, .085, 'cloth')
    heap(m, -7.5, 6.2, 2.3, 2.1, 12, 8 if far else 13, lift=-.1)
    pipe(m, [(6.6, 9.0, 1.4), (3.4, 8.6, 1.4), (1.0, 7.0, 1.4)], .35, 's_rust', 6 if far else 9)
    if not far:
        for i in range(10):
            f.bar(-9.2 + i * 2.05, .4, .14, 5.1, .12, 'c_rustd')
        for u in (-8, -4, 0, 4):
            m.box(u, 7.7, 0, 1.4, .9, 1.4, 's_tin')
        for u, c in ((-3.8, 'coral'), (-10.5, 'teal'), (1.2, 'sun')):
            person(m, u, 0, 7.3, c, hat='sun')
        for j in range(3):
            for i in range(4 - j):
                m.box(3 + i * 1.1 + j * .5, .05 + j * .45, 7.0, 1.0, .42, .7, 'cloth', .08, bottom=True)
        ladder(m, 12.0, .5, .3, 10.4, (1, 0), 's_rust')


def tankhut(m, far=False):
    """물탱크 탑(9m)."""
    lattice(m, 0, 0, 3.6, 3.0, -.2, 5.2, 2, 'woodd', .2, far)
    m.box(0, 5.2, 0, 4.6, .25, 4.6, 'wood', bottom=True)
    m.tube(0, 0, [(5.45, 2.0), (8.4, 1.9), (8.5, 2.2), (9.6, .1)], lambda j, i: ('wood', 'woodl')[i % 2] if j == 0 else 'c_rust', 8 if far else 16, False)
    if not far:
        for h in (5.9, 6.9, 7.9):
            m.tube(0, 0, [(h, 2.02), (h + .12, 2.02)], 'iron', 16, False, False)
        pipe(m, [(0, 5.3, 1.2), (0, 3.2, 1.2), (0, 2.8, 2.6)], .14, 's_rust', 6)


def polebody(m, far=False):
    m.tube(0, 0, [(-.4, .19), (8.6, .12)], ('woodd', 'wooda'), 4 if far else 6)
    m.beam((0, 7.9, -1.15), (0, 7.9, 1.15), .16, 'wooda')
    if not far:
        m.beam((0, 7.2, .1), (0, 7.85, .8), .07, 'iron', 3)
        m.beam((0, 7.2, -.1), (0, 7.85, -.8), .07, 'iron', 3)
        for z in (-1.0, 0, 1.0):
            m.tube(0, z, [(7.98 + .6 * (z == 0), .05), (8.1 + .6 * (z == 0), .1), (8.22 + .6 * (z == 0), .05)], 'sky', 5, False)


def pole(m, far=False):
    """전신주와 다음 기둥까지(+u 40m) 늘어진 전선 셋."""
    polebody(m, far)
    n = 3 if far else 8
    for z, h in ((-1.0, 8.15), (0, 8.75), (1.0, 8.15)):
        P = [(40 * i / n, h - 1.15 * 4 * (i / n) * (1 - i / n), z) for i in range(n + 1)]
        for a, b in zip(P, P[1:]):
            m.beam(a, b, .045 if not far else .07, 'char', 3)


def telescope(m, far=False):
    """대표 상징물: 버려진 전파 망원경(접시 지름 34m, 높이 약 40m). 콘크리트 받침, 돌림대, 갈빗대, 녹 자국."""
    n = 16 if far else 36
    m.tube(0, 0, [(-1, 11), (1.2, 10.6), (1.3, 9.8), (4.4, 9.4), (4.6, 9.9), (5.2, 9.9)], lambda j, i: 'concd' if j == 3 else 'conc', n, True)
    for i in range(0 if far else 9):
        a = i * tau / 9 + .15
        c, s = sin(a), cos(a)
        m.quad([(c * 9.75 + s * x, y, s * 9.75 - c * x) for x, y in ((-.9, 1.8), (.9, 1.8), (.9, 3.6), (-.9, 3.6))], 'char', (c, 0, s))
    m.tube(0, 0, [(5.2, 7.2), (6.4, 7.2)], 's_rust', n)
    ty = 20.5
    for s in (-1, 1):                                                       # 돌림대: 양옆 세모 다리
        for z in (-6, 6):
            m.beam((s * 6.4, 6.2, z), (s * 7.0, ty, 0), .95, 's_white')
            if not far:
                m.beam((s * 6.5, 10, z * .75), (s * 6.8, 14.5, -z * .4), .35, 's_white')
        m.beam((s * 6.4, 6.4, -6), (s * 6.4, 6.4, 6), .8, 's_white')
        m.box(s * 7.0, ty - 1.4, 0, 2.0, 2.8, 2.8, 's_rust', bottom=True)
    m.beam((-6.4, 6.4, 6), (6.4, 6.4, 6), .8, 's_white')
    m.beam((-6.4, 6.4, -6), (6.4, 6.4, -6), .8, 's_white')
    k = mark(m)
    R, f = 17, 13.0
    y = lambda r: ty + 3.2 + r * r / (4 * f)
    q = 4 if far else 7
    rad = [1.2 + (R - 1.2) * i / q for i in range(q + 1)]
    ph = lambda i: i * tau / n
    ring = lambda r, d: [(r * sin(ph(i)), y(r) + d, r * cos(ph(i))) for i in range(n)]
    r0 = random.Random(8)
    worn = {(j, i) for j in range(q) for i in range(n) if r0.random() < .1}
    m.loft([ring(r, 0) for r in rad], lambda j, i: 's_rust' if (j, i) in worn else 's_dish' if (i // 2 + j) % 2 else 's_white', False, closed=True, caps=('s_tin', False))
    m.loft([ring(r, -.35) for r in rad], 's_tin', False)
    m.loft([ring(R, -.45), ring(R + .25, .1)], 's_white', False)
    for i in range(8 if far else 18):                                       # 뒤쪽 갈빗대
        a = i * tau / (8 if far else 18)
        c, s = sin(a), cos(a)
        m.beam((c * 2.2, ty + .6, s * 2.2), (c * 9.5, y(9.5) - 1.9, s * 9.5), .26, 's_tin', 3)
        m.beam((c * 9.5, y(9.5) - 1.9, s * 9.5), (c * (R - .4), y(R) - .5, s * (R - .4)), .22, 's_tin', 3)
        if not far:
            m.beam((c * 9.5, y(9.5) - 1.9, s * 9.5), (c * 8.0, y(8) - .3, s * 8.0), .16, 's_tin', 3)
            m.beam((c * 5.4, ty + 1.2, s * 5.4), (c * 12.5, y(12.5) - .3, s * 12.5), .16, 's_tin', 3)
    m.tube(0, 0, [(ty - 1.5, 2.6), (ty + 2.6, 3.4), (ty + 3.2, 3.0)], 's_rust', 12)
    m.beam((-6.6, ty, 0), (6.6, ty, 0), 1.5, 's_rust', 8)
    for i in range(3):                                                       # 앞쪽 세 다리와 수신기
        a = i * tau / 3 + .5
        m.beam((sin(a) * 12, y(12), cos(a) * 12), (sin(a) * .9, ty + 3.2 + f, cos(a) * .9), .3, 's_white', 4)
    m.tube(0, 0, [(ty + 2.4 + f, .9), (ty + 3.2 + f, 1.5), (ty + 4.6 + f, 1.4)], 's_rust', 10)
    m.box(0, ty - 5.5, 0, 5.0, 4.0, 3.0, 'concd', bottom=True)
    turned(m, k, (0, ty, 0), roll=.92)
    m.box(-14, -.4, 5, 7, 3.6, 5, 'cloth')
    m.box(-14, 3.2, 5, 7.6, .3, 5.6, 'c_rust', bottom=True)
    Wall(m, 'f', -14, 7.5).rect(0, 1.3, 4.6, 1.1, .04, ('p_pane', 'p_sky'))
    for i in range(3 if far else 7):
        a = i * .9 + .3
        drift(m, 11.6 * sin(a), 11.6 * cos(a), 3.4, 2.4, 1.4, i, n=8)


# ---- 5. 묻힌 화물 열차 ----
def oldcar(kind):
    """소금에 반쯤 묻힌 낡은 화차. 기울고 녹슬고 널이 빠졌다."""
    def make(m, far=False):
        r = random.Random({'box': 1, 'hopper': 2, 'tank': 3, 'flat': 4}[kind])
        L = 11.2
        m.box(0, 1.1, 0, L, .32, 2.7, 'rustd', bottom=True)
        bogies(m, L, far)
        if kind == 'box':
            m.box(0, 1.42, 0, L, 2.8, 2.7, 'c_rust', bottom=True)
            for s in (-1, 1):
                m.quad(((-L/2, 4.2, s * 1.45), (L/2, 4.2, s * 1.45), (L/2, 4.7, 0), (-L/2, 4.7, 0)), 'c_rustd', (0, 1, s * .3))
                w = Wall(m, 'f' if s > 0 else 'b', 0, s * 1.35)
                w.rect(.2, 1.5, 2.6, 2.55, .04, 'char')
                w.rect(3.4, 2.9, 1.5, .5, .05, 'cloth')
                if not far:
                    w.bar(-1.9, 1.5, 1.7, 2.5, .12, 'rustl')
                    for i in range(8):
                        w.bar(-5.3 + i * 1.5 + (.4 if 2 < i < 5 else 0), 1.42, .13, 2.75, .12, 'rustd')
        elif kind == 'hopper':
            q = lambda k, h, z: [(x * k, h, y * z) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            m.loft([q(3.6, 1.3, .8), q(5.4, 2.4, 1.35), q(5.5, 3.9, 1.4)], lambda j, i: ('rust', 'rustl')[j], False)
            m.quad(q(5.4, 3.5, 1.33), 'a_white', (0, 1, 0))
            heap(m, -1.6, 0, 1.3, 4.5, 3, 7 if far else 11, lift=3.4)
            heap(m, 1.9, 0, 1.3, 4.3, 4, 7 if far else 11, lift=3.4)
            if not far:
                for s in (-1, 1):
                    for i in range(8):
                        m.box(-5 + i * 1.43, 2.4, s * 1.42, .14, 1.5, .14, 'rustd', bottom=True)
                    m.box(0, 3.85, s * 1.42, 11, .16, .18, 'rustd', bottom=True)
        elif kind == 'tank':
            n = 8 if far else 14
            ring = lambda u, k: [(u, 2.7 + k * cos(i * tau / n), k * sin(i * tau / n)) for i in range(n)]
            m.loft([ring(u, k) for u, k in ((-5.3, .3), (-5.0, 1.0), (-4.5, 1.32), (-1.2, 1.32), (1.2, 1.32), (4.5, 1.32), (5.0, 1.0), (5.3, .3))], lambda j, i: 'rustl' if j == 3 else 'rust', True, caps=('rust', 'rust'))
            m.tube(0, 0, [(3.9, .5), (4.5, .5)], 'rustd', n, False)
            if not far:
                for u in (-3.2, 3.2):
                    m.loft([ring(u - .1, 1.37), ring(u + .1, 1.37)], 'rustd', False)
                ladder(m, 1.4, 1.4, 1.2, 4.2, (0, 1), 'rustd')
        else:
            for i in range(0 if far else 9):
                if i not in (3, 6):
                    m.box(-4.9 + i * 1.22, 1.42, 0, 1.1, .1, 2.6, 'wooda', bottom=True)
            for i in range(4):
                m.box(-3.6 + i * 2.2, 1.5, (-.3, .4)[i % 2], 1.6, 1.1 + .3 * (i % 2), 1.5, ('wood', 'woodl')[i % 2])
        roll, pitch, sink = {'box': (.13, .06, -.55), 'hopper': (-.1, -.07, -.45), 'tank': (.18, .08, -.6), 'flat': (-.08, .12, -.2)}[kind]
        turned(m, 0, (0, 0, 0), roll, 0, pitch, (0, sink, 0))
        for i in range(4 if far else 9):                                    # 바람에 밀려 쌓인 소금
            u = -6.2 + i * (12.4 / (3 if far else 8))
            drift(m, u, 1.5 * (1 if i % 2 else -1) + r.uniform(-.3, .3), r.uniform(1.8, 3.0), r.uniform(1.4, 2.1), r.uniform(.6, 1.5), i, ('a_dirty', 'a_white'), 7 if far else 9)
    return make


def oldloco(m, far=False):
    """소금에 묻힌 증기 기관차(13m)."""
    n = 9 if far else 18
    ring = lambda u, k, h=2.75: [(u, h + k * cos(i * tau / n), k * sin(i * tau / n)) for i in range(n)]
    m.box(0, 1.15, 0, 12.4, .35, 2.4, 'rustd', bottom=True)
    m.loft([ring(u, k) for u, k in ((-2.2, 1.2), (1.4, 1.12), (3.8, 1.12), (3.85, 1.2), (5.5, 1.2), (5.6, .9), (5.75, .2))], lambda j, i: 'char' if j > 2 else 'rust', True, caps=('char', 'char'))
    m.tube(4.6, 0, [(3.8, .38), (5.0, .32), (5.1, .55), (5.4, .55)], 'char', n // 2 + 2, False)
    m.tube(2.2, 0, [(3.7, .5), (4.4, .45), (4.65, .15)], 's_rust', 10)
    m.tube(.2, 0, [(3.7, .55), (4.3, .5), (4.6, .15)], 'rustl', 10)
    m.box(-3.7, 1.5, 0, 2.9, 1.7, 2.7, 'rust')
    m.box(-3.7, 4.3, 0, 3.7, .22, 3.1, 'rustd', bottom=True)
    for a in (-5.0, -2.4):
        for b in (-1.25, 1.25):
            m.box(a, 3.2, b, .3, 1.1, .3, 'rust')
    m.box(6.2, .9, 0, .25, .6, 2.6, 'coral', bottom=True)
    for s in (-1, 1):
        for u, k in ((-2.6, .85), (-.7, .85), (1.2, .85), (3.3, .5), (4.7, .5)):
            wheel(m, u, k, s * .95, k, .22, 9 if far else 16, 'rustl', s)
        m.beam((-2.6, .95, s * 1.12), (1.2, .95, s * 1.12), .16, 's_rust')
        m.box(4.6, 1.0, s * 1.35, 1.6, .8, .7, 'rust', bottom=True)
        if not far:
            m.beam((1.2, .95, s * 1.18), (4.0, 1.4, s * 1.3), .12, 's_rust')
            rail(m, [(-2, 3.4, s * 1.25), (5.2, 3.4, s * 1.25)], .25, 'rustd', 2.4, mid=False)
    if not far:
        for u in (-1.0, .9, 2.9):
            m.loft([ring(u - .07, 1.2), ring(u + .07, 1.2)], 'rustd', False)
        m.loft([[(5.75 + d, 2.75 + .42 * cos(i * tau / 10), .42 * sin(i * tau / 10)) for i in range(10)] for d in (0, .2)], 'rustd', False, caps=(False, 'g_lamp'))
    turned(m, 0, (0, 0, 0), -.09, 0, .07, (0, -.45, 0))
    r = random.Random(6)
    for i in range(4 if far else 10):
        u = -6.6 + i * (13.5 / (3 if far else 9))
        drift(m, u, 1.5 * (1 if i % 2 else -1), r.uniform(1.8, 2.8), r.uniform(1.3, 2.0), r.uniform(.5, 1.3), i + 20, ('a_dirty', 'a_white'), 7 if far else 9)


def oldrail(m, far=False):
    """소금에 묻히다 만 철로(12m)."""
    r = random.Random(2)
    for i in range(6 if far else 14):
        u = -5.6 + i * (11.2 / (5 if far else 13))
        m.box(u, -.1, r.uniform(-.1, .1), .26, .22 + r.uniform(-.06, .05), 2.5, 'wooda')
    for z in (-.75, .75):
        m.beam((-6, .2, z), (6, .2, z), .14, 'rust')
    for i in range(3):
        drift(m, r.uniform(-5, 5), r.uniform(-.8, .8), 1.6, 1.3, .3, i + 40, ('a_dirty', 'a_white'), 7)


def crag(m, u, v, ru, rv, H, seed, n, far, base=-.4):
    """모난 바위 한 덩이: 옆면이 세로로 갈라지고 꼭대기는 비스듬히 잘렸다."""
    q = random.Random(seed)
    a0, k = q.random() * tau, [q.uniform(.72, 1.22) for _ in range(n)]
    lean, tip = (q.uniform(-.16, .16) * H, q.uniform(-.1, .1) * H), (q.uniform(-.3, .3), q.uniform(-.2, .2))
    L = ((1.12, 0), (1.0, .3), (.86, .72), (.55, 1.0)) if not far else ((1.1, 0), (.95, .5), (.55, 1.0))
    def ring(t, y):
        out = []
        for i in range(n):
            c, d = sin(a0 + i * tau / n), cos(a0 + i * tau / n)
            j = k[i] if t < 1.05 else (k[i] + 1) / 2
            out.append((u + ru * t * j * c + lean[0] * y, base + H * y * (1 + (tip[0] * c + tip[1] * d) * y * .5) * (1 + .1 * (k[(i * 3) % n] - 1)), v + rv * t * j * d + lean[1] * y))
        return out
    m.loft([ring(*l) for l in L], lambda j, i: ('rock1', 'rock2') if (i + j) % 3 else ('rock0', 'rock1'), False, caps=(False, 'rock2'))


def island(seed, k=1.):
    """소금 평원의 바위 섬(20m): 모난 바위 무리, 마른 덤불, 밑동에 쌓인 소금."""
    def make(m, far=False):
        r = random.Random(seed)
        n = 7 if far else 9
        for i, (u, v, w, d, h) in enumerate(((0, 0, 3.6, 3.0, 6.2), (-4.4, .6, 3.2, 2.6, 4.0), (4.0, -.4, 3.0, 2.8, 4.6), (-7.6, .2, 2.2, 2.0, 2.3), (7.2, .8, 2.4, 2.0, 2.6), (1.8, 2.8, 2.2, 1.6, 2.2), (-2.4, 3.0, 1.7, 1.4, 1.5))):
            crag(m, u * k, v * k, w * k, d * k, h * k * r.uniform(.85, 1.15), seed * 13 + i, n, far)
        for i in range(3 if far else 9):
            a = r.random() * tau
            rockat(m, 9.4 * k * sin(a), .1, 4.6 * k * cos(a) + .6, (1.0 * k, .7 * k, .9 * k), seed * 9 + i)
        for i in range(4 if far else 12):
            a = r.random() * tau
            bush(m, 8.6 * k * sin(a), 5.0 * k * abs(cos(a)) + .4, .8, 1.0, seed + i, 5 if far else 8)
        for i in range(4 if far else 10):
            a = i * tau / (4 if far else 10)
            drift(m, 8.6 * k * sin(a), 4.8 * k * cos(a), 2.8, 1.8, .6, seed + i, ('a_shade', 'a_white'), 7)
    return make


# ---- 작은 장식 ----
def stakes(m):
    """측량 말뚝과 붉은 리본."""
    for i, (u, v) in enumerate(((-2.2, 0), (0, .2), (2.1, -.1))):
        m.beam((u, -.2, v), (u + .06 * (i - 1), 2.5, v), .1, 'woodl', 4)
        m.box(u + .06 * (i - 1), 2.2, v, .16, .28, .16, 'coral', bottom=True)
        m.quad(((u + .1, 2.45, v), (u + .1, 2.2, v), (u + 1.0, 2.05, v + .15), (u + .95, 2.36, v + .1)), 'coral')


def bags(m):
    """소금 자루 더미."""
    r = random.Random(3)
    for j in range(3):
        for i in range(4 - j):
            m.box(-1.6 + i * 1.08 + j * .54, j * .42 - .02, r.uniform(-.1, .1), 1.0, .42, .7, ('cloth', 'clothd')[(i + j) % 2], .1, bottom=True, turn=r.uniform(-.12, .12))
    m.beam((2.0, 0, .3), (1.5, 1.6, 0), .07, 'woodl', 4)


def cart(m):
    """소금 나르는 낡은 손수레."""
    m.box(0, .55, 0, 2.2, .12, 1.2, 'wood', bottom=True)
    for s in (-1, 1):
        m.box(0, .67, s * .56, 2.2, .5, .08, 'woodl', bottom=True)
        wheel(m, -.3, .5, s * .72, .5, .1, 10, 'woodl', s)
        m.beam((1.0, .6, s * .4), (2.3, .15, s * .35), .08, 'woodd', 4)
    m.box(-1.06, .67, 0, .08, .5, 1.1, 'woodl', bottom=True)
    heap(m, -.1, 0, .85, 1.35, 4, 9, lift=.6)


# ---- 먼 배경 ----
def range_(seed, H, lo, mid, hi, W=360, n=18, deep=95):
    """먼 산줄기. 앞뒤로 엇갈린 능선과 골짜기 면."""
    def make(m):
        r = random.Random(seed)
        env = lambda x: max(0, 1 - abs(x) ** 2.6)
        X = [-1 + 2 * i / n for i in range(n + 1)]
        crest = [(x * W/2, -3 + H * env(x) * (.55 + .27 * sin(x * 3.6 + seed) + .1 * sin(x * 9.3 + seed * 2) + r.uniform(0, .1)), r.uniform(-10, 10)) for x in X]
        def row(f, z, j):
            return [(u + r.uniform(-.3, .3) * W / n, -3 + (h + 3) * f * (1 + .28 * sin(i * 1.1 + seed + 1.5) * (1 - f)) * r.uniform(.88, 1.1), z + (9 * sin(i * 1.1 + seed) + r.uniform(-4, 4)) * j) for i, (u, h, _) in enumerate(crest)]
        rows = [crest] + [row(f, z, j) for f, z, j in ((.84, 9, .4), (.68, 22, .8), (.5, 36, .9), (.32, 52, 1), (.15, 72, 1))] + [[(u, -3, deep + r.uniform(-8, 8)) for u, _, _ in crest]]
        for j, (a, b) in enumerate(zip(rows[1:], rows)):
            c = ((mid, hi), (mid, hi), (mid, mid), (lo, mid), (lo, lo), (lo, lo))[j]
            for i in range(n):
                t = ((a[i], a[i + 1], b[i]), (a[i + 1], b[i + 1], b[i])) if (i + j) % 2 else ((a[i], a[i + 1], b[i + 1]), (a[i], b[i + 1], b[i]))
                for q in t:
                    if (Vector(q[1]) - Vector(q[0])).cross(Vector(q[2]) - Vector(q[0])).length > 1:
                        m.quad(q, c, (0, .4, 1))
    return make


PAIRS = dict(garage=raised(garage, .55, 20.8, 8.6, 'wooda'), marquee=marquee, stand=stand, ministand=ministand, timing=timing, speedboard=speedboard, camper=camper, silver=silver, hauler=hauler, crowd=raised(crowd, .7, 12, 3.6, 'wood'),
             watchtower=watchtower, windsock=windsock, picket=picket, rocka=rocks(1), rockb=rocks(5), flata=flat(3), flatb=flat(8, 'h_pink'), pool=pool(4), poolb=pool(9, 'w_teal'), pier=pier,
             crystala=crystals(2), crystalb=crystals(7, True, 1.25), crystalc=crystals(13, False, .7), pile=saltpile(2), pileb=saltpile(6, .72), cones=cones, conveyor=conveyor, dumper=dumper, loader=loader,
             saltmill=saltmill, windpump=windpump, pondsa=ponds(('w_pink', 'w_teal', 'w_rose')), pondsb=ponds(('w_teal', 'w_sky', 'w_pink', 'w_deep')), works=works, tankhut=tankhut, pole=pole, telescope=telescope,
             oldbox=oldcar('box'), oldhopper=oldcar('hopper'), oldtank=oldcar('tank'), oldflat=oldcar('flat'), oldloco=oldloco, oldrail=oldrail, islanda=island(3), islandb=island(11, .62),
             lumpa=saltlump(3), lumpb=saltlump(8), lumpc=saltlump(5, True), shruba=shrub(1), shrubb=shrub(6, 1.35))
TRIM = dict(flag=flag, feather=feather, twinlamp=twinlamp, crew=raised(crew, 1.0, 4.2, 2.4, 'woodl', .3), gear=raised(gear, .85, 5.4, 1.5, 'wood'), stakes=stakes, bags=raised(bags, .8, 5.0, 1.6, 'wooda'), cart=raised(cart, 1.0, 3.6, 2.4, 'a_white'), polend=polebody,
            dista=distpost('KM 0.3', 'teal'), distb=distpost('KM 0.4', 'navy'), distc=distpost('KM 1', 'teal'), distd=distpost('KM 2', 'coral'))
MODELS = {}
for _n, _f in PAIRS.items():
    MODELS[_n] = _f
    MODELS[_n + '-far'] = (lambda f: lambda m: f(m, far=True))(_f)
MODELS.update(TRIM)
MODELS.update(rangea=range_(3, 92, 'mnt0', 'mnt1', 'mnt2', 460, 44, 120), rangeb=range_(7, 52, 'mnt0', 'mnt1', 'mnt2', 420, 40, 100), rangec=range_(12, 84, 'far0', 'far0', 'far1', 560, 34, 120))
