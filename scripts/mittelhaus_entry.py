"""Constrain the fly-in to the large upper opening of the middle house.

The roof terrace in front belongs to the street house. Anchor the approach
on the correct wall and project the curtain take onto the recessed opening
until the lens clears the jambs. All coordinates refer to 1920 x 1080 plates.
"""

import cv2 as cv
import numpy as np
from scipy.interpolate import PchipInterpolator


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


# Left jamb, head height, span, rise across the head and reveal height.
# The last positions are measured directly on the moving curtain take.
cam = PchipInterpolator(
    [0, 13, 27, 40, 54, 65, 72, 76, 79, 81, 82, 83],
    [
        [1035, 416, 105, -40, 102],
        [1002, 426, 129, -46, 124],
        [933, 421, 183, -58, 180],
        [824, 390, 289, -71, 289],
        [679, 340, 487, -72, 494],
        [533, 287, 731, -56, 764],
        [433, 222, 916, -22, 973],
        [351, 137, 1060, 6, 1131],
        [258, 24, 1296, 50, 1406],
        [111, -122, 1565, 78, 1700],
        [-28, -233, 1800, 94, 1950],
        [-230, -380, 2220, 118, 2350],
    ],
    axis=0,
)
# Project the moving interior independently of the masonry.
opening = PchipInterpolator(
    [73, 76, 79, 81, 82, 83],
    [
        [835, 347, 632, -12, 733],
        [700, 230, 850, 6, 952],
        [472, 48, 1196, 57, 1318],
        [164, -95, 1556, 78, 1700],
        [-28, -233, 1800, 94, 1950],
        [-230, -380, 2220, 118, 2350],
    ],
    axis=0,
)


def matrix(row):
    x, y, w, r, h = row
    return np.array([[w, 0, x], [r, h, y], [0, 0, 1.0]])


def poly(im, m, rect, color):
    l, t, r, b = rect
    p = np.array([[l, t, 1], [r, t, 1], [r, b, 1], [l, b, 1]])
    cv.fillConvexPoly(
        im, np.rint((p @ m.T)[:, :2] * 16).astype(np.int32), color, cv.LINE_AA, shift=4
    )


def approach(images):
    base = images[0]
    # Terrain and walls meet at three depth planes. The foreground roof
    # leaves the view below the sill, the roof above flattens as the eye levels.
    yy, xx = np.mgrid[:1080, :1920].astype(np.float32)
    inverse = np.linalg.inv(matrix(cam(0)))
    grain = np.random.default_rng(38).normal(0, 1.3, (1080, 1920)).astype(np.int16)

    def draw(t):
        if t >= 82:
            return images[int(t)]
        m = matrix(cam(t))
        x, y, w, r, h = cam(t)
        strength = ease(t / 65)
        view = m @ inverse
        im = base.copy()
        if t > 0:
            # The near slab moves downward faster than the plane of the facade.
            a, b, c = np.linalg.inv(view)[:2][1]
            z = (yy - y - r * (xx - x) / w) / h
            shift = (
                np.maximum(z - 1.03, 0.0) * strength * 0.22
                + np.maximum(-z - 0.29, 0.0) * 0.145 * strength
            )
            coord0 = (xx - view[0, 2]) / view[0, 0]
            coord1 = a * xx + b * yy + c - 102 * shift
            im = cv.remap(
                base,
                coord0.astype("f"),
                coord1.astype("f"),
                cv.INTER_CUBIC,
                borderMode=cv.BORDER_REPLICATE,
            )
            if w > 320:
                # Fine plaster grain locked to the surface in the wall plane.
                noise = cv.remap(
                    grain,
                    (835 * (xx - x) / w).astype("f"),
                    (835 * z).astype("f"),
                    cv.INTER_LINEAR,
                    borderMode=cv.BORDER_WRAP,
                )
                relief = np.clip(np.rint(noise * ease((w - 320) / 450)), -5, 5).astype(
                    "int16"
                )
                im = cv.add(im, cv.merge([relief] * 3), dtype=cv.CV_8U)
        if t < 8:
            original = im.copy()
        # Stucco, edge highlight, anodized perimeter, shadow, recessed reveal.
        section = [
            (-0.024, -0.025, 1.022, 1.024, (125, 137, 151)),
            (-0.019, -0.02, 1.018, 1.019, (61, 61, 60)),
            (-0.014, -0.014, 1.015, 1.014, (44, 43, 41)),
            (0.012, 0.012, 0.988, 0.986, (74, 73, 70)),
            (0.019, 0.018, 0.98, 0.983, (30, 29, 28)),
        ]
        for l, a, b, c, color in section:
            poly(im, m, (l, a, b, c), color)
        # The curtain comes into focus just behind the dark metal edge.
        s = max(73.0, t)
        crop = matrix(opening(s))
        inset = 0.026 * (1 - ease((t - 77) / 5))
        inner = m @ np.array(
            [[1 - 2 * inset, 0, inset], [0, 1 - 2 * inset, inset], [0, 0, 1]]
        )
        xf = inner @ np.linalg.inv(crop)
        step = min(82, int(s))
        inside = images[step]
        # Subpixel camera positions between consecutive exposures.
        if s > step:

            def project(n):
                motion = inner @ np.linalg.inv(matrix(opening(n)))
                return cv.warpAffine(
                    images[n],
                    motion[:2],
                    (1920, 1080),
                    flags=cv.INTER_CUBIC,
                    borderMode=cv.BORDER_REPLICATE,
                )

            pane = cv.addWeighted(
                project(step), step + 1 - s, project(step + 1), s - step, 0
            )
        else:
            pane = cv.warpAffine(
                inside,
                xf[:2],
                (1920, 1080),
                flags=cv.INTER_CUBIC,
                borderMode=cv.BORDER_REPLICATE,
            )
        mask = np.zeros((1080, 1920), np.uint8)
        poly(mask, inner, (0, 0, 1, 1), 255)
        cv.copyTo(pane, mask, im)
        if t < 8:
            im = cv.addWeighted(original, 1 - ease(t / 8), im, ease(t / 8), 0)
        return im

    return draw
