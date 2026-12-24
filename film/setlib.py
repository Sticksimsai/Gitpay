import bpy, bmesh, math, random
from mathutils import Matrix, Vector
FPS=24; N=96
INTER='/usr/share/fonts/opentype/inter/Inter-Bold.otf'; INTERS='/usr/share/fonts/opentype/inter/Inter-SemiBold.otf'
C=lambda h:tuple((lambda c:c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4)(int(h[i:i+2],16)/255) for i in (0,2,4))+(1,)
LOW=144
GREEN=C('22e36f')

def reset(samples=14,w=960,h=540):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles
    c.samples=samples; c.use_adaptive_sampling=True; c.adaptive_threshold=.06; c.adaptive_min_samples=6; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'
    c.max_bounces=5; c.diffuse_bounces=1; c.glossy_bounces=3; c.transmission_bounces=5; c.transparent_max_bounces=8
    c.caustics_reflective=False; c.caustics_refractive=False; c.sample_clamp_indirect=3; c.sample_clamp_direct=30; c.denoising_input_passes='RGB_ALBEDO_NORMAL'; c.denoising_prefilter='FAST'; c.denoising_quality='BALANCED'; c.light_sampling_threshold=.05; c.use_light_tree=False; c.blur_glossy=.6
    r=s.render; r.resolution_x=w; r.resolution_y=h; r.fps=FPS; r.use_motion_blur=True; r.motion_blur_shutter=.45; r.use_persistent_data=True
    s.view_settings.look='AgX - Medium High Contrast'; s.view_settings.exposure=.25
    s.frame_start=1; s.frame_end=N
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True
    bg=wd.node_tree.nodes.get('Background') or wd.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value=(.02,.035,.028,1); bg.inputs[1].default_value=.25
    return s

def mat(name,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes.get('Principled BSDF')
    for key,v in k.items(): b.inputs[key.replace('_',' ')].default_value=v
    return m,nt,b
def noise(nt,scale,detail=4,coord='Object',stretch=None):
    tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); n=nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail
    if stretch: mp.inputs['Scale'].default_value=stretch
    nt.links.new(tc.outputs[coord],mp.inputs[0]); nt.links.new(mp.outputs[0],n.inputs['Vector']); return n
def ramp(nt,src,a,b,lo=.35,hi=.65):
    m=nt.nodes.new('ShaderNodeMapRange'); m.inputs[1].default_value=lo; m.inputs[2].default_value=hi; m.inputs[3].default_value=a; m.inputs[4].default_value=b
    nt.links.new(src,m.inputs[0]); return m.outputs[0]
def bump(nt,b,src,strength,dist=.01):
    n=nt.nodes.new('ShaderNodeBump'); n.inputs['Strength'].default_value=strength; n.inputs['Distance'].default_value=dist
    nt.links.new(src,n.inputs['Height']); nt.links.new(n.outputs[0],b.inputs['Normal'])

_g={}
def gold(field=False):
    m,nt,b=mat('goldf' if field else 'gold',Base_Color=(.86,.47,.12,1) if field else (1,.66,.24,1),Metallic=1,Roughness=.4 if field else .15)
    n=noise(nt,5,3); nt.links.new(ramp(nt,n.outputs[0],*((.36,.44) if field else (.12,.2))),b.inputs['Roughness'])
    if field: f=noise(nt,130,2); bump(nt,b,f.outputs[0],.12,.006)
    return m
def slate():
    m,nt,b=mat('slate',Base_Color=(.012,.016,.015,1),Roughness=.4)
    n=noise(nt,1.3,9); nt.links.new(ramp(nt,n.outputs[0],.27,.36),b.inputs['Roughness'])
    f=noise(nt,45,6); bump(nt,b,f.outputs[0],.08,.01); return m
def emit(name,col,s):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
    e=nt.nodes.new('ShaderNodeEmission'); o=nt.nodes.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value=col; e.inputs[1].default_value=s; nt.links.new(e.outputs[0],o.inputs[0]); m.cycles.emission_sampling='NONE'; return m

def smooth(o,ang=35):
    for p in o.data.polygons: p.use_smooth=True
    o.data.set_sharp_from_angle(angle=math.radians(ang))
def link(o): bpy.context.scene.collection.objects.link(o); return o

def text_mesh(txt,size,depth,bevel,font=INTER):
    c=bpy.data.curves.new('t','FONT'); c.body=txt; c.size=size; c.extrude=depth; c.bevel_depth=bevel; c.bevel_resolution=2; c.align_x='CENTER'; c.align_y='CENTER'; c.font=bpy.data.fonts.load(font,check_existing=True)
    o=link(bpy.data.objects.new('t',c)); bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    xs=[v.co.x for v in me.vertices]; ys=[v.co.y for v in me.vertices]; me.transform(Matrix.Translation((-(min(xs)+max(xs))/2,-(min(ys)+max(ys))/2,0))); return me

