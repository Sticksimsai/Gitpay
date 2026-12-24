import sys,os; sys.path.insert(0,'/home/claude/shoot')
import setlib
from shots import *
from mathutils import noise as mn

def setN(n): setlib.N=n; globals()['N']=n; bpy.context.scene.frame_end=n
def M(nt,op,a,b=None,c=None):
    m=nt.nodes.new('ShaderNodeMath'); m.operation=op
    for i,v in enumerate((a,b,c)):
        if v is None: continue
        if isinstance(v,(int,float)): m.inputs[i].default_value=v
        else: nt.links.new(v,m.inputs[i])
    return m.outputs[0]
def fog(m,k=.075,up=(.004,.05,.042),dn=(.0004,.0035,.004),z0=-1,z1=11):
    """water: everything fades into the colour of its own depth"""
    nt=m.node_tree; out=[n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'][0]; src=out.inputs[0].links[0].from_socket
    d=nt.nodes.new('ShaderNodeCameraData').outputs['View Distance']; f=M(nt,'SUBTRACT',1,M(nt,'EXPONENT',M(nt,'MULTIPLY',d,-k)))
    sp=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Position'],sp.inputs[0])
    r=nt.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value=z0; r.inputs[2].default_value=z1; nt.links.new(sp.outputs[2],r.inputs[0])
    mc=nt.nodes.new('ShaderNodeMix'); mc.data_type='RGBA'; mc.inputs[6].default_value=(*dn,1); mc.inputs[7].default_value=(*up,1); nt.links.new(r.outputs[0],mc.inputs[0])
    e=nt.nodes.new('ShaderNodeEmission'); nt.links.new(mc.outputs[2],e.inputs[0]); mx=nt.nodes.new('ShaderNodeMixShader'); nt.links.new(f,mx.inputs[0]); nt.links.new(src,mx.inputs[1]); nt.links.new(e.outputs[0],mx.inputs[2]); nt.links.new(mx.outputs[0],out.inputs[0])
    m.cycles.emission_sampling='NONE'; return m

def water(n,green=0,motes=260,box_=(9,9,8),shaft=1.0,level=((0,0),)):
    s=reset(); setN(n); s.view_settings.exposure=.35
    nt=s.world.node_tree; nt.nodes.clear(); L=nt.links.new; ND=nt.nodes.new
    out=ND('ShaderNodeOutputWorld'); g=ND('ShaderNodeTexCoord'); win=ND('ShaderNodeSeparateXYZ'); L(g.outputs['Window'],win.inputs[0]); wx,wy=win.outputs[0],win.outputs[1]
    # what the camera sees: deep water with shafts fanning down from the surface
    def smooth_(v,a,b,c=0,d=1):
        r=ND('ShaderNodeMapRange'); r.interpolation_type='SMOOTHSTEP'; r.inputs[1].default_value=a; r.inputs[2].default_value=b; r.inputs[3].default_value=c; r.inputs[4].default_value=d; L(v,r.inputs[0]); return r.outputs[0]
    ang=M(nt,'DIVIDE',M(nt,'SUBTRACT',wx,.42),M(nt,'SUBTRACT',1.75,wy)); cv=ND('ShaderNodeCombineXYZ'); L(M(nt,'MULTIPLY',ang,11),cv.inputs[0]); cv.inputs[1].default_value=0; cv.inputs[1].keyframe_insert('default_value',frame=0); cv.inputs[1].default_value=n/24*.2; cv.inputs[1].keyframe_insert('default_value',frame=n)
    no=ND('ShaderNodeTexNoise'); no.inputs['Detail'].default_value=2; no.inputs['Scale'].default_value=1; L(cv.outputs[0],no.inputs['Vector'])
    fall=ND('ShaderNodeValue')
    for f_,v_ in level: fall.outputs[0].default_value=v_; fall.outputs[0].keyframe_insert('default_value',frame=f_)
    reach=M(nt,'POWER',smooth_(M(nt,'ADD',wy,fall.outputs[0]),0,1.25),1.7); mid=smooth_(M(nt,'ABSOLUTE',M(nt,'SUBTRACT',wx,.45)),.62,.05,.12,1)
    beam=M(nt,'MULTIPLY',M(nt,'MULTIPLY',smooth_(no.outputs[0],.47,.8),reach),M(nt,'MULTIPLY',mid,.85*shaft)); base=M(nt,'MULTIPLY',M(nt,'MULTIPLY',reach,mid),.16+.12*green)
    col=ND('ShaderNodeBackground'); col.inputs[0].default_value=(.10,.62,.52,1) if not green else (.08,.86,.34,1); L(M(nt,'ADD',M(nt,'ADD',beam,base),.004),col.inputs[1])
    # what the gold reflects: a dim, nearly neutral surface light, so it stays gold
    sp=ND('ShaderNodeSeparateXYZ'); L(g.outputs['Generated'],sp.inputs[0]); amb=ND('ShaderNodeBackground'); amb.inputs[0].default_value=(.62,.86,.76,1) if not green else (.55,1,.66,1); L(M(nt,'ADD',M(nt,'POWER',smooth_(sp.outputs[2],-.15,1),1.5),.008),amb.inputs[1])
    mx=ND('ShaderNodeMixShader'); L(ND('ShaderNodeLightPath').outputs['Is Camera Ray'],mx.inputs[0]); L(amb.outputs[0],mx.inputs[1]); L(col.outputs[0],mx.inputs[2]); L(mx.outputs[0],out.inputs[0])
    # the surface, far above, broken up by waves
    l=bpy.data.lights.new('sun','SPOT'); l.energy=21000; l.color=(.9,1,.9) if not green else (.7,1,.75); l.spot_size=1.5; l.spot_blend=.8; l.shadow_soft_size=.25; o=link(bpy.data.objects.new('sun',l)); o.location=(-3,3,17); o.rotation_euler=(Vector((.6,.4,0))-o.location).to_track_quat('-Z','Y').to_euler()
    l.use_nodes=True; lt=l.node_tree; em=[x for x in lt.nodes if x.type=='EMISSION'][0]; tc=lt.nodes.new('ShaderNodeTexCoord'); v=lt.nodes.new('ShaderNodeTexVoronoi'); v.voronoi_dimensions='4D'; v.feature='F1'; v.inputs['Scale'].default_value=9
    lt.links.new(tc.outputs['Normal'],v.inputs['Vector']); w=v.inputs['W']; w.default_value=0; w.keyframe_insert('default_value',frame=0); w.default_value=n/24*.55; w.keyframe_insert('default_value',frame=n)
    rr=lt.nodes.new('ShaderNodeMapRange'); rr.inputs[1].default_value=.25; rr.inputs[2].default_value=.75; rr.inputs[3].default_value=.25; rr.inputs[4].default_value=2.4; lt.links.new(v.outputs['Distance'],rr.inputs[0]); lt.links.new(rr.outputs[0],em.inputs[1])
    area('rimw',(7,5,3),(0,0,1),2,170,(.3,1,.6),5); area('warm',(-5,-6.5,4),(0,0,1),4,430,(1,.78,.5),2); area('cool',(4,-7,6),(0,0,1),4,150,(.9,1,.95),2)
    random.seed(11); me=bpy.data.meshes.new('mote'); bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=1,radius=1); bm.to_mesh(me); me.materials.append(emit('mote',(.45,1,.8,1),.55))
    e=link(bpy.data.objects.new('drift',None)); 
    for i in range(motes):
        o=link(bpy.data.objects.new('m',me)); o.parent=e; o.scale=(random.uniform(.004,.016),)*3; o.location=(random.uniform(-box_[0],box_[0]),random.uniform(-7,box_[1]),random.uniform(-2,box_[2])); o.visible_shadow=False; o.visible_glossy=False; o.visible_diffuse=False
    e.location=(0,0,0); e.keyframe_insert('location',frame=0); e.location=(.5,-.2,.35 if not green else 2.2); e.keyframe_insert('location',frame=n+1)
    return s
