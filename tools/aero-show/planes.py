"""에어로 필드 비행기 모양 (개발용). 모두 지어낸 기체다. (u 오른쪽, h 높이, v 기수 쪽) 미터, 바퀴 바닥 h=0."""
import math
from old import airliner as _airliner

sin, cos, pi, tau = math.sin, math.cos, math.pi, math.tau
PANE = ('p_pane', 'p_sky')


def hull(m, prof, color, n=12, caps=(False, False), power=1.):
    """앞뒤로 이어지는 몸통. prof = [(v, 반폭, 중심 높이, 반높이)], color(j, i): i=0 배, n/2 등."""
    q = lambda x: math.copysign(abs(x) ** power, x)
    ring = lambda p: [(q(sin(i * tau / n)) * p[1], p[2] - q(cos(i * tau / n)) * p[3], p[0]) for i in range(n)]
    m.loft([ring(p) for p in prof], color, True, caps=caps)


def surface(m, s, pts, color, tip=None, smooth=False, vertical=False):
    """날개. pts = [(옆, 앞전 v, 뒷전 v, 높이, 두께)] 뿌리 → 끝. s = ±1 쪽, vertical 이면 옆과 높이를 바꾼다."""
    def ring(u, le, te, h, t):
        c = le - te
        f = [(le, 0), (le - c * .3, t * .6), (te, .0), (le - c * .3, -t * .4)]
        return [((h + y) if vertical else s * u, u if vertical else h + y, v) for v, y in f]
    m.loft([ring(*p) for p in pts], color, smooth, caps=(False, tip or (color if isinstance(color, (str, tuple)) else color(len(pts) - 2, 0))))


def prop(m, u, h, v, r, blades=3, color='black', tip='yellow', spin=.3, cone='a_', rc=.2):
    for i in range(blades):
        a = spin + i * tau / blades
        d, e = (sin(a), cos(a)), (cos(a), -sin(a))
        P = lambda k, w, z: (u + d[0] * k + e[0] * w, h + d[1] * k + e[1] * w, v + z)
        for k0, k1, c in ((.1 * r, .84 * r, color), (.84 * r, r, tip)):
            m.quad([P(k0, -.07 * r, -.03), P(k0, .07 * r, .03), P(k1, .06 * r, .03), P(k1, -.06 * r, -.03)], c, (0, 0, 1))
    n = 8
    m.loft([[(u + sin(i * tau / n) * q, h + cos(i * tau / n) * q, v + z) for i in range(n)] for z, q in ((-.18, rc), (.05, rc * .95), (.42, .02))], cone, True)


def leg(m, u, h, v, r, w=.18, top=None, color='s_mid', n=9, spat=None):
    if top:
        m.beam((u, h, v), top, .1, color, 4)
    if spat:
        m.loft([[(u + x * k, h + y * k * 1.1 + .05, v + z) for x, y in ((-.17, -.12), (.17, -.12), (.15, .3), (-.15, .3))] for z, k in ((-.62, .25), (-.2, 1), (.25, 1), (.5, .3))], spat, False, caps=(spat, spat))
    m.wheel(u, r, v, r, w, n, 1 if u > 0 else -1 if u < 0 else 0)


def airliner(m, far=False):
    """쌍발 여객기(길이 37m). 앞선 시범 모델을 광택 있는 겉면으로 다듬었다."""
    if not far:
        m.shiny = True
        _airliner(m)
        m.shiny = False
        return
    prof = [(-18.4, .14, 4.05, .16), (-14.2, 1.06, 3.72, 1.1), (-7.4, 1.95, 3.42, 1.95), (9.6, 1.98, 3.4, 1.98), (14.6, 1.6, 3.24, 1.56), (18.0, .2, 2.88, .22)]
    n = 10
    hull(m, prof, lambda j, i: 'k_belly' if i in (0, n - 1) else 't_' if i in (1, n - 2) and 0 < j < 4 else 'k_white', n)
    for s in (-1, 1):
        m.quad([(s * 2.0, 3.6, -7), (s * 2.0, 3.6, 10), (s * 1.93, 4.1, 10), (s * 1.93, 4.1, -7)], 'p_pane', (s, .1, 0))
        surface(m, s, [(1.2, 4.7, -4.6, 2.4, .9), (6.6, 1.4, -4.4, 2.85, .6), (18.6, -5.8, -8.4, 3.86, .2)], 'k_white')
        m.quad([(s * 18.6, 3.8, -5.8), (s * 18.6, 3.8, -8.4), (s * 19.4, 5.5, -8.8), (s * 19.4, 5.5, -7.7)], 't_', (s, 0, 0))
        surface(m, s, [(.5, -12.7, -16.3, 4.15, .3), (7.3, -16.1, -18.1, 4.75, .1)], 'k_white')
        ring = lambda v, r: [(s * 6.2 + r * sin(i * tau / 8), 1.72 + r * cos(i * tau / 8), v) for i in range(8)]
        m.loft([ring(2.7, 1.25), ring(1.5, 1.42), ring(-1.9, 1.0)], 'k_white', True, caps=('black', 'black'))
        m.box(s * 2.5, 0, -2.4, .9, 2.2, 1.8, 'black')
    m.box(0, 0, 12.9, .6, 1.8, .7, 'black')
    surface(m, 1, [(4.7, -9.6, -17, 0, .3), (6, -12.2, -17.2, 0, .3), (11, -16.2, -18.8, 0, .1)], 't_', vertical=True)


