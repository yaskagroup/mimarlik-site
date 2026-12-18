# Equirectangular room panoramas from the imported Mittelhaus floor of iç.max.
# blender -b mittelhaus.blend -P render_pano.py -- WIDTH SAMPLES name[,name...]
import bpy, math, sys
from mathutils import Vector
args = sys.argv[sys.argv.index("--") + 1:]
width, samples, names = int(args[0]), int(args[1]), args[2].split(",")
HDR = "/Users/hacimertgokhan/.codex/visualizations/2026/12/16/01a27da7-9559-7801-862a-896f3b8f3a3d/ic-max/repaired/gamrig_8k.hdr"
X, Y, W, FLOOR = 396, -450, 1110, 348.4252
def model(px, py):
    return Vector((X + (px - 250) * W / 500, Y - (py - 250) * W / 500))
# plan-unit position, plan-unit look-at target (Mittelhaus Whg. 02)
ROOMS = {
    "12-living": ((316, 102), (342, 60)),
    "12-dining": ((308, 134), (340, 134)),
    "12-kitchen": ((276, 140), (276, 118)),
    "12-bed": ((272, 98), (245, 70)),
    # Whg. 01, 03 and 04, picked on a top render of the same floor.
    "11-living": ((125, 175), (95, 205)),
    "11-dining": ((165, 179), (162, 212)),
    "11-kitchen": ((196, 208), (215, 200)),
    "11-bath": ((204, 133), (215, 145)),
    "11-bed": ((104, 90), (137, 80)),
    "11-bed2": ((196, 96), (180, 70)),
    "13-living": ((250, 408), (220, 430)),
    "13-dining": ((183, 398), (181, 425)),
    "13-kitchen": ((190, 395), (190, 377)),
    "13-bed": ((208, 362), (185, 335)),
    "14-kitchen": ((308, 365), (308, 345)),
    "14-dining": ((317, 383), (300, 375)),
    "14-living": ((300, 410), (335, 425)),
    "14-bath": ((388, 365), (400, 375)),
    "14-bed": ((396, 398), (375, 420)),
}
sc = bpy.context.scene
layers = sorted({o.name.split(".")[0] for o in bpy.data.objects if o.name.startswith("Layer")})
print("LAYERS", layers, flush=True)
for o in list(bpy.data.objects):
    n = o.name.lower()
    if n.startswith("layer:cam") and "çerçeve" not in n and "cerceve" not in n:
        bpy.data.objects.remove(o)
import numpy as np
TEX = "/Users/hacimertgokhan/Documents/ChatGPT/Yaska-Blender/max/textures/"
def material(name, color, rough=0.6, image=None, scale=0.012):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    b = nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    if image:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(TEX + image)
        tex.projection = "BOX"
        coord = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (scale, scale, scale)
        links.new(coord.outputs["Object"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        links.new(tex.outputs["Color"], b.inputs["Base Color"])
    return mat
M = {
    "plaster": material("plaster", (0.80, 0.78, 0.74), 0.8),
    "ceiling": material("ceiling", (0.86, 0.85, 0.83), 0.9),
    "oak": material("oak", (0.45, 0.30, 0.18), 0.45, "WoodFlooring067_COL_4K.jpg", 0.008),
    "frame": material("frame", (0.035, 0.037, 0.04), 0.4),
    "curtain": material("curtain", (0.42, 0.39, 0.35), 0.85),
    "fabric": material("fabric", (0.80, 0.77, 0.70), 0.9),
    "wood": material("wood", (0.33, 0.21, 0.12), 0.5),
    "metal": material("metal", (0.55, 0.53, 0.5), 0.35),
    "furniture": material("furniture", (0.70, 0.68, 0.64), 0.6),
}
import os as _os
if _os.environ.get("PLAN"):
    sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)) if "__file__" in dir() else ".")
    import plancolour
    plancolour.apply(M.values(), X, Y, W, _os.environ["PLAN"])
