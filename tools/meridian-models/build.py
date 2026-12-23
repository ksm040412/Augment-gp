"""메리디언 GP 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더 && /밖의/폴더/bin/pip install bpy==5.3.1            # 저장소 밖에 설치
  /밖의/폴더/bin/python -B tools/meridian-models/build.py [출력.glb] [모델 이름 …]

그리는 도구·음영 굽기는 tools/aero-models, 파일 줄이기는 tools/copper-models 의 build.py 를 함께 쓴다(그 파일들은 고치지 않는다).
모양은 meridian_models.py 의 숫자로 직접 만든다(외부 모델·사진·상표 없음).
좌표 (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. '-far' 는 먼 구역용 단순 모델이다.
재질 이름 = 색 이름의 머리글자: a_ 팀 색을 곱하는 칸, c_ 골판, s_ 금속, p_ 유리, g_ 불빛, 그 밖은 paint.
"""
import importlib.util, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('copper_build', os.path.join(HERE, '../copper-models/build.py'))
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
sys.path.insert(0, HERE)
import bpy
from meridian_models import MODELS, COLORS

kit = base.kit
base.HEAD['a_'] = 1
kit.C.clear()
kit.C.update(COLORS)
kit.MODELS = MODELS
kit.OUT = os.path.join(HERE, '../../art/ag07/meridian-gp-models.glb')
kit.AO_DISTANCE, kit.AO_FLOOR, kit.AO_SAMPLES = 4.0, .5, 48

if __name__ == '__main__':
    class Ops:
        def __getattr__(self, name):
            return getattr(bpy.ops, name)
        class export_scene:
            gltf = staticmethod(lambda **k: base._export(**{**k, 'export_texcoords': True}))

    class Bpy:
        ops = Ops()
        def __getattr__(self, name):
            return getattr(bpy, name)
    kit.bpy = Bpy()
    kit.main()
    base.pack(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else kit.OUT))