H=.095 # half thickness of a coin of radius 1
def coin_mesh(segs=288,reeds=72):
    prof=[(0,.05),(.79,.05),(.815,.06),(.84,.09),(.86,H),(.955,H),(.985,.085),(1,.062)]
    prof=prof+[(r,-z) for r,z in reversed(prof)]
    bm=bmesh.new(); rings=[]
    for r,z in prof:
        if r==0: rings.append([bm.verts.new((0,0,z))]); continue
        ring=[]
        for i in range(segs):
            a=2*math.pi*i/segs; rr=r
            if r==1: rr=1-.016*(.5+.5*math.cos(reeds*a))
            ring.append(bm.verts.new((rr*math.cos(a),rr*math.sin(a),z)))
        rings.append(ring)
    for A,B in zip(rings,rings[1:]):
        for i in range(segs):
            j=(i+1)%segs
            if len(A)==1: bm.faces.new((A[0],B[i],B[j]))
            elif len(B)==1: bm.faces.new((A[i],B[0],A[j]))
            else: bm.faces.new((A[i],B[i],B[j],A[j]))
    t=text_mesh('</>',1.02,.022,.011)
    for flip in (0,1):
        q=t.copy(); q.transform(Matrix.Rotation(math.pi*flip,4,'X')@Matrix.Translation((0,.0,.062))); bm.from_mesh(q)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    me=bpy.data.meshes.new('coin'); bm.to_mesh(me); return me
def coin_factory(low=False):
    me=coin_mesh(LOW if low else 288,48 if low else 72); me.materials.append(gold()); me.materials.append(gold(True))
    for p in me.polygons:
        if abs(p.center.z)<.0515 and abs(p.normal.z)>.95 and math.hypot(p.center.x,p.center.y)<.8: p.material_index=1
    o=bpy.data.objects.new('c',me); link(o); smooth(o); bpy.data.objects.remove(o)
    def new(loc=(0,0,H),rot=(0,0,0),scale=1):
        o=bpy.data.objects.new('coin',me); link(o); o.location=loc; o.rotation_euler=rot; o.scale=(scale,)*3; return o
    return new

def box(name,size,loc,m,bev=.03,segs=4,rot=(0,0,0)):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); me=bpy.data.meshes.new(name); bm.to_mesh(me); me.transform(Matrix.Diagonal((*size,1)))
    o=link(bpy.data.objects.new(name,me)); o.location=loc; o.rotation_euler=rot; me.materials.append(m)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=segs; [setattr(p,'use_smooth',True) for p in me.polygons]; o.modifiers.new('n','WEIGHTED_NORMAL')
    return o
def slab(name,w,h,d,r,m,bev=.03):
    """rounded-corner slab lying flat, centred"""
    c=bpy.data.curves.new(name,'CURVE'); c.dimensions='2D'; c.fill_mode='BOTH'; c.extrude=d/2-bev; c.bevel_depth=bev; c.bevel_resolution=3
    pts=[]
    for cx,cy,a0 in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(13): a=math.radians(a0+i*7.5); pts.append((cx+(r-bev)*math.cos(a),cy+(r-bev)*math.sin(a),0,1))
    s=c.splines.new('POLY'); s.points.add(len(pts)-1); s.use_cyclic_u=True
    for p,q in zip(s.points,pts): p.co=q
    o=link(bpy.data.objects.new(name,c)); c.materials.append(m); return o

def area(name,loc,to,size,power,col=(1,1,1),sy=None):
    l=bpy.data.lights.new(name,'AREA'); l.energy=power; l.color=col; l.size=size
    if sy: l.shape='RECTANGLE'; l.size_y=sy
    o=link(bpy.data.objects.new(name,l)); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o

def studio(bokeh=True):
    p=box('desk',(60,60,.2),(0,0,-.1),slate(),0)
    area('soft',(1.0,7.5,7.5),(0,0,0),9,760,(.86,.95,1),3)
    area('key',(-6.5,-4.5,6),(0,0,0),3,520,(1,.84,.64))
    area('fill',(2.5,-10,4.5),(0,0,.5),7,190,(.95,.95,1),4)
    area('rim',(8,4.5,2.6),(0,0,.5),1.2,220,(.22,1,.48),5)
    m=bpy.data.materials.new('back'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); tc=nt.nodes.new('ShaderNodeTexCoord'); g=nt.nodes.new('ShaderNodeTexGradient'); g.gradient_type='SPHERICAL'; mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(.05,.12,1)
    e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(.02,.2,.09,1); mu=nt.nodes.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.inputs[1].default_value=.13; o=nt.nodes.new('ShaderNodeOutputMaterial'); L=nt.links.new
    L(tc.outputs['Object'],mp.inputs[0]); L(mp.outputs[0],g.inputs[0]); L(g.outputs[1],mu.inputs[0]); L(mu.outputs[0],e.inputs[1]); L(e.outputs[0],o.inputs[0]); m.cycles.emission_sampling='NONE'
    q=box('back',(70,30,.1),(4,29,4),m,0,rot=(math.pi/2,0,0))
    if bokeh:
        random.seed(4)
        for i in range(26):
            col=random.choice([GREEN,GREEN,(1,.72,.38,1),(.75,.9,1,1)])
            me=bpy.data.meshes.new('b'); bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=2,radius=random.uniform(.13,.3)); bm.to_mesh(me); me.materials.append(emit('b',col,random.uniform(.8,2.4)))
            o=link(bpy.data.objects.new('b',me)); o.location=(random.uniform(-17,17),random.uniform(17,26),random.uniform(.4,7.5))
    return p