def twinprop(m, far=False):
    """쌍발 프로펠러 여객기(17m, 높은 날개). 흰 몸통에 띠 색."""
    n = 8 if far else 14
    prof = [(-8.6, .08, 2.75, .1), (-6.5, .55, 2.45, .5), (-3.2, .98, 2.05, 1.02), (0, 1.05, 1.95, 1.08), (4.6, 1.05, 1.95, 1.08), (6.6, .86, 1.85, .86), (7.9, .45, 1.68, .45), (8.5, .1, 1.6, .1)]
    k = n // 2
    band = lambda j, i: 'k_belly' if min(i, n - 1 - i) < k * .22 else 't_' if min(i, n - 1 - i) < k * .45 and j < 6 else 'k_white'
    hull(m, prof, band, n, ('k_white', 'k_white'))
    for s in (-1, 1):
        for i in range(0 if far else 7):
            v = -2.6 + i * 1.02
            m.quad([(s * 1.06, 2.1, v - .24), (s * 1.06, 2.1, v + .24), (s * .99, 2.52, v + .22), (s * .99, 2.52, v - .22)], 'p_pane', (s, .1, 0))
        if far:
            m.quad([(s * 1.06, 2.1, -2.8), (s * 1.06, 2.1, 3.8), (s * .98, 2.5, 3.8), (s * .98, 2.5, -2.8)], 'p_pane', (s, .1, 0))
        m.quad([(s * .06, 2.5, 6.98), (s * .66, 2.4, 6.72), (s * .56, 2.86, 5.95), (s * .06, 2.95, 6.1)], PANE, (0, 1, 1))
        m.quad([(s * .72, 2.36, 6.6), (s * .95, 2.3, 5.8), (s * .78, 2.78, 5.4), (s * .6, 2.84, 5.85)], PANE, (s, .6, .5))
        surface(m, s, [(0, 1.75, -.75, 3.08, .42), (4, 1.7, -.75, 3.14, .38), (9.2, 1.2, -.3, 3.35, .16)], lambda j, i: 'k_white' if j == 0 else 'k_white', 't_')
        surface(m, s, [(0, -6.9, -8.6, 5.55, .2), (3.0, -7.3, -8.5, 5.55, .1)], 'k_white', 't_')
        N = 6 if far else 10
        nac = lambda v, r, h=2.86: [(s * 3.4 + r * sin(i * tau / N), h + r * 1.15 * cos(i * tau / N), v) for i in range(N)]
        m.loft([nac(-1.9, .1), nac(-.9, .42), nac(1.6, .5), nac(2.7, .42), nac(3.0, .22)], lambda j, i: 't_' if j == 3 else 'k_white', True, caps=(False, 'black'))
        prop(m, s * 3.4, 2.86, 3.15, 1.55, 3 if far else 4, 'black', 'yellow', .4 * s)
        leg(m, s * 1.75, .42, -.6, .42, .3, (s * 1.0, 1.5, -.4))
    leg(m, 0, .32, 6.0, .32, .22, (0, 1.4, 5.8))
    surface(m, 1, [(2.9, -5.3, -8.4, 0, .22), (5.65, -7.0, -8.7, 0, .14)], 't_', vertical=True)
    m.quad([(.12, 3.9, -6.6), (.12, 3.9, -8.2), (.1, 4.5, -8.3), (.1, 4.5, -7.0)], 'k_white', (1, 0, 0))
    m.quad([(-.12, 3.9, -6.6), (-.12, 3.9, -8.2), (-.1, 4.5, -8.3), (-.1, 4.5, -7.0)], 'k_white', (-1, 0, 0))


