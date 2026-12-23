"""루멘 시티 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더 && /밖의/폴더/bin/pip install bpy==5.3.1            # 저장소 밖에 설치
  /밖의/폴더/bin/python -B tools/lumen-models/build.py [출력.glb] [모델 이름 …]

그리는 도구·음영 굽기는 tools/aero-models/build.py, 벽·관 도우미는 tools/copper-models/copper_models.py 를 함께 쓴다(두 파일은 고치지 않는다).
모양은 lumen_models.py 의 숫자로 직접 만든다(외부 모델·사진·상표 없음). 좌표 (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0.
재질 이름: brick = 유리 빌딩 창, sheet = 상가·주택 창, steel = 금속, glass = 간판 글자, glow = 불빛, 그 밖은 paint.
창 무늬는 16×16칸 한 장이고 좌표는 칸 수를 정수로 맞춘다. 간판은 16칸 세로 글자 + 16칸 가로 글자 한 장이다.
"""
import json, os, random, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, '../aero-models'), HERE]
import build as kit
import bpy
import numpy as np
from lumen_models import MODELS, COLORS

SLOTS = ('paint', 'accent', 'ground', 'brick', 'sheet', 'steel', 'glass', 'glow')      # accent·ground 는 쓰지 않는다
HEAD = dict(b_=3, c_=4, s_=5, p_=6, g_=7)
CELLS, PATTERNED = 16, ('brick', 'sheet', 'glass')


