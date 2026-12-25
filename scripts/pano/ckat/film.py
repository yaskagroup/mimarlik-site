# blender -b fixed.blend -P film.py -- OUT WIDTH SAMPLES STEP names   (STEP 0: first and last frame only)
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from light import *; from shots import SHOTS
import time
OUT,W0,S,STEP,names=os.path.abspath(sys.argv[-5]),int(sys.argv[-4]),int(sys.argv[-3]),int(sys.argv[-2]),sys.argv[-1]
engine(S,W0,W0*9//16,look="AgX - Medium High Contrast",exposure=.7); daylight(strength=2.0,sun=14)
sun=bpy.data.objects["sun"]; sun.data.color=(1,.87,.70)
for p in FILLS: fill(*p,power=45000)
sc.view_settings.use_white_balance=True; sc.view_settings.white_balance_temperature=7300
cam=bpy.data.objects.new("c",bpy.data.cameras.new("c")); cam.data.clip_start=2; cam.data.clip_end=20000; sc.collection.objects.link(cam); sc.camera=cam
ease=lambda t:t*t*(3-2*t)*.5+t*.5
for n in (SHOTS if names=="all" else names.split(",")):
    a,b,q,h,hq,lens,az,el,sec=SHOTS[n]; a,b,q=model(*a),model(*b),model(*q); N=sec*24; cam.data.lens=lens
    sc.view_settings.exposure=1.15 if 'bath' in n else .8; sun.rotation_euler=(math.radians(90-el),0,math.radians(az)); os.makedirs(f"{OUT}/{n}",exist_ok=True)
    for f in ([0,N-1] if STEP==0 else sorted(set(range(0,N,STEP))|{N-1})):
        fp=f"{OUT}/{n}/{f:03d}.png"
        if os.path.exists(fp): continue
        p=a.lerp(b,ease(f/(N-1))); cam.location=(p.x,p.y,FLOOR+h); d=Vector((q.x,q.y,FLOOR+h))-cam.location; cam.data.shift_y=(hq-h)/d.length*lens/36; cam.rotation_euler=d.to_track_quat("-Z","Y").to_euler()
        sc.render.filepath=fp; t=time.time(); bpy.ops.render.render(write_still=True); print("SHOT",n,f,round(time.time()-t,1),flush=True)
