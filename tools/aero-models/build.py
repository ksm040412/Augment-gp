"""에어로 필드 핵심 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /tmp/blender && /tmp/blender/bin/pip install bpy==5.3.1     # 저장소 밖에 설치
  /tmp/blender/bin/python tools/aero-models/build.py [출력.glb] [모델 이름 …]

모든 모양은 이 파일의 숫자로 직접 만든다(외부 모델·텍스처·상표 없음). 좌표는 게임 배치와 같은
(u 옆, h 높이, v 앞) 미터이고 바닥은 h=0 이다. 모델마다 장면을 비우고 하나씩 따로 주변 음영(AO)을
구워 정점 색에 곱하므로 다른 모델의 그림자가 섞이지 않는다.
재질 이름 = 색 칸: paint(색 완성), accent(게임에서 띠 색을 곱함), ground(게임에서 바닥 색을 곱함).
"""
import math, os, sys
import bpy, bmesh
from mathutils import Vector

from models import MODELS

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '../../art/ag07/aero-field-models.glb')
C = dict(white=0xe3e8e3, cream=0xd0d3c5, grey=0x96a5aa, steel=0x647b83, roof=0x89969b, dark=0x293e47, glass=0x5d93a8,
         sky=0xb4d9e2, orange=0xd37539, yellow=0xe7b353, black=0x242d32, concrete=0x9ba19b, inner=0x55666d, belly=0xb4bfc2,
         red=0xb9483a, lamp=0xf5e6ba)
SLOTS = ('paint', 'accent', 'ground')
SMOOTH_ANGLE = math.radians(38)
AO_FLOOR, AO_DISTANCE, AO_SAMPLES = .36, 5.0, 192


def linear(hexa):
    out = []
    for k in (16, 8, 0):
        c = (hexa >> k & 255) / 255
        out.append(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)
    return tuple(out)


def V(p):
    return Vector((p[0], -p[2], p[1]))          # (u,h,v) → 블렌더 (x,y,z). glTF 로 나가면 다시 (u,h,v)


