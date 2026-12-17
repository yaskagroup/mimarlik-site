"""Replace two spans of the 120b270 project film with the new camera flights.

uv run --with opencv-python-headless scripts/mittelhaus_flight.py BASE TAKES OUTPUT
BASE holds film-forward.mp4 and film-back.mp4. TAKES holds approach, in and exit.
"""

import subprocess as sp
import sys
import tempfile
from pathlib import Path

import cv2 as cv
import numpy as np
from garden_motion import H, W, conform
from window_trim import STRIDE, ff

# Half-open GOP boundaries in the two masters, in each file's playback order.
CUTS = {
    "forward": [0, 2652, 2985, 3891, 4746, 5431],
    "back": [0, 696, 1548, 2430, 2768, 5431],
}


def pad(film, dst, a, b):
    sp.run(
        ff(
            "-ss",
            a / 60,
            "-i",
            film,
            "-frames:v",
            b - a,
            "-pix_fmt",
            "yuv420p",
            "-f",
            "rawvideo",
            dst,
        ),
        check=True,
    )


def get_frame(movie, index):
    cap = cv.VideoCapture(str(movie))
    cap.set(cv.CAP_PROP_POS_FRAMES, index)
    ok, img = cap.read()
    cap.release()
    if not ok:
        raise OSError(movie)
    return img


def register(images, target):
    """Ease the final perspective and local exposure onto the reference frame."""

    def grey(img):
        return cv.cvtColor(cv.resize(img, (960, 540)), cv.COLOR_BGR2GRAY)

    flow = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow.setFinestScale(0)
    d = flow.calc(grey(target), grey(images[-1]), None)
    delta = cv.resize(cv.GaussianBlur(np.clip(d, -32, 32), (0, 0), 3), (W, H)) * 2
    grid = np.stack(np.meshgrid(np.arange(W), np.arange(H)), -1).astype(np.float32)
    for j in range(10):
        u = 1 - j / 10
        weight = u * u * (3 - 2 * u)
        im = cv.remap(
            images[-j - 1],
            grid + delta * float(weight),
            None,
            cv.INTER_CUBIC,
            borderMode=cv.BORDER_REPLICATE,
        )
        if j == 0:
            offset = cv.resize(
                target.astype("f") - im, (96, 54), interpolation=cv.INTER_AREA
            )
            offset = cv.resize(cv.GaussianBlur(offset, (5, 5), 1), (W, H))
        images[-j - 1] = cv.add(im, offset * weight, dtype=cv.CV_8U)


