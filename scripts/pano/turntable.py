# Equirectangular room panoramas from the imported Mittelhaus floor of iç.max.
# blender -b mittelhaus.blend -P render_pano.py -- WIDTH SAMPLES name[,name...]
import bpy, math, sys
from mathutils import Vector
args = sys.argv[sys.argv.index("--") + 1:]
width, frames = int(args[0]), int(args[1])
HDR = "/Users/hacimertgokhan/.codex/visualizations/2026/12/16/01a27da7-9559-7801-862a-896f3b8f3a3d/ic-max/repaired/gamrig_8k.hdr"
import os
HOUSE = os.environ.get("HOUSE", "mittelhaus")
X, Y, W, FLOOR = {
    "mittelhaus": (396, -450, 1110, 348.4252),
    "gartenhaus": (-602.0, -450.0, 1110.0, 348.4252),
    "strassenhaus": (1355.7, -653.4, 848.5, 232.283),
}[HOUSE]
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
    "plaster": material("plaster", (0.92, 0.90, 0.86), 0.8),
    "ceiling": material("ceiling", (0.86, 0.85, 0.83), 0.9),
    "oak": material("oak", (0.62, 0.40, 0.21), 0.45),
    "frame": material("frame", (0.035, 0.037, 0.04), 0.4),
    "curtain": material("curtain", (0.55, 0.50, 0.42), 0.85),
    "fabric": material("fabric", (0.86, 0.80, 0.68), 0.9),
    "wood": material("wood", (0.40, 0.24, 0.12), 0.5),
    "metal": material("metal", (0.55, 0.53, 0.5), 0.35),
    "furniture": material("furniture", (0.78, 0.74, 0.66), 0.6),
}
# The colour Grundriss (media/source/house-N.webp) is the iç.max plan projection
# coloured without moving anything, so it lines up with the model from above.
# Every upward-facing surface takes its colour from it; walls keep plaster.
PLAN = sys.argv[sys.argv.index("--") + 6]
plan_img = bpy.data.images.load(PLAN)
def plan_colour(mat):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    b = nodes["Principled BSDF"]
    geo = nodes.new("ShaderNodeNewGeometry")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1 / W, 1 / W, 1)
    mapping.inputs["Location"].default_value = (0.5 - X / W, 0.5 - Y / W, 0)
    links.new(geo.outputs["Position"], mapping.inputs["Vector"])
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = plan_img
    tex.extension = "CLIP"
    links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geo.outputs["Normal"], sep.inputs["Vector"])
    up = nodes.new("ShaderNodeMapRange")
    up.inputs["From Min"].default_value = 0.55
    up.inputs["From Max"].default_value = 0.8
    links.new(sep.outputs["Z"], up.inputs["Value"])
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    src = b.inputs["Base Color"].links[0].from_socket if b.inputs["Base Color"].links else None
    if src:
        links.new(src, mix.inputs[6])
    else:
        mix.inputs[6].default_value = b.inputs["Base Color"].default_value
    # The colour plan is pale from above; lift its colours for the model.
    hs = nodes.new("ShaderNodeHueSaturation")
    hs.inputs["Saturation"].default_value = 1.6
    hs.inputs["Value"].default_value = 0.92
    links.new(tex.outputs["Color"], hs.inputs["Color"])
    links.new(hs.outputs["Color"], mix.inputs[7])
    links.new(up.outputs["Result"], mix.inputs["Factor"])
    links.new(mix.outputs[2], b.inputs["Base Color"])
for m in M.values():
    plan_colour(m)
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

import time as _t
_T=_t.time()
def stage(n): print("STAGE", n, round(_t.time()-_T,1), flush=True)
stage("materials done")
cut = []
# Keep only this house's storey: drop geometry whose centre lies outside the
# flats' outline box on the plan (walls and railings of the neighbours).
import json as _jj
_fl = [p for poly in _jj.loads(open(sys.argv[sys.argv.index("--") + 4]).read()) for p in poly]
PX0, PX1 = min(p[0] for p in _fl) - 8, max(p[0] for p in _fl) + 8
PY0, PY1 = min(p[1] for p in _fl) - 8, max(p[1] for p in _fl) + 8
x0, y1 = model(PX0, PY0)
x1, y0 = model(PX1, PY1)
for o in list(bpy.data.objects):
    if o.type != "MESH":
        continue
    mw = np.array(o.matrix_world)
    pts = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", pts)
    v = pts.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    inside = (v[:, 0] > x0) & (v[:, 0] < x1) & (v[:, 1] > y0) & (v[:, 1] < y1)
    if not inside.any():
        bpy.data.objects.remove(o)
        continue
    if inside.all():
        continue
    # Facade walls are often one mesh for the whole complex: keep the faces
    # of this house and cut the rest away instead of dropping the wall.
    if o.data.users > 1:
        o.data = o.data.copy()
    me = o.data
    cen = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("center", cen)
    c = cen.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    out = ~((c[:, 0] > x0) & (c[:, 0] < x1) & (c[:, 1] > y0) & (c[:, 1] < y1))
    if out.any():
        cut.append((o, ~out))