def coins_fogged(low=False,**k):
    new=coin_factory(low)
    for m in bpy.data.materials:
        if m.name.startswith('gold'): fog(m,**k)
    return new
def flutter(o,n,fn):
    o.rotation_mode='XYZ'
    for f in range(0,n+2):
        l,r=fn(f/24); o.location=l; o.rotation_euler=r; o.keyframe_insert('location',frame=f); o.keyframe_insert('rotation_euler',frame=f)
def bubbles(src,n,count,rise=2.6):
    g=bpy.data.materials.new('bub'); g.use_nodes=True; b=g.node_tree.nodes['Principled BSDF']; b.inputs['Transmission Weight'].default_value=1; b.inputs['IOR'].default_value=1.12; b.inputs['Roughness'].default_value=.02
    me=bpy.data.meshes.new('b'); bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=16,v_segments=10,radius=1); bm.to_mesh(me); me.materials.append(g); [setattr(p,'use_smooth',True) for p in me.polygons]
    for i in range(count):
        o=link(bpy.data.objects.new('b',me)); t0=random.uniform(-2.2,n/24); s=random.uniform(.018,.07); a=random.uniform(0,6.3); dx=random.uniform(-.7,.7); dy=random.uniform(-.3,.3); o.scale=(s,s,s*.9)
        for f in range(0,n+2,2):
            t=f/24-t0; p=src(max(t0,-2.2)); vis=t>=0; tt=max(t,0)
            o.location=(p[0]+dx+.09*math.sin(a+tt*5),p[1]+dy,p[2]+rise*tt) if vis else (0,0,-60); o.keyframe_insert('location',frame=f)
        for l in o.animation_data.action.layers:
            for st in l.strips:
                for bg in st.channelbags:
                    for fc in bg.fcurves:
                        for k in fc.keyframe_points: k.interpolation='LINEAR'