def light(m, far=False):
    """단발 낮은 날개 경비행기(8m)."""
    n = 6 if far else 10
    prof = [(-4.3, .06, 1.5, .12), (-2.6, .3, 1.42, .36), (-.6, .56, 1.3, .58), (1.4, .58, 1.25, .56), (2.6, .5, 1.22, .48), (3.3, .4, 1.2, .38)]
    hull(m, prof, lambda j, i: 't_' if min(i, n - 1 - i) < n * .24 else 'k_white', n, ('k_white', 'black'))
    m.loft([[(s * .02 + x * k, 1.72 + y * k, v) for x, y in ((-.5, 0), (.5, 0), (.36, .52), (-.36, .52))] for s in (0,) for v, k in ((-1.5, .35), (-.7, 1), (.6, 1), (1.35, .4))], PANE, False, caps=(PANE, PANE))
    m.box(0, 2.2, -.05, .7, .05, 1.3, 'k_white', bottom=True)
    for s in (-1, 1):
        surface(m, s, [(.4, 1.3, -.55, .86, .26), (4.9, 1.05, -.35, 1.26, .12)], 'k_white', 't_')
        surface(m, s, [(.1, -3.3, -4.3, 1.62, .12), (1.7, -3.55, -4.3, 1.62, .07)], 'k_white', 't_')
        leg(m, s * 1.35, .26, .1, .26, .18, (s * 1.2, .9, .2), spat=None if far else 't_')
    leg(m, 0, .24, 2.5, .24, .16, (0, .9, 2.4), spat=None if far else 't_')
    surface(m, 1, [(1.5, -2.7, -4.3, 0, .12), (2.9, -3.8, -4.55, 0, .07)], 't_', vertical=True)
    prop(m, 0, 1.2, 3.45, .95, 2, 'black', 'yellow', .5, 'k_white', .18)


def tilt(m, a, at, f):
    """꼬리바퀴 비행기: f 가 그린 점을 주바퀴를 축으로 a 라디안 들어 올린다."""
    n0 = len(m.bm.verts)
    f()
    m.bm.verts.ensure_lookup_table()
    c, s = cos(a), sin(a)
    for p in m.bm.verts[n0:]:
        v, h = -p.co.y - at, p.co.z
        p.co.y, p.co.z = -(at + v * c - h * s), h * c + v * s
    m.bm.normal_update()


def warbird(m, far=False, body='olive', nose='yellow', roundel='a_'):
    """지어낸 옛 프로펠러기(9.6m): 둥근 별형 엔진, 물방울 덮개, 굽은 날개. 특정 기체·나라 표식이 아니다."""
    n = 8 if far else 14
    B, G = 'k_' + body, 'k_belly'

    def shape():
        prof = [(-5.0, .06, 2.05, .1), (-3.2, .36, 1.95, .44), (-1.0, .62, 1.82, .72), (1.2, .72, 1.75, .8), (2.7, .8, 1.72, .84), (3.5, .82, 1.72, .84), (3.75, .68, 1.72, .7)]
        hull(m, prof, lambda j, i: 'k_' + nose if j >= 4 else G if min(i, n - 1 - i) < n * .15 else 'k_stripe' if j == 1 and not far else B, n)
        N = 8 if far else 12
        ring = lambda v, r: [(r * sin(i * tau / N), 1.72 + r * cos(i * tau / N), v) for i in range(N)]
        m.loft([ring(3.75, .69), ring(3.45, .6), ring(3.4, .12)], 'black', False)
        for i in range(0 if far else 9):
            a = i * tau / 9
            m.beam((.2 * sin(a), 1.72 + .2 * cos(a), 3.52), (.56 * sin(a), 1.72 + .56 * cos(a), 3.52), .13, 's_mid', 4)
        m.loft([[(x * k, 2.42 + y * k, v) for x, y in ((-.42, -.05), (.42, -.05), (.4, .3), (.2, .52), (-.2, .52), (-.4, .3))] for v, k in ((-1.35, .2), (-.6, .9), (.35, 1), (1.05, .55))], PANE, True, caps=(PANE, PANE))
        for v in (() if far else (-.5, .3)):
            m.box(0, 2.9, v, .5, .06, .06, B, bottom=True)
        for s in (-1, 1):
            surface(m, s, [(.5, 1.75, -.7, 1.15, .36), (1.7, 1.75, -.72, 1.0, .34), (5.3, 1.1, -.35, 1.55, .12)], B, 'k_' + nose)
            if not far:
                m.quad([(s * 3.5, 1.41, 1.2), (s * 4.0, 1.47, 1.14), (s * 4.0, 1.47, -.4), (s * 3.5, 1.41, -.44)], 'k_white', (0, 1, 0))
                m.beam((s * 2.5, 1.17, 1.6), (s * 2.5, 1.17, 2.2), .1, 'iron', 5)
                c = [(s * .73, 1.95 + .3 * sin(i * tau / 8), -2.0 + .34 * cos(i * tau / 8)) for i in range(8)]
                m.quad([(s * (.62 if q[2] > -2 else .52), q[1], q[2]) for q in c], roundel, (s, 0, 0))
            surface(m, s, [(.2, -3.7, -4.7, 2.1, .14), (2.0, -4.05, -4.75, 2.1, .08)], B, 'k_' + nose)
            leg(m, s * 1.55, .42, 1.35, .42, .22, (s * 1.55, 1.1, 1.0))
            m.box(s * 1.72, .5, 1.3, .06, .75, .5, B, bottom=True)
        surface(m, 1, [(2.1, -3.2, -4.9, 0, .14), (3.5, -4.35, -5.15, 0, .08)], B, 'k_' + nose, vertical=True)
        prop(m, 0, 1.72, 3.85, 1.55, 4, 'black', 'yellow', .5, 'k_' + nose, .22)
    tilt(m, .155, 1.35, shape)
    leg(m, 0, .16, -4.2, .16, .12, (0, .9, -4.1))


