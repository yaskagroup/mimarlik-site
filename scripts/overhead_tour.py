"""Overhead chapter film for a plan image: one 2 s chapter per room at 60 fps.

Each chapter glides from the previous framing to the room in 88 frames, as
rooms.js expects, then holds. Usage:
  uv run --with opencv-python-headless --with numpy python scripts/overhead_tour.py media/kat-29.jpg OUT.mp4 '[[250,250,500],[x,y,h],...]'
"""
import json, subprocess, sys
import cv2, numpy as np

src, out, views = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
img = cv2.imread(src)
k = img.shape[1] / 500
W, H, FPS, SEG, GLIDE = 1920, 1080, 60, 120, 88
ease = lambda t: t * t * t * (10 + t * (-15 + 6 * t))
ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
    "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-crf", "18",
    "-preset", "slow", "-pix_fmt", "yuv420p", "-g", "60", "-movflags", "+faststart", out],
    stdin=subprocess.PIPE)
for i in range(1, len(views)):
    a, b = np.array(views[i - 1], float), np.array(views[i], float)
    for f in range(SEG):
        x, y, h = a + (b - a) * ease(min(1, f / GLIDE))
        s = H / (h * k)
        M = np.float32([[s, 0, W / 2 - x * k * s], [0, s, H / 2 - y * k * s]])
        ff.stdin.write(cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_CUBIC,
            borderValue=(255, 255, 255)).tobytes())
ff.stdin.close(); ff.wait()
