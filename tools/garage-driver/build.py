"""Rebuild the editable AG07 driver and its lightweight runtime GLB.
Blender 4.3: blender -b -t 2 -P tools/garage-driver/build.py
All authored stations in helmet-local metres (X lateral, Y up, Z forward).
The original AG07 cockpit gloves and wheel are an immutable fit reference.
No downloads or image textures. Nothing in this file runs in the game.
"""
from pathlib import Path
import bpy, bmesh, json, math, struct
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from math import pi, sin, cos, copysign
ROOT=Path(__file__).resolve().parents[2]
SRC=Path(__file__).resolve().parent
OUT=ROOT/'art'/'ag07'/'garage-driver.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
def b(p): return (p[0],-p[2],p[1])
def sgnpow(a,p): return copysign(abs(a)**p,a)
def linear(h):
    c=int(h,16)/255
    return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4
def col(hex):
    if not isinstance(hex,str): return (*hex[:3],1)
    return (*[linear(hex[i:i+2]) for i in (0,2,4)],1)
# Material groups stay separated for future paints; no customization UI/state.
mat={}
for n,r,m in [('Suit textiles',.86,.025),('Harness and chassis kit',.51,.23),('Hardware',.38,.48)]:
    a=bpy.data.materials.new(n);a.use_nodes=True;n0=a.node_tree.nodes.get('Principled BSDF');at=a.node_tree.nodes.new('ShaderNodeVertexColor');at.layer_name='Finish'
    a.node_tree.links.new(at.outputs['Color'],n0.inputs['Base Color']);n0.inputs['Roughness'].default_value=r;n0.inputs['Metallic'].default_value=m
    a.use_backface_culling=True;mat[n]=a
CLOTH,KIT,HARD=mat.keys()
WHITE='EAF1F2';PEARL='C3D2D6';GREY='879CA1';TEAL='00CCCA';TEALD='008F91';CARBON='262F37';DARK='202A34';SEAM='80999E';BLACK='141C22'
groups={}
def mesh(name,verts,faces,colors,cat,smooth=True,collection=None,vert_colors=False):
    me=bpy.data.meshes.new(name);me.from_pydata([b(v) for v in verts],[],faces);me.materials.append(mat[cat]);me.update()
    owner=collection or name.split(' · ')[0]
    if owner not in groups:
        groups[owner]=bpy.data.collections.new(owner);bpy.context.scene.collection.children.link(groups[owner])
    obj=bpy.data.objects.new(name,me);groups[owner].objects.link(obj)
    # CORNER colors keep panel edges sharp without splitting the smooth suit surface.
    at=me.color_attributes.new(name='Finish',type='BYTE_COLOR',domain='CORNER');cache={}
    for f in me.polygons:
        f.use_smooth=smooth
        for j in f.loop_indices:
            shade=colors[me.loops[j].vertex_index if vert_colors else f.index] if not isinstance(colors,str) else colors
            key=tuple(shade) if not isinstance(shade,str) else shade
            if key not in cache:cache[key]=col(shade)
            at.data[j].color=cache[key]
    return obj
def loft(name,rings,color,cat,smooth=True):
    n=len(rings[0]);nr=len(rings);f=[];cs=[]
    for k in range(nr-1):
        for i in range(n):
            j=(i+1)%n;f.append((k*n+i,k*n+j,(k+1)*n+j,(k+1)*n+i))
            cs.append(color(k,i) if callable(color) else color)
    f.extend([tuple(reversed(range(n))),tuple(range(n*(nr-1),n*nr))]);cs.extend([cs[0],cs[-1]])
    return mesh(name,[p for ring in rings for p in ring],f,cs,cat,smooth)
def ribbon(name,path,width,thick,color,cat,edge=None):
    # Ribbon along YZ with bevelled lateral edges; station (x,y,z), ordered.
    p=[Vector(pt) for pt in path];rings=[]
    for i,center in enumerate(p):
        d=(p[min(i+1,len(p)-1)]-p[max(0,i-1)]).normalized()
        wr=Vector((1,0,0));wr=(wr-d*wr.dot(d)).normalized()
        n=d.cross(wr).normalized();wd=(width[i] if isinstance(width,list) else width)/2;t=thick*.5
        # Ring order chosen for outward normals relative to path.
        ring=[center+wr*u*wd+n*v*t for u,v in [(1,.45),(.90,1),(-.90,1),(-1,.45),(-1,-.45),(-.90,-1),(.90,-1),(1,-.45)]]
        rings.append(ring)
    return loft(name,rings,lambda k,i: color if i in (1,5) or not edge else edge,cat)
