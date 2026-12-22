"""Build the academy stills from repository meshes and an original Blender set.
blender -b -t 4 -P tools/academy-art/render.py -- /tmp/academy-art [garage|cards|all] [scale %]
This recipe is the editable source; it is never loaded at runtime.
"""
import bpy, sys, json, struct
from pathlib import Path
from mathutils import Vector
from math import pi, sin, cos
ROOT=Path(__file__).resolve().parents[2]
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
OUT=Path(args[0] if args else '/tmp/academy-art')
OUT.mkdir(parents=True,exist_ok=True)
MODE=args[1] if len(args)>1 else 'all'
SCALE=int(args[2]) if len(args)>2 else 100
manifest=json.loads((ROOT/'art/ag04/car-model.json').read_text())
raw=(ROOT/'art/ag04/car-geometry.bin').read_bytes()
mats={}
def col(s):
    s=s.lstrip('#'); a=[int(s[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in a)+(1,)
def mat(name,color,rough=.5,metal=0,emit=0):
    if name in mats:return mats[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes.get('Principled BSDF')
    c=col(color); b.inputs['Base Color'].default_value=c;b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    if emit:
        b.inputs['Emission Color'].default_value=c;b.inputs['Emission Strength'].default_value=emit
    mats[name]=m
    return m
def mesh(name,vs,fs,ma,smooth=False):
    m=bpy.data.meshes.new(name);m.from_pydata(vs,[],fs);m.update()
    o=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(o);m.materials.append(ma)
    if smooth:
        for p in m.polygons:p.use_smooth=True
    return o
def box(name,pos,size,ma,bevel=0):
    x,y,z=[i/2 for i in size]; v=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    o=mesh(name,v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],ma);o.location=pos
    if bevel:
        mod=o.modifiers.new('Factory edge','BEVEL');mod.width=bevel;mod.segments=2
        mod=o.modifiers.new('Hard normals','WEIGHTED_NORMAL')
    return o
def cylinder(name,p,r,depth,m,axis=(0,0,1),steps=24,r2=None):
    hi=r if r2 is None else r2
    v=[(cos(i*2*pi/steps)*R,sin(i*2*pi/steps)*R,H) for H,R in ((-depth/2,r),(depth/2,hi)) for i in range(steps)]
    fs=[tuple(reversed(range(steps))),tuple(range(steps,2*steps))]+[(i,(i+1)%steps,(i+1)%steps+steps,i+steps) for i in range(steps)]
    o=mesh(name,v,fs,m);o.location=p;o.rotation_euler=Vector(axis).to_track_quat('Z','Y').to_euler()
    for i,t in enumerate(o.data.polygons):t.use_smooth=i>=2
    return o
def beam(n,p,q,w,m):
    a,b=Vector(p),Vector(q);o=box(n,(a+b)*.5,(w,w,(a-b).length),m);o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler();return o
def road_arrow(x,y,z,material,size=1,angle=0):
    pts=[(-.45,-.65),(.30,0),(-.45,.65),(-.12,.65),(.68,0),(-.12,-.65)]
    o=mesh('Directional chevron',[(a*size,b*size,z) for a,b in pts],[(0,1,2,3,4,5)],material);o.location=(x,y,0);o.rotation_euler.z=angle
def text3(s,p,height,m,rot=(pi/2,0,pi)):
    c=bpy.data.curves.new(s,'FONT');c.body=s;c.size=height;c.align_x='CENTER';c.space_character=1.06
    o=bpy.data.objects.new(s,c);bpy.context.collection.objects.link(o);o.location=p;o.rotation_euler=rot;c.materials.append(m);return o
def area(n,p,target,power,size,color='#FFFFFF',size_y=None):
    d=bpy.data.lights.new(n,type='AREA');o=bpy.data.objects.new(n,d);bpy.context.collection.objects.link(o);o.location=p
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler();d.energy=power;d.color=col(color)[:3];d.shape='RECTANGLE';d.size=size;d.size_y=size_y or size
def camera(p,target,lens=42,shift_x=0,shift_y=0):
    d=bpy.data.cameras.new('Still photography');o=bpy.data.objects.new('Camera',d);bpy.context.collection.objects.link(o);o.location=p
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler();d.lens=lens;d.shift_x=shift_x;d.shift_y=shift_y;bpy.context.scene.camera=o
def clean(ambient):
    global mats
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    bpy.ops.outliner.orphans_purge(do_recursive=True);mats={}
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=64 if SCALE==100 else 8;scene.cycles.use_denoising=False;scene.cycles.max_bounces=3
    scene.world.use_nodes=True;bg=scene.world.node_tree.nodes['Background'];bg.inputs[0].default_value=col('#DDE8EF');bg.inputs[1].default_value=ambient
    scene.view_settings.view_transform='AgX';scene.render.threads_mode='FIXED';scene.render.threads=4;scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False;scene.render.resolution_percentage=SCALE
def save(n,w,h):
    sc=bpy.context.scene;sc.render.resolution_x=w;sc.render.resolution_y=h;sc.render.filepath=str(OUT/(n+'.png'));bpy.ops.render.render(write_still=True)
def car(p=(0,0,0),angle=0,team=0):
    root=bpy.data.objects.new('Official AG07 car',None);bpy.context.collection.objects.link(root);root.location=p;root.rotation_euler.z=angle
    palette=manifest['teams'][team]; groups={g['name']:g['parts'] for g in manifest['parts']}
    def build(group,piv):
        for part in groups[group]:
            role=part['role'];alias='carbon' if role=='halo' else 'mirror' if role.startswith('mirror-') else role
            he,rough,metal,*_=manifest['materials'][alias];color=palette.get(alias,he)
            m=mat(str(team)+role,color,rough,metal)
            k=part['offset'];records=list(struct.iter_unpack('<6f',raw[k:k+part['vertices']*24]))
            vs=[(x,-z,y) for x,y,z,*_ in records];k=part['indexOffset'];fs=list(struct.iter_unpack('<III',raw[k:k+part['indices']*4]))
            o=mesh('AG07 '+group+' '+role,vs,fs,m,True);o.parent=root;o.location=piv
            o.data.normals_split_custom_set_from_vertices([(nx,-nz,ny) for *_,nx,ny,nz in records])
    build('body',(0,0,0));build('team'+str(team),(0,0,0))
    for i,(x,y,z) in enumerate(manifest['wheelPivots']):build('front' if i<2 else 'rear',(x,-z,y))
    return root
def paint_concrete(m):
    n=m.node_tree.nodes;l=m.node_tree.links;b=n.get('Principled BSDF')
    t=n.new('ShaderNodeTexNoise');t.inputs['Scale'].default_value=1.3;t.inputs['Detail'].default_value=4
    q=n.new('ShaderNodeTexCoord');l.new(q.outputs['Object'],t.inputs['Vector'])
    ramp=n.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].color=col('#5A6064');ramp.color_ramp.elements[1].color=col('#85878A')
    l.new(t.outputs['Fac'],ramp.inputs[0]);l.new(ramp.outputs['Color'],b.inputs['Base Color'])
def garage():
    clean(.29)
    slate=mat('Graphite powder coat','#26333C',.34,.44); iron=mat('Cold rolled steel','#66727A',.33,.69); black=mat('Cast iron','#111A21',.64,.22)
    aqua=mat('Training turquoise','#13BFBC',.35,.24); white=mat('Off white','#96A2AA',.55,.06); panel=mat('Gunmetal panel','#53616C',.6,.32)
    tire=mat('Garage rubber','#24292D',.76); lamp=mat('Fluorescent glass','#F4FBFF',.32,0,5);warm=mat('Safety line','#C0A954',.78)
    floor=mat('Sealed concrete floor','#75787B',.36,.05);paint_concrete(floor)
    box('Concrete',(0,0,-.12),(35,32,.24),floor)
    for i in range(-10,12,3):
        box('Slab gap',(i,0,.002),(.013,30,.003),panel)
        box('Slab gap',(0,i,.003),(30,.013,.003),panel)
    for y in (-1.52,1.52):
        for x in (-2.3,2.3):box('Bay corner',(x,y,.004),(.63,.043,.005),warm)
    for x in (-2.6,2.6):
        for y in (-1.3,1.3):box('Bay return',(x,y,.004),(.044,.43,.005),warm)
    # Modular workshop walls; a horizontal marque unifies both elevations.
    box('Workshop north wall',(0,-4.4,2.0),(29,.27,4.2),white)
    box('Workshop return',(-6.1,0,2.0),(.25,21,4.2),panel)
    for z,h,m in ((.57,1.14,slate),(1.17,.12,aqua),(3.75,.16,iron)):
        box('Wall dado band',(0,-4.23,z),(28,.065,h),m)
    for x in range(-6,14,3):
        box('Wall upright',(x,-4.12,2.04),(.11,.21,4.08),iron)
        box('Steel foot',(x,-4.08,.08),(.24,.30,.16),black)
    box('Ceiling deck',(0,0,4.3),(29,24,.19),slate)
    for x in range(-6,13,3):
        box('Truss bottom',(x,0,3.54),(.09,18,.11),black);box('Truss top',(x,0,4.1),(.12,18,.14),iron)
        for j in range(-5,8):
            beam('Truss diagonal',(x,j,3.58 if j%2 else 4.1),(x,j+1,4.1 if j%2 else 3.58),.046,iron)
    for y in (-3,0,3):
        box('Cable carrier',(0,y,3.91),(21,.058,.05),iron)
        for x in (-4,1.65,7.3):
            box('Light housing',(x,y,3.58),(2.9,.24,.14),black,.026)
            box('Linear diffuser',(x,y,3.49),(2.82,.20,.035),lamp,.012)
    # Suspended workbay lights and an exposed triangulated header along the back wall.
    for x in (-3.6,.2,4.0):
        box('Workshop light well',(x,-3.08,2.91),(2.84,.23,.11),black,.014)
        box('Bench light strip',(x,-3.08,2.845),(2.70,.16,.027),lamp,.008)
        for xx in (x-1.12,x+1.12):beam('Light suspension',(xx,-3.08,2.98),(xx,-3.08,3.69),.018,iron)
    for z in (3.24,3.60):box('Lattice chord',(1,-3.52,z),(13,.10,.10),black)
    for i in range(-6,8):beam('Lattice diagonal',(i,-3.52,3.28 if i%2 else 3.57),(i+1,-3.52,3.57 if i%2 else 3.28),.052,iron)
    # Shutter return (left-facing surface), slat highlights, side tracks.
    box('Raised shutter cassette',(-5.92,-.3,3.24),(.25,4,.36),iron,.07)
    for i in range(28):
        z=i*.113+.06;box('Shutter slat',(-5.92,-.3,z),(.055,3.82,.11),panel)
        box('Slat lip',(-5.878,-.3,z-.048),(.025,3.79,.014),iron)
    for y in (-2.27,1.67):box('Shutter track',(-5.84,y,1.56),(.13,.10,3.12),black)
    # Mechanic's chests with drawers, handles and braked casters.
    for x in (-4.42,1.2,5.28):
        for dx in (-.64,.64):
            for dy in (-.22,.22):cylinder('Castor',(x+dx,-3.61+dy,.10),.09,.07,tire,axis=(0,1,0),steps=12)
        box('Mechanic chest',(x,-3.63,.65),(1.62,.67,1.0),slate,.035)
        for j in range(6):
            z=.28+j*.148;box('Drawer',(x,-3.278,z),(1.48,.034,.119),panel,.012)
            box('Drawer pull',(x,-3.247,z+.04),(1.32,.045,.025),iron)
        box('Worktop',(x,-3.63,1.19),(1.73,.77,.10),black,.022)
        for j in range(3):box('Tool cases',(x-.42+j*.21,-3.58,1.28),(.17,.22,.09),aqua if j==0 else iron,.02)
    # Shelves with slicks and sidewall rings. Rubber cylinders have through holes.
    def slick(x,y,z):
        sides=40;vs=[]
        for h,r in ((0,.26),(0,.39),(.032,.425),(.24,.425),(.274,.39),(.274,.26)):
            vs.extend((x+r*cos(2*pi*i/sides),y+r*sin(2*pi*i/sides),z+h) for i in range(sides))
        fs=[(j*sides+i,j*sides+(i+1)%sides,((j+1)%6)*sides+(i+1)%sides,((j+1)%6)*sides+i) for j in range(6) for i in range(sides)]
        mesh('Stored racing slick',vs,fs,tire,True)
    for x in (-2.71,-.46):
        for y in (-3.95,-3.03):box('Tire rack leg',(x,y,1.09),(.06,.06,2.16),iron)
    for z in (.17,1.13,2.1):box('Rack shelf',(-1.58,-3.5,z),(2.33,.99,.05),slate)
    for x in (-2.14,-1.12):
        for s in (.204,1.164):
            for i in range(3):slick(x,-3.46,s+i*.283)
    for x in (3.14,3.45):
        cylinder('Workshop air bottle',(x,-3.32,.58),.124,1.03,aqua)
        cylinder('Cylinder cap',(x,-3.32,1.12),.058,.12,iron)
    for z in (1.59,1.65):beam('Workshop conduit',(-5.7,-4.0,z),(5.4,-4.0,z),.023,iron)
    box('Electric breaker',(3.95,-4.03,1.68),(.4,.13,.57),panel,.03)
    # Slightly stencilled brand rather than a logo pasted into menu art.
    text3('AUGMENT GP   /   ENGINEERING',(2.65,-4.040,2.42),.19,slate)
    text3('01',(-3.7,-4.04,1.8),.49,slate)
    # Leave room between the hero car and workshop equipment. The set extends
    # beyond both picture edges; the camera is not an in-game camera.
    for item in bpy.context.scene.objects:
        if item.name.startswith(('Workshop','Worktop','Wall','Electric','Mechanic','Castor','Drawer','Tool case','Tire rack','Rack shelf','Stored racing','Ceiling','Truss','Lattice','Shutter','Raised shutter','Cable carrier','Light ','Linear diffuser','Bench light','Cylinder cap','01','AUGMENT','Steel foot')):
            item.location.x-=2.45;item.location.y-=2.45
        if item.name.startswith(('Workshop light','Light suspension','Bench light','Lattice')):
            item.location.z-=.23
    # The workbench has its own lower service canopy. The short lens sees the
    # underside and its linear diffusers, even when the hero is high in the layout.
    box('Service canopy',(0,-5.4,2.78),(19,2.1,.08),slate)
    for x in (-6.0,-2.9,.2,3.3):
        for y in (-6.28,-4.48):box('Canopy chord',(x,y,2.58),(3.12,.063,.065),black)
        for i in range(5):
            xx=x-1.51+i*.63
            beam('Small web',(xx,-4.5,2.61 if i%2 else 2.74),(xx+.63,-4.5,2.74 if i%2 else 2.61),.035,iron)
        box('Service task light',(x,-4.70,2.51),(2.48,.14,.058),black)
        box('Porcelain diffuser',(x,-4.70,2.472),(2.38,.132,.021),lamp)
    car()
    area('Ceiling key',(2.7,1.3,3.16),(0,0,.4),390,4,'#F2F7FC',2)
    area('Window',(-1.4,4.75,2.7),(0,0,.6),240,3.8,'#D8E8EE',2.6)
    area('Work lights',(-2.3,-1.8,3.18),(-1,-3.1,.6),210,3.7,'#EAF6FF',1.2)
    area('Body rim',(-4,-1.0,2.55),(0,0,.55),190,2.8,'#FFFFFF',1.3)
    area('Wall bounce',(4,-1.85,2.87),(1,-4.1,1.4),130,3.5)
    camera((6.35,5.1,1.47),(.05,0,.60),35,-.155,-.021)
    save('garage',1600,680)
if MODE in ('garage','all'): garage()

def road_scene():
    clean(.83);bpy.context.scene.cycles.samples=20 if SCALE==100 else 5
    m={k:mat(k,c,r) for k,c,r in [
       ('road','#464C53',.88),('green','#699658',.90),('white','#E6EAE7',.6),('red','#C74037',.57),
       ('steel','#879199',.41),('dark','#202B32',.55),('teal','#19DBD0',.42),('orange','#F38C3F',.65),('gold','#DBC365',.5)]}
    box('Training turf',(0,0,-.20),(130,110,.28),m['green'])
    area('Large daylight',(3,-4,14),(0,0,0),1300,7,'#FFF0D7',7);area('Skybox fill',(-5,2,9),(-1,0,0),420,8,'#CBE9FF')
    return m
def straight(m):
    box('Driving surface',(0,0,-.045),(100,8.4,.09),m['road'])
    for sg in (-1,1):
        box('Edge stripe',(0,sg*4.08,.004),(100,.08,.008),m['white'])
        for i in range(-24,24):
            box('Kerb',(i,sg*4.47,.007),(.996,.45,.10),m['red' if i%2 else 'white'])
        for z in (.48,.65,.82):box('Triple guardrail',(0,sg*5.6,z),(95,.08,.10),m['steel'])
        for x in range(-27,28,2):box('Rail post',(x,sg*5.70,.42),(.080,.085,.84),m['dark'])
def stripe(m,x,width=8):
    ny=20;d=width/ny
    for i in range(2):
        for j in range(ny):box('Chequer',(x+(i-.5)*d,(j+.5)*d-width/2,.014),(d*.998,d*.998,.016),m['white' if (i+j)%2 else 'dark'])
def grid(m):
    for i in range(-7,4):
        x=i*2.75;y=(-.96 if i%2 else 1.25)
        box('Grid front',(x+.8,y,.006),(.08,1.4,.010),m['white'])
        for side in (-1,1):box('Grid side',(x+.55,y+side*.67,.006),(.48,.07,.010),m['white'])
def flag(x,y,m,blue=True):
    # Two-sided, wavy cloth (not a flat painted icon).
    mast=mat('Flagstaff','#D8DCE2',.36,.59)
    cylinder('Flag post',(x,y,1.40),.034,2.8,mast)
    n=12; h=6;vs=[];fs=[]
    for j in range(h+1):
        for i in range(n+1):
            u=i/n;v=j/h;vs.append((x-u*1.42,y+.17*sin(8*u+1.0*v)*u,2.76-.80*v-.18*u+.08*sin(6*u)*u))
    M=mat('Lap flag blue','#1377E9',.68) if blue else m['white']
    for j in range(h):
        for i in range(n):
            a=j*(n+1)+i;fs.append((a,a+1,a+n+2,a+n+1))
    o=mesh('Marshals flag',vs,fs,M,True)
    if not blue:
        o.data.materials.append(m['dark'])
        for k,p in enumerate(o.data.polygons):p.material_index=((k%n)//2+(k//n)//2)%2
def gantry(m,x,lights):
    for y in (-4.8,4.8):
        box('Steel standard',(x,y,1.58),(.16,.22,3.16),m['steel'])
        box('Foot plate',(x,y,.10),(.37,.42,.20),m['dark'])
    box('Top rail',(x,0,3.14),(.18,9.75,.14),m['dark'])
    box('Lower rail',(x,0,2.78),(.13,9.75,.10),m['steel'])
    for j in range(-6,6):beam('Web truss',(x,j*.80,2.81 if j%2 else 3.11),(x,(j+1)*.80,3.11 if j%2 else 2.81),.055,m['steel'])
    if lights:
        lens=mat('Lights out countdown','#FD222C',.28,.08,3)
        for i in range(5):
            y=(i-2)*.50;box('Light block',(x-.16,y,2.47),(.28,.46,.74),m['dark'],.065)
            for z in (2.33,2.60):
                cylinder('Black lens collar',(x-.32,y,z),.115,.07,m['dark'],(-1,0,0))
                cylinder('Start light',(x-.364,y,z),.084,.022,lens,(-1,0,0))
    else:
        box('White finish beam',(x,0,2.95),(.23,6.6,.49),m['white'])
        for i in range(22):
            for j in range(2):
                if (i+j)%2:box('Finish checker',(x-.120,(i-10.5)*.30,2.95+(j-.5)*.235),(.012,.297,.232),m['dark'])
def curved(m):
    R=10; ang=[-.25*pi+i*(1.35*pi)/100 for i in range(101)]
    def band(ro,ri,z,base,altern=None):
        vs=[(r*cos(t),r*sin(t),z) for t in ang for r in (ro,ri)]
        fs=[(2*i,2*i+2,2*i+3,2*i+1) for i in range(len(ang)-1)]
        o=mesh('Corner ribbon',vs,fs,base)
        if altern:
            o.data.materials.append(altern)
            for i,poly in enumerate(o.data.polygons):poly.material_index=(i//2)%2
    band(R+3.1,R-3.1,.01,m['road']);band(R+3.55,R+3.1,.025,m['red'],m['white']);band(R-3.1,R-3.55,.03,m['red'],m['white'])
    for t in (.16,.39,.62,.85,1.08,1.31,1.54,1.77,2.0,2.23,2.46):
        t=t*pi/2;r=R-1.65*sin(t)**2
        road_arrow(r*cos(t),r*sin(t),.035,m['teal'],.72,t+pi/2)
    for t0,t1 in zip(ang[:-1],ang[1:]):
        r=15.3
        for z in (.33,.53):beam('Curved barrier',(r*cos(t0),r*sin(t0),z),(r*cos(t1),r*sin(t1),z),.15,m['steel'])
    for i,t in enumerate(ang[::7]):
        r=17.4+2*sin(i*66);x=r*cos(t);y=r*sin(t);cylinder('Tree trunk',(x,y,.56),.13,1.18,m['dark'],steps=8)
        cylinder('Tree canopy',(x,y,1.90),1.0,2.45,mat('Foliage','#43855B',.9),steps=7,r2=.22)
def cards():
    for idx in ([int(MODE.split('-')[1])] if MODE.startswith('lesson-') else range(1,9)):
        m=road_scene()
        if idx==3:curved(m)
        elif idx!=6:straight(m)
        if idx==1:
            car((-.8,.12,0))
            for i in range(4):road_arrow(2.1+i*1.7,.16,.017,m['teal'],.87)
            camera((-6.4,-5.7,6.3),(.16,0,.27),40)
        if idx==2:
            gantry(m,0,True);stripe(m,.84);grid(m)
            camera((-6.05,-1.7,3.18),(0,0,1.7),34)
        if idx==3:
            camera((5.9,19.5,14.2),(1,8.5,0),29)
        if idx==4:
            car((.78,1.05,0));car((-.81,-.95,0),-.026,1)
            flag(1.50,-3.6,m);camera((-6.35,-7.7,6.8),(.08,-.38,.28),40)
        if idx==5:
            car();camera((5.3,6.0,3.9),(0,0,.42),40,-.17)
        if idx==6:
            # Product stage for the three actual icons composited from the official SVGs.
            box('Studio floor',(0,0,-.3),(150,100,.6),m['dark'])
            for i in range(-7,8):
                o=box('Groove',(i*.65,0,.015),(.02,20,.035),m['steel']);o.rotation_euler.z=-.38
            for x in (-2,0,2):
                box('Display plinth',(x,0,.17),(1.54,1.40,.34),m['dark'],.11)
                box('Teal skirting',(x,0,.165),(1.55,1.412,.026),m['teal'],.008)
            camera((.6,-8.7,3.35),(0,0,.46),41)
        if idx==7:
            root=car()
            # Art-only service diagnosis, showing a bent left outer endplate. The source
            # mesh, game simulation and damage rendering are never modified.
            for part in root.children:
                if 'body' not in part.name and 'team0' not in part.name: continue
                for v in part.data.vertices:
                    x,y,z=v.co
                    if x>1.86 and y>.76 and z<.46:
                        a=min(1,(y-.76)/.18); v.co.z-=.13*a;v.co.y+=.07*a;v.co.x-=.05*a
            for side in (-1,1):
                beam('Inspection marker',(1.90,side*.995,.23),(2.39,side*.995,.23),.024,m['orange'])
                beam('Inspection marker',(2.39,side*.995,.23),(2.39,side*.81,.34),.024,m['orange'])
            camera((4.8,3.2,1.72),(1.38,0,.24),44,-.08)
        if idx==8:
            stripe(m,.90);grid(m);gantry(m,1.0,False);car((-1.10,.35,0))
            flag(1.25,-3.78,m,False);camera((-8.72,-5.6,4.10),(-.30,0,.97),33)
        save('lesson-%02d'%idx,500,300)
if MODE in ('cards','all') or MODE.startswith('lesson-'):cards()
