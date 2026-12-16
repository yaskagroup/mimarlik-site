"""Composite representative storey views into the existing room footage.
Run from repository root: uv run --with opencv-python-headless --with scipy python scripts/outlooks.py
The views illustrate height. They do not survey the sightlines of individual flats.
"""

import sys
import subprocess
from pathlib import Path

import cv2 as cv
import numpy as np
from scipy.interpolate import PchipInterpolator

cv.setNumThreads(2)
rooms = Path("media/rooms")
ticks = [0, 40, 80, 120, 160, 200, 239]


def source(name, index, box):
    cap = cv.VideoCapture(str(name))
    cap.set(cv.CAP_PROP_POS_FRAMES, index)
    ok, frame = cap.read()
    if not ok:
        raise IOError(name)
    x, y, w, h = [2 * i for i in box]
    return frame[y : y + h, x : x + w]


# Use the project's own filmed garden, tree canopy and elevated neighbourhood.
# Keep the same horizon within each room as the window moves across the lens.
views = [
    source(rooms / "room-dining.mp4", 0, (882, 100, 76, 350)),
    source(rooms / "room-balcony.mp4", 239, (412, 26, 545, 245)),
    source("media/sections/tour.mp4", 69, (164, 44, 521, 303)),
]


yard = source(rooms / "room-kitchen.mp4", 0, (662, 105, 265, 155))


def track(*keys):
    return PchipInterpolator(ticks, keys, axis=0)


# Window reveals measured at half resolution, including kitchen island occlusion.
dining = track(
    (559, 607, 563),
    (568, 616, 578),
    (577, 625, 591),
    (586, 634, 606),
    (596, 643, 619),
    (604, 651, 632),
    (609, 657, 640),
)
kitchen = track(
    (654, 100, 937, 58),
    (665, 94, 957, 51),
    (672, 87, 979, 44),
    (682, 82, 998, 30),
    (686, 76, 1015, 20),
    (682, 69, 1029, 12),
    (678, 66, 1035, 4),
)
hall = track(
    (463, 481, 135, 279),
    (388, 405, 135, 289),
    (371, 397, 131, 300),
    (378, 423, 126, 312),
    (371, 441, 122, 322),
    (371, 446, 119, 327),
    (385, 461, 116, 326),
)
living = track(
    (346, 466, 473, 621, 167, 170),
    (351, 470, 477, 628, 167, 169),
    (359, 476, 483, 635, 167, 168),
    (369, 486, 493, 647, 167, 166),
    (380, 495, 502, 657, 168, 164),
    (389, 504, 511, 669, 168, 162),
    (395, 509, 516, 674, 169, 161),
)
bed = track(
    (495, 114, 125),
    (499, 120, 117),
    (501, 118, 112),
    (504, 125, 101),
    (507, 133, 89),
    (510, 140, 77),
    (512, 146, 69),
)


main_window = track(
    (628, 44, 707, 22, 676, 324, 613, 299),
    (657, 40, 742, 13, 704, 341, 638, 313),
    (692, 33, 771, 6, 727, 350, 663, 320),
    (714, 28, 789, 3, 740, 359, 681, 330),
    (723, 32, 794, 8, 746, 359, 691, 331),
    (728, 38, 801, 12, 752, 356, 699, 328),
    (739, 40, 813, 15, 763, 354, 705, 326),
)


def pane(image, polygon, level, centre, width, offset=0.5, glow=34, feather=2.6):
    # Only the opening is replaced. Frame, mullions and foreground furniture
    # stay in the original footage. Track the view independently for parallax.
    pts = np.rint(np.array(polygon) * 2).astype("int32")
    x, y, w, h = cv.boundingRect(pts)
    x0, y0, x1, y1 = (
        max(0, x - 8),
        max(0, y - 8),
        min(1920, x + w + 8),
        min(1080, y + h + 8),
    )
    crop = image[y0:y1, x0:x1]
    if not crop.size:
        return
    dest = np.zeros(crop.shape[:2], np.uint8)
    cv.fillPoly(dest, [pts - [np.int32(x0), np.int32(y0)]], 255, lineType=cv.LINE_AA)
    alpha = cv.GaussianBlur(dest, (0, 0), feather).astype(np.float32)[:, :, None] / 255
    ref = yard if level == 0 and width > 300 else views[level]
    scale = width * 2 / ref.shape[1]
    matrix = np.array(
        [
            [scale, 0, centre[0] * 2 - x0 - width],
            [0, scale, centre[1] * 2 - y0 - ref.shape[0] * scale * offset],
        ]
    )
    exterior = cv.warpAffine(
        ref,
        matrix,
        (x1 - x0, y1 - y0),
        flags=cv.INTER_LINEAR,
        borderMode=cv.BORDER_REPLICATE,
    )
    exterior = cv.GaussianBlur(exterior, (0, 0), 2.5)
    exterior = cv.convertScaleAbs(exterior, alpha=0.91, beta=glow)
    crop[:] = np.round(crop + alpha * (exterior.astype(np.float32) - crop)).astype(
        "uint8"
    )