def sink():
    n=120; water(n,shaft=1.0,level=((0,.12),(n,-.55))); new=coins_fogged(k=.075)
    pos=lambda t:(.55*math.sin(t*1.05)-.25,.25*math.sin(t*.8),5.3-t*1.32)
    flutter(new(),n,lambda t:(pos(t),(1.15+.42*math.sin(t*1.9),.38*math.sin(t*1.45+.6),.5+t*.42)))
    random.seed(5); bubbles(pos,n,46)
    for i in range(9):
        x,y,z,ph=random.uniform(-6,6),random.uniform(6,13),random.uniform(-1,9),random.uniform(0,6); flutter(new(scale=1),n,lambda t:((x+.4*math.sin(t+ph),y,z-t*.9),(1.2+.6*math.sin(t*1.6+ph),.5*math.cos(t*1.3+ph),ph+t*.5)))
    camera([(1,(.3,-7.2,3.4),(0,0,4.6),pos(0)),(n,(-.3,-6.0,.6),(0,0,-.3),pos(5))],38,.42)

def mound(x,y): return .55*mn.noise(Vector((x*.22,y*.22,3)))+.9*math.exp(-((x-1)**2+(y-2.5)**2)/14)+.25*mn.noise(Vector((x*.7,y*.7,1)))
def seabed(count,seed=3,span=(15,17),k=.085):
    m=slate(); fog(m,k); bm=bmesh.new(); bmesh.ops.create_grid(bm,x_segments=90,y_segments=90,size=22); 
    for v in bm.verts: v.co.y+=10; v.co.z=mound(v.co.x,v.co.y)-.12
    me=bpy.data.meshes.new('bed'); bm.to_mesh(me); me.materials.append(m); [setattr(p,'use_smooth',True) for p in me.polygons]; link(bpy.data.objects.new('bed',me))
    new=coins_fogged(True,k=k); random.seed(seed)
    for i in range(count):
        y=-4+span[1]*random.random()**1.25; x=random.uniform(-1,1)*(3.2+(y+5)*.72); r=random.uniform(.30,.36); e=.2
        nx=-(mound(x+e,y)-mound(x-e,y))/(2*e); ny=-(mound(x,y+e)-mound(x,y-e))/(2*e); q=Vector((nx+random.gauss(0,.2),ny+random.gauss(0,.2),1)).to_track_quat('Z','Y').to_euler()
        o=new((x,y,mound(x,y)-.05+random.random()*.16),(q.x,q.y,random.uniform(0,6.28)),r)
        if random.random()<.035: o.rotation_euler=(random.uniform(.9,1.5),random.uniform(-.3,.3),random.uniform(0,6.3)); o.location.z+=.12
    return new

def bed():
    n=144; water(n,shaft=.6,motes=220,level=((0,-.3),(n,-.24))); new=seabed(3000)
    for l,k in (('warm',.42),('cool',.5),('rimw',.8)): bpy.data.lights[l].energy*=k
    random.seed(21)
    for i in range(22):
        x,y,ph,land=random.uniform(-4.5,5),random.uniform(-1.5,8),random.uniform(0,6),random.uniform(1.4,9); g=mound(x,y)+.12; v=random.uniform(.8,1.15); tx,ty=random.uniform(-.2,.2),random.uniform(-.2,.2)
        def fn(t):
            h=max(0,(land-t)*v); k=min(1,h/.5); return (x+.3*k*math.sin(t*1.5+ph),y,g+h),(tx+k*(.7+.5*math.sin(t*1.8+ph)),ty+k*.45*math.cos(t*1.4+ph),ph+min(t,land)*.6)
        flutter(new(scale=.34),n,fn)
    camera([(1,(-2.6,-6.2,1.35),(-.6,2.6,.95),(-.9,-.6,.4)),(n,(1.5,-5.0,2.5),(.8,3.6,.75),(.9,.6,.7))],34,.4)

