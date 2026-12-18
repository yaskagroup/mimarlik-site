# Plan→model mappings of the iç.max plan projections (media/source/house-N.webp, 500×500 plan units)
# and the room hit regions of src/sections.js for the Gartenhaus (0) and Straßenhaus (2).
# x = X + (px-250)*W/500, y = Y - (py-250)*W/500; FLOOR is the floor level in inches.
def rect(x, y, r, b):
    return [(x, y), (r, y), (r, b), (x, b)]
def poly(s):
    return [tuple(map(float, p.split(","))) for p in s.split()]
HOUSES = {
    "gartenhaus": dict(index=0, blend="gartenhaus.blend", X=-602.0, Y=-450.0, W=1110.0, FLOOR=348.4252),
    "strassenhaus": dict(index=2, blend="strassenhaus.blend", X=1355.7, Y=-653.4, W=848.5, FLOOR=232.283),
}
UNITS = {
    "gartenhaus": [
        dict(living=rect(164, 114, 239, 177), dining=poly("115,157 147,116 164,127 164,177 115,177"),
             kitchen=rect(222, 99, 279, 137), bed=poly("189,66 209,36 279,36 279,96 222,96"),
             bath=rect(244, 142, 280, 177)),
        dict(living=rect(322, 144, 402, 227), dining=rect(251, 183, 320, 228), kitchen=rect(287, 144, 327, 181),
             bath=rect(369, 106, 402, 139), bed=rect(284, 36, 343, 102), bed2=rect(348, 36, 401, 102)),
        dict(hall=rect(185, 235, 203, 390), kitchen=rect(208, 319, 251, 358), dining=rect(117, 395, 174, 430),
             living=rect(175, 394, 251, 466), bath=rect(115, 365, 155, 389), bed=rect(116, 297, 180, 358),
             bed2=rect(116, 234, 180, 290)),
    ],
    "strassenhaus": [
        dict(living=rect(130, 333, 199, 397), dining=rect(59, 334, 130, 397), kitchen=rect(79, 308, 150, 330),
             bath=rect(57, 257, 149, 303), bed=poly("57,179 164,174 181,246 57,250")),
        dict(living=poly("343,274 418,256 435,319 358,337"), dining=poly("362,337 435,320 448,377 374,379"),
             kitchen=rect(320, 327, 334, 392), bath=rect(244, 304, 294, 342), bed=rect(212, 347, 315, 397),
             bed2=poly("325,183 395,169 414,245 343,261"), bed3=poly("282,121 379,100 393,157 292,181")),
    ],
}
def rooms(house):
    h = HOUSES[house]
    for u, unit in enumerate(UNITS[house], 1):
        for key, pts in unit.items():
            yield f"{h['index']}{u}-{key}", pts
def model(house, px, py):
    h = HOUSES[house]
    return (h["X"] + (px - 250) * h["W"] / 500, h["Y"] - (py - 250) * h["W"] / 500)
def plan(house, x, y):
    h = HOUSES[house]
    return (250 + (x - h["X"]) * 500 / h["W"], 250 - (y - h["Y"]) * 500 / h["W"])
