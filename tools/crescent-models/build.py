"""크레센트 베이 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더/bvenv && /밖의/폴더/bvenv/bin/pip install bpy==5.3.1     # 저장소 밖에 설치
  /밖의/폴더/bvenv/bin/python -B tools/crescent-models/build.py [출력.glb] [모델 이름 …]

그리는 도구·음영 굽기는 tools/aero-models/build.py, 작은 GLB 쓰기와 배·사람 부품은 tools/harbor-models 를 함께 쓴다(고치지 않는다).
모양은 rocks·plants·village·seaside 의 숫자로 직접 만든다(외부 모델·텍스처·상표 없음). '-far' 는 먼 구역용 단순 모델이다.
"""
import contextlib, importlib.util, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '../harbor-models'), os.path.join(HERE, '../aero-models')]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, path))
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


kit = load('build', '../aero-models/build.py')                 # 하버 도구가 import build 로 찾는 이름
harbor = load('harbor_build', '../harbor-models/build.py')
from rocks import ROCKS
from plants import PLANTS
from village import VILLAGE
from seaside import SEASIDE
import bpy

kit.C.update(rk1=0xc6c7c7, rk2=0xaeb0b4, rk3=0x979aa0, rk4=0x7e8187, wet=0x63676a, gr1=0x86b43c, gr2=0x6c9d36, gr3=0x56862f, straw=0xc2b45c,
             hill1=0x7da651, hill2=0x6b9850, hill3=0x57854a, sand=0xecd9a6, sandw=0xc9b481, pine1=0x5f9a3f, pine2=0x3f7a38, pine3=0x2c5f33, pine4=0x234a2b, bark=0x8a6448,
             lime=0xf6f3ea, cream=0xe6dcc4, ochre=0xefd9a4, tile=0xdd7440, tile2=0xc96335, tile3=0xa9583a, sea=0x2f86a0, sky=0x5fa9d0, olive=0x6f8f5c, wood=0x8a5a3c, brass=0xc79a3e,
             pane=0x34566a, panel=0x8fbccb, pink=0xe2578f, violet=0x9a5fc0, red=0xd23c33, yellow=0xf2c23c, plank=0xb98d5e, plank2=0xa07a50, pile=0x75593f,
             fort1=0xcfc6b2, fort2=0xb7ad99, fort3=0x968d7c, gull=0xb9c0c6, sail=0xfbfaf4, lamp=0xffefb4, steel=0x8b9aa2, dark=0x2b3a42)


class Model(kit.Model):
    def reach(self, metres):
        """이 모델의 그늘 거리: 큰 바위는 길게, 작은 물건은 짧게."""
        bpy.context.scene.world.light_settings.distance = metres

    @contextlib.contextmanager
    def moved(self, u, h, v, turn=0.):
        """안에서 그린 것을 돌리고 옮긴다."""
        n = len(self.bm.verts)
        yield
        self.bm.verts.ensure_lookup_table()
        c, s = math.cos(turn), math.sin(turn)
        for p in self.bm.verts[n:]:
            x, z, y = p.co.x, -p.co.y, p.co.z
            p.co = kit.V((u + x * c + z * s, h + y, v - x * s + z * c))


def fresh(make):
    def f(m):
        m.reach(3.5)
        make(m)
    return f


kit.Model = Model
harbor.catalog.MODELS = {n: fresh(f) for n, f in {**ROCKS, **PLANTS, **VILLAGE, **SEASIDE}.items()}
harbor.OUT = os.path.join(HERE, '../../art/ag07/crescent-bay-models.glb')
kit.AO_FLOOR = .55

if __name__ == '__main__':
    harbor.main()
