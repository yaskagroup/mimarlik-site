"""Replace the empty studio surround of the moving cutaway, in both masters."""

from pathlib import Path
import sys
import cv2 as cv
import numpy as np
from reel import encode, finish


def white_stage(frame, n):
    if not 804 < n < 1388:
        return frame
    # Sample the vertical studio gradient, independent of the changing
    # rendered plate exposure. A connected matte keeps the interior untouched.
    h, w = frame.shape[:2]
    thumb = cv.resize(frame, (960, 540), interpolation=cv.INTER_AREA)
    top = np.median(thumb[:6, :30], axis=(0, 1)).astype(np.float32)
    if 823 <= n <= 1162:
        lower = np.median(thumb[-6:, -8:], axis=(0, 1))
        if np.max(abs(lower - (top - 24))) > 8:
            lower = top - 24
    else:
        lower = top - np.interp(n, [810, 1162, 1230, 1388], [26, 24, 18, 15])
    ref = np.linspace(top, lower, 540, dtype=np.float32)[:, None, :]
    dist = np.max(abs(thumb - ref), axis=2)
    possible = (dist < 14).astype(np.uint8)
    _, mask, stats, _ = cv.connectedComponentsWithStats(
        cv.morphologyEx(possible, cv.MORPH_OPEN, np.ones((3, 3), np.uint8))
    )
    edge = np.unique(np.concatenate((mask[0], mask[-1], mask[:, 0], mask[:, -1])))
    if n > 1170:
        edge = np.unique(np.r_[mask[0, :200], mask[0, -180:], mask[:160, 0]])
    valid = np.zeros(len(stats), np.uint8)
    valid[edge] = 1
    valid[stats[:, 4] < 600] = 0
    valid[0] = 0
    matte = cv.dilate(valid[mask], np.ones((3, 3), np.uint8))
    strength = min(1, (n - 804) / 38, (1388 - n) / 44)
    strength = strength * strength * (3 - 2 * strength)
    alpha = (
        cv.GaussianBlur(cv.resize(matte.astype(np.float32), (w, h)), (7, 7), 1.2)
        * strength
    )
    return cv.blendLinear(frame, np.full_like(frame, 255), 1 - alpha, alpha)


if __name__ == "__main__":
    root = Path(sys.argv[1])
    video = cv.VideoCapture(str(root / "base.mp4"))
    if "--check" in sys.argv:
        shots = []
        for n in [813, 826, 850, 875, 922, 980, 1050, 1162, 1195, 1250, 1325, 1355]:
            video.set(1, n)
            shots.append(
                cv.resize(
                    white_stage(video.read()[1], n),
                    (330, 186),
                    interpolation=cv.INTER_AREA,
                )
            )
        cv.imwrite(
            str(root / "sheet.jpg"),
            np.vstack([np.hstack(shots[i : i + 3]) for i in range(0, 12, 3)]),
        )
        sys.exit()
    # Reuse the identical processed samples in both directions.
    for rev in [False, True]:
        dst = root / ("walk-1080-reverse.mp4" if rev else "walk-1080.mp4")
        enc = encode(dst)
        for step in range(0, 3005, 60):
            end = min(3005, step + 60)
            start = 3005 - end if rev else step
            video.set(1, start)
            chunk = [
                white_stage(video.read()[1], n)
                for n in range(start, start + end - step)
            ]
            for frame in chunk[::-1] if rev else chunk:
                enc.stdin.write(frame)
        finish(enc)
        print(dst, dst.stat().st_size, flush=True)
