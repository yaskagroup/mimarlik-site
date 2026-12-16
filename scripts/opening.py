"""Seamless preview of the first 34 frame intervals of the project film.
Run from the project root with the same dependencies as reel.py.
"""

from math import cos, pi
from pathlib import Path
import subprocess
import tempfile
import cv2 as cv
from reel import motion, between, encode, finish


def render(path):
    cap = cv.VideoCapture("media/walk-1080.mp4")
    frames = [cap.read()[1] for _ in range(35)]
    cap.release()
    if any(frame is None for frame in frames):
        raise IOError("Missing opening frames")
    encoder = encode(path)
    previous = -1
    for index in range(384):
        pos = 17 * (1 - cos(2 * pi * index / 384))
        i = min(int(pos), 33)
        if previous != i:
            a, b = frames[i : i + 2]
            flow = motion(a, b)
            previous = i
        encoder.stdin.write(between(a, b, flow, pos - i).tobytes())
    finish(encoder)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        master = Path(work) / "raw.mp4"
        render(master)
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-i",
                str(master),
                "-an",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-g",
                "192",
                "-crf",
                "20",
                "-preset",
                "medium",
                "-movflags",
                "+faststart",
                "media/opening.mp4",
            ],
            check=True,
        )