class Model:
    def __init__(self, name):
        self.name, self.bm = name, bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('Col')

    def _paint(self, faces, color, smooth):
        """color: 이름, 'accent', 'ground', 또는 (아래 색, 위 색) — 유리는 위가 하늘빛이다."""
        slot = SLOTS.index(color) if color in ('accent', 'ground') else 0
        grade = isinstance(color, tuple)
        lo, hi = [(1, 1, 1)] * 2 if slot else [linear(C[c]) for c in (color if grade else (color, color))]
        for f in faces:
            f.material_index, f.smooth = slot, smooth
            zs = [l.vert.co.z for l in f.loops]
            a, b = min(zs), max(zs)
            for l in f.loops:
                t = (l.vert.co.z - a) / (b - a) if grade and b - a > 1e-6 else 0
                l[self.col] = tuple(x + (y - x) * t for x, y in zip(lo, hi)) + (1,)

    def box(self, u, h, v, w, H, L, color, bevel=0., bottom=False, turn=0., sides=True):
        """바닥 중심 (u,h,v), 크기 (w,H,L). bevel = 모서리를 깎는 폭."""
        t, bm = (math.cos(turn), math.sin(turn)), self.bm
        vs = [bm.verts.new(V((u + (x * t[0] + z * t[1]), y, v + (-x * t[1] + z * t[0]))))
              for y in (h, h + H) for x, z in ((-w/2, -L/2), (w/2, -L/2), (w/2, L/2), (-w/2, L/2))]
        idx = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)]
        faces = [bm.faces.new([vs[i] for i in q]) for q in idx]
        if bevel:
            edges = [e for e in {e for f in faces for e in f.edges} if bottom or max(p.co.z for p in e.verts) > h + 1e-6]
            r = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
            faces = list({f for p in list(r['verts']) + [p for p in vs if p.is_valid] for f in p.link_faces})   # 깎으면 원래 면도 새로 생긴다
        if not bottom:
            low = [f for f in faces if all(abs(p.co.z - h) < 1e-5 for p in f.verts)]
            bmesh.ops.delete(bm, geom=low, context='FACES_ONLY')
            faces = [f for f in faces if f.is_valid]
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        c = V((u, h + H/2, v))
        for f in faces:
            if (f.calc_center_median() - c).dot(f.normal) < 0:
                f.normal_flip()
        self._paint(faces, color, False)
        return faces

    def quad(self, pts, color, out=None, smooth=False):
        f = self.bm.faces.new([self.bm.verts.new(V(p)) for p in pts])
        f.normal_update()
        if out is not None and f.normal.dot(V(out)) < 0:
            f.normal_flip()
        self._paint([f], color, smooth)
        return f

    def loft(self, rings, colors, smooth=True, closed=True, caps=(False, False), out=None):
        """rings: 같은 개수 점의 고리들. colors(j, i) = 띠 j 의 i 번째 면 색(이름 또는 함수)."""
        bm, n = self.bm, len(rings[0])
        vs = [[bm.verts.new(V(p)) for p in r] for r in rings]
        pick = colors if callable(colors) else (lambda j, i: colors)
        made = []
        for j in range(len(rings) - 1):
            for i in range(n if closed else n - 1):
                k = (i + 1) % n
                q = [vs[j][i], vs[j][k], vs[j+1][k], vs[j+1][i]]
                q = [p for a, p in enumerate(q) if all((p.co - o.co).length > 1e-6 for o in q[:a])]
                if len(q) > 2:
                    made.append((bm.faces.new(q), pick(j, i)))
        for end, on in ((0, caps[0]), (-1, caps[1])):
            if on:
                made.append((bm.faces.new(vs[end]), on if isinstance(on, str) else pick(min(len(rings) - 2, 0 if end == 0 else len(rings) - 2), 0)))
        faces = [f for f, _ in made]
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        if closed:                                # 바깥쪽을 보게 한다
            s = 0
            for f in faces:
                c = f.calc_center_median()
                best = min(range(len(rings)), key=lambda j: (sum((p.co for p in vs[j]), Vector()) / n - c).length)
                s += (c - sum((p.co for p in vs[best]), Vector()) / n).dot(f.normal) * f.calc_area()
            if s < 0:
                for f in faces:
                    f.normal_flip()
        elif out and sum((f.normal * f.calc_area() for f in faces), Vector()).dot(V(out)) < 0:   # 열린 면은 보이는 쪽을 알려 준다
            for f in faces:
                f.normal_flip()
        for f, c in made:
            self._paint([f], c, smooth)
        return faces

    def tube(self, u, v, levels, color, n=16, smooth=True, top=True, phase=0.):
        """세로 회전체. levels = [(높이, 반지름), …]"""
        rings = [[(u + r * math.sin((i + phase) * 2 * math.pi / n), h, v + r * math.cos((i + phase) * 2 * math.pi / n))
                  for i in range(n)] for h, r in levels]
        return self.loft(rings, color, smooth, caps=(False, top))

    def wheel(self, u, h, v, r, w, n=10, hub=1):
        """옆(u)축 바퀴: 타이어 + 바깥쪽(hub 방향)에만 밝은 휠. hub=0 이면 작은 바퀴로 휠을 생략한다."""
        ring = lambda x, q: [(x, h + q * math.cos((i + .5) * 2 * math.pi / n), v + q * math.sin((i + .5) * 2 * math.pi / n)) for i in range(n)]
        self.loft([ring(u - w/2, r), ring(u + w/2, r)], 'black', True, caps=('black', 'black'))
        if hub:
            f = self.bm.faces.new([self.bm.verts.new(V(p)) for p in ring(u + hub * (w/2 + .012), r * .5)])
            f.normal_update()
            if f.normal.dot(V((hub, 0, 0))) < 0:
                f.normal_flip()
            self._paint([f], 'grey', False)

    def beam(self, a, b, t, color, sides=4):
        a, b = V(a), V(b)
        d = (b - a).normalized()
        x = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
        y = d.cross(x)
        back = lambda p: (p.x, p.z, -p.y)
        ring = lambda c: [back(c + (x * math.cos(q) + y * math.sin(q)) * t * .707) for q in (math.pi/4 + i * 2 * math.pi / sides for i in range(sides))]
        return self.loft([ring(a), ring(b)], color, False)

    def facade(self, origin, along, out, width, rows, color, depth=.32):
        """깊이가 있는 창이 난 벽. rows = [(아래, 위, None | (개수, 창 폭 비율, 유리 색))]."""
        A, N = Vector(along), Vector(out)
        P = lambda x, y, d=0.: tuple(Vector(origin) + A * x + Vector((0, y, 0)) - N * d)
        for lo, hi, win in rows:
            if not win:
                n = max(1, round(width / 4))
                for i in range(n):
                    a, b = width * i / n, width * (i + 1) / n
                    self.quad([P(a, lo), P(b, lo), P(b, hi), P(a, hi)], color, out)
                continue
            count, share, glass = win
            pitch = width / count
            gap = pitch * (1 - share)
            x = 0.
            for i in range(count):
                a, b = i * pitch + gap/2, (i + 1) * pitch - gap/2
                self.quad([P(x, lo), P(a, lo), P(a, hi), P(x, hi)], color, out)
                x = b
                rim = [(a, lo), (b, lo), (b, hi), (a, hi)]
                mid = Vector(P((a + b)/2, (lo + hi)/2, depth/2))
                for k in range(4):
                    p, q = rim[k], rim[(k + 1) % 4]
                    c = (Vector(P(*p, depth/2)) + Vector(P(*q, depth/2))) / 2
                    self.quad([P(*p), P(*q), P(*q, depth), P(*p, depth)], 'steel', tuple(mid - c))
                self.quad([P(*p, depth) for p in rim], glass, out)
            self.quad([P(x, lo), P(width, lo), P(width, hi), P(x, hi)], color, out)

    def pad(self, w, l, nu, nv, v=0., u=0.):
        """음영을 받는 바닥판. 가장자리는 잔디와 자연스럽게 만나게 AO 가 닿지 않을 만큼 넓게 쓴다."""
        g = [[self.bm.verts.new(V((u - w/2 + w * i / nu, 0, v - l/2 + l * j / nv))) for i in range(nu + 1)] for j in range(nv + 1)]
        faces = []
        for j in range(nv):
            for i in range(nu):
                f = self.bm.faces.new([g[j][i], g[j][i+1], g[j+1][i+1], g[j+1][i]])
                f.normal_update()
                if f.normal.z < 0:
                    f.normal_flip()
                faces.append(f)
        self._paint(faces, 'ground', False)

    def cut(self, *heights):
        """바닥·처마 가까이에 가로 이음매를 넣어 AO 가 그 부분에서만 어두워지게 한다."""
        for h in heights:
            geom = [f for f in self.bm.faces if f.material_index != 2 and max(l.vert.co.z for l in f.loops) - min(l.vert.co.z for l in f.loops) > 2]
            edges = list({e for f in geom for e in f.edges})
            verts = list({p for f in geom for p in f.verts})
            bmesh.ops.bisect_plane(self.bm, geom=verts + edges + geom, plane_co=(0, 0, h), plane_no=(0, 0, 1), dist=1e-4)

    def finish(self, materials):
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in materials:
            mesh.materials.append(m)
        mesh.set_sharp_from_angle(angle=SMOOTH_ANGLE)
        ob = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(ob)
        bake(ob)
        return ob


