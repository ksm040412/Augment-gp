"""Build art/ag07/race-car.glb with headless Blender (bpy 5.3.1).

  PYTHONDONTWRITEBYTECODE=1 <venv>/bin/python tools/race-car-models/build.py [out.glb]

Node names are "<group>|<role>"; the game tints roles, never this file. The
vertex colour holds only the baked ambient occlusion (grey).
"""
import json
import os
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import shapes                                            # noqa: E402
from studio import bake, make, stage, tris               # noqa: E402
ROOT = os.path.join(HERE, '..', '..')
OUT = os.path.join(ROOT, 'art', 'ag07', 'race-car.glb')
SHARP = {'pad': 75, 'rubber': 50, 'halo': 60}


def kit_objects(group, kit):
    return [make(f'{group}|{r}', p, SHARP.get(r, 38)) for r, p in sorted(kit.roles.items())]


# ---- existing team graphics, re-laid on the new skin -------------------------
def old_overlays():
    d = json.load(open(os.path.join(ROOT, 'art/ag04/car-model.json')))
    b = open(os.path.join(ROOT, 'art/ag04/car-geometry.bin'), 'rb').read()
    out = {}
    for g in d['parts']:
        if not g['name'].startswith('team'):
            continue
        for p in g['parts']:
            v = np.frombuffer(b, np.float32, p['vertices'] * 6, p['offset']).reshape(-1, 6).astype(float)
            i = np.frombuffer(b, np.uint32, p['indices'], p['indexOffset']).reshape(-1, 3)
            out.setdefault(g['name'], {})[p['role']] = (v[:, :3], v[:, 3:], i)
    return out


def old_skin():
    d = json.load(open(os.path.join(ROOT, 'art/ag04/car-model.json')))
    b = open(os.path.join(ROOT, 'art/ag04/car-geometry.bin'), 'rb').read()
    V, F, base = [], [], 0
    for g in d['parts']:
        for p in g['parts']:
            if g['name'] == 'body' and p['role'] in ('main', 'secondary', 'wing'):
                v = np.frombuffer(b, np.float32, p['vertices'] * 6, p['offset']).reshape(-1, 6).astype(float)
                for t in np.frombuffer(b, np.uint32, p['indices'], p['indexOffset']).reshape(-1, 3):
                    c = np.cross(v[t[1], :3] - v[t[0], :3], v[t[2], :3] - v[t[0], :3])
                    F.append((t if c @ v[t, 3:].mean(0) > 0 else t[::-1]) + base)
                V.append(v[:, :3])
                base += len(v)
    return BVHTree.FromPolygons(np.vstack(V).tolist(), [tuple(int(i) for i in f) for f in F])


def shells(kit, names):
    vs, fs, base = [], [], 0
    for role, parts in kit.roles.items():
        for v, f, name in parts:
            if name in names:
                vs.append(v)
                fs += [[i + base for i in x] for x in f]
                base += len(v)
    t = []
    for f in fs:
        t += [(f[0], f[j], f[j + 1]) for j in range(1, len(f) - 1)]
    return BVHTree.FromPolygons(np.vstack(vs).tolist(), t)


PAINTED = {'cover', 'nose', 'pod', 'surround', 'rw-end', 'rw-main', 'rw-flap', 'fw-end'}


def panels_of(kit, names, axis):
    """Bodywork triangles facing `axis` (1 up, 2 sideways) as (corners, normals)."""
    out = []
    for parts in kit.roles.values():
        for v, f, name in parts:
            if name not in names:
                continue
            tri = np.array([(x[0], x[j], x[j + 1]) for x in f for j in range(1, len(x) - 1)])
            face = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
            n = np.zeros_like(v)
            for i in range(3):
                np.add.at(n, tri[:, i], face)
            n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
            unit = face / (np.linalg.norm(face, axis=1)[:, None] + 1e-12)
            for t, u in zip(tri, unit):
                out_ward = np.sign(v[t][:, 2].mean()) if axis == 2 else 1
                if u[axis] * out_ward > .12:
                    out.append((v[t], n[t]))
    return out