def channel(x0,x1,y,keys,w=.055,base=.12,z=.004):
    """The lit line set into the desk. keys: (frame, x of the leading edge)"""
    rim,_,_=mat('rim',Base_Color=(.02,.03,.025,1),Metallic=1,Roughness=.3); box('rimr',(x1-x0,w*2.1,.012),((x0+x1)/2,y,0),rim,0)
    m=bpy.data.materials.new('line'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); N_=nt.nodes.new; L=nt.links.new
    geo=N_('ShaderNodeNewGeometry'); sp=N_('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'],sp.inputs[0])
    head=N_('ShaderNodeValue'); head.label='head'
    d=N_('ShaderNodeMath'); d.operation='SUBTRACT'; L(head.outputs[0],d.inputs[0]); L(sp.outputs[0],d.inputs[1])
    on=N_('ShaderNodeMapRange'); on.inputs[1].default_value=0; on.inputs[2].default_value=.5; on.inputs[3].default_value=base; on.inputs[4].default_value=3.2; L(d.outputs[0],on.inputs[0])
    ab=N_('ShaderNodeMath'); ab.operation='ABSOLUTE'; L(d.outputs[0],ab.inputs[0])
    hot=N_('ShaderNodeMapRange'); hot.inputs[1].default_value=0; hot.inputs[2].default_value=.55; hot.inputs[3].default_value=16; hot.inputs[4].default_value=0; L(ab.outputs[0],hot.inputs[0])
    add=N_('ShaderNodeMath'); L(on.outputs[0],add.inputs[0]); L(hot.outputs[0],add.inputs[1])
    e=N_('ShaderNodeEmission'); e.inputs[0].default_value=GREEN; L(add.outputs[0],e.inputs[1]); o=N_('ShaderNodeOutputMaterial'); L(e.outputs[0],o.inputs[0]); m.cycles.emission_sampling='FRONT'
    for f,x in keys: head.outputs[0].default_value=x; head.outputs[0].keyframe_insert('default_value',frame=f)
    return box('line',(x1-x0,w,.014),((x0+x1)/2,y,z),m,0)

def camera(keys,lens=60,f=2.0):
    """keys: (frame, position, look at, focus point)"""
    c=bpy.data.cameras.new('cam'); c.lens=lens; c.dof.use_dof=True; c.dof.aperture_fstop=f; c.dof.aperture_blades=0; o=link(bpy.data.objects.new('cam',c)); bpy.context.scene.camera=o; o.rotation_mode='QUATERNION'
    a,b=keys[0],keys[-1]; last=None
    for fr in range(0,N+2):
        k=(fr-1)/(N-1); k=max(-.02,min(1.02,k)); e=k*.55+.45*(k*k*(3-2*k)) if 0<=k<=1 else k
        P,T,F=[Vector(a[i]).lerp(Vector(b[i]),e) for i in (1,2,3)]
        q=(T-P).to_track_quat('-Z','Y')
        if last and last.dot(q)<0: q.negate()
        last=q; o.location=P; o.rotation_quaternion=q; c.dof.focus_distance=(q.inverted()@(F-P)).z*-1
        o.keyframe_insert('location',frame=fr); o.keyframe_insert('rotation_quaternion',frame=fr); c.dof.keyframe_insert('focus_distance',frame=fr)
    return o

def drop(o,land,z,h=5,spin=0,x=None):
    """falls onto height z at frame `land`, with a small bounce; keyed every frame"""
    g=(9.8*3.2)/FPS**2; base=o.rotation_euler.copy(); X,Y=o.location.x,o.location.y
    for fr in range(0,N+2):
        d=fr-land
        if d<0: zz=z+min(h*1.6,.5*g*d*d+ -d*.02); r=-d
        elif d<7: zz=z+max(0,.045*math.sin(math.pi*d/7)); r=0
        else: zz=z; r=0
        o.location=(X,Y,zz); w=max(0,7-d)*.006 if d>=0 else .0
        o.rotation_euler=(base.x+r*spin*.05+w*math.sin(d*2.1),base.y+w*math.cos(d*1.7),base.z+r*spin*.03)
        o.keyframe_insert('location',frame=fr); o.keyframe_insert('rotation_euler',frame=fr)