def probe_of(mesh):
    """굽기용 표면: 면마다 꼭짓점을 면 안쪽으로 조금 당기고 3cm 띄운 복사본.
    꼭짓점이 옆 부품 속에 묻히면 벽 전체가 까매지는 일을 막는다. 순서는 원래 면·꼭짓점 순서 그대로다."""
    co, faces = [], []
    for p in mesh.polygons:
        pts = [mesh.vertices[mesh.loops[i].vertex_index].co for i in p.loop_indices]
        faces.append(list(range(len(co), len(co) + len(pts))))
        for q in pts:
            d = p.center - q
            co.append(q + d.normalized() * min(d.length * .2, .25) + p.normal * .03)
    m = bpy.data.meshes.new('probe')
    m.from_pydata(co, [], faces)
    return m


def bake(ob):
    """이 모델과 바닥만 있는 장면에서 Cycles AO 를 정점 색으로 굽고 원래 색에 곱한다."""
    sc, mesh = bpy.context.scene, ob.data
    others = [o for o in sc.objects if o is not ob]
    for o in others:
        o.hide_render = True
    temp = []
    if not any(p.material_index == 2 for p in mesh.polygons):      # 바닥판이 없는 모델은 임시 바닥을 깐다
        m = bpy.data.meshes.new('floor')
        m.from_pydata([(-60, -60, -.02), (60, -60, -.02), (60, 60, -.02), (-60, 60, -.02)], [], [(0, 1, 2, 3)])
        temp.append(bpy.data.objects.new('floor', m))
    probe = bpy.data.objects.new('probe', probe_of(mesh))
    temp.append(probe)
    for o in temp:
        sc.collection.objects.link(o)
    ao = probe.data.color_attributes.new(name='AO', type='FLOAT_COLOR', domain='CORNER')
    probe.data.color_attributes.active_color = ao
    probe.data.color_attributes.render_color_index = 0
    bpy.ops.object.select_all(action='DESELECT')
    probe.select_set(True)
    bpy.context.view_layer.objects.active = probe
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    ao = [min(1., c.color[0] * 1.08) for c in probe.data.color_attributes['AO'].data]
    assert len(ao) == len(mesh.loops)
    # 같은 점에서 비슷한 쪽을 보는 면끼리 평균: 둥근 면·바닥판에 조각 자국이 남지 않는다
    groups = {}
    for p in mesh.polygons:
        for li in p.loop_indices:
            key = tuple(round(x, 3) for x in mesh.vertices[mesh.loops[li].vertex_index].co)
            for g in groups.setdefault(key, []):
                if g[0].dot(p.normal) > (.6 if p.use_smooth else .97):
                    g[1].append(li)
                    break
            else:
                groups[key].append((p.normal.copy(), [li]))
    for near in groups.values():
        for _, ids in near:
            a = sum(ao[i] for i in ids) / len(ids)
            for i in ids:
                ao[i] = a
    col = mesh.color_attributes['Col'].data
    for li, a in enumerate(ao):
        k = AO_FLOOR + (1 - AO_FLOOR) * a
        r, g, b, _ = col[li].color
        col[li].color = (r * k * (.93 + .07 * k), g * k * (.97 + .03 * k), b * k, 1)      # 그늘은 살짝 푸르게
    mesh.color_attributes.active_color = mesh.color_attributes['Col']
    for o in temp:
        m = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(m)
    for o in others:
        o.hide_render = False
    mesh.calc_loop_triangles()
    print(f'{ob.name:16s} tris {len(mesh.loop_triangles):5d}  AO {min(ao):.2f}..{max(ao):.2f}  평균 {sum(ao)/len(ao):.2f}', flush=True)


def main():
    args = sys.argv[1:]
    out = os.path.abspath(args[0] if args else OUT)
    names = args[1:] or list(MODELS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.samples, sc.cycles.seed = 'CPU', AO_SAMPLES, 7
    sc.world = bpy.data.worlds.new('World')
    sc.world.light_settings.distance = AO_DISTANCE
    mats = []
    for s in SLOTS:
        m = bpy.data.materials.new(s)
        mats.append(m)
    for name in names:
        m = Model(name)
        MODELS[name](m)
        m.finish(mats)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_normals=True, export_texcoords=False,
                              export_tangents=False, export_vertex_color='NAME', export_vertex_color_name='Col',
                              export_all_vertex_colors=False, export_active_vertex_color_when_no_material=False, export_animations=False, export_skins=False,
                              export_morph=False, export_cameras=False, export_lights=False, export_extras=False)
    print('GLB', os.path.getsize(out), 'bytes', out)


if __name__ == '__main__':
    main()
