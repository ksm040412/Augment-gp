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
            k.disc('solid:bezel', c, (-1, 0, 0), rad * 1.42, .0035, 12, top=.90)
            k.disc(f'solid:{ink}', (.0672, u, r * s), (-1, 0, 0), rad, .0065, 12, top=.74)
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
        k.loft(f'solid:{ink}', rows, caps=(False, True))
        k.box('solid:white', (.0540, u + rad * .42, r), (.0014, rad * .72, .0026), 0)
        for t in np.linspace(-.75, .75, 7) * math.pi:
            k.box('solid:legend', (.0702, u + math.cos(t) * rad * 1.55, r + math.sin(t) * rad * 1.55), (.0010, .0030, .0030), 0)
    rotary(-.066, -.052, 'amber', .0165)
    rotary(.066, -.052, 'blue', .0165)
    rotary(0, -.058, 'red', .0120)
    for i, c in enumerate(('blue', 'amber', 'red', 'green', 'white')):
        k.disc(f'solid:{c}', (.0705, .004, (i - 2) * .021), (-1, 0, 0), .0042, .0045, 8, top=.8)
        k.box('solid:legend', (.0702, -.0060, (i - 2) * .021), (.0010, .0018, .010), 0)
    for r, u in ((.147, .078), (.147, -.066), (.030, -.080)):
        for s in (1, -1):
            k.disc('solid:steel', (.0705, u, r * s), (-1, 0, 0), .0036, .0014, 6)
    # Moulded grips with thumb rest and finger scallops.
    path = smooth([(.074, .088, .140), (.066, .083, .176), (.060, .055, .196), (.058, .012, .199), (.060, -.032, .192), (.066, -.066, .172), (.076, -.078, .140)], 30)
    g = 1 + .055 * np.cos(np.linspace(0, 1, 30) * 2 * math.pi * 6)
    g[0], g[-1] = .7, .7
    k.tube('rubber:grip', path, .0150, .0190, 10, mirror=True, up=(1, 0, 0), taper=g)
    seam = path[3:-3] + [-.0178, 0, 0]
    k.tube('rubber:stitch', seam, .0010, .0008, 4, mirror=True, up=(1, 0, 0))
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


FINGERS = [      # knuckle, middle joint, last joint, tip; radii
    [(.026, .047, .243), (.080, .052, .236), (.098, .049, .206), (.082, .045, .181)],
    [(.028, .024, .246), (.084, .027, .239), (.102, .025, .207), (.085, .022, .180)],
    [(.026, .000, .245), (.081, .001, .238), (.099, .000, .206), (.083, -.002, .180)],
    [(.020, -.024, .241), (.072, -.026, .233), (.089, -.026, .204), (.075, -.026, .181)],
]
RADII = [.0128, .0116, .0105, .0092]


def glove():
    """Right hand closed round the grip; mirrored for the left."""
    k = Kit(0)
    scale = lambda i: 1 if i < 3 else .88
    for i, f in enumerate(FINGERS):
        for j in range(3):
            k.loft('hand:fingers', capsule(f[j], f[j + 1], RADII[j] * scale(i), RADII[j + 1] * scale(i)))
        # Back of the hand: tendons fan from the wrist to every knuckle.
        w = WRIST + [.004, .004 + (1.5 - i) * .011, -.002]
        k.loft('hand:palm', capsule(w, f[0], .0205, .0155 * scale(i)))
        k.loft('hand:palm', capsule(w + [.004, 0, -.016], np.add(f[0], [.004, 0, -.018]), .0185, .0125))
    # Thumb rests along the inner face of the grip.
    k.loft('hand:palm', capsule(WRIST + [.004, .004, -.010], (.008, -.040, .206), .0215, .0170))
    k.loft('hand:palm', capsule((.008, -.040, .206), (.018, -.006, .188), .0165, .0132))
    k.loft('hand:thumb', capsule((.014, -.016, .193), (.027, .018, .178), .0132, .0118))
    k.loft('hand:thumb', capsule((.027, .018, .178), (.035, .044, .172), .0116, .0096))
    # Gauntlet that disappears under the sleeve cuff.
    back = np.array([-.316, -.137, .222]) - WRIST
    back /= np.linalg.norm(back)
    k.loft('hand:palm', capsule(WRIST + [.006, .002, -.002], WRIST + back * .034, .0255, .0285, 18))
    return k, back


