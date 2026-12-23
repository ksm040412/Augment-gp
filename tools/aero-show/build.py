"""에어로 필드 에어쇼 비행장 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더 && /밖의/폴더/bin/pip install bpy==5.3.1            # 저장소 밖에 설치
  /밖의/폴더/bin/python -B tools/aero-show/build.py [출력.glb] [모델 이름 …]

그리는 도구·음영 굽기는 tools/aero-models/build.py, 파일 줄이기는 tools/copper-models/build.py 를 함께 쓴다(둘 다 고치지 않는다).
모양은 planes.py·field.py 의 숫자로 직접 만든다(외부 모델·사진·상표 없음). 좌표 (u 옆, h 높이, v 도로 쪽) 미터.
재질 이름 = 색 이름의 머리글자: a_ 띠 색(게임이 곱함), t_ 광택 띠 색, c_ 골함석, k_ 광택 도장, s_ 강철, p_ 유리, g_ 빛·연기, 그 밖은 paint.
"""
import importlib.util, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name, path):
    s = importlib.util.spec_from_file_location(name, os.path.join(HERE, path))
    m = sys.modules[name] = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


sys.path[:0] = [os.path.join(HERE, '../copper-models'), os.path.join(HERE, '../aero-models')]
kit = load('build', '../aero-models/build.py')                 # copper 도구가 build 라는 이름으로 찾는다
pack = load('copper_build', '../copper-models/build.py').pack   # 부르면 kit 설정을 바꾸므로 아래에서 다시 정한다
sys.path.insert(0, HERE)
import bpy
from mathutils import Vector
from show_models import MODELS, COLORS

SLOTS = ('paint', 'accent', 'ground', 'sheet', 'gloss', 'trim', 'glass', 'glow', 'steel')
HEAD = dict(a_=1, c_=3, k_=4, t_=5, p_=6, g_=7, s_=8)
OLD = dict(white='c_white', cream='cream', roof='c_roof', grey='c_wall')       # 앞선 격납고의 벽과 지붕에 골함석 무늬를 준다
SHINY = dict(white='k_white', belly='k_belly', grey='s_mid', steel='s_dark', accent='t_')
TILE = 2.0
FONT = dict(zip('ABCDEFGHIKLNOPRSTUVW0123456789', (
    '010101111101101', '110101110101110', '011100100100011', '110101101101110', '111100110100111', '111100110100100', '011100101101011', '101101111101101', '111010010010111',
    '101101110101101', '100100100100111', '111101101101101', '010101101101010', '110101110100100', '110101110101101', '011100010001110', '111010010010010', '101101101101111', '101101101101010', '101101101111101',
    '111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111')))


class Show(kit.Model):
    shiny = ribbed = False

    def _paint(self, faces, color, smooth):
        pair = color if isinstance(color, tuple) else (color, color)
        if pair[0] == 'glass':
            pair = ('p_pane', 'p_sky') if len(set(pair)) > 1 else ('p_pane',) * 2
        elif self.shiny:
            pair = tuple(SHINY.get(c, c) for c in pair)
        elif self.ribbed:
            pair = tuple(OLD.get(c, c) for c in pair)
        pair = tuple('a_' if c == 'accent' else c for c in pair)
        flat = tuple('tint' if c in ('a_', 't_') else c for c in pair)
        super()._paint(faces, flat if len(set(flat)) > 1 else flat[0], smooth)
        slot = HEAD.get(pair[0][:2], 0)
        for f in faces:
            f.material_index = slot

    def pad(self, *a, **k):
        """앞선 모델의 바닥판은 쓰지 않는다. 땅과 포장은 게임이 그린다."""

    def text(self, words, u, h, v, size, color):
        """가운데 (u, h) 부터 위로 size 높이인 네모 글자. 도로 쪽(+v)을 본다."""
        k = size / 5
        x = u - (len(words) * 4 - 1) * k / 2
        for w in words:
            for j in range(5 if w != ' ' else 0):
                row, i = FONT[w][j * 3:j * 3 + 3], 0
                while i < 3:
                    if row[i] == '0':
                        i += 1
                        continue
                    e = i
                    while e < 3 and row[e] == '1':
                        e += 1
                    y = h + (4 - j) * k
                    self.quad([(x + i * k, y, v), (x + e * k, y, v), (x + e * k, y + k, v), (x + i * k, y + k, v)], color, (0, 0, 1))
                    i = e
            x += 4 * k

    def move(self, first, u, h, v, turn):
        """first 번째부터의 점을 돌려 옮긴다."""
        self.bm.verts.ensure_lookup_table()
        c, s = math.cos(turn), math.sin(turn)
        for p in self.bm.verts[first:]:
            x, z = p.co.x, -p.co.y
            p.co.x, p.co.y, p.co.z = u + x * c + z * s, -(v - x * s + z * c), p.co.z + h
        self.bm.normal_update()

    def finish(self, materials):
        uv = self.bm.loops.layers.uv.new('UV')
        up = Vector((0, 0, 1))
        for f in self.bm.faces:
            if f.material_index != 3:
                continue
            f.normal_update()
            n = f.normal
            t = up.cross(n).normalized() if abs(n.z) < .97 else Vector((1, 0, 0))
            w = n.cross(t)
            for l in f.loops:
                l[uv].uv = (l.vert.co.dot(t) / TILE, l.vert.co.dot(w) / TILE)
        return super().finish(materials)


kit.C = dict(COLORS, tint=0xffffff, glass=COLORS['p_pane'], sky=COLORS['p_sky'])
kit.SLOTS, kit.Model, kit.MODELS = SLOTS, Show, MODELS
kit.OUT = os.path.join(HERE, '../../art/ag07/aero-field-show.glb')
kit.AO_DISTANCE, kit.AO_FLOOR, kit.AO_SAMPLES = 4.0, .48, 64
_bake, _export = kit.bake, bpy.ops.export_scene.gltf


def bake(ob):
    """하늘과 먼 산은 음영을 굽지 않는다(바닥에 닿지 않거나 아주 멀다)."""
    if ob.name.startswith(('flight', 'balloon', 'ridge', 'peak')):
        ob.data.calc_loop_triangles()
        ob.data.color_attributes.active_color = ob.data.color_attributes['Col']
        print(f'{ob.name:16s} tris {len(ob.data.loop_triangles):5d}  음영 없음', flush=True)
    else:
        _bake(ob)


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
    kit.bpy, kit.bake = Bpy(), bake
    kit.main()
    pack(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else kit.OUT))
