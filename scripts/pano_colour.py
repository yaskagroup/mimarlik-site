"""Colour a 360° room panorama without moving anything in it.

RENDER is the Blender equirectangular render from iç.max (exact geometry).
AI is the Nano Banana 3 colour pass of it. The AI image is aligned to the
render and saved at 4096 × 2048. With --blend the light comes partly from the
render (use it when the colour pass moved objects).

    uv run --with opencv-python-headless --with numpy python scripts/pano_colour.py RENDER AI OUT.webp
"""

import sys

import cv2
import numpy as np


def warp_pano(img, M, size):
    """Warp an equirect image: wrap left/right, repeat the poles' rows."""
    w = img.shape[1]
    pad = w // 4
    wide = np.concatenate([img[:, -pad:], img, img[:, :pad]], axis=1)
    T = np.array([[1, 0, pad], [0, 1, 0], [0, 0, 1]], np.float32)
    Ti = np.array([[1, 0, -pad], [0, 1, 0], [0, 0, 1]], np.float32)
    Mw = (T @ np.vstack([M, [0, 0, 1]]) @ Ti)[:2]
    out = cv2.warpAffine(wide, Mw, (size[0] + 2 * pad, size[1]), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP,
                         borderMode=cv2.BORDER_REPLICATE)
    return out[:, pad:pad + size[0]]

render, ai, out = sys.argv[1:4]
blend = "--blend" in sys.argv
a = cv2.imread(render)
b = cv2.resize(cv2.imread(ai), a.shape[1::-1], interpolation=cv2.INTER_AREA)
ga = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
gb = cv2.cvtColor(b, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255


def edges(g):
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1)
    return cv2.GaussianBlur(np.sqrt(gx * gx + gy * gy), (0, 0), 2)


s = 1024 / a.shape[1]
A = cv2.resize(edges(ga), None, fx=s, fy=s)
B = cv2.resize(edges(gb), None, fx=s, fy=s)
W = np.eye(2, 3, dtype=np.float32)
try:
    cc, W = cv2.findTransformECC(
        A, B, W, cv2.MOTION_AFFINE,
        (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
except cv2.error:
    cc = 0
W[:, 2] /= s
b = warp_pano(b, W, a.shape[1::-1])
if blend:
    la = cv2.cvtColor(a, cv2.COLOR_BGR2LAB).astype(np.float32)
    lb = cv2.cvtColor(b, cv2.COLOR_BGR2LAB).astype(np.float32)
    chroma = cv2.GaussianBlur(lb[..., 1:], (0, 0), 3)
    light = 0.55 * la[..., 0] + 0.45 * lb[..., 0]
    img = cv2.cvtColor(np.dstack([light, chroma]).clip(0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
else:
    full = cv2.imread(ai)
    S = np.diag([full.shape[1] / a.shape[1], full.shape[0] / a.shape[0], 1]).astype(np.float32)
    Wf = (S @ np.vstack([W, [0, 0, 1]]) @ np.linalg.inv(S))[:2]
    img = warp_pano(full, Wf, full.shape[1::-1])
img = cv2.resize(img, (4096, 2048), interpolation=cv2.INTER_AREA)
cv2.imwrite(out, img, [cv2.IMWRITE_WEBP_QUALITY, 88])
print("aligned", round(float(cc), 3), "shift", np.round(W[:, 2], 1))
