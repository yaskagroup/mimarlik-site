"""Shot-specific lighting and ceiling repair, before motion interpolation."""

import cv2 as cv
import numpy as np

# Foliage centres in quarter-resolution camera space at 1 second intervals.
pots = {
    1: [
        ([155, 149, 137, 123, 115], [120, 121, 126, 131, 135], 58, 58),
        ([211, 211, 212, 214, 215], [84, 86, 88, 88, 87], 19, 16),
    ],
    2: [
        ([192, 181, 164, 147, 144], [127, 131, 137, 151, 155], 47, 65),
        ([236, 246, 269, 292, 314], [119, 117, 117, 115, 115], 14, 18),
    ],
    3: [
        ([362, 363, 370, 399, 421], [119, 124, 130, 137, 144], 49, 67),
        ([445, 453, 471, 493, 524], [141, 143, 146, 147, 150], 18, 19),
    ],
}
x, y = np.meshgrid(np.arange(480, dtype=np.float32), np.arange(270, dtype=np.float32))


def ramp(v):
    return np.clip(v, 0.0, 1.0)


def ceiling(img, unit):
    # Follow the two sloping edges of the missing plaster in the top 82 rows.
    # Reject anything disconnected from the upper border, including lamps.
    if unit == 1:
        return
    x0, x1 = (630, 1610) if unit == 2 else (295, 1370)
    roi = img[:92, x0:x1]
    gray = cv.cvtColor(roi, cv.COLOR_BGR2GRAY)
    sky = (gray > 218).astype("uint8")
    n, labels, stats, _ = cv.connectedComponentsWithStats(sky)
    for idx in range(1, n):
        left, top, width, h, area = stats[idx]
        if top or area < 100 or width < 40 or h >= 90:
            continue
        if unit == 3 and left + x0 > 782:
            continue
        mask = (labels == idx).astype("uint8")
        # Mild ambient occlusion alongside the wall. Include the encoded
        # antialias fringe to avoid leaving a sparkling white outline.
        d = cv.distanceTransform(mask, cv.DIST_L2, 3)
        light = 12 * (1 - np.exp(-d / 23)) + np.linspace(
            -2.0, 5.0, roi.shape[1], dtype=np.float32
        )
        plaster = np.array([151, 161, 171], np.float32) + light[:, :, None]
        alpha = cv.GaussianBlur(
            cv.dilate(mask, np.ones((5, 5), np.uint8)).astype(np.float32), (7, 7), 1
        )[:, :, None]
        roi[:] = np.rint(roi * (1 - alpha) + plaster * alpha)


def grade(img, unit, j):
    img = img.copy()
    ceiling(img, unit)
    small = cv.resize(img, (480, 270), interpolation=cv.INTER_AREA)
    b, g, r = [a.astype(np.float32) for a in cv.split(small)]
    luma = cv.cvtColor(small, cv.COLOR_BGR2GRAY).astype(np.float32)
    # Interior midtones are nearly monochrome. Separate honey oak, cool
    # shadows, warm grazing light and the greenery visible through the glass.
    wood = ramp((r - b - 23) / 30) * ramp((y - 124) / 45)
    trees = ramp((g - b - 2) / 10) * ramp((g - r + 3) / 8)
    softness = cv.GaussianBlur(luma, (0, 0), 6)
    detail = np.clip((luma - softness) * 0.24, -8, 8)
    light = (
        np.interp(
            luma,
            [0, 18, 65, 108, 156, 189, 219, 239, 255],
            [1, 12, 45, 84, 137, 191, 229, 245, 252],
        ).astype(np.float32)
        - luma
    )
    edge = ramp((luma - 20) / 40) * ramp((251 - luma) / 40)
    glow = (ramp((softness - 170) / 51) * 10 - 4) * edge
    lift = (
        light + detail + edge * (2 - 8 * ((x - 245) / 240) ** 2 - 5 * wood - 9 * trees)
    )
    gain = 0.25 * wood + 1.04 * trees
    shade = lift + gain * (b - luma) - glow * 0.88 + 3 * edge
    mid = lift + gain * (g - luma) - wood * 2 + 1 * edge
    sun = lift + gain * (r - luma) + glow + 3 * edge
    # Restore leaf colour only on the fine tonal features inside each crown.
    leaf = np.zeros_like(x)
    for xs, ys, w, h in pots[unit]:
        cx, cy = (np.interp(j, [0, 24, 48, 72, 95], v) for v in [xs, ys])
        envelope = ramp((1 - ((x - cx) / w) ** 2 - ((y - cy) / h) ** 2) * 3)
        leaf = np.maximum(leaf, envelope)
    leaf *= (
        ramp((softness - luma - 3) / 18)
        * ramp((luma - 20) / 45)
        * ramp((22 - r + b) / 10)
    )
    delta = cv.merge((shade - 29 * leaf, mid + 8 * leaf, sun - 23 * leaf))
    delta = cv.GaussianBlur(delta, (3, 3), 0.58)
    out = cv.add(img, cv.resize(delta, (1920, 1080)), dtype=cv.CV_8U)
    return cv.addWeighted(out, 1.22, cv.GaussianBlur(out, (5, 5), 1.2), -0.22, 0)
