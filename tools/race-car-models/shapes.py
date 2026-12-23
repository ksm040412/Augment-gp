"""Original single-seater, drawn inside the shipped car's silhouette.

Dimensions, axles, driver eye and every camera stay the game's own. The body
stations below are measured from the current AG04 shell so the new surfaces
never stand further into the road view than the old ones. No real team, car or
sponsor design is referenced.
"""
import math
import numpy as np
from mesh import Kit, airfoil, at, smooth

FRONT, REAR = (1.55, .33, .80), (-1.55, .35, .78)

# Upper body: x → half section (y, z) from spine to keel.
COVER = {
    -.262: [(1.053, 0), (1.040, .050), (.990, .088), (.925, .095), (.850, .092), (.720, .112), (.450, .120), (.200, 0)],
    -.33: [(1.057, 0), (1.038, .058), (.978, .097), (.905, .103), (.825, .112), (.690, .146), (.440, .150), (.190, 0)],
    -.40: [(1.052, 0), (1.028, .062), (.962, .101), (.885, .110), (.790, .146), (.640, .182), (.420, .180), (.180, 0)],
    -.52: [(1.026, 0), (.998, .064), (.930, .105), (.850, .152), (.740, .200), (.590, .222), (.395, .210), (.140, 0)],
    -.64: [(.945, 0), (.922, .078), (.862, .150), (.775, .214), (.660, .252), (.520, .262), (.320, .240), (.120, 0)],
    -.80: [(.851, 0), (.838, .098), (.790, .204), (.700, .275), (.590, .308), (.470, .316), (.290, .280), (.115, 0)],
    -1.00: [(.760, 0), (.748, .120), (.704, .240), (.630, .320), (.540, .356), (.430, .366), (.260, .325), (.116, 0)],
    -1.20: [(.696, 0), (.686, .128), (.650, .252), (.585, .340), (.500, .385), (.400, .394), (.245, .345), (.122, 0)],
    -1.40: [(.648, 0), (.640, .116), (.608, .232), (.550, .312), (.470, .358), (.380, .368), (.225, .315), (.125, 0)],
    -1.60: [(.598, 0), (.590, .102), (.562, .205), (.508, .278), (.435, .318), (.355, .326), (.220, .280), (.127, 0)],
    -1.80: [(.534, 0), (.526, .086), (.500, .172), (.455, .232), (.395, .266), (.325, .272), (.210, .235), (.127, 0)],
    -2.00: [(.430, 0), (.424, .072), (.406, .145), (.374, .196), (.330, .226), (.275, .232), (.195, .200), (.130, 0)],
    -2.19: [(.300, 0), (.297, .060), (.286, .118), (.266, .160), (.240, .186), (.208, .190), (.170, .160), (.144, 0)],
}
# Nose cone: x → top, keel, half breadth.
NOSE = {.47: (.634, .248, .378), .60: (.658, .232, .362), .80: (.624, .214, .326), 1.0: (.563, .195, .288),
        1.2: (.503, .173, .245), 1.4: (.446, .152, .203), 1.6: (.398, .138, .170), 1.8: (.357, .131, .136),
        2.0: (.323, .127, .106), 2.12: (.308, .128, .091), 2.2: (.291, .146, .079), 2.245: (.276, .168, .066), 2.262: (.254, .190, .046)}
# Side intake pods: x → closed loop, clockwise from the crown (y, z).
POD = {
    .765: [(.524, .582), (.519, .672), (.488, .722), (.420, .738), (.335, .728), (.275, .690), (.252, .600), (.258, .490), (.300, .432), (.390, .425), (.470, .440), (.515, .500)],
    .68: [(.549, .582), (.544, .680), (.510, .740), (.430, .757), (.330, .735), (.255, .675), (.228, .590), (.232, .480), (.285, .425), (.390, .410), (.485, .425), (.538, .498)],
    .50: [(.576, .580), (.568, .690), (.528, .762), (.440, .781), (.325, .735), (.240, .650), (.212, .575), (.215, .470), (.275, .400), (.390, .375), (.500, .394), (.560, .470)],
    .25: [(.582, .580), (.570, .702), (.524, .784), (.432, .809), (.315, .750), (.225, .650), (.190, .575), (.200, .460), (.260, .375), (.385, .345), (.500, .368), (.570, .465)],
    0: [(.569, .584), (.556, .708), (.508, .798), (.418, .830), (.300, .780), (.205, .685), (.170, .590), (.180, .460), (.240, .372), (.370, .341), (.486, .366), (.558, .475)],
    -.30: [(.532, .590), (.520, .708), (.474, .800), (.392, .833), (.285, .806), (.190, .722), (.152, .592), (.165, .470), (.225, .382), (.345, .350), (.462, .380), (.521, .480)],
    -.60: [(.482, .590), (.472, .702), (.436, .788), (.365, .820), (.270, .806), (.180, .735), (.140, .590), (.152, .480), (.205, .395), (.310, .360), (.420, .394), (.472, .492)],
    -.90: [(.427, .583), (.420, .672), (.392, .744), (.335, .784), (.255, .780), (.175, .715), (.135, .583), (.145, .490), (.190, .408), (.277, .372), (.370, .400), (.418, .490)],
    -1.20: [(.348, .528), (.343, .598), (.322, .655), (.284, .688), (.228, .685), (.165, .632), (.132, .528), (.140, .460), (.172, .398), (.235, .366), (.302, .388), (.340, .452)],
    -1.50: [(.264, .473), (.261, .516), (.248, .552), (.222, .576), (.186, .574), (.150, .545), (.130, .473), (.135, .430), (.155, .392), (.192, .368), (.234, .388), (.259, .430)],
}
for _x, _d in {.68: .004, .50: .012, .25: .022, 0: .030, -.30: .036, -.60: .038, -.90: .032, -1.20: .020, -1.50: .006}.items():
    POD[_x][0] = (POD[_x][0][0] - _d, POD[_x][0][1])       # scooped crown between two crisp shoulders
    POD[_x][1] = (POD[_x][1][0] - .001, POD[_x][1][1] + .012)
