"""Geometry contact regression. Blender 4.3 + Node, repository data only.
    blender -b -t 2 -P tools/garage-driver/verify-fit.py
Exercises both editable source (parts and neutral grips) and actual release GLB
(decimated and batched). Does not require a browser, Blender renderer or server.
Surface contacts are numerical rig-fit checks, not human visual certification.
"""
import bpy,json,struct,subprocess
from pathlib import Path
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parents[2]
def tree(ob):
    return BVHTree.FromPolygons([ob.matrix_world@v.co for v in ob.data.vertices],
        [tuple(p.vertices) for p in ob.data.polygons])
def model():
    return {o.name:tree(o) for o in bpy.context.scene.objects if o.type=='MESH'}
def overlap(one,others):
    return sum(len(one.overlap(x)) for x in others)

source=Path(__file__).resolve().parent/'ag07-driver.blend'
bpy.ops.wm.open_mainfile(filepath=str(source))
named=model()
header=json.loads((ROOT/'art/ag04/car-model.json').read_text())
buffer=(ROOT/'art/ag04/car-geometry.bin').read_bytes()
car={}
# The stock car axis is nose +X, up +Y, right +Z. Its official seat mount
# rotates helmet-local forward +Z into +X. Use every triangle from the
# actual close-view chassis / player overlay, including the named halo.
for group in header['parts']:
    if group['name'] not in ('body','team0'):continue
    for g in group['parts']:
        vs=[(-z,-(x+.025),y-.885) for x,y,z,*_ in struct.iter_unpack('<6f',buffer[g['offset']:g['offset']+g['vertices']*24])]
        faces=list(struct.iter_unpack('<3I',buffer[g['indexOffset']:g['indexOffset']+g['indices']*4]))
        car.setdefault(g['role'],[]).append(BVHTree.FromPolygons(vs,faces,all_triangles=True))
assert 'halo' in car and 'carbon' in car
# The independently owned helmet has no external graphics dependencies to
# construct its bare BufferGeometry in Node. Use the real helmet geometry,
# not an ellipsoid or painted preview image.
js="""
import {createAG07Helmet} from './js/render/3d/ag07-helmet.js';
const helmet=createAG07Helmet({id:'helmet-original',detail:'race'});
console.log(JSON.stringify(helmet.object.children.map(o=>[o.name,[...o.geometry.attributes.position.array],[...o.geometry.index.array]])));
helmet.dispose()
"""
helm={}
for name,coords,indices in json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT)):
    helm[name]=BVHTree.FromPolygons([(coords[i],-coords[i+2],coords[i+1]) for i in range(0,len(coords),3)],
        [indices[i:i+3] for i in range(0,len(indices),3)],all_triangles=True)
def no_chassis_hit(parts):
    for n,v in parts.items():
        for role,others in car.items():
            assert not overlap(v,others),(n,role,'driver enters chassis surface')
def no_shell_hit(parts):
    for n,v in parts.items():
        for role in ('helmet-shell','helmet-film'):
            assert not v.overlap(helm[role]),(n,role,'body enters helmet shell/visor')
no_chassis_hit(named);no_shell_hit(named)
for n,v in named.items():
    if n.startswith('02 Safety · Nomex neck'):
        assert v.overlap(helm['helmet-hardware']), 'gap at rubber neck seal'
    else:
        assert not v.overlap(helm['helmet-hardware']),(n,'unexpected helmet hardware overlap')
contacts={}
for t in 'LR':
    shoulder=named['01 Suit · continuous articulated sleeve '+t]
    hands=named['05 Gloves · AG07 '+t]
    contacts[t]={'sleeve-to-chest':len(shoulder.overlap(named['01 Suit · articulated chest and reclined pelvis'])),
        'sleeve-to-cuff':len(shoulder.overlap(hands)),
        'glove-to-existing-rubber-grip':len(hands.overlap(named['06 Steering · AG07 rubber']))}
    assert min(contacts[t].values())>0,(t,'detached elbow, cuff or glove')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT/'art/ag07/garage-driver.glb'))
exported=model()
assert len(exported)==3,(list(exported),'unexpected runtime group count')
no_chassis_hit(exported);no_shell_hit(exported)
print('GARAGE_DRIVER_FIT',json.dumps({'sourceParts':len(named),'chassisRoles':sorted(car),
    'exportedMeshGroups':len(exported),'chassisSurfaceIntersections':0,'helmetShellOrVisorIntersections':0,
    'designedAttachmentSurfacePairs':contacts},ensure_ascii=False))
