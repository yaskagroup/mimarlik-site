"""Final conform. Run with a working folder with the base tour, first film and two camera takes."""

from pathlib import Path
import sys
import cv2 as cv
import numpy as np
from reel import insert, finish, encode

work = Path(sys.argv[1])
# Master clock is 60 fps. The middle contains only the archive interior.
ENTRY, EXIT, END = 471, 1860, 2544
size = (1080, 1920, 3)
cv.setNumThreads(4)


def still(video, n, key):
    video.set(1, n)
    ok, img = video.read()
    if not ok:
        raise RuntimeError(key)
    cv.imwrite(str(work / f"key-{key}.png"), img)


tour = cv.VideoCapture(str(work / "base-tour.mp4"))
first = cv.VideoCapture(str(work / "base.mp4"))
still(first, 2340, 2340)
still(first, 0, 0)
still(tour, ENTRY, ENTRY)
still(tour, EXIT, EXIT)
first.release()
for i, start, end, count in [(0, 2340, ENTRY, ENTRY), (1, EXIT, 0, END - EXIT)]:
    dst = work / f"part{i}.raw"
    if dst.exists() and dst.stat().st_size == (count + 1) * np.prod(size):
        continue
    with dst.open("wb") as f:
        for n, img in enumerate(insert(work / f"shot{i}.mp4", start, end, count)):
            f.write(img)
            if n % 120 == 0:
                print(i, n, flush=True)
    assert dst.stat().st_size == (count + 1) * np.prod(size)
if "--takes" in sys.argv:
    sys.exit()
parts = [
    np.memmap(work / f"part{i}.raw", dtype=np.uint8, mode="r", shape=(count + 1, *size))
    for i, count in enumerate((ENTRY, END - EXIT))
]
for reverse in [False, True]:
    dst = work / ("tour-reverse.mp4" if reverse else "tour.mp4")
    p = encode(dst)
    for frame in parts[1][::-1] if reverse else parts[0]:
        p.stdin.write(frame)
    for offset in range(0, EXIT - ENTRY - 1, 60):
        n = min(60, EXIT - ENTRY - 1 - offset)
        start = EXIT - offset - n if reverse else ENTRY + 1 + offset
        tour.set(1, start)
        chunk = [tour.read()[1] for j in range(n)]
        for im in chunk[::-1] if reverse else chunk:
            p.stdin.write(im)
    for frame in parts[0][::-1] if reverse else parts[1]:
        p.stdin.write(frame)
    finish(p)
    print(dst, dst.stat().st_size, flush=True)
