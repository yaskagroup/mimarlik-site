"""Video material pass for the authored 1080p interior takes at ca96f53.
Run with an input room directory, a fresh output directory, and filenames.
Tracks are propagated from the middle of each shot in both directions.
"""

import subprocess as sp
import sys
from pathlib import Path

import cv2 as cv
import numpy as np

cv.setNumThreads(2)
W, H = 1920, 1080
# Camera silhouette and lens or monitor, in local full-resolution pixels.
# Every shot has a different viewing direction. Do not colour the table
# or erase the specular rolloff on the controls and rim.
cameras = {
    "01": (
        456,
        882,
        [
            (29, 102),
            (29, 65),
            (36, 33),
            (54, 5),
            (77, 0),
            (93, 7),
            (105, 24),
            (137, 14),
            (149, 24),
            (153, 43),
            (152, 86),
            (110, 96),
            (40, 113),
        ],
        [(44, 68), (103, 55), (104, 96), (44, 110)],
    ),
    "02": (
        856,
        674,
        [
            (51, 58),
            (94, 55),
            (105, 38),
            (129, 34),
            (139, 42),
            (137, 103),
            (98, 103),
            (95, 85),
            (53, 84),
        ],
        [(54, 59), (93, 56), (95, 84), (53, 85)],
    ),
    "11": (
        916,
        858,
        [
            (44, 61),
            (45, 13),
            (56, 5),
            (85, 6),
            (91, 0),
            (120, 1),
            (126, 14),
            (144, 14),
            (151, 30),
            (145, 72),
            (132, 75),
            (124, 106),
            (108, 118),
            (86, 119),
            (72, 108),
            (68, 82),
            (47, 80),
        ],
        [
            (78, 94),
            (81, 81),
            (98, 76),
            (111, 82),
            (119, 97),
            (111, 110),
            (98, 114),
            (84, 108),
        ],
    ),
    "12": (
        708,
        722,
        [
            (70, 75),
            (68, 46),
            (72, 37),
            (83, 34),
            (87, 26),
            (105, 28),
            (110, 36),
            (133, 36),
            (137, 73),
            (111, 80),
            (101, 90),
            (85, 89),
        ],
        [(77, 75), (80, 66), (92, 60), (103, 68), (104, 81), (95, 86), (82, 85)],
    ),
    "13": (
        684,
        706,
        [
            (45, 63),
            (86, 57),
            (92, 45),
            (109, 42),
            (121, 49),
            (122, 103),
            (94, 105),
            (91, 89),
            (44, 94),
        ],
        [(45, 64), (85, 59), (90, 88), (45, 94)],
    ),
    "14": (
        1144,
        774,
        [
            (57, 80),
            (57, 46),
            (73, 41),
            (84, 27),
            (108, 21),
            (121, 31),
            (123, 44),
            (154, 57),
            (157, 72),
            (149, 86),
            (134, 87),
            (99, 76),
            (96, 87),
            (71, 88),
        ],
        [(142, 61), (153, 65), (154, 75), (146, 85), (136, 85), (134, 73)],
    ),
}
# Accent fabric and ceramic pigments in linear-looking display ratios (BGR).
sage = (0.65, 0.74, 0.68)
clay = (0.49, 0.63, 0.83)
indigo = (0.65, 0.57, 0.42)
pine = (0.46, 0.61, 0.42)
objects = {
    "01": [(pine, [161, 181, 166, 179, 175, 180, 176, 204, 162, 205])],
    "02": [(pine, [147, 198, 151, 196, 161, 196, 161, 224, 157, 228, 149, 227])],
    "03": [
        (sage, [216, 118, 232, 120, 258, 118, 254, 141, 218, 146]),
        (
            clay,
            [
                234,
                122,
                246,
                123,
                263,
                122,
                263,
                140,
                266,
                147,
                254,
                145,
                236,
                147,
                238,
                139,
            ],
        ),
    ],
    "11": [
        (
            clay,
            [
                229,
                125,
                241,
                126,
                267,
                124,
                265,
                141,
                268,
                154,
                254,
                151,
                234,
                154,
                236,
                142,
            ],
        )
    ],
    "12": [
        (
            sage,
            [
                220,
                135,
                237,
                137,
                249,
                135,
                248,
                150,
                250,
                160,
                234,
                159,
                219,
                161,
                221,
                150,
            ],
        ),
        (pine, [238, 218, 249, 217, 249, 247, 238, 246]),
    ],
    "13": [
        (clay, [381, 144, 405, 150, 432, 152, 418, 180, 405, 200, 374, 187, 369, 171]),
        (
            sage,
            [
                352,
                151,
                364,
                154,
                381,
                154,
                374,
                170,
                370,
                189,
                358,
                187,
                340,
                178,
                347,
                164,
            ],
        ),
        (pine, [114, 217, 121, 215, 129, 217, 128, 244, 114, 245]),
    ],
    "14": [
        (sage, [135, 139, 157, 139, 175, 136, 173, 170, 143, 178, 141, 160]),
        (
            clay,
            [
                166,
                143,
                185,
                145,
                197,
                142,
                200,
                157,
                205,
                170,
                187,
                173,
                174,
                177,
                171,
                159,
            ],
        ),
    ],
}
# Sparse branches sway against both light and dark backgrounds.
twigs = {
    "01": (146, 124, 66, 57, -21, 1),
    "02": (170, 146, 56, 61, -11, 5),
    "03": (370, 124, 47, 76, 22, 10),
    "11": (167, 158, 128, 96, -66, 0),
    "12": (246, 154, 67, 79, 23, 0),
    "13": (134, 166, 48, 79, -31, 13),
    "14": (348, 154, 41, 68, -9, 15),
}


