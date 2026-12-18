"""Retime the entry of the project film into one even camera move.

The original approach footage after the bridge flies in, stops in front of
the sliding door, starts again and stops in the living room, and its frames
judder (every second step is longer). This replaces film frames START..END
with the same number of frames that follow the measured camera path at an
even, eased pace: it leaves the opening flight at its own speed and settles
in the living room. In-between positions are warped along optical flow, so
nothing is cross-faded and the frame count, stops and joins stay as they are.

    uv run --with opencv-python-headless --with numpy \
        python scripts/retime_entry.py FILM_DIR

FILM_DIR holds film-forward.mp4 from scripts/single-visit.py; film-forward.mp4
and film-back.mp4 are rewritten in place.
"""
import subprocess as sp
import sys
from pathlib import Path

import cv2
import numpy as np

START, END = 44, 241  # film frames: last opening frame, settled living room
folder = Path(sys.argv[1])
src = folder / "film-forward.mp4"
tmp = folder / "film-forward.retimed.mp4"
enc = ["-an", "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-g", "12",
       "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709",
       "-color_trc", "bt709", "-movflags", "+faststart"]

cap = cv2.VideoCapture(str(src))
w, h = int(cap.get(3)), int(cap.get(4))
ff = sp.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
               "-s", f"{w}x{h}", "-r", "24", "-i", "-", *enc, str(tmp)], stdin=sp.PIPE)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
gray = lambda f: cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)

seg, n = [], 0
while True:
    ok, f = cap.read()
    if not ok:
        break
    if START <= n <= END:
        seg.append(f)
    if n == END:
        # Camera path: median optical-flow step between neighbouring frames.
        fw = [dis.calc(gray(a), gray(b), None) for a, b in zip(seg, seg[1:])]
        step = np.array([np.median(np.hypot(*fl.transpose(2, 0, 1))) for fl in fw])
        cum = np.concatenate([[0], np.cumsum(step)])
        total, count = cum[-1], END - START
        # Cubic ease: leaves at the opening flight's pace, arrives at rest.
        v0 = np.median(step[1:5]) * count
        u = np.arange(count + 1) / count
        path = v0 * (u**3 - 2 * u**2 + u) + total * (3 * u**2 - 2 * u**3)
        grid = np.dstack(np.meshgrid(np.arange(w), np.arange(h))).astype(np.float32)
        for d in path[1:]:
            i = min(int(np.searchsorted(cum, d, side="right")) - 1, count - 1)
            t = 0.0 if step[i] < 1e-6 else float(np.clip((d - cum[i]) / step[i], 0, 1))
            if t < 0.02 or t > 0.98:
                out = seg[i + (t > 0.5)]
            else:
                back = dis.calc(gray(seg[i + 1]), gray(seg[i]), None)
                a = cv2.remap(seg[i], grid - t * fw[i], None, cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_REPLICATE)
                b = cv2.remap(seg[i + 1], grid - (1 - t) * back, None, cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_REPLICATE)
                out = cv2.addWeighted(a, 1 - t, b, t, 0)
            ff.stdin.write(out.tobytes())
        seg = None
    elif not (START < n < END):
        ff.stdin.write(f.tobytes())
    n += 1
ff.stdin.close()
ff.wait()
tmp.replace(src)
sp.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", "reverse", *enc,
        str(folder / "film-back.mp4")], check=True)
print(n, "frames, entry", START, "to", END, "retimed")
