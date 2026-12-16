"""Make silent room previews and matching covers from the project films.
Usage: uv run --with scipy --with opencv-python-headless scripts/rooms.py old.mp4 --takes ../Yaska-Blender/Cine
"""

import argparse
from pathlib import Path

import cv2 as cv
import numpy as np
from reel import between, encode, finish, motion
from scipy.ndimage import gaussian_filter1d

# The first film (git show fd64a65:media/film.mp4) has a different camera
# path. Cut before its fast pivots, not at the transition between rooms.
ARCHIVE = {
    "entry": (16.88, 19.56),
    "hall": (26.82, 29.47),
    "bath": (34.28, 36.52),
    "dining": (38.96, 40.86),
    "living": (19.28, 22.08),
    "bed": (30.91, 32.77),
    "kitchen": (23.9, 25.57),
    "balcony": (15.92, 17.68),
    "garden": (42.1, 44.19),
}
TOUR = {
    "living": (23.82, 26.32),
    "kitchen": (26.66, 29.08),
    "hall": (29.22, 31.86),
    "bath": (31.26, 33.14),
    "bed": (33.89, 36.83),
    "deck": (6.42, 9.87),
    "garden": (10.25, 12.11),
}


def shot(src, dst, start=0, end=None, seconds=4):
    cap = cv.VideoCapture(str(src))
    fps = cap.get(cv.CAP_PROP_FPS)
    count = int(cap.get(cv.CAP_PROP_FRAME_COUNT))
    if not fps or not count:
        raise ValueError(src)
    first = round(start * fps)
    last = min(count, round(end * fps)) if end else count
    cap.set(1, first)
    frames = []
    steps = []
    prev = None
    for i in range(first, last):
        ok, img = cap.read()
        if not ok or img.shape != (1080, 1920, 3):
            raise ValueError((src, i))
        thumb = cv.cvtColor(
            cv.resize(img, (480, 270), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )
        if prev is not None:
            delta = cv.absdiff(prev, thumb).mean()
            if delta < 0.34:
                continue
            steps.append(delta)
        frames.append(img)
        prev = thumb
    cap.release()
    if len(frames) < 10:
        raise ValueError("No sustained movement in " + str(src))
    # Give fast motion more frames and ease the camera into the last frame.
    distance = np.array(steps)
    weight = gaussian_filter1d(distance, 1.6) ** 0.52
    weight *= np.clip(distance / gaussian_filter1d(distance, 2.7), 0.35, 2)
    keys = np.r_[0, weight.cumsum()]
    t = np.linspace(0, 1, round(seconds * 60))
    sample = np.interp((1.13 * t - 0.13 * t**6) * keys[-1], keys, np.arange(len(keys)))
    stream = encode(dst.with_suffix(".mp4"))
    prev_i = -1
    for j, s in enumerate(sample):
        i = int(s)
        k = s - i
        if k < 0.004:
            out = frames[i]
        else:
            if i != prev_i:
                field = motion(frames[i], frames[i + 1])
                prev_i = i
            out = between(frames[i], frames[i + 1], field, k)
        if j == 0:
            cv.imwrite(
                str(dst.with_suffix(".webp")), out, [cv.IMWRITE_WEBP_QUALITY, 93]
            )
        stream.stdin.write(out)
    finish(stream)
    print(dst, len(frames), flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("archive", type=Path)
    ap.add_argument("--takes", type=Path)
    ap.add_argument("--only", nargs="+")
    ap.add_argument("--output", type=Path, default=Path("media/rooms"))
    args = ap.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for label, source, ranges in [
        ("project", args.archive, ARCHIVE),
        ("tour", Path("media/walk-1080.mp4"), TOUR),
    ]:
        for name, span in ranges.items():
            key = label + "-" + name
            if not args.only or key in args.only:
                shot(source, args.output / key, *span)
    if args.takes:
        for source in sorted(args.takes.glob("room-*.mp4")):
            if not args.only or source.stem in args.only:
                shot(source, args.output / source.stem)