def rise():
    n=120; water(n,green=1,shaft=1.1,motes=220,level=((0,-.35),(n,.3))); new=seabed(1900,5)
    random.seed(8)
    for i in range(170):
        a=random.uniform(0,6.28); rr=random.uniform(.2,3.4); st=random.uniform(-.6,3.2); sp=random.uniform(1.5,2.6); x0,y0=.5+rr*math.cos(a)*1.25,3.2+rr*math.sin(a); g=mound(x0,y0)+.08; ph=random.uniform(0,6)
        def fn(t):
            u=max(0,t-st); h=sp*(u*u/(u+.7)) if u else 0; sw=a+u*.55; k=min(1,u*1.2); q=rr*(1-.25*min(1,h/8)); return (.5+q*math.cos(sw)*1.25,3.2+q*math.sin(sw),g+h),(k*(.9+u*1.3+ph),k*(u*.8),ph+u*.7)
        flutter(new(scale=random.uniform(.3,.38)),n,fn)
    camera([(1,(-.9,-5.4,1.1),(.4,3,1.2),(.4,1.4,1.0)),(n,(.3,-4.6,1.7),(.5,3.4,5.4),(.5,2.4,3.6))],30,.4)

def phone(ui,n,dim):
    reset(); setN(n); studio()
    if dim:
        for l in bpy.data.lights: l.energy*= .16 if l.name!='rim' else .3
    bpy.data.objects['fill'].visible_glossy=False; bpy.data.objects['key'].visible_glossy=not dim
    new=coin_factory(True) if not dim else None
    fr,_,_=mat('frame',Base_Color=(.12,.13,.13,1),Metallic=1,Roughness=.28); body=slab('phone',2.5,5.1,.24,.38,fr,.07)
    gl=bpy.data.materials.new('scr'); gl.use_nodes=True; nt=gl.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(0,0,0,1); b.inputs['Roughness'].default_value=.06
    im=bpy.data.images.load(f'/home/claude/shoot/{ui}/0001.png'); im.source='SEQUENCE'; tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=im; tx.image_user.frame_duration=n; tx.image_user.use_auto_refresh=True; tx.extension='EXTEND'; nt.links.new(tx.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=1.5
    w,h=2.36,4.96; me=bpy.data.meshes.new('s'); bm=bmesh.new(); r=.32; ring=[]
    for cx,cy,a0 in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(13): a=math.radians(a0+i*7.5); ring.append(bm.verts.new((cx+r*math.cos(a),cy+r*math.sin(a),0)))
    f=bm.faces.new(ring); uv=bm.loops.layers.uv.new()
    for lp in f.loops: lp[uv].uv=(lp.vert.co.x/w+.5,lp.vert.co.y/h+.5)
    bm.to_mesh(me); me.materials.append(gl); sc=link(bpy.data.objects.new('screen',me)); sc.parent=body; sc.location=(0,0,.123)
    lean=math.radians(66); yaw=-.2 if dim else .16; body.rotation_euler=(lean,0,yaw); body.location=(0,0,.05+2.55*math.sin(lean)); box('stand',(1.7,.5,.34),(0,-1.0,.17),fr,.06,rot=(0,0,yaw))
    if dim: camera([(1,(1.0,-7.6,3.0),(-.75,0,2.75),(0,-.8,2.9)),(n,(.75,-6.5,3.1),(-.7,0,2.85),(0,-.8,3.0))],40,.3); return
    random.seed(3)
    for x,y,k in [(-2.7,.4,5),(-3.5,-.6,2),(2.8,1.4,7),(3.7,.4,3)]:
        for j in range(k): new((x+random.uniform(-.03,.03),y+random.uniform(-.03,.03),H*2*.6*(j+.5)),(0,0,random.uniform(0,6)),.6)
    channel(-30,30,-1.75,[(1,-6),(50,7),(n,22)]); camera([(1,(-1.6,-7.8,3.0),(.75,0,2.55),(0,-1.0,2.7)),(n,(-.7,-6.4,3.2),(.7,0,2.75),(0,-.8,2.9))],40,.3)
SHOTS={'a':(sink,120),'b':(bed,144),'c':(lambda:phone('ui3',108,True),108),'d':(rise,120),'e':(lambda:phone('ui5',108,False),108)}
if __name__=='__main__':
    import time; mode=sys.argv[1]
    for spec in sys.argv[2:]:
        k,_,fr=spec.partition(':'); fn,n=SHOTS[k]; fn(); s=bpy.context.scene; r=s.render; s.cycles.samples=7 if k in 'bd' else 9; s.cycles.max_bounces=4 if k in 'bd' else 5
        r.resolution_x,r.resolution_y=(960,540) if mode!='rough' else (320,180)
        if mode=='rough': s.cycles.samples=3; r.use_motion_blur=False
        d=f'/home/claude/shoot/out/{mode}_{k}'; os.makedirs(d,exist_ok=True)
        for f in ([int(x) for x in fr.split(',')] if fr else range(1,n+1,1 if mode=='final' else 8)):
            p=f'{d}/{f:04d}.png'
            if mode=='final' and os.path.exists(p): continue
            t=time.time(); s.frame_set(f); r.filepath=d+'/tmp.png'; bpy.ops.render.render(write_still=True); os.replace(d+'/tmp.png',p); print('F',k,f,round(time.time()-t,1),flush=True)