def biplane(m, far=False):
    """곡예용 복엽기(6.5m): 햇살 무늬 날개."""
    n = 6 if far else 12

    def shape():
        prof = [(-3.5, .05, 1.35, .1), (-2.0, .3, 1.32, .34), (0, .46, 1.3, .48), (1.7, .5, 1.28, .48), (2.4, .5, 1.28, .46), (2.65, .36, 1.28, .34)]
        hull(m, prof, lambda j, i: 't_' if j < 3 or min(i, n - 1 - i) < n * .25 else 'k_white', n, (False, 'black'))
        m.loft([[(x * k, 1.72 + y * k, v) for x, y in ((-.3, 0), (.3, 0), (.2, .32), (-.2, .32))] for v, k in ((-1.2, .3), (-.6, 1), (.1, .9))], PANE, False, caps=(PANE, PANE))
        for s in (-1, 1):
            for h, L, sweep in ((.92, 3.0, 0.), (2.3, 3.3, .25)):
                N = 2 if far else 5
                for k in range(N):                                       # 줄무늬 날개
                    a, b = L * k / N, L * (k + 1) / N
                    surface(m, s, [(a, 1.35 + sweep, .25 + sweep, h + a * .03, .15), (b, 1.35 + sweep, .25 + sweep, h + b * .03, .13)], 'k_white' if k % 2 else 't_')
            for v in (.5, 1.3):
                m.beam((s * 2.5, .98, v), (s * 2.6, 2.36, v + .22), .08, 's_mid', 3)
                m.beam((s * .35, 1.7, v), (s * .6, 2.3, v + .2), .07, 's_mid', 3)
            if not far:
                m.beam((s * .5, .95, .9), (s * 2.55, 2.34, 1.1), .03, 'iron', 3)
                m.beam((s * .55, 2.3, 1.0), (s * 2.45, .98, 1.0), .03, 'iron', 3)
            surface(m, s, [(.05, -2.6, -3.4, 1.42, .1), (1.3, -2.85, -3.4, 1.42, .07)], 'k_white', 't_')
            leg(m, s * .85, .27, 1.2, .27, .16, (s * .3, .95, 1.1), spat=None if far else 't_')
        surface(m, 1, [(1.4, -2.2, -3.5, 0, .1), (2.4, -3.0, -3.65, 0, .06)], 't_', vertical=True)
        prop(m, 0, 1.28, 2.85, .95, 3, 'black', 'yellow', .2, 'k_white', .2)
    tilt(m, .17, 1.2, shape)
    leg(m, 0, .13, -3.0, .13, .1, (0, .6, -3.0))


