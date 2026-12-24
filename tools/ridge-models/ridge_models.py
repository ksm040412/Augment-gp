"""리지 파크 모델 모양. m 은 aero-models/build.py 의 Model. (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0."""
import math, random
import bmesh
from mathutils import Vector

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
COLORS = dict(
    pine0=0x1f4a33, pine1=0x4f8a3f, fir0=0x1c4238, fir1=0x3f7a4a, young0=0x35693a, young1=0x79a944, gold0=0xa8702a, gold1=0xe0b04a, bark=0x5d4635,
    bush0=0x3c6a33, bush1=0x86ab48, rock=0x958f87, rockdark=0x6f6d6c, rocklight=0xb5aea3, moss=0x7d9148, turf=0x7f9f45,
    timber=0xa5703f, timberdark=0x7a4f31, timberlight=0xc79a62, plaster=0xe9e2d0, stone=0x8c8a84, shingle=0x4a4f57, shinglered=0x8d4436,
    pane=0x35505f, lampglass=0xf3d58c, rail=0xeef1ee, metal=0x8b979c, red=0xc64a35, blue=0x2f6f9f, cream=0xf2ead2, skin=0xc99c7c,
    flowery=0xf0c73c, flowerw=0xf4f1e6, flowerp=0xb678b8, grassblade=0x7fa63e, straw=0xc9b070)
WOOD = ('timberdark', 'timber')


def hexa(x):
    return x


# ---- 숲 ----
def conifer(H, R, tiers, n, lo, hi, seed, trunk=.12, skirt=.13):
    """층마다 끝이 들쭉날쭉한 고깔을 겹친 침엽수. 위 고깔에 가린 안쪽은 어둡고 가지 끝은 밝다."""
    def make(m):
        r = random.Random(seed)
        base, bm = H * skirt, m.bm
        m.tube(0, 0, [(-.8, H * trunk * .16 + .06), (base + H * .1, H * trunk * .11 + .04)], 'bark', 5 if n > 5 else 3, False, False)
        for k in range(tiers):
            t = k / tiers
            z0 = base + (H - base) * t ** .92
            z1 = min(H, z0 + (H - base) / tiers * (1.75 if n > 5 else 1.95))
            rr = R * (1 - t) ** .82 * r.uniform(.92, 1.08) + R * .05
            lean, ph = (r.uniform(-.05, .05) * R, r.uniform(-.05, .05) * R), r.random()
            ring = []
            for i in range(n):
                a = (i + ph) * tau / n
                q = rr * ((1.1 if i % 2 else .84) if n > 5 else 1) * r.uniform(.93, 1.07)
                ring.append((lean[0] + q * sin(a), z0 - (.13 * rr if i % 2 else -.10 * rr), lean[1] + q * cos(a)))
            tip = (lean[0] * .5, z1, lean[1] * .5)
            m.loft([ring, [tip] * n], (lo, hi)[::-1] if False else (hi, lo), False)
            if n > 5:                                     # 아래에서 올려다본 어두운 안쪽
                hub = (0, z0 + rr * .22, 0)
                m.loft([[hub] * n, ring], lo, False)
    return make


def blob(m, u, h, v, size, seed, colors, sub=1, rough=.22, cut=-.25):
    """찌그러뜨린 공(바위·덤불). colors = (옆면, 위를 보는 면)."""
    r = random.Random(seed)
    made = bmesh.ops.create_icosphere(m.bm, subdivisions=sub, radius=1)['verts']
    for p in made:
        k = 1 + r.uniform(-rough, rough)
        q = p.co * k
        q.z = max(q.z, cut)
        p.co = Vector((u + q.x * size[0], -v + q.y * size[2], h + q.z * size[1]))
    faces = list({f for p in made for f in p.link_faces})
    low = [f for f in faces if all(p.co.z < h + cut * size[1] + 1e-4 for p in f.verts)]
    bmesh.ops.delete(m.bm, geom=low, context='FACES')
    faces = [f for f in faces if f.is_valid]
    for f in faces:
        f.normal_update()
        m._paint([f], colors[1] if f.normal.z > .62 else colors[0], False)
    return faces


def bush(seed, colors=(('bush0', 'bush1'), 'bush1')):
    def make(m):
        r = random.Random(seed)
        for k in range(3):
            s = r.uniform(.75, 1.15) * (1 if k else 1.25)
            blob(m, (k - 1) * .95 + r.uniform(-.2, .2), .35, r.uniform(-.45, .45), (s, s * .95, s * .9), seed * 9 + k, colors)
    return make


def bush_far(m):
    blob(m, 0, .35, 0, (1.9, 1.1, 1.1), 3, (('bush0', 'bush1'), 'bush1'), 0, .1)


def rock(size, seed, extra=(), sub=1):
    def make(m):
        blob(m, 0, size[1] * .12, 0, size, seed, (('rockdark', 'rock'), 'rocklight'), sub)
        for i, (u, v, k) in enumerate(extra):
            blob(m, u, size[1] * .1 * k, v, tuple(x * k for x in size), seed + 50 + i, (('rockdark', 'rock'), 'moss' if i % 2 else 'rocklight'), sub)
    return make


