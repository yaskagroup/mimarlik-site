# The storey from above: blender -b fixed.blend -P above.py -- plan OUT.png SIZE SAMPLES
#                        blender -b fixed.blend -P above.py -- turn OUTDIR WIDTH SAMPLES FRAMES(comma list)
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from setup import *; from fix import bsdf
import time
from bpy_extras.object_utils import world_to_camera_view
A=sys.argv[sys.argv.index("--")+1:]; MODE,OUT,SIZE,S=A[0],os.path.abspath(A[1]),int(A[2]),int(A[3])
sc.view_settings.view_transform="AgX"
def section(m):
    # The cut through the walls is drawn dark, as on the plans.
    b=bsdf(m); nt=m.node_tree; L=nt.links.new; g=nt.nodes.new("ShaderNodeNewGeometry"); s=nt.nodes.new("ShaderNodeSeparateXYZ"); c=nt.nodes.new("ShaderNodeMath"); c.operation="GREATER_THAN"; c.inputs[1].default_value=FLOOR+104
    n=nt.nodes.new("ShaderNodeSeparateXYZ"); u=nt.nodes.new("ShaderNodeMath"); u.operation="ABSOLUTE"; v=nt.nodes.new("ShaderNodeMath"); v.operation="GREATER_THAN"; v.inputs[1].default_value=.7; a=nt.nodes.new("ShaderNodeMath"); a.operation="MULTIPLY"
    L(g.outputs["Position"],s.inputs[0]); L(s.outputs["Z"],c.inputs[0]); L(g.outputs["True Normal"],n.inputs[0]); L(n.outputs["Z"],u.inputs[0]); L(u.outputs[0],v.inputs[0]); L(c.outputs[0],a.inputs[0]); L(v.outputs[0],a.inputs[1])
    x=nt.nodes.new("ShaderNodeMix"); x.data_type="RGBA"; L(a.outputs[0],x.inputs["Factor"]); i=b.inputs["Base Color"]
    if i.links: L(i.links[0].from_socket,x.inputs[6])
    else: x.inputs[6].default_value=i.default_value
    x.inputs[7].default_value=(.010,.0105,.012,1); L(x.outputs[2],i); b.inputs['Specular IOR Level'].default_value=.08
def glow(m):
    b=bsdf(m); return bool(b and b.inputs['Emission Strength'].default_value>0) or any(n.bl_idname=='ShaderNodeEmission' for n in m.node_tree.nodes)
for m in bpy.data.materials:
    if m.name.startswith(("Plaster35","Material #-2147483334","Material #-2147483asd34")): section(m)
for o in bpy.data.objects:
    if o.type!="MESH": continue
    bb=[o.matrix_world@Vector(c) for c in o.bound_box]; lo=[min(v[i] for v in bb) for i in range(3)]; hi=[max(v[i] for v in bb) for i in range(3)]
    z0,z1=lo[2]-FLOOR,hi[2]-FLOOR; w=max(hi[0]-lo[0],hi[1]-lo[1])
    if z0>40 and w<48 and z1>96 and not o.name.startswith("kitchen") or z0>50 and w<20 and any(sl.material and glow(sl.material) for sl in o.material_slots): o.hide_render=True; print("HIDE",o.name,o.get("mname"),round(z0),round(z1),round(w))
engine(S,SIZE,SIZE if MODE=="plan" else SIZE*9//16,look="AgX - Medium High Contrast",exposure=.62)
w=bpy.data.worlds.new("sky"); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes["Background"]; bg.inputs[0].default_value=(.96,.95,.93,1); bg.inputs[1].default_value=1.15
s=bpy.data.objects.new("sun",bpy.data.lights.new("sun","SUN")); s.data.energy=3.0; s.data.angle=math.radians(8); s.data.color=(1,.93,.84); s.rotation_euler=(math.radians(40),0,math.radians(-30)); sc.collection.objects.link(s)
sc.render.film_transparent=True; sc.render.image_settings.file_format="PNG"; sc.render.image_settings.color_mode="RGBA"
cam=bpy.data.objects.new("c",bpy.data.cameras.new("c")); cam.data.type="ORTHO"; cam.data.clip_start=10; cam.data.clip_end=8000; sc.collection.objects.link(cam); sc.camera=cam
if MODE=="plan":
    s.data.energy=2.2; s.rotation_euler=(math.radians(28),0,math.radians(-30))
    cam.data.ortho_scale=W; cam.location=(X,Y,FLOOR+3000); t=time.time(); sc.render.filepath=OUT; bpy.ops.render.render(write_still=True); print("PLAN",round(time.time()-t,1))
else:
    FL=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"flats.json"))); P=[p for f in FL for p in f]
    x0,x1,y0,y1=min(p[0] for p in P)-8,max(p[0] for p in P)+8,min(p[1] for p in P)-8,max(p[1] for p in P)+8
    c=model((x0+x1)/2,(y0+y1)/2); target=Vector((c.x,c.y,FLOOR+20)); cam.data.ortho_scale=max(x1-x0,y1-y0)*W/500*1.96
    me=bpy.data.meshes.new("ground"); q=2500; me.from_pydata([(c.x-q,c.y-q,FLOOR-7),(c.x+q,c.y-q,FLOOR-7),(c.x+q,c.y+q,FLOOR-7),(c.x-q,c.y+q,FLOOR-7)],[],[(0,1,2,3)]); g=bpy.data.objects.new("ground",me); g.is_shadow_catcher=True; sc.collection.objects.link(g)
    os.makedirs(OUT,exist_ok=True)
    ALL=[]
    for k in (range(36) if A[4]=="all" else map(int,A[4].split(","))):
        a=2*math.pi*k/36; e=math.radians(52); cam.location=target+Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*3000
        cam.rotation_euler=(target-cam.location).to_track_quat("-Z","Y").to_euler(); bpy.context.view_layer.update()
        pr=[[[round(v.x*1000)/10,round((1-v.y)*1000)/10] for v in (world_to_camera_view(sc,cam,Vector((*model(*p),FLOOR+104))) for p in f)] for f in FL]
        ALL.append(pr); json.dump(ALL,open(f"{OUT}/flats.json","w"))
        if os.path.exists(f"{OUT}/{k:02d}.png"): continue
        sc.render.filepath=f"{OUT}/{k:02d}.png"; t=time.time(); bpy.ops.render.render(write_still=True); print("TURN",k,round(time.time()-t,1),pr[0][:3],flush=True)
