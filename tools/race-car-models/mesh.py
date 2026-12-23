"""Small authoring kit for the race car. Car metres: +X nose, +Y up, +Z right.

Every primitive appends to a Kit, sorted by the colour/material role the game
tints at runtime. Closed shells are oriented by signed volume; open skins are
oriented away from a reference point.
"""
import math
import numpy as np


def smooth(points, n, closed=False):
    """Centripetal Catmull-Rom through control points, n samples by length."""
    p = np.asarray(points, float)
    if closed:
        p = np.vstack([p[-1], p, p[0], p[1]])
    else:
        p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        k = [0]
        for u, v in ((a, b), (b, c), (c, d)):
            k.append(k[-1] + max(1e-4, np.linalg.norm(v - u) ** .5))
        for t in np.linspace(k[1], k[2], 12, endpoint=False):
            def l(u, v, t0, t1):
                return ((t1 - t) * u + (t - t0) * v) / (t1 - t0)
            a1, a2, a3 = l(a, b, k[0], k[1]), l(b, c, k[1], k[2]), l(c, d, k[2], k[3])
            b1, b2 = l(a1, a2, k[0], k[2]), l(a2, a3, k[1], k[3])
            out.append(l(b1, b2, k[1], k[2]))
    out.append(p[-2])
    out = np.array(out)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n + (1 if closed else 0))
    r = np.stack([np.interp(t, s, out[:, k]) for k in range(out.shape[1])], 1)
    return r[:-1] if closed else r


def at(table, x):
    """Linear lookup in {x: [values]}, smoothed by the caller's sampling."""
    ks = sorted(table)
    v = np.array([table[k] for k in ks], float)
    return np.stack([np.interp(x, ks, v[:, i]) for i in range(v.shape[1])], -1)


def airfoil(n, thick=.12, camber=.05):
    """Unit chord section, leading edge at 0, +y suction side reversed for downforce."""
    t = (1 - np.cos(np.linspace(0, math.pi, n))) / 2
    y = 5 * thick * (.2969 * np.sqrt(t) - .126 * t - .3516 * t**2 + .2843 * t**3 - .1015 * t**4)
    y[-1] = max(y[-1], .004)
    c = -4 * camber * t * (1 - t)
    return np.vstack([np.stack([t, c + y], 1), np.stack([t, c - y], 1)[::-1][:-1]])


