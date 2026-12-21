import bpy,json,struct,sys
from pathlib import Path
a=Path(sys.argv[sys.argv.index('--')+1])
raw=(a/'car-geometry.bin').read_bytes()
manifest=json.loads((a/'car-model.json').read_text())
mat={}
totals={}
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for group in manifest['parts']:
 name=group['name']
 if name not in ('body','bodyFar','front','rear','frontNear','rearNear','frontFar','rearFar','team0','teamFar0'):continue
 totals[name]=[0,0]
 for i,x in enumerate(group['parts']):
  vs=[(f,-r,y) for f,y,r,*_ in struct.iter_unpack('<6f',raw[x['offset']:x['offset']+x['vertices']*24])]
  faces=list(struct.iter_unpack('<III',raw[x['indexOffset']:x['indexOffset']+x['indices']*4]))
  mesh=bpy.data.meshes.new(name+'-'+x['role']+'-'+str(i));mesh.from_pydata(vs,[],faces);mesh.update()
  ob=bpy.data.objects.new(mesh.name,mesh);bpy.context.collection.objects.link(ob)
  assert len(mesh.polygons)==x['indices']//3 and len(mesh.vertices)==x['vertices'] and len(mesh.uv_layers)==0
  totals[name][0]+=len(mesh.vertices);totals[name][1]+=len(mesh.polygons)
print('AG07_BLENDER_ASSET_AUDIT',json.dumps({'engine':bpy.app.version_string,'body_basis':totals,'wheelPivots':manifest['wheelPivots'],'bytes':len(raw),'explicitUVLayers':0}))
