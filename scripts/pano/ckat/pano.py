import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from light import *; from fix import *
import time
W0,S,OUT,names=int(sys.argv[-4]),int(sys.argv[-3]),os.path.abspath(sys.argv[-2]),sys.argv[-1]
C=os.path.expanduser("~/Documents/ChatGPT/Yaska-Blender/max/cams_strassenhaus")
R=json.load(open(C+".json")); R.update(json.load(open(C+"_fix.json")))
if os.path.exists("cams.json"): R.update(json.load(open("cams.json")))
engine(S,W0,W0//2,exposure=.7); daylight(strength=2.0,sun=12)
sun=bpy.data.objects['sun']; sun.data.color=(1,.87,.70)
from shots import SHOTS
for p in FILLS: fill(*p,power=45000)
sc.view_settings.use_white_balance=True; sc.view_settings.white_balance_temperature=7000
cam=bpy.data.objects.new("c",bpy.data.cameras.new("c")); cam.data.type="PANO"; cam.data.panorama_type="EQUIRECTANGULAR"; cam.data.clip_start=2; cam.data.clip_end=20000; sc.collection.objects.link(cam); sc.camera=cam
for n in (R if names=="all" else names.split(",")):
    p,q=model(*R[n]["cam"]),model(*R[n]["look"]); d=q-p; cam.location=(p.x,p.y,FLOOR+59); cam.rotation_euler=(math.pi/2,0,math.atan2(-d.x,d.y))
    if os.path.exists(f"{OUT}/{n}.png"): continue
    sc.view_settings.exposure=1.05 if 'bath' in n else .82; sun.rotation_euler=(math.radians(90-SHOTS[n][7]),0,math.radians(SHOTS[n][6]))
    sc.render.filepath=f"{OUT}/{n}.png"; t=time.time(); bpy.ops.render.render(write_still=True); print("PANO",n,round(time.time()-t,1),flush=True)
