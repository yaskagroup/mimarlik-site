"""Storey-specific edits of three existing living room cameras.
Coordinates in the 480x270 preview. Render with scripts/outlooks.py.
"""

import cv2 as cv
import numpy as np
from scipy.interpolate import PchipInterpolator


def keys(rows):
    return PchipInterpolator(
        [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 239], rows, axis=0
    )


# Window edges in the three moving shots. Track vertical reveals and jambs
# separately from the outdoor view. Do not paint over the window frame.
garden = keys(
    [
        (173, 233, 236, 311, 318, 340),
        (174, 234, 237, 312, 319, 342),
        (175, 235, 238, 314, 321, 344),
        (177, 237, 240, 316, 323, 346),
        (179, 239, 242, 318, 325, 348),
        (182, 241, 244, 321, 327, 350),
        (184, 243, 246, 324, 330, 354),
        (187, 246, 248, 327, 333, 356),
        (190, 248, 251, 330, 336, 359),
        (192, 250, 253, 332, 339, 362),
        (194, 252, 255, 334, 341, 365),
        (196, 254, 257, 336, 342, 368),
        (197, 254, 257, 337, 343, 370),
    ]
)
street = keys(
    [
        (132, 59, 171, 59, 142, 178, 145, 147),
        (140, 63, 178, 64, 146, 182, 147, 149),
        (146, 69, 184, 70, 151, 187, 150, 154),
        (152, 73, 190, 74, 156, 193, 152, 157),
        (143, 72, 182, 74, 148, 185, 153, 158),
        (128, 70, 170, 72, 135, 173, 155, 159),
        (111, 67, 156, 70, 118, 160, 158, 161),
        (90, 65, 140, 68, 100, 145, 160, 164),
        (70, 62, 124, 65, 81, 129, 164, 166),
        (51, 59, 110, 63, 64, 117, 168, 169),
        (36, 57, 99, 61, 50, 109, 171, 172),
        (24, 56, 90, 60, 42, 101, 174, 174),
        (18, 55, 85, 60, 36, 97, 177, 176),
    ]
)
middle = keys(
    [
        (222, 245, 249, 276, 280, 304, 84, 161, 238, 90, 7),
        (225, 248, 252, 279, 284, 308, 83, 162, 240, 87, 7),
        (228, 251, 256, 283, 288, 312, 82, 163, 242, 85, 7.5),
        (231, 255, 259, 287, 292, 317, 81, 164, 246, 86, 8),
        (234, 258, 262, 291, 296, 321, 80, 165, 248, 84, 8.5),
        (236, 261, 265, 294, 299, 325, 79, 166, 251, 83, 9),
        (239, 264, 269, 298, 303, 329, 78, 167, 254, 82, 9),
        (242, 267, 272, 302, 308, 334, 77, 168, 257, 81, 9.5),
        (246, 272, 277, 307, 313, 340, 76, 169, 260, 79, 10),
        (251, 277, 282, 313, 319, 348, 75, 170, 265, 76, 10.5),
        (254, 281, 286, 318, 325, 354, 74, 171, 269, 74, 11),
        (257, 286, 290, 325, 328, 361, 73, 172, 273, 72, 11.5),
        (259, 287, 293, 326, 332, 363, 72, 173, 275, 71, 12),
    ]
)