def tube(name,path,rads,shade,cat,n=12):
    p=[Vector(q) for q in path];rings=[];prev_dir=None
    for i,c in enumerate(p):
        d=(p[min(i+1,len(p)-1)]-p[max(0,i-1)]).normalized()
        # Parallel-transport the section. Re-selecting a reference vector each
        # ring produces a visible half-turn in the colored deltoid panels.
        if prev_dir is None:
            ref=Vector((1,0,0)) if abs(d.x)<.88 else Vector((0,1,0));a=(ref-d*ref.dot(d)).normalized()
        else:a=prev_dir.rotation_difference(d)@a
        h=d.cross(a).normalized();prev_dir=d
        w,r=rads[i] if isinstance(rads,list) else (rads,rads)
        rings.append([c+a*w*cos(j*2*pi/n)+h*r*sin(j*2*pi/n) for j in range(n)])
    return loft(name,rings,shade,cat)
# Continuous asymmetric chest sections. Progress toward the waist moves forward,
# as on a reclined carbon seat; no upright cylinder hides beneath the helmet.
body=[(-.431,.121,.146,.076,.096),(-.400,.147,.135,.091,.113),
      (-.351,.151,.106,.092,.118),(-.297,.139,.075,.089,.109),
      (-.249,.143,.057,.091,.111),(-.192,.161,.031,.105,.119),
      (-.145,.176,.012,.113,.122),(-.106,.188,-.006,.121,.119),
      (-.080,.194,-.020,.115,.109),(-.057,.184,-.032,.112,.099),
      (-.041,.160,-.036,.100,.089),(-.029,.119,-.033,.085,.074),(-.020,.071,-.023,.071,.065)]
N=32
def upper(row,a):
    y,w,cz,fr,rr=row;ca=cos(a);sa=sin(a)
    ax=abs(sa);cf=max(ca,0)
    # Forward pectoral lobes and a soft central zip channel at the sternum.
    breast=max(0,1-abs((y+.117)/.118))
    return (w*sgnpow(sa,.88),y+max(0,1-abs((y+.053)/.053))*(.005*cf-.005*ax),
            cz+(fr if ca>0 else rr)*sgnpow(ca,.80)+.013*breast*cf*sin(2*a)**2)
def bodycol(k,i):
    a=(i+.5)*2*pi/N;s=abs(sin(a));front=cos(a)
    if front<-.4:return 'B7C7C9' if s>.62 else PEARL
    if s>(.88 if k>5 else .73):return TEAL if k>7 else DARK
    if 4<=k<=6 and .62<s<.86:return TEALD
    return WHITE
loft('01 Suit · articulated chest and reclined pelvis',[[upper(row,2*pi*i/N) for i in range(N)] for row in body],bodycol,CLOTH)
# Centre front zipper, shoulder-to-flank shaping seams on the real garment surface.
for ang,shade,width in [(0,'34434B',.0045),(.62,SEAM,.0023),(-.62,SEAM,.0023),(1.97,'36535B',.003),(-1.97,'36535B',.003)]:
    pts=[]
    for k,row in enumerate(body[1:-1],1):
        a=ang*(1+(.17 if k<5 else 0));x,y,z=upper(row,a);pts.append((x+.0014*sin(a),y,z+.0014*cos(a)))
    tube('01 Suit · '+('zipper' if not ang else 'contour seam '+str(ang)),pts,width*.5,shade,CLOTH,6)
# Closed fireproof balaclava. The under-helmet collar ends inside the existing
# seal opening, rather than capping the oxygen/visor area or touching paint.
neck=[(-.086,.089,.093,-.021),(-.073,.094,.089,-.022),(-.055,.084,.081,-.018),
      (-.035,.076,.077,-.014),(-.021,.077,.076,-.013),(-.016,.073,.072,-.010),
      (-.009,.077,.074,-.009),(.009,.073,.072,-.006),(.035,.070,.068,-.006),(.049,.068,.066,-.007)]
loft('02 Safety · Nomex neck sock and rolled seal',[
    [(w*sin(a*2*pi/24),y+.005*(1-cos(a*2*pi/24)),cz+r*cos(a*2*pi/24)) for a in range(24)]
    for y,w,r,cz in neck],lambda k,i: '374149' if k in (2,5) else '202930',CLOTH)
