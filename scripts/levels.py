"""Render the ten tracked façade shots. Run from the project root:
uv run --with opencv-python-headless python scripts/levels.py
"""
import json
import re
import subprocess
from pathlib import Path

import cv2 as cv
import numpy as np

cv.setNumThreads(3)
media = Path("media")
views = json.loads(Path("data/floors.json").read_text())["views"]
timing = json.loads((media / "timing.json").read_text())
W, H = 1920, 1080
grid = np.dstack(np.meshgrid(np.arange(W), np.arange(H))).astype("float32")


def mask(path):
    # Vertex counts and visible pieces change between keys. Interpolate the
    # signed distance to the silhouette, never unrelated polygon vertices.
    bitmap = np.zeros((900, 1600), np.uint8)
    for piece in path.strip("Z").split("Z"):
        points = np.array(re.findall(r"\d+", piece), np.int32).reshape(-1, 2)
        cv.fillPoly(bitmap, [points], 1)
    return cv.distanceTransform(bitmap, cv.DIST_L2, 3) - cv.distanceTransform(
        1 - bitmap, cv.DIST_L2, 3
    )


def frames(start, end, length):
    cap = cv.VideoCapture(str(media / "walk-1080.mp4"))
    i = int(np.searchsorted(timing, start, side="right")) - 1
    cap.set(cv.CAP_PROP_POS_FRAMES, i)
    _, left = cap.read()
    _, right = cap.read()
    field = None
    for sample in np.linspace(start, end, length):
        while timing[i + 1] < sample:
            i += 1
            left, right = right, cap.read()[1]
            field = None
        if field is None:
            a, b = (cv.resize(cv.cvtColor(im, cv.COLOR_BGR2GRAY), (960, 540))
                    for im in (left, right))
            flow = cv.calcOpticalFlowFarneback(a, b, None, .5, 3, 19, 3, 5, 1.2, 0)
            field = cv.resize(flow, (W, H)) * 2
        mix = (sample - timing[i]) / (timing[i + 1] - timing[i])
        warped = cv.remap(left, cv.addWeighted(grid, 1, field, -mix, 0),
                          None, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE)
        yield sample, warped
    cap.release()


def framing(house, level, p):
    # Track the centre of the visible facade, not the centre of the property.
    # Coordinates in the 1600 x 900 survey. The road camera descends quickly,
    # so its roof and the lower storeys have separate vertical tracks.
    push = .5 - .5 * np.cos(np.pi * p)
    if house == "haus-a":
        x, y = {"eg": (485,305), "og1": (516,265), "og2": (561,204)}[level]
        return x + 10*p, y + 29*p*p, 2.13 + (1.24 if level != "og2" else .86)*push
    if house == "haus-b":
        x, y = {"eg": (744,461), "og1": (769,416), "og2": (775,337)}[level]
        return x - 10*p, y + 12*p*p, 1.96 + 1.03*push
    first, middle, last = {"eg": (671,677,651), "og1": (611,589,514),
                           "og2": (537,483,348), "dg": (426,346,257)}[level]
    y = first + (last-first)*p + (middle-(first+last)/2)*4*p*(1-p)
    return 866 - 96*p, y, 1.48 + .46*push


def render(house, keys, length=180):
    levels = list(keys[0]["p"][house])
    films = {}
    for level in levels:
        name = media / "rooms" / f"approach-{house}-{level}.mp4"
        films[level] = subprocess.Popen([
            "ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-s", "1920x1080",
            "-pix_fmt", "bgr24", "-r", "60", "-i", "-", "-an", "-c:v", "libx264",
            "-threads", "3", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", str(name)
        ], stdin=subprocess.PIPE)
    start, end = [round(key["t"] * 60) for key in (keys[0], keys[-1])]
    current = None
    for n, (sample, frame) in enumerate(frames(start, end, length)):
        t = (sample - start) / 3
        j = min(int(t), len(keys) - 2)
        if current != j:
            current = j
            masks = {level: [mask(k["p"][house][level]) for k in keys[j:j+2]]
                     for level in levels}
        for level in levels:
            first, last = masks[level]
            d = cv.addWeighted(first, 1 - (t-j), last, t-j, 0)
            # Ease the framing towards this floor while following the original
            # camera. Keep the neighbouring storeys visible for context.
            p = n / (length - 1)
            x, y, zoom = framing(house, level, p)
            w, h = 1600 / zoom, 900 / zoom
            x, y = np.clip(x, w/2, 1600-w/2), np.clip(y, h/2, 900-h/2)
            matrix = np.array([[zoom, 0, W/2 - x*1.2*zoom],
                               [0, zoom, H/2 - y*1.2*zoom]])
            scene = cv.warpAffine(frame, matrix, (W, H), flags=cv.INTER_CUBIC,
                                  borderMode=cv.BORDER_REPLICATE)
            scene = cv.addWeighted(scene, 1.36, cv.GaussianBlur(scene, (7, 7), 1.55), -.36, 0)
            matrix[:, :2] *= 1.2
            dist = cv.warpAffine(d, matrix, (W, H))
            result = cv.convertScaleAbs(scene, alpha=.78)
            lit = cv.addWeighted(scene, .84, np.full_like(scene, (134, 208, 255)), .16, 0)
            cv.copyTo(lit, cv.compare(dist, 0, cv.CMP_GT), result)
            edge = cv.convertScaleAbs(dist, alpha=110 * zoom)
            result = cv.add(result, cv.cvtColor(255 - edge, cv.COLOR_GRAY2BGR))
            if n == 0:
                cv.imwrite(str(media / "rooms" / f"approach-{house}-{level}.webp"),
                           result, [cv.IMWRITE_WEBP_QUALITY, 90])
            films[level].stdin.write(result.tobytes())
    for film in films.values():
        film.stdin.close()
        if film.wait():
            raise RuntimeError("Cannot encode floor film")


if __name__ == "__main__":
    for house in views[0]["p"]:
        shots = [v for v in views if house in v["p"] and
                 ((v["t"] >= 2.7) == (house == "haus-c"))]
        render(house, shots)
