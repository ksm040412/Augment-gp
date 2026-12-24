"""리지 파크 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더/bvenv && /밖의/폴더/bvenv/bin/pip install bpy==5.3.1     # 저장소 밖에 설치
  /밖의/폴더/bvenv/bin/python -B tools/ridge-models/build.py [출력.glb] [모델 이름 …]
  나눠 굽기: PART=0/4 PART_DIR=폴더 (0~3 을 함께) 뒤에 PART_DIR=폴더 만으로 모은다.

그리는 도구·음영 굽기는 tools/aero-models/build.py, 작은 GLB 쓰기는 tools/harbor-models, 바위 껍질은 tools/crescent-models/rocks.py 를 함께 쓴다(고치지 않는다).
모양은 이 폴더의 숫자로 직접 만든다(외부 모델·텍스처·상표 없음). '-far' 는 먼 구역용 단순 모델이다.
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
load('rocks', '../crescent-models/rocks.py')
import ridge_models as old
from canyon import CANYON
from alpine import ALPINE
import bpy

kit.C.update(old.COLORS)
kit.C.update(rk1=0xe0ded6, rk2=0xc3c4c1, rk3=0xa8adb0, rk4=0x8a939a, wet=0x6d7c84, wr1=0xc9bca6, wr2=0xaea18d, wr3=0x91867a, ms1=0x8ea660, ms2=0x728f50, ms3=0x9ba682, gr1=0x86b545, gr2=0x6a9c39, gr3=0x55842f,
             hill1=0x7da651, hill2=0x6b9850, hill3=0x57854a, st1=0xd6cdbb, st2=0xbdb3a0, st3=0x9f9686, ballast=0x7d776e, iron=0x4b555c, ironlt=0x8d979c, panel=0x9fc6d6,
             sn1=0xf8fbfd, sn2=0xd6e6f4, mr1=0xc6cacf, mr2=0xadb4bd, mr3=0x98a2ae, fo1=0x4d7f4a, fo2=0x3b6b42, fo3=0x2f5a3c,
             giant0=0x24523a, giant1=0x5b9450, bark2=0x8a6648, bark3=0x755239, moss2=0x6f8f3e, larch0=0xb87427, larch1=0xf2c24a, larch2=0xa9541f, larch3=0xeb9a37,
             bush0=0x3f6f35, bushm=0x5f9440, bush1=0x86b94c, leafd=0x487a34, leafm=0x6da63f, timber2=0xb98a52, plaster2=0xf4ecd9, foam=0xe6f6fa,
             barnred0=0x8f2c22, barnred1=0xc2432f, hay1=0xe8c65a, hay2=0xd2a840, hay3=0xf3dc8a, cowbrown=0x9a5b34, white2=0xf6f5ef, steel2=0x93a1a8, brass=0xd6a436,
             teal=0x2b9a98, orange=0xe8792c, navy=0x25405f, lime2=0x9cc64a, pink=0xe8718f, violet=0x8f63c0, blue=0x2f77b5,
             red=0xcf3a2e, cream=0xf3ead4, yellow=0xf1c13c, dark=0x2a3238, black=0x23282c)


class Model(kit.Model):
    def reach(self, metres):
        """이 모델의 그늘 거리: 큰 바위는 길게, 작은 물건은 짧게."""
        bpy.context.scene.world.light_settings.distance = metres

    @contextlib.contextmanager
    def moved(self, u, h, v, turn=0., scale=1.):
        """안에서 그린 것을 돌리고 옮긴다."""
        n = len(self.bm.verts)
        yield
        self.bm.verts.ensure_lookup_table()
        c, s = math.cos(turn) * scale, math.sin(turn) * scale
        for p in self.bm.verts[n:]:
            x, z, y = p.co.x, -p.co.y, p.co.z
            p.co = kit.V((u + x * c + z * s, h + y * scale, v - x * s + z * c))


def fresh(make):
    def f(m):
        m.reach(3.5)
        make(m)
    return f


kit.Model = Model
harbor.catalog.MODELS = {n: fresh(f) for n, f in {**ALPINE, **CANYON}.items()}
harbor.OUT = os.path.join(HERE, '../../art/ag07/ridge-park-models.glb')
kit.AO_FLOOR = .55

if __name__ == '__main__':
    harbor.main()
