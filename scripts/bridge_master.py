"""Prepare the bridge shot so it hands over to core frame 530 with a plain cut.

RAW is the Kling first/last-frame shot from the opening frame to core frame
530. Its last 50 frames speed up to 2.3x so the flight reaches the pace of the
original footage. Over the last 30 frames the picture is eased onto core
frame 530 with the homography and colour statistics measured between the two,
so the final bridge frame lines up with the real frame and no cross-fade is
needed.

    uv run --with opencv-python-headless --with numpy \
        python scripts/bridge_master.py RAW CORE OUT
"""
import subprocess as sp
import sys

import cv2
import numpy as np

raw, core, out = sys.argv[1:4]
cap = cv2.VideoCapture(raw)
frames = []
while True:
    ok, f = cap.read()
    if not ok:
        break
    frames.append(f)
cap = cv2.VideoCapture(core)
cap.set(cv2.CAP_PROP_POS_FRAMES, 530)
target = cv2.resize(cap.read()[1], frames[0].shape[1::-1], interpolation=cv2.INTER_LANCZOS4)
h, w = target.shape[:2]

prep = lambda x: cv2.GaussianBlur(cv2.cvtColor(x, cv2.COLOR_BGR2GRAY), (5, 5), 0).astype(np.float32) / 255
H = np.eye(3, dtype=np.float32)
_, H = cv2.findTransformECC(prep(target), prep(frames[-1]), H, cv2.MOTION_HOMOGRAPHY,
                            (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-7), None, 5)
lab = lambda x: cv2.cvtColor(x, cv2.COLOR_BGR2LAB).astype(np.float32)
warp = lambda img, M: cv2.warpPerspective(img, M, (w, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                                          borderMode=cv2.BORDER_REPLICATE)
last = lab(warp(frames[-1], H)).reshape(-1, 3)
mu_s, sd_s = last.mean(0), last.std(0) + 1e-3
t = lab(target).reshape(-1, 3)
mu_t, sd_t = t.mean(0), t.std(0)

# Speed: 1x until source frame 70, then up to 2.3x at the end.
pos, times = 0.0, []
while pos < len(frames) - 1:
    times.append(pos)
    pos += 1 if pos < 70 else 1 + 1.3 * (pos - 70) / 50
times.append(len(frames) - 1)

ff = sp.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}",
               "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "14", "-preset", "slow",
               "-pix_fmt", "yuv420p", "-g", "24", "-movflags", "+faststart", out], stdin=sp.PIPE)
ease = lambda x: x * x * (3 - 2 * x)
for k, t in enumerate(times):
    i = min(int(t), len(frames) - 1)
    a = t - i
    img = frames[i].astype(np.float32)
    if a > 1e-3 and i + 1 < len(frames):
        img = img * (1 - a) + frames[i + 1].astype(np.float32) * a
    img = np.clip(img, 0, 255).astype(np.uint8)
    r = ease(max(0.0, (k - (len(times) - 31)) / 30))
    if r > 0:
        img = warp(img, np.eye(3) * (1 - r) + H * r)
        L = lab(img)
        L = (L - mu_s) * (1 + r * (sd_t / sd_s - 1)) + mu_s + r * (mu_t - mu_s)
        img = cv2.cvtColor(np.clip(L, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    ff.stdin.write(img.tobytes())
ff.stdin.close()
ff.wait()
print(len(times), "frames, end aligned to core 530")