def paths(unit):
    shapes = []
    if unit in cameras:
        x, y, hull, lens = cameras[unit]
        for kind, poly in [("body", hull), ("lens", lens)]:
            shapes.append((kind, np.float32(poly) + [x, y]))
    if unit == "11":
        shapes.append(
            (indigo, np.float32([(934, 969), (1046, 992), (1046, 1006), (934, 983)]))
        )
    if unit == "12":
        shapes.append(
            (indigo, np.float32([(771, 822), (850, 816), (851, 830), (772, 835)]))
        )
    for pigment, points in objects.get(unit, []):
        shapes.append((pigment, np.float32(points).reshape(-1, 2) * 4))
    if unit == "12":
        shapes.append(
            ("print", np.float32([[305, 32], [357, 18], [357, 126], [305, 121]]) * 4)
        )
    return shapes


def step(gray, nxt, p):
    # Fit a local camera transform from valid neighbours. Regularize each
    # vertex against it, so the paths can turn without jumping to a highlight.
    x, y, w, h = cv.boundingRect(p)
    a, b = max(0, x - 10), max(0, y - 10)
    if a >= W or b >= H or x + w < 0 or y + h < 0:
        return p
    roi = gray[b : min(y + h + 10, H), a : min(x + w + 10, W)]
    keys = cv.goodFeaturesToTrack(roi, 55, 0.008, 6)
    if keys is None:
        return p
    q = keys.reshape(-1, 2) + np.float32([a, b])
    r, s, e = cv.calcOpticalFlowPyrLK(gray, nxt, q, None, winSize=(19, 19), maxLevel=2)
    ok = (s[:, 0] > 0) & (e[:, 0] < 34)
    if ok.sum() < 3:
        return p
    M, _ins = cv.estimateAffinePartial2D(q[ok], r[ok], ransacReprojThreshold=2.7)
    if M is None or not 0.94 < np.linalg.norm(M[0, :2]) < 1.06:
        return p + np.median((r - q)[ok], axis=0)
    guess = cv.transform(p[None], M)[0]
    dest, s, e = cv.calcOpticalFlowPyrLK(
        gray,
        nxt,
        p,
        guess.copy(),
        flags=cv.OPTFLOW_USE_INITIAL_FLOW,
        winSize=(19, 19),
        maxLevel=1,
    )
    good = (s[:, 0] > 0) & (e[:, 0] < 14) & (np.linalg.norm(dest - guess, axis=1) < 3)
    guess[good] += 0.58 * (dest[good] - guess[good])
    return guess