def composite(kind, frame, n, level):
    p = n / 239
    if kind == "dining":
        l, r, bar = dining(n)
        pane(
            frame,
            [(l, 196), (r, 196), (r, 333), (bar, 333), (bar, 289), (l, 287)],
            level,
            (l + 19 - 13 * p, 267),
            350 if level == 1 else 298,
            0.60,
            46,
        )
        # Reframe the dolly to keep the side garden door out of the entire take.
        frame = cv.resize(
            frame[142:970, :1472], (1920, 1080), interpolation=cv.INTER_CUBIC
        )
    elif kind == "kitchen":
        l, t, r, b = kitchen(n)
        pane(
            frame,
            [(l, t), (r, b), (r - 2, 267 + 4 * p), (l, 261)],
            level,
            (805 + 12 * p, 160),
            505 + 65 * p,
            0.54,
            40,
        )
    elif kind == "hall":
        l, r, t, b = hall(n)
        pane(
            frame,
            [(l, t), (r, t), (r + 1, b), (l + 5 * p, b)],
            level,
            (r - 41, 218),
            [76, 580, 468][level],
            0.54,
            68,
            3.5,
        )
        # Exclude the opposite reflection in the hallway mirror.
        frame = cv.resize(
            frame[90:990, 320:], (1920, 1080), interpolation=cv.INTER_CUBIC
        )
    elif kind == "living":
        l, a, b, r, t, u = living(n)
        # Protect the sofa back, dining table and centre post.
        for poly in [
            [(l, t), (a, t - 1), (a, 278), (l, 278)],
            [(b, t - 1), (r, u), (r, 277), (b, 277)],
        ]:
            pane(
                frame,
                poly,
                level,
                (486 + 26 * p, 222),
                407,
                0.54,
                30 if not level else 42,
                3.2,
            )
    elif kind == "main":
        polygon = main_window(n).reshape(-1, 2)
        pane(frame, polygon, level, (657 + 95 * p, 183), 759, 0.52, 68, 5)
        frame = cv.resize(
            frame[40:940, :1600], (1920, 1080), interpolation=cv.INTER_CUBIC
        )
    elif kind == "bed":
        l, w, t = bed(n)
        # Clip against the sliding door edge while the bedroom is revealed.
        if n < 26:
            return frame
        if n < 70:
            row = frame[260:490, int(l * 2) : int((l + w) * 2), 1]
            inside = np.where(row.mean(axis=0) > 148)[0]
            if not len(inside):
                return frame
            w = min(w, inside[-1] / 2)
            if w < 1:
                return frame
        pane(
            frame,
            [(l, t), (l + w, t - 8 * w / 140), (l + w, 273), (l, 273)],
            level,
            (522 + 20 * p, 187),
            444 + 72 * p,
            0.53,
            54,
            2.4,
        )
    return frame


def render(kind, name, levels):
    cap = cv.VideoCapture(str(rooms / (name + ".mp4")))
    streams = {}
    for level in levels:
        base = rooms / f"{kind}-{['eg', 'og1', 'og2'][level]}"
        streams[level] = (
            base,
            subprocess.Popen(
                [
                    "ffmpeg",
                    "-loglevel",
                    "error",
                    "-y",
                    "-f",
                    "rawvideo",
                    "-s",
                    "1920x1080",
                    "-r",
                    "60",
                    "-pix_fmt",
                    "bgr24",
                    "-i",
                    "-",
                    "-an",
                    "-c:v",
                    "libx264",
                    "-threads",
                    "3",
                    "-preset",
                    "fast",
                    "-crf",
                    "16",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    str(base.with_suffix(".mp4")),
                ],
                stdin=subprocess.PIPE,
            ),
        )
    for n in range(240):
        ok, frame = cap.read()
        if not ok:
            raise IOError(name)
        for level, (base, process) in streams.items():
            result = composite(kind, frame.copy(), n, level)
            if n == 0:
                cv.imwrite(
                    str(base.with_suffix(".webp")),
                    result,
                    [cv.IMWRITE_WEBP_QUALITY, 90],
                )
            process.stdin.write(result.tobytes())
    for base, process in streams.values():
        process.stdin.close()
        if process.wait():
            raise IOError(base)


if __name__ == "__main__":
    for kind, name, levels in [
        ("dining", "room-dining", [1, 2]),
        ("kitchen", "room-kitchen", [1, 2]),
        ("hall", "project-hall", [0, 1]),
        ("living", "room-living", [0, 2]),
        ("bed", "room-bed2", [1, 2]),
        ("main", "project-bed", [1]),
    ]:
        if len(sys.argv) == 1 or kind in sys.argv:
            render(kind, name, levels)
