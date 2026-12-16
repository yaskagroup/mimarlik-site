"""Occlusion-aware interpolation for the last sliding door in film.mp4."""

import cv2 as cv
import numpy as np

# Position of both jambs (outside, inside, inside, outside) at scanline
# 372 of the original 1080p frames. The profiles move several times faster
# than the garden. Optical flow alone drags the garden along with them.
FIRST = 980
TRACK = np.array(
    [
        (737, 801, 1170, 1217),
        (720, 790, 1187, 1239),
        (701, 777, 1208, 1264),
        (678, 762, 1232, 1293),
        (648, 745, 1260, 1328),
        (616, 722, 1259, 1370),
        (578, 696, 1292, 1415),
        (527, 662, 1328, 1470),
        (460, 613, 1373, 1541),
        (374, 552, 1425, 1624),
        (266, 510, 1489, 1736),
        (119, 424, 1573, 1885),
        (-81, 316, 1684, 2085),
        (-342, 173, 1847, 2340),
        (-700, -65, 2095, 2700),
    ],
    dtype=np.float32,
)
LAST = FIRST + len(TRACK) - 1


def jambs(i):
    pos = TRACK[i - FIRST]
    # The uprights converge slightly towards the top of the frame.
    dy = np.arange(1080, dtype=np.float32)[:, None] - 372
    slope = np.interp(i, [980, 984, 988, 993, 994], [0.016, 0.02, 0.034, 0.046, 0.055])
    return (pos + dy * np.array([slope, slope, -0.044, -0.066], np.float32)).T[
        :, :, None
    ]


def window(left, right, frame, i, k, grid):
    k = float(k)
    x, y = grid[:, :, 0], grid[:, :, 1]
    a, b = jambs(i), jambs(i + 1)
    current = a + (b - a) * k
    for side in [0, 1]:
        order = [0, 1] if not side else [3, 2]
        outer, inner = current[order]
        sign = 1 if not side else -1
        # Work only on the strip swept by the upright. On the terrace side
        # only the later exposure sees newly revealed pixels. On the other
        # side use the earlier exposure, before the jamb covered the glass.
        lo = max(0, int(min(a[order].min(), b[order].min())) - 45)
        hi = min(1920, int(max(a[order].max(), b[order].max())) + 45)
        X, Y = x[:, lo:hi], y[:, lo:hi]
        outside = sign * (outer - X)
        inside = sign * (X - inner)
        revealed = sign * (X - a[order[1]]) < 28
        covered = sign * (b[order[0]] - X) < 28
        dst = frame[:, lo:hi]
        for src, coords, is_new in [(left, a, False), (right, b, True)]:
            p, q = coords[order]
            # Perspective on the metal and handles, with a separate motion
            # field for the distant railing. Keep edge pixels on the metal.
            u = (X - outer) / (inner - outer)
            sx = p + u * (q - p)
            sy = 430 + (Y - 430) * (q - p) / (inner - outer)
            metal = (outside <= 2) & (inside <= 2)
            if is_new:
                mask = (inside > 2) & revealed
                # Parallax of the floor increases below the horizon.
                shift = np.clip((Y - 430) * 0.00005, 0, 0.035) * (1 - k)
                bx = X + (X - 920) * shift
                sx = np.where(mask, np.maximum(3, sign * (bx - q)) * sign + q, sx)
            else:
                mask = (outside > 2) & covered
                sx = np.where(mask, p - sign * np.maximum(3, sign * (p - X)), sx)
            sy = np.where(mask, Y + (Y - 430) * shift if is_new else Y, sy)
            if is_new == (k >= 0.5 and i < LAST - 1):
                mask |= metal
            pixels = cv.remap(
                src, sx, sy, cv.INTER_CUBIC, borderMode=cv.BORDER_REPLICATE
            )
            cv.copyTo(pixels, mask.astype(np.uint8), dst)
        # Antialias just the profile boundaries to avoid a staircase on
        # diagonals. No temporal averaging of the terrace and the door.
        border = np.minimum(np.abs(outside - 2), np.abs(inside - 2)) < 4
        cv.copyTo(cv.GaussianBlur(dst, (7, 3), 1.25), border.astype(np.uint8), dst)
    return frame


def clarity(frame, at):
    # Restore local contrast in the glazing without altering the highlights
    # outside. Avoid a sudden grade change at either end of the door shot.
    gain = min(1.0, (at - 965) / 14, (1006 - at) / 12)
    if gain <= 0:
        return frame
    low = cv.resize(frame, (240, 135), interpolation=cv.INTER_AREA)
    base = cv.resize(
        cv.GaussianBlur(low, (0, 0), 3), (1920, 1080), interpolation=cv.INTER_LINEAR
    )
    out = cv.addWeighted(frame, 1 + 0.135 * gain, base, -0.135 * gain, 0)
    return cv.addWeighted(
        out, 1 + 0.28 * gain, cv.GaussianBlur(out, (5, 5), 1.25), -0.28 * gain, 0
    )
