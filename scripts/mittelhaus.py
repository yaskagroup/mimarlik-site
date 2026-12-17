"""Conform the second apartment and street takes. Run after window_trim.py.
uv run --with scipy --with opencv-python-headless scripts/mittelhaus.py PLATES TAKES OUTPUT SCRATCH
PLATES contains the anthracite masters. TAKES contains clip0..6.mp4.
"""

import subprocess as sp
import sys
from pathlib import Path

import cv2 as cv
import numpy as np
from garden_motion import H, W, conform
from mittelhaus_entry import approach
from window_trim import STRIDE, ff

plates, takes, out, work = map(Path, sys.argv[1:5])
out.mkdir(exist_ok=True, parents=True)
work.mkdir(exist_ok=True, parents=True)
cv.setNumThreads(3)
rooms = Path("media/source/rooms")
film = plates / "film-forward.mp4"
# Intervals (exclude last frame so each meeting point appears once).
shots = [
    ("out", takes / "clip0.mp4", 120, 300),
    ("enter", takes / "clip1.mp4", 120, 300),
    ("living", rooms / "12-living.mp4", 48, 98),
    ("table", takes / "clip2.mp4", 72, 180),
    ("dining", rooms / "12-dining-2.mp4", 48, 97),
    ("cook", takes / "clip3.mp4", 72, 180),
    ("kitchen", rooms / "12-kitchen.mp4", 48, 98),
    ("sleep", takes / "clip4.mp4", 72, 180),
    ("bed", rooms / "12-bed.mp4", 48, 97),
    ("terrace", takes / "clip5.mp4", 120, 300),
    ("street", takes / "clip6.mp4", 240, 600),
]
assert sum(s[3] for s in shots[:-1]) == 4200 - 2370
raw = ["-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "1920x1080", "-r", "60"]


def frame(path, i=0):
    cap = cv.VideoCapture(str(path))
    cap.set(1, i)
    ok, a = cap.read()
    cap.release()
    if not ok:
        raise OSError(path)
    return a


def ease(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def align(images, goal):
    # Ease the final half second onto the reference perspective. Use the
    # endpoint's displacement field, never an opacity transition between shots.
    def gray(im):
        return cv.cvtColor(cv.resize(im, (960, 540)), cv.COLOR_BGR2GRAY)

    dis = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
    dis.setFinestScale(0)
    flow = dis.calc(gray(goal), gray(images[-1]), None)
    flow = cv.GaussianBlur(np.clip(flow, -36, 36), (0, 0), 2.5)
    delta = cv.resize(flow, (W, H)) * 2
    grid = np.stack(np.meshgrid(np.arange(W), np.arange(H)), -1).astype(np.float32)
    for j in range(13):
        xy = grid + delta * float(ease(1 - j / 13))
        images[-j - 1] = cv.remap(
            images[-j - 1], xy, None, cv.INTER_CUBIC, borderMode=cv.BORDER_REPLICATE
        )
    images[-1] = goal


def street_camera(im, t):
    # Keep the road's vanishing point on the right third. Ease out of the
    # balcony, follow the carriageway, then turn to the facade before the return.
    v = ease(t / 0.32) * ease((1 - t) / 0.31)
    zoom = 1 + 0.205 * v
    anchor = 1 - 0.22 * ease((t - 0.57) / 0.37)
    x = W * (1 - zoom) * anchor
    y = H * (1 - zoom) * (0.52 + 0.32 * ease(t / 0.52))
    return cv.warpAffine(
        im,
        np.array([[zoom, 0, x], [0, zoom, y]]),
        (W, H),
        flags=cv.INTER_CUBIC,
        borderMode=cv.BORDER_REPLICATE,
    )


def take(i):
    name, path, length, count = shots[i]
    dest = work / (name + ".yuv")
    if dest.exists() and dest.stat().st_size == count * STRIDE:
        return
    print("Preparing", name, flush=True)
    cap = cv.VideoCapture(str(path))
    images = [cap.read()[1] for _ in range(length + 1)]
    cap.release()
    if any(a is None or a.shape != (H, W, 3) for a in images):
        raise OSError(path)
    if name == "street":
        align(images, frame(film, 5103))
    elif name == "terrace":
        align(images, frame(film, 4200))
    elif name == "out":
        align(images, frame(takes / "clip1.mp4"))
    elif path.parent == takes:
        align(images, frame(shots[i + 1][1]))
    if name == "out":
        images[0] = frame(film, 2370)
    if name == "street":
        images[0] = frame(film, 4623)
    grays = [
        cv.cvtColor(
            cv.resize(a, (640, 360), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )
        for a in images
    ]
    times = np.arange(count) / count
    if name == "street":
        # Accelerate the high part of the descent and allow extra time down low.
        times = 1 - (1 - times) ** 1.46
        times = times * (
            1 - 0.22 * ease((np.arange(count) / count - 0.91) / 0.09)
        ) + 0.22 * ease((np.arange(count) / count - 0.91) / 0.09)
    else:
        # Match the dolly velocities on either side of the short room inserts.
        times = times - 0.22 * np.sin(2 * np.pi * times) / (2 * np.pi)
    with sp.Popen(
        ff(
            *raw,
            "-i",
            "-",
            "-vf",
            "scale=out_color_matrix=bt709",
            "-pix_fmt",
            "yuv420p",
            "-f",
            "rawvideo",
            dest,
        ),
        stdin=sp.PIPE,
    ) as encoder:
        points = times * length
        start = 0
        if name == "enter":
            render = approach(images)
            start = np.searchsorted(points, 82)
            for pos in points[:start]:
                encoder.stdin.write(render(pos))
        for j, img in enumerate(conform(images, grays, points[start:]), start):
            if name == "street":
                img = street_camera(img, j / count)
            encoder.stdin.write(img)
        encoder.stdin.close()
        if encoder.wait() or dest.stat().st_size != count * STRIDE:
            raise OSError(dest)
    print(name, "ready", flush=True)


def pad(lo, hi):
    dest = work / f"pad-{lo}.yuv"
    sp.run(
        ff(
            "-ss",
            lo / 60,
            "-i",
            film,
            "-frames:v",
            hi - lo,
            "-pix_fmt",
            "yuv420p",
            "-f",
            "rawvideo",
            dest,
        ),
        check=True,
    )
    assert dest.stat().st_size == STRIDE * (hi - lo)
    return (lo, hi, dest)


def assemble():
    spans = [pad(2350, 2370), pad(4200, 4219), pad(4602, 4623), pad(5103, 5119)]
    first = 2370
    for label, _, _, count in shots:
        if label == "street":
            first = 4623
        spans.append((first, first + count, work / (label + ".yuv")))
        first += count
    # Original plate addresses above 5102 now lie 120 frames later.
    spans[3] = (5223, 5239, spans[3][2])
    for direction, cuts in [
        ("forward", [0, 2364, 4218, 4602, 5106, 5311]),
        ("back", [0, 192, 696, 1092, 2961, 5311]),
    ]:
        movie = f"film-{direction}.mp4"
        pieces = [work / f"{direction}{n}.mp4" for n in range(5)]
        for i in (0, 2, 4):
            sp.run(
                ff(
                    "-ss",
                    cuts[i] / 60,
                    "-i",
                    plates / movie,
                    "-frames:v",
                    cuts[i + 1] - cuts[i],
                    "-c",
                    "copy",
                    pieces[i],
                ),
                check=True,
            )
        rate = int(
            (102300000 - sum(pieces[i].stat().st_size for i in (0, 2, 4)))
            * 8
            * 60
            / 1000
            / (cuts[2] - cuts[1] + cuts[4] - cuts[3] + 120)
        )
        for i in (1, 3):
            print(direction, i, rate, flush=True)
            a, b = cuts[i : i + 2]
            if direction == "back":
                a, b = 5311 - b, 5311 - a
            if a > 4500:
                b += 120
            with sp.Popen(
                ff(
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "yuv420p",
                    "-s",
                    "1920x1080",
                    "-r",
                    60,
                    "-i",
                    "-",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "fast",
                    "-threads",
                    6,
                    "-crf",
                    15,
                    "-maxrate",
                    f"{rate}k",
                    "-bufsize",
                    f"{rate}k",
                    "-g",
                    24,
                    "-bf",
                    0,
                    "-colorspace",
                    "bt709",
                    "-video_track_timescale",
                    60000,
                    pieces[i],
                ),
                stdin=sp.PIPE,
            ) as enc:
                files = {path: path.open("rb") for _, _, path in spans}
                for j in (
                    range(a, b) if direction == "forward" else range(b - 1, a - 1, -1)
                ):
                    start, _, path = next(x for x in spans if x[0] <= j < x[1])
                    f = files[path]
                    f.seek((j - start) * STRIDE)
                    block = f.read(STRIDE)
                    if len(block) != STRIDE:
                        raise OSError(path)
                    # The BGR round trip costs one luma level relative to the
                    # untouched YUV plate. Restore it across the street shot.
                    if path.name == "street.yuv":
                        block = (
                            cv.add(np.frombuffer(block, np.uint8, W * H), 1).tobytes()
                            + block[W * H :]
                        )
                    enc.stdin.write(block)
                for f in files.values():
                    f.close()
                enc.stdin.close()
                if enc.wait():
                    raise RuntimeError("encode failed")
        manifest = work / "pieces.txt"
        manifest.write_text("".join(f"file '{p.name}'\n" for p in pieces))
        sp.run(
            ff(
                "-f",
                "concat",
                "-safe",
                0,
                "-i",
                manifest,
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                out / movie,
            ),
            check=True,
        )
        if (out / movie).stat().st_size >= 100 * 1024**2:
            raise ValueError(movie)
        print(movie, "ready", flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 5:
        for index in sys.argv[5:]:
            take(int(index))
        sys.exit()
    for index in [2, 3, 4, 5, 6, 7, 8, 9, 10, 0, 1]:
        take(index)
    assemble()
