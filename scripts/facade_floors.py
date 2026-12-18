"""Storey outlines for the facade picker.

The outlines are traced on the first frame of media/film-forward.mp4 in a
1600 x 900 frame. Each building is a chain of vertical corners. A corner lists
the image height of the storey lines from the top of the highest storey down
to the ground. The band between two lines on two neighbouring corners is one
storey of that facade. Nearer buildings hide the buildings behind them.

The arrival frame and the winter frames are matched to the traced frame with a
homography (see --warp). Usage:

    uv run --with shapely --with numpy python scripts/facade_floors.py \
        [--warp NAME=H.npy ...] > data/facade.json
"""

import json
import sys

import numpy as np
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

STOREYS = ["og2", "og1", "eg"]

# Parts from the nearest to the farthest. Each part has chains of corners
# (x, [top of 2. OG, 2. OG / 1. OG, 1. OG / EG, ground]) and roof surfaces,
# which only hide what lies behind them.
PARTS = [
    (
        "haus-c",
        [
            [
                (745, [470, 508, 546, 584]),
                (972, [614, 652, 692, 732]),
                (1127, [495, 531, 567, 600]),
            ]
        ],
        [[(742, 458), (758, 410), (893, 371), (968, 398), (1040, 430), (1132, 483), (972, 604)]],
    ),
    (
        "haus-b",  # lower front block, south-west and south-east facades
        [
            [
                (553, [303, 351, 399, 440]),
                (690, [386, 436, 486, 535]),
                (850, [312, 358, 404, 450]),
            ]
        ],
        [[(541, 286), (656, 253), (793, 297), (850, 299), (690, 382)]],
    ),
    (
        "haus-b",  # upper rear block, half a storey higher up the slope
        [
            [(667, [233, 273, 313, 353]), (765, [287, 327, 367, 407])],
            [(855, [308, 348, 388, 428]), (963, [273, 313, 353, 393])],
        ],
        [[(653, 220), (798, 186), (965, 262), (963, 277), (855, 309), (793, 303), (667, 235)]],
    ),
    (
        "haus-a",
        [
            [
                (345, [190, 228, 266, 304]),
                (392, [213, 250, 287, 324]),
                (550, [176, 213, 251, 292]),
                (620, [208, 245, 282, 318]),
                (750, [175, 212, 249, 286]),
            ]
        ],
        [],
    ),
]

PENTHOUSE = [
    (760, 418), (848, 474), (908, 442), (980, 467), (1025, 445),
    (1025, 480), (980, 492), (908, 495), (848, 513), (760, 467),
]


def bands(chain):
    result = {key: [] for key in STOREYS}
    for (x0, y0), (x1, y1) in zip(chain, chain[1:]):
        for i, key in enumerate(STOREYS):
            result[key].append(
                Polygon([(x0, y0[i]), (x1, y1[i]), (x1, y1[i + 1]), (x0, y0[i + 1])])
            )
    return result


def storeys():
    shapes = {}
    hidden = Polygon(PENTHOUSE)
    for house, chains, roofs in PARTS:
        floors = shapes.setdefault(house, {key: Polygon() for key in STOREYS})
        seen = []
        for chain in chains:
            for key, polys in bands(chain).items():
                visible = unary_union(polys).difference(hidden)
                floors[key] = unary_union([floors[key], visible])
                seen += polys
        hidden = unary_union([hidden, *seen, *(Polygon(r).buffer(6) for r in roofs)])
    for floors in shapes.values():
        for key in floors:
            floors[key] = floors[key].buffer(0.8).buffer(-0.8)
    shapes["haus-c"]["dg"] = Polygon(PENTHOUSE)
    return shapes


def warp(points, matrix):
    p = np.c_[points, np.ones(len(points))] @ matrix.T
    return p[:, :2] / p[:, 2:]


def path(shape, matrix=None):
    parts = shape.geoms if isinstance(shape, MultiPolygon) else [shape]
    out = []
    for part in parts:
        if part.is_empty or part.area < 30:
            continue
        ring = np.array(part.simplify(0.8).exterior.coords)[:-1]
        if matrix is not None:
            ring = warp(ring, matrix)
        out.append("M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in ring) + "Z")
    return "".join(out)


def main(args):
    frames = {"start": None}
    for arg in args:
        if arg.startswith("--warp"):
            continue
        name, file = arg.split("=")
        frames[name] = np.load(file)
    shapes = storeys()
    out = {"w": 1600, "h": 900, "frames": {}}
    for name, matrix in frames.items():
        out["frames"][name] = {
            house: {key: path(shape, matrix) for key, shape in floors.items()}
            for house, floors in shapes.items()
        }
    json.dump(out, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1:])
