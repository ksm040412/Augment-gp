"""루멘 시티 모델 모양. m 은 build.py 의 City. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. 수치는 모두 제안.
건물·탑·가게·간판 글은 모두 지어낸 것이다. 창문은 무늬 그림 한 장(16×16칸)을 칸 단위로 붙인다."""
import math, os, random, sys
from mathutils import Vector

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../copper-models'))
from copper_models import Wall, blob, pipe, rail, ring_at      # 그리는 도우미만 함께 쓴다(모양은 여기서 만든다)

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
# 머리글자 = 재질: b_ 유리 빌딩 창, c_ 주택·상가 창, s_ 윤나는 금속, p_ 간판 글자, g_ 불빛, 그 밖은 보통 칠
COLORS = dict(
    b_navy=0x3c4c78, b_teal=0x2f6474, b_plum=0x5a4278, b_slate=0x55617f, b_blue=0x36588e,
    c_cream=0xb9a68e, c_brick=0x9c6152, c_rose=0xa8748a, c_grey=0x8088a0, c_mint=0x6f9a94, c_sand=0xa58a6c, c_violet=0x73669e,
    s_steel=0x8b98b4, s_dark=0x4a5570, s_white=0xc9d2e6, s_train=0xd9deec,
    p_sign=0xffffff,
    g_warm=0xffc26e, g_gold=0xffdc9a, g_white=0xe9f1ff, g_cyan=0x4fdce8, g_aqua=0xa6ecf2, g_pink=0xff74b4, g_rose=0xffb0d2, g_violet=0xa578ff, g_lilac=0xd0b8ff, g_red=0xff5a4e, g_orange=0xff9440, g_blue=0x5f9cff, g_pane=0xffe0b0, g_paned=0xc98a58, g_cool=0xb8d6ff, g_coold=0x6d8fc4,
    black=0x1a2034, iron=0x39435e, ironl=0x66718f, conc=0x8890a6, concd=0x646c84, concl=0xa9b1c6, stone=0x9a9ab0, white=0xd6dcec, roof=0x59617c, roofd=0x434b66,
    red=0xc0453f, blue=0x3b6cb4, orange=0xd8763a, cream=0xe6d8bd, green=0x3f8566, yellow=0xdcae45, teal=0x3a8c94, violet=0x7a5cb8, pink=0xd87aa4, skin=0xd2a184, navy=0x2c3a62,
    wood=0x9c7350, woodd=0x6c4c3a, leaf0=0x2c5a50, leaf1=0x4c8a62, bark=0x5a4440, petal0=0xc85c94, petal1=0xffa9cf, petal2=0xffd0e4, lawn=0x48785e, water=0x2c5a8c, wateri=0x8a78c0)
SHIRTS = ('red', 'blue', 'cream', 'orange', 'green', 'white', 'violet', 'pink', 'teal')
OUT = dict(f=(0, 1), b=(0, -1), r=(1, 0), l=(-1, 0))


# ---- 도우미 ----
def person(m, u, h, v, shirt, up=False, legs='navy'):
    m.box(u, h, v, .3, .8, .24, legs)
    m.box(u, h + .8, v, .46, .62, .28, shirt)
    m.box(u, h + 1.44, v, .24, .26, .24, 'skin')
    if up:
        for s in (-1, 1):
            m.beam((u + s * .24, h + 1.3, v), (u + s * .36, h + 1.85, v + .08), .1, 'skin', 3)


def glowbar(m, u, h, v, w, H, d, color):
    m.box(u, h, v, w, H, d, color, bottom=True)


def edges(m, W, D, h0, h1, color, t=.22, corners=((-1, 1), (1, 1))):
    """건물 모서리를 따라 올라가는 네온 줄."""
    for a, b in corners:
        m.box(a * (W/2 + .02), h0, b * (D/2 + .02), t, h1 - h0, t, color)


def crownline(m, u, v, W, D, h, color, t=.24, sides='flr'):
    for s in sides:
        x, z = OUT[s]
        m.box(u + x * (W/2 + .05), h, v + z * (D/2 + .05), t if x else W + .3, t, t if z else D + .3, color, bottom=True)


def roofkit(m, u, v, W, D, h, r, far=False):
    """옥상 시설: 물탱크, 냉방기, 안테나."""
    m.box(u - W * .2, h, v - D * .15, W * .26, 2.4, D * .3, 'roof')
    if far:
        return
    for i in range(3):
        m.box(u + W * (.08 + .13 * i), h, v + D * .12, 1.3, 1.0, 1.1, 'ironl')
    x, z = u + W * .28, v - D * .24
    m.tube(x, z, [(h, .9), (h + 1.9, .9), (h + 2.3, .2)], 's_steel', 7)
    q = u - W * .3
    m.beam((q, h + 2.4, v), (q, h + 5.6, v), .1, 'ironl', 3)
    m.box(q, h + 5.6, v, .22, .22, .22, 'g_red', bottom=True)


def shop(m, w, a, W, H, r, glow='g_pane', awn=None, sign=None, far=False):
    """1층 가게: 불 켜진 유리, 문, 차양, 간판."""
    w.rect(a, .35, W - .5, H - 1.35, .05, ('g_paned', glow) if glow != 'g_cool' else ('g_coold', glow))
    if sign is not None:
        m.signh(w, a, H - .95, min(W - .3, 5.6), .9 if not far else 1., .16, sign)
    if far:
        return
    n = max(2, round((W - .5) / 1.5))
    for i in range(n + 1):
        w.bar(a - (W - .5)/2 + (W - .5) * i / n, .1, .12, H - 1.1, .16, 'iron', False)
    w.bar(a, .1, W - .4, .32, .2, 'concd', False)
    for i in range(3):                                         # 안쪽 물건·손님 실루엣
        x = a + (i - 1) * (W - 1.6) / 3 + r.uniform(-.2, .2)
        w.rect(x, .45, r.uniform(.4, .9), r.uniform(.6, 1.3), .08, r.choice(('woodd', 'red', 'navy', 'green', 'violet')))
    if awn:
        p = lambda x, h, d: w.p(a + x, h, d)
        k = 5
        for i in range(k):
            x0, x1 = -W/2 + .15 + (W - .3) * i / k, -W/2 + .15 + (W - .3) * (i + 1) / k
            c = awn if i % 2 == 0 else 'white'
            m.quad((p(x0, H - 1.0, .1), p(x1, H - 1.0, .1), p(x1, H - 1.55, 1.3), p(x0, H - 1.55, 1.3)), c, (w.nx[0], 1, w.nx[1]))
            m.quad((p(x0, H - 1.55, 1.3), p(x1, H - 1.55, 1.3), p(x1, H - 1.8, 1.3), p(x0, H - 1.8, 1.3)), c, (w.nx[0], 0, w.nx[1]))


def blade(m, u, h, v, W, H, cell, neon, depth=.34, arm=True):
    """벽에서 튀어나온 세로 간판. 진행 방향 앞뒤에서 읽힌다."""
    m.box(u, h, v, depth, H, W, 'black', bottom=True)
    for s in (-1, 1):
        m.signv(u + s * (depth/2 + .03), h + .15, v, W - .24, H - .3, s, cell)
    for z in (-W/2, W/2):
        m.box(u, h - .05, v + z, depth + .1, H + .1, .12, neon, bottom=True)
    if arm:
        for q in (.2, .8):
            m.beam((u, h + H * q, v - W/2), (u, h + H * q, v - W/2 - .7), .14, 'iron', 3)


