"""A continuous visit between the door and terrace of the original apartment."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

import cv2 as cv
import numpy as np
import glazing
from reel import encode, finish, grid, insert
from scipy.ndimage import gaussian_filter1d

cv.setNumThreads(5)
W, H = 1920, 1080
FIRST, LAST = 408, 1010
ENTRY, WALK, EXIT = 342, 1830, 372
parser = argparse.ArgumentParser()
parser.add_argument("work", type=Path)
parser.add_argument("--archive", type=Path)
parser.add_argument("--join", action="store_true")
args = parser.parse_args()
base = args.work
base.mkdir(exist_ok=True, parents=True)
out = Path("media/sections")


def gray(image):
    return cv.cvtColor(
        cv.resize(image, (640, 360), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
    )


def route(path):
    cap = cv.VideoCapture(str(path))
    cap.set(1, FIRST)
    prev = None
    movement = []
    for i in range(FIRST, LAST + 1):
        ok, img = cap.read()
        if not ok:
            raise ValueError(i)
        if i in [FIRST, LAST]:
            cv.imwrite(str(base / f"key-{i}.png"), img)
        current = gray(img)
        if prev is not None:
            movement.append(cv.absdiff(prev, current).mean())
        prev = current
    cap.release()
    # Spend more time on fast doorway turns. Ignore repeated frames.
    dist = np.array(movement)
    normal = gaussian_filter1d(dist, 3)
    weight = np.power(normal, 0.6) * np.clip(dist / normal, 0.3, 1.8)
    weight[dist < 0.42] = 0.001
    t = np.r_[0, weight.cumsum()]
    sample = np.interp(np.linspace(0, t[-1], WALK + 1), t, np.arange(len(t)) + FIRST)
    (base / "path.json").write_text(json.dumps(sample.tolist()))
    cap = cv.VideoCapture(str(path))
    cap.set(1, FIRST)
    left = cap.read()[1]
    idx = FIRST
    right = cap.read()[1]
    flow = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)

    def estimate(a, b):
        return cv.resize(flow.calc(a, b, None) * 3, (W, H))

    def pull(img, f, k):
        lut = cv.addWeighted(grid, 1, f, -k, 0)
        aligned = cv.remap(
            f, lut, None, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE
        )
        return cv.remap(
            img,
            cv.addWeighted(grid, 1, aligned, -k, 0),
            None,
            cv.INTER_CUBIC,
            borderMode=cv.BORDER_REPLICATE,
        )

    pair = -1
    with (base / "walk.raw").open("wb") as raw:
        for n, at in enumerate(sample):
            while idx < int(at):
                left, right = right, cap.read()[1]
                idx += 1
            k = float(at - idx)
            if k < 0.015:
                frame = left
            elif k > 0.985:
                frame = right
            else:
                if pair != idx:
                    a, b = gray(left), gray(right)
                    ab, ba = estimate(a, b), estimate(b, a)
                    pair = idx
                frame = cv.addWeighted(
                    pull(left, ab, k), 1 - k, pull(right, ba, 1 - k), k, 0
                )
                if glazing.FIRST <= idx < glazing.LAST:
                    frame = glazing.window(left, right, frame, idx, k, grid)
            raw.write(glazing.clarity(frame, at))
            if n % 180 == 0:
                print("frame", n, idx, flush=True)
    cap.release()


if args.archive:
    route(args.archive)


def stream(dest):
    if sys.platform != "darwin":
        return encode(dest)
    return subprocess.Popen(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pixel_format",
            "bgr24",
            "-video_size",
            "1920x1080",
            "-framerate",
            "60",
            "-i",
            "-",
            "-vf",
            "scale=out_color_matrix=bt709,format=yuv420p",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-c:v",
            "h264_videotoolbox",
            "-b:v",
            "15M",
            "-g",
            "20",
            "-movflags",
            "+faststart",
            str(dest),
        ],
        stdin=subprocess.PIPE,
    )


def bridge(name, start, end, n):
    dst = base / (name + ".raw")
    if not dst.exists() or dst.stat().st_size != (n + 1) * H * W * 3:
        with dst.open("wb") as raw:
            for frame in insert(base / (name + ".mp4"), start, end, n):
                raw.write(frame)
    return dst


def filepart(path, n):
    if path.stat().st_size != n * H * W * 3:
        raise ValueError(path)
    return np.memmap(path, mode="r", dtype=np.uint8, shape=(n, H, W, 3))


if args.join:
    source = cv.VideoCapture("media/walk-1080.mp4")
    for n in [0, 2340]:
        source.set(1, n)
        ok, img = source.read()
        if not ok:
            raise ValueError(n)
        cv.imwrite(str(base / f"key-{n}.png"), img)
    source.release()
    inbound = filepart(bridge("entry", 2340, 408, ENTRY), ENTRY + 1)
    outbound = filepart(bridge("return", 1010, 0, EXIT), EXIT + 1)
    walk = filepart(base / "walk.raw", WALK + 1)
    assert np.array_equal(inbound[-1], walk[0])
    assert np.array_equal(walk[-1], outbound[0])
    parts = [inbound[:-1], walk[:-1], outbound]
    for rev in [False, True]:
        dst = out / ("tour-reverse.new.mp4" if rev else "tour.new.mp4")
        enc = stream(dst)
        for part in parts[::-1] if rev else parts:
            for img in part[::-1] if rev else part:
                enc.stdin.write(img)
        finish(enc)
    for name in ["tour", "tour-reverse"]:
        (out / (name + ".new.mp4")).replace(out / (name + ".mp4"))