def compose(kind, frame, n, level, views):
    # One world-space plate across all panes, including the open leaf.
    p = n / 239
    outlines = []
    if kind == "garten":
        l, a, b, r, s, d = garden(n)
        d += 7 + 4 * p
        top = lambda x: 84 + (x - l) / (r - l) * (1 - 4 * p)
        for left, right, bottom in [(l, a, 140), (b, r, 158), (s, d, 157)]:
            outlines.append(
                [
                    (left, top(left)),
                    (right, top(right)),
                    (right, bottom),
                    (left, bottom),
                ]
            )
        centre = (258 + 38 * p, 119 - (5 if level == 1 else 0))
        width = 239
    elif kind == "strasse":
        l, t, r, u, x, y, b, h = street(n)
        outlines.append(
            [
                (l, t),
                (r, u),
                (y, h + 1),
                (x + 0.47 * (y - x), b + 4),
                (x + 0.44 * (y - x), b),
                (x, b),
            ]
        )
        centre = ((l + r) / 2 + 12 * p, 114)
        width = 239
    elif kind == "mitte":
        l, a, b, r, s, d, t, h, cx, cy, radius = middle(n)
        outlines = [
            [
                (l, t + 1),
                (a, t),
                (a - 2 * p, h),
                (a - 8 - 3 * p, h),
                (a - 5 - 6 * p, 137 + 6 * p),
                (a - 13 - 5 * p, 146 + 6 * p),
                (a - 16 - 6 * p, h - 5),
                (l - 2 * p, h - 5),
            ],
            [(b, t - 2), (r, t - 2), (r - 2 * p, h + 2), (b - 2 * p, h)],
            [(s, t), (d, t - 1), (d - 1 - 3 * p, h), (s - 2 * p, h)],
        ]
        centre = (262 + 51 * p, 120)
        width = 180
    else:
        raise ValueError(kind)
    pts = [np.rint(np.array(poly) * 4).astype(np.int32) for poly in outlines]
    x, y, w, h = cv.boundingRect(np.concatenate(pts))
    mask = np.zeros((h, w), np.uint8)
    for poly in pts:
        cv.fillPoly(mask, [poly - (x, y)], 255, lineType=cv.LINE_AA)
    fg = frame[y : y + h, x : x + w]
    if kind == "garten":
        # Pick up the fine changes in the table and chair contours on every frame.
        blue, green, red = cv.split(fg)
        chair = (
            (np.arange(h)[:, None] + y > 138 * 4)
            & (np.arange(w)[None, :] + x < 4 * (306 + 15 * p))
            & (red.astype(float) > green.astype(float) + 3)
        )
        mask[chair] = 0
        # Back of the sofa, directly below the glazing.
        mask[
            (np.arange(h)[:, None] + y >= 140 * 4)
            & (np.arange(w)[None, :] + x < 4 * (271 - 23 * p))
        ] = 0
    if kind == "mitte":
        # Overhanging pendant and its reflection are in front of the doors.
        rows, cols = np.ogrid[y : y + h, x : x + w]
        lamp = (cols / 4 - cx) ** 2 + (rows / 4 - cy) ** 2 < (radius + 4) ** 2
        chair = (
            (cols / 4 < a)
            & (rows / 4 > 138 + 6 * p)
            & (fg[:, :, 2].astype(float) > fg[:, :, 0] + 4.0)
            & (fg[:, :, 0] < 140)
        )
        mask[chair] = 0
        mask[
            lamp & (fg[:, :, 0] < fg[:, :, 2].astype(float) - 9) & (fg[:, :, 2] > 205)
        ] = 0
    scene = views[level]
    scale = 4 * width / scene.shape[1]
    mat = np.array(
        [
            [scale, 0, centre[0] * 4 - width * 2 - x],
            [0, scale, centre[1] * 4 - scene.shape[0] * scale * 0.5 - y],
        ]
    )
    bg = cv.warpAffine(scene, mat, (w, h), borderMode=cv.BORDER_REFLECT_101)
    bg = cv.GaussianBlur(bg, (0, 0), 1.45)
    bg = cv.convertScaleAbs(bg, alpha=0.86, beta=34 if kind == "garten" else 54)
    alpha = cv.GaussianBlur(mask, (0, 0), 1.35).astype(np.float32)[:, :, None] / 255
    fg[:] = np.rint(fg + alpha * (bg.astype(np.float32) - fg)).astype(np.uint8)
    if kind == "mitte":
        # Follow the dining group. The side door belongs to the roof archive.
        end = round((d + 11) * 4)
        return cv.resize(
            frame[191:875, end - 1216 : end], (1920, 1080), interpolation=cv.INTER_CUBIC
        )
    return frame