order = list(M)
for o in bpy.data.objects:
    if o.type != "MESH" or not o.data.polygons:
        continue
    me = o.data
    me.materials.clear()
    for k in order:
        me.materials.append(M[k])
    mw = np.array(o.matrix_world)
    pts = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", pts)
    v = pts.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    lo, hi = v.min(0), v.max(0)
    size = hi - lo
    z0, z1 = lo[2] - FLOOR, hi[2] - FLOOR
    n = o.name.lower()
    if n.startswith("layer:cam") or "söve" in n:
        base = "frame"
    elif size[2] > 95 and min(size[0], size[1]) < 30 and len(me.vertices) < 400:
        base = "plaster"
    elif size[2] > 70 and len(me.vertices) >= 400 and min(size[0], size[1]) < 30:
        base = "curtain"
    elif z1 < 45 and max(size[0], size[1]) > 60 and len(me.vertices) > 1500:
        base = "fabric"
    elif max(size[0], size[1], size[2]) < 8:
        base = "metal"
    else:
        base = "furniture"
    idx = np.full(len(me.polygons), order.index(base), np.int32)
    nrm = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("normal", nrm)
    cen = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("center", cen)
    nz = (nrm.reshape(-1, 3) @ mw[:3, :3].T)[:, 2]
    cz = (cen.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3])[:, 2] - FLOOR
    idx[(np.abs(nz) > 0.9) & (cz < 2.5) & (size[2] > 40 or max(size[0], size[1]) > 120)] = order.index("oak")
    me.polygons.foreach_set("material_index", idx)
clay = M["ceiling"]
# The floor slice has no ceiling slab; close the rooms just below the wall tops.
bpy.ops.mesh.primitive_plane_add(size=1, location=(X, Y, FLOOR + 112.5))
ceiling = bpy.context.object
ceiling.scale = (2400, 2400, 1)
ceiling.data.materials.append(clay)
world = bpy.data.worlds.new("sky")
sc.world = world
world.use_nodes = True
nt = world.node_tree
env = nt.nodes.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(HDR)
nt.links.new(env.outputs["Color"], nt.nodes["Background"].inputs["Color"])
nt.nodes["Background"].inputs["Strength"].default_value = 1.4
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 4.0
sun.data.angle = math.radians(2)
sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
sc.collection.objects.link(sun)
sc.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices: d.use = True
sc.cycles.device = "GPU"
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 8
sc.view_settings.view_transform = "AgX"
try:
    sc.view_settings.look = "AgX - Punchy"
except TypeError:
    pass
sc.view_settings.exposure = 0.0
# Soft ceiling light in every room of the flat.
for name, ((px, py), _) in ROOMS.items():
    p = model(px, py)
    lamp = bpy.data.objects.new("fill-" + name, bpy.data.lights.new("fill-" + name, "AREA"))
    lamp.data.shape = "DISK"
    lamp.data.size = 70
    lamp.data.energy = 90000
    lamp.data.color = (1.0, 0.93, 0.84)
    lamp.location = (p.x, p.y, FLOOR + 110)
    sc.collection.objects.link(lamp)
sc.render.resolution_x, sc.render.resolution_y = width, width // 2
sc.render.image_settings.file_format = "PNG"
cam = bpy.data.objects.new("cam360", bpy.data.cameras.new("cam360"))
cam.data.type = "PANO"
cam.data.panorama_type = "EQUIRECTANGULAR"
cam.data.clip_start = 2
sc.collection.objects.link(cam)
sc.camera = cam
for name in names:
    (px, py), (tx, ty) = ROOMS[name]
    p, t = model(px, py), model(tx, ty)
    d = (t - p).normalized()
    cam.location = (p.x, p.y, FLOOR + 59)
    cam.rotation_euler = (math.pi / 2, 0, math.atan2(-d.x, d.y))
    sc.render.filepath = f"pano/{name}-{width}.png"
    bpy.ops.render.render(write_still=True)
    print("RENDERED", name, flush=True)
