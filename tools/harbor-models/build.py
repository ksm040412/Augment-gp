"""하버 링 배경 모델 제작 (개발용, 게임에는 포함되지 않음).

  python3.13 -m venv /밖의/폴더/bvenv && /밖의/폴더/bvenv/bin/pip install bpy==5.3.1     # 저장소 밖에 설치
  /밖의/폴더/bvenv/bin/python -B tools/harbor-models/build.py [출력.glb] [모델 이름 …]

그리는 도구와 음영 굽기는 에어로 필드의 tools/aero-models/build.py 를 함께 쓴다.
모양은 이 폴더의 숫자로 직접 만든다(외부 모델·텍스처·상표 없음). '-far' 는 먼 구역용 단순 모델이다.
파일은 정점마다 위치(16비트 정수 × 모델별 배율)·법선(8비트)·색(8비트)만 담는 작은 GLB 로 직접 쓴다.
"""
import json, os, struct, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, '../aero-models'), HERE]
import build as kit
from parts import COLORS
import catalog

kit.C.update(COLORS)
OUT = os.path.join(HERE, '../../art/ag07/harbor-ring-models.glb')
kit.AO_DISTANCE, kit.AO_FLOOR, kit.AO_SAMPLES = 3.5, .52, 96


def pack(ob):
    """같은 위치·법선·색 정점을 합친 (정점, 색인). 게임 좌표 (u, h, v)."""
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loops)
    co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.empty(n, 'i4'); me.loops.foreach_get('vertex_index', vi)
    nor = np.array([c.vector for c in me.corner_normals], 'f4')
    col = np.empty(n * 4, 'f4'); me.color_attributes['Col'].data.foreach_get('color', col); col = col.reshape(-1, 4)[:, :3]
    flip = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    p = np.round(flip(co[vi]), 3)
    q = np.clip(np.round(flip(nor) * 127), -127, 127).astype('i1')
    c = np.clip(np.round(np.sqrt(np.clip(col, 0, 1)) * 255), 0, 255).astype('u1')      # 어두운 색이 뭉개지지 않게 제곱근으로 저장
    row = np.zeros(n, [('p', '<f4', 3), ('n', 'i1', 4), ('c', 'u1', 4)])
    row['p'], row['n'][:, :3], row['c'][:, :3], row['c'][:, 3] = p, q, c, 255
    uniq, inv = np.unique(row, return_inverse=True)
    tri = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', tri)
    idx = inv.reshape(-1)[tri].reshape(-1, 3)
    idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]
    return uniq, idx


def write(path, models):
    blob, views, acc, meshes, nodes = b'', [], [], [], []

    def view(data, target, stride=None):
        nonlocal blob
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target, **({'byteStride': stride} if stride else {})})
        blob += data + b'\0' * (-len(data) % 4)
        return len(views) - 1
    for name, (v, idx) in models.items():
        step = max(float(np.abs(v['p']).max()), .1) / 32767          # 가장 큰 모델도 3mm 안쪽
        small_v = np.zeros(len(v), [('p', '<i2', 4), ('n', 'i1', 4), ('c', 'u1', 4)])
        small_v['p'][:, :3], small_v['n'], small_v['c'] = np.round(v['p'] / step), v['n'], v['c']
        v = small_v
        b = view(v.tobytes(), 34962, 16)
        at = len(acc)
        lo, hi = v['p'][:, :3].min(0).tolist(), v['p'][:, :3].max(0).tolist()
        small = len(v) < 65536
        acc += [{'bufferView': b, 'componentType': 5122, 'count': len(v), 'type': 'VEC3', 'min': lo, 'max': hi},
                {'bufferView': b, 'byteOffset': 8, 'componentType': 5120, 'normalized': True, 'count': len(v), 'type': 'VEC3'},
                {'bufferView': b, 'byteOffset': 12, 'componentType': 5121, 'normalized': True, 'count': len(v), 'type': 'VEC4'},
                {'bufferView': view(idx.astype('<u2' if small else '<u4').tobytes(), 34963), 'componentType': 5123 if small else 5125, 'count': idx.size, 'type': 'SCALAR'}]
        meshes.append({'name': name, 'primitives': [{'attributes': {'POSITION': at, 'NORMAL': at + 1, 'COLOR_0': at + 2}, 'indices': at + 3}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1, 'scale': [step] * 3})
    doc = {'asset': {'version': '2.0', 'generator': 'Augment GP tools/harbor-models'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
           'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    head = json.dumps(doc, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack('<II', len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)


def main():
    import bpy, pickle, hashlib
    args = sys.argv[1:]
    out = os.path.abspath(args[0] if args else OUT)
    names = [n for n in catalog.MODELS if not args[1:] or n in args[1:]]
    part = os.environ.get('PART')                                  # 'k/n': 나눠 굽고 PART_DIR 에 조각을 남긴다
    keep = os.environ.get('PART_DIR')
    if part:
        k, n = map(int, part.split('/'))
        names = names[k::n]
    if keep and not part:                                          # 조각 모으기
        done = {}
        for name in names:
            with open(os.path.join(keep, name + '.pkl'), 'rb') as f:
                done[name] = pickle.load(f)
        write(out, done)
        return print('GLB', os.path.getsize(out), '모델', len(done), '정점', sum(len(v) for v, _ in done.values()), '삼각형', sum(len(i) for _, i in done.values()))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.samples, sc.cycles.seed = 'CPU', kit.AO_SAMPLES, 7
    sc.world = bpy.data.worlds.new('World')
    sc.world.light_settings.distance = kit.AO_DISTANCE
    mats = [bpy.data.materials.new(s) for s in kit.SLOTS]
    done = {}
    for name in names:
        m = kit.Model(name)
        catalog.MODELS[name](m)
        ob = m.finish(mats)
        done[name] = pack(ob)
        bpy.data.objects.remove(ob)
        if keep:
            with open(os.path.join(keep, name + '.pkl'), 'wb') as f:
                pickle.dump(done[name], f)
    if not part:
        write(out, done)
        print('GLB', os.path.getsize(out))


if __name__ == '__main__':
    main()
