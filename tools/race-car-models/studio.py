"""Mesh creation and Cycles AO shared by the car body and the cockpit rig."""
import bmesh
import bpy
import numpy as np

SAMPLES, DISTANCE = 128, .55
B = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)   # car → Blender axes


def stage():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.samples, sc.cycles.seed = 'CPU', SAMPLES, 7
    sc.world = bpy.data.worlds.new('World')
    return sc


def make(name, parts, angle):
    vs, fs, base = [], [], 0
    for v, f, _ in parts:
        vs.append(v)
        fs += [tuple(i + base for i in x) for x in f]
        base += len(v)
    m = bpy.data.meshes.new(name)
    m.from_pydata(B(np.vstack(vs)).tolist(), [], fs)
    bm = bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='SHORT_EDGE')
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:])
    bm.to_mesh(m)
    bm.free()
    m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    m.set_sharp_from_angle(angle=np.radians(angle))
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def bake(targets, occluders, ground, distance=DISTANCE):
    """Cycles AO into grey corner colours. A slightly inset, lifted probe keeps
    joints that sit inside a neighbouring part from turning a whole face black."""
    sc = bpy.context.scene
    sc.world.light_settings.distance = distance
    keep = set(targets) | set(occluders)
    for o in sc.objects:
        o.hide_render = o not in keep
    co, faces, spans = [], [], []
    for t in targets:
        m = t.data
        start = len(co)
        for p in m.polygons:
            pts = [m.vertices[i].co for i in p.vertices]
            faces.append(range(len(co), len(co) + len(pts)))
            for i, q in zip(p.loop_indices, pts):
                d = p.center - q
                co.append(q + d * min(.18, .02 / max(d.length, 1e-6)) + (p.normal * .5 + m.corner_normals[i].vector * .5) * .0025)
        spans.append((start, len(co)))
    pm = bpy.data.meshes.new('probe')
    pm.from_pydata(co, [], [tuple(f) for f in faces])
    probe = bpy.data.objects.new('probe', pm)
    sc.collection.objects.link(probe)
    temp = [probe]
    if ground:
        g = bpy.data.meshes.new('ground')
        g.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
        temp.append(bpy.data.objects.new('ground', g))
        sc.collection.objects.link(temp[-1])
    pm.color_attributes.new(name='AO', type='FLOAT_COLOR', domain='CORNER')
    pm.color_attributes.active_color = pm.color_attributes['AO']
    pm.color_attributes.render_color_index = 0
    probe.visible_shadow = True
    bpy.ops.object.select_all(action='DESELECT')
    probe.select_set(True)
    bpy.context.view_layer.objects.active = probe
    # The probe itself must not occlude: real surfaces do that.
    probe.visible_diffuse = probe.visible_glossy = probe.visible_transmission = False
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    ao = np.empty(len(co) * 4, np.float32)
    pm.color_attributes['AO'].data.foreach_get('color', ao)
    ao = np.clip(ao[::4] * 1.06, 0, 1)
    for t, (a, b) in zip(targets, spans):
        m, v = t.data, ao[a:b].copy()
        near = {}
        for p in m.polygons:
            for li, vi in zip(p.loop_indices, p.vertices):
                n = m.corner_normals[li].vector
                key = tuple(round(x, 4) for x in m.vertices[vi].co)
                for g in near.setdefault(key, []):
                    if g[0].dot(n) > .85:
                        g[1].append(li)
                        break
                else:
                    near[key].append((n.copy(), [li]))
        for gs in near.values():
            for _, ids in gs:
                v[ids] = v[ids].mean()
        v = np.round(v * 63) / 63
        c = m.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
        c.data.foreach_set('color', np.stack([v, v, v, np.ones_like(v)], 1).astype(np.float32).ravel())
        m.color_attributes.active_color = c
    for o in temp:
        m = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(m)


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)