stage("filter done %d cut" % len(cut))
def keep_faces(o, keep):
    # Rebuild the mesh from the kept faces with numpy; edit-mode delete is far
    # too slow on the window-frame meshes (several hundred thousand faces).
    me = o.data
    nl = len(me.loops)
    starts = np.empty(len(me.polygons), np.int32)
    totals = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_start", starts)
    me.polygons.foreach_get("loop_total", totals)
    lv = np.empty(nl, np.int32)
    me.loops.foreach_get("vertex_index", lv)
    mats = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("material_index", mats)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    ks, kt = starts[keep], totals[keep]
    idx = np.concatenate([np.arange(a, a + b) for a, b in zip(ks, kt)]) if len(ks) else np.empty(0, np.int64)
    used, new_lv = np.unique(lv[idx], return_inverse=True)
    m2 = bpy.data.meshes.new(me.name + "-cut")
    m2.vertices.add(len(used))
    m2.vertices.foreach_set("co", co.reshape(-1, 3)[used].ravel())
    m2.loops.add(len(idx))
    m2.loops.foreach_set("vertex_index", new_lv.astype(np.int32))
    m2.polygons.add(len(ks))
    m2.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(kt)[:-1]]).astype(np.int32))
    m2.polygons.foreach_set("loop_total", kt)
    m2.polygons.foreach_set("material_index", mats[keep])
    for m in me.materials:
        m2.materials.append(m)
    m2.update()
    o.data = m2
for o, keep in cut:
    keep_faces(o, keep)
stage("cut done")
# Solid walls where the plan draws them (scripts/pano/plan_walls.py): the
# model has window reveals but no facade wall between them.
import bmesh, json as _j
WALLS = sys.argv[sys.argv.index("--") + 7]
bm = bmesh.new()
for poly in _j.loads(open(WALLS).read()):
    vs = [bm.verts.new((model(px, py).x, model(px, py).y, FLOOR)) for px, py in poly]
    try:
        f = bm.faces.new(vs)
    except ValueError:
        continue
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in r["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=(0, 0, 104))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
wm = bpy.data.meshes.new("plan-walls")
bm.to_mesh(wm)
bm.free()
wm.materials.append(M["plaster"])
sc.collection.objects.link(bpy.data.objects.new("plan-walls", wm))
stage("walls done")
# A floor in every flat, coloured from the plan, so no room is left without one.
import json as _json
for poly in _json.loads(open(sys.argv[sys.argv.index("--") + 4]).read()):
    verts = [(model(px, py).x, model(px, py).y, FLOOR + 0.3) for px, py in poly]
    me = bpy.data.meshes.new("flat-floor")
    me.from_pydata(verts, [], [list(range(len(verts)))])
    me.materials.append(M["oak"])
    ob = bpy.data.objects.new("flat-floor", me)
    sc.collection.objects.link(ob)
# A soft contact shadow under the floor slab.
c0 = model((PX0 + PX1) / 2, (PY0 + PY1) / 2)
bpy.ops.mesh.primitive_plane_add(size=1, location=(c0.x, c0.y, FLOOR - 2))
ground = bpy.context.object
ground.scale = (4000, 4000, 1)
ground.is_shadow_catcher = True
world = bpy.data.worlds.new("sky")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.96, 0.95, 0.93, 1)
bg.inputs["Strength"].default_value = 1.0
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3.2
sun.data.angle = math.radians(8)
sun.rotation_euler = (math.radians(40), 0, math.radians(-30))
sc.collection.objects.link(sun)
sc.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices: d.use = True
sc.cycles.device = "GPU"
sc.cycles.samples = int(sys.argv[sys.argv.index("--") + 5]) if len(sys.argv) > sys.argv.index("--") + 5 else 64
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.view_settings.view_transform = "AgX"
try:
    sc.view_settings.look = "AgX - Punchy"
except TypeError:
    pass
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y = width, width * 9 // 16
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"
# Orbit around the middle of the floor (plan unit 250, 250 is the centre).
c = model((PX0 + PX1) / 2, (PY0 + PY1) / 2)
target = Vector((c.x, c.y, FLOOR + 20))
cam = bpy.data.objects.new("orbit", bpy.data.cameras.new("orbit"))
cam.data.type = "ORTHO"
cam.data.ortho_scale = max(PX1 - PX0, PY1 - PY0) * W / 500 * 1.6
sc.collection.objects.link(cam)
sc.camera = cam
import json
from bpy_extras.object_utils import world_to_camera_view
OUT = sys.argv[sys.argv.index("--") + 3]
FLATS = json.loads(open(sys.argv[sys.argv.index("--") + 4]).read())
proj = []
for k in range(frames):
    a = 2 * math.pi * k / frames
    dist, elev = 3000, math.radians(52)
    cam.location = target + Vector((math.sin(a) * math.cos(elev), -math.cos(a) * math.cos(elev), math.sin(elev))) * dist
    d = target - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_start, cam.data.clip_end = 10, 8000
    bpy.context.view_layer.update()
    frame = []
    for poly in FLATS:
        pts = []
        for px, py in poly:
            p = model(px, py)
            v = world_to_camera_view(sc, cam, Vector((p.x, p.y, FLOOR + 104)))
            pts.append([round(v.x * 1000) / 10, round((1 - v.y) * 1000) / 10])
        frame.append(pts)
    proj.append(frame)
    sc.render.filepath = f"{OUT}/{k:02d}.png"
    bpy.ops.render.render(write_still=True)
    print("FRAME", k, flush=True)
open(f"{OUT}/flats.json", "w").write(json.dumps(proj))
