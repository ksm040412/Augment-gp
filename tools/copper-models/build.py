"""코퍼 웍스 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더 && /밖의/폴더/bin/pip install bpy==5.3.1            # 저장소 밖에 설치
  /밖의/폴더/bin/python -B tools/copper-models/build.py [출력.glb] [모델 이름 …]

그리는 도구·음영 굽기는 에어로 필드의 tools/aero-models/build.py 를 함께 쓴다(그 파일은 고치지 않는다).
모양은 copper_models.py 의 숫자로 직접 만든다(외부 모델·사진·상표 없음).
좌표 (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. '-far' 는 먼 구역용 단순 모델이다.
재질 이름 = 색 이름의 머리글자: b_ 벽돌, c_ 골함석, s_ 강철, p_ 유리, g_ 불빛, 그 밖은 paint.
벽돌과 골함석에는 무늬 좌표(2m 한 칸)를 함께 넣는다.
"""
import json, os, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, '../aero-models'), HERE]
import build as kit
import bpy
import numpy as np
from mathutils import Vector
from copper_models import MODELS, COLORS

SLOTS = ('paint', 'accent', 'ground', 'brick', 'sheet', 'steel', 'glass', 'glow')      # accent·ground 는 쓰지 않는다
HEAD = dict(b_=3, c_=4, s_=5, p_=6, g_=7)
TILE = 2.0


class Works(kit.Model):
    def _paint(self, faces, color, smooth):
        super()._paint(faces, color, smooth)
        slot = HEAD.get((color[0] if isinstance(color, tuple) else color)[:2], 0)
        for f in faces:
            f.material_index = slot

    def finish(self, materials):
        uv = self.bm.loops.layers.uv.new('UV')
        up = Vector((0, 0, 1))
        for f in self.bm.faces:
            if f.material_index not in (3, 4):
                continue
            f.normal_update()
            n = f.normal
            t = up.cross(n).normalized() if abs(n.z) < .97 else Vector((1, 0, 0))
            w = n.cross(t)
            for l in f.loops:
                l[uv].uv = (l.vert.co.dot(t) / TILE, l.vert.co.dot(w) / TILE)
        return super().finish(materials)


kit.C.update(COLORS)
kit.SLOTS, kit.Model, kit.MODELS = SLOTS, Works, MODELS
kit.OUT = os.path.join(HERE, '../../art/ag07/copper-works-models.glb')
kit.AO_DISTANCE, kit.AO_FLOOR, kit.AO_SAMPLES = 4.0, .46, 96
_export = bpy.ops.export_scene.gltf


def pack(path):
    """파일을 줄인다: 좌표 1cm(또는 더 잘게) 정수, 법선 8비트, 색 16비트. three.js 가 바로 읽는 KHR_mesh_quantization."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    size = {5120: ('i1', 1), 5121: ('u1', 1), 5122: ('<i2', 2), 5123: ('<u2', 2), 5125: ('<u4', 4), 5126: ('<f4', 4)}
    width = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)

    def read(i):
        a, w = j['accessors'][i], width[j['accessors'][i]['type']]
        v = j['bufferViews'][a['bufferView']]
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(blob, size[a['componentType']][0], a['count'] * w, at).reshape(-1, w)
    out, views, accs = bytearray(), [], []

    def put(data, kind, comp, target, normalized=False, stride=None, bounds=False):
        while len(out) % 4:
            out.append(0)
        v = dict(buffer=0, byteOffset=len(out), byteLength=data.nbytes, target=target)
        if stride:
            v['byteStride'] = stride
        views.append(v)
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
        far = max(float(np.abs(read(p['attributes']['POSITION'])).max()) for p in prims)
        q = max(.002, far / 32000)
        node['scale'] = [q] * 3
        for p in prims:
            at = p['attributes']
            name = j['materials'][p['material']]['name']
            new = dict(POSITION=put(pad(np.round(read(at['POSITION']) / q), '<i2'), 'VEC3', 5122, 34962, stride=8, bounds=True),
                       NORMAL=put(pad(np.round(read(at['NORMAL']) * 127), 'i1'), 'VEC3', 5120, 34962, True, 4),
                       COLOR_0=put(pad(read(at['COLOR_0'])[:, :3], '<u2'), 'VEC3', 5123, 34962, True, 8))
            if name in ('brick', 'sheet'):                     # 무늬 좌표 2m 한 칸, 1/256 칸 단위
                new['TEXCOORD_0'] = put(np.round(np.clip(read(at['TEXCOORD_0']), -127, 127) * 256).astype('<i2'), 'VEC2', 5122, 34962)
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
    class Ops:                                                 # 무늬 좌표만 더해서 내보낸다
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
