"""리지 파크 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /tmp/blender && /tmp/blender/bin/pip install bpy==5.3.1     # 저장소 밖에 설치
  /tmp/blender/bin/python -B tools/ridge-models/build.py [출력.glb] [모델 이름 …]

그리는 도구·음영 굽기는 에어로 필드의 tools/aero-models/build.py 를 함께 쓴다.
모양은 ridge_models.py 의 숫자로 직접 만든다(외부 모델·텍스처·상표 없음).
좌표 (u 옆, h 높이, v 도로 쪽) 미터, 바닥 h=0. '-far' 는 먼 구역용 단순 모델이다.
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, '../aero-models'), HERE]
import build as kit
from ridge_models import MODELS, COLORS

kit.C.update(COLORS)
kit.MODELS = MODELS
kit.OUT = os.path.join(HERE, '../../art/ag07/ridge-park-models.glb')
kit.AO_DISTANCE = 4.0
kit.AO_FLOOR = .5

if __name__ == '__main__':
    kit.main()
