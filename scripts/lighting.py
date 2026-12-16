"""Local lighting correction for the 3005-frame penthouse edit.

Masks follow the photographed surfaces in 512 x 288 reference coordinates.
All weights are continuous on the forward timeline, including for reverse
playback. Never adapt exposure to individual frames or to the viewport.
"""

import cv2 as cv
import numpy as np

_X = np.arange(256, dtype=np.float32)
_Y, _U = np.mgrid[:144, :256].astype(np.float32) * 2 + 1


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def track(keys, t):
    xp, *values = zip(*keys)
    return [np.interp(t, xp, v) for v in values]


def shoulder(pivots, width):
    # Asymptotic highlight rolloff, with separate neutral points to preserve
    # the natural warmth of the paint. No change below the shoulder.
    pivot = np.array(pivots).reshape(1, 1, 3)
    high = np.maximum(_X[:, None, None] - pivot, 0)
    return np.rint(
        np.minimum(_X[:, None, None], pivot) + width * (-np.expm1(-high / width))
    ).astype(np.uint8)


_CUPBOARD = shoulder([117, 128, 139], 35)
_PLASTER = shoulder([93, 108, 120], 19)
_HEADBOARD = shoulder([167, 177, 187], 34)

# The lower cabinet fronts and the stone backsplash are on a different
# plane from the sofa. Follow the worktop as the camera passes to the right.
_KITCHEN = [
    (21.5, 230, 342, 63, 164),
    (22.4, 247, 374, 70, 173),
    (22.8, 260, 380, 68, 183),
    (23.3, 277, 388, 72, 201),
    (24.3, 301, 413, 68, 222),
    (25.0, 303, 426, 62, 232),
    (25.6, 275, 415, 60, 244),
    (26.1, 243, 393, 60, 246),
    (26.5, 220, 390, 64, 250),
    (26.9, 207, 385, 68, 252),
    (27.6, 198, 363, 70, 266),
    (28.2, 183, 337, 68, 288),
    (28.6, 179, 312, 64, 288),
    (28.8, 171, 282, 60, 288),
    (29, 165, 247, 60, 288),
    (29.2, 161, 215, 60, 288),
    (29.4, 158, 187, 60, 288),
    (29.6, 149, 160, 60, 288),
]
# The moving streak on the partition is baked into the source. The bounds
# below follow the left arris and bathroom casing, not the streak.
_WALL = [
    (29.9, 128, 154, 282, 274),
    (30.2, 105, 131, 268, 258),
    (30.4, 91, 121, 256, 252),
    (30.6, 83, 116, 248, 245),
    (30.8, 80, 114, 243, 244),
    (31.2, 77, 110, 238, 242),
    (31.5, 69, 103, 234, 237),
    (31.7, 55, 89, 225, 230),
    (31.9, 33, 70, 211, 219),
    (32, 15, 54, 196, 205),
    (32.1, -7, 32, 177, 194),
    (32.2, -28, 11, 162, 175),
    (32.4, -100, -39, 119, 137),
    (32.6, -130, -90, 67, 89),
]


def blend(img, mask, curve):
    # Limit work to the moving surface. The feather is deliberately wide
    # across dark bordering areas, where the highlight curve is identity.
    bounds = cv.boundingRect((mask > 0.0001).astype(np.uint8))
    x, y, w, h = bounds
    if not w or not h:
        return
    height, width = img.shape[:2]
    sx, sy = width / 256, height / 144
    x1, x2 = max(0, x - 1), min(256, x + w + 1)
    y1, y2 = max(0, y - 1), min(144, y + h + 1)
    roi = img[round(y1 * sy) : round(y2 * sy), round(x1 * sx) : round(x2 * sx)]
    weight = cv.resize(mask[y1:y2, x1:x2].astype(np.float32), roi.shape[1::-1])
    cv.blendLinear(roi, cv.LUT(roi, curve), 1 - weight, weight, dst=roi)


def light(frame, index):
    t = index / 60
    if 21.5 < t < 29.6:
        left, right, top, bottom = track(_KITCHEN, t)
        k = ease(21.5, 22.8, t) * (1 - ease(29.15, 29.6, t))
        mask = ease(left - 12, left + 11, _U) * (1 - ease(right - 7, right + 19, _U))
        mask *= ease(top, top + 32, _Y) * (1 - ease(bottom - 12, bottom + 26, _Y))
        # Keep the foreground sofa and dining table outside this adjustment.
        mask *= 1 - ease(158, 218, _Y) * (1 - ease(left, left + 33, _U)) * (
            1 - ease(26.4, 27.3, t)
        )
        blend(frame, mask * k, _CUPBOARD)
    if 29.9 < t < 32.6:
        a, b, c, d = track(_WALL, t)
        left = a + (b - a) * _Y / 288
        right = c + (d - c) * _Y / 288
        mask = ease(left - 8, left + 1, _U) * (1 - ease(right - 2, right + 9, _U))
        mask *= ease(20, 96, _Y)
        blend(frame, mask * ease(29.9, 30.4, t) * (1 - ease(32.18, 32.6, t)), _PLASTER)
    if 33 < t < 36.8:
        edge = track(
            [
                (33, 220),
                (33.6, 248),
                (34.1, 224),
                (34.7, 186),
                (35.5, 127),
                (36.2, 42),
                (36.8, -30),
            ],
            t,
        )[0]
        mask = (
            (1 - ease(edge, edge + 40, _U))
            * ease(33, 33.9, t)
            * (1 - ease(36, 36.8, t))
        )
        blend(
            frame, mask * ease(40, 85, _Y) * (1 - ease(165, 211, _Y)) * 0.82, _HEADBOARD
        )
    # More reflected daylight in shade. Keep blacks anchored and keep the
    # luminaires white. Ease in before the roof rises, out through the glazing.
    plan = ease(9.2, 13.7, t) * (1 - ease(20.5, 23.6, t))
    room = ease(21.5, 24.2, t) * (1 - ease(36.7, 39.9, t))
    exterior = 1 - ease(9, 14, t) + ease(38.2, 40.4, t)
    fill = 8 * exterior + 12 * plan + 14 * room
    curve = _X + fill * ease(0, 58, _X) * (1 - ease(65, 185, _X))
    curve -= room * 9 * ease(170, 232, _X) * (1 - ease(240, 265, _X))
    return cv.LUT(frame, np.rint(curve).astype(np.uint8))