def tracks(src, unit):
    v = cv.VideoCapture(str(src), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 2])
    n = int(v.get(7))
    mid = round((n - 1) / 2)
    times = sorted({0, n - 1, mid, *range(0, n, 4 if n > 100 else 2)})
    gray = []
    for j in range(n):
        v.grab()
        if j in times:
            gray.append(cv.cvtColor(v.retrieve()[1], cv.COLOR_BGR2GRAY))
    v.release()
    anchor = times.index(mid)
    out = []
    for kind, pts in paths(unit):
        p = [None] * len(times)
        p[anchor] = pts.astype("float32")
        for d in [-1, 1]:
            for i in range(anchor + d, len(times) if d > 0 else -1, d):
                p[i] = step(gray[i - d], gray[i], p[i - d])
        vals = np.array(p)
        out.append(
            (
                kind,
                np.stack(
                    [
                        np.interp(np.arange(n), times, z)
                        for z in vals.reshape(len(p), -1).T
                    ],
                    axis=1,
                ).reshape(n, -1, 2),
            )
        )
    return out


# Near foreground branches confuse automatic tracking on the distant sofa.
# Use measured translations at one-second intervals for these cushion covers.
def keyframes(rows, j, n):
    t = (len(rows) - 1) * j / (n - 1)
    k = min(int(t), len(rows) - 2)
    a, b, c, d = np.float32(rows)[[max(k - 1, 0), k, k + 1, min(k + 2, len(rows) - 1)]]
    f = t - k
    return b + 0.5 * f * (
        c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))
    )