# Seat shell + inset dark headrest joins the real head-protection furniture
# behind the driver; the two shallow wings frame (but never replace) the helmet.
for s in (-1,1):
    tag='L' if s<0 else 'R'
    pad=[(s*.110,-.402,.086),(s*.139,-.345,.002),(s*.148,-.26,-.068),
         (s*.156,-.16,-.116),(s*.153,-.081,-.149),(s*.150,-.038,-.161)]
    tube('03 Seat · contour '+tag,pad,[(.032,.031),(.032,.040),(.033,.036),(.033,.033),(.031,.032),(.025,.025)],'252E34',KIT,12)
head=[(-.128,.112,-.189,.027),(-.101,.130,-.189,.030),(-.019,.134,-.19,.031),
      (.037,.126,-.195,.027),(.053,.107,-.196,.021),(.057,.073,-.195,.018)]
loft('03 Seat · contoured occipital cushion',[[(w*sgnpow(sin(2*pi*j/24),.61),y,cz+.008+r*sgnpow(cos(2*pi*j/24),.60)) for j in range(24)] for y,w,cz,r in head],'29343D',KIT)
# Lower lap/upper thigh surfaces are tucked inside the cockpit, above its pan.
for s in (-1,1):
    tag='L' if s<0 else 'R'
    tube('01 Suit · lap '+tag,[(s*.073,-.370,.144),(s*.082,-.382,.197),(s*.087,-.375,.278),
        (s*.080,-.355,.365),(s*.072,-.345,.402),(s*.059,-.348,.424)],[(.065,.062),(.068,.053),(.065,.055),(.061,.057),(.052,.047),(.039,.033)],
        lambda k,i: TEALD if i in (1,2) else (DARK if i in (3,4,5) else PEARL),CLOTH,16)
# Shoulder-arm transition is one flowing tailored sleeve per side. Non-circular
# section changes from the wide deltoid and triceps to a compressed elbow and
# a pronated forearm aligned to the real baked AG07 glove cuff.
for s in (-1,1):
    t='L' if s<0 else 'R'
    path=[(.127,-.070,-.052),(.156,-.064,-.047),(.179,-.073,-.039),(.189,-.095,-.031),
          (.191,-.128,-.019),(.188,-.176,-.003),(.184,-.218,.011),(.182,-.248,.030),
          (.179,-.267,.056),(.178,-.272,.081),(.179,-.267,.105),(.181,-.258,.136),
          (.183,-.246,.169),(.182,-.235,.203),(.180,-.226,.236),(.178,-.222,.255),
          (.177,-.220,.271),(.175,-.218,.287),(.172,-.218,.300)]
    path=[(s*x,y,z) for x,y,z in path]
    size=[(.053,.051),(.058,.060),(.055,.057),(.052,.055),(.050,.053),(.047,.050),
        (.043,.047),(.043,.043),(.042,.041),(.041,.039),(.043,.039),(.045,.041),
        (.042,.039),(.039,.036),(.033,.033),(.032,.031),(.031,.030),(.030,.029),(.028,.027)]
    def armshade(k,i):
        j=(i if s>0 else 9-i)%18
        if k in (7,9) and j in (3,4,5,6,7):return PEARL
        if j in (16,17,0,1,2):return TEAL if k<5 or 10<=k<=14 else TEALD
        if j in (3,15):return 'D4E0DF'
        if 7<=j<=11:return DARK
        return WHITE
    tube('01 Suit · continuous articulated sleeve '+t,path,size,armshade,CLOTH,18)
    # Shoulder epaulette and a pair of tapered elbow pleats are shallow pieces
    # stitched into the fabric; no ball joints or independent cylinder caps.
    shoulder=[(s*.117,-.036,-.067),(s*.148,-.032,-.063),(s*.176,-.026,-.053),(s*.196,-.034,-.042),(s*.213,-.054,-.038)]
    tube('01 Suit · shoulder welt '+t,shoulder,.0035,'316769',CLOTH,7)
    for i in (0,1):
        cre=[(s*.173,-.225-i*.014,.065+i*.009),(s*.185,-.235-i*.010,.070+i*.012),(s*.203,-.244-i*.010,.064+i*.012),(s*.215,-.252-i*.008,.056+i*.012)]
        tube('01 Suit · elbow dart '+t+str(i),cre,[(.001,.001),(.0021,.0021),(.0019,.0019),(.0007,.0007)],GREY,CLOTH,6)