def cut(p, panels, rise, axis):
    """Part of the graphic `p` lying on every panel, looking along `axis`."""
    a0, a1 = (0, 1) if axis == 2 else (0, 2)
    q = p[:, [a0, a1]]
    if (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[1, 1] - q[0, 1]) * (q[2, 0] - q[0, 0]) < 0:
        q = q[::-1]
    lo, hi, depth = q.min(0), q.max(0), p[:, axis]
    for v, n in panels:
        w = v[:, [a0, a1]]
        if (w.max(0) < lo).any() or (w.min(0) > hi).any() or v[:, axis].max() < depth.min() - .14 or v[:, axis].min() > depth.max() + .14:
            continue
        poly = np.hstack([v + n * rise, w])
        for a, b in zip(q, np.roll(q, -1, 0)):
            if len(poly) < 3:
                break
            d = (b[0] - a[0]) * (poly[:, 4] - a[1]) - (b[1] - a[1]) * (poly[:, 3] - a[0])
            keep = []
            for i in range(len(poly)):
                j = (i + 1) % len(poly)
                if d[i] >= 0:
                    keep.append(poly[i])
                if d[i] * d[j] < 0:
                    keep.append(poly[i] + (poly[j] - poly[i]) * d[i] / (d[i] - d[j]))
            poly = np.array(keep)
        if len(poly) >= 3:
            c = poly[:, :3]
            for j in range(1, len(c) - 1):
                if np.linalg.norm(np.cross(c[j] - c[0], c[j + 1] - c[0])) > 2e-7:
                    yield c[[0, j, j + 1]]


def relay(kits):
    """Project every old decal triangle onto the new bodywork (3 mm proud).
    Long triangles are cut first so they follow the new curvature."""
    # kits: own, other rivals, distant. The rival right ahead (Close) wears its
    # graphics on the own car's fine skin, which its back half shares.
    trees = [shells(k, PAINTED) for k in kits]
    flank = [panels_of(k, ('pod',), 2) for k in kits]
    top = [panels_of(k, ('nose', 'cover', 'surround'), 1) for k in kits]
    skin = old_skin()
    out, lost = {}, 0

    def height(c):
        near, under, _, _ = skin.find_nearest(Vector(c))
        return (c - np.array(near)) @ np.array(under), np.array(under)

    def zone(c):
        return 'wing' if c[0] < -1.9 else 'pod' if abs(c[2]) > .45 else 'nose' if c[0] > .45 else 'cover'
    old = old_overlays()
    old.update({f'teamClose{i}': old[f'team{i}'] for i in range(1, 8)})
    for group, roles in old.items():
        far, fine = 'Far' in group, 'Close' in group or group == 'team0'
        use = trees[1:] if far else trees[:1] if fine else trees[:2]
        limit, flat = (.22, .003) if far else (.10, .0008)
        levels = {}
        for role, (v, n, idx) in roles.items():
            for t in idx:
                h = height(v[t].mean(0))[0]
                if h > -.030:
                    levels.setdefault(zone(v[t].mean(0)), {}).setdefault(role, []).append(h)
        order = {(z, r): i for z, rs in levels.items() for i, r in enumerate(sorted(rs, key=lambda r: np.median(rs[r]) if z != 'pod' else 'dark light ink'.split().index(r)))}
        for role, (v, n, idx) in roles.items():
            where, weld, P, F = {}, {}, [], []

            def put(q, d, rise):
                key = tuple(np.round(q, 5)) + (round(rise, 4),) + tuple(np.round(d, 1))
                if key not in where:
                    best = None
                    for tree in use:
                        hit = tree.ray_cast(Vector(q) + Vector(d) * .09, -Vector(d), .26)
                        if hit[0] is not None and abs(hit[1].dot(Vector(d))) > .12:
                            h = (hit[0] - Vector(q)).dot(Vector(d))
                            best = h if best is None else max(best, h)
                    where[key] = None if best is None else len(P)
                    if best is not None:
                        P.append(np.array(q) + d * (best + rise))
                return where[key]

            work = []
            for t in idx:
                p, m = v[t], n[t].mean(0)
                face = np.cross(p[1] - p[0], p[2] - p[0])
                face /= np.linalg.norm(face) + 1e-12
                if face @ m < 0:
                    face = -face
                h, under = height(p.mean(0))
                if zone(p.mean(0)) in ('pod', 'nose') and face @ under < -.8 and role == 'ink':
                    face = -face                            # one flank's squares were authored inside out
                if face @ under < .55:                      # thickness sides of the old raised plates
                    continue
                # Keep the authored stacking: numbers stay above their stripe.
                rise = .0028 + .0021 * order.get((zone(p.mean(0)), role), 0)
                lod = 2 if far else int(not fine)
                where_ = zone(p.mean(0))
                axis = 2 if where_ == 'pod' and abs(face[2]) > .35 else 1 if where_ in ('nose', 'cover') and face[1] > .45 else 0
                if axis:
                    if axis == 2 and group == 'team0' and role == 'light' and -.37 < p[:, 0].min() and p[:, 0].max() < -.16 and np.ptp(p[:, 1]) < .06:
                        continue                            # number in the very colour of the plate it sits on
                    for tri in cut(p, (flank if axis == 2 else top)[lod], rise, axis):
                        ids = []
                        for c in tri:
                            key = tuple(np.round(c, 5))
                            if key not in weld:
                                weld[key] = len(P)
                                P.append(c)
                            ids.append(weld[key])
                        if len(set(ids)) == 3:
                            F.append(ids)
                    continue
                panel = p[:, 0].max() < -2.40 and abs(p[:, 2]).max() < .60
                work.append((p, np.array([-1., 0, 0]) if panel else face, rise))
            while work:
                p, d, rise = work.pop()
                f = [put(q, d, rise) for q in p]
                if None in f:
                    lost += 1
                    continue
                # Longest-edge bisection only, so slender lettering never explodes.
                l, a = max((np.linalg.norm(p[a] - p[(a + 1) % 3]), a) for a in range(3))
                b, split = (a + 1) % 3, None
                if l > .032:
                    m = put((p[a] + p[b]) / 2, d, rise)
                    sag = 0 if m is None else np.linalg.norm(P[m] - (P[f[a]] + P[f[b]]) / 2)
                    if l > limit or flat < sag < .02:
                        split = (l, a, b)
                if split:
                    _, a, b = split
                    c, m = 3 - a - b, (p[a] + p[b]) / 2
                    work += [(np.array([p[a], m, p[c]]), d, rise), (np.array([m, p[b], p[c]]), d, rise)]
                    continue
                a = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])
                if np.linalg.norm(a) > 1e-9:
                    F.append(f if a @ d > 0 else f[::-1])
            used = sorted({i for f in F for i in f})
            at_ = {o: i for i, o in enumerate(used)}
            P, F = [P[i] for i in used], [[at_[i] for i in f] for f in F]
            if F:
                out.setdefault(group, {})[role] = [(np.array(P), F, None)]
    print('decal triangles without a surface below:', lost)
    return out