def manual(u, k, p, j, n):
    ref = p[len(p) // 2]
    if u == "11" and k == clay:
        return ref + 4 * keyframes([[-11, -5], [-7, -3], [0, 0], [8, 0], [14, 0]], j, n)
    if u == "12" and k == sage:
        return ref + 4 * keyframes([[6, -3], [3, -1], [0, 0], [-3, 0], [-7, 0]], j, n)
    if u == "13" and k == clay:
        return 4 * keyframes(
            [
                [
                    [366, 140],
                    [385, 144],
                    [406, 147],
                    [398, 158],
                    [387, 170],
                    [375, 171],
                    [358, 173],
                    [362, 151],
                ],
                [
                    [374, 141],
                    [396, 147],
                    [417, 149],
                    [410, 160],
                    [399, 169],
                    [387, 176],
                    [364, 181],
                    [369, 156],
                ],
                [
                    [382, 145],
                    [405, 151],
                    [431, 154],
                    [419, 174],
                    [406, 198],
                    [393, 192],
                    [373, 184],
                    [378, 161],
                ],
                [
                    [391, 146],
                    [418, 153],
                    [448, 158],
                    [436, 178],
                    [427, 211],
                    [407, 204],
                    [382, 193],
                    [386, 167],
                ],
                [
                    [396, 149],
                    [421, 156],
                    [458, 160],
                    [445, 183],
                    [434, 216],
                    [415, 209],
                    [387, 198],
                    [392, 170],
                ],
            ],
            j,
            n,
        )
    if u == "13" and k == sage:
        return (
            ref
            + 4
            * keyframes(
                [
                    [-17, -4, 0.87],
                    [-10, -3, 0.92],
                    [0, 0, 1],
                    [11, 3, 1.08],
                    [19, 5, 1.1],
                ],
                j,
                n,
            )[:2]
            + (ref - [1520, 680]) * (keyframes([0.87, 0.92, 1, 1.08, 1.1], j, n) - 1)
        )
    if u == "14" and k in ("body", "lens"):
        dest = keyframes(
            [
                [1244, 781],
                [1245, 787],
                [1245, 796],
                [1245, 810],
                [1243, 825],
                [1238, 840],
                [1234, 854],
                [1226, 864],
                [1220, 870],
            ],
            j,
            n,
        )
        return (ref - [1243, 825]) * (0.925 + 0.15 * j / (n - 1)) + dest
    return p[j]


def pigment(im, kind, p):
    x, y, w, h = cv.boundingRect(p.astype("float32"))
    x0, y0 = max(x - 13, 0), max(y - 13, 0)
    roi = im[y0 : max(0, y + h + 13), x0 : max(0, x + w + 13)]
    if roi.size == 0:
        return
    pts = (p - [x0, y0]).astype("float32")
    m = np.zeros(roi.shape[:2], "uint8")
    cv.fillPoly(
        m, [np.rint(pts * 8).astype("int32")], 255, lineType=cv.LINE_AA, shift=3
    )
    base = roi.astype("float32")
    Y = cv.cvtColor(base, cv.COLOR_BGR2GRAY)[:, :, None]
    if kind == "print":
        # Original pigment shapes on the existing framed canvas.
        yy, xx = np.indices((400, 270))
        ink = np.full((400, 270, 3), [0.8, 0.96, 1.07], np.float32)
        ink[(xx - 160) ** 2 + (yy - 124) ** 2 < 74**2] = [0.29, 0.50, 0.85]
        ink[yy > 238 + 33 * np.sin(0.021 * xx)] = [0.47, 0.60, 0.57]
        ink[yy > 296 - 40 * np.cos(0.017 * xx)] = [0.32, 0.36, 0.29]
        ink[yy > 353 + 19 * np.cos(0.024 * xx)] = [0.21, 0.23, 0.20]
        M = cv.getPerspectiveTransform(
            np.float32([[0, 0], [269, 0], [269, 399], [0, 399]]), pts
        )
        dst = base * cv.warpPerspective(
            ink, M, m.shape[::-1], borderMode=cv.BORDER_REPLICATE
        )
        blur = 1.5
    elif kind in ("body", "lens"):
        # Graphite finish, protected highlights and blue-black optical glass.
        blur = 1.25 if kind == "lens" else 1.65
        if kind == "body":
            dst = (
                10
                + Y * np.float32([0.255, 0.228, 0.201])
                + np.maximum(Y - 213, 0) * 1.7
            )
        else:
            dst = Y * np.float32([0.46, 0.35, 0.27]) + np.float32([5, 3, 1])
            if w < 80 and h > 25:
                dst += (
                    np.array([19, 12, 2], np.float32)
                    * np.linspace(1, 0, len(roi), dtype="float32")[:, None, None]
                )
    else:
        blur = max(2, min(w, h) * 0.026)
        dst = base * np.float32(kind) + np.maximum(Y - 193, 0) * 0.36
    alpha = cv.GaussianBlur(m, (0, 0), blur).astype("float32")[:, :, None] / 255
    roi[:] = np.clip(base + (dst - base) * alpha + 0.5, 0, 255).astype("uint8")


def plaster(im):
    # The sunlit wedge joins the top border. Follow its moving lower edge,
    # excluding the pendant, dark window trims and the adjoining cabinets.
    patch = im[:196]
    y = cv.cvtColor(patch, cv.COLOR_BGR2GRAY)
    count, labels, stats, _ = cv.connectedComponentsWithStats(np.uint8(y > 221))
    for k in range(1, count):
        _left, top, _width, height, area = stats[k]
        if top or area < 40 or height >= 196:
            continue
        m = np.uint8(labels == k)
        d = cv.distanceTransform(m, cv.DIST_L2, 3)
        plaster = (
            np.float32([146, 157, 168])
            + (13 * (1 - np.exp(-d / 36)) + np.linspace(0, 6, W, dtype=np.float32))[
                ..., None
            ]
        )
        alpha = cv.GaussianBlur(
            cv.dilate(m, np.ones((3, 3), np.uint8)).astype("float32"), (5, 5), 1
        )[..., None]
        patch[:] = np.rint(patch * (1 - alpha) + plaster * alpha)
    # Shade the upper reveal beyond the door under the existing soffit.
    roi = im[70:375, 610:985]
    y = cv.cvtColor(roi, cv.COLOR_BGR2GRAY)
    alpha = np.clip((y.astype("float32") - 207) / 27, 0, 1)[..., None]
    roi[:] = np.rint(
        roi * (1 - alpha)
        + alpha
        * (np.float32([167, 180, 190]) + 0.22 * (y[..., None].astype("float32") - 228))
    )


def finish(im, u, j, n, tracks):
    if u == "dining":
        plaster(im)
    # Soft shoulder for the sun and crisp local separation in linen and wood.
    lut = np.interp(
        np.arange(256),
        [0, 22, 66, 137, 182, 220, 242, 255],
        [4, 22, 61, 134, 184, 218, 236, 247],
    )
    im = cv.LUT(im, np.rint(lut).astype("uint8"))
    if u in twigs:
        x, y, w, h, dx, dy = twigs[u]
        t = j / (n - 1)
        t = (0.29 * t + 0.71 * t * t * (3 - 2 * t)) * 2 - 1
        x += dx * t
        y += dy * t
        x0, y0 = max(0, int(x - w) * 4), max(0, int(y - h) * 4)
        roi = im[y0 : int(y + h) * 4, x0 : int(x + w) * 4]
        l = cv.cvtColor(roi, cv.COLOR_BGR2GRAY)
        Y = l.astype("float32")
        edges = cv.GaussianBlur(l, (15, 15), 3).astype("float32") - Y
        yy, xx = np.ogrid[: len(l), : l.shape[1]]
        env = np.clip(
            3
            * (
                1
                - ((xx + x0 - x * 4) / (w * 4)) ** 2
                - ((yy + y0 - y * 4) / (h * 4)) ** 2
            ),
            0,
            1,
        ).astype("float32")
        mask = (
            env * np.clip((np.abs(edges) - 4) / 14, 0, 1) * np.clip((Y - 29) / 48, 0, 1)
        )
        mask *= np.clip((232 - Y) / 42, 0, 1)
        # A straight curtain fold or a tabletop edge has one dominant
        # gradient. Small overlapping leaves have detail on both axes.
        detail = cv.cornerMinEigenVal(l, 9, ksize=3)
        mask *= np.clip((detail - 0.00025) * 520, 0, 1)
        delta = mask[..., None] * np.float32([-26, 3, -21])
        roi[:] = cv.add(roi, delta, dtype=cv.CV_8U)
    for kind, path in tracks:
        p = manual(u, kind, path, j, n)
        if u == "14" and kind in ("body", "lens"):
            # The leaves cross in front of the lens from the right.
            # Reduce the grade in the high-frequency area of crossing leaves.
            roi = im[670:, 1080:1380]
            before = roi.copy()
            pigment(im, kind, p)
            y = cv.cvtColor(before, cv.COLOR_BGR2GRAY)
            gate = np.clip((j / (n - 1) - 0.30) * 6, 0, 1)
            leaf = cv.GaussianBlur(
                np.float32(cv.cornerMinEigenVal(y, 7) > 0.0015), (19, 19), 5
            )
            alpha = np.minimum(0.78, gate * leaf * 1.3)[:, :, None]
            roi[:] = np.rint(alpha * before + (1 - alpha) * roi)
        else:
            pigment(im, kind, p)
    return cv.addWeighted(im, 1.36, cv.GaussianBlur(im, (5, 5), 1.15), -0.36, 0)


def render(src, dst, track):
    unit = src.name[:2] if "living" in src.name else "dining"
    v = cv.VideoCapture(str(src), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 2])
    n, fps = int(v.get(7)), int(v.get(5))
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-filter_threads",
        "2",
        "-f",
        "rawvideo",
        "-s",
        "1920x1080",
        "-pix_fmt",
        "bgr24",
        "-framerate",
        str(fps),
        "-i",
        "-",
        "-an",
        "-vf",
        "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
        "-c:v",
        "libx264",
        "-threads",
        "4",
        "-preset",
        "fast",
        "-crf",
        "14",
        "-maxrate",
        "16M",
        "-bufsize",
        "20M",
        "-g",
        str(fps),
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-movflags",
        "+faststart",
        dst,
    ]
    # OpenCV usually decodes limited-range BT.709 into a BT.601 RGB array.
    # Explicit matrix conversion keeps the approved furniture colours intact.
    v.release()
    with (
        sp.Popen(
            [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-threads",
                "2",
                "-filter_threads",
                "2",
                "-i",
                src,
                "-vf",
                "scale=in_color_matrix=bt709",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "bgr24",
                "-",
            ],
            stdout=sp.PIPE,
        ) as raw,
        sp.Popen(cmd, stdin=sp.PIPE) as proc,
    ):
        for j in range(n):
            image = (
                np.frombuffer(raw.stdout.read(W * H * 3), np.uint8)
                .reshape(H, W, 3)
                .copy()
            )
            proc.stdin.write(finish(image, unit, j, n, track))
    assert raw.returncode == proc.returncode == 0
    print(src.name, n, flush=True)


if __name__ == "__main__":
    source, target = map(Path, sys.argv[1:3])
    assert source.resolve() != target.resolve()
    target.mkdir(exist_ok=True, parents=True)
    cache = {}
    for name in sys.argv[3:]:
        u = name[:2]
        if "dining" in name:
            track = []
        else:
            if u not in cache:
                cache[u] = tracks(source / name, u)
            track = cache[u]
        render(source / name, target / name, track)
