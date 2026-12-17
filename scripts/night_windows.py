"""Pack the light masks for the aligned approach and street entrance.
Pass the render scratch directory from mittelhaus.py for the street track.
"""

import sys
from pathlib import Path

import cv2 as cv
import numpy as np
from scipy.ndimage import gaussian_filter1d

cv.setNumThreads(2)
data = np.load("data/window-trim.npz")
offsets, profiles = data["offsets"], data["profiles"]
frames = []


def tracks(i):
    return profiles[offsets[i] : offsets[i + 1]]


def add(windows, strength=1):
    rows = []
    for j, q in enumerate(windows):
        if j in (1, 3, 7, 9) or q[8] < 0.04:
            continue
        corners = q[:8].reshape(4, 2)
        center = corners.mean(axis=0)
        coords = center + (corners - center) * [0.75, 0.83]
        rows.extend(
            [*np.rint(coords.ravel()).astype(int), round(255 * q[8] * strength)]
        )
    frames.extend([len(rows) // 9, *rows])


for i in range(686):
    add(tracks(i))


# Track the ten apertures from both ends to limit drift in the long shot.
def trace(file, indices, key):
    p = tracks(key)[:10, :8].reshape(-1, 2).copy() / 2
    prev = None
    trajectory = []
    with file.open("rb") as stream:
        for i in indices:
            stream.seek(i * 3110400)
            y = np.frombuffer(stream.read(2073600), np.uint8).reshape(1080, 1920)
            gray = cv.resize(y, (960, 540), interpolation=cv.INTER_AREA)
            if prev is not None:
                dest, _, _ = cv.calcOpticalFlowPyrLK(
                    prev, gray, p, None, winSize=(15, 15), maxLevel=3
                )
                delta = dest - p
                motion = np.median(delta, axis=0)
                p += motion + np.clip(delta - motion, -0.45, 0.45)
            trajectory.append(p.copy() * 2)
            prev = gray
    return np.stack(trajectory)


if len(sys.argv) > 1:
    path = Path(sys.argv[1]) / "street.yuv"
    start = trace(path, range(600), 4623)
    end = trace(path, range(599, -1, -1), 207)[::-1]
    t = np.clip((np.arange(600) - 150) / 290, 0, 1)[:, None, None]
    motion = gaussian_filter1d(start + (end - start) * t * t * (3 - 2 * t), 1, axis=0)
    for i, p in enumerate(motion):
        windows = tracks(207)[:10].copy()
        windows[:, :8] = p.reshape(10, 8)
        add(windows, min(1, i / 20))
Path("data/panes.bin").write_bytes(np.array(frames, dtype="<i2").tobytes())