def _jet(m, far=False, gear=True, smoke=False):
    """지어낸 곡예 제트기(11.5m): 가는 몸통, 삼각에 가까운 날개, 두 갈래 꼬리."""
    n = 6 if far else 12
    prof = [(-5.6, .42, 1.75, .4), (-4.2, .6, 1.75, .52), (-.6, .8, 1.72, .6), (1.8, .6, 1.74, .6), (3.8, .4, 1.7, .42), (5.4, .16, 1.6, .16), (6.3, .02, 1.56, .02)]
    hull(m, prof, lambda j, i: 'k_white' if min(i, n - 1 - i) < n * .26 else 't_', n, ('black', False))
    m.loft([[(x * k, 2.1 + y * k, v) for x, y in ((-.36, -.05), (.36, -.05), (.24, .4), (-.24, .4))] for v, k in ((-.4, .2), (.8, 1), (2.2, 1), (3.5, .3))], PANE, True, caps=(PANE, PANE))
    for s in (-1, 1):
        surface(m, s, [(.5, 1.9, -3.4, 1.7, .26), (1.5, .1, -3.4, 1.7, .2), (4.4, -2.7, -3.9, 1.66, .08)], lambda j, i: 't_' if j else 'k_white', 'k_white')
        surface(m, s, [(.4, -4.0, -5.7, 1.75, .12), (2.2, -5.1, -6.0, 1.75, .06)], 'k_white', 't_')
        lean = lambda h: s * (.5 + (h - 2.1) * .34)
        for a, b, c in ((2.1, 2.9, 'k_white'), (2.9, 3.9, 't_')):
            le, te = (lambda h: -3.2 - (h - 2.1) * .75), (lambda h: -5.3 - (h - 2.1) * .3)
            for d in (-.05, .05):
                m.quad([(lean(a) + d, a, le(a)), (lean(b) + d, b, le(b)), (lean(b) + d, b, te(b)), (lean(a) + d, a, te(a))], c, (d, 0, 0))
        m.loft([[(s * (.62 + x), 1.65 + y, v) for x, y in ((-.1, -.35), (.3, -.35), (.3, .3), (-.1, .3))] for v in (1.0, -1.6)], 'k_white', False, caps=('black', False))
        if gear:
            leg(m, s * 1.15, .3, -1.4, .3, .2, (s * .9, 1.5, -1.2))
    if gear:
        leg(m, 0, .26, 3.4, .26, .16, (0, 1.4, 3.3))


def jet(m, far=False):
    _jet(m, far)


def heli(m, far=False):
    """지어낸 구조 헬리콥터(12m)."""
    n = 8 if far else 14
    prof = [(-3.0, .3, 2.3, .3), (-1.6, .95, 1.95, .95), (.4, 1.15, 1.75, 1.15), (1.9, 1.05, 1.65, 1.0), (3.0, .62, 1.5, .68), (3.5, .14, 1.42, .2)]
    k = n // 2
    hull(m, prof, lambda j, i: PANE if j >= 3 and min(i, n - i) > k * .42 else 't_' if min(i, n - 1 - i) < k * .5 else 'k_white', n, (False, 'k_white'))
    hull(m, [(-7.6, .12, 2.75, .14), (-5, .2, 2.6, .2), (-2.4, .42, 2.4, .42)], lambda j, i: 't_' if j else 'k_white', 6 if far else 8)
    m.box(0, 2.7, -.4, 1.1, .65, 2.6, 'k_white', .18)
    m.tube(0, -.2, [(3.3, .16), (3.95, .12)], 's_dark', 6)
    for i in range(4):
        a = .5 + i * pi / 2
        d, e = (sin(a), cos(a)), (cos(a) * .16, -sin(a) * .16)
        P = lambda r, w, h: (d[0] * r + e[0] * w, h, -.2 + d[1] * r + e[1] * w)
        m.quad([P(.2, -1, 3.95), P(.2, 1, 3.95), P(5.0, 1, 3.72), P(5.0, -1, 3.72)], 'iron', (0, 1, 0))
        m.quad([P(5.0, -1, 3.72), P(5.0, 1, 3.72), P(5.5, 1, 3.66), P(5.5, -1, 3.66)], 'yellow', (0, 1, 0))
    surface(m, 1, [(2.7, -6.6, -7.7, 0, .12), (4.0, -7.4, -8.1, 0, .07)], 't_', vertical=True)
    for a in (.4, .4 + pi / 2):
        m.beam((.2, 2.95 - .8 * cos(a), -7.5 - .8 * sin(a)), (.2, 2.95 + .8 * cos(a), -7.5 + .8 * sin(a)), .12, 'iron', 3)
    for s in (-1, 1):
        surface(m, s, [(.1, -5.6, -6.3, 2.6, .08), (1.1, -5.8, -6.3, 2.6, .05)], 'k_white')
        m.beam((s * 1.15, .12, -1.7), (s * 1.15, .12, 2.2), .13, 's_mid', 4)
        m.beam((s * 1.15, .12, 2.2), (s * 1.12, .4, 2.75), .13, 's_mid', 4)
        for v in (-1, 1.3):
            m.beam((s * 1.15, .12, v), (s * .6, 1.0, v), .1, 's_mid', 4)
        if not far:
            m.quad([(s * 1.17, 1.65, -.7), (s * 1.17, 1.65, .5), (s * 1.02, 2.35, .5), (s * 1.02, 2.35, -.7)], 'p_pane', (s, .2, 0))