# ---- 1. 번화가 ----
def tower(seed, W, D, H, wall, neon, crown='step', podium=8., style='b', signs=(0, 1), glow='g_pane', awn='red', shops=(0, 1, 2)):
    """고층 빌딩: 창이 빽빽한 몸통, 가게가 든 아래층, 네온 모서리, 제각각인 꼭대기, 세로 간판."""
    def make(m, far=False):
        r = random.Random(seed)
        bw, bd = W + 3.5, D + 3
        m.win(0, 4.4, -.2, bw, podium - 4.4, bd, wall, sides='fblr' if not far else 'flr', seed=seed + 3, bay=2.6)
        m.box(0, -.4, -.2, bw, 4.8, bd, 'concd')
        m.box(0, podium, -.2, bw + .4, .5, bd + .4, 'conc', bottom=not far)
        w = Wall(m, 'f', 0, bd/2 - .2)
        n = max(2, round(bw / 6))
        for i in range(n):
            shop(m, w, (i - (n - 1)/2) * bw / n, bw / n - .4, 4.6, r, (glow, 'g_cool')[i % 3 == 2], awn if i % 2 == 0 else None, shops[i % len(shops)], far)
        for s in 'lr':
            q = Wall(m, s, (bw/2) * (1 if s == 'r' else -1), -.2)
            q.rect(0, .5, bd * .6, 2.9, .05, ('g_paned', glow))
            if not far:
                for k in range(5):
                    q.bar((k - 2) * bd * .15, .4, .14, 3.1, .16, 'iron', False)
        top = H
        if crown == 'step':
            a = podium + (H - podium) * .68
            m.win(0, podium, -.4, W, a - podium, D, wall, seed=seed)
            m.box(0, a, -.4, W + .3, .4, D + .3, 'conc')
            m.win(-W * .1, a, -.8, W * .7, H - a, D * .72, wall, seed=seed + 7)
            crownline(m, 0, -.4, W, D, a + .1, neon, sides='flr' if not far else 'f')
            crownline(m, -W * .1, -.8, W * .7, D * .72, H, neon, sides='flr')
        elif crown == 'slant':
            m.win(0, podium, -.4, W, H - podium, D, wall, seed=seed)
            z0, z1, k = -D/2 - .4, D/2 - .4, 6.5
            m.quad(((-W/2, H, z1), (W/2, H, z1), (W/2, H + k, z0), (-W/2, H + k, z0)), 's_steel', (0, 1, .5))
            m.quad(((-W/2, H, z0), (W/2, H, z0), (W/2, H + k, z0), (-W/2, H + k, z0)), 's_dark', (0, 0, -1))
            for s in (-1, 1):
                m.quad(((s * W/2, H, z0), (s * W/2, H, z1), (s * W/2, H + k, z0)), 's_dark', (s, 0, 0))
                m.beam((s * W/2, H + .1, z1), (s * W/2, H + k, z0), .3, neon)
            m.beam((-W/2, H + .1, z1), (W/2, H + .1, z1), .3, neon)
        elif crown == 'frame':
            m.win(0, podium, -.4, W, H - podium, D, wall, seed=seed)
            for a in (-1, 1):
                for b in (-1, 1):
                    m.box(a * (W/2 - .3), H, b * (D/2 - .3) - .4, .6, 5, .6, 's_white')
            for h in (2.4, 4.7):
                crownline(m, 0, -.4, W - .4, D - .4, H + h, neon if h > 3 else 's_white', .3, 'fblr')
            m.box(0, H, -.8, W * .5, 3, D * .5, 'roof')
        elif crown == 'round':
            m.win(0, podium, -.4, W, H - podium, D, wall, seed=seed)
            m.tube(0, -.4, [(H, W * .42), (H + 2.6, W * .42), (H + 3, W * .46), (H + 3.8, W * .46), (H + 6, W * .1)], lambda j, i: ('g_gold', 'conc', neon, 'roof')[j], 8 if far else 12, False)
        else:                                                  # 옥상 정원
            m.win(0, podium, -.4, W, H - podium, D, wall, seed=seed)
            m.box(0, H, -.4, W + .6, 1, D + .6, 'conc', bottom=True)
            for i in range(3 if far else 6):
                blob(m, r.uniform(-W * .4, W * .4), H + 2, r.uniform(-D * .35, D * .35), (1.7, 1.5, 1.7), seed + i, ('leaf0', 'leaf1'))
            crownline(m, 0, -.4, W + .4, D + .4, H + .1, neon)
        if not far:
            edges(m, W, D - .8, podium + .5, H, neon)
            for k in range(1, 4):                              # 층 띠와 세로 핀으로 표면을 나눈다
                y = podium + (H - podium) * k / 4 if crown != 'step' else podium + (H - podium) * .68 * k / 4
                m.box(0, y, -.4, W + .5, .35, D + .5, 's_dark', bottom=True)
            if crown in ('step', 'frame', 'garden'):
                roofkit(m, 0, -1, W * .6, D * .6, H, r)
            blade(m, -bw/2 + 1.2, podium + 1.2, D/2 + .55, 1.7, 7.2, signs[0], neon)
            if len(signs) > 1:
                blade(m, bw/2 - 1.4, podium + 3.2, D/2 + .55, 1.5, 6.2, signs[1], 'g_white')
        else:
            m.box(0, podium + .5, D/2 - .36, .5, H * .6, .12, neon)
            m.signv(-bw/2 + 1.2, podium + 1.2, D/2 + .5, 1.7, 7.2, 1, signs[0])
            m.signv(-bw/2 + 1.16, podium + 1.2, D/2 + .5, 1.7, 7.2, -1, signs[0])
    return make


def block(seed, W, D, floors, wall, glow, awns, signs, blades, neon='g_pink', roof='kit', balcony=True):
    """거리의 낮은 상가(3~6층): 가게, 차양, 발코니, 실외기, 간판, 옥상 시설."""
    def make(m, far=False):
        r = random.Random(seed)
        F, G = 3.5, 4.4
        H = G + F * (floors - 1)
        m.win(0, G, 0, W, H - G, D, wall, bay=2.8, floor=F, seed=seed, sides='flrb' if not far else 'flr')
        m.box(0, -.4, 0, W, G + .4, D, 'concd')
        m.box(0, H, 0, W + .5, .5, D + .5, 'conc', bottom=not far)
        w = Wall(m, 'f', 0, D/2)
        n = max(2, round(W / 5.2))
        for i in range(n):
            shop(m, w, (i - (n - 1)/2) * W / n, W / n - .35, G, r, glow[i % len(glow)], awns[i % len(awns)], signs[i % len(signs)], far)
        for s in 'lr':
            q = Wall(m, s, W/2 * (1 if s == 'r' else -1), 0)
            q.rect(D * .16, .5, D * .4, 2.6, .05, ('g_paned', glow[0]))
            if not far:
                q.bar(-D * .22, 0, 1.3, 2.5, .16, 'woodd', False)
                q.bar(-D * .22, 2.7, 1.7, .2, .7, 'conc')
        if roof == 'slope':
            z = D/2 + .5
            for s in (-1, 1):
                m.quad(((-W/2 - .5, H + .3, s * z), (W/2 + .5, H + .3, s * z), (W/2 - 1, H + 3.4, 0), (-W/2 + 1, H + 3.4, 0)), 'roof', (0, 1, s))
            for s in (-1, 1):
                m.quad(((s * (W/2 + .5), H + .3, -z), (s * (W/2 + .5), H + .3, z), (s * (W/2 - 1), H + 3.4, 0)), 'roofd', (s, 1, 0))
        elif roof == 'garden':
            for i in range(3 if far else 7):
                blob(m, r.uniform(-W * .42, W * .42), H + 1.5, r.uniform(-D * .35, D * .35), (1.3, 1.2, 1.3), seed + i, ('leaf0', 'leaf1'))
            if not far:
                rail(m, [(-W/2, H + .5, D/2), (W/2, H + .5, D/2)], 1, 's_steel', 2.4, mid=False)
                for i in range(7):
                    m.box(-W/2 + 1 + (W - 2) * i / 6, H + 2.9, D/2 - .4, .22, .26, .22, 'g_gold', bottom=True)
                m.beam((-W/2 + .4, H + 3.1, D/2 - .4), (W/2 - .4, H + 3.1, D/2 - .4), .05, 'iron', 3)
        else:
            roofkit(m, 0, 0, W, D, H + .5, r, far)
        crownline(m, 0, 0, W + .4, D + .4, H + .12, neon, .2, 'f' if far else 'flr')
        if blades:
            for k, c in enumerate(blades):
                u = (-W/2 + .9) if k == 0 else (W/2 - .9)
                if far:
                    m.signv(u + .02, G + .6, D/2 + .8, 1.4, min(6, H - G - .5), 1, c)
                    m.signv(u - .02, G + .6, D/2 + .8, 1.4, min(6, H - G - .5), -1, c)
                else:
                    blade(m, u, G + .5, D/2 + .95, 1.4, min(6., H - G - .4), c, (neon, 'g_white')[k])
        if far:
            return
        for j in range(1, floors):
            y = G + F * (j - 1)
            m.box(0, y - .1, 0, W + .3, .22, D + .3, 'conc', bottom=True)
            for i in range(n):
                a = (i - (n - 1)/2) * W / n + r.uniform(-.4, .4)
                if balcony and (i + j) % 2 == 0:
                    m.box(a, y + .1, D/2 + .55, 2.7, .16, 1.1, 'conc', bottom=True)
                    m.box(a, y + .26, D/2 + 1.05, 2.7, .85, .08, 'ironl', bottom=True)
                    for s in (-1, 1):
                        m.box(a + s * 1.32, y + .26, D/2 + .55, .07, .85, 1.0, 'ironl', bottom=True)
                    if r.random() < .6:
                        blob(m, a + r.uniform(-.8, .8), y + .75, D/2 + .6, (.45, .5, .35), seed + i + j * 9, ('leaf0', 'leaf1'), 1, .2)
                elif r.random() < .75:
                    m.box(a + .9, y + .5, D/2 + .35, .95, .75, .5, 'concl', bottom=True)
                    m.box(a + .9, y + .62, D/2 + .61, .5, .5, .03, 'iron')
        m.beam((W/2 - .3, .2, D/2 + .15), (W/2 - .3, H, D/2 + .15), .14, 'ironl', 3)
    return make


def stand(m, far=False):
    """밤 경기 관중석(30m): 계단 일곱 줄, 관중, 불 켜진 지붕 띠."""
    W, rows, r = 30, 7, random.Random(5)
    for j in range(rows):
        m.box(0, -.6, -.9 - j * 1.4, W, 1.6 + j * .8, 1.41, 'conc' if j % 2 else 'concd')
        n = 12 if far else 22
        for i in range(n):
            if r.random() < .2:
                continue
            u, h, v = -W/2 + 1 + (W - 2) * i / (n - 1) + r.uniform(-.2, .2), 1.0 + j * .8, -.9 - j * 1.4
            c = SHIRTS[r.randrange(9)]
            if far or j > 3:
                m.box(u, h, v, .5, 1.05, .3, c)
                m.box(u, h + 1.06, v, .25, .28, .25, 'skin') if not far else None
            else:
                person(m, u, h, v, c, r.random() < .25)
            if not far and r.random() < .1:
                m.box(u + .3, h + 1.8, v, .16, .3, .16, r.choice(('g_pink', 'g_lilac', 'g_gold')), bottom=True)
    back = -.9 - rows * 1.4
    m.box(0, -.6, back - .3, W, 11, .6, 'b_plum' if far else 'concd')
    for i in range(6):
        u = -W/2 + .4 + (W - .8) * i / 5
        m.beam((u, 10.2, back), (u, 12.2, 2.0), .3, 's_steel')
        if not far:
            m.beam((u, 7.4, back), (u, 11.2, back + 5.5), .2, 's_steel')
    e = [(-W/2 - .8, 10.6, back - 1), (W/2 + .8, 10.6, back - 1), (W/2 + .8, 12.5, 2.4), (-W/2 - .8, 12.5, 2.4)]
    m.quad(e, 's_dark', (0, 1, 0))
    m.quad([(p[0], p[1] - .3, p[2]) for p in e], 'conc', (0, -1, 0))
    m.box(0, 11.9, 2.45, W + 1.6, .8, .25, 'g_violet', bottom=True)
    m.box(0, 11.65, 2.42, W + 1.6, .2, .3, 'g_gold', bottom=True)
    if not far:
        rail(m, [(-W/2, 1.0, -.25), (W/2, 1.0, -.25)], .9, 's_white', 2.5)
        for i in range(7):
            m.box(-12 + i * 4, 11.2, .5, 1.6, .16, .5, 'g_white', bottom=True)