def follow(decals, body):
    """Give graphics the shading normals of the panel under them, so a stripe
    never shows facets or bright chips of its own under the clear coat."""
    vs, fs, ns, base = [], [], [], 0
    for o in body:
        m = o.data
        vs += [v.co.copy() for v in m.vertices]
        for p in m.polygons:
            for j in range(1, len(p.vertices) - 1):
                ids = (0, j, j + 1)
                fs.append(tuple(p.vertices[i] + base for i in ids))
                ns.append([m.corner_normals[p.loop_indices[i]].vector.copy() for i in ids])
        base += len(m.vertices)
    tree = BVHTree.FromPolygons(vs, fs)
    for o in decals:
        m, out = o.data, []
        for p in m.polygons:
            for li, vi in zip(p.loop_indices, p.vertices):
                own, n = m.corner_normals[li].vector.copy(), None
                q = m.vertices[vi].co.lerp(p.center, .02)
                hit = tree.ray_cast(q + p.normal * .004, -p.normal, .03)
                if hit[2] is not None and hit[1].dot(p.normal) > .8:
                    a, b, c = (vs[i] for i in fs[hit[2]])
                    w = barycentric_transform(hit[0], a, b, c, *ns[hit[2]]).normalized()
                    n = w if w.dot(p.normal) > .6 else None
                out.append(n or own)
        m.normals_split_custom_set(out)


def skin_of(team):
    return 'bodyFar' if 'Far' in team else 'bodyClose' if 'Close' in team else 'body' if team == 'team0' else 'bodyNear'


UNIT = .0001


