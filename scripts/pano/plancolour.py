# Colour every upward-facing surface from the colour Grundriss (iç.max plan
# projection, coloured without moving anything), so panoramas and the 3D
# storey get real floor, rug, bed and table colours without any AI pass.
import bpy


def apply(materials, X, Y, W, plan_path, saturation=1.5, value=0.95):
    img = bpy.data.images.load(plan_path, check_existing=True)
    for mat in materials:
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        b = nodes["Principled BSDF"]
        geo = nodes.new("ShaderNodeNewGeometry")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (1 / W, 1 / W, 1)
        mapping.inputs["Location"].default_value = (0.5 - X / W, 0.5 - Y / W, 0)
        links.new(geo.outputs["Position"], mapping.inputs["Vector"])
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.extension = "CLIP"
        links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        hs = nodes.new("ShaderNodeHueSaturation")
        hs.inputs["Saturation"].default_value = saturation
        hs.inputs["Value"].default_value = value
        links.new(tex.outputs["Color"], hs.inputs["Color"])
        sep = nodes.new("ShaderNodeSeparateXYZ")
        links.new(geo.outputs["Normal"], sep.inputs["Vector"])
        up = nodes.new("ShaderNodeMapRange")
        up.inputs["From Min"].default_value = 0.55
        up.inputs["From Max"].default_value = 0.8
        links.new(sep.outputs["Z"], up.inputs["Value"])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        base = b.inputs["Base Color"]
        if base.links:
            links.new(base.links[0].from_socket, mix.inputs[6])
        else:
            mix.inputs[6].default_value = base.default_value
        links.new(hs.outputs["Color"], mix.inputs[7])
        links.new(up.outputs["Result"], mix.inputs["Factor"])
        links.new(mix.outputs[2], base)
