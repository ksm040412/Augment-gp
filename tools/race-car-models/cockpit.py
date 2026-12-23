"""Steering wheel, gloves and driver insert → art/ag07/race-cockpit.{json,bin}.

Same interleaved layout, mount, screen, wrist and elbow as the current AG07 rig,
so the game keeps its steering axis, sleeve deformation and live speed panel.
Wheel metres: f forward, u up, r right (columns 0, 1, 2).
"""
import json
import math
import os
import struct
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mesh import Kit, smooth                              # noqa: E402
from studio import bake, make, stage, tris                # noqa: E402
ROOT = os.path.join(HERE, '..', '..')
OLD = os.path.join(ROOT, 'art', 'ag07', 'ag07-cockpit')
OUT = os.path.join(ROOT, 'art', 'ag07', 'race-cockpit')
MATERIAL = {'carbon': 'carbon', 'solid': 'solid', 'rubber': 'rubber', 'cloth': 'cloth'}
INK = json.load(open(os.path.join(HERE, 'cockpit-colors.json')))
TILT, MOUNT = math.radians(19), (.289, .701)


def add(k, material, ink):
    return f'{material}:{ink}'


def wheel():
    k = Kit(0)
    face = lambda r, u, w: (.0, u, r)
    at = lambda f0: (lambda r, u, w: (f0 + w, u, r))
    # Butterfly plate: carbon back shell, satin front cover with a stepped edge.
    half = [(0, .101), (.095, .101), (.128, .095), (.150, .078), (.156, .045), (.152, .000), (.158, -.038), (.150, -.064), (.120, -.084), (.055, -.088), (0, -.088)]
    outline = half + [(-r, u) for r, u in half[-2:0:-1]]
    ring = smooth(outline, 64, True)
    k.plate('carbon:shell', ring, at(.092), .030, .006)
    k.plate('carbon:cover', ring * .955 + [0, .0004], at(.0745), .008, .0025)
    # Screen surround, open centre (live panel at f = .0602).
    w, h, u0, b = .0749, .0273, .0487, .008
    for r, u, sr, su in ((0, u0 + h + b / 2, 2 * w + 2 * b, b), (0, u0 - h - b / 2, 2 * w + 2 * b, b), (w + b / 2, u0, b, 2 * h), (-w - b / 2, u0, b, 2 * h)):
        k.box('solid:bezel', (.0655, u, r), (.013, su, sr), .002)
    k.box('solid:black', (.0675, u0, 0), (.008, 2 * h, 2 * w), 0)
    # Shift lamps (decorative, never a live rev cue), under one lens ridge.
    for i in range(15):
        c = 'green' if i < 5 else 'amber' if i < 10 else 'red'
        k.box(f'solid:{c}', (.0665, .0908, (i - 7) * .0098), (.007, .0058, .0070), .0016)
    k.box('solid:bezel', (.0705, .0908, 0), (.004, .0095, .152), .0012)

    def button(r, u, ink, rad=.0078, mirror=False):
        for s in ((1, -1) if mirror else (1,)):
            c = (.0705, u, r * s)
            # Milled collar, dark well, a domed cap standing out of it.
            ring = lambda f, g: [(f, u + math.sin(t) * rad * g, r * s + math.cos(t) * rad * g) for t in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
            k.loft('solid:guard', [ring(.0705, 1.46), ring(.0668, 1.42), ring(.0660, 1.28), ring(.0680, 1.14)], caps=(False, False), ref=(.09, u, r * s))
            k.loft('solid:black', [ring(.0680, 1.16), ring(.0682, .90)], loop=True, caps=(False, False), ref=(.2, u, r * s))
            k.loft(f'solid:{ink}', [ring(.0690, 1.0), ring(.0626, .98), ring(.0606, .84), ring(.0598, .48)], caps=(False, True), ref=(.09, u, r * s))
    for s, inks in ((1, ('amber', 'green', 'white', 'blue')), (-1, ('green', 'red', 'blue', 'white'))):
        for (r, u), ink in zip(((.104, .072), (.130, .060), (.105, .046), (.131, .034)), inks):
            button(r * s, u, ink)
        button(.124 * s, -.050, 'white', .0062)
        # Legend plates beside every switch.
        for r, u in ((.104, .0585), (.105, .0325), (.124, -.0630)):
            k.box('solid:legend', (.0702, u, r * s), (.0010, .0022, .012), 0)

    def rotary(r, u, ink, rad):
        k.disc('solid:bezel', (.0705, u, r), (-1, 0, 0), rad * 1.32, .003, 20, top=.95)
        n = 20
        a = np.linspace(0, 2 * math.pi, n * 2, endpoint=False)
        g = rad * np.where(np.arange(n * 2) % 2, 1, .90)
        rows = [np.stack([np.full(n * 2, f), u + np.sin(a) * g * t, r + np.cos(a) * g * t], 1) for f, t in ((.0680, 1), (.0565, .96), (.0545, .86))]
        # Outward is towards the driver: a full round knob with a solid face.
        k.loft(f'solid:{ink}', rows, caps=(False, True), ref=(.2, u, r))
        k.disc('solid:bezel', (.0545, u, r), (-1, 0, 0), rad * .60, .0008, 20, top=.96)
        k.box('solid:white', (.0533, u + rad * .30, r), (.0012, rad * .92, .0030), 0)
        for t in np.linspace(-.75, .75, 7) * math.pi:
            k.box('solid:legend', (.0702, u + math.cos(t) * rad * 1.55, r + math.sin(t) * rad * 1.55), (.0010, .0030, .0030), 0)
    rotary(-.066, -.052, 'amber', .0165)
    rotary(.066, -.052, 'blue', .0165)
    rotary(0, -.058, 'red', .0120)
    for i, c in enumerate(('blue', 'amber', 'red', 'green', 'white')):
        k.disc(f'solid:{c}', (.0705, .004, (i - 2) * .021), (-1, 0, 0), .0042, .0045, 8, top=.8)
        k.box('solid:legend', (.0702, -.0060, (i - 2) * .021), (.0010, .0018, .010), 0)
        k.disc('solid:guard', (.0708, .004, (i - 2) * .021), (-1, 0, 0), .0068, .0016, 10, top=.94)
    for r, u in ((.147, .078), (.147, -.066), (.030, -.080)):
        for s in (1, -1):
            k.disc('solid:steel', (.0705, u, r * s), (-1, 0, 0), .0036, .0014, 6)
    # Moulded grips with thumb rest and finger scallops.
    path = smooth([(.074, .088, .140), (.066, .083, .176), (.060, .055, .196), (.058, .012, .199), (.060, -.032, .192), (.066, -.066, .172), (.076, -.078, .140)], 30)
    g = 1 + .055 * np.cos(np.linspace(0, 1, 30) * 2 * math.pi * 6)
    g[0], g[-1] = .7, .7
    k.tube('rubber:grip', path, .0150, .0190, 10, mirror=True, up=(1, 0, 0), taper=g)
    # Moulded ribs across the bare ends of the grip, and a cross-stitched seam.
    for i in (2, 3, 4, 5, 15, 24, 25, 26, 27):
        d = path[i + 1] - path[i - 1]
        d /= np.linalg.norm(d)
        k.tube('rubber:rib', [path[i] - d * .0014, path[i] + d * .0014], .0150 * g[i] + .0010, .0190 * g[i] + .0010, 10, mirror=True, up=(1, 0, 0))
    seam = path[3:-3] + [-.0178, 0, 0]
    k.tube('rubber:rib', seam, .0008, .0006, 4, mirror=True, up=(1, 0, 0))
    fine = smooth(seam, 47)
    for i in range(1, 46):
        d = fine[i + 1] - fine[i - 1]
        d /= np.linalg.norm(d)
        w = np.cross(d, (1, 0, 0))
        e = 1 if i % 2 else -1
        a, b = fine[i] - w * .0027 - d * .0012 * e, fine[i] + w * .0027 + d * .0012 * e
        k.loft('rubber:stitch', [[x - d * .0006 + [-.0016, 0, 0], x + d * .0006 + [-.0016, 0, 0]] for x in (a, b)], loop=False, ref=(.5, .02, .19), mirror=True)
    # Shift paddles and clutch levers behind the rim.
    k.plate('carbon:paddle', [(.092, .020), (.120, .052), (.168, .074), (.186, .066), (.184, .030), (.158, .006), (.110, .000)], at(.120), .005, .0015, mirror=True)
    k.plate('carbon:paddle', [(.080, -.020), (.112, -.012), (.166, -.034), (.170, -.060), (.120, -.052), (.084, -.040)], at(.124), .005, .0015, mirror=True)
    a = np.linspace(0, 2 * math.pi, 18, endpoint=False)
    col = lambda f, r: np.stack([np.full(18, f), .005 + np.sin(a) * r, np.cos(a) * r], 1)
    k.loft('solid:steel', [col(.105, .040), col(.116, .040), col(.118, .034), col(.130, .034)])
    k.loft('carbon:shell', [col(.130, .024), col(.190, .022)])
    return k


WRIST = np.array([-.021, -.1035, .243])


def capsule(a, b, ra, rb, n=14, rings=5):
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    l = np.linalg.norm(d)
    d /= l
    s = np.cross(d, (0, 0, 1) if abs(d[2]) < .9 else (0, 1, 0))
    s /= np.linalg.norm(s)
    u = np.cross(d, s)
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    out = []
    for q, r, e in ((a, ra, -1), (b, rb, 1)):
        for h in (np.linspace(-1, 0, rings) if e < 0 else np.linspace(0, 1, rings)):
            c = q + d * h * r * .999
            k = r * math.sqrt(max(1e-4, 1 - (h * .999) ** 2))
            out.append(c + np.outer(np.cos(t), s) * k + np.outer(np.sin(t), u) * k)
    return np.array(out)


GRIP = (.062, .197)                   # centre line of the moulded grip: forward, sideways
# Height on the grip, knuckle height, thickness of each finger, index first.
FINGERS = [(.043, .046, .0118), (.0195, .0225, .0123), (-.004, -.001, .0118), (-.0265, -.0245, .0104)]


def finger(i):
    """Centre line wrapping the grip: knuckle on the driver's side, round the
    outside and the front, tip back against the inner face."""
    u, knuckle, r = FINGERS[i]
    turn = np.radians([-62, -34, -6, 24, 54, 84, 112, 138])
    away = np.array([.053, .047, .0415, .0385, .0365, .0345, .0325, .0305]) - (.0123 - r)
    high = np.interp(np.arange(8), [0, 3, 7], [knuckle, u, u - .002])
    path = np.stack([GRIP[0] + away * np.sin(turn), high, GRIP[1] + away * np.cos(turn)], 1)
    # Joints are fuller than the bones between them; the tip tapers.
    size = r * np.array([1.16, 1.04, 1.10, .98, 1.05, .95, .93, .80])
    return path, size


def limb(k, path, size, n=14, steps=18):
    p = smooth(path, steps)
    r = np.interp(np.linspace(0, 1, steps), np.linspace(0, 1, len(size)), size)
    a, b = p[0] - p[1], p[-1] - p[-2]
    p = np.vstack([p[0] + a / np.linalg.norm(a) * r[0] * .7, p, p[-1] + b / np.linalg.norm(b) * r[-1] * .7])
    r = np.concatenate([[r[0] * .55], r, [r[-1] * .55]])
    k.tube('hand:x', p, 1, 1, n, up=(.02, 1, .03), taper=r)


THUMB = np.array([(-.006, -.052, .214), (.004, -.026, .200), (.017, .002, .186), (.029, .026, .177), (.036, .045, .173)])


def glove():
    """Right hand closed round the grip; mirrored for the left."""
    k = Kit(0)
    for i in range(4):
        path, size = finger(i)
        limb(k, path, size)
        # The back of the hand arches from the wrist out over each knuckle.
        w = WRIST + [.003, .008 + (1.5 - i) * .0075, -.004]
        mid = (w + path[0]) / 2 + [-.0065 + abs(i - 1.3) * .0022, 0, .0040 - abs(i - 1.3) * .0016]
        limb(k, [w, mid, path[0], path[1]], [.0190, .0172, .0148, .0120], steps=12)
    # Heel of the hand, thenar pad and thumb along the inner face of the grip.
    limb(k, [WRIST + [.004, 0, -.006], (.006, -.066, .222), (.018, -.034, .222)], [.0205, .0190, .0130], steps=10)
    limb(k, [WRIST + [.002, .004, -.010], *THUMB], [.0195, .0185, .0155, .0122, .0112, .0092], steps=20)
    back = np.array([-.316, -.137, .222]) - WRIST
    back /= np.linalg.norm(back)
    limb(k, [WRIST + [.006, .004, -.002], WRIST, WRIST + back * .034], [.0215, .0225, .0212], 18, 8)
    return k, back


def remesh(name, parts, voxel, faces):
    o = make(name, parts, 180)
    bpy.context.view_layer.objects.active = o
    for kind, args in (('REMESH', dict(mode='VOXEL', voxel_size=voxel)), ('SMOOTH', dict(factor=.5, iterations=7))):
        m = o.modifiers.new(kind, kind)
        for a, v in args.items():
            setattr(m, a, v)
    m = o.modifiers.new('DECIMATE', 'DECIMATE')
    bpy.context.view_layer.update()
    n = len(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    dense = sum(len(p.vertices) - 2 for p in o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    m.ratio = min(1, faces / dense)
    d = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(o.evaluated_get(d))
    old = o.data
    o.modifiers.clear()
    o.data = mesh
    bpy.data.meshes.remove(old)
    v = np.array([p.co[:] for p in mesh.vertices])
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    f = [tuple(p.vertices) for p in mesh.polygons]
    bpy.data.objects.remove(o)
    return v, f


def hands(k):
    g, back = glove()
    v, f = remesh('hand', sum(g.roles.values(), []), .0024, 2900)
    # Suede palm and finger pads grip the wheel; the back is the light fabric.
    n = np.zeros_like(v)
    tri = [(x[0], x[j], x[j + 1]) for x in f for j in range(1, len(x) - 1)]
    link = [set() for _ in v]
    for x in tri:
        n[list(x)] += np.cross(v[x[1]] - v[x[0]], v[x[2]] - v[x[0]])
        for i in range(3):
            link[x[i]] |= {x[i - 1], x[i - 2]}
    n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
    to = np.stack([GRIP[0] - v[:, 0], 0 * v[:, 0], GRIP[1] - v[:, 2]], 1)
    near = np.linalg.norm(to, axis=1)
    side = np.minimum.reduce([(n * to).sum(1) / (near + 1e-9) - .15, (.064 - near) * 40, (v[:, 1] + .088) * 40])
    for _ in range(4):                    # a clean sewn edge, not a row of teeth
        side = np.array([(side[i] + side[list(j)].sum()) / (1 + len(j)) if j else side[i] for i, j in enumerate(link)])
    side[np.abs(side) < 1e-4] = 1e-4
    v, pads, cloth, made = list(v), [], [], {}

    def edge(i, j):
        key = (min(i, j), max(i, j))
        if key not in made:
            g = side[i] / (side[i] - side[j])
            made[key] = len(v)
            v.append(v[i] + (v[j] - v[i]) * g)
        return made[key]
    for x in tri:
        up = [side[i] > 0 for i in x]
        if len(set(up)) == 1:
            (pads if up[0] else cloth).append(x)
            continue
        i = next(i for i in range(3) if up[i] != up[i - 1] and up[i] != up[i - 2])
        a, b, c = x[i], x[(i + 1) % 3], x[(i + 2) % 3]
        p, q = edge(a, b), edge(c, a)
        (pads if up[i] else cloth).append((a, p, q))
        (cloth if up[i] else pads).append((p, b, c, q))
    v = np.array(v)
    f = pads + cloth
    k.add('cloth:suede', v, cloth, mirror=True)
    k.add('cloth:palm', v, pads, mirror=True)
    t = Kit(0)
    t.add('x', v, f, name='hand')
    skin = t.skin('hand')

    def sewn(points, d, count, ink='stitch', w=.0017, lift=.0011):
        """Separate thread stitches along a line, each lying on the fabric."""
        line = smooth(np.array(points, float), count * 2)
        for i in range(count):
            a, b = line[2 * i], line[2 * i + 1]
            k.seam(skin, [a, (a + b) / 2, b], d, 2, w, f'cloth:{ink}', True, lift)
    # Seams follow the thumb and the outside of every finger.
    k.seam(skin, THUMB[1:] + [0, 0, 0], (.90, -.35, .10), 12, .0050, 'cloth:accent', True, .0006)
    for i in range(4):
        p = finger(i)[0]
        k.seam(skin, p[0:4] + (p[0:4] - [GRIP[0], 0, GRIP[1]]) * [.2, 0, .2], (-.05, 0, -1), 10, .0010, 'cloth:crease', True, .0007)
        for e in (-.0022, .0022):
            sewn(p[0:4] + (p[0:4] - [GRIP[0], 0, GRIP[1]]) * [.2, 0, .2] + [0, e, 0], (-.05, 0, -1), 9)
    # Curved cuff panel edge over the back of the hand.
    k.seam(skin, [(-.040, -.086, .4), (-.012, -.062, .4), (.006, -.046, .4), (.022, -.040, .4)], (.05, 0, -1), 12, .0030, 'cloth:accent', True, .0006)
    for e in (-.0040, .0040):
        sewn(np.array([(-.040, -.086, .4), (-.012, -.062, .4), (.006, -.046, .4), (.022, -.040, .4)]) + [0, e, 0], (.05, 0, -1), 13)
    sewn(THUMB[1:] + [0, .0045, .0015], (.90, -.35, .10), 10)
    c = WRIST + back * .010
    s = np.cross(back, (0, 1, 0))
    s /= np.linalg.norm(s)
    u = np.cross(s, back)
    a = np.linspace(0, 2 * math.pi, 18, endpoint=False)
    ring = lambda d, r: c + back * d + np.outer(np.cos(a) * r, s) + np.outer(np.sin(a) * r, u)
    k.loft('cloth:strap', [ring(-.008, .0245), ring(-.007, .0268), ring(.007, .0282), ring(.008, .0258)], caps=(False, False), ref=c, mirror=True)


def insert():
    """Fixed in the car: suit legs, belts, buckle, seat edge, dash and pedals box."""
    k = Kit(0)
    legs = smooth([(-.27, .505, .080), (-.10, .528, .098), (.10, .560, .104), (.30, .570, .096), (.44, .545, .082)], 11)
    k.tube('cloth:suit', legs, .062, .056, 12, mirror=True, taper=np.linspace(1.08, .80, 11))
    stripe = legs[1:-1] + np.array([0, .0, .050])
    for off, ink in ((.034, 'accent'),):
        p = legs[1:-1] + np.array([0, .0475, off])
        k.loft(f'cloth:{ink}', [[x + [0, .003, -.0075], x + [0, -.002, .0075]] for x in p], loop=False, ref=(0, .3, 0), mirror=True)
    # Lap: hips and torso base below the eye, then a six-point harness.
    a = np.linspace(0, 2 * math.pi, 18, endpoint=False)
    hips = lambda x, y, h, w: np.stack([np.full(18, x), y + np.sin(a) * h, np.cos(a) * w], 1)
    k.loft('cloth:suit', [hips(-.40, .575, .105, .150), hips(-.31, .555, .098, .158), hips(-.21, .525, .080, .162), hips(-.12, .505, .055, .150)])
    buckle = np.array([-.205, .609, 0])
    for z0 in (.150,):
        p = smooth([(-.230, .540, .162), (-.224, .586, .110), (-.210, .608, .045), (-.205, .611, .018)], 8)
        k.loft('cloth:belt', [[x + [-.022, 0, 0], x + [.022, -.002, 0]] for x in p], loop=False, ref=(-.2, .3, 0), mirror=True)
        p = smooth([(-.190, .607, .014), (-.120, .572, .022), (-.040, .520, .030)], 6)
        k.loft('cloth:belt', [[x + [0, 0, -.016], x + [0, 0, .016]] for x in p], loop=False, ref=(-.2, .3, 0), mirror=True)
        p = smooth([(-.222, .611, .012), (-.300, .656, .040), (-.390, .684, .066)], 6)
        k.loft('cloth:belt', [[x + [0, 0, -.022], x + [0, 0, .022]] for x in p], loop=False, ref=(-.2, .3, 0), mirror=True)
    # Webbing has sewn edges, load stitching and a steel adjuster on each strap.
    def webbing(points, across, n, half):
        p = smooth(points, n)
        a = np.array(across, float)
        for e in (-.80, .80):
            k.loft('cloth:edge', [[x + a * half * (e - .07) + [0, .0014, 0], x + a * half * (e + .07) + [0, .0014, 0]] for x in p], loop=False, ref=(-.2, .3, 0), mirror=True)
        return p
    p = webbing([(-.190, .607, .014), (-.120, .572, .022), (-.040, .520, .030)], (0, 0, 1), 7, .016)
    adj = lambda q_, sx, sz, yaw=0: (k.box('solid:steel', q_ + np.array([0, .004, 0]), (sx, .0045, sz), .0012, mirror=True, yaw=yaw, pitch=0), k.box('solid:black', q_ + np.array([0, .0066, 0]), (sx * .30, .0012, sz * .74), 0, mirror=True, yaw=yaw))
    for x in p[2:4]:
        for e in np.linspace(-.6, .6, 5):
            k.loft('cloth:edge', [[x + [d, .0016 - d * .55, e * .016 - .0009], x + [d, .0016 - d * .55, e * .016 + .0009]] for d in (-.006, .006)], loop=False, ref=(-.2, .3, 0), mirror=True)
    p = webbing([(-.222, .611, .012), (-.300, .656, .040), (-.390, .684, .066)], (0, 0, 1), 7, .022)
    adj(p[4], .030, .056)
    p = webbing([(-.230, .540, .162), (-.224, .586, .110), (-.210, .608, .045), (-.205, .611, .018)], (1, 0, 0), 9, .022)
    adj(p[5], .056, .026)
    # Four latch tongues run into a six-sided release housing.
    for x, z, sx, sz in ((-.180, .016, .034, .016), (-.206, .034, .024, .030), (-.232, .018, .034, .018)):
        k.box('solid:guard', (x, .612, z), (sx, .0045, sz), .001, mirror=True)
    k.disc('solid:bezel', buckle - [0, .002, 0], (.25, 1, 0), .0335, .007, 12, top=.92)
    k.disc('solid:steel', buckle, (.25, 1, 0), .027, .008, 16, top=.90)
    k.disc('solid:red', buckle + [.002, .008, 0], (.25, 1, 0), .014, .004, 12, top=.85)
    # Seat shell shoulders and knee padding under the rim.
    for x0, x1 in ((-.30, .06),):
        p = smooth([(x0, .600, .196), (-.12, .592, .192), (x1, .566, .190)], 7)
        k.tube('carbon:shell', p, .012, .030, 8, mirror=True)
    k.box('solid:pad', (.27, .600, .196), (.26, .052, .022), .008, mirror=True)
    # Dash bulkhead behind the wheel with a slim padded hood.
    k.loft('carbon:shell', [[(.470, .640 - .02 * abs(s) ** 2, s * .165), (.462, .560, s * .185), (.470, .470, s * .180)] for s in np.linspace(-1, 1, 11)], loop=False, ref=(.9, .55, 0))
    for z in (.060, .105):
        k.disc('solid:bezel', (.462, .592, z), (-1, .1, 0), .011, .006, 10, mirror=True)
        k.disc('solid:red' if z > .08 else 'solid:green', (.456, .593, z), (-1, .1, 0), .0065, .008, 8, mirror=True)
    return k


def merge(name, k):
    """One Blender object per runtime material; per-face pigment kept aside."""
    out = []
    mats = {}
    for role, parts in k.roles.items():
        mats.setdefault(role.split(':')[0], []).append((role.split(':')[1], parts))
    for m, rows in sorted(mats.items()):
        for ink, parts in rows:
            o = make(f'{name}|{m}|{ink}', parts, {'cloth': 75, 'rubber': 60}.get(m, 35))
            out.append((m, ink, o))
    return out


SCALE = {'carbon': 34, 'rubber': 8, 'cloth': 14, 'solid': 1}


def interleave(rows):
    keys, V, I = {}, [], []
    for m, ink, o in rows:
        mesh = o.data
        rgb = np.array(INK[ink])
        col = mesh.color_attributes['Col'].data
        for p in mesh.polygons:
            t = []
            for li, vi in zip(p.loop_indices, p.vertices):
                c, n = mesh.vertices[vi].co, mesh.corner_normals[li].vector
                pos, nrm = (c.x, c.z, -c.y), (n.x, n.z, -n.y)
                s = SCALE[m]
                a = int(np.argmax(np.abs(nrm)))
                uv = ((pos[0] * s, pos[2] * s), (pos[2] * s, pos[1] * s), (pos[0] * s, pos[1] * s))[{1: 0, 0: 1, 2: 2}[a]]
                ao = col[li].color[0]
                key = tuple(np.round((*pos, *nrm, *uv, *(rgb * (.30 + .70 * ao))), 5))
                if key not in keys:
                    keys[key] = len(V)
                    V.append(key)
                t.append(keys[key])
            I.append(t)
    return np.array(V, '<f4'), np.array(I, '<u2')


def main():
    out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else OUT)
    stage()
    w = wheel()
    hands(w)
    wheel_rows, fixed_rows = merge('wheel', w), merge('liner', insert())
    bake([o for _, _, o in wheel_rows], [], False, .12)
    bake([o for _, _, o in fixed_rows], [], False, .22)
    meta = json.load(open(OLD + '.json'))
    raw = open(OLD + '.bin', 'rb').read()
    groups, blob = [], bytearray()

    def store(part, material, v, i):
        g = {'part': part, 'material': material, 'offset': len(blob), 'vertices': len(v), 'indexOffset': len(blob) + len(v) * 44, 'count': int(i.size)}
        blob.extend(np.asarray(v, '<f4').tobytes())
        blob.extend(np.asarray(i, '<u2').tobytes())
        while len(blob) % 4:
            blob.append(0)
        groups.append(g)
    for part, rows in (('wheel', wheel_rows), ('liner', fixed_rows)):
        for m in ('carbon', 'solid', 'rubber', 'cloth'):
            sel = [r for r in rows if r[0] == m]
            if sel:
                store(part, m, *interleave(sel))
    for g in meta['groups']:                       # the deforming sleeve keeps its rest pose
        if g['part'] == 'arm':
            v = np.frombuffer(raw, '<f4', g['vertices'] * 11, g['offset']).reshape(-1, 11)
            store('arm', 'cloth', v, np.frombuffer(raw, '<u2', g['count'], g['indexOffset']))
    count = {p: sum(g['count'] // 3 for g in groups if g['part'] == p) for p in ('wheel', 'arm', 'liner')}
    meta.update(groups=groups, base='race-car cockpit; same mount, screen, wrist and elbow as ag07-cockpit')
    meta['stats'] = {**count, 'visibleTriangles': count['wheel'] + count['arm'] * 2 + count['liner'] + 12}
    json.dump(meta, open(out + '.json', 'w'), separators=(',', ':'))
    open(out + '.bin', 'wb').write(blob)
    print(meta['stats'], len(blob), 'bytes')


main()
