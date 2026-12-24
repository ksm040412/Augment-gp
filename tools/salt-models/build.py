"""솔트 런 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더 && /밖의/폴더/bin/pip install bpy==5.3.1            # 저장소 밖에 설치
  /밖의/폴더/bin/python -B tools/salt-models/build.py [출력.glb]

그리는 도구·음영 굽기는 tools/aero-models/build.py, 파일 줄이기는 tools/copper-models/build.py 를 함께 쓴다(두 파일은 고치지 않는다).
모양은 salt_models.py 의 숫자로 직접 만든다(외부 모델·사진·상표 없음).
좌표 (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. '-far' 는 먼 구역용 단순 모델이다.
재질 = 색 이름의 머리글자: h_ 육각 균열 소금판(파일 줄이기 도구가 아는 이름 'brick' 으로 내보냄), c_ 골함석,
s_ 강철, p_ 유리, g_ 불빛, a_ 소금, w_ 물, 그 밖은 paint. h_ 와 c_ 에는 무늬 좌표(2m 한 칸)가 들어간다.
"""
import importlib.util, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '../copper-models'), os.path.join(HERE, '../aero-models')]
spec = importlib.util.spec_from_file_location('copper_build', os.path.join(HERE, '../copper-models/build.py'))
works = importlib.util.module_from_spec(spec)
spec.loader.exec_module(works)
from salt_models import MODELS, COLORS

kit = works.kit
kit.C.update(COLORS)
kit.SLOTS = ('paint', 'salt', 'ground', 'brick', 'sheet', 'steel', 'glass', 'glow', 'water')           # ground 는 쓰지 않는다
works.HEAD.clear()
works.HEAD.update(a_=1, h_=3, c_=4, s_=5, p_=6, g_=7, w_=8)
kit.MODELS = MODELS
kit.OUT = os.path.join(HERE, '../../art/ag07/salt-run-models.glb')
kit.AO_DISTANCE, kit.AO_FLOOR, kit.AO_SAMPLES = 4.0, .5, 96

if __name__ == '__main__':
    class Ops:                                                 # 골함석 무늬 좌표를 더해서 내보낸다
        def __getattr__(self, name):
            return getattr(works.bpy.ops, name)
        class export_scene:
            gltf = staticmethod(lambda **k: works._export(**{**k, 'export_texcoords': True}))

    class Bpy:
        ops = Ops()
        def __getattr__(self, name):
            return getattr(works.bpy, name)
    kit.bpy = Bpy()
    kit.main()
    works.pack(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else kit.OUT))