def pit(m, far=False):
    """피트 건물(30m): 불 켜진 차고 다섯, 유리 라운지, 지붕 띠 조명."""
    W, D = 30, 13
    m.box(0, -.4, 0, W, 5, D, 'conc')
    w = Wall(m, 'f', 0, D/2)
    for i in range(5):
        a = (i - 2) * 6
        w.rect(a, .1, 5, 3.7, .05, ('g_coold', 'g_white'))
        if not far:
            w.bar(a, 3.8, 5.3, .5, .3, ('red', 'blue', 'yellow', 'teal', 'violet')[i])
            for k in (-2.6, 2.6):
                w.bar(a + k, 0, .4, 4.2, .4, 'concl', False)
            w.rect(a - 1.2, .15, 1.5, 1.1, .08, ('red', 'teal', 'violet', 'orange', 'blue')[i])
            w.rect(a + 1.3, .15, .8, 1.9, .08, 'iron')
            person(m, a + .4, 0, D/2 + .8, SHIRTS[i], False)
    m.box(0, 4.6, .5, W + 1, .4, D + 1, 's_white', bottom=True)
    m.win(0, 5, -.5, W, 3.6, D - 1, 'b_teal', seed=4, bay=2)
    m.box(0, 8.6, 0, W + 1.5, .4, D + 1.5, 'conc', bottom=True)
    m.box(0, 8.55, D/2 + .8, W + 1.5, .3, .2, 'g_violet', bottom=True)
    m.signh(w, -7, 5.2, 9, 1.4, .1, 0)
    if not far:
        rail(m, [(-W/2, 5, D/2 + .8), (W/2, 5, D/2 + .8)], 1, 's_steel', 3)
        for i in range(8):
            person(m, -13 + i * 3.6, 5, D/2 + .2, SHIRTS[(i * 4) % 9], i % 3 == 0)
        roofkit(m, 4, -1, 14, 8, 9, random.Random(3))


def bigscreen(m, far=False):
    """광장 대형 화면(18m): 네온 곡선 그림이 뜬 화면과 기둥, 아래 휴게소."""
    m.box(0, -.4, 0, 19, 4.2, 6, 'concd')
    w = Wall(m, 'f', 0, 3)
    r = random.Random(8)
    for i in range(3):
        shop(m, w, (i - 1) * 6.1, 5.6, 3.8, r, 'g_pane', None, (4, 9, 13)[i], far)
    m.box(0, 5, 0, 18, 10.5, 1.2, 'black', bottom=True)
    s = Wall(m, 'f', 0, .62)
    s.rect(0, 5.5, 17, 9.5, .02, ('b_plum', 'b_blue') if False else ('navy', 'violet'))
    for i, c in enumerate(('g_violet', 'g_pink', 'g_lilac', 'g_blue')):   # 화면 속 겹친 물결
        n = 8 if far else 14
        pts = [(-8.4 + 16.8 * k / n, 8 + i * 1.3 + 1.5 * sin(k / n * 5 + i * .9)) for k in range(n + 1)]
        for a, b in zip(pts, pts[1:]):
            s.face((a, b, (b[0], b[1] + .5), (a[0], a[1] + .5)), .05 + i * .01, c)
    for a in (-7, 7):
        m.box(a, 3.8, -.4, 1.2, 1.4, 1, 's_steel')
    for k in (4.8, 15.4):
        m.box(0, k, .5, 18.4, .2, .3, 'g_lilac', bottom=True)


def clocktower(m, far=False):
    """광장 시계탑(27m): 네모 기둥, 네 면 시계, 등롱 꼭대기."""
    n = 8 if far else 14
    m.box(0, -.4, 0, 6, 3.4, 6, 'stone')
    m.win(0, 3, 0, 4.2, 14, 4.2, 'c_violet', bay=2.1, floor=3.5, seed=3)
    m.box(0, 17, 0, 5.4, .6, 5.4, 'concl', bottom=True)
    m.box(0, 17.6, 0, 4.8, 4.6, 4.8, 'stone')
    for s in 'fblr':
        x, z = OUT[s]
        w = Wall(m, s, x * 2.4, z * 2.4)
        w.face([(1.85 * cos(i * tau / n), 19.9 + 1.85 * sin(i * tau / n)) for i in range(n)], .05, 'g_gold')
        if not far:
            w.face([(-.1, 19.9), (.1, 19.9), (.1, 21.2), (-.1, 21.2)], .1, 'black')
            w.face([(0, 19.8), (.95, 19.8), (.95, 20), (0, 20)], .1, 'black')
    m.box(0, 22.2, 0, 5.6, .5, 5.6, 'concl', bottom=True)
    m.tube(0, 0, [(22.7, 1.7), (24.7, 1.7), (25, 2.3), (27.4, .1)], lambda j, i: ('g_warm', 'conc', 'roof')[j], 8, False)


# ---- 2. 시장 거리 ----
def goods(m, u, h, v, w, d, r, n):
    for i in range(n):
        a = u - w/2 + w * (i + .5) / n
        m.box(a, h, v, w / n * .8, r.uniform(.14, .34), d, r.choice(('red', 'orange', 'yellow', 'green', 'cream', 'pink')))


def stall(seed, kind, a, b, cell, lamp='g_warm'):
    """노점(4.6m): 줄무늬 천막, 물건, 주인, 매달린 전구."""
    def make(m, far=False):
        r = random.Random(seed)
        W, D = 4.6, 3.
        m.box(0, 0, .7, W - .4, .95, 1.1, 'wood')
        goods(m, 0, .95, .75, W - .8, .8, r, 3 if far else 7)
        m.quad(((-W/2, .4, -1), (W/2, .4, -1), (W/2, 2.4, -1), (-W/2, 2.4, -1)), ('g_paned', 'g_pane'), (0, 0, 1))
        m.quad(((-W/2, 0, -1.02), (W/2, 0, -1.02), (W/2, 2.5, -1.02), (-W/2, 2.5, -1.02)), a, (0, 0, -1))
        k = 4 if far else 8
        ridge, low, z0, z1 = 3.5, 2.5, -1.4, 1.9
        for i in range(k):
            x0, x1 = -W/2 - .3 + (W + .6) * i / k, -W/2 - .3 + (W + .6) * (i + 1) / k
            c = a if i % 2 else b
            if kind == 'tent':
                m.quad(((x0, ridge, .1), (x1, ridge, .1), (x1, low, z1), (x0, low, z1)), c, (0, 1, 1))
                m.quad(((x0, ridge, .1), (x1, ridge, .1), (x1, low, z0), (x0, low, z0)), c, (0, 1, -1))
            else:
                m.quad(((x0, ridge, z0), (x1, ridge, z0), (x1, low + .1, z1), (x0, low + .1, z1)), c, (0, 1, .5))
            m.quad(((x0, low, z1), (x1, low, z1), (x1, low - .35, z1), (x0, low - .35, z1)), c, (0, 0, 1))
        if kind == 'tent':
            for s in (-1, 1):
                m.quad(((s * (W/2 + .3), ridge, .1), (s * (W/2 + .3), low, z0), (s * (W/2 + .3), low, z1)), b, (s, 0, 0))
        m.signh(Wall(m, 'f', 0, z1), 0, low + .15, 3, .7, .02, cell)
        if far:
            m.box(0, 2.1, 1.2, W - .5, .2, .2, lamp, bottom=True)
            return
        for x in (-W/2, W/2):
            for z in (z0 + .2, z1 - .1):
                m.beam((x, 0, z), (x, low + .1, z), .09, 's_dark', 3)
        for i in range(5):
            m.box(-W/2 + .5 + (W - 1) * i / 4, 1.95, 1.45, .22, .26, .22, lamp, bottom=True)
        person(m, r.uniform(-1, 1), 0, -.4, r.choice(SHIRTS))
        m.box(-W/2 + .3, 0, 1.9, .7, .5, .5, 'woodd')
        m.box(W/2 - .4, 0, 2.0, .6, .7, .5, 'blue')
    return make


