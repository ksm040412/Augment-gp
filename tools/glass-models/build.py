"""글라스 게이트 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더 && /밖의/폴더/bin/pip install bpy==5.3.1            # 저장소 밖에 설치
  /밖의/폴더/bin/python -B tools/glass-models/build.py [출력.glb] [모델 이름 …]

그리는 도구·음영 굽기는 tools/aero-models/build.py, 파일 줄이기는 tools/copper-models/build.py 를 함께 쓴다(둘 다 고치지 않는다).
모양은 glass_models.py 의 숫자로 직접 만든다(외부 모델·사진·상표 없음).
좌표 (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. '-far' 는 먼 구역용 단순 모델이다.
재질 이름 = 색 이름의 머리글자: a_ 꽃잎(자리마다 색을 곱함), b_ 돌, c_ 잎 덩어리, s_ 흰 철골, p_ 유리·물, g_ 잎, 그 밖은 paint.
"""
import importlib.util, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('copper_build', os.path.join(HERE, '../copper-models/build.py'))
copper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(copper)                                # kit(그리는 도구)·pack(줄이기)·bpy 를 준비한다
kit, bpy = copper.kit, copper.bpy
sys.path.insert(0, HERE)
from glass_models import MODELS, COLORS

HEAD = dict(a_=1, **copper.HEAD)


class Garden(copper.Works):
    def _paint(self, faces, color, smooth):
        super()._paint(faces, color, smooth)
        if (color[0] if isinstance(color, tuple) else color)[:2] == 'a_':
            for f in faces:
                f.material_index = 1

    def shape(self, points, faces, lo, hi=None, t=None, smooth=True, out=None):
        """점·면 목록. hi 가 있으면 t(점) 0~1 로 lo → hi 색을 잇는다. out = 이 점에서 바깥을, 'up' 이면 위를 보게 한다."""
        vs = [self.bm.verts.new(kit.V(p)) for p in points]
        made = [self.bm.faces.new([vs[i] for i in f]) for f in faces]
        for f in made:
            f.normal_update()
            if f.normal.z < 0 if out == 'up' else out is not None and (f.calc_center_median() - kit.V(out)).dot(f.normal) < 0:
                f.normal_flip()
        self._paint(made, lo, smooth)
        if hi:
            a, b = kit.linear(kit.C[lo]), kit.linear(kit.C[hi])
            for f in made:
                for l in f.loops:
                    c = l.vert.co
                    k = max(0., min(1., t((c.x, c.z, -c.y))))
                    l[self.col] = tuple(x + (y - x) * k for x, y in zip(a, b)) + (1,)
        return made


if __name__ == '__main__':
    kit.C.update(COLORS)
    kit.Model, kit.MODELS = Garden, MODELS
    kit.OUT = os.path.join(HERE, '../../art/ag07/glass-gate-models.glb')
    kit.AO_DISTANCE, kit.AO_FLOOR, kit.AO_SAMPLES = 2.6, .5, 64
    export = bpy.ops.export_scene.gltf

    class Ops:                                                 # 무늬 좌표만 더해서 내보낸다
        def __getattr__(self, name):
            return getattr(bpy.ops, name)

        class export_scene:
            gltf = staticmethod(lambda **k: export(**{**k, 'export_texcoords': True}))

    class Bpy:
        ops = Ops()

        def __getattr__(self, name):
            return getattr(bpy, name)
    kit.bpy = Bpy()
    kit.main()
    copper.pack(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else kit.OUT))
