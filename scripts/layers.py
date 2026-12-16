import json
import os
import sys

import bpy as b
import numpy as np
from mathutils import Vector

root = "/tmp/yaska-film/"
b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
s.render.engine = "CYCLES"
s.cycles.samples = 18
s.cycles.use_denoising = True
s.render.resolution_x = s.render.resolution_y = int(sys.argv[-1])
s.render.resolution_percentage = 100
s.render.film_transparent = True
s.render.filepath = root + "slice" + sys.argv[-2] + ".png"
s.world = b.data.worlds.new("skylight")
s.world.use_nodes = True
s.world.node_tree.nodes.get("Background").inputs[0].default_value = (0.82, 0.88, 1, 1)
s.world.node_tree.nodes.get("Background").inputs[1].default_value = 0.8
s.view_settings.view_transform = "AgX"
s.view_settings.look = "AgX - Medium High Contrast"
s.view_settings.exposure = 0.42
with open(root + "mesh.bin", "rb") as f, open(root + "mesh.json") as meta:
    for count, n, col, path, r, m in json.load(meta):
        pts = np.fromfile(f, np.float32, count * 3).reshape(-1, 3)
        uv = np.fromfile(f, np.float32, count * 2).reshape(-1, 2)
        idx = np.fromfile(f, np.uint32, n)
        me = b.data.meshes.new("part")
        me.from_pydata(pts.tolist(), [], idx.reshape(-1, 3).tolist())
        o = b.data.objects.new("part", me)
        s.collection.objects.link(o)
        mat = b.data.materials.new("surface")
        mat.use_nodes = True
        nt = mat.node_tree
        p = nt.nodes.get("Principled BSDF")
        p.inputs[0].default_value = (*col, 1)
        p.inputs["Roughness"].default_value = r
        p.inputs["Metallic"].default_value = m
        if "quatrefoil" in path:
            p.inputs[0].default_value = (0.075, 0.062, 0.054, 1)
        elif path and os.path.isfile(path):
            me.uv_layers.new().data.foreach_set("uv", uv[idx].ravel())
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = b.data.images.load(os.path.abspath(path), check_existing=True)
            nt.links.new(tex.outputs[0], p.inputs[0])
        me.materials.append(mat)
b.ops.object.light_add(type="SUN", location=(-12, 8, 18))
sun = b.context.object
sun.rotation_euler = (0.37, -0.48, -0.32)
sun.data.energy = 3.6
sun.data.angle = 0.22
sun.data.color = (1, 0.86, 0.67)
b.ops.object.camera_add(location=(13, -26, 12))
cam = b.context.object
cam.data.type = "ORTHO"
cam.data.ortho_scale = 34 if sys.argv[-2] in ["27", "28"] else 27
cam.rotation_euler = (
    (Vector((0, 0, 0.5)) - cam.location).to_track_quat("-Z", "Y").to_euler()
)
s.camera = cam
b.ops.render.render(write_still=True)
