"""모델 이름 → 만드는 함수. '이름-far' 가 있으면 먼 구역에서 그 모델로 바뀐다."""
from marina import MARINA
from port import PORT, gantry
from coast import COAST
from town import TOWN

MODELS = {**MARINA, **PORT, **COAST, **TOWN,
          'gantry-start': lambda m: gantry(m, 19.5, 8., 3.44, 25.2), 'gantry-ring': lambda m: gantry(m, 19.5, 6.9, 2.25, 20.)}