def shot(src, dst, count, start, stop):
    cap = cv.VideoCapture(str(src))
    imgs = []
    while True:
        ok, img = cap.read()
        if not ok:
            break
        if img.shape == (H, W - 4, 3):
            img = cv.resize(img, (W, H), interpolation=cv.INTER_LANCZOS4)
        if img.shape != (H, W, 3):
            raise ValueError(img.shape)
        imgs.append(img)
    cap.release()
    if len(imgs) < 50:
        raise OSError(src)
    register(imgs, stop)
    imgs[0], imgs[-1] = start, stop
    gray = [
        cv.cvtColor(
            cv.resize(im, (640, 360), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )
        for im in imgs
    ]
    # Preserve velocity past the shared facade keyframe, decelerate inside.
    t = np.arange(count) / count
    if src.stem == "approach":
        t = 0.51 * t + 0.49 * t**1.92
    elif src.stem == "in":
        t = 1 - (1 - t) ** 1.65
    elif src.stem == "exit":
        t = t + 0.095 * np.sin(t * 2 * np.pi) / (2 * np.pi)
    points = t * (len(imgs) - 1)
    with sp.Popen(
        ff(
            "-f",
            "rawvideo",
            "-s",
            "1920x1080",
            "-r",
            60,
            "-pix_fmt",
            "bgr24",
            "-i",
            "-",
            "-vf",
            "scale=out_color_matrix=bt709",
            "-pix_fmt",
            "yuv420p",
            "-f",
            "rawvideo",
            dst,
        ),
        stdin=sp.PIPE,
    ) as enc:
        for img in conform(imgs, gray, points):
            enc.stdin.write(img)
        enc.stdin.close()
        if enc.wait() or dst.stat().st_size != STRIDE * count:
            raise OSError(dst)


def assemble(base, takes, out, work):
    film = base / "film-forward.mp4"
    mid = cv.resize(
        get_frame(takes / "in.mp4", 0), (W, H), interpolation=cv.INTER_LANCZOS4
    )
    spans = {}
    for a, b in [(2652, 2670), (2970, 3001), (3883, 3900), (4725, 4746)]:
        path = work / f"pad{a}.yuv"
        pad(film, path, a, b)
        spans[a, b] = path
    for name, a, b in [
        ("approach", 2670, 2820),
        ("in", 2820, 2970),
        ("exit", 3900, 4725),
    ]:
        path = work / f"{name}.yuv"
        print("Conforming", name, flush=True)
        shot(
            takes / f"{name}.mp4",
            path,
            b - a,
            mid if a == 2820 else get_frame(film, a),
            mid if b == 2820 else get_frame(film, b),
        )
        spans[a, b] = path
    out.mkdir(parents=True, exist_ok=True)
    for direction, cuts in CUTS.items():
        filename = f"film-{direction}.mp4"
        # Stream copying from a non-keyframe pulls an earlier GOP into the
        # splice. Frame count alone does not detect the resulting timestamp gap.
        packets = sp.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_packets",
                "-show_entries",
                "packet=pts_time,flags",
                "-of",
                "csv=p=0",
                base / filename,
            ],
            text=True,
        ).splitlines()
        keys = {
            round(float(line.split(",")[0]) * 60) for line in packets if ",K" in line
        }
        if not set(cuts[:-1]).issubset(keys):
            raise ValueError(f"Unexpected keyframes in {filename}")
        pieces = [work / f"{direction}{k}.mp4" for k in range(5)]
        for k in (0, 2, 4):
            sp.run(
                ff(
                    "-ss",
                    cuts[k] / 60,
                    "-i",
                    base / filename,
                    "-frames:v",
                    cuts[k + 1] - cuts[k],
                    "-c",
                    "copy",
                    pieces[k],
                ),
                check=True,
            )
        rate = int(
            (102000000 - sum(pieces[k].stat().st_size for k in (0, 2, 4)))
            * 8
            * 60
            / 1000
            / (cuts[2] - cuts[1] + cuts[4] - cuts[3])
        )
        for k in (1, 3):
            print("Encoding", direction, k, rate, flush=True)
            with sp.Popen(
                ff(
                    "-f",
                    "rawvideo",
                    "-s",
                    "1920x1080",
                    "-r",
                    60,
                    "-pix_fmt",
                    "yuv420p",
                    "-i",
                    "-",
                    "-c:v",
                    "libx264",
                    "-crf",
                    15,
                    "-preset",
                    "fast",
                    "-threads",
                    6,
                    "-bf",
                    0,
                    "-g",
                    24,
                    "-maxrate",
                    f"{rate}k",
                    "-bufsize",
                    f"{rate}k",
                    "-colorspace",
                    "bt709",
                    "-video_track_timescale",
                    60000,
                    pieces[k],
                ),
                stdin=sp.PIPE,
            ) as enc:
                raw = {p: p.open("rb") for p in spans.values()}
                for i in range(cuts[k], cuts[k + 1]):
                    j = i if direction == "forward" else 5430 - i
                    start, f = next(
                        (lo, raw[p]) for (lo, hi), p in spans.items() if lo <= j < hi
                    )
                    f.seek((j - start) * STRIDE)
                    chunk = f.read(STRIDE)
                    if len(chunk) != STRIDE:
                        raise OSError(f.name)
                    enc.stdin.write(chunk)
                for f in raw.values():
                    f.close()
                enc.stdin.close()
                if enc.wait():
                    raise OSError(filename)
        manifest = work / "parts.txt"
        manifest.write_text("".join(f"file '{p.name}'\n" for p in pieces))
        sp.run(
            ff(
                "-f",
                "concat",
                "-safe",
                0,
                "-i",
                manifest,
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                out / filename,
            ),
            check=True,
        )
        if (out / filename).stat().st_size >= 100 * 1024**2:
            raise ValueError(filename)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as workspace:
        assemble(*map(Path, sys.argv[1:]), Path(workspace))