def monument(m, far=False):
    """대표 상징물: 굽은 기둥 위로 솟구치는 비행기 조형물(높이 24m)."""
    n = 10 if far else 20
    m.tube(0, 0, [(-1.4, 7.6), (.45, 7.6), (.55, 7.4)], 'concl', n, False, 'stone')
    m.tube(0, 0, [(.5, 5.2), (1.2, 5.2), (1.3, 5.0)], 'a_', n, False, 'concl')
    P = lambda t: (0, 1.1 + 16.4 * t, -4.6 + 5.6 * t ** 1.8)
    K = 5 if far else 10
    for off, w, c in ((0, 1.5, 'k_white'), (-1.05, .5, 't_'), (1.05, .5, 't_')):
        rings = []
        for i in range(K + 1):
            t = i / K
            _, y, z = P(t)
            q = w * (1 - .62 * t)
            o = off * (1 - .7 * t)
            d = .62 * (1 - .5 * t)
            rings.append([(o - q / 2, y, z - d), (o + q / 2, y, z - d), (o + q / 2, y, z + d), (o - q / 2, y, z + d)])
        m.loft(rings, c, False, caps=(False, c))
    # 비행기: 1.55배, 기수를 40도 들고 살짝 기울임
    n0 = len(m.bm.verts)
    _jet(m, far, gear=False)
    m.bm.verts.ensure_lookup_table()
    a, b, k = .72, .3, 1.6
    for p in m.bm.verts[n0:]:
        u, h, v = p.co.x * k, (p.co.z - 1.7) * k, -p.co.y * k
        u, h = u * cos(b) - h * sin(b), u * sin(b) + h * cos(b)
        h, v = h * cos(a) + v * sin(a), v * cos(a) - h * sin(a)
        p.co.x, p.co.z, p.co.y = u, h + 18.6, -(v + 1.6)
    m.bm.normal_update()
    if not far:
        for i in range(12):
            q = i * tau / 12
            m.box(6.5 * sin(q), .5, 6.5 * cos(q), .3, .9, .3, 'stone')
        m.box(0, .5, 6.0, 4.6, 1.3, .5, 'c_navy', .1)
        m.text('AERO FIELD', 0, 1.0, 6.3, .42, 'white')


def flight(m, tint=0):
    """하늘의 다섯 대 편대와 색 연기 자국. 기수는 +v 쪽. 연기는 불투명한 로우폴리 관이다."""
    seats = ((0, 0, 0), (-13, -2, -11), (13, -2, -11), (-26, -4, -22), (26, -4, -22))
    colors = ('g_white', 'g_red', 'g_blue', 'g_yellow', 'g_green')
    for (u, h, v), c in zip(seats, colors):
        k = 1.35
        n0 = len(m.bm.verts)
        _jet(m, True, gear=False)
        m.bm.verts.ensure_lookup_table()
        for p in m.bm.verts[n0:]:
            p.co.x, p.co.z, p.co.y = p.co.x * k + u, (p.co.z - 1.7) * k + h, p.co.y * k - v
        N, S = 6, 15
        rings = []
        for i in range(S + 1):
            t = i / S
            z = v - 9 - 150 * t
            r = (.45 + 2.5 * t ** .7) * (1 if i % 2 else 1.18) * (1 if t < .85 else (1.02 - t) / .17)
            bend = 26 * t * t                                             # 뒤로 갈수록 살짝 아래로 휜 자국
            rings.append([(u + r * sin(q * tau / N) + u * .35 * t * t, h - bend + r * cos(q * tau / N), z) for q in range(N)])
        m.loft(rings, c, True, caps=(c, c))
