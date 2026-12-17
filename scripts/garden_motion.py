"""Retiming for the 24 Hz Gartenhaus masters from 3849ebe. Requires OpenCV, NumPy and FFmpeg.

uv run --with opencv-python-headless scripts/garden_motion.py masters/ out/ 03-hall-1.mp4
"""

import subprocess as sp
import sys
import time
from pathlib import Path

import cv2 as cv
import numpy as np

W, H = 1920, 1080
cv.setNumThreads(3)


def feature_track(a, b):
    pts = cv.goodFeaturesToTrack(a, 360, 0.004, 8)
    dest, valid, err = cv.calcOpticalFlowPyrLK(a, b, pts, None)
    keep = (valid.ravel() > 0) & (err.ravel() < 22)
    return dest[keep], (dest - pts)[keep].reshape(-1, 2)


def positions(gray, frames):
    # Compare motion of the very same details across successive intervals.
    # A nearby plant passing out of view can change absolute speed by 5x.
    # Only correct short-period variations. Keep the authored acceleration.
    ratio = []
    for a, b, c in zip(gray, gray[1:], gray[2:]):
        p, ab = feature_track(a, b)
        q, s, e = cv.calcOpticalFlowPyrLK(b, c, p, None)
        bc = (q - p).reshape(-1, 2)
        x = np.linalg.norm(ab, axis=1)
        y = np.linalg.norm(bc, axis=1)
        ok = (
            (s.ravel() > 0)
            & (e.ravel() < 20)
            & (x + y > 0.25)
            & ((ab * bc).sum(axis=1) > 0.75 * x * y)
        )
        r = np.median(y[ok] / np.maximum(x[ok], 0.03)) if ok.sum() > 9 else 1.0
        ratio.append(np.clip(r, 0.25, 4.0))
    log_step = np.r_[0.0, np.cumsum(np.log(ratio))]
    kernel = np.hanning(17)
    trend = np.convolve(
        np.pad(log_step, 8, mode="edge"), kernel / kernel.sum(), "valid"
    )
    step = np.exp(np.clip(log_step - trend, -0.95, 0.95))
    t = np.r_[0.0, step.cumsum()]
    return np.interp(np.linspace(0, t[-1], frames), t, np.arange(len(gray)))


def conform(images, gray, times):
    grid = np.stack(np.meshgrid(np.arange(640), np.arange(360)), -1).astype("float32")
    full = np.stack(np.meshgrid(np.arange(W), np.arange(H)), -1).astype("float32")
    dis = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_FAST)
    dis.setFinestScale(0)
    prev = -1

    def warp(image, field, t):
        offset = cv.remap(
            field,
            cv.addWeighted(grid, 1, field, -t, 0),
            None,
            cv.INTER_LINEAR,
            borderMode=cv.BORDER_REPLICATE,
        )
        coords = cv.addWeighted(full, 1, cv.resize(offset, (W, H)), -3 * t, 0)
        return cv.remap(
            image, coords, None, cv.INTER_CUBIC, borderMode=cv.BORDER_REPLICATE
        )

    for pos in times:
        i = int(pos)
        k = pos - i
        if k < 0.005 or k > 0.995:
            yield images[round(pos)]
            continue
        if prev != i:
            ab = dis.calc(gray[i], gray[i + 1], None)
            ba = dis.calc(gray[i + 1], gray[i], None)
            prev = i
        a = warp(images[i], ab, k)
        b = warp(images[i + 1], ba, 1 - k)
        yield cv.addWeighted(a, 1 - k, b, k, 0)


def render(src, dest):
    now = time.monotonic()
    meta = (
        sp.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height,r_frame_rate,nb_frames",
                "-of",
                "csv=p=0",
                src,
            ]
        )
        .decode()
        .strip()
        .split(",")
    )
    assert meta[:3] == ["1920", "1080", "24/1"], meta
    count = int(meta[3])
    frames = count * 60 // 24
    images, gray = [], []
    with sp.Popen(
        [
            "ffmpeg",
            "-v",
            "error",
            "-threads",
            "3",
            "-i",
            src,
            "-vf",
            "scale=in_color_matrix=bt709",
            "-pix_fmt",
            "bgr24",
            "-f",
            "rawvideo",
            "-",
        ],
        stdout=sp.PIPE,
    ) as proc:
        for _ in range(count):
            img = np.frombuffer(proc.stdout.read(W * H * 3), np.uint8).reshape(H, W, 3)
            gray.append(
                cv.cvtColor(
                    cv.resize(img, (640, 360), interpolation=cv.INTER_AREA),
                    cv.COLOR_BGR2GRAY,
                )
            )
            images.append(img)
    assert proc.returncode == 0
    times = positions(gray, frames)
    if "-living-" in src.name:
        from garden_grade import grade

        for j, image in enumerate(images):
            images[j] = grade(image, int(src.name[1]), j)
    with sp.Popen(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "bgr24",
            "-video_size",
            "1920x1080",
            "-framerate",
            "60",
            "-i",
            "-",
            "-an",
            "-vf",
            "scale=out_color_matrix=bt709:out_range=tv",
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            "libx264",
            "-threads",
            "4",
            "-preset",
            "veryfast",
            "-profile:v",
            "high",
            "-level:v",
            "4.2",
            "-crf",
            "16",
            "-maxrate",
            "10M",
            "-bufsize",
            "12M",
            "-g",
            "60",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-movflags",
            "+faststart",
            dest,
        ],
        stdin=sp.PIPE,
    ) as proc:
        for img in conform(images, gray, times):
            proc.stdin.write(img)
    assert proc.returncode == 0
    print(src.name, frames, round(time.monotonic() - now, 2), flush=True)


if __name__ == "__main__":
    source, target = map(Path, sys.argv[1:3])
    for name in sys.argv[3:]:
        render(source / name, target / name)
