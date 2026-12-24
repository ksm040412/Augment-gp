"""레드 쿼리 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더 && /밖의/폴더/bin/pip install bpy==5.3.1           # 저장소 밖에 설치
  /밖의/폴더/bin/python -B tools/red-quarry-models/build.py [출력.glb] [모델 이름 …]

모양은 rocks.py(바위)와 works.py(장비·건물·식물)의 숫자로 직접 만든다(외부 모델·사진·상표 없음).
좌표 (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. '-far' 는 먼 구역용 단순 모델이다.
재질 이름 = 색 이름의 머리글자: r_ 바위(층무늬), s_ 금속, p_ 유리, g_ 불빛, 그 밖은 paint.
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kit import aero, pack
from rocks import ROCKS, FAR, COLORS as ROCK_COLORS
from works import PAIRS, TRIM, COLORS

SLOTS = ('paint', 'accent', 'ground', 'rock', 'steel', 'glass', 'glow')          # accent·ground 는 쓰지 않는다
HEAD = dict(r_=3, s_=4, p_=5, g_=6)


class Works(aero.Model):
    def _paint(self, faces, color, smooth):
        super()._paint(faces, color, smooth)
        slot = HEAD.get((color[0] if isinstance(color, tuple) else color)[:2], 0)
        for f in faces:
            f.material_index = slot


MODELS = {}
for n, f in {**ROCKS, **PAIRS}.items():
    MODELS[n] = f
    MODELS[n + '-far'] = (lambda f: lambda m: f(m, far=True))(f)
MODELS.update(TRIM)
MODELS.update(FAR)
aero.C.update(ROCK_COLORS)
aero.C.update(COLORS)
aero.SLOTS, aero.Model, aero.MODELS = SLOTS, Works, MODELS
aero.OUT = os.path.join(HERE, '../../art/ag07/red-quarry-models.glb')
aero.AO_DISTANCE, aero.AO_FLOOR, aero.AO_SAMPLES = 3.6, .5, 64

if __name__ == '__main__':
    aero.main()
    pack(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else aero.OUT))