def marketgate(m, far=False):
    """시장 입구 문(12m): 나무 기둥, 겹처마 지붕, 등 줄."""
    for s in (-1, 1):
        m.box(s * 5, -.3, 0, 1, 7.2, 1, 'red')
        m.box(s * 5, -.3, 0, 1.5, .9, 1.5, 'stone')
    m.box(0, 5.4, 0, 11.6, .5, .8, 'woodd', bottom=True)
    m.box(0, 6.6, 0, 12.4, .5, 1, 'red', bottom=True)
    for h, w, d in ((7.1, 14.2, 3.6), (8.6, 9, 2.8)):
        m.loft([[(-w/2, h, -d/2), (w/2, h, -d/2), (w/2, h, d/2), (-w/2, h, d/2)], [(-w/2 + 1, h + 1.1, -.2), (w/2 - 1, h + 1.1, -.2), (w/2 - 1, h + 1.1, .2), (-w/2 + 1, h + 1.1, .2)]], 'green', False, caps=('woodd', 'green'))
        m.box(0, h - .12, d/2, w, .16, .16, 'g_gold', bottom=True)
    m.signh(Wall(m, 'f', 0, .5), 0, 5.55, 6, 1.4, .12, 1)
    for i in range(5 if far else 9):
        u = -4 + 8 * i / (4 if far else 8)
        lantern(m, u, 4.4, 0, .34, 'g_orange' if i % 2 else 'g_warm', far)


def lantern(m, u, h, v, r, color, far=False):
    if far:
        return m.box(u, h, v, r * 1.6, r * 2.3, r * 1.6, color, bottom=True)
    m.tube(u, v, [(h, r * .5), (h + r * .7, r), (h + r * 1.6, r), (h + r * 2.3, r * .5)], color, 6, False)
    m.box(u, h + r * 2.25, v, r * .7, .1, r * .7, 'woodd', bottom=True)


def lightstring(color, alt):
    """거리 위 줄 조명 한 칸(12m): 기둥 둘 사이에 지그재그로 늘어진 전구."""
    def make(m, far=False):
        for u in (-6, 6):
            for z in (-3.2, 3.2):
                m.beam((u, -.2, z), (u, 5.6, z), .13, 'iron', 3)
        lines = [((-6, -3.2), (6, 3.2)), ((-6, 3.2), (6, -3.2)), ((-6, 3.2), (6, 3.2))]
        for q, ((u0, z0), (u1, z1)) in enumerate(lines[2:] if far else lines):
            n = 6 if far else 9
            P = [(u0 + (u1 - u0) * i / n, 5.5 - 1.1 * sin(pi * i / n), z0 + (z1 - z0) * i / n) for i in range(n + 1)]
            for i, (a, b) in enumerate(zip(P, P[1:])):
                if not far:
                    m.beam(a, b, .04, 'iron', 3)
                if i:
                    m.box(a[0], a[1] - .3, a[2], .26, .28, .26, color if (i + q) % 2 else alt, bottom=True)
    return make


def foodyard(m, far=False):
    """먹자골목 자리(9m): 탁자, 의자, 손님, 파라솔."""
    r = random.Random(3)
    for i in range(3):
        u, v = (i - 1) * 3.1, (.5, -.7, .4)[i]
        m.box(u, .72, v, 1.3, .08, 1.3, 'wood', bottom=True)
        m.box(u, 0, v, .16, .72, .16, 'iron')
        m.box(u, .8, v, .24, .3, .24, 'g_warm', bottom=True)
        for k in range(4):
            a = k * tau / 4 + .4
            x, z = u + 1.1 * sin(a), v + 1.1 * cos(a)
            m.box(x, 0, z, .42, .45, .42, ('red', 'teal', 'yellow')[i])
            if k != i and not (far and k == 1):
                m.box(x, .45, z, .44, .66, .34, r.choice(SHIRTS))
                m.box(x, 1.13, z, .24, .26, .24, 'skin')
        if i == 1:
            m.beam((u, .7, v), (u, 2.7, v), .08, 'iron', 3)
            m.tube(u, v, [(2.4, 1.6), (3., .05)], lambda j, i: ('red', 'cream')[i % 2], 8, False)


def scooters(m, far=False):
    """줄지어 선 스쿠터 넷."""
    for i, c in enumerate(('teal', 'red', 'cream', 'yellow')):
        u = (i - 1.5) * 1.15
        for z in (-.55, .6):
            if far:
                m.box(u, 0, z, .14, .5, .5, 'black')
            else:
                m.wheel(u, .27, z, .27, .15, 7, 0)
        m.box(u, .3, -.35, .34, .42, .85, c, .06)
        m.box(u, .72, -.35, .3, .12, .8, 'black')
        m.box(u, .22, .2, .32, .1, .7, c)
        m.box(u, .3, .58, .3, .75, .12, c)
        m.beam((u - .32, 1.08, .5), (u + .32, 1.08, .5), .06, 'iron', 3)
        m.box(u, .85, .66, .16, .14, .05, 'g_gold')
        if i % 2:
            m.box(u, .84, -.75, .42, .4, .4, 'red')


# ---- 3. 강변 ----
def quayseat(m, far=False):
    """강변 산책로 한 칸(12m): 나무 바닥, 의자, 꽃 상자, 난간. 난간은 강이 보이게 낮고 가늘다."""
    m.box(0, -.3, 0, 12, .36, 5, 'wood')
    for i in range(0 if far else 9):
        m.box(-5.6 + i * 1.4, .06, 0, .06, .02, 5, 'woodd')
    rail(m, [(-6, .06, -2.3), (6, .06, -2.3)], .95, 's_steel', 3 if not far else 6, mid=not far)
    m.box(0, 1.0, -2.3, 12, .07, .1, 'g_aqua', bottom=True)
    for s in (-1, 1):
        m.box(s * 3.2, .06, -.6, 2.4, .45, .6, 'conc')
        m.box(s * 3.2, .5, -.6, 2.5, .08, .7, 'woodd')
        m.box(s * 3.2, .1, -.27, 2.2, .1, .06, 'g_aqua')


def riverlamp(m, far=False):
    """강변 가로등(5.2m): 휘어진 기둥 끝 물방울 등."""
    m.box(0, -.2, 0, .5, .5, .5, 'conc')
    P = [(0, .2, 0), (0, 3.6, 0), (0, 4.7, .5), (0, 4.9, 1.2)]
    for a, b in zip(P, P[1:]):
        m.beam(a, b, .13, 's_steel', 3 if far else 5)
    if far:
        m.box(0, 4.35, 1.2, .5, .6, .5, 'g_aqua', bottom=True)
    else:
        m.tube(0, 1.2, [(4.1, .08), (4.35, .3), (4.6, .3), (4.92, .06)], 'g_aqua', 7, False)


def bridge(m, far=False):
    """불 켜진 아치 다리(142m): 큰 아치 두 개, 매단 줄, 상판, 물속 기둥, 달리는 차 불빛."""
    L, S, w = 142, 2, 5.
    span = L / S
    m.box(0, 6.2, 0, L + 10, 1.1, w * 2, 'concd', bottom=True)
    for z in (-1, 1):
        m.box(0, 7.3, z * w, L + 10, .22, .3, 'g_rose', bottom=True)
        m.box(0, 6.05, z * (w + .05), L + 10, .16, .16, 'g_violet', bottom=True)
        if not far:
            rail(m, [(-L/2 - 5, 7.4, z * w), (L/2 + 5, 7.4, z * w)], 1, 's_steel', 6, mid=False)
    n = 10 if far else 18
    for k in range(S):
        c = -L/2 + span * (k + .5)
        for z in (-1, 1):
            rise = 19
            P = [(c - span/2 + span * i / n, 6.2 + rise * (1 - (2 * i / n - 1) ** 2), z * w) for i in range(n + 1)]
            for i, (a, b) in enumerate(zip(P, P[1:])):
                m.beam(a, b, 1.1, ('g_pink'), 4)
                m.beam((a[0], a[1] + .75, a[2]), (b[0], b[1] + .75, b[2]), .5, 'g_rose', 3) if not far else None
                if i and i % (3 if far else 1) == 0:
                    m.beam((a[0], 7.2, a[2]), a, .12 if not far else .25, 'g_lilac', 3)
        if not far:
            for i in range(4, n - 3, 3):
                x, y = c - span/2 + span * i / n, 6.2 + 19 * (1 - (2 * i / n - 1) ** 2)
                m.beam((x, y, -w), (x, y, w), .5, 'violet')
    for k in range(S + 1):
        u = -L/2 + span * k
        m.box(u, -7, 0, 4, 13.2, w * 2 - .5, 'conc')
        m.box(u, -7, 0, 4, 8, w * 2, 'concd')
        for z in (-1, 1):
            m.box(u, 2.2, z * (w + 1.05), 3.4, .3, .12, 'g_rose', bottom=True)
            m.box(u, 7.3, z * w, 1.6, 3.4, 1.4, 'concl')
            m.box(u, 10.7, z * w, 1.0, .8, .9, 'g_gold', bottom=True)
    for s in (-1, 1):
        abutment(m, s * L/2)
        x = s * (L/2 + 2)
        w = Wall(m, 'r' if s > 0 else 'l', x, 0)
        w.face([(-2.6, -5), (2.6, -5), (2.6, 3)] + [(2.6 * cos(i * pi / 8), 3 + 2 * sin(i * pi / 8)) for i in range(1, 8)] + [(-2.6, 3)], .05, ('g_paned', 'g_rose'))
        for k in (-1, 1):
            w.bar(k * 3.6, -5, .5, 10.8, .3, 'violet', False)
    for i in range(6 if far else 14):
        u = -L/2 + 6 + i * L / (6 if far else 14)
        s = 1 if i % 2 else -1
        m.box(u, 7.4, s * 2, 4.2, 1.3, 1.8, ('white', 'blue', 'red', 'violet')[i % 4])
        m.box(u + s * 2.12, 7.75, s * 2, .06, .3, 1.5, 'g_gold')
        m.box(u - s * 2.12, 7.75, s * 2, .06, .3, 1.5, 'g_red')