# Cockpit surround: x → outer skin from flank to rim (y, z).
SURROUND = {
    -.76: [(.400, .300), (.460, .300), (.515, .288), (.560, .262), (.585, .225), (.590, .190)],
    -.55: [(.500, .400), (.560, .398), (.612, .386), (.644, .350), (.654, .306), (.655, .262)],
    -.40: [(.470, .425), (.548, .434), (.608, .422), (.652, .382), (.667, .325), (.669, .266)],
    -.10: [(.450, .440), (.535, .449), (.600, .434), (.652, .392), (.670, .335), (.671, .268)],
    .20: [(.450, .412), (.528, .420), (.592, .406), (.645, .366), (.665, .318), (.667, .266)],
    .42: [(.460, .372), (.524, .380), (.582, .368), (.634, .332), (.654, .288), (.656, .240)],
    .56: [(.470, .345), (.520, .350), (.568, .338), (.612, .302), (.634, .252), (.640, .196)],
    .78: [(.440, .310), (.470, .308), (.500, .294), (.535, .256), (.560, .200), (.572, .140)],
}
HALO = [(-.560, .690, .385), (-.500, .735, .398), (-.400, .842, .401), (-.200, .925, .393), (0, .950, .366), (.200, .952, .330),
        (.390, .950, .252), (.500, .949, .186), (.592, .948, .119), (.655, .947, .056), (.676, .947, 0)]


def resample(table, xs, n, closed):
    ks = sorted(table)
    k = max(len(table[x]) for x in ks)
    rows = np.array([smooth(table[x], 48 if closed else 49, closed) for x in ks])
    out = []
    for x in xs:
        i = min(max(np.searchsorted(ks, x) - 1, 0), len(ks) - 2)
        a, b = ks[i], ks[i + 1]
        t = (x - a) / (b - a)
        # Hermite along the car keeps highlights continuous between stations.
        def slope(j):
            lo, hi = max(j - 1, 0), min(j + 1, len(ks) - 1)
            return (rows[hi] - rows[lo]) / (ks[hi] - ks[lo])
        h = b - a
        p = ((2 * t**3 - 3 * t**2 + 1) * rows[i] + (t**3 - 2 * t**2 + t) * h * slope(i)
             + (-2 * t**3 + 3 * t**2) * rows[i + 1] + (t**3 - t**2) * h * slope(i + 1))
        idx = np.linspace(0, 48, n, endpoint=not closed)
        r = np.arange(49)
        q = np.vstack([p, p[:1]]) if closed else p
        s = np.stack([np.interp(idx, r, q[:, c]) for c in (0, 1)], 1)
        out.append(np.column_stack([np.full(n, x), s]))
    return np.array(out)


def full(half):
    """Mirror half sections (spine → keel) into a closed ring."""
    return np.array([np.vstack([r, (r * [1, 1, -1])[::-1][1:-1]]) for r in half])


def nose_ring(x, n):
    top, bot, w = at(NOSE, x)
    a = np.linspace(0, math.pi, n)
    c, s = np.cos(a), np.sin(a)
    mid, h = bot + (top - bot) * .47, None
    y = np.where(c > 0, mid + (top - mid) * np.abs(c) ** .82, mid - (mid - bot) * np.abs(c) ** .72)
    z = w * np.abs(s) ** .84
    return np.column_stack([np.full(n, x), y, z])


def body(level):
    k = Kit(level)
    q = k.q
    shell(k)
    cockpit(k)
    halo(k)
    mirrors(k)
    floor(k)
    front_wing(k)
    rear_wing(k)
    tail(k)
    suspension(k)
    if level < 2:
        vanes(k)
        details(k)
    return k


