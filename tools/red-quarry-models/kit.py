"""에어로 필드의 그리는 도구(tools/aero-models/build.py)와 코퍼 웍스의 파일 줄이기를 그대로 빌려 쓴다. 두 파일은 고치지 않는다."""
import importlib.util, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, '..')
sys.path.insert(1, os.path.join(TOOLS, 'aero-models'))
sys.path.insert(1, os.path.join(TOOLS, 'copper-models'))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(TOOLS, path))
    m = importlib.util.module_from_spec(spec)
    sys.modules[name] = m
    spec.loader.exec_module(m)
    return m


aero = load('build', 'aero-models/build.py')            # 코퍼 웍스 도구가 'build' 라는 이름으로 찾는다
pack = load('copper_build', 'copper-models/build.py').pack
import copper_models as copper                          # 창·관·난간·사람 같은 작은 도우미
V, linear = aero.V, aero.linear
