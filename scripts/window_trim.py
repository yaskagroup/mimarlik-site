"""Render the v35 exterior plates to a separate staging directory.
uv run --with numpy scripts/window_trim.py <v35-media> <empty-output-dir>
Requires ffmpeg, a C++17 compiler and ~7 GB of temporary storage.
"""

import argparse
import ctypes as ct
import hashlib
import subprocess as sp
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SIZE = 1920 * 1080
STRIDE = SIZE * 3 // 2
N = 5311
# Half-open ranges start at original IDRs, which differ in the two streams.
CUTS = {"forward": (0, 696, 2388, 2627, 4458, N), "back": (0, 870, 2673, 2913, 4623, N)}
PLATES = [(0, 696), (2388, 2638), (4441, N)]


def ff(*args):
    return ["ffmpeg", "-v", "error", "-y", *map(str, args)]


def render(src, work):
    lib = work / "trim.so"
    sp.run(
        [
            "c++",
            "-O3",
            "-shared",
            "-fPIC",
            "-std=c++17",
            ROOT / "scripts/window_trim.cpp",
            "-o",
            lib,
        ],
        check=True,
    )
    shade = ct.CDLL(str(lib)).shade
    shade.argtypes = [ct.c_void_p, ct.c_int, ct.c_int, ct.c_void_p, ct.c_int]
    shade.restype = None
    with np.load(ROOT / "data/window-trim.npz") as data:
        q, offsets = data["profiles"], data["offsets"]
    assert offsets.shape == (N + 1,) and q.shape == (offsets[-1], 14)
    assert q.dtype == np.float32 and q.flags.c_contiguous and np.isfinite(q).all()
    for lo, hi in PLATES:
        print("Rendering", lo, hi, flush=True)
        read = sp.Popen(
            ff(
                "-ss",
                lo / 60,
                "-threads",
                3,
                "-i",
                src / "film-forward.mp4",
                "-frames:v",
                hi - lo,
                "-vf",
                "scale=in_color_matrix=bt709",
                "-pix_fmt",
                "bgr24",
                "-f",
                "rawvideo",
                "-",
            ),
            stdout=sp.PIPE,
        )
        write = sp.Popen(
            ff(
                "-f",
                "rawvideo",
                "-pix_fmt",
                "bgr24",
                "-s",
                "1920x1080",
                "-r",
                60,
                "-i",
                "-",
                "-vf",
                "scale=out_color_matrix=bt709",
                "-pix_fmt",
                "yuv420p",
                "-f",
                "rawvideo",
                work / f"{lo}.yuv",
            ),
            stdin=sp.PIPE,
        )
        img = np.empty((1080, 1920, 3), np.uint8)
        # Replace transient flecks inside one pane with its tracked clean corner.
        corners = {
            443: (915, 807),
            444: (911, 808),
            447: (900, 811),
            448: (896, 812),
            449: (892, 813),
            450: (888, 814),
            451: (885, 815),
        }
        for i in range(lo, hi):
            if read.stdout.readinto(img) != img.nbytes:
                raise ValueError(f"Missing plate {i}")
            if i in corners:
                x, y = corners[i]
                patch = img[y + 1 : y + 64, x - 54 : x - 1]
                if i in (443, 447):
                    clean = patch.copy()
                else:
                    # Keep mullion and existing shadow gradient outside the blemish.
                    np.minimum(patch, np.minimum(clean, 253) + 2, out=patch)
            windows = q[offsets[i] : offsets[i + 1]]
            shade(img.ctypes.data, 1920, 1080, windows.ctypes.data, len(windows))
            write.stdin.write(img)
        write.stdin.close()
        if write.wait() or read.wait():
            raise RuntimeError("Plate conversion failed")


def master(src, work, out, direction):
    filename = f"film-{direction}.mp4"
    cuts = CUTS[direction]
    parts = [work / f"{direction}-{i}.mp4" for i in range(5)]
    for j in [1, 3]:
        sp.run(
            ff(
                "-ss",
                cuts[j] / 60,
                "-i",
                src / filename,
                "-frames:v",
                cuts[j + 1] - cuts[j],
                "-c",
                "copy",
                parts[j],
            ),
            check=True,
        )
    seconds = sum(cuts[j + 1] - cuts[j] for j in [0, 2, 4]) / 60
    # Leave space for VBV startup and the MP4 index under the Pages file limit.
    rate = int(
        (102000000 - sum(parts[j].stat().st_size for j in (1, 3))) * 8 / 1000 / seconds
    )
    print(direction, rate, "kbps", flush=True)
    for j in [0, 2, 4]:
        enc = sp.Popen(
            ff(
                "-f",
                "rawvideo",
                "-pix_fmt",
                "yuv420p",
                "-s",
                "1920x1080",
                "-r",
                60,
                "-i",
                "-",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-threads",
                5,
                "-g",
                24,
                "-bf",
                0,
                "-crf",
                15,
                "-maxrate",
                f"{rate}k",
                "-bufsize",
                f"{rate}k",
                "-colorspace",
                "bt709",
                "-video_track_timescale",
                60000,
                parts[j],
            ),
            stdin=sp.PIPE,
        )
        indices = range(cuts[j], cuts[j + 1])
        if direction == "back":
            indices = range(N - 1 - cuts[j], N - 1 - cuts[j + 1], -1)
        lo, _hi = next(
            (a, b) for a, b in PLATES if a <= min(indices) and max(indices) < b
        )
        with (work / f"{lo}.yuv").open("rb") as frames:
            for i in indices:
                frames.seek((i - lo) * STRIDE)
                frame = frames.read(STRIDE)
                if len(frame) != STRIDE:
                    raise ValueError(f"Missing frame {i}")
                enc.stdin.write(frame)
        enc.stdin.close()
        if enc.wait():
            raise RuntimeError("Encode failed")
        print(parts[j], flush=True)
    manifest = work / "parts.txt"
    manifest.write_text("".join(f"file '{p.name}'\n" for p in parts))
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
        raise ValueError("Master exceeds the hosting limit")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("src", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    # Tracking offsets and splice points are specific to these plates. Reject
    # already shaded inputs, even when the shot durations are unchanged.
    for name, digest in {
        "forward": "702305609cc2a0d34ae5a858a9b1f5c139f0ed5ac6977617800076d3674ea548",
        "back": "0a7180c0ad2fe99251772e1e2f3916ba6610d2c1942d902c35d63689eeb74158",
    }.items():
        with (args.src / f"film-{name}.mp4").open("rb") as stream:
            h = hashlib.sha256()
            for block in iter(lambda: stream.read(1048576), b""):
                h.update(block)
            if h.hexdigest() != digest:
                parser.error(f"Use the original film-{name}.mp4 from 73844a5")
    args.out.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        render(args.src, work)
        # Lossless input for the existing level and idle-preview renderers.
        sp.run(
            ff(
                "-f",
                "rawvideo",
                "-pix_fmt",
                "yuv420p",
                "-s",
                "1920x1080",
                "-r",
                60,
                "-i",
                work / "0.yuv",
                "-frames:v",
                250,
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-crf",
                0,
                "-colorspace",
                "bt709",
                args.out / "walk-1080.mp4",
            ),
            check=True,
        )
        for direction in CUTS:
            master(args.src, work, args.out, direction)