def slim(path):
    """Store shade as bytes, normals as shorts and positions in tenths of a
    millimetre (KHR_mesh_quantization, read natively by the bundled GLTFLoader):
    half the size, no visible change."""
    raw = open(path, 'rb').read()
    n = struct.unpack_from('<I', raw, 12)[0]
    d, body = json.loads(raw[20:20 + n]), raw[28 + n:]
    blob, views, done = bytearray(), [], {}
    kind = {a: k for m in d['meshes'] for p in m['primitives'] for k, a in p['attributes'].items()}
    for i, a in enumerate(d['accessors']):
        v = d['bufferViews'][a['bufferView']]
        size = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        dt = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]
        x = np.frombuffer(body, dt, a['count'] * size, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, size)
        view = {'buffer': 0, 'target': v.get('target', 34962)}
        if kind.get(i) == 'NORMAL':
            y = np.zeros((len(x), 4), '<i2')
            y[:, :3] = np.round(np.clip(x, -1, 1) * 32767)
            a.update(componentType=5122, normalized=True)
            view['byteStride'] = 8
        elif kind.get(i) == 'COLOR_0':
            y = np.round(x / np.iinfo(x.dtype).max * 255).astype('u1') if x.dtype.kind == 'u' else np.round(np.clip(x, 0, 1) * 255).astype('u1')
            a.update(componentType=5121, normalized=True)
        elif kind.get(i) == 'POSITION':
            y = np.zeros((len(x), 4), '<i2')
            y[:, :3] = np.round(x / UNIT)
            a.update(componentType=5122, min=y[:, :3].min(0).tolist(), max=y[:, :3].max(0).tolist())
            view['byteStride'] = 8
        else:
            y = x
        a.pop('byteOffset', None)
        data = y.tobytes()
        view.update(byteOffset=len(blob), byteLength=len(data))
        blob += data + b'\0' * (-len(data) % 4)
        a['bufferView'] = len(views)
        views.append(view)
    for o in d['nodes']:
        if 'mesh' in o:
            assert not {'scale', 'translation', 'rotation', 'matrix'} & set(o), o
            o['scale'] = [UNIT] * 3
    d.update(bufferViews=views, buffers=[{'byteLength': len(blob)}], extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'])
    text = json.dumps(d, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(text) + len(blob), len(text), 0x4E4F534A) + text + struct.pack('<II', len(blob), 0x004E4942) + blob)


def main():
    out = os.path.abspath(next((a for a in sys.argv[1:] if a != '-v'), OUT))
    sc = stage()
    kits = [shapes.body(i) for i in range(3)]
    groups, report = {}, {}
    for i, s in enumerate(('', 'Close', 'Near', 'Far')):
        for rear in (False, True):
            name = ('rear' if rear else 'front') + s
            groups[name] = kit_objects(name, shapes.wheel(i, rear))
    for s, k in zip(('body', 'bodyNear', 'bodyFar', 'bodyClose'), (*kits, shapes.body(1, True))):
        groups[s] = kit_objects(s, k)
    for g, roles in relay(kits).items():
        groups[g] = [make(f'{g}|{r}', p, 45) for r, p in sorted(roles.items())]
        follow(groups[g], groups[skin_of(g)])
    # Wheels shade themselves only; then they stand still as the body's occluders.
    for s in ('', 'Close', 'Near', 'Far'):
        for a in ('front', 'rear'):
            bake(groups[a + s], [], False, .22)
    stand = []
    for front in (True, False):
        for side in (1, -1):
            x, y, z = shapes.FRONT if front else shapes.REAR
            for o in groups['frontNear' if front else 'rearNear']:
                c = bpy.data.objects.new('stand', o.data)
                sc.collection.objects.link(c)
                c.location = (x, -z * side, y)
                c.rotation_euler = (0, 0, 0 if side > 0 else np.pi)
                stand.append(c)
    for s in ('body', 'bodyClose', 'bodyNear', 'bodyFar'):
        bake(groups[s], stand, True)
    for g in [g for g in groups if g.startswith('team')]:
        bake(groups[g], stand + groups[skin_of(g)], True)
    for c in stand:
        bpy.data.objects.remove(c)
    if '-v' in sys.argv:
        import collections
        c = collections.Counter()
        for role, ps in kits[0].roles.items():
            for v, f, n in ps:
                c[f'{role}:{n}'] += sum(len(x) - 2 for x in f)
        print(c.most_common(45))
    for g, os_ in groups.items():
        report[g] = sum(map(tris, os_))
    print(json.dumps(report))
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_normals=True, export_texcoords=False,
                              export_tangents=False, export_materials='NONE', export_vertex_color='NAME', export_vertex_color_name='Col',
                              export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_animations=False,
                              export_skins=False, export_morph=False, export_cameras=False, export_lights=False, export_extras=False)
    slim(out)
    print('GLB', os.path.getsize(out))


main()
