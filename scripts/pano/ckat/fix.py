import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
# Hand corrections on top of the converted materials.
from setup import *
def bsdf(m): return next((n for n in m.node_tree.nodes if n.bl_idname=="ShaderNodeBsdfPrincipled"),None) if m and m.use_nodes else None
def fix_materials():
    # Floor: planks at real size (the tile is 2 m), slightly calmer than the raw photo.
    m=bpy.data.materials["Material #2147478089"]; nt=m.node_tree; b=bsdf(m)
    im=next(n.image for n in nt.nodes if n.bl_idname=="ShaderNodeTexImage")
    geo=nt.nodes.new("ShaderNodeNewGeometry"); mp=nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value=(1/79,)*3
    t=nt.nodes.new("ShaderNodeTexImage"); t.image=im; hs=nt.nodes.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value=.8; hs.inputs["Value"].default_value=1.12
    L=nt.links.new; L(geo.outputs["Position"],mp.inputs["Vector"]); L(mp.outputs[0],t.inputs[0]); L(t.outputs[0],hs.inputs["Color"])
    for l in list(b.inputs["Base Color"].links): nt.links.remove(l)
    L(hs.outputs[0],b.inputs["Base Color"]); b.inputs["Roughness"].default_value=.42
    n=0
    for m in bpy.data.materials:
        b=bsdf(m)
        if not b: continue
        # Clear glass lets daylight through (Cycles would treat it as a caustic).
        if b.inputs["Transmission Weight"].default_value>.5 and not b.inputs["Transmission Weight"].links:
            nt=m.node_tree; out=next(k for k in nt.nodes if k.bl_idname=="ShaderNodeOutputMaterial")
            lp=nt.nodes.new("ShaderNodeLightPath"); mx=nt.nodes.new("ShaderNodeMath"); mx.operation="MAXIMUM"; tr=nt.nodes.new("ShaderNodeBsdfTransparent"); ms=nt.nodes.new("ShaderNodeMixShader")
            nt.links.new(lp.outputs["Is Shadow Ray"],mx.inputs[0]); nt.links.new(lp.outputs["Is Diffuse Ray"],mx.inputs[1]); nt.links.new(mx.outputs[0],ms.inputs[0]); nt.links.new(b.outputs[0],ms.inputs[1]); nt.links.new(tr.outputs[0],ms.inputs[2]); nt.links.new(ms.outputs[0],out.inputs[0]); n+=1; print("GLASS",m.name,[round(x,2) for x in b.inputs["Base Color"].default_value][:3],b.inputs["Roughness"].default_value,b.inputs["IOR"].default_value)
    # Window panes.
    for m in bpy.data.materials:
        if m.name=="Material #-2147483341":
            nt=m.node_tree; b=bsdf(m); out=next(k for k in nt.nodes if k.bl_idname=="ShaderNodeOutputMaterial")
            tr=nt.nodes.new("ShaderNodeBsdfTransparent"); gl=nt.nodes.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value=.01; fr=nt.nodes.new("ShaderNodeFresnel"); fr.inputs[0].default_value=1.25; ms=nt.nodes.new("ShaderNodeMixShader")
            nt.links.new(fr.outputs[0],ms.inputs[0]); nt.links.new(tr.outputs[0],ms.inputs[1]); nt.links.new(gl.outputs[0],ms.inputs[2]); nt.links.new(ms.outputs[0],out.inputs[0])
    # The importer marks every face smooth; keep edges above 35 degrees sharp.
    done=set()
    for o in bpy.data.objects:
        if o.type=="MESH" and o.data.name not in done:
            done.add(o.data.name); o.data.set_sharp_from_angle(angle=math.radians(35))
def tables():
    # The coffee tables are extruded Star shapes with stacked modifiers, which the importer
    # cannot read: rebuilt as hexagons from their stored transforms, bounds and textures.
    im=bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)),"tex","3cea5711c1.jpg")); im.pack()
    mar=bpy.data.materials.new("table marble"); mar.use_nodes=True; b=bsdf(mar); t=mar.node_tree.nodes.new("ShaderNodeTexImage"); t.image=im; mar.node_tree.links.new(t.outputs[0],b.inputs["Base Color"]); b.inputs["Roughness"].default_value=.3
    br=bpy.data.materials.new("table bronze"); br.use_nodes=True; b=bsdf(br); b.inputs["Base Color"].default_value=(.41,.3,.22,1); b.inputs["Metallic"].default_value=1; b.inputs["Roughness"].default_value=.35
    for n,x,y,ang in (("table-21",1229.4,-825.1,-90),("table-22",1564.66,-722.4,12.5)):
        for mat,R,z0,z1 in ((br,15.6,.7,1.7),(mar,17.4,1.7,9.0)):
            V=[(x+R*math.cos(math.radians(ang+60*i)),y+R*math.sin(math.radians(ang+60*i)),FLOOR+z) for z in (z0,z1) for i in range(6)]
            F=[tuple(range(5,-1,-1)),tuple(range(6,12))]+[(i,(i+1)%6,6+(i+1)%6,6+i) for i in range(6)]
            me=bpy.data.meshes.new(n); me.from_pydata(V,[],F); me.materials.append(mat); uv=me.uv_layers.new(name="ch0").data
            for p in me.polygons:
                for j,l in enumerate(p.loop_indices):
                    v=me.vertices[me.loops[l].vertex_index].co
                    uv[l].uv=(.5+(v.x-x)/R*.40,.5+(v.y-y)/R*.27) if p.index<2 else (.3+.4*(j in (1,2)),.42+.14*(j>1))
            ob=bpy.data.objects.new(n,me); sc.collection.objects.link(ob); bv=ob.modifiers.new("b","BEVEL"); bv.width=.18; bv.segments=2
if __name__=="__main__":
    if "table-21" not in bpy.data.objects: tables()
    if "--tables-only" not in sys.argv: fix_materials()
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[-1]); print("SAVED",flush=True)