def remesh(name, parts, voxel, faces):
    o = make(name, parts, 180)
    bpy.context.view_layer.objects.active = o
    for kind, args in (('REMESH', dict(mode='VOXEL', voxel_size=voxel)), ('SMOOTH', dict(factor=.5, iterations=5))):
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
    whole = remesh('hand', sum(g.roles.values(), []), .0026, 2700)
    k.add('cloth:suede', *whole, mirror=True)
    # Knuckle armour, finger seams and a wrist strap make the hand read.
    t = Kit(0)
    t.add('x', *whole, name='hand')
    skin = t.skin('hand')
    # Thumb and index backs carry a grip-coloured panel facing the driver.
    for pts, w in (([(.008, -.034, .206), (.018, -.006, .188), (.027, .018, .178), (.034, .040, .172)], .0125),
                   ([(.030, .049, .243), (.055, .052, .240), (.080, .053, .236)], .0100)):
        k.seam(skin, pts, (.90, -.35, .10) if w > .011 else (.25, -.95, -.1), 9, w, 'cloth:accent', True, .0012)
    for z in (.0, .35, .7):
        p = np.array([.018, -.006, .188]) * (1 - z) + np.array([.034, .040, .172]) * z
        k.seam(skin, [p + [0, 0, -.010], p, p + [0, 0, .010]], (.95, -.25, .1), 5, .0016, 'cloth:stitch', True, .0018)
    for i, f in enumerate(FINGERS):
        a, b, c = (np.array(x, float) for x in f[:3])
        out = np.array([-.25, 0, 1.0])
        for p, q, s, w in ((a + (b - a) * .10, a + (b - a) * .46, .0068, 'accent'), (a + (b - a) * .60, b + (c - b) * .10, .0058, 'accent')):
            m = (p + q) / 2
            k.loft(f'cloth:{w}', [[z + np.array([0, dy * s, 0]) + out / np.linalg.norm(out) * (RADII[0] * (.92 if i < 3 else .80) * lift)
                                   for dy, lift in ((-1, .78), (-.55, 1.10), (.55, 1.10), (1, .78))] for z in (p, m, q)], loop=False, ref=m - out, mirror=True)
    # Back-of-hand panel edge.
    k.seam(skin, [(-.012, -.075, .4), (.002, -.050, .4), (.010, -.020, .4), (.012, .012, .4), (.008, .044, .4)], (.10, 0, -1), 12, .0024, 'cloth:accent', True, .0008)
    k.seam(skin, [(-.030, -.060, .4), (-.014, -.030, .4), (-.004, .006, .4), (-.002, .040, .4)], (.10, 0, -1), 10, .0018, 'cloth:stitch', True, .0008)
    c = WRIST + back * .010
    s = np.cross(back, (0, 1, 0))
    s /= np.linalg.norm(s)
    u = np.cross(s, back)
    a = np.linspace(0, 2 * math.pi, 18, endpoint=False)
    ring = lambda d, r: c + back * d + np.outer(np.cos(a) * r, s) + np.outer(np.sin(a) * r, u)
    k.loft('cloth:strap', [ring(-.008, .0275), ring(-.007, .0300), ring(.007, .0310), ring(.008, .0285)], caps=(False, False), ref=c, mirror=True)
    k.box('cloth:accent', c + s * .030 * (1 if s[2] > 0 else -1), (.013, .016, .004), .001, mirror=True)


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
