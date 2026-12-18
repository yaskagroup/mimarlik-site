"""Wall footprints from the colour Grundriss, for the 3D storey view.

The iç.max model has no solid facade walls between its window reveals, so the
3D storey looked open at the back. The plan projection draws every cut wall
as a dark band; those bands, traced into polygons in plan units (0–500), are
extruded in scripts/pano/turntable.py.

    uv run --with opencv-python-headless --with numpy \
        python scripts/pano/plan_walls.py media/source/house-1.webp OUT.json
"""
import json
import sys

import cv2
import numpy as np

img = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)
s = 500 / img.shape[1]
mask = (img < 75).astype(np.uint8) * 255
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
polys = []
for c in contours:
    area = cv2.contourArea(c)
    if area < 400:
        continue
    # Walls are thin bands; a solid dark block (stair void, shaft) is not.
    rect = cv2.minAreaRect(c)
    if min(rect[1]) > 60 and area / max(1, cv2.arcLength(c, True)) > 12:
        continue
    c = cv2.approxPolyDP(c, 2.0, True)
    polys.append([[round(float(x) * s, 2), round(float(y) * s, 2)] for [[x, y]] in c])
json.dump(polys, open(sys.argv[2], "w"))
cv2.imwrite(sys.argv[2].replace(".json", ".png"), mask)
print(len(polys), "wall pieces")
