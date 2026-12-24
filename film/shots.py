import sys,os; sys.path.insert(0,'/home/claude/shoot')
from setlib import *
random.seed(7)
def plate(txt,loc,rot=0,w=2.5):
    m,nt,b=mat('plate',Base_Color=(.05,.055,.055,1),Metallic=1,Roughness=.36); f=noise(nt,120,2,stretch=(.03,1,1)); bump(nt,b,f.outputs[0],.2,.01)
    o=box('plate',(w,.62,.5),(loc[0],loc[1],.25),m,.05,rot=(0,0,rot))
    ink=emit('ink',GREEN,1.7); me=text_mesh(txt,.30,.002,.001,INTERS); me.materials.append(ink); t=link(bpy.data.objects.new('txt',me)); t.parent=o; t.location=(0,-.312,.0); t.rotation_euler=(math.pi/2,0,0); return o

def shot1():
    reset(); studio(); new=coin_factory()
    c=new(); c.rotation_mode='QUATERNION'
    dt=1/FPS; sub=40; land=11; end=80; phi=psi=0; th=math.pi/2; out=[]
    for fr in range(0,N+2):
        for k in range(sub):
            t=(fr-land)/(end-land)
            if t<0: th=math.pi/2-.1; rate=9
            elif t<1: th=(math.pi/2-.1)*(1-t)**.62; rate=9*(1-min(1,t*3))+ min(34,5.2/math.sqrt(max(th,.02)))*min(1,t*3)
            else: th=0; rate=0
            phi+=rate*dt/sub; psi-=rate*math.cos(th)*dt/sub if t>=0 else 0
        g=(9.8*3.2)/FPS**2; d=fr-land; z=math.sin(th)+H*math.cos(th)
        if d<0: z+=.5*g*d*d
        elif d<9: z+=.22*math.sin(math.pi*d/9)
        out.append((phi,th,psi,z))
    off=-(out[-1][0]+out[-1][2])-.12; last=None
    for fr,(a,t,s,z) in enumerate(out):
        q=(Matrix.Rotation(a,3,'Z')@Matrix.Rotation(t,3,'X')@Matrix.Rotation(s+off,3,'Z')).to_quaternion()
        if last and last.dot(q)<0: q.negate()
        last=q; c.location=(-1.0,0,z); c.rotation_quaternion=q; c.keyframe_insert('location',frame=fr); c.keyframe_insert('rotation_quaternion',frame=fr)
    channel(-1.0,30,0,[(1,-3),(66,-1.0),(80,1.2),(96,5)])
    plate('@sample-dev',(2.6,.62,0),-.16)
    camera([(1,(-1.2,-8.0,1.5),(.75,0,.95),(-1,-.3,.8)),(N,(-.6,-6.4,3.1),(.75,.1,.35),(-.6,-.35,.2))],46,.3)

