import os
# Daylight for the interior: HDR sky, sun and a ceiling with soft fills.
from setup import *
HDR=os.path.join(os.path.dirname(os.path.abspath(__file__)),"../../../media/hills.hdr")
FOOT=[(46,166),(174,164),(183,206),(251,191),(235,125),(387,89),(456,390),(361,388),(360,411),(205,408),(46,407)]
def daylight(ceiling=True,strength=1.2,fills=True,sun=5.0,az=28,elev=38):
    w=bpy.data.worlds.new("sky"); sc.world=w; w.use_nodes=True; nt=w.node_tree
    env=nt.nodes.new("ShaderNodeTexEnvironment"); env.image=bpy.data.images.load(HDR)
    nt.links.new(env.outputs[0],nt.nodes["Background"].inputs[0]); nt.nodes["Background"].inputs[1].default_value=strength
    s=bpy.data.objects.new("sun",bpy.data.lights.new("sun","SUN")); s.data.energy=sun; s.data.angle=math.radians(1.5); s.data.color=(1,.94,.86)
    s.rotation_euler=(math.radians(90-elev),0,math.radians(az)); sc.collection.objects.link(s)
    if ceiling:
        me=bpy.data.meshes.new("ceiling"); me.from_pydata([(*model(*q),FLOOR+108) for q in FOOT],[],[list(range(len(FOOT)))]); c=bpy.data.objects.new("ceiling",me); sc.collection.objects.link(c)
        m=bpy.data.materials.new("ceiling"); m.use_nodes=True; b=m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value=(.86,.86,.85,1); b.inputs["Roughness"].default_value=.9; c.data.materials.append(m)
def fill(px,py,size=60,power=60000,h=106):
    p=model(px,py); l=bpy.data.objects.new("fill",bpy.data.lights.new("fill","AREA")); l.data.shape="DISK"; l.data.size=size; l.data.energy=power; l.data.color=(1,.95,.88)
    l.location=(p.x,p.y,FLOOR+h); l.visible_camera=False; l.visible_glossy=False; sc.collection.objects.link(l)
FILLS=[(165,365),(95,365),(115,318),(100,280),(110,215),(190,290),(385,300),(400,345),(340,360),(270,320),(265,370),(370,205),(340,140),(260,300),(312,310),(262,140),(330,250)]
