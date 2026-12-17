"""Encode the ten unobstructed floor approaches from consecutive project frames.
Run from repository root with uv run --with opencv-python-headless scripts/levels.py.
"""
import subprocess
from pathlib import Path

import cv2 as cv
import numpy as np

cv.setNumThreads(2)
media = Path("media")
width, height = 1920, 1080
# Track a point on each storey. Coordinates are normalized to the survey
# (1600 x 900). Keep foreground buildings and landscaping intact.
framing = {
    "a": [(482, 305, 338), (518, 261, 297), (556, 216, 249)],
    "b": [(734, 464, 503), (759, 412, 450), (784, 347, 379)],
    "c": [(866, 664, 657), (866, 607, 480), (866, 520, 320), (866, 438, 238)],
}


def render(building, level, point):
    src = cv.VideoCapture(str(media / "walk-1080.mp4"))
    street = building == "c"
    src.set(cv.CAP_PROP_POS_FRAMES, 155 if street else 0)
    path = media / "rooms" / f"approach-haus-{building}-{level}"
    # Half speed. Every output frame comes from its own 60 Hz exposure.
    encoder = subprocess.Popen([
        "ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo",
        "-s", "1920x1080", "-pix_fmt", "bgr24", "-r", "30", "-i", "-",
        "-an", "-c:v", "libx264", "-threads", "3", "-preset", "veryfast",
        "-crf", "16", "-pix_fmt", "yuv420p", "-g", "24",
        "-movflags", "+faststart", str(path.with_suffix(".mp4"))
    ], stdin=subprocess.PIPE)
    x, start, end = point
    for n in range(90):
        ok, frame = src.read()
        if not ok:
            raise RuntimeError("Short project master")
        t = n / 89
        ease = t*t*(3-2*t)
        zoom = (1.06 + .24*ease if street else
                1.20 + (.53 if building == "a" else .40)*ease)
        cx = x - 75*t if street else x
        cy = start + (end-start)*t*t
        # Move in from the full composition, avoiding clamped tracks.
        dx = np.clip((800-cx)*1.2*zoom, -width*(zoom-1)/2, width*(zoom-1)/2)
        dy = np.clip((450-cy)*1.2*zoom, -height*(zoom-1)/2, height*(zoom-1)/2)
        pos = np.array([[zoom, 0, width/2*(1-zoom)+dx],
                        [0, zoom, height/2*(1-zoom)+dy]])
        result = cv.warpAffine(frame, pos, (width, height), flags=cv.INTER_CUBIC,
                               borderMode=cv.BORDER_REPLICATE)
        if n == 0:
            cv.imwrite(str(path.with_suffix(".webp")), result, [cv.IMWRITE_WEBP_QUALITY, 94])
        encoder.stdin.write(result.tobytes())
    src.release()
    encoder.stdin.close()
    if encoder.wait():
        raise RuntimeError("Cannot encode floor film")
    print(path, flush=True)


if __name__ == "__main__":
    for key, points in framing.items():
        for name, track in zip(("eg", "og1", "og2", "dg"), points):
            render(key, name, track)