def shot2():
    reset(); studio(); new=coin_factory(True); hs=[3,2,4,5,4,7,9]; r=.52; h=H*2*r
    lands=[]; f=4
    for i,n in enumerate(hs):
        x=(i-3)*1.32
        for k in range(n):
            z=h*(k+.5); o=new((x+random.uniform(-.018,.018),random.uniform(-.018,.018),z),(0,0,random.uniform(0,6.28)),r)
            if k>=max(1,n//3): lands.append((o,i,k,z))
    lands.sort(key=lambda t:(t[2]*.75+t[1]*1.0))
    for j,(o,i,k,z) in enumerate(lands): drop(o,int(6+j*78/len(lands)),z,3.4,random.uniform(-1,1))
    channel(-30,30,-1.05,[(1,-6),(96,6.5)])
    camera([(1,(-3.6,-7.4,1.15),(-1.0,0,.55),(-1.2,-.4,.5)),(N,(1.6,-7.0,1.75),(1.0,0,.65),(2.2,-.4,.7))],50,.3)

def glass():
    m=bpy.data.materials.new('glass'); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(.93,1,.96,1); b.inputs['Roughness'].default_value=.01; b.inputs['IOR'].default_value=1.45; b.inputs['Transmission Weight'].default_value=1
    lp=nt.nodes.new('ShaderNodeLightPath'); tr=nt.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value=(.88,.95,.91,1); mx=nt.nodes.new('ShaderNodeMixShader'); out=[n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'][0]
    nt.links.new(lp.outputs['Is Shadow Ray'],mx.inputs[0]); nt.links.new(b.outputs[0],mx.inputs[1]); nt.links.new(tr.outputs[0],mx.inputs[2]); nt.links.new(mx.outputs[0],out.inputs[0]); return m

def vault(at,new,count,pre,settle=False,W=2.5,HH=2.5,r=.36):
    s=bpy.context.scene; g=glass(); t=.09; x,y=at; wall=[]
    for sx,sy,px,py in ((W,t,0,-W/2),(W,t,0,W/2),(t,W-t,-W/2,0),(t,W-t,W/2,0)): wall.append(box('w',(sx,sy,HH),(x+px,y+py,HH/2+.12),g,.012,2))
    steel,_,_=mat('steel',Base_Color=(.05,.055,.052,1),Metallic=1,Roughness=.3); base=box('base',(W+.22,W+.22,.12),(x,y,.06),steel,.03)
    bpy.ops.rigidbody.world_add(); w=s.rigidbody_world; w.collection=bpy.data.collections.new('rb'); w.substeps_per_frame=14; w.solver_iterations=30; w.time_scale=1.0
    s.gravity=(0,0,-26); w.point_cache.frame_start=1; w.point_cache.frame_end=N+pre+2
    def rb(o,kind,shape):
        w.collection.objects.link(o); o.rigid_body.type=kind; o.rigid_body.collision_shape=shape; o.rigid_body.friction=.45; o.rigid_body.restitution=.12; o.rigid_body.use_margin=True; o.rigid_body.collision_margin=.004
    for o in wall+[base]: rb(o,'PASSIVE','BOX')
    # an unseen thicker wall behind each pane, so nothing escapes
    for px,py,sx,sy in ((0,-W/2-.35,4,.7),(0,W/2+.35,4,.7),(-W/2-.35,0,.7,4),(W/2+.35,0,.7,4)):
        o=box('k',(sx,sy,14),(x+px,y+py,7),steel,0); o.hide_render=True; rb(o,'PASSIVE','BOX')
    cs=[]
    def con(o):
        a=o.animation_data.action
        for l in a.layers:
            for st in l.strips:
                for b in st.channelbags:
                    for fc in b.fcurves:
                        for k in fc.keyframe_points: k.interpolation='CONSTANT'
    for i in range(count):
        a=random.uniform(0,6.28); d=random.uniform(0,.55); rel=6+int(i*(N+pre-24)/count)
        o=new((60+i*2,60,3),(random.uniform(-.9,.9),random.uniform(-.9,.9),random.uniform(0,6)),r); rb(o,'ACTIVE','CYLINDER'); o.rigid_body.mass=.2; o.rigid_body.angular_damping=.25
        o.rigid_body.kinematic=True; o.keyframe_insert('location',frame=1); o.keyframe_insert('rigid_body.kinematic',frame=1)
        o.location=(x+d*math.cos(a),y+d*math.sin(a),HH+1.5+(i%8)*.62); o.keyframe_insert('location',frame=max(2,rel-3))
        o.rigid_body.kinematic=False; o.keyframe_insert('rigid_body.kinematic',frame=rel); con(o); cs.append(o)
    return cs,pre

def bake(cs,pre):
    """run the drop, then keep the part the camera sees as ordinary keyframes"""
    s=bpy.context.scene; s.frame_end=N+pre+2; rec=[]
    for f in range(1,N+pre+3):
        s.frame_set(f); dg=bpy.context.evaluated_depsgraph_get()
        if f>=pre: rec.append([o.evaluated_get(dg).matrix_world.copy() for o in cs])
    bpy.ops.rigidbody.world_remove(); s.frame_end=N
    for i,o in enumerate(cs):
        o.animation_data_clear(); o.rotation_mode='QUATERNION'; last=None
        for f,row in enumerate(rec):
            l,q,sc=row[i].decompose()
            if last and last.dot(q)<0: q.negate()
            last=q; o.location=l; o.rotation_quaternion=q; o.keyframe_insert('location',frame=f); o.keyframe_insert('rotation_quaternion',frame=f)

def laptop(loc,rot):
    al,_,_=mat('al',Base_Color=(.2,.21,.21,1),Metallic=1,Roughness=.35); dk,_,_=mat('dk',Base_Color=(.008,.01,.01,1),Roughness=.12)
    e=link(bpy.data.objects.new('lap',None)); e.location=loc; e.rotation_euler=(0,0,rot)
    b=slab('lb',5,3.4,.16,.2,al); b.location=(0,0,.08); b.parent=e
    l=slab('ll',5,3.3,.1,.2,al); l.rotation_euler=(math.radians(72),0,0); l.location=(0,2.1,1.68); l.parent=e
    sc=slab('ls',4.75,3.05,.02,.12,dk,.004); sc.parent=l; sc.location=(0,0,.055)

def shot3():
    reset(); studio(); new=coin_factory(True); cs,pre=vault((0,0),new,132,14); bake(cs,pre)
    channel(-30,-1.35,0,[(1,-6),(40,-1.2),(96,0)]); laptop((4.6,5.2,0),-.35)
    me=text_mesh('@sample-dev',.2,.002,.001,INTERS); me.materials.append(emit('ink',GREEN,1.6)); t=link(bpy.data.objects.new('txt',me)); t.rotation_euler=(math.pi/2,0,0); t.location=(0,-1.375,.062); t.scale=(.55,)*3
    camera([(1,(-2.6,-7.6,2.0),(.4,0,1.2),(0,-1.1,1.2)),(N,(1.5,-7.2,2.9),(.45,0,1.2),(.1,-1.1,1.3))],42,.32)

def shot4():
    reset(); studio(); new=coin_factory(True)
    fr,_,_=mat('frame',Base_Color=(.12,.13,.13,1),Metallic=1,Roughness=.28); body=slab('phone',2.5,5.1,.24,.38,fr,.07)
    gl=bpy.data.materials.new('scr'); gl.use_nodes=True; nt=gl.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(0,0,0,1); b.inputs['Roughness'].default_value=.06
    im=bpy.data.images.load('/home/claude/shoot/ui/0001.png'); im.source='SEQUENCE'; tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=im; tx.image_user.frame_duration=N; tx.image_user.use_auto_refresh=True; tx.extension='EXTEND'; nt.links.new(tx.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=1.35
    w,h=2.36,4.96; me=bpy.data.meshes.new('s'); bm=bmesh.new(); r=.32; ring=[]
    for cx,cy,a0 in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(13): a=math.radians(a0+i*7.5); ring.append(bm.verts.new((cx+r*math.cos(a),cy+r*math.sin(a),0)))
    f=bm.faces.new(ring); uv=bm.loops.layers.uv.new()
    for lp in f.loops: lp[uv].uv=(lp.vert.co.x/w+.5,lp.vert.co.y/h+.5)
    bm.to_mesh(me); me.materials.append(gl); sc=link(bpy.data.objects.new('screen',me)); sc.parent=body; sc.location=(0,0,.123)
    lean=math.radians(66); body.rotation_euler=(lean,0,.16); body.location=(0,0,.05+2.55*math.sin(lean))
    box('stand',(1.7,.5,.34),(0,-1.0,.17),fr,.06,rot=(0,0,.16))
    for i,(x,y,k) in enumerate([(-2.7,.4,5),(-3.5,-.6,2),(2.8,1.4,7),(3.7,.4,3)]):
        for j in range(k): new((x+random.uniform(-.03,.03),y+random.uniform(-.03,.03),H*2*.6*(j+.5)),(0,0,random.uniform(0,6)),.6)
    o=new((-1.95,-1.5,.0),(0,0,0),.6); o.rotation_euler=(.0,0,.6); o.location.z=H*.6
    channel(-30,30,-1.75,[(1,-6),(60,7),(96,20)])
    camera([(1,(-2.1,-9.2,2.9),(.2,0,2.35),(0,-1.0,2.7)),(N,(-.6,-7.3,3.0),(.15,0,2.4),(0,-.8,2.7))],38,.3)

def shot5():
    reset(); studio(); new=coin_factory(True); r=.62; h=H*2*r; f0=8
    n=11
    for k in range(n):
        o=new((-.95+random.uniform(-.02,.02),.25+random.uniform(-.02,.02),h*(k+.5)),(0,0,random.uniform(0,6.28)),r)
        if k>=3: drop(o,int(f0+(k-3)*6.4),h*(k+.5),3.6,random.uniform(-1,1))
    for x,y,k in ((-2.7,1.5,6),(-3.6,.5,3)):
        for j in range(k): new((x+random.uniform(-.02,.02),y+random.uniform(-.02,.02),h*(j+.5)),(0,0,random.uniform(0,6)),r)
    blk,nt,b=mat('card',Base_Color=(.018,.022,.021,1),Metallic=.7,Roughness=.42); fz=noise(nt,300,2,stretch=(.02,1,1)); bump(nt,b,fz.outputs[0],.12,.01)
    card=slab('card',3.4,2.14,.07,.2,blk,.015); chip=slab('chip',.46,.36,.02,.07,gold(),.005); chip.parent=card; chip.location=(-1.12,.12,.04)
    dk,_,_=mat('d',Base_Color=(.05,.035,.01,1),Metallic=1,Roughness=.5)
    for y in (-.06,.06): q=box('l',(.44,.008,.004),(0,y,.012),dk,0); q.parent=chip
    q=box('l',(.008,.34,.004),(0,0,.012),dk,0); q.parent=chip
    sil,_,_=mat('sil',Base_Color=(.6,.63,.62,1),Metallic=1,Roughness=.3)
    for txt,size,x,y in (('BANK',.26,1.12,.72),('\u2022\u2022\u2022\u2022  \u2022\u2022\u2022\u2022  \u2022\u2022\u2022\u2022  0000',.22,-.2,-.42),('SAMPLE DEV',.15,-.92,-.78)):
        me=text_mesh(txt,size,.004,.003,INTERS); me.materials.append(sil); t=link(bpy.data.objects.new('t',me)); t.parent=card; t.location=(x,y,.036)
    for f in range(0,N+2):
        k=max(0,min(1,(f-20)/38)); e=1-(1-k)**4; card.location=(9*(1-e)+1.5,-.55-.5*(1-e),.05); card.rotation_euler=(0,0,-.75*(1-e)+.13); card.keyframe_insert('location',frame=f); card.keyframe_insert('rotation_euler',frame=f)
    channel(-30,-1.6,.25,[(1,-7),(70,-1.4),(96,0)])
    camera([(1,(-3.0,-6.6,1.6),(-.3,0,.6),(-.95,-.3,.6)),(N,(.2,-6.5,3.5),(.45,0,.5),(.2,-.5,.4))],46,.32)
SH={'1':shot1,'2':shot2,'3':shot3,'4':shot4,'5':shot5}
