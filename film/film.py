from shots import *; import time
# film.py <quality> <shots>
q=sys.argv[1]
for n in sys.argv[2]:
    SH[n](); s=bpy.context.scene; r=s.render; c=s.cycles
    if q=='rough': r.resolution_x=320; r.resolution_y=180; c.samples=3; step=6; r.use_motion_blur=False
    else: r.resolution_x=848; r.resolution_y=480; c.samples=8 if n=='3' else 9; step=1
    d=f'/home/claude/shoot/out/{q}{n}'; os.makedirs(d,exist_ok=True)
    for f in range(1,N+1,step):
        p=f'{d}/{f:04d}.png'
        if os.path.exists(p): continue
        t=time.time(); s.frame_set(f); r.filepath=d+'/tmp.png'; bpy.ops.render.render(write_still=True); os.replace(d+'/tmp.png',p); print('F',n,f,round(time.time()-t,1),flush=True)