# Surface mount the webbing onto the actual chest and deltoid fabric. The
# original plate includes both front panels and slightly overlapping sleeves;
# a centerline-only hand placement sinks the two belt edges into the shoulder.
def surface_of(names):
    return [BVHTree.FromPolygons([Vector((v.co.x,v.co.z,-v.co.y)) for v in o.data.vertices],
            [tuple(p.vertices) for p in o.data.polygons]) for o in bpy.context.scene.objects if o.name.startswith(names)]
cloth_surface=surface_of(('01 Suit · continuous','01 Suit · articulated','01 Suit · lap'))
def outside(p,d,targets,extra=.001):
    d=Vector(d).normalized();p=Vector(p);start=p+d*.15
    hits=[tree.ray_cast(start,-d,.32) for tree in targets]
    hits=[(dist,point) for point,n,index,dist in hits if point is not None]
    return (min(hits,key=lambda h:h[0])[1] if hits else p)+extra*d
def adhered(name,path,slopes,width,profile,finish,targets,height,mat):
    vs=[];faces=[];sh=[];centers=[]
    for i,(center,sl) in enumerate(zip(path,slopes)):
        normal=Vector((0,*sl)).normalized();w=width[i] if isinstance(width,list) else width
        row=[]
        for t,offset in profile:
            p=outside(Vector(center)+Vector((t*w*.5,0,0)),normal,targets,height+offset)
            vs.append(p);row.append(p)
        centers.append(row[len(row)//2])
    n=len(profile)
    for i in range(len(path)-1):
        for j in range(n-1):
            a=i*n+j;face=[a,a+1,a+n+1,a+n]
            if (vs[a+1]-vs[a]).cross(vs[a+n]-vs[a]).dot(Vector((0,*slopes[i])))<0:face.reverse()
            faces.append(face);sh.append(finish[j])
    mesh(name,vs,faces,sh,mat)
    return centers
# Actual small team mark from art/ag07/ui/championship-mark.svg on the
# sternum patch. Polygon embroidery is cheaper than a label texture.
logo=[([(2,43),(25,3),(47,43),(36,43),(25,23),(13,43)],'EDF7F8'),
      ([(36,19),(63,19),(48,43),(39,43),(49,27),(39,27)],'EEFBFA'),
      ([(36,3),(67,3),(62,11),(42,11),(37,19),(32,11)],TEAL),
      ([(24,35),(31,35),(35,43),(19,43)],'00AEB6')]
def patch_coord(u,v,offset):
    return outside((.039+(u-34)*.00043,-.114+(23-v)*.00043,.12),(0,.22,1),cloth_surface,offset)
for k,(poly,tone) in enumerate([([(-4,45),(-4,4),(1,-3),(71,-3),(71,41),(64,48),(1,48)],'243943'),*logo]):
    vs=[patch_coord(u,v,.002+[.000,.0015,.0017,.0019,.0021][k]) for u,v in poly]
    f=list(range(len(poly)))
    if (vs[1]-vs[0]).cross(vs[2]-vs[1]).z<0:f.reverse()
    mesh('01 Suit · AG works embroidery '+str(k),vs,[f],tone,CLOTH,False)
# The rigid U-shaped HANS head and neck restraint has a short raised rear
# carbon collar and two broad shoulder blades, with independently sewn belts.
for s in (-1,1):
    t='L' if s<0 else 'R'
    blade=[(s*.095,-.185,.132),(s*.106,-.124,.108),(s*.114,-.083,.075),
           (s*.119,-.051,.029),(s*.120,-.037,-.010),(s*.116,-.036,-.051),
           (s*.110,-.049,-.087),(s*.097,-.059,-.128),(s*.074,-.051,-.160)]
    slopes=[(.32,1),(.47,1),(.63,1),(.90,.69),(1,.1),(1,-.24),(.84,-.67),(.62,-.83),(.48,-1)]
    blade_name='02 Safety · moulded HANS shoulder blade '+t
    adhered(blade_name,blade,slopes,[.046,.051,.053,.056,.057,.056,.054,.051,.041],
        [(-1,0),(-.93,.003),(-.75,.004),(0,.005),(.75,.004),(.93,.003),(1,0)],
        ['151F25','53626B','323C43','323C43','53626B','151F25'],cloth_surface,.003,KIT)
    harness=[(s*.048,-.357,.231),(s*.057,-.314,.209),(s*.071,-.267,.175),
             (s*.084,-.224,.151),(s*.094,-.180,.143),(s*.104,-.123,.121),
             (s*.112,-.078,.085),(s*.116,-.045,.040),(s*.116,-.028,-.008),
             (s*.114,-.027,-.052),(s*.105,-.044,-.095),(s*.094,-.053,-.132),
             (s*.077,-.075,-.175),(s*.075,-.114,-.190)]
    hsl=[(.16,1),(.28,1),(.35,1),(.39,1),(.43,1),(.47,1),(.65,1),(.90,.74),
         (1,.10),(1,-.24),(.84,-.67),(.62,-.83),(.50,-1),(.35,-1)]
    anchors=adhered('04 Belts · shoulder webbing '+t,harness,hsl,.032,
        [(-1,0),(-.92,.001),(-.84,.0014),(-.78,.0015),(0,.0019),(.78,.0015),(.84,.0014),(.92,.001),(1,0)],
        ['142832','243842','7F9EA2','30434B','30434B','7F9EA2','243842','142832'],
        cloth_surface+surface_of(blade_name),.0031,CLOTH)
    # A black textile tail and a satin finish rectangular three-bar adjuster
    # tangent to the chest; the openings expose the actual belt underneath.
    c=anchors[4].lerp(anchors[5],.19);U=Vector((1,0,0));V=Vector((0,.88,-.47));F=Vector((0,.47,.88))
    def adjust(u,v):return c+u*U+v*V+.004*F
    profile=[(-.019,-.014),(.019,-.014),(.019,.014),(-.019,.014),(-.019,-.014)]
    for j in range(4):
        tube('04 Belts · buckle '+t+str(j),[adjust(*profile[j]),adjust(*profile[j+1])],.002,'899FA6',HARD,7)
    tube('04 Belts · adjuster bar '+t,[adjust(-.019,0),adjust(.019,0)],.0026,'A8BCC0',HARD,8)
    lap=[(s*.011,-.364,.236),(s*.057,-.366,.227),(s*.096,-.366,.204),(s*.136,-.377,.153),(s*.149,-.390,.086)]
    ribbon('04 Belts · lap webbing '+t,lap,.027,.005,'334852',CLOTH)
# Back collar is a single sculpted horseshoe in plan, low in front and
# rolling up at the rear, with bevel and a thin graphite edge.
path=[(-.097,-.054,-.117),(-.098,-.041,-.150),(-.089,-.027,-.173),(-.068,-.014,-.185),
      (-.034,-.007,-.190),(0,-.005,-.191),(.034,-.007,-.190),(.068,-.014,-.185),
      (.089,-.027,-.173),(.098,-.041,-.150),(.097,-.054,-.117)]
rings=[]
for i,(x,y,z) in enumerate(path):
    d=Vector(path[min(i+1,len(path)-1)])-Vector(path[max(i-1,0)])
    out=Vector((d.z,0,-d.x)).normalized();up=Vector((0,1,0));c=Vector((x,y,z))
    h=.012+.032*sin(pi*i/(len(path)-1))
    # Correct section winding determined from direction of extrusion.
    rings.append([c+out*(.009*u)+up*(h*v) for u,v in [(1,-.80),(1,.68),(.75,1),(-.62,1),(-1,.66),(-1,-.86),(-.59,-1),(.69,-1)]])
loft('02 Safety · rear HANS horseshoe',rings,lambda k,i: '44525B' if i==2 else CARBON,KIT)
# Close the lap belt in front. The cam lock is independent of the shoulder
# adjusters; hardware accents are AG team colors, not commercial logos.
tube('04 Belts · six point cam lock',[(0,-.363,.230),(0,-.363,.242)],[(.024,.024),(.022,.022)],'5C707A',HARD,14)
tube('04 Belts · release tongue',[(-.017,-.362,.246),(.013,-.352,.245)],.004,'BD493E',HARD,7)
# Original player-cockpit asset, ported from the car's +X forward coordinates
# into the helmet frame. Both hands, thumb/finger wraps and wheel share one
# transform, NOT individually placed proxies. The cockpit model was designed
# oversized for the onboard camera; scale the combined unit to its cockpit bay.
SCALE=.735
def neutral(p):
    f,h,r=p;t=math.radians(19)
    return (-r*SCALE, (.727-.885)+SCALE*(sin(t)*f+cos(t)*h),
            (.285+.025)+SCALE*(cos(t)*f-sin(t)*h))
desc=json.loads((ROOT/'art/ag07/ag07-cockpit.json').read_text())
raw=(ROOT/'art/ag07/ag07-cockpit.bin').read_bytes()
for g in desc['groups']:
    if g['part']!='wheel':continue
    name=g['material']; verts=[];colors=[]
    for row in struct.iter_unpack('<11f',raw[g['offset']:g['indexOffset']]):
        verts.append(neutral(row[:3]));colors.append(row[8:11])
    faces=list(struct.iter_unpack('<3H',raw[g['indexOffset']:g['indexOffset']+2*g['count']]))
    if name=='cloth':
        # Preserve the full hand silhouette; label left and right source
        # groups for future suit/hand editing without an axle dependency.
        for left,tag in [(True,'L'),(False,'R')]:
            fs=[q for q in faces if (sum(verts[a][0] for a in q)<0)==left]
            used=sorted(set(n for q in fs for n in q));ids={old:new for new,old in enumerate(used)}
            obj=mesh('05 Gloves · AG07 '+tag,[verts[n] for n in used],[tuple(ids[n] for n in q) for q in fs],[colors[n] for n in used],CLOTH,True,vert_colors=True)
    else:
        obj=mesh('06 Steering · AG07 '+name,verts,faces,colors,HARD if name=='solid' else KIT,True,vert_colors=True)
# Static display, not speed and not a fabricated gear. Keep the same display
# mounting direction, with an understated parked/off glass face.
sp=desc['screen'];f=sp['forward'];y=sp['up'];w=sp['width']*.5;h=sp['height']*.5
def faceat(dh,dr,dep=0):return neutral((f-.0006+dep,y+dh,dr))
mesh('06 Steering · power-off display',[faceat(-h,-w),faceat(-h,w),faceat(h,w),faceat(h,-w)],[(0,1,2,3)],'152B33',HARD,False)
# Camera/reference dimension note embedded in the editable file. The source
# has all major pieces individually selectable and is never downloaded at run time.
scene=bpy.context.scene
scene.unit_settings.system='METRIC';scene['mount']='Helmet seal at origin; +Y-up / +Z forward in GLB; 1 unit = 1 m. Helmet NOT included.'
scene['source_assets']='Gloves and steering: existing art/ag07/ag07-cockpit.bin at rest; full-face helmet remains separate.'
scene['subassemblies']='Cloth cut-lines and color regions are preserved as mesh corner colors, named physical pieces, and separate textile/carbon/metal material families.'
for ar in bpy.context.screen.areas:
    if ar.type=='VIEW_3D':
        ar.spaces.active.region_3d.view_distance=1.32;ar.spaces.active.region_3d.view_location=(0,-.06,-.14)
        ar.spaces.active.shading.color_type='VERTEX'
bpy.ops.wm.save_as_mainfile(filepath=str(SRC/'ag07-driver.blend'),compress=True)
# Offline bake only. Merge vertices on wheel surfaces before reduction to avoid
# the cockpit instrument's dense ring details dominating a small showroom rig.
for ob in list(scene.objects):
    if not ob.name.startswith(('05 Gloves','06 Steering')) or ob.name.endswith('display'):continue
    bm=bmesh.new();bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000004)
    bm.to_mesh(ob.data);bm.free()
    dec=ob.modifiers.new('Garage neutral mesh reduction','DECIMATE')
    dec.ratio=.41 if ob.name.startswith('05') else .29
    dec.use_collapse_triangulate=True; bpy.context.view_layer.objects.active=ob
    bpy.ops.object.modifier_apply(modifier=dec.name)
    ob.data.validate(verbose=False) # clear collapsed triangles before material batching
# Each physical family gives exactly one draw. The .blend preserves all parts.
for cat in mat:
    bpy.ops.object.select_all(action='DESELECT')
    obs=[o for o in scene.objects if o.type=='MESH' and o.data.materials[0]==mat[cat]]
    for ob in obs:ob.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]
    bpy.ops.object.join();ob=bpy.context.view_layer.objects.active;ob.name='Driver / '+cat
for ob in scene.objects:
    ob.data.validate(verbose=False);ob.data.update()
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',export_yup=True,export_animations=False,
    export_texcoords=False,export_tangents=False,export_normals=True,export_vertex_color='ACTIVE',export_attributes=False,
    export_cameras=False,export_lights=False,export_extras=False)
print('AG07_DRIVER_EXPORT',OUT,OUT.stat().st_size)