def abutment(m, u):
    """다리 끝 받침: 둥근 문과 불빛, 계단 난간."""
    for s in 'fb':
        w = Wall(m, s, u, 5.3 if s == 'f' else -5.3)
        w.face([(-1.3, -5), (1.3, -5), (1.3, 4)] + [(1.3 * cos(i * pi / 6), 4 + 1.1 * sin(i * pi / 6)) for i in range(1, 6)] + [(-1.3, 4)], .05, ('g_paned', 'g_rose'))


def ferry(m, far=False):
    """유람선(26m): 흰 선체, 불 켜진 창 두 줄, 줄 조명, 갑판 손님."""
    n = 5 if far else 8
    hull = lambda k, h: [(-13 + 26 * i / n, h, z * k * 3.4 * (1 - max(0, (i / n - .55) / .45) ** 2)) for z, seq in ((-1, range(n + 1)), (1, range(n, -1, -1))) for i in seq]
    a, b, c = hull(.82, -.4), hull(1, 1.5), hull(1, 1.95)
    m.loft([a, b, c], lambda j, i: ('white', 'violet')[j], False, caps=(False, 'wood'))
    for h, L, D, x in ((1.95, 18, 5.2, -1.5), (4.55, 13, 4.4, -2.4)):
        m.box(x, h, 0, L, 2.4, D, 'white')
        for s in (-1, 1):
            w = Wall(m, 'f' if s > 0 else 'b', x, s * D/2)
            w.rect(0, h + .7, L - 1, 1.1, .04, ('g_warm', 'g_gold'))
            for i in range(0 if far else 9):
                w.bar(-L/2 + .5 + (L - 1) * i / 8, h + .65, .22, 1.2, .1, 'white', False)
        m.box(x, h + 2.4, 0, L + 1, .22, D + .8, 'concl', bottom=True)
        m.box(x, h + 2.35, 0, L + 1.1, .12, D + .9, 'g_aqua', bottom=True)
    m.box(3, 7.2, 0, 3, 2, 3.2, 'white')
    m.box(4.4, 7.8, 0, .3, .9, 2.8, ('g_warm', 'g_gold'))
    m.tube(-5, 0, [(7.1, .8), (9.6, .7)], 'violet', 6)
    for u0, h0, u1, h1 in ((12, 2.4, 3, 10.5), (3, 10.5, -12.5, 3)):
        k = 4 if far else 10
        for i in range(k):
            t = (i + .5) / k
            m.box(u0 + (u1 - u0) * t, h0 + (h1 - h0) * t - .8 * sin(pi * t), 0, .28, .28, .28, ('g_gold', 'g_rose')[i % 2], bottom=True)
    if not far:
        m.beam((3, 9, 0), (3, 10.8, 0), .12, 'iron', 3)
        for i in range(8):
            person(m, 8 + (i % 4) * .9, 1.95, -1 + (i // 4) * 1.7, SHIRTS[i])


def rowboat(m, far=False):
    """등불을 단 작은 배(6m)."""
    a = lambda k, h: [(-3 * k, h, -.7 * k), (1.4 * k, h, -.9 * k), (3.2 * k, h + .15, 0), (1.4 * k, h, .9 * k), (-3 * k, h, .7 * k)]
    m.loft([a(.8, -.2), a(1, .6)], 'woodd', False, caps=(False, 'wood'))
    for u in (-2, 1):
        m.beam((u, .5, 0), (u, 2.2, 0), .08, 'iron', 3)
    m.box(-.5, 2.1, 0, 3.6, .12, 1.7, 'red', bottom=True)
    lantern(m, 2, 1.2, 0, .3, 'g_warm', far)
    lantern(m, -2.4, 1.4, 0, .28, 'g_warm', far)
    person(m, -.6, .5, 0, 'teal')


def lumentower(m, far=False):
    """루멘 랜턴 타워(152m): 지어낸 모양. 꽃봉오리처럼 부푼 여섯 갈래 갈비 안에 빛나는 원판이 층층이 떠 있고, 꼭대기에 후광 고리가 있다."""
    N = 6
    prof = [(0, 17), (10, 12.5), (30, 8), (58, 6.4), (82, 9.5), (100, 14.5), (116, 14), (130, 7), (139, 2.2)]

    def rad(h):
        for (a, r0), (b, r1) in zip(prof, prof[1:]):
            if h <= b:
                t = (h - a) / (b - a)
                return r0 + (r1 - r0) * (t * t * (3 - 2 * t))
        return prof[-1][1]
    k = 12 if far else 22
    for i in range(N):
        for j in range(k):
            h0, h1 = 139 * j / k, 139 * (j + 1) / k
            a0, a1 = i * tau / N + h0 * .006, i * tau / N + h1 * .006
            p, q = (rad(h0) * sin(a0), h0, rad(h0) * cos(a0)), (rad(h1) * sin(a1), h1, rad(h1) * cos(a1))
            m.beam(p, q, 1.5, 's_white', 3 if far else 4)
            o = lambda p: (p[0] * 1.06, p[1], p[2] * 1.06)
            m.beam(o(p), o(q), .55, 'g_cyan' if h0 < 78 else 'g_aqua', 3)
    m.tube(0, 0, [(0, 6.5), (12, 5.2), (60, 3.6), (84, 3.2)], lambda j, i: ('b_teal', 'b_teal', 'b_navy')[j], 8, True)
    for a, b, r in ((16, 17, 9), (34, 35, 7.2), (52, 53, 6.4), (68, 69, 6.8)):
        m.tube(0, 0, [(a, r), (b, r)], 'g_aqua', 12, False)
    for i in range(7):                                         # 봉오리 안의 빛나는 원판
        h = 82 + i * 7
        r = rad(h) * .84
        m.tube(0, 0, [(h, r * .7), (h + 1.2, r), (h + 2.4, r), (h + 3.4, r * .6)], lambda j, i: ('g_blue', 'g_white', 'g_cyan')[j], 10 if far else 16, False, caps_low=True)
    m.box(0, 82, 0, 4, 52, 4, 'g_cyan')
    m.tube(0, 0, [(139, 1.4), (150, .3)], 's_white', 6)
    n = 14 if far else 26
    ring = [(9 * sin(i * tau / n), 143 + 2.2 * cos(i * tau / n), 9 * cos(i * tau / n)) for i in range(n)]
    for i in range(n):
        m.beam(ring[i], ring[(i + 1) % n], .9, 'g_white', 4)
    for i in range(3):
        a = i * tau / 3
        m.beam((0, 141, 0), (9 * sin(a), 143 + 2.2 * cos(a), 9 * cos(a)), .3, 's_white', 3)
    m.box(0, 151, 0, .7, .9, .7, 'g_red', bottom=True)
    m.tube(0, 0, [(-3, 24), (2.4, 24), (3.4, 20)], lambda j, i: ('conc', 'g_aqua')[j], 16, False)


def riverfront(seed):
    """강 건너 빌딩 줄(64m): 물가를 마주 보는 불 켜진 빌딩들. 늘 멀리서만 본다."""
    def make(m):
        r = random.Random(seed)
        u = -32
        m.box(0, -2, 6, 64, 2.6, 5, 'conc')
        m.box(0, .5, 8.6, 64, .3, .2, 'g_gold')
        i = 0
        while u < 28:
            w = min(r.uniform(8, 15), 32 - u)
            h = r.choice((14, 20, 27, 36, 48, 60)) * r.uniform(.85, 1.15)
            d, v = r.uniform(9, 14), r.uniform(-9, -3)
            wall = r.choice(('b_navy', 'b_teal', 'b_plum', 'b_slate', 'c_grey', 'c_violet', 'c_cream', 'b_blue'))
            m.win(u + w/2, 0, v, w - .8, h, d, wall, seed=seed * 9 + i, sides='flr', bay=2.6)
            neon = r.choice(('g_cyan', 'g_pink', 'g_violet', 'g_blue', 'g_gold', 'g_aqua'))
            k = r.random()
            if k < .5:
                crownline(m, u + w/2, v, w - .8, d, h, neon, .7, 'flr')
            if k > .35 and h > 24:
                m.win(u + w/2, h, v, w * .55, h * .18, d * .6, wall, seed=i, sides='flr')
                m.beam((u + w/2, h * 1.18, v), (u + w/2, h * 1.18 + 8, v), .5, 's_steel', 3)
                m.box(u + w/2, h * 1.18 + 8, v, .8, .8, .8, 'g_red', bottom=True)
            if k < .3 or k > .8:
                for s in (-1, 1):
                    m.box(u + w/2 + s * (w/2 - .5), 3, v + d/2 + .1, .6, h - 3, .3, neon)
            m.box(u + w/2, 0, v + d/2 + .1, w - 1.5, 2.6, .2, r.choice(('g_warm', 'g_pane', 'g_gold', 'g_cool')))
            u += w
            i += 1
        for i in range(9):
            blob(m, -30 + i * 7.4, 2.4, 5 + r.uniform(-1, 1), (2.4, 2.3, 2.2), seed * 5 + i, ('leaf0', 'leaf1') if i % 3 else ('petal0', 'petal1'))
    return make


# ---- 4. 벚꽃 공원 ----
def cherry(seed, size):
    """벚나무: 갈라진 줄기, 분홍 꽃 덩어리. 아래는 등불을 받아 밝고 위는 짙다."""
    def make(m, far=False):
        r = random.Random(seed)
        n = 5 if far else 9
        lean = r.uniform(-.5, .5)
        m.tube(0, 0, [(-.3, .32), (1.2, .22), (2.4, .18)], 'bark', 4 if far else 6, False, False)
        for i in range(n):
            a, q = i * 2.4 + seed, (.35 + .65 * ((i * 5 % n) / n)) if i else 0
            u, v, h = lean + 2.3 * q * sin(a), 2.3 * q * cos(a), 4.3 - q * .9 + r.uniform(-.2, .3)
            if not far and 0 < i < 6:
                m.beam((0, 2.1, 0), (u * .8, h - .5, v * .8), .16, 'bark', 3)
            k = r.uniform(.85, 1.15) * (1.2 if far else 1)
            blob(m, u, h, v, (1.5 * k, 1.12 * k, 1.5 * k), seed * 31 + i, (('petal0', 'petal1'), ('petal1', 'petal2'), ('petal0', 'petal2'))[i % 3], 1, .2)
    return make


def petals(m):
    """바닥에 떨어진 꽃잎."""
    r = random.Random(9)
    for i in range(26):
        a, q = r.uniform(0, tau), 2.6 * r.random() ** .6
        u, v, s = q * sin(a), q * cos(a), r.uniform(.12, .26)
        t = r.uniform(0, pi)
        m.quad([(u + s * cos(t + k * pi/2), .03, v + s * sin(t + k * pi/2) * .7) for k in range(4)], ('petal1', 'petal2')[i % 2], (0, 1, 0))


def stonelamp(m, far=False):
    """공원 등불(2.3m): 돌 받침, 종이빛 등, 처마."""
    m.box(0, -.2, 0, .9, .4, .9, 'stone')
    m.box(0, .2, 0, .34, .9, .34, 'concl')
    m.box(0, 1.1, 0, .8, .14, .8, 'stone', bottom=True)
    m.box(0, 1.24, 0, .56, .6, .56, 'g_rose')
    m.tube(0, 0, [(1.8, .82), (2.15, .3), (2.35, .05)], 'roofd', 4, False, phase=.5)
    if not far:
        for a in (-1, 1):
            for b in (-1, 1):
                m.box(a * .28, 1.24, b * .28, .08, .6, .08, 'woodd')


def pond(m, far=False):
    """연못(24m): 물가 돌, 달빛 띠, 연잎, 휘어진 나무다리."""
    r = random.Random(6)
    n = 12 if far else 20
    e = lambda k, h: [((11 + 1.2 * sin(i * 2.1)) * k * sin(i * tau / n), h, (6.2 + .7 * cos(i * 1.7)) * k * cos(i * tau / n)) for i in range(n)]
    m.quad(e(1, .05), 'water', (0, 1, 0))
    m.loft([e(.98, .06), e(.72, .06)], ('water', 'wateri') if False else 'water', False)
    for i in range(3 if far else 7):                           # 물에 비친 등불
        u, v = r.uniform(-8, 8), r.uniform(-3.4, 3.4)
        m.quad(((u - .25, .1, v - 1.2), (u + .25, .1, v - 1.2), (u + .18, .1, v + 1.2), (u - .18, .1, v + 1.2)), ('g_rose', 'g_gold')[i % 2], (0, 1, 0))
    for i, p in enumerate(e(1.03, 0)):
        blob(m, p[0], .1, p[2], (.95, .45, .7), 40 + i, ('concd', 'stone'), 1, .2) if not far or i % 2 == 0 else None
    k = 6 if far else 12
    P = [(-7 + 14 * i / k, .35 + 1.7 * sin(pi * i / k), 1.0) for i in range(k + 1)]
    for a, b in zip(P, P[1:]):
        m.quad(((a[0], a[1], -.9), (b[0], b[1], -.9), (b[0], b[1], .9), (a[0], a[1], .9)), 'wood', (0, 1, 0))
        for z in (-.95, .95):
            m.quad(((a[0], a[1] - .3, z), (b[0], b[1] - .3, z), (b[0], b[1] + .05, z), (a[0], a[1] + .05, z)), 'red', (0, 0, z))
            m.beam((a[0], a[1] + .9, z), (b[0], b[1] + .9, z), .12, 'red', 3)
            if not far:
                m.beam((a[0], a[1], z), (a[0], a[1] + 1, z), .12, 'red', 3)
    if not far:
        for i in range(12):
            u, v = r.uniform(-8.5, 8.5), r.choice((-1, 1)) * r.uniform(2, 4.4)
            m.quad([(u + .5 * cos(a * tau / 6), .12, v + .5 * sin(a * tau / 6)) for a in range(6)], 'leaf1', (0, 1, 0))


def pavilion(m, far=False):
    """연못가 정자(8m): 붉은 기둥 여섯, 들린 처마, 안쪽 등불."""
    n = 6
    m.tube(0, 0, [(-.3, 4.4), (.5, 4.4), (.5, 0)], 'stone', n, False)
    for i in range(n):
        a = i * tau / n
        m.beam((3.4 * sin(a), .5, 3.4 * cos(a)), (3.4 * sin(a), 3.8, 3.4 * cos(a)), .34, 'red', 3 if far else 5)
    ring = lambda q, h, up=0: [(q * sin(i * tau / (2 * n)), h + (up if i % 2 == 0 else 0), q * cos(i * tau / (2 * n))) for i in range(2 * n)]
    m.loft([ring(5.3, 3.7, .6), ring(3, 5), ring(1.2, 6.4), ring(.1, 7.6)], lambda j, i: ('green', 'teal')[j % 2], False, caps=('woodd', False))
    for i in range(2 * n):
        a, b = ring(5.3, 3.68, .6)[i], ring(5.3, 3.68, .6)[(i + 1) % (2 * n)]
        m.beam(a, b, .16, 'g_gold', 3)
    m.box(0, 2.6, 0, .9, 1.1, .9, 'g_warm', bottom=True)
    if not far:
        for i in range(n):
            a, b = i * tau / n, (i + 1) * tau / n
            if i != 0:
                m.beam((3.4 * sin(a), 1.3, 3.4 * cos(a)), (3.4 * sin(b), 1.3, 3.4 * cos(b)), .12, 'red', 3)
        person(m, 1, .5, .6, 'cream')
        person(m, -.6, .5, -.8, 'violet')
        m.tube(0, 0, [(7.5, .3), (7.9, .3), (8.2, .05)], 'g_gold', 6, False)


def parkbench(m):
    m.box(0, .4, 0, 2, .1, .55, 'wood', bottom=True)
    m.box(0, .55, -.28, 2, .5, .08, 'wood', bottom=True)
    for s in (-1, 1):
        m.box(s * .8, 0, 0, .1, .4, .5, 'iron')
    person(m, -.45, 0, .1, 'pink')
    m.box(.45, .5, 0, .42, .66, .32, 'cream')
    m.box(.45, 1.18, 0, .24, .26, .24, 'skin')


def flowers(m, far=False):
    """화단(6m): 낮은 돌 테두리와 꽃."""
    r = random.Random(4)
    m.box(0, -.2, 0, 6, .55, 1.6, 'stone')
    m.box(0, .35, 0, 5.7, .06, 1.3, 'leaf0')
    for i in range(6 if far else 18):
        blob(m, r.uniform(-2.7, 2.7), .55, r.uniform(-.5, .5), (.34, .26, .34), i, (('petal0', 'petal1'), ('petal1', 'petal2'), ('leaf0', 'leaf1'), ('violet', 'g_lilac'))[i % 4], 1, .2)


def teahouse(m, far=False):
    """공원 찻집(13m): 기와 지붕, 종이창 불빛, 마루."""
    W, D = 13, 8
    m.box(0, -.3, 0, W + 2, .9, D + 2, 'stone')
    m.box(0, .6, 0, W, 3.2, D, 'cream')
    for s in 'flr':
        L = W if s == 'f' else D
        w = Wall(m, s, *((0, D/2) if s == 'f' else ((W/2) * (1 if s == 'r' else -1), 0)))
        k = 5 if s == 'f' else 3
        for i in range(k):
            a = (i - (k - 1)/2) * L / k
            w.rect(a, .9, L / k - .5, 2.4, .05, ('g_warm', 'g_pane'))
            if not far:
                for q in (-.25, 0, .25):
                    w.bar(a + q * L / k, .9, .08, 2.4, .1, 'woodd', False)
                w.bar(a, 2.0, L / k - .5, .08, .1, 'woodd')
        for i in range(k + 1):
            w.bar(-L/2 + L * i / k, .5, .3, 3.4, .3, 'woodd', False)
    e = lambda w, d, h: [(-w, h, -d), (0, h - .35, -d), (w, h, -d), (w, h, d), (0, h - .35, d), (-w, h, d)]
    m.loft([e(W/2 + 1.8, D/2 + 1.8, 3.9), e(W/2 - .5, 1.6, 5.8), e(W/2 - 1.6, .15, 6.8)], 'roof', False, caps=('woodd', 'roofd'))
    m.box(0, 6.6, 0, W - 2.6, .4, .5, 'concl')
    for i in range(3 if far else 6):
        lantern(m, -W/2 + W * (i + .5) / (3 if far else 6), 2.9, D/2 + 1.2, .3, 'g_rose' if i % 2 else 'g_warm', far)
    m.signh(Wall(m, 'f', 0, D/2 + .3), 0, 3.25, 3.4, .7, .1, 6)


# ---- 5. 교통 구역 ----
def viaduct(m, far=False, post=True):
    """고가 철도 한 칸(12m): 기둥, 상판, 난간, 아래 보라 띠 조명. viaspan 은 도로 위를 지나는 기둥 없는 칸."""
    if post:
        m.box(0, -.3, 0, 1.9, 7, 2.4, 'concl')
        m.loft([[(-1, 6, -1.4), (1, 6, -1.4), (1, 6, 1.4), (-1, 6, 1.4)], [(-1.3, 7.6, -4), (1.3, 7.6, -4), (1.3, 7.6, 4), (-1.3, 7.6, 4)]], 'concl', False)
    m.box(0, 7.6, 0, 12.06, 1.1, 8.4, 'conc', bottom=True)
    for z in (-1, 1):
        m.box(0, 8.7, z * 4.1, 12.06, .9, .22, 'concl')
        m.box(0, 7.75, z * 4.23, 12.06, .2, .1, 'g_violet', bottom=True)
        for k in (-.75, .75):
            m.box(0, 8.7, z * 2 + k, 12.06, .18, .14, 's_steel')
    if not far:
        for i in range(8):
            m.box(-5.4 + i * 1.5, 8.7, 0, .3, .1, 6.4, 'woodd')
        m.beam((0, 8.7, 0), (0, 14, 0), .2, 'ironl')
        m.beam((0, 13.6, -2.4), (0, 13.6, 2.4), .14, 'ironl')
    for z in (-2, 2):
        m.box(0, 13.3, z, 12.06, .05, .05, 'iron') if not far else None


def traincar(head):
    """불 켜진 전철 한 칸(18m)."""
    def make(m, far=False):
        L, D = 17.6, 2.9
        m.box(0, .5, 0, L, 3.1, D, 's_train', .25 if not far else 0, bottom=True)
        m.box(0, .15, 0, L - 3, .4, D - .6, 'iron', bottom=True)
        for s in (-1, 1):
            w = Wall(m, 'f' if s > 0 else 'b', 0, s * D/2)
            w.rect(0, 1.6, L - 1.4, 1.15, .04, ('g_pane', 'g_gold'))
            w.rect(0, .95, L - .4, .3, .05, 'g_violet')
            for i in range(0 if far else 9):
                w.bar(-L/2 + .8 + (L - 1.6) * i / 8, 1.5, .5, 1.4, .1, 's_train', False)
            for i in range(0 if far else 7):
                w.rect(-7 + i * 2.2 + (i % 3) * .3, 1.62, .4, .7, .07, ('navy', 'red', 'violet', 'teal')[i % 4])
        if not far:
            for u in (-6, -2, 2, 6):
                m.box(u, 3.6, 0, 2, .3, 1.6, 'concl')
        if head:
            w = Wall(m, 'r', L/2, 0)
            w.rect(0, 1.6, 2.2, 1.3, .05, 'black')
            w.rect(0, 2.95, 1.6, .35, .06, 'g_gold')
            for a in (-1, 1):
                w.rect(a * .95, .95, .5, .35, .07, 'g_white')
    return make


def station(m, far=False):
    """고가역(38m): 유리 벽, 물결 지붕, 계단, 승강장 손님."""
    W = 38
    for i in range(4):
        m.box(-15 + i * 10, -.3, 0, 1.8, 7.9, 8, 'concl')
    m.box(0, 7.2, 0, W, 1.4, 15, 'conc', bottom=True)
    m.box(0, 7.3, 7.6, W, .3, .15, 'g_violet', bottom=True)
    for s in (-1, 1):
        w = Wall(m, 'f' if s > 0 else 'b', 0, s * 7.2)
        w.rect(0, 8.6, W - 1, 3.4, .02, ('g_coold', 'g_white'))
        for i in range(8 if far else 14):
            w.bar(-W/2 + .5 + (W - 1) * i / (7 if far else 13), 8.6, .3, 3.5, .24, 's_steel', False)
        w.bar(0, 8.6, W - 1, 1, .2, 's_dark')
        for i in range(0 if far else 11):
            w.rect(-16 + i * 3.2, 9.6, .5, 1.5, .06, ('navy', 'red', 'violet', 'teal')[i % 4])
    n = 10 if far else 20
    arc = lambda z, d=0: [(-W/2 - 1 + (W + 2) * i / n, 12.6 + 1.3 * abs(sin(i / n * pi * 3)) - d, z) for i in range(n + 1)]
    m.loft([arc(-8.6), arc(8.6)], 's_white', False, closed=False, out=(0, 1, 0))
    m.loft([arc(-8.6, .3), arc(8.6, .3)], 'conc', False, closed=False, out=(0, -1, 0))
    for z in (-8.6, 8.6):
        a, b = arc(z), arc(z, .35)
        for i in range(n):
            m.quad((a[i], a[i+1], b[i+1], b[i]), 'g_violet', (0, 0, z))
    m.signh(Wall(m, 'f', 0, 7.5), 0, 10.4, 11, 1.7, .2, 5)
    for i in range(6 if far else 14):                          # 앞 계단
        t = i / (6 if far else 14)
        m.box(-9 - 9 * t, -.2, 9.4, 9 / (6 if far else 14) + .02, 7.6 * (1 - t) + .2, 2.6, 'concl')
    if not far:
        rail(m, [(-9, 7.5, 10.6), (-18, 0, 10.6)], 1, 's_steel', 2)


def subway(m, far=False):
    """지하철 입구(7m): 유리 지붕, 내려가는 계단 불빛, 기둥 표지."""
    m.box(0, -.2, 0, 7, .4, 4, 'conc')
    for z in (-1.8, 1.8):
        m.box(0, .2, z, 6.6, 1, .25, 'concl')
        m.quad(((-3.2, 1.2, z), (3.2, 1.2, z), (3.2, 2.7, z), (-3.2, 3.3, z)), 's_steel', (0, 0, z)) if not far else None
    m.quad(((-2.8, .24, -1.6), (3, .24, -1.6), (3, .24, 1.6), (-2.8, .24, 1.6)), ('g_paned', 'g_pane'), (0, 1, 0))
    m.quad(((-3.2, .2, -1.7), (-3.2, .2, 1.7), (-3.2, 3, 1.7), (-3.2, 3, -1.7)), 'g_pane', (1, 0, 0))
    for i in range(0 if far else 6):
        m.box(-2 + i * .9, .24, 0, .12, .08, 3.2, 'concd')
    m.quad(((-3.7, 3.5, -2.3), (3.7, 2.9, -2.3), (3.7, 2.9, 2.3), (-3.7, 3.5, 2.3)), 's_white', (0, 1, 0))
    m.quad(((-3.7, 3.35, -2.3), (3.7, 2.75, -2.3), (3.7, 2.75, 2.3), (-3.7, 3.35, 2.3)), 'g_lilac', (0, -1, 0))
    m.signh(Wall(m, 'f', 0, 2.3), 0, 2.6, 5, .8, .05, 5)
    m.box(4.3, 0, 1.6, .3, 4.4, .3, 'iron')
    m.box(4.3, 3.6, 1.6, 1.3, 1.3, .4, 'g_violet', bottom=True)
    m.quad([(4.3 + .42 * cos(i * tau / 8), 4.25 + .42 * sin(i * tau / 8), 1.82) for i in range(8)], 'g_white', (0, 0, 1))
    if not far:
        for i in range(3):
            person(m, 4.6 + i * .8 - 1, 0, 2.9 + (i % 2) * .5, SHIRTS[i * 2])


def carbody(m, u, h, v, color, turn=0, far=False, lights=True):
    """작은 승용차(4m). turn=1 이면 앞이 +v."""
    f = (lambda a, y, b, w, H, d, c, **k: m.box(u + b, h + y, v + a, d, H, w, c, **k)) if turn else (lambda a, y, b, w, H, d, c, **k: m.box(u + a, h + y, v + b, w, H, d, c, **k))
    f(0, .3, 0, 4, .7, 1.75, color, bottom=True)
    f(-.2, 1.0, 0, 2.2, .55, 1.5, 'black')
    f(-.2, 1.52, 0, 1.9, .06, 1.45, color)
    if lights:
        f(2.01, .55, 0, .04, .2, 1.5, 'g_gold')
        f(-2.01, .55, 0, .04, .2, 1.5, 'g_red')
    if not far:
        for a in (-1.25, 1.25):
            f(a, 0, 0, .66, .6, 1.8, 'black')


def parking(m, far=False):
    """주차 건물(26m): 열린 네 층, 주차된 차, 층마다 불빛, 옥상 표지."""
    W, D, F, r = 26, 15, 3.2, random.Random(12)
    for j in range(5):
        y = j * F
        m.box(0, y - .3 if j else -.4, 0, W, .4, D, 'conc', bottom=True)
        if j < 4:
            m.quad(((-W/2 + .3, y + .1, -D/2 + 4), (W/2 - .3, y + .1, -D/2 + 4), (W/2 - .3, y + F - .4, -D/2 + 4), (-W/2 + .3, y + F - .4, -D/2 + 4)), ('g_coold', 'g_cool'), (0, 0, 1))
            m.box(0, y + F - .5, D/2 - 2.5, W - 2, .1, .3, 'g_white', bottom=True) if not far else None
        for s in (-1, 1):
            m.box(0, y + .1, s * (D/2 - .1), W, .85, .2, ('concl', 'violet')[j % 2])
            m.box(s * (W/2 - .1), y + .1, 0, .2, .85, D, 'concl')
        for i in range(6):
            if r.random() < .75 and j < 5:
                c = r.choice(('red', 'blue', 'white', 'teal', 'yellow', 'violet'))
                if far:
                    m.box(-W/2 + 2.6 + i * 4.1, y + .4, D/2 - 2.6, 1.8, 1.1, 3.8, c)
                else:
                    carbody(m, -W/2 + 2.6 + i * 4.1, y + .1, D/2 - 2.6, c, 1, True, r.random() < .4)
    for i in range(5):
        for z in (-1, 1):
            m.box(-W/2 + .4 + (W - .8) * i / 4, 0, z * (D/2 - .5), .5, F * 4, .5, 'concl')
    m.box(W/2 - 2.4, 0, -D/2 + 2.6, 4.6, F * 4 + 3.4, 5, 'concd')
    m.signh(Wall(m, 'f', 0, D/2 + .05), -5, F * 4 + 1.1, 8, 1.9, .1, 8)
    m.box(-5, F * 4 + .9, D/2 - .1, 8.4, 2.3, .2, 'black', bottom=True)
    blade(m, W/2 - .9, 4, D/2 + .9, 1.6, 6.6, 5, 'g_violet') if not far else None


def busstop(m, far=False):
    """버스 정류장(6m): 불 켜진 광고판(지어낸 그림)과 의자."""
    m.box(0, 2.5, 0, 6, .16, 1.8, 's_white', bottom=True)
    m.box(0, 2.42, 0, 5.8, .08, 1.6, 'g_white', bottom=True)
    m.quad(((-2.9, .3, -.8), (1.4, .3, -.8), (1.4, 2.4, -.8), (-2.9, 2.4, -.8)), 's_dark', (0, 0, 1))
    m.box(2.3, .2, -.2, 1.3, 2.1, .25, ('g_violet', 'g_rose'))
    m.box(-.8, .45, -.4, 3.6, .1, .5, 'wood', bottom=True)
    for u in (-2.9, 2.95):
        m.box(u, 0, -.8, .12, 2.5, .12, 'iron')
    if not far:
        for i in range(3):
            person(m, -2.2 + i * 1.5, 0, .2 + (i % 2) * .5, SHIRTS[i * 3])


# ---- 어디서나 ----
def tree(seed):
    """가로수(6m)."""
    def make(m, far=False):
        r = random.Random(seed)
        m.tube(0, 0, [(-.3, .2), (2.6, .13)], 'bark', 4 if far else 5, False, False)
        for i in range(2 if far else 4):
            blob(m, r.uniform(-.8, .8) * (i > 0), 3.4 + i * .75, r.uniform(-.8, .8) * (i > 0), (1.75 - i * .2, 1.35, 1.7 - i * .2), seed * 7 + i, ('leaf0', 'leaf1'), 1, .2)
    return make


def cars(seed):
    """길가에 세운 차 두 대(11m)."""
    def make(m, far=False):
        r = random.Random(seed)
        for i in range(2):
            carbody(m, -2.8 + i * 5.6, 0, 0, r.choice(('red', 'blue', 'white', 'teal', 'yellow', 'violet', 'navy')), 0, far)
    return make


def walkers(seed, n=5):
    def make(m):
        r = random.Random(seed)
        for i in range(n):
            person(m, (i - n/2) * .95 + r.uniform(-.2, .2), 0, r.uniform(-.8, .8), r.choice(SHIRTS), r.random() < .15)
        if seed % 2:
            u, v = -n * .5 - .4, .2
            m.box(u, .3, v, .3, .5, .8, 'cream')
            m.box(u, .8, v + .4, .3, .3, .3, 'cream')
    return make


def vending(m):
    """자판기 둘."""
    for u, c, g in ((-.65, 'red', 'g_rose'), (.65, 'blue', 'g_cool')):
        m.box(u, 0, 0, 1.15, 2.05, .8, c)
        m.quad(((u - .45, .85, .42), (u + .45, .85, .42), (u + .45, 1.85, .42), (u - .45, 1.85, .42)), g, (0, 0, 1))
        for j in range(2):
            m.box(u, .95 + j * .45, .44, .8, .24, .04, ('orange', 'teal')[j])


def planter(m):
    m.box(0, 0, 0, 2.2, .6, .8, 'stone')
    for i in range(3):
        blob(m, (i - 1) * .65, .85, 0, (.45, .42, .4), i + 3, ('leaf0', 'leaf1') if i != 1 else ('petal0', 'petal1'), 1, .2)


def citylamp(color):
    """거리 등(4.6m). 도로 조명탑보다 낮고 벽에서 떨어져 선다."""
    def make(m):
        m.beam((0, -.2, 0), (0, 4.2, 0), .13, 'iron', 4)
        m.box(0, 3.9, 0, 1.5, .08, .08, 'iron', bottom=True)
        for s in (-1, 1):
            m.tube(s * .7, 0, [(3.3, .14), (3.5, .26), (3.85, .22), (3.95, .05)], color, 6, False)
    return make


def skyline(seed):
    """먼 지평선 도시(170m): 창 켜진 빌딩 윤곽. 가장 먼 배경이다."""
    def make(m):
        r = random.Random(seed)
        u, i = -85, 0
        while u < 80:
            w = r.uniform(9, 19)
            h = r.choice((22, 30, 40, 55, 72, 95)) * r.uniform(.8, 1.15)
            v, d = r.uniform(-14, 10), r.uniform(10, 15)
            m.win(u + w/2, -2, v, w, h, d, r.choice(('b_navy', 'b_plum', 'b_slate', 'b_blue', 'b_teal', 'c_violet')), seed=seed * 50 + i, sides='flr', bay=3.)
            if i % 3 != 1:
                m.box(u + w/2, h - 2, v, w + .4, 1.0, d + .4, r.choice(('g_violet', 'g_blue', 'g_pink', 'g_cyan', 'g_gold')), bottom=True)
            if h > 60:
                m.beam((u + w/2, h, v), (u + w/2, h + 14, v), .8, 's_steel', 3)
                m.box(u + w/2, h + 14, v, 1.3, 1.3, 1.3, 'g_red', bottom=True)
            u += w * r.uniform(1.0, 1.4)
            i += 1
    return make


PAIRS = dict(
    towera=tower(1, 20, 16, 52, 'b_navy', 'g_violet', 'step', signs=(0, 1), awn='violet', shops=(2, 11, 7)),
    towerb=tower(2, 17, 15, 40, 'b_plum', 'g_pink', 'slant', signs=(2, 3), awn='red', shops=(10, 3, 12)),
    towerc=tower(3, 22, 17, 46, 'b_slate', 'g_gold', 'frame', signs=(4, 5), awn='teal', shops=(4, 13, 9)),
    towerd=tower(4, 16, 16, 58, 'b_blue', 'g_lilac', 'round', signs=(6, 7), awn='orange', shops=(11, 14, 2)),
    towere=tower(5, 21, 15, 33, 'b_teal', 'g_aqua', 'garden', signs=(8, 9), awn='green', shops=(7, 12, 15)),
    blocka=block(11, 17, 13, 4, 'c_brick', ('g_pane', 'g_warm'), ('red', None, 'cream'), (2, 10, 12), (10, 1), 'g_orange'),
    blockb=block(12, 14, 12, 5, 'c_cream', ('g_pane', 'g_cool'), ('green', 'yellow'), (11, 3), (11,), 'g_gold', 'slope'),
    blockc=block(13, 20, 13, 3, 'c_mint', ('g_warm', 'g_pane'), (None, 'teal', 'orange'), (7, 14, 4, 9), (12, 3), 'g_aqua', 'garden'),
    blockd=block(14, 15, 14, 6, 'c_rose', ('g_pane', 'g_cool'), ('pink', None), (13, 2), (13, 5), 'g_pink'),
    blocke=block(15, 18, 12, 4, 'c_violet', ('g_cool', 'g_pane'), ('violet', 'cream'), (9, 12, 15), (14, 7), 'g_violet', 'garden'),
    blockf=block(16, 13, 12, 3, 'c_sand', ('g_warm',), ('orange', 'red'), (10, 1), (15,), 'g_warm', 'slope'),
    stand=stand, pit=pit, bigscreen=bigscreen, clocktower=clocktower,
    stalla=stall(21, 'tent', 'red', 'cream', 10), stallb=stall(22, 'lean', 'orange', 'white', 12), stallc=stall(23, 'tent', 'teal', 'cream', 2), stalld=stall(24, 'lean', 'yellow', 'red', 7),
    marketgate=marketgate, string=lightstring('g_warm', 'g_orange'), foodyard=foodyard, scooters=scooters,
    quayseat=quayseat, riverlamp=riverlamp, ferry=ferry, rowboat=rowboat, bridge=bridge, lumentower=lumentower,
    cherrya=cherry(1, 1), cherryb=cherry(2, 1), cherryc=cherry(5, 1), stonelamp=stonelamp, pond=pond, pavilion=pavilion, flowers=flowers, teahouse=teahouse,
    viaduct=viaduct, viaspan=lambda m, far=False: viaduct(m, far, False), traincar=traincar(False), trainhead=traincar(True), station=station, subway=subway, parking=parking, busstop=busstop,
    tree=tree(3), carsa=cars(1), carsb=cars(4))
TRIM = dict(petals=petals, parkbench=parkbench, walkersa=walkers(1), walkersb=walkers(2), walkersc=walkers(5, 3), vending=vending, planter=planter,
            lampgold=citylamp('g_gold'), lampwarm=citylamp('g_warm'), lamprose=citylamp('g_rose'), lamplilac=citylamp('g_lilac'))
BACK = dict(rivera=riverfront(1), riverb=riverfront(2), riverc=riverfront(3), skylinea=skyline(1), skylineb=skyline(2))
MODELS = {}
for _n, _f in PAIRS.items():
    MODELS[_n] = _f
    MODELS[_n + '-far'] = (lambda f: lambda m: f(m, far=True))(_f)
MODELS.update(TRIM)
MODELS.update(BACK)