class City(kit.Model):
    def __init__(self, name):
        super().__init__(name)
        self.uv = self.bm.loops.layers.uv.new('UV')

    def _paint(self, faces, color, smooth):
        super()._paint(faces, color, smooth)
        slot = HEAD.get((color[0] if isinstance(color, tuple) else color)[:2], 0)
        for f in faces:
            f.material_index = slot

    def tube(self, u, v, levels, color, n=16, smooth=True, top=True, phase=0., caps_low=False):
        rings = [[(u + r * kit.math.sin((i + phase) * 2 * kit.math.pi / n), h, v + r * kit.math.cos((i + phase) * 2 * kit.math.pi / n)) for i in range(n)] for h, r in levels]
        faces = self.loft(rings, color, smooth, caps=(caps_low, top))
        for f in faces:                                        # 둥근 벽의 창: 면 하나가 두 칸
            if f.is_valid and f.material_index in (3, 4) and len(f.verts) == 4:
                self._cells(f, 2, max(1, round((max(p.co.z for p in f.verts) - min(p.co.z for p in f.verts)) / 3.6)), 3, 5)
        return faces

    def mapped(self, pts, uvs, color, out):
        """꼭짓점마다 무늬 좌표를 정한 네모."""
        f = self.quad(pts, color, out)
        at = [(kit.V(p), q) for p, q in zip(pts, uvs)]
        for l in f.loops:
            l[self.uv].uv = min(at, key=lambda a: (a[0] - l.vert.co).length)[1]
        return f

    def _cells(self, f, nx, ny, ox, oy):
        zs = [l.vert.co.z for l in f.loops]
        mid = (min(zs) + max(zs)) / 2
        low = [l for l in f.loops if l.vert.co.z < mid]
        for l in f.loops:
            l[self.uv].uv = ((ox + (nx if (l.vert.co - low[0].vert.co).xy.length > .3 * (low[0].vert.co - low[1].vert.co).xy.length else 0)) / CELLS, (oy + (ny if l.vert.co.z > mid else 0)) / CELLS)

    def win(self, u, h, v, w, H, d, color, bay=3., floor=3.6, seed=0, sides='fblr'):
        """창이 켜진 건물 몸통. 창 칸이 벽 끝에서 잘리지 않게 칸 수를 정수로 맞춘다."""
        r, ny = random.Random(seed * 77 + 5), max(1, round(H / floor))
        for s in sides:
            L = w if s in 'fb' else d
            nx, ox, oy = max(1, round(L / bay)), r.randrange(CELLS), r.randrange(CELLS)
            x, z = dict(f=(0, 1), b=(0, -1), r=(1, 0), l=(-1, 0))[s]
            c, t = (u + x * w/2, v + z * d/2), (z, -x)          # t = 바깥에서 볼 때 오른쪽
            p = lambda a, y: (c[0] + t[0] * a, y, c[1] + t[1] * a)
            uv = lambda i, j: ((ox + i) / CELLS, (oy + j) / CELLS)
            self.mapped((p(-L/2, h), p(L/2, h), p(L/2, h + H), p(-L/2, h + H)), (uv(0, 0), uv(nx, 0), uv(nx, ny), uv(0, ny)), color, (x, 0, z))
        self.quad(((u - w/2, h + H, v - d/2), (u + w/2, h + H, v - d/2), (u + w/2, h + H, v + d/2), (u - w/2, h + H, v + d/2)), 'roof', (0, 1, 0))

    def signh(self, wall, a, h, W, H, d, cell):
        """가로 간판(가로 4칸 × 세로 4줄, 그림 오른쪽 절반)."""
        x, y = .5 + (cell % 2) * .25, 1 - (cell // 2 + 1) / 8
        k, e = .25, 1 / 256
        self.mapped((wall.p(a - W/2, h, d), wall.p(a + W/2, h, d), wall.p(a + W/2, h + H, d), wall.p(a - W/2, h + H, d)),
                    ((x + e, y + e), (x + k - e, y + e), (x + k - e, y + 1/8 - e), (x + e, y + 1/8 - e)), 'p_sign', (wall.nx[0], 0, wall.nx[1]))

    def signv(self, u, h, v, W, H, s, cell):
        """세로 간판(그림 왼쪽 절반, 8칸 × 2줄). s=+1 이면 +u 쪽을 본다."""
        x, y, e = (cell % 8) / 16, .5 - (cell // 8) * .5, 1 / 256
        self.mapped(((u, h, v + s * W/2), (u, h, v - s * W/2), (u, h + H, v - s * W/2), (u, h + H, v + s * W/2)),
                    ((x + e, y + e), (x + 1/16 - e, y + e), (x + 1/16 - e, y + .5 - e), (x + e, y + .5 - e)), 'p_sign', (s, 0, 0))


kit.C.clear()
kit.C.update(COLORS)
kit.SLOTS, kit.Model, kit.MODELS = SLOTS, City, MODELS
kit.OUT = os.path.join(HERE, '../../art/ag07/lumen-city-models.glb')
kit.AO_DISTANCE, kit.AO_FLOOR, kit.AO_SAMPLES = 3.0, .55, 64
_export = bpy.ops.export_scene.gltf


def pack(path):
    """파일을 줄인다: 좌표 2mm 이상 정수, 법선 8비트, 색 16비트. three.js 가 바로 읽는 KHR_mesh_quantization."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    size = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    width = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)

    def read(i):
        a, w = j['accessors'][i], width[j['accessors'][i]['type']]
        v = j['bufferViews'][a['bufferView']]
        return np.frombuffer(blob, size[a['componentType']], a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)
    out, views, accs = bytearray(), [], []

    def put(data, kind, comp, target, normalized=False, stride=None, bounds=False):
        out.extend(b'\0' * (-len(out) % 4))
        views.append(dict(buffer=0, byteOffset=len(out), byteLength=data.nbytes, target=target, **(dict(byteStride=stride) if stride else {})))
        out.extend(data.tobytes())
        a = dict(bufferView=len(views) - 1, componentType=comp, count=len(data), type=kind)
        if normalized:
            a['normalized'] = True
        if bounds:
            a['min'], a['max'] = ([int(x) for x in f(data[:, :3], axis=0)] for f in (np.min, np.max))
        accs.append(a)
        return len(accs) - 1
    pad = lambda a, t: np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1).astype(t)
    for node in j['nodes']:
        if 'mesh' not in node:
            continue
        prims = j['meshes'][node['mesh']]['primitives']
        q = max(.002, max(float(np.abs(read(p['attributes']['POSITION'])).max()) for p in prims) / 32000)
        node['scale'] = [q] * 3
        for p in prims:
            at, name = p['attributes'], j['materials'][p['material']]['name']
            new = dict(POSITION=put(pad(np.round(read(at['POSITION']) / q), '<i2'), 'VEC3', 5122, 34962, stride=8, bounds=True),
                       NORMAL=put(pad(np.round(read(at['NORMAL']) * 127), 'i1'), 'VEC3', 5120, 34962, True, 4),
                       COLOR_0=put(pad(read(at['COLOR_0'])[:, :3], '<u2'), 'VEC3', 5123, 34962, True, 8))
            if name in PATTERNED:                              # glTF 의 v 는 아래로 자란다 → 위로 자라게 되돌린다
                uv = read(at['TEXCOORD_0']) * (1, -1) + (0, 1)
                new['TEXCOORD_0'] = put(np.round(np.clip(uv, -127, 127) * 256).astype('<i2'), 'VEC2', 5122, 34962)
            p['attributes'], p['indices'] = new, put(read(p['indices']).astype('<u2'), 'SCALAR', 5123, 34963)
    j.update(accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(out))])
    j['extensionsUsed'] = j['extensionsRequired'] = ['KHR_mesh_quantization']
    head = json.dumps(j, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    out += b'\0' * (-len(out) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(head) + len(out), len(head), b'JSON') + head + struct.pack('<I4s', len(out), b'BIN\0') + out)
    print('줄인 뒤', os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    class Ops:                                                 # 무늬 좌표도 함께 내보낸다
        def __getattr__(self, name):
            return getattr(bpy.ops, name)

        class export_scene:
            gltf = staticmethod(lambda **k: _export(**{**k, 'export_texcoords': True}))

    class Bpy:
        ops = Ops()

        def __getattr__(self, name):
            return getattr(bpy, name)
    kit.bpy = Bpy()
    kit.main()
    pack(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else kit.OUT))