class Kit:
    def __init__(self, level):
        self.level = level            # 0 own car, 1 close rival, 2 distant
        self.roles = {}
        self.names = {}

    coarse = 0                 # 1: every part of this level, on the next level's curves

    def q(self, *v):
        return v[min(self.level + self.coarse, len(v) - 1)]

    def add(self, role, v, f, mirror=False, name=None):
        v = np.asarray(v, float)
        self.roles.setdefault(role, []).append((v, [tuple(int(i) for i in x) for x in f], name))
        if mirror:
            m = v * [1, 1, -1]
            self.roles[role].append((m, [tuple(int(i) for i in x)[::-1] for x in f], name))

    # ---- surfaces ------------------------------------------------------
    def loft(self, role, rings, loop=True, caps=(True, True), ref=None, mirror=False, name=None, wrap=False):
        rings = np.asarray(rings, float)
        m, k = rings.shape[:2]
        v = rings.reshape(-1, 3)
        f = []
        for i in range(m if wrap else m - 1):
            for j in range(k if loop else k - 1):
                a, b = i * k + j, i * k + (j + 1) % k
                c, d = ((i + 1) % m) * k + (j + 1) % k, ((i + 1) % m) * k + j
                q = [a, b, c, d]
                u = []
                for x in q:
                    if not any(np.allclose(v[x], v[y], atol=1e-7) for y in u):
                        u.append(x)
                if len(u) > 2:
                    f.append(u)
        if loop and not wrap:
            if caps[0]:
                f.append(list(range(k))[::-1])
            if caps[1]:
                f.append([(m - 1) * k + j for j in range(k)])
        s = 0.0
        o = np.zeros(3) if ref is None else np.asarray(ref, float)
        for x in f:
            p = v[x]
            for j in range(1, len(x) - 1):
                n = np.cross(p[j] - p[0], p[j + 1] - p[0])
                s += np.dot(n, p[0] - o)
        if s < 0:
            f = [x[::-1] for x in f]
        self.add(role, v, f, mirror, name)

    def tube(self, role, path, w, h=None, n=8, mirror=False, up=(0, 1, 0), caps=(True, True), section=None, name=None, taper=None):
        """Swept oval. w: half breadth across, h: half height."""
        p = np.asarray(path, float)
        h = w if h is None else h
        t = np.gradient(p, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        rings = []
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        prof = np.stack([np.cos(a), np.sin(a)], 1) if section is None else np.asarray(section)
        for i, q in enumerate(p):
            s = np.cross(t[i], up)
            s /= np.linalg.norm(s)
            u = np.cross(s, t[i])
            g = 1 if taper is None else taper[i]
            rings.append(q + np.outer(prof[:, 0] * w * g, s) + np.outer(prof[:, 1] * h * g, u))
        self.loft(role, rings, caps=caps, mirror=mirror, name=name)

    def blade(self, role, a, b, chord, thick, n=None, mirror=False, chord_dir=(1, 0, 0), chord2=None):
        """Streamlined strut from a to b; chord follows the airflow."""
        n = n or self.q(5, 5, 3)
        a, b = np.asarray(a, float), np.asarray(b, float)
        s = airfoil(n, thick / chord, 0)
        ax = (b - a) / np.linalg.norm(b - a)
        c = np.asarray(chord_dir, float)
        c = c - ax * np.dot(c, ax)
        c /= np.linalg.norm(c)
        u = np.cross(ax, c)
        rings = []
        for p, k in ((a, chord), (b, chord2 or chord)):
            rings.append(p + np.outer((.35 - s[:, 0]) * k, c) + np.outer(s[:, 1] * k, u))
        self.loft(role, rings, mirror=mirror)

    def wing(self, role, stations, n=None, thick=.11, camber=.06, mirror=False, name=None, caps=(True, True)):
        """stations: (z, x lead, y lead, chord, pitch degrees nose-down→trailing up)."""
        n = n or self.q(9, 6, 4)
        s = airfoil(n, thick, camber)
        rings = []
        for z, x, y, c, a in stations:
            r = math.radians(a)
            px = x - (s[:, 0] * math.cos(r) + s[:, 1] * math.sin(r)) * c
            py = y + (s[:, 0] * math.sin(r) - s[:, 1] * -1 * math.cos(r)) * c
            rings.append(np.stack([px, py, np.full(len(s), z)], 1))
        self.loft(role, rings, mirror=mirror, name=name, caps=caps)

    def plate(self, role, outline, place, thick, bevel=None, mirror=False, name=None):
        """Flat panel: 2D outline, place(u, v, w) → car point, w across thickness."""
        o = np.asarray(outline, float)
        area = np.sum(o[:, 0] * np.roll(o[:, 1], -1) - o[:, 1] * np.roll(o[:, 0], -1))
        if area < 0:
            o = o[::-1]
        k = len(o)
        bevel = self.q(min(.003, thick * .4), 0) if bevel is None else bevel
        layers = [(0, thick / 2), (0, -thick / 2)]
        if bevel:
            d = np.roll(o, -1, 0) - o
            d /= np.linalg.norm(d, axis=1)[:, None]
            nrm = np.stack([-d[:, 1], d[:, 0]], 1)
            m = nrm + np.roll(nrm, 1, 0)
            m /= np.maximum(.35, np.sum(m * nrm, 1))[:, None]
            layers = [(bevel, thick / 2), (0, thick / 2 - bevel), (0, -thick / 2 + bevel), (bevel, -thick / 2)]
        rings = []
        for b, w in layers:
            p = o + (m * b if b else 0)
            rings.append([place(u, v, w) for u, v in p])
        self.loft(role, rings, mirror=mirror, name=name)

    def box(self, role, c, s, bevel=None, mirror=False, yaw=0, pitch=0, name=None):
        c, s = np.asarray(c, float), np.asarray(s, float) / 2
        bevel = self.q(min(.006, min(s) * .45), 0) if bevel is None else bevel
        cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)

        def put(p):
            x, y, z = p
            x, y = x * cp - y * sp, x * sp + y * cp
            x, z = x * cy - z * sy, x * sy + z * cy
            return c + [x, y, z]
        o = [(-s[0], -s[2]), (s[0], -s[2]), (s[0], s[2]), (-s[0], s[2])]
        self.plate(role, o, lambda u, v, w: put((u, w, v)), s[1] * 2, bevel, mirror, name)

    def disc(self, role, c, axis, r, h, n=None, mirror=False, top=.82):
        """Bolt head / cap standing on a surface."""
        n = n or self.q(8, 5)
        axis = np.asarray(axis, float) / np.linalg.norm(axis)
        s = np.cross(axis, (0, 0, 1) if abs(axis[2]) < .9 else (1, 0, 0))
        s /= np.linalg.norm(s)
        u = np.cross(axis, s)
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        ring = lambda k, d: np.asarray(c) + axis * d + np.outer(np.cos(a) * k, s) + np.outer(np.sin(a) * k, u)
        self.loft(role, [ring(r, 0), ring(r * top, h)], caps=(False, True), mirror=mirror, ref=np.asarray(c) - axis)

    def lathe(self, role, profile, n, name=None, closed=False):
        """Revolve (radius, z) about the wheel axle (local z)."""
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        prof = list(profile) + ([profile[0]] if closed else [])
        rings = [[(r * math.cos(t), r * math.sin(t), z) for r, z in prof] for t in a]
        r = np.asarray(rings)
        m, k = r.shape[:2]
        v = r.reshape(-1, 3)
        f = []
        for i in range(m):
            for j in range(k - 1):
                f.append([i * k + j, ((i + 1) % m) * k + j, ((i + 1) % m) * k + j + 1, i * k + j + 1])
        self.add(role, v, f, name=name)

    # ---- details laid on finished bodywork ------------------------------
    def skin(self, *names):
        from mathutils.bvhtree import BVHTree
        vs, fs, base = [], [], 0
        for parts in self.roles.values():
            for v, f, name in parts:
                if name in names:
                    vs.append(v)
                    fs += [(x[0] + base, x[j] + base, x[j + 1] + base) for x in f for j in range(1, len(x) - 1)]
                    base += len(v)
        return BVHTree.FromPolygons(np.vstack(vs).tolist(), fs)

    def drop(self, tree, points, d, reach=1.2):
        from mathutils import Vector
        d = Vector(d).normalized()
        out = []
        for p in points:
            h = tree.ray_cast(Vector(p) - d * reach * .5, d, reach)
            if h[0] is not None:
                n = h[1] if h[1].dot(d) < 0 else -h[1]
                out.append((np.array(h[0]), np.array(n)))
        return out

    def seam(self, tree, points, d, n=12, w=.0032, role='gap', mirror=True, lift=.0058, close=False):
        """Shut line: a hairline ribbon following the panel."""
        h = self.drop(tree, smooth(points, n, close), d)
        if len(h) < 2:
            return
        c = np.array([a for a, _ in h])
        t = np.gradient(c, axis=0)
        rows = []
        for (p, m), u in zip(h, t):
            s = np.cross(m, u)
            s /= np.linalg.norm(s) + 1e-12
            rows.append([p + m * lift - s * w / 2, p + m * lift + s * w / 2])
        self.loft(role, rows, loop=False, ref=c.mean(0) - np.array([m for _, m in h]).mean(0), mirror=mirror)

    def studs(self, tree, points, d, r=.0048, h=.0016, n=5, role='titan', mirror=True):
        for p, m in self.drop(tree, points, d):
            self.disc(role, p + m * .0003, m, r, h, n, mirror=mirror)

    def gill(self, tree, a, b, d, back, depth=.030, rise=.010, n=6, role='main', mirror=True):
        """Cooling louvre from a to b: dark slot under a raised painted lip."""
        a, b, back = (np.asarray(x, float) for x in (a, b, back))
        g = np.linspace(0, 1, n)
        front = self.drop(tree, [a + (b - a) * t for t in g], d)
        rear = self.drop(tree, [a + (b - a) * t + back * depth for t in g], d)
        if len(front) < n or len(rear) < n:
            return
        k = np.sin(np.pi * g) ** .5
        self.loft('open', [[p + m * .0009, q + o * .0009] for (p, m), (q, o) in zip(front, rear)], loop=False,
                  ref=front[0][0] - front[0][1], mirror=mirror)
        lip = []
        for (p, m), (q, o), u in zip(front, rear, k):
            e = p + (q - p) * .74 + m * (.0014 + rise * u)
            lip.append([p - (q - p) * .22 + m * .0004, p + (q - p) * .20 + m * (.0014 + rise * .55 * u), e, e - m * .0022])
        self.loft(role, lip, loop=False, ref=front[0][0] - front[0][1], mirror=mirror)