def shell(k):
    q = k.q
    xs = [-.265, -.30, -.35, -.40, -.46, -.52, -.58, -.64, -.72, -.80, -.90, -1.0, -1.1, -1.2, -1.32, -1.44, -1.6, -1.75, -1.9, -2.03, -2.13, -2.19]
    xs = q(xs, xs[::2], xs[::3])
    rings = full(resample(COVER, xs, q(21, 13, 8), False))
    # The lower front edge leans back behind the driver's shoulders.
    lean = np.clip((.86 - rings[..., 1]) / .16, 0, 1) * np.clip((rings[..., 0] + .55) / .285, 0, 1)
    rings[..., 0] -= .15 * lean * lean * (3 - 2 * lean)
    k.loft('main', rings, caps=(False, True), name='cover')
    k.loft('open', [rings[0] * [1, 1, .99] - [.012, 0, 0], np.column_stack([rings[0][:, 0] - .03, rings[0][:, 1:] * [1, .4]])], caps=(False, False), ref=(-3, .6, 0))
    # Ram intake: a rolled carbon lip round a real throat.
    hoop = {-.262: [(1.053, 0), (1.040, .050), (.990, .088), (.925, .095), (.860, .084), (.812, .058), (.796, 0)]}
    hoop[-.30] = hoop[-.262]
    n = q(15, 9, 7)
    if k.level == 0:
        # Small onboard-camera housing; the driver's helmet stands behind it in the T-cam.
        a = np.linspace(0, 2 * math.pi, 12, endpoint=False)
        e = lambda x, h, w: [(x, 1.066 + h * np.sign(math.sin(t)) * abs(math.sin(t)) ** .7, w * np.sign(math.cos(t)) * abs(math.cos(t)) ** .7) for t in a]
        k.loft('satin', [e(-.268, .005, .022), e(-.280, .0095, .032), e(-.330, .010, .034), e(-.372, .008, .026), e(-.392, .003, .014)], name='camera')
        k.disc('glassy', (-.269, 1.066, 0), (1, 0, 0), .0055, .004, 8)
    if k.level < 2:
        # Bare structural hoop behind the lip breaks up the painted cover.
        sleeve = full(resample({x: COVER[x] for x in COVER if x >= -.52}, q([-.265, -.30, -.35], [-.265, -.345]), q(21, 13), False))      # same stations as the cover, so it never pokes through
        k.loft('satin', [np.roll(np.column_stack([r[:, 0], .90 + (r[:, 1] - .90) * 1.026, r[:, 2] * 1.045]), len(r) // 2, 0)[len(r) // 4:-(len(r) // 4) + 1] for r in sleeve], loop=False, ref=(-.3, .8, 0), name='sleeve')
    lip = full(resample(hoop, [-.268], n, False))[0]
    c = np.array([-.268, .925, 0])
    ring = lambda s, x: c + (lip - c) * [1, s, s] + [x + .268, 0, 0]
    k.loft('carbon', [ring(1.012, -.276), ring(1.012, -.262), ring(.96, -.252), ring(.88, -.262)], caps=(False, False), ref=c - [.0, 0, 0], name='lip')
    k.loft('open', [ring(.88, -.262), ring(.74, -.33), ring(.70, -.36)], caps=(False, True), name='throat')
    if k.level < 2:
        for y, w in ((.925, .081),):
            k.box('carbon', (-.278, y, 0), (.030, .008, w * 2 * .93), .002)
        k.box('carbon', (-.280, .925, 0), (.030, .215, .008), .002)
    # Nose cone.
    xs = [.47, .54, .60, .70, .80, .92, 1.05, 1.2, 1.35, 1.5, 1.65, 1.8, 1.95, 2.08, 2.16, 2.21, 2.24, 2.256, 2.262]
    xs = q(xs, [.47, .60, .75, .92, 1.15, 1.4, 1.65, 1.9, 2.08, 2.19, 2.24, 2.262], [.47, .60, .85, 1.25, 1.7, 2.1, 2.24, 2.262])
    k.loft('secondary', [np.vstack([r, (r * [1, 1, -1])[::-1][1:-1]]) for r in (nose_ring(x, q(13, 9, 6)) for x in xs)], caps=(False, True), name='nose')
    back = nose_ring(.476, q(13, 9, 6))
    k.loft('open', [np.vstack([r, (r * [1, 1, -1])[::-1][1:-1]]) for r in (back * [1, .985, .985] + [0, .006, 0], back * [1, .5, .5] + [.02, .21, 0])], caps=(False, True), ref=(3, .4, 0))
    # Side pods with undercut flanks.
    xs = [.765, .74, .68, .60, .50, .36, .20, .04, -.12, -.28, -.46, -.64, -.82, -1.0, -1.25, -1.5]
    xs = q(xs, [.765, .72, .60, .42, .2, -.05, -.3, -.6, -.9, -1.2, -1.5], [.765, .5, .1, -.4, -.9, -1.5])
    n = q(24, 16, 10)
    pod = resample(POD, xs, n, True)
    k.loft('main', pod, caps=(False, True), mirror=True, name='pod')
    lip = pod[0]
    c = np.append([.765], lip[:, 1:].mean(0))
    ring = lambda s, x: np.column_stack([np.full(n, x), c[1] + (lip[:, 1] - c[1]) * s, c[2] + (lip[:, 2] - c[2]) * s])
    k.loft('carbon', [ring(1.0, .765), ring(1.004, .786), ring(.975, .797), ring(.90, .790), ring(.87, .765)], caps=(False, False), ref=c, mirror=True, name='podlip')
    k.loft('open', [ring(.87, .765), ring(.80, .66)], caps=(False, True), ref=c + [.3, 0, 0], mirror=True)
    if k.level < 2:
        for z in q((.500, .555, .610, .665), (.55, .63)):
            k.box('carbon', (.745, .390, z), (.052, .235, .006), .0015, mirror=True)
        k.box('carbon', (.742, .392, .583), (.045, .006, .28), .0015, mirror=True)


def cockpit(k):
    q = k.q
    xs = q([-.76, -.65, -.55, -.47, -.38, -.26, -.14, 0, .12, .24, .34, .42, .50, .57, .64, .71, .78], [-.76, -.55, -.44, -.26, 0, .24, .42, .56, .68, .78], [-.76, -.5, -.1, .3, .56, .78])
    outer = resample(SURROUND, xs, q(11, 7, 4), False)
    # Its front flows into the nose skin instead of ending as a step.
    for ring in outer:
        x = ring[0][0]
        g = np.clip((x - .36) / .36, 0, 1)
        g = g * g * (3 - 2 * g)
        if g > 0:
            nose = nose_ring(max(x, .471), 61)[:, 1:]
            c = np.array([.42, 0])
            for p in ring:
                d = p[1:] - c
                a = np.arctan2(nose[:, 1] - c[1], nose[:, 0] - c[0])
                j = np.argmin(np.abs(a - math.atan2(d[1], d[0])))
                p[1:] = p[1:] * (1 - g) + (c + (nose[j] - c) * (1.012 - .035 * g)) * g
    k.loft('secondary', outer, loop=False, ref=(0, .45, .2), mirror=True, name='surround')
    # Rolled carbon rim follows the opening all the way round the front.
    side = [(x, *resample(SURROUND, [x], 2, False)[0][-1][1:]) for x in (-.55, -.40, -.20, 0, .20, .34)]
    half = [(p[0], p[1] + .001, p[2] - .006) for p in side] + [(.43, .655, .215), (.492, .646, .150), (.520, .641, 0)]
    path = smooth(half + [(x, y, -z) for x, y, z in half[-2::-1]], q(37, 26, 12))
    k.tube('satin', path, .0115, .0100, q(6, 5, 4), name='rim')
    if k.level < 2:
        lower = path * [.985, 0, .90] + [-.006, .418, 0]
        mid = path * [.995, 0, .955] + [-.002, .560, 0]
        k.loft('carbon', np.stack([path - [0, .004, 0], mid, lower], 1), loop=False, ref=(-.02, .55, 0), name='tubwall')
        # The inside wall faces the driver, not the outside.
        v, f, name = k.roles['carbon'][-1]
        k.roles['carbon'][-1] = (v, [x[::-1] for x in f], name)
    k.box('open', (-.01, .424, 0), (1.06, .014, .43), 0)
    k.box('open', (-.545, .545, 0), (.016, .24, .44), 0)
    if k.level == 2:
        return
    # Energy-absorbing head surround: three mouldings, visible split lines.
    n = q(10, 6)
    prof = np.array([(math.copysign(abs(math.cos(a)) ** .55, math.cos(a)), math.copysign(abs(math.sin(a)) ** .55, math.sin(a))) for a in np.linspace(0, 2 * math.pi, n, endpoint=False) + math.pi / n])
    s = smooth([(.055, .640, .222), (-.02, .654, .218), (-.14, .662, .212), (-.285, .668, .203)], q(9, 5))
    taper = np.interp(np.arange(len(s)), [0, 1, len(s) - 1], [.55, 1, 1]) if k.level == 0 else None
    k.tube('pad', s, .0265, .034, n, mirror=True, section=prof, taper=taper, name='headrest')
    b = [(-.300, .670, .200), (-.365, .690, .180), (-.402, .712, .110), (-.408, .720, 0)]
    b = smooth(b + [(x, y, -z) for x, y, z in b[-2::-1]], q(19, 9))
    k.tube('pad', b, .032, .048, n, section=prof, name='headrest-rear')
    if k.level == 0:
        # Seat shell, lap belts and buckle: only read from above and in the garage.
        k.loft('open', [[(-.40, .66, z), (-.30, .60, z * .96), (-.22, .50, z * .9), (-.05, .44, z * .85)] for z in np.linspace(-.165, .165, 7)], loop=False, ref=(-.6, .3, 0), name='seat')


def halo(k):
    q = k.q
    half = HALO
    path = smooth(half + [(x, y, -z) for x, y, z in half[-2::-1]], q(41, 31, 15))
    n = q(12, 8, 5)
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    # Softly flattened top, thinner than the old round pipe in both directions.
    sec = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .86, np.sin(a) * np.where(np.sin(a) > 0, .94, 1)], 1)
    k.tube('weave', path, .0335, .0335, n, section=sec, name='halo')
    # Central post: a slim streamlined blade (its own runtime layer: 25% in cockpit).
    m = q(8, 6, 4)
    s = airfoil(m, .46, 0)
    rings = []
    for x, y, c, w in ((.700, .936, .112, 1), (.728, .86, .096, 1), (.754, .76, .092, 1), (.778, .67, .102, 1.02), (.792, .598, .124, 1.05)):
        rings.append(np.column_stack([x + (.5 - s[:, 0]) * c, np.full(len(s), y), s[:, 1] * .062 * w]))
    k.loft('halo', rings, name='post')
    if k.level == 2:
        return
    # Rear mounts and their fasteners.
    k.loft('weave', [np.array([(x + dx * r, y, z + dz * r * .8) for dx, dz in zip(np.cos(a), np.sin(a))]) for x, y, z, r in ((-.590, .640, .372, .062), (-.578, .668, .378, .050), (-.566, .690, .384, .038))], mirror=True, name='halomount')
    if k.level == 0:
        for dx, dz in ((-.036, .020), (-.036, -.022), (.030, .026)):
            k.disc('titan', (-.586 + dx, .660, .374 + dz), (-.1, 1, .25), .0062, .006, 6, mirror=True)
        t = np.gradient(path, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        # Moulding joints: slim metal clamps flush with the skin.
        for i in (8, 32):
            p = path[i]
            k.tube('gap', [p - t[i] * .002, p + t[i] * .002], .0340, .0340, 12, section=sec, caps=(False, False))
        k.disc('titan', (.838, .628, .017), (.75, .35, .5), .0058, .003, 6, mirror=True)


def mirrors(k):
    q = k.q
    # Glass quads keep the exact AG07 anchors; the shell around them is slimmer.
    y0, y1, z0, z1 = .807, .871, .619, .811
    for s, role in ((-1, 'mirror-left'), (1, 'mirror-right')):
        a, b = sorted((s * z0, s * z1))
        k.add(role, [(.45, y0, a), (.45, y0, b), (.45, y1, b), (.45, y1, a)], [(0, 1, 2, 3)], name='glass')
    n = q(20, 12, 8)
    a = np.linspace(0, 2 * math.pi, n, endpoint=False) + math.pi / n
    e = .42

    def ring(x, hy, hz, cy=.839, cz=.715):
        return np.column_stack([np.full(n, x), cy + hy * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e, cz + hz * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e])
    k.loft('carbon', [ring(.4505, .032, .096), ring(.4485, .0345, .0995), ring(.452, .040, .1055), ring(.468, .0425, .1085)], caps=(False, False), ref=(.46, .839, .715), mirror=True, name='bezel')
    k.loft('main', [ring(.468, .0425, .1085), ring(.500, .044, .110), ring(.540, .0385, .103), ring(.575, .0265, .084), ring(.596, .0110, .052)][::q(1, 1, 2)], caps=(False, True), mirror=True, name='mirror')
    # Two slim stays inside the old single bracket's shadow.
    # Stays are rooted in the bodywork below them, never left hanging above it.
    from mathutils import Vector
    tree = k.skin('surround', 'pod')

    def foot(low, high):
        low, high = Vector(low), Vector(high)
        d = (low - high).normalized()
        hit = tree.ray_cast(high.lerp(low, .4), d, .5)[0]
        assert hit is not None
        return tuple(hit + d * .022)
    k.blade('satin', foot((.300, .630, .372), (.505, .815, .655)), (.505, .815, .655), .036, .011, mirror=True, chord2=.032)
    if k.level < 2:
        k.blade('satin', foot((.385, .600, .385), (.548, .812, .660)), (.548, .812, .660), .020, .008, mirror=True)
    if k.level == 0:
        k.disc('titan', (.303, .645, .380), (0, 1, .35), .006, .004, 6, mirror=True)
        k.disc('titan', (.262, .647, .386), (0, 1, .35), .006, .004, 6, mirror=True)


def floor(k):
    q = k.q
    o = [(1.32, .30), (1.16, .46), (.98, .58), (.80, .73), (.62, .800), (.20, .838), (-.60, .846), (-1.02, .828), (-1.16, .70), (-1.24, .56), (-1.72, .52), (-1.72, 0), (1.32, 0)]
    k.plate('carbon', o, lambda x, z, w: (x, .082 + w, z), .024, 0, mirror=True, name='floor')
    k.box('open', (-.2, .060, 0), (2.6, .022, .30), 0)
    if k.level == 2:
        k.plate('carbon', [(-1.6, .09), (-2.40, .27), (-2.40, .255), (-1.6, .075)], lambda x, y, w: (x, y, w), .92, 0)
        for z in (.13, .30, .45):
            k.plate('carbon', [(-1.6, .085), (-2.42, .10), (-2.44, .285), (-1.75, .13)], lambda x, y, w, z=z: (x, y, z + w), .012, 0, mirror=True)
        return
    # Rolled edge wing with its own supports.
    path = smooth([(.60, .100, .808), (.20, .108, .850), (-.30, .112, .862), (-.80, .108, .856), (-1.00, .100, .842)], q(13, 7))
    k.loft('carbon', [np.array([p + d for d in ((0, -.006, -.034), (0, .010, -.012), (0, .012, .014), (0, .006, .015), (0, .002, -.012), (0, -.012, -.034))]) for p in path], mirror=True, name='edge')
    if k.level == 0:
        for x, z in ((.45, .802), (.10, .836), (-.25, .838), (-.60, .836), (-.90, .824)):
            k.box('metal', (x, .105, z), (.016, .014, .040), .002, mirror=True)
        # Turning fences at the floor inlet.
        for i, z in enumerate((.40, .49, .58, .67)):
            x = 1.17 - i * .10
            p = smooth([(x, z), (x - .12, z + .006), (x - .26, z + .040), (x - .36, z + .085)], 7)
            k.loft('carbon', [[(u, .090, v - .004), (u, .168 - .02 * abs(j - 2) / 4, v - .003), (u, .168 - .02 * abs(j - 2) / 4, v + .003), (u, .090, v + .004)] for j, (u, v) in enumerate(p)], mirror=True)
    # Diffuser: curved roof, swept strakes and a Gurney lip.
    r = smooth([(-1.50, .085), (-1.75, .098), (-2.05, .158), (-2.30, .246), (-2.41, .292)], q(9, 5))
    w = np.linspace(.40, .485, len(r))
    k.loft('carbon', [np.array([(x, y + .010, -b), (x, y + .010, b), (x, y - .004, b), (x, y - .004, -b)]) for (x, y), b in zip(r, w)], name='diffuser')
    k.box('carbon', (-2.415, .302, 0), (.010, .024, .97), .002)
    k.plate('carbon', [(-1.62, .072), (-2.36, .100), (-2.42, .150), (-2.42, .300), (-2.25, .240), (-2.0, .150), (-1.62, .098)], lambda x, y, w: (x, y, .484 + w), .008, mirror=True)
    for z, d in q(((.085, .01), (.175, .02), (.265, .035), (.355, .05), (.450, .06)), ((.13, .01), (.30, .03), (.45, .06))):
        lo = [(-1.62, .078), (-2.05, .080), (-2.37, .104)]
        hi = [(-1.62, .090), (-2.05, .155), (-2.405, .286)]
        n = q(6, 3)
        a, b = smooth(lo, n), smooth(hi, n)
        k.loft('carbon', [[(a[i][0], a[i][1], z + d * t - .0035), (b[i][0], b[i][1], z + d * t - .0035), (b[i][0], b[i][1], z + d * t + .0035), (a[i][0], a[i][1], z + d * t + .0035)] for i, t in enumerate(np.linspace(0, 1, n) ** 1.6)], mirror=True)


def front_wing(k):
    q = k.q

    def span(rows, n):
        r = smooth(rows, n)
        return [tuple(x) for x in r]
    n = q(11, 6, 4)
    # Main plane: raised centre section under the nose, drooped outboard.
    half = [(0, 2.330, .083, .335, 3), (.18, 2.345, .080, .345, 4), (.42, 2.400, .074, .390, 5), (.72, 2.425, .078, .420, 6), (.945, 2.440, .092, .400, 7)]
    k.wing('carbon', span(half, n), thick=.085, camber=.045, mirror=True, name='fw-main', caps=(False, True))
    el = [('main', [(.200, 2.205, .128, .165, 16), (.40, 2.250, .126, .190, 19), (.68, 2.285, .130, .200, 21), (.938, 2.300, .140, .190, 20)]),
          ('secondary', [(.225, 2.105, .176, .120, 25), (.42, 2.135, .184, .145, 28), (.68, 2.165, .196, .155, 30), (.936, 2.180, .206, .150, 28)]),
          ('main', [(.255, 2.035, .218, .090, 32), (.44, 2.052, .238, .112, 35), (.68, 2.080, .254, .125, 36), (.932, 2.095, .262, .120, 34)])]
    for role, rows in (el if k.level < 2 else el[:2]):
        k.wing(role, span(rows, n), thick=.10, camber=.08, mirror=True)
    out = [(2.452, .085), (2.440, .150), (2.350, .232), (2.200, .284), (1.990, .290), (1.905, .275), (1.900, .110), (2.02, .072)]
    k.plate('main', out if k.level < 2 else out[::2], lambda x, y, w: (x, y, .955 + w - (y - .1) * .03), .012, mirror=True, name='fw-end')
    if k.level == 2:
        return
    # Rolled footplate and dive vane outside the endplate, inside the old width.
    p = smooth([(2.40, .078, .962), (2.25, .074, .966), (2.05, .076, .966), (1.93, .092, .962)], q(7, 4))
    k.tube('carbon', p, .011, .008, q(6, 4), mirror=True)
    k.box('carbon', (2.19, .172, .967), (.20, .006, .015), .001, mirror=True, pitch=.18)
    if k.level == 0:
        for z in (.33, .60, .82):   # slot-gap brackets
            for x, y in ((2.175, .172), (2.075, .232)):
                k.box('metal', (x, y, z), (.075, .020, .0045), .001, mirror=True, pitch=-.45)
        k.disc('titan', (2.02, .275, .30), (0, 1, 0), .008, .006, 6, mirror=True)
    # Nose pylons.
    k.loft('carbon', [np.column_stack([x + (.5 - airfoil(q(6, 4), .1, 0)[:, 0]) * c, np.full(len(airfoil(q(6, 4), .1, 0)), y), z + airfoil(q(6, 4), .1, 0)[:, 1] * c]) for x, y, z, c in ((2.165, .098, .098, .20), (2.145, .150, .088, .19), (2.10, .205, .078, .19))], mirror=True)


def rear_wing(k):
    q = k.q
    n = q(13, 7, 4)

    def full_span(rows):
        r = [tuple(x) for x in smooth([(-z, *b) for z, *b in rows[:0:-1]] + rows, n)]
        return r
    k.wing('wing', full_span([(0, -1.955, .800, .335, 9), (.33, -1.945, .806, .335, 10), (.630, -1.930, .826, .330, 11)]), thick=.115, camber=.075, name='rw-main')
    # The flap's rear face carries the car number, as on the current car.
    k.wing('wing', full_span([(0, -2.300, .838, .200, 46), (.33, -2.300, .840, .200, 46), (.630, -2.300, .846, .195, 45)]), thick=.075, camber=.05, name='rw-flap')
    if k.level < 2:
        k.box('carbon', (-2.440, .990, 0), (.006, .014, 1.24), .001)
    out = [(-1.895, .775), (-1.925, .905), (-1.985, .985), (-2.050, 1.003), (-2.440, 1.003), (-2.468, .975), (-2.468, .640), (-2.425, .560), (-2.330, .533), (-2.225, .545), (-2.120, .640), (-1.960, .715)]
    k.plate('wing', out if k.level < 2 else out[::2], lambda x, y, w: (x, y, .642 + w), .014, mirror=True, name='rw-end')
    if k.level < 2:
        for i in range(q(5, 3)):        # endplate gills
            y = .952 - i * q(.021, .034)
            k.blade('carbon', (-2.03 - i * .012, y, .6495), (-2.03 - i * .012, y - .001, .6545), .13, .006, mirror=True, n=4)
        for i in range(q(4, 2)):
            k.blade('carbon', (-2.40, .60 + i * q(.028, .05), .6495), (-2.40, .60 + i * q(.028, .05), .6545), .075, .006, mirror=True, n=4)
    # Swan-neck pylon pair hangs the main plane from the crash structure.
    p = smooth([(-2.115, .335), (-2.105, .50), (-2.03, .72), (-1.955, .862), (-1.930, .888), (-1.985, .892), (-2.055, .862)], q(13, 8, 5))
    s = airfoil(q(5, 4, 3), .16, 0)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    c = np.interp(np.linspace(0, 1, len(p)), [0, .4, .75, 1], [.135, .085, .060, .050])
    k.loft('carbon', [np.column_stack([p[i][0] + (.5 - s[:, 0]) * c[i] * t[i][1], p[i][1] - (.5 - s[:, 0]) * c[i] * t[i][0], .118 + s[:, 1] * .085]) for i in range(len(p))], mirror=True, name='swan')
    # Two-element beam wing.
    rows = lambda x, y, ch, a: [tuple(r) for r in smooth([(-.625, x, y + .008, ch, a), (-.3, x, y, ch, a), (0, x, y + .012, ch, a), (.3, x, y, ch, a), (.625, x, y + .008, ch, a)], q(11, 7, 3))]
    k.wing('carbon', rows(-2.075, .440, .200, 9), thick=.12, camber=.07)
    if k.level < 2:
        k.wing('carbon', rows(-2.265, .492, .150, 26), thick=.11, camber=.07)


def suspension(k):
    q = k.q
    f, r = .655, .600
    tree = k.skin('nose', 'surround', 'cover', 'pod', 'gearbox')

    def arm(role, inner, outer, chord, thick, collar=True):
        """Strut whose inner end is found on the finished bodywork: it runs
        25 mm into the skin, through a moulded fairing at the joint."""
        from mathutils import Vector
        o = np.asarray(outer, float)
        for aim in (np.asarray(inner, float), np.array([inner[0], inner[1], 0]), np.array([inner[0], max(inner[1], .27), 0])):
            d = (aim - o) / np.linalg.norm(aim - o)
            hit = tree.ray_cast(Vector(o), Vector(d), 1.0)[0]
            if hit is not None:
                break
        assert hit is not None, ('suspension arm misses the body', inner)
        p = np.array(hit)
        # The more slanted the skin, the deeper the root, so no end cap shows.
        cos = max(.3, abs(tree.ray_cast(Vector(o), Vector(d), 1.0)[1].dot(Vector(d))))
        root = .014 + .022 * math.sqrt(1 - cos * cos) / cos + chord * .25
        k.blade(role, p + d * root, o, chord, thick, mirror=True)
        if collar and k.level == 0:
            k.blade('satin', p + d * root, p - d * .014, chord * 1.32, thick * 2.2, n=4, mirror=True, chord2=chord * 1.10)

    # Forward: upper/lower wishbones, push rod, steering arm. Outer ends sit in
    # the upright next to the steering axis, so ±20° never opens a gap.
    arm('main', (1.235, .392, .150), (1.545, .462, f), .062, .015)
    arm('main', (1.690, .312, .080), (1.560, .462, f), .056, .014)
    arm('carbon', (1.060, .268, .260), (1.545, .222, f), .064, .015)
    arm('carbon', (1.780, .190, .118), (1.565, .222, f), .058, .014)
    arm('carbon', (1.350, .352, .120), (1.540, .238, .628), .040, .016)
    # Aft: every member runs into the gearbox casing or the engine cover.
    arm('carbon', (-1.080, .440, .150), (-1.545, .455, r), .062, .016)
    arm('carbon', (-1.860, .430, .100), (-1.565, .455, r), .058, .016)
    arm('metal', (-1.590, .275, .080), (-1.560, .250, r), .056, .016)
    arm('metal', (-1.900, .260, .080), (-1.565, .250, r), .056, .016)
    if k.level < 2:
        arm('metal', (1.735, .268, .080), (1.640, .352, f), .036, .012)
        arm('carbon', (-1.760, .300, .080), (-1.660, .332, r), .036, .012)
        # Uprights carry the ball joints inside each drum.
        k.blade('metalDark', (1.553, .200, f + .004), (1.553, .484, f + .004), .070, .030, n=4, mirror=True)
        k.blade('metalDark', (-1.555, .228, r + .004), (-1.555, .478, r + .004), .080, .032, n=4, mirror=True)
        n = q(9, 7)
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        # Driveshafts: output flange on the casing, gaiter, shaft, outer joint.
        prof = [(.095, .058), (.150, .056), (.156, .040), (.185, .046), (.225, .030), (.255, .020), (.535, .020), (.565, .038), (.61, .040), (.63, .060), (.72, .060)]
        k.loft('metal', [[(-1.55 + math.cos(t) * rad, .352 + math.sin(t) * rad, z) for t in a] for z, rad in prof], mirror=True)
    # Brake duct scoops: intake mouth faces forward, body tucks towards the hub.
    for x0, y0, z0, h, w in (((1.655, .335, .600, .150, .040), (-1.435, .350, .560, .165, .036))):
        n = q(12, 8, 4)
        a = np.linspace(0, 2 * math.pi, n, endpoint=False) + math.pi / n
        ring = lambda x, hh, ww, z: np.column_stack([np.full(n, x), y0 + hh * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .6, z + ww * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .6])
        k.loft('carbon', [ring(x0, h * .60, w * .62, z0 - .004), ring(x0 - .05, h * .66, w * .60, z0 + .002), ring(x0 - .13, h * .56, w * .44, z0 + .012), ring(x0 - .20, h * .30, w * .24, z0 + .018)], caps=(False, True), mirror=True)
        k.loft('open', [ring(x0, h * .60, w * .62, z0 - .004), ring(x0 - .004, h * .52, w * .46, z0 - .004), ring(x0 - .05, h * .46, w * .36, z0)], caps=(False, True), ref=(x0 + .2, y0, z0), mirror=True)


def tail(k):
    q = k.q
    n = q(18, 10, 6)
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    c = lambda x, y, r: [(x, y + math.sin(t) * r, math.cos(t) * r) for t in a]
    # Gearbox casing: the rear suspension and driveshafts bolt to it.
    m = q(8, 8, 6)
    g = np.linspace(0, 2 * math.pi, m, endpoint=False) + math.pi / m
    pick = lambda x, y0, y1, w: [(x, (y0 + y1) / 2 + (y1 - y0) / 2 * np.sign(math.sin(t)) * abs(math.sin(t)) ** .5, w * np.sign(math.cos(t)) * abs(math.cos(t)) ** .5) for t in g]
    k.loft('metalDark', [pick(-1.20, .20, .47, .150), pick(-1.50, .20, .48, .138), pick(-1.68, .205, .475, .122), pick(-1.95, .215, .440, .098), pick(-2.13, .225, .380, .090)][::q(1, 1, 4)], name='gearbox')
    # Exhaust: rolled hot-metal lip and a real bore.
    k.loft('hot', [c(-2.02, .455, .070), c(-2.15, .478, .068), c(-2.285, .492, .0665), c(-2.302, .494, .0700), c(-2.308, .494, .0660), c(-2.300, .494, .0590)][::q(1, 1, 5)], caps=(True, False), name='exhaust')
    k.loft('open', [c(-2.300, .494, .0590), c(-2.18, .482, .054)], caps=(False, True), ref=(-2.6, .49, 0))
    # Crash structure and rain light housing.
    pr = lambda x, y0, y1, w, e=.35: [(x, (y0 + y1) / 2 + (y1 - y0) / 2 * np.sign(math.sin(t)) * abs(math.sin(t)) ** e, w * np.sign(math.cos(t)) * abs(math.cos(t)) ** e) for t in a + math.pi / n]
    k.loft('carbon', [pr(-2.10, .160, .345, .115), pr(-2.25, .200, .372, .092), pr(-2.400, .250, .378, .072), pr(-2.436, .262, .374, .066)][::q(1, 1, 3)], name='crash')
    if k.level == 2:
        k.box('lamp', (-2.446, .322, 0), (.012, .066, .090), 0)
        return
    k.box('open', (-2.440, .321, 0), (.014, .086, .112), .003)
    for i in range(q(5, 3)):
        for j in range(q(3, 2)):
            w, h = q((.0165, .0165), (.030, .028))
            k.box('lamp', (-2.4495, q(.299, .307) + j * q(.0215, .034), (i - q(2, 1)) * q(.0205, .035)), (.008, h, w), q(.0025, 0))
    if k.level == 0:
        # Cooling louvres on the engine cover and jack point.
        k.box('titan', (-2.452, .262, 0), (.018, .012, .030), .003)


def vanes(k):
    """Barge boards: stacked turning vanes ahead of the pods."""
    q = k.q
    for i, (x, z, h0, h1, dz) in enumerate((((1.12, .375, .135, .350, .115), (1.04, .470, .120, .335, .115), (.965, .565, .110, .315, .110))[:q(3, 2)])):
        p = smooth([(x, z), (x - .10, z + .012), (x - .20, z + .050), (x - .27, z + dz)], q(7, 4))
        top = np.interp(np.linspace(0, 1, len(p)), [0, .35, 1], [h1 - .09, h1, h1 - .035])
        k.loft('carbon', [[(u, h0, v - .003), (u, (h0 + t) / 2, v - .0035 + .010), (u, t, v - .002), (u, t, v + .002), (u, (h0 + t) / 2, v + .0035 + .010), (u, h0, v + .003)] for (u, v), t in zip(p, top)], mirror=True)
    # Horizontal boomerang tying them to the chassis.
    for y, x in q(((.205, 1.05), (.275, 1.03)), ((.24, 1.04),)):
        k.blade('carbon', (x, y, .265), (x - .175, y + .012, .640), .055, .006, mirror=True)


def wheel(level, rear):
    """Axle-local: +Z is the outer face. Tyre silhouette stays the old one."""
    k = Kit(level)
    q = k.q
    R, W = (.35, .205) if rear else (.33, .165)
    n = q(36, 24, 13)
    rim = R - .070
    o, i = W, -W
    tyre = [(rim + .004, i + .012), (rim + .026, i + .002), (R - .026, i + .004), (R - .008, i + .020), (R, i + .050), (R, 0), (R, o - .050), (R - .008, o - .020), (R - .026, o - .004), (rim + .036, o - .0005), (rim + .012, o - .006), (rim + .002, o - .016)]
    if level:
        tyre = [tyre[j] for j in q((), (0, 1, 3, 4, 6, 7, 9, 11), (0, 3, 7, 9, 11))]
    k.lathe('rubber', tyre, n)
    # Moulded colour ring on the outer wall.
    b = rim + .034
    k.lathe('tireBand', [(b + .0115, o + .0008), (b, o + .0010)], n)
    if level < 2:
        k.lathe('tireBand', [(b, i - .0004), (b + .0095, i + .0002)], n)
        # Sidewall lettering blocks (abstract dashes, no maker's name).
        for t0 in (0, math.pi):
            for j, wd in enumerate((.090, .030, .060, .030, .090)):
                c = t0 + (-.27 + (0, .125, .205, .285, .365)[j])
                rows = np.linspace(c, c + wd, 3)
                r0, r1 = b + .0165, b + .0245
                v = [(rr * math.cos(t), rr * math.sin(t), o - .0004 - (rr - b) * .060) for t in rows for rr in (r0, r1)]
                k.add('tireText', v, [(0, 2, 3, 1), (2, 4, 5, 3)])
    # Barrel: bright machined outer lip, dark inner wall, disc behind spokes.
    k.lathe('metal', [(rim + .002, o - .016), (rim - .004, o - .008), (rim - .012, o - .010), (rim - .014, o - .022)][::q(1, 1, 3)], n)
    k.lathe('metalDark', [(rim - .014, o - .022), (rim - .028, o - .075), (rim - .030, i + .055)], n)
    # Inner drum closes the wheel towards the car.
    k.lathe('carbon', [(.045, i + .010), (.075, i - .004), (rim - .050, i - .002), (rim - .016, i + .008), (rim + .004, i + .012)][::q(1, 1, 2)], n)
    if level < 2:
        d = o - .092
        k.lathe('metal', [(.170, d - .012), (.170, d), (.095, d)][-q(3, 2):], q(32, 16))     # brake disc
    m = 10 if level < 2 else 0
    hub = o - .034
    for s in range(m):
        t = 2 * math.pi * s / m
        for side in q((-1, 1), (0,)):
            r0, r1 = .040, rim - .016
            u = q(4, 2)
            rows = []
            for g in np.linspace(0, 1, u):
                r = r0 + (r1 - r0) * g
                ang = t + side * (.050 + .058 * g ** 1.5)
                z = hub - .022 * math.sin(math.pi * g) + (.010) * g
                w = q(.0075, .016) + .004 * (1 - g)
                c, sn = math.cos(ang), math.sin(ang)
                rad, tan = np.array([c, sn, 0]), np.array([-sn, c, 0])
                p = rad * r + [0, 0, z]
                rows.append([p - tan * w + [0, 0, -.012], p - tan * w * .55, p + tan * w * .55, p + tan * w + [0, 0, -.012]])
            k.loft('spoke', rows, loop=False, ref=(0, 0, -5))
    if level == 2:
        k.lathe('spoke', [(rim - .018, o - .024), (.03, hub), (.001, hub)], n)
    k.lathe('metalDark', [(.062, hub - .016), (.052, hub + .002), (.030, hub + .006)], q(20, 10, 7))
    k.lathe('nut', [(.030, hub + .004), (.027, hub + .020), (.016, hub + .024), (.013, hub + .012), (.0005, hub + .012)][::q(1, 2, 4)], q(12, 6, 6))
    return k


def details(k):
    """Shut lines, fasteners and cooling cuts, laid on the finished skin."""
    q = k.q
    hd = k.level == 0
    cover, pod, nose, sur = (k.skin(x) for x in ('cover', 'pod', 'nose', 'surround'))
    top, side = (0, -1, 0), (0, 0, -1)
    down = lambda x, z0, z1: [(x, .9, z0 + (z1 - z0) * t) for t in np.linspace(0, 1, 5)]
    # Engine cover: split behind the hoop, along the flank and at the tail.
    k.seam(cover, down(-.545, 0, .135), top, q(9, 5))
    k.seam(cover, down(-1.52, 0, .285), top, q(11, 5))
    k.seam(cover, [(-.56, .80, .5), (-.80, .690, .5), (-1.10, .585, .5), (-1.52, .478, .5)], side, q(18, 8))
    # Hot-air louvres on both upper flanks.
    for i in range(q(5, 4)):
        x = -.80 - i * q(.066, .085)
        k.gill(cover, (x, .9, .115 - i * .003), (x - .035, .9, .235 - i * .004), top, (-1, 0, 0), .040, .011, q(6, 4))
    # Pods: front joint, service hatch, gill bank and an upright shoulder fin.
    k.seam(pod, down(.585, .425, .765), top, q(12, 6))
    k.seam(pod, down(-.40, .40, .80), top, q(12, 6))
    k.seam(pod, [(.585, .9, .748), (.30, .9, .776), (0, .9, .795), (-.40, .9, .790)], top, q(16, 7))
    for i in range(q(6, 4)):
        x = .36 - i * q(.062, .085)
        k.gill(pod, (x, .9, .515), (x - .030, .9, .690), top, (-1, 0, 0), .040, .012, q(6, 4))
    p = k.drop(pod, smooth([(.68, .9, .655), (.52, .9, .680), (.34, .9, .698), (.16, .9, .706)], q(9, 5)), top)
    rise = np.sin(np.linspace(.25, math.pi, len(p))) ** .7 * .020
    k.loft('satin', [[c + [0, -.004, -.003], c + [0, h, -.0012 + h * .15], c + [0, h, .0012 + h * .15], c + [0, -.004, .003]] for (c, _), h in zip(p, rise)], mirror=True)
    # Cowl beside the driver and nose joints.
    for x in (-.30, .30):
        k.seam(sur, down(x, .272, .43), top, q(9, 5))
    k.seam(nose, down(.93, 0, .29), top, q(11, 6))
    k.seam(nose, down(1.92, 0, .115), top, q(8, 5))
    if not hd:
        return
    k.studs(cover, [(-.575, 1, .045), (-.575, 1, .110), (-1.49, 1, .06), (-1.49, 1, .16), (-1.49, 1, .245), (-1.55, 1, .06), (-1.55, 1, .16)], top)
    k.studs(pod, [(.612, 1, z) for z in (.47, .55, .63, .71)] + [(.558, 1, z) for z in (.47, .55, .63, .71)] + [(-.372, 1, z) for z in (.47, .58, .69)], top)
    k.studs(pod, [(x, 1, .468) for x in (.44, .30, .16, .02, -.12)], top)
    k.studs(sur, [(x, 1, .292) for x in (-.24, -.02, .20, .42)] + [(-.33, 1, .30), (.27, 1, .33), (.27, 1, .37)], top, r=.0044)
    k.studs(nose, [(.96, 1, z) for z in (.05, .13, .20)] + [(.90, 1, z) for z in (.05, .13, .20)] + [(1.945, 1, .05)], top, r=.0044)
    k.studs(nose, [(.62, 1, .10), (.62, 1, .16)], top)