def cliff(W, H, D, nu, nh, seed):
    """층이 진 바위 절벽 한 판. 앞(+v)을 보고, 양 끝은 낮아져 언덕에 묻힌다."""
    def make(m):
        r = random.Random(seed)
        g = [[None] * (nu + 1) for _ in range(nh + 1)]
        depth = [r.uniform(-1, 1) for _ in range(nu + 1)]
        for j in range(nh + 1):
            t = j / nh
            for i in range(nu + 1):
                e = min(i, nu - i) / (nu / 2)
                top = H * min(1, .5 + .9 * e) * (1 + .1 * sin(i * 2.3 + seed))
                ledge = (j % 2) * .85
                lean = -t * D * .5 - ledge * (t > 0) * .9 + depth[i] * D * .16 * (1 - .4 * t)
                g[j][i] = (-W / 2 + W * i / nu + r.uniform(-.25, .25) * W / nu * (0 < i < nu), -1.2 + (top + 1.2) * t + r.uniform(-.3, .3) * (0 < j < nh),
                           lean + r.uniform(-.4, .4) - (1 - min(1, e * 2.6)) * D * .4)
        for j in range(nh):
            for i in range(nu):
                a, b, c, d = g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]
                band = 'rocklight' if (j + i // 3) % 3 == 0 else 'rock'
                lo = 'rockdark' if j % 2 == 0 else 'rock'
                tri = [(a, b, c), (a, c, d)] if (i + j) % 2 else [(a, b, d), (b, c, d)]
                for q in tri:
                    m.quad(q, (lo, band), (0, .35, 1))
        back = [(p[0], p[1] - .4 + .1 * H, p[2] - D * .75) for p in g[nh]]
        low = [(p[0], -1.2, p[2] - D * 1.15) for p in g[nh]]
        for i in range(nu):                                # 꼭대기 풀밭과 뒤 비탈
            m.quad((g[nh][i], g[nh][i + 1], back[i + 1], back[i]), 'moss', (0, 1, 0))
            m.quad((back[i], back[i + 1], low[i + 1], low[i]), ('turf', 'moss'), (0, .5, -1))
    return make


def spire(m):
    """암벽 구간 상징: 세 갈래 바위 봉우리."""
    for u, v, s, h, seed in ((0, 0, 4.6, 19, 4), (-6.2, 1.4, 3.5, 12.5, 8), (5.6, 2.2, 3.2, 9.5, 12)):
        r = random.Random(seed)
        n, rings = 7, []
        for j, t in enumerate((0, .16, .38, .62, .84, 1)):
            q = s * (1 - .8 * t ** 1.25) * (1.1 if j % 2 else .95)
            rings.append([(u + (q * r.uniform(.84, 1.16)) * sin(i * tau / n) + t * 1.2, -1.2 + (h + 1.2) * t + (r.uniform(-.4, .4) if 0 < j < 5 else r.uniform(-.7, 0) * (j == 5)),
                           v + (q * r.uniform(.84, 1.16)) * cos(i * tau / n)) for i in range(n)])
        m.loft(rings, lambda j, i: ('rockdark', 'rock') if j % 2 == 0 else ('rock', 'rocklight'), False, caps=(False, 'rocklight'))
    for i, (u, v, k) in enumerate(((-2.6, 5.2, 1.5), (3.6, 5.8, 1.1), (8.6, 4.2, 1.4), (-9.3, 3.6, 1.2))):
        blob(m, u, .2, v, (k * 1.2, k, k), 90 + i, (('rockdark', 'rock'), 'moss'))


def spire_far(m):
    for u, v, s, h in ((0, 0, 4.6, 19), (-6.2, 1.4, 3.5, 12.5), (5.6, 2.2, 3.2, 9.5)):
        m.tube(u, v, [(-1.2, s), (h * .4, s * .72), (h, s * .22)], ('rockdark', 'rocklight'), 5, False)


def net(m):
    """낙석 방지망 한 칸(10m): 기둥, 버팀줄, 가로줄과 마름모 철망."""
    for u in (-5, 0, 5):
        m.beam((u, -.8, 0), (u, 5.2, .55), .17, 'metal')
        m.beam((u, 5.1, .54), (u, .1, -2.6), .05, 'metal', 3)
    for h in (.5, 2.0, 3.5, 5.0):
        m.beam((-5, h, .1 * h), (5, h, .1 * h), .07, 'metal', 3)
    k = 1.5
    for i in range(-3, 7):
        for s in (1, -1):
            a, b = [i * k - 5, .5], [i * k - 5 + 4.5, 5.0]
            pts = []
            for u, h in (a, b):
                pts.append([u, h])
            for p, q in ((pts[0], pts[1]), (pts[1], pts[0])):        # 판 밖으로 나간 부분 자르기
                if p[0] < -5:
                    p[1] += -5 - p[0]; p[0] = -5
                if p[0] > 5:
                    p[1] -= p[0] - 5; p[0] = 5
            if pts[1][1] - pts[0][1] > .3:
                m.beam((s * pts[0][0], pts[0][1], .1 * pts[0][1] + .02), (s * pts[1][0], pts[1][1], .1 * pts[1][1] + .02), .035, 'metal', 3)


def net_far(m):
    for u in (-5, 0, 5):
        m.beam((u, -.8, 0), (u, 5.2, .55), .17, 'metal', 3)
    for h in (.5, 2.0, 3.5, 5.0):
        m.beam((-5, h, .1 * h), (5, h, .1 * h), .07, 'metal', 3)


def logs(m):
    for row, n in ((0, 4), (1, 3), (2, 2)):
        for i in range(n):
            z, x = .36 + row * .62, (i - (n - 1) / 2) * .74
            ring = lambda u: [(u, z + .36 * cos(a), x + .36 * sin(a)) for a in (k * tau / 7 for k in range(7))]
            d = ((i * 7 + row * 3) % 5) * .09
            m.loft([ring(-2.7 + d), ring(2.6 + d)], 'bark', False, caps=('timberlight', 'timberlight'))
    for u in (-1.9, 1.9):
        for s in (-1, 1):
            m.box(u, -.3, s * 1.62, .16, 1.9, .16, 'timberdark')


def logs_far(m):
    m.box(0, -.2, 0, 5.3, 1.0, 2.6, ('bark', 'timber'))
    m.box(0, .8, 0, 5.3, .9, 1.4, ('bark', 'timber'))


# ---- 풀밭 ----
def flowers(color, seed):
    """풀 사이로 고개를 내민 들꽃 한 무리(높이 0.35m 이하). 도로 옆 풀밭 그림이라 부딪히지 않는다."""
    def make(m):
        r = random.Random(seed)
        for k in range(9):
            u, v, h, a = r.uniform(-1.1, 1.1), r.uniform(-.5, .5), r.uniform(.16, .3), r.random() * pi
            d = (cos(a) * .10, sin(a) * .10)
            m.quad(((u - d[0], 0, v - d[1]), (u + d[0], 0, v + d[1]), (u, h * 1.05, v)), 'grassblade')
            if k % 3 != 2:
                q = r.uniform(.065, .1)
                m.quad([(u + q * cos(b), h + .02 + q * .45 * sin(b), v + q * sin(b)) for b in (0, pi / 2, pi, 3 * pi / 2)], color, (0, 1, 0))
                m.quad([(u + q * cos(b), h + q * .9 * sin(b), v) for b in (0, pi / 2, pi, 3 * pi / 2)], color)
    return make


# ---- 목조 건물 ----
def gable(m, u, v, w, d, h, rise, over, color='shingle', across=False, gablecolor=WOOD):
    """박공지붕. 용마루는 u 방향(across 면 v 방향). 벽 윗변 높이 h 에서 rise 만큼 솟고 처마는 over."""
    f = (lambda a, y, b: (u + b, y, v + a)) if across else (lambda a, y, b: (u + a, y, v + b))
    L, W = ((d, w) if across else (w, d))
    s, t = rise / (W / 2), .22
    e = W / 2 + over
    for k in (-1, 1):
        top = [(L / 2 + over * .8, h + rise + t, 0), (L / 2 + over * .8, h - s * over + t, k * e)]
        a = [f(-top[0][0], top[0][1], 0), f(top[0][0], top[0][1], 0), f(top[1][0], top[1][1], k * e), f(-top[1][0], top[1][1], k * e)]
        out = f(0, 1, k); out = (out[0] - f(0, 0, 0)[0], 1, out[2] - f(0, 0, 0)[2])
        m.quad(a, color, out)
        low = [(p[0], p[1] - t, p[2]) for p in a]
        m.quad(low, 'timberdark', (0, -1, 0))
        m.quad((a[3], a[2], low[2], low[3]), 'timberlight', (out[0], 0, out[2]))
        for i, j, g in ((0, 3, -1), (1, 2, 1)):
            n = f(g, 0, 0); n = (n[0] - f(0, 0, 0)[0], 0, n[2] - f(0, 0, 0)[2])
            m.quad((a[i], a[j], low[j], low[i]), 'timberlight', n)
    for g in (-1, 1):
        n = f(g, 0, 0); n = (n[0] - f(0, 0, 0)[0], 0, n[2] - f(0, 0, 0)[2])
        m.quad((f(g * L / 2, h, -W / 2), f(g * L / 2, h, W / 2), f(g * L / 2, h + rise, 0)), gablecolor, n)


def window(m, u, h, v, w, H, shutters='red', glass='pane'):
    m.quad(((u - w/2, h, v + .05), (u + w/2, h, v + .05), (u + w/2, h + H, v + .05), (u - w/2, h + H, v + .05)), glass, (0, 0, 1))
    m.box(u, h - .1, v + .05, w + .24, .1, .14, 'plaster')
    m.box(u, h + H, v + .05, w + .24, .1, .14, 'plaster')
    if shutters:
        for s in (-1, 1):
            m.quad([(u + s * (w/2 + .05), h, v + .07), (u + s * (w/2 + .42), h, v + .07), (u + s * (w/2 + .42), h + H, v + .07), (u + s * (w/2 + .05), h + H, v + .07)], shutters, (0, 0, 1))


def balcony(m, u, h, v, w, d=1.2):
    m.box(u, h, v + d/2, w, .16, d, 'timberdark', bottom=True)
    m.box(u, h + .9, v + d - .06, w, .12, .12, 'timberlight', bottom=True)
    n = max(2, round(w / 1.15))
    for i in range(n + 1):
        m.box(u - w/2 + .06 + (w - .12) * i / n, h + .16, v + d - .06, .1, .76, .08, 'timberlight')
    m.quad(((u - w/2, h + .3, v + d - .05), (u + w/2, h + .3, v + d - .05), (u + w/2, h + .62, v + d - .05), (u - w/2, h + .62, v + d - .05)), 'timber', (0, 0, 1))


def person(m, u, h, v, shirt, turn=0., up=False, far=False):
    if far:
        m.box(u, h, v, .42, 1.05, .3, shirt)
        return m.box(u, h + 1.05, v, .24, .3, .24, 'skin')
    m.tube(u, v, [(h, .17), (h + .55, .2), (h + 1.08, .24), (h + 1.18, .1)], shirt, 5, False)
    m.tube(u, v, [(h + 1.16, .1), (h + 1.3, .14), (h + 1.46, .08)], 'skin', 5, False)
    if up:
        for s in (-1, 1):
            m.beam((u + s * .2, h + 1.0, v), (u + s * .36, h + 1.55, v + .1), .1, 'skin', 3)


SHIRTS = ('red', 'blue', 'cream', 'flowery', 'pine1', 'plaster')


def pit(m, far=False):
    """산장풍 피트 한 동(44m): 돌 기단의 차고 여섯 칸 위에 목조 2층과 뾰족 지붕 셋."""
    W, D = 44, 15
    m.box(0, -.6, -D/2, W, 5.2, D, ('stone', 'plaster'))
    for i in range(6):
        u = -W/2 + W/6 * (i + .5)
        m.quad(((u - 2.7, 0, .06), (u + 2.7, 0, .06), (u + 2.7, 3.5, .06), (u - 2.7, 3.5, .06)), ('dark', 'pane'), (0, 0, 1))
        m.box(u, 3.5, .12, 5.8, .5, .3, SHIRTS[(i * 2) % 3], bottom=True)
        if not far:
            m.box(u - W/12, -.6, .16, .7, 5.0, .5, 'stone')
            m.quad(((u - 2.2, .1, .09), (u + 2.2, .1, .09), (u + 2.2, 1.0, .09), (u - 2.2, 1.0, .09)), 'inner', (0, 0, 1))
    m.box(0, 4.6, -D/2 - .4, W + .5, 3.4, D - .8, WOOD)
    if far:
        m.quad(((-W/2 + 1, 5.4, -.7), (W/2 - 1, 5.4, -.7), (W/2 - 1, 7.0, -.7), (-W/2 + 1, 7.0, -.7)), 'pane', (0, 0, 1))
    else:
        balcony(m, 0, 4.6, -.8, W, 1.7)
        for i in range(12):
            window(m, -W/2 + W/12 * (i + .5), 5.5, -.8, 1.5, 1.45, 'red' if i % 4 in (0, 3) else 'pine0')
        for u in (-W/2 + .3, -W/6, W/6, W/2 - .3):
            m.beam((u, 4.7, .7), (u, 8.0, .7), .24, 'timberdark')
    gable(m, 0, -D/2 - .4, W, D - .8, 8.0, 4.2, 1.5)
    for u in (-W/3, 0, W/3):
        gable(m, u, -2.9, 8.2, 6.6, 7.6, 4.1, .9, 'shinglered', True, ('timber', 'timberlight'))
        if not far:
            window(m, u, 8.5, .42, 1.8, 1.4, None, 'lampglass')
            for s in (-1, 1):
                m.beam((u + s * 4.4, 7.4, .95), (u, 11.7, .95), .22, 'timberlight')
    for u in (-W/2 + 5, W/2 - 5):
        m.box(u, 9, -10, 1.5, 4.6, 1.5, 'stone')
        m.box(u, 13.6, -10, 1.8, .3, 1.8, 'shingle')


def stand(m, far=False):
    """목조 관중석(36m): 계단 일곱 줄, 통나무 기둥, 나무 지붕, 관중."""
    W, rows = 36, 7
    for j in range(rows):
        m.box(0, -.6, -.9 - j * 1.55, W, 1.5 + j * .85, 1.56, ('timberdark', 'timber') if j % 2 else ('timber', 'timberlight'))
    r = random.Random(5)
    for j in range(rows):
        n = 14
        for i in range(n):
            if r.random() < .38:
                continue
            person(m, -W/2 + 1.6 + (W - 3.2) * (i + r.uniform(-.25, .25)) / (n - 1), .9 + j * .85 - .22, -.95 - j * 1.55, SHIRTS[r.randrange(6)], up=r.random() < .3 and not far, far=True if far else r.random() < .45)
    back = -.9 - rows * 1.55
    for i in range(5):
        u = -W/2 + .8 + (W - 1.6) * i / 4
        m.beam((u, -.6, back), (u, 12.2, back), .42, 'timberdark')
        if not far:
            m.beam((u, 9.0, back), (u, 11.4, back + 7), .26, 'timber')
            m.beam((u, -.6, .2), (u, 1.6, .2), .24, 'timberdark')
    m.box(0, -.6, back - .2, W, 8.4, .3, WOOD)
    a, b = 11.3, 12.8
    e = [(-W/2 - 1, b, back - 1.6), (W/2 + 1, b, back - 1.6), (W/2 + 1, a, 1.2), (-W/2 - 1, a, 1.2)]
    m.quad(e, 'shingle', (0, 1, 0))
    m.quad([(p[0], p[1] - .35, p[2]) for p in e], 'timberlight', (0, -1, 0))
    m.quad((e[3], e[2], (e[2][0], a - .35, 1.2), (e[3][0], a - .35, 1.2)), 'red', (0, 0, 1))
    for s, i, j in ((-1, 0, 3), (1, 1, 2)):
        m.quad((e[i], e[j], (e[j][0], e[j][1] - .35, e[j][2]), (e[i][0], e[i][1] - .35, e[i][2])), 'timber', (s, 0, 0))


def flag(m, color='red'):
    m.beam((0, -.6, 0), (0, 11, 0), .16, 'rail', 4)
    n = 5
    top = [(i * .62, 10.8 - .05 * i, .16 * sin(i * 1.5)) for i in range(n)]
    low = [(i * .60, 8.9 - .07 * i, .22 * sin(i * 1.5 + .5)) for i in range(n)]
    for i in range(n - 1):
        m.quad((top[i], top[i+1], low[i+1], low[i]), color if i % 2 == 0 else 'cream', (0, 0, 1))


def flags(m):
    for i, c in enumerate(('red', 'blue', 'flowery')):
        n0 = len(m.bm.verts)
        flag(m, c)
        m.bm.verts.ensure_lookup_table()
        for p in m.bm.verts[n0:]:
            p.co.x += (i - 1) * 5.5


def lodge(m, far=False):
    """마지막 구간 큰 산장(20m): 돌 1층, 목조 2·3층, 넓은 처마, 발코니 두 줄."""
    W, D = 20, 13
    m.box(0, -1.5, 0, W, 4.9, D, ('stone', 'plaster'))
    m.box(0, 3.4, 0, W + .4, 5.6, D + .4, WOOD)
    gable(m, 0, 0, W + .4, D + .4, 9.0, 5.4, 2.0, 'shingle', True, ('timber', 'timberlight'))
    f = D/2 + .2
    if far:
        for h, n in ((.7, 4), (4.2, 5), (7.0, 5)):
            m.quad(((-W/2 + 1.5, h, f + .06), (W/2 - 1.5, h, f + .06), (W/2 - 1.5, h + 1.4, f + .06), (-W/2 + 1.5, h + 1.4, f + .06)), 'pane' if h != 4.2 else 'lampglass', (0, 0, 1))
    else:
        for i in range(5):
            u = (i - 2) * 3.7
            window(m, u, .7, D/2, 1.7, 1.6, None if i == 2 else 'red')
            window(m, u, 4.3, f, 1.6, 1.6, 'red', 'lampglass' if i in (1, 2) else 'pane')
            window(m, u, 7.2, f, 1.5, 1.4, 'pine0', 'lampglass' if i == 3 else 'pane')
        window(m, 0, 10.6, f, 2.2, 1.8, None, 'lampglass')
        balcony(m, 0, 3.4, f, W, 1.6)
        balcony(m, 0, 6.5, f, W - 3, 1.4)
        for s in (-1, 1):
            m.beam((s * (W/2 + 1.7), 7.6, f + 1.7), (0, 14.6, f + 1.7), .3, 'timberlight')
            m.beam((s * (W/2 - .5), 3.5, f + 1.4), (s * (W/2 - .5), 8.7, f + 1.4), .26, 'timberdark')
            for i in range(3):                                   # 옆벽 창
                v = (i - 1) * 3.6
                for h in (4.3, 7.0):
                    x = s * (W/2 + .26)
                    m.quad(((x, h, v - .7), (x, h, v + .7), (x, h + 1.4, v + .7), (x, h + 1.4, v - .7)), 'pane', (s, 0, 0))
    m.box(5.5, 10, -2.5, 1.6, 5.6, 1.6, 'stone')
    m.box(5.5, 15.6, -2.5, 2, .3, 2, 'shingle')


def cabin(m, far=False):
    """통나무 오두막(7m)."""
    m.box(0, -1.2, 0, 7, 1.5, 5.4, 'stone')
    m.box(0, .3, 0, 6.8, 2.7, 5.2, WOOD)
    gable(m, 0, 0, 6.8, 5.2, 3.0, 2.5, 1.0, 'shinglered')
    m.quad(((-.55, .3, 2.68), (.55, .3, 2.68), (.55, 2.4, 2.68), (-.55, 2.4, 2.68)), 'timberlight', (0, 0, 1))
    if far:
        return
    for s in (-1, 1):
        window(m, s * 2.1, 1.1, 2.6, 1.1, 1.1, 'pine1', 'lampglass')
        for h in (.8, 1.4, 2.0, 2.6):
            m.box(s * 3.4, h, 2.6, .5, .2, .2, 'timberlight', bottom=True)
    m.box(1.9, 4.2, -.9, .8, 2.2, .8, 'stone')
    m.box(-4.6, -.6, .6, 1.4, 1.5, 2.6, ('bark', 'timberlight'))


def deck(m, far=False):
    """전망대(22m): 비탈 위 목조 데크, 난간, 가운데 정자, 망원경, 관중."""
    W, D, H = 22, 8, 3.2
    for i in range(6):
        for v in (-D/2 + .5, D/2 - .5):
            u = -W/2 + .6 + (W - 1.2) * i / 5
            m.beam((u, -3.5, v), (u, H, v), .34, 'timberdark')
            if not far and i < 5 and v > 0:
                m.beam((u, .4, v), (u + (W - 1.2) / 5, H - .2, v), .18, 'timber')
    m.box(0, H, 0, W, .35, D, ('timberdark', 'timberlight'), bottom=True)
    for h in ((1.15,) if far else (.55, 1.15)):
        m.box(0, H + h, D/2 - .1, W, .12, .12, 'timberlight', bottom=True)
    n = 6 if far else 14
    for i in range(n + 1):
        m.box(-W/2 + .08 + (W - .16) * i / n, H + .3, D/2 - .1, .13, .95, .13, 'timberlight')
    for u in (-3, 3):
        for v in (-2.6, 2.4):
            m.beam((u, H, v), (u, H + 3.4, v), .26, 'timberdark')
    gable(m, 0, -.1, 6.4, 5.6, H + 3.4, 2.4, 1.1, 'shinglered', True)
    r = random.Random(11)
    for i in range(20):
        u = -W/2 + 1.2 + (W - 2.4) * i / 19 + r.uniform(-.3, .3)
        person(m, u, H + .33, r.choice((2.9, 2.6, 1.6)), SHIRTS[r.randrange(6)], up=r.random() < .4 and not far, far=far or i % 3 == 0)
    if not far:
        for u in (-8.6, 8.6):
            m.beam((u, H + .3, 3), (u, H + 1.25, 3), .14, 'metal')
            m.beam((u, H + 1.2, 2.6), (u, H + 1.5, 3.6), .28, 'blue', 6)
    for s in (-1, 1):
        m.beam((s * W/2, H, -3), (s * W/2, H + 6.4, -3), .14, 'rail')
        m.quad(((s * W/2, H + 6.3, -3), (s * (W/2 + 2.1), H + 6.1, -3), (s * (W/2 + 2.1), H + 4.9, -3), (s * W/2, H + 5.0, -3)), 'red' if s < 0 else 'blue')


def crowd(m, far=False):
    """풀밭 언덕의 서 있는 관중 한 무리(10m)."""
    r = random.Random(21)
    for i in range(16):
        person(m, r.uniform(-5, 5), -.1, r.uniform(-1.6, 1.6), SHIRTS[r.randrange(6)], up=r.random() < .4 and not far, far=far or i % 2 == 0)


def sag(a, b, drop, n):
    for i in range(n + 1):
        t = i / n
        yield tuple(x + (y - x) * t - (drop * 4 * t * (1 - t) if k == 1 else 0) for k, (x, y) in enumerate(zip(a, b)))


# 케이블카: 도로를 가로지르는 줄(배치 자리 바닥 기준). 도로 가운데는 v=52, 도로 높이는 약 -7.5
ROPE = [(0, 9.6, 4), (0, 12.6, 30), (0, 12.6, 80), (0, 43, 142)]
DROP = (.3, 1.2, 1.4)


def rope(v):
    k = next(i for i in range(3) if v <= ROPE[i + 1][2])
    a, b = ROPE[k], ROPE[k + 1]
    t = (v - a[2]) / (b[2] - a[2])
    return a[1] + (b[1] - a[1]) * t - .2 - DROP[k] * 4 * t * (1 - t)


def station(m, far=False):
    m.box(0, -1.5, -3, 12, 4.6, 14, ('stone', 'plaster'))
    m.box(0, 3.1, -7, 12.4, 5.4, 6, WOOD)
    for u in (-5.6, 5.6):
        for v in (-1, 3.6):
            m.beam((u, 3, v), (u, 9.6, v), .4, 'timberdark')
    gable(m, 0, -3, 12.4, 14, 9.4, 4.4, 1.5, 'shinglered', True, ('timber', 'timberlight'))
    m.box(0, 3.1, 3.9, 12, .9, .16, 'timberlight')
    m.quad(((-3, .2, 4.08), (3, .2, 4.08), (3, 2.7, 4.08), (-3, 2.7, 4.08)), 'pane', (0, 0, 1))
    if not far:
        for u in (-4.2, 4.2):
            window(m, u, .9, 4.0, 1.3, 1.3, 'red', 'lampglass')
        m.loft([[(2.2 * cos(a), 9.6 - k * .3, 1 + 2.2 * sin(a)) for a in (i * tau / 14 for i in range(14))] for k in (0, 1)], 'metal', False, caps=('metal', 'metal'))
    pylon(m, ROPE[1], 11)
    pylon(m, ROPE[2], 11)
    cables(m, far)
    for s, v in ((-1, 41), (1, 62), (-1, 112), (1, 16)):              # 도로 위를 지나는 곤돌라
        n0 = len(m.bm.verts)
        gondola(m, far)
        m.bm.verts.ensure_lookup_table()
        for p in m.bm.verts[n0:]:
            p.co += Vector((s * 2.6, -v, rope(v)))


def pylon(m, top, deep):
    u, h, v = top
    for s in (-1, 1):
        m.beam((s * 2.1, -deep, v), (s * .5, h + .2, v), .5, 'rail')
    for t in (.3, .55, .8):
        w = 2.1 - 1.6 * t
        m.beam((-w, h * t, v), (w, h * t + 1.2, v), .16, 'metal')
    m.box(0, h, v, 6.2, .45, .7, 'red', bottom=True)
    for s in (-1, 1):
        m.box(s * 2.6, h - .35, v, .4, .4, 2.2, 'metal', bottom=True)


def cables(m, far):
    for s in (-1, 1):
        for k in range(len(ROPE) - 1):
            a, b = [(s * 2.6, p[1] - .2, p[2]) for p in ROPE[k:k+2]]
            pts = list(sag(a, b, DROP[k], (2, 8, 5)[k] if not far else (1, 4, 3)[k]))
            for p, q in zip(pts, pts[1:]):
                m.beam(p, q, .09, 'dark', 3)


def gondola(m, far=False):
    """곤돌라 한 칸. 기준점은 줄에 매달린 곳(h=0). 빨강과 크림색."""
    m.beam((0, 0, 0), (0, -1.5, 0), .12, 'metal', 3 if far else 4)
    n = 4 if far else 8
    ring = lambda h, a, b: [(a * cos((i + .5) * tau / n), h, b * sin((i + .5) * tau / n)) for i in range(n)]
    m.loft([ring(-3.9, .8, 1.0), ring(-3.6, 1.2, 1.5), ring(-2.7, 1.3, 1.6), ring(-1.85, 1.2, 1.45), ring(-1.5, .8, 1.0)] if not far else [ring(-3.8, 1.3, 1.6), ring(-2.7, 1.5, 1.8), ring(-1.6, 1.1, 1.4)],
           (lambda j, i: ('red' if j < 2 else 'cream') if j != 2 else 'pane') if not far else (lambda j, i: 'red' if j == 0 else 'pane'), False, caps=('red', 'cream'))


def chairs(m):
    """산장 마당: 탁자, 파라솔."""
    for u, v, c in ((-4, 0, 'red'), (0, 1.4, 'cream'), (4, -.4, 'blue')):
        m.box(u, .72, v, 1.7, .1, 1.1, 'timberlight', bottom=True)
        m.beam((u, -.4, v), (u, 2.7, v), .09, 'metal', 4)
        m.tube(u, v, [(2.2, 1.5), (2.85, .03)], c, 8, False, False)
        for s in (-1, 1):
            m.box(u, .42, v + s * .95, 1.7, .08, .35, 'timber', bottom=True)
        person(m, u + 1.3, -.05, v + .3, SHIRTS[int(u) % 6])


def sign(m):
    """숲길 나무 안내판(글자 없음)."""
    for u in (-1.3, 1.3):
        m.box(u, -.6, 0, .2, 3.4, .2, 'timberdark')
    m.box(0, 1.2, .06, 3.2, 1.3, .16, ('timber', 'timberlight'), bottom=True)
    gable(m, 0, .05, 3.2, .5, 2.75, .35, .25, 'shinglered')


# ---- high valley lake, hand-built opaque water / timber leisure scenery ----
COLORS.update(lake_deep=0x367c9d,lake_mid=0x499ab2,lake_edge=0x74b4ae,lake_ripple=0x91c8d2,
              gravel=0xb6aa87,bank=0x879254,tentblue=0x417584,tentred=0xb76d48,tentcream=0xd5c5a0,
              fabricdark=0x374c4b,canvas=0xc4b18a)
def alpine_lake(m, far=False):
    # Same low silhouette and water level in both LODs. The runtime terrain
    # depresses the matching ellipse. No transparency or reflection pass.
    n = 36 if not far else 24
    def ring(f,h):
        return [(50*f*(1+.035*sin(i*tau/n*3)+.022*cos(i*tau/n*7))*cos(i*tau/n),
                 h, 18*f*(1+.045*cos(i*tau/n*5))*sin(i*tau/n)) for i in range(n)]
    rings=[ring(.22,.13),ring(.66,.13),ring(.94,.13),ring(1.015,.13),ring(1.10,.27)]
    m.loft([[(0,.13,0)]*n,rings[0]],'lake_deep',False,out=(0,1,0))
    for i,color in enumerate(('lake_deep','lake_mid','lake_edge',('gravel','bank'))):
        m.loft(rings[i:i+2],color,False,out=(0,1,0))
    old=set(m.bm.verts)
    # A timber jetty on the road-facing edge, with posts descending below
    # the waterline. An L-end reads from both approach directions.
    for u in (-4.8,4.8):
        for v in (13,18,23,27):
            m.box(u,-1.6,v,.24,2.28,.24,'timberdark')
    if far:
        m.box(0,.6,20,10,.27,15.5,'timberlight')
        m.box(-5,.6,13,19,.27,4,'timber')
    else:
        for i in range(18):
            m.box(0,.6,12.7+i*.84,10,.24,.77,('timber','timberlight'))
        for i in range(24):
            m.box(-14+i*.8,.6,13,.74,.25,4,'timberlight')
        for v in (15,20,25):
            for u in (-4.85,4.85):
                m.box(u,.8,v,.16,.77,.16,'timberdark')
        for u in (-4.85,4.85):
            m.box(u,1.46,20,.14,.12,11,'timberlight')
        rng=random.Random(102)
        for i in range(44):
            u,v=rng.uniform(-42,42),rng.uniform(-20,18)
            if (u/43)**2+(v/20)**2>1 or abs(u)<6 and v>10:continue
            w=rng.uniform(.7,3.7);m.quad(((u-w,.145,v),(u+w,.145,v),(u+w*.7,.145,v+.13),(u-w*.8,.145,v+.13)),'lake_ripple',(0,1,0))
    # Small timber shelter at the jetty end and white dinghy sail:
    # visible above the safety wall from the long approach.
    for u in (-12,-7):
        for v in (11.4,14.5):m.beam((u,.83,v),(u,3.1,v),.18,'timberdark',4)
    gable(m,-9.5,13,5.8,3.5,3.1,1.0,.32,'shingle')
    # Two quiet canoes; no animated water or extra render passes.
    for u,v,col in ((15,12,'tentred'),(-18,6,'cream')):
        m.loft([[(u-2.6,.15,v),(u-1.5,.14,v-.55),(u+1.5,.14,v-.55),(u+2.6,.15,v),(u+1.5,.14,v+.55),(u-1.5,.14,v+.55)],
                [(u-2.8,.57,v),(u-1.6,.47,v-.75),(u+1.6,.47,v-.75),(u+2.8,.57,v),(u+1.6,.47,v+.75),(u-1.6,.47,v+.75)]],col,False)
        m.box(u,.31,v,2.7,.13,.63,'timberdark')
        if col=='cream':
            m.beam((u,.45,v),(u,3.7,v),.08,'timberlight',4)
            m.quad(((u,.7,v),(u,3.65,v),(u+2.35,.7,v)),'cream',(0,0,1))
    for q in m.bm.verts:
        if q not in old:q.co.y *= .72

def camping(m, far=False):
    for u,v,ww,hh,dd,col in ((-5,-2,4.4,2.7,4.2,'tentblue'),(2,1.3,4.2,2.55,4.4,'tentcream'),(7,-2.7,3.3,2.15,3.6,'tentred')):
        a,b,c,d=(u-ww/2,0,v-dd/2),(u+ww/2,0,v-dd/2),(u+ww/2,0,v+dd/2),(u-ww/2,0,v+dd/2)
        f,g=(u,hh,v-dd/2),(u,hh,v+dd/2)
        m.quad((a,d,g,f),col,(-1,.3,0));m.quad((b,f,g,c),('fabricdark',col),(1,.3,0))
        m.quad((a,b,f),'fabricdark',(0,0,-1));m.quad((c,d,g),col,(0,0,1))
        if not far:
            m.quad(((u-.58,.05,v+dd/2+.025),(u+.58,.05,v+dd/2+.025),(u,hh*.75,v+dd/2+.025)),'fabricdark',(0,0,1))
            for x in (-1,1):m.beam((u+x*ww/2,0,v+dd/2),(u,hh,v+dd/2),.055,'canvas',3)
    # picnic table, benches, stone fire circle
    m.box(-2,.8,5,2.8,.18,1.4,'timberlight')
    for u in (-3,-1):
        m.box(u,0,5,.16,.8,1.2,'timberdark')
    for v in (3.9,6.1):m.box(-2,.42,v,2.7,.15,.48,'timber')
    for i in range(7 if far else 10):
        a=i*tau/(7 if far else 10);blob(m,4+1.05*cos(a),.14,5+1.05*sin(a),(.43,.34,.43),102+i,('rockdark','rocklight'),0)
    m.tube(4,5,[(.015,.65),(.08,.68)],'rockdark',8,False,True)



F = lambda f: (lambda m: f(m, True))
MODELS = {
    'pine-a': conifer(15, 3.5, 7, 8, 'pine0', 'pine1', 1), 'pine-a-far': conifer(15, 3.5, 4, 5, 'pine0', 'pine1', 1),
    'pine-b': conifer(11, 3.1, 6, 8, 'fir0', 'fir1', 2), 'pine-b-far': conifer(11, 3.1, 3, 5, 'fir0', 'fir1', 2),
    'pine-c': conifer(6.5, 2.2, 4, 7, 'young0', 'young1', 3), 'pine-c-far': conifer(6.5, 2.2, 2, 5, 'young0', 'young1', 3),
    'pine-d': conifer(18, 2.7, 9, 8, 'fir0', 'pine1', 6, skirt=.2), 'pine-d-far': conifer(18, 2.7, 4, 5, 'fir0', 'pine1', 6, skirt=.2),
    'larch': conifer(12.5, 3.0, 6, 8, 'gold0', 'gold1', 4, skirt=.18), 'larch-far': conifer(12.5, 3.0, 3, 5, 'gold0', 'gold1', 4, skirt=.18),
    'bush-a': bush(1), 'bush-b': bush(4), 'bush-far': bush_far,
    'rock-a': rock((2.6, 2.0, 2.1), 7, ((2.6, .9, .5), (-2.2, 1.2, .36))), 'rock-a-far': rock((2.8, 2.1, 2.2), 7, (), 0),
    'rock-b': rock((4.4, 3.8, 3.4), 15, ((4.6, 1.4, .5), (-4.0, 1.8, .42), (1.6, 3.4, .3))), 'rock-b-far': rock((4.8, 3.9, 3.5), 15, ((4.6, 1.4, .5),), 0),
    'cliff-a': cliff(26, 14, 7, 10, 6, 2), 'cliff-a-far': cliff(26, 14, 7, 5, 2, 2),
    'cliff-b': cliff(20, 10, 6, 8, 5, 9), 'cliff-b-far': cliff(20, 10, 6, 4, 2, 9),
    'spire': spire, 'spire-far': spire_far, 'net': net, 'net-far': net_far, 'logs': logs, 'logs-far': logs_far,
    'flower-y': flowers('flowery', 1), 'flower-w': flowers('flowerw', 2), 'flower-p': flowers('flowerp', 3),
    'pit': pit, 'pit-far': F(pit), 'stand': stand, 'stand-far': F(stand), 'flags': flags,
    'lodge': lodge, 'lodge-far': F(lodge), 'cabin': cabin, 'cabin-far': F(cabin), 'deck': deck, 'deck-far': F(deck), 'crowd': crowd, 'crowd-far': F(crowd),
    'station': station, 'station-far': F(station), 'chairs': chairs, 'sign': sign,
}

MODELS.update({'valley-lake':alpine_lake,'valley-lake-far':F(alpine_lake),'camping':camping,'camping-far':F(camping)})

# More varied granite strata and one small spring waterfall. The new cliff
# models retain the existing footprint and follow continuous profiles for LOD.
COLORS.update(granite0=0x858a8b,granite1=0xb2b5b3,granite2=0xd1cbbd,
              slate0=0x79818a,slate1=0x9ca9af,slate2=0xbfc7c8,
              granitewarm=0xb9a791,mossdark=0x62773c,wetstone=0x6e8990,
              fallsblue=0xa9deeb,fallswhite=0xf7fff9,foamb=0xc1e1d8)
def mountain_face(W,H,D,nu,nh,seed,palette,falls=False):
    def make(m):
        # Continuous profile of ridge joints: near/far keep crest and depth.
        def pt(x,t):
            e=1-abs(x)
            top=H*(.69+.31*min(1,e*2.0))*(1+.085*sin(x*7+seed)+.055*cos(x*13-seed))
            ridge=.7*sin(x*6.5+seed)+.37*cos(x*13-seed)
            shelf=.6*sin(t*math.pi*5+.75*x)+.4*sin(t*math.pi*9-x)
            v=-D*(.17+.52*t)+ridge*(1-.25*t)+shelf*(.58 if t else .1)-(1-min(1,e*3))*D*.18
            return (W*x/2,-1.0+(top+1.0)*t,v)
        g=[[pt(-1+2*i/nu,j/nh) for i in range(nu+1)] for j in range(nh+1)]
        for j in range(nh):
            for i in range(nu):
                a,b,c,d=g[j][i],g[j][i+1],g[j+1][i+1],g[j+1][i]
                color=palette[0 if j==0 or (j==2 and (i+seed)%3==0) else 2 if j>=nh-2 or (i+seed)%5==0 else 1]
                if j>=nh-2 and (i+seed)%4==0:color='mossdark'
                if falls and abs((i+.5)/nu-.5)<.17:color='wetstone'
                faces=((a,b,c),(a,c,d)) if (i+j)%2 else ((a,b,d),(b,c,d))
                for q in faces:m.quad(q,(palette[0],color),(0,.32,1))
        back=[(p[0],p[1]-.4,p[2]-D*.62) for p in g[-1]]
        low=[(p[0],-1,p[2]-D*.85) for p in g[-1]]
        for i in range(nu):
            m.quad((g[-1][i],g[-1][i+1],back[i+1],back[i]),('mossdark','moss'),(0,1,0))
            m.quad((back[i],back[i+1],low[i+1],low[i]),palette[1],(0,.4,-1))
        # A few little moss panels and upright firs rooted at the crest;
        # no mass instancing or alpha-cutout vegetation.
        for ix,x in enumerate((-.55,.54) if not falls else (-.61,.63)):
            u,h,v=pt(x,.94)
            # exact same position and scale in far model
            pre=set(m.bm.verts)
            conifer(2.7 if ix else 3.1,.85,3 if nu>5 else 2,5,'fir0','fir1',seed+ix,skirt=.15)(m)
            new=[q for q in m.bm.verts if q not in pre]
            bmesh.ops.translate(m.bm,vec=Vector((u,-v,h-.5)),verts=new)
        if falls:
            # Opaque pale water cascades down the actual front, in two bends.
            # Discrete facets and foam, not translucent sheets or animation.
            rows=[]
            for j in range(9 if nu>5 else 5):
                t=j/((9 if nu>5 else 5)-1)
                x=.05*sin(t*5.5)+.035*cos(t*9)
                u,h,v=pt(x,t)
                w=1.05+.5*(1-t)+.14*sin(t*8)
                rows.append([(u-w,h,v+.66),(u,h+.025,v+.82),(u+w,h,v+.66)])
            for j in range(len(rows)-1):
                m.quad((rows[j][0],rows[j][1],rows[j+1][1],rows[j+1][0]),'fallsblue',(0,.3,1))
                m.quad((rows[j][1],rows[j][2],rows[j+1][2],rows[j+1][1]),('fallsblue','fallswhite'),(0,.3,1))
            m.tube(0,1.65,[(-.03,2.45),(.03,2.55)],'fallsblue',12 if nu>5 else 8,False,True)
            if nu>5:
                for i in range(6):
                    a=i*tau/6;m.quad(((cos(a)*1.2,.045,1.65+sin(a)*1.2),(cos(a)*2.3,.045,1.65+sin(a)*2.3),(cos(a+.2)*2.3,.045,1.65+sin(a+.2)*2.3)),'foamb',(0,1,0))
    return make

MODELS.update({
    'granite-c':mountain_face(25,13.8,6.5,9,6,5,('granite0','granite1','granite2')),
    'granite-c-far':mountain_face(25,13.8,6.5,5,3,5,('granite0','granite1','granite2')),
    'granite-d':mountain_face(19,10.3,5.5,8,5,11,('slate0','slate1','slate2')),
    'granite-d-far':mountain_face(19,10.3,5.5,4,3,11,('slate0','slate1','slate2')),
    'granite-e':mountain_face(24,13.2,6,8,5,19,('granite0','granitewarm','granite2')),
    'granite-e-far':mountain_face(24,13.2,6,4,3,19,('granite0','granitewarm','granite2')),
    'cliff-falls':mountain_face(25,14,6.5,10,7,9,('slate0','granite1','granite2'),True),
    'cliff-falls-far':mountain_face(25,14,6.5,5,3,9,('slate0','granite1','granite2'),True),
})

# Irregular low roadside clumps, same inexpensive no-far tier as flowers.
COLORS.update(needle=0x9a8454,fern0=0x477138,fern1=0x97b65a,tuftdry=0xb4aa70)
def ground_clump(seed,kind):
    def make(m):
        r=random.Random(seed)
        for j in range(8):
            u,v=r.uniform(-.46,.46),r.uniform(-.36,.36)
            a=r.random()*tau;dx,dz=cos(a),sin(a);h=r.uniform(.12,.32)
            color=('fern0','fern1') if kind=='fern' else ('needle','tuftdry')
            # Two tapered, folded blades at an angle (nothing rises above .32m).
            m.quad(((u-.075*dz,0,v+.075*dx),(u+.075*dz,0,v-.075*dx),(u+.31*dx,h,v+.31*dz)),color,(0,1,0))
            m.quad(((u,0,v),(u+.12*dx,.04,v+.12*dz),(u-.19*dx,h*.78,v-.19*dz)),color,(0,1,0))
    return make
MODELS.update({'flower-fern':ground_clump(21,'fern'),'flower-duff':ground_clump(27,'duff')})
