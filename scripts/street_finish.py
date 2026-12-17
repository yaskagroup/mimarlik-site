"""Build both 60 fps reels from the ca96f53 reels and the 24 fps street take.
Run from the project root with separate input and output directories.
"""

import subprocess as sp
import sys
import tempfile
from pathlib import Path

import cv2 as cv
import numpy as np
from garden_motion import H, W, conform

FF = ["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-threads", "3"]
RAW = ["-f", "rawvideo", "-s", "1920x1080", "-framerate", "60"]
SIZE = W * H * 3 // 2


def ease(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def follow_street(frame, t):
    # Keep the sidewalk, road and tree line in frame as the drone descends.
    # Anchor the right edge until the camera turns back towards the front facade.
    amount = ease(t / 2.65) * ease((8 - t) / 2.85)
    s = 1 - 0.255 * amount
    x = W * (1 - s) * (0.99 - 0.38 * ease((t - 4.9) / 2.7))
    y = H * (1 - s) * (0.63 + 0.37 * ease((t - 2) / 3))
    transform = np.array([[s, 0, x], [0, s, y]])
    return cv.warpAffine(
        frame,
        transform,
        (W, H),
        flags=cv.INTER_CUBIC | cv.WARP_INVERSE_MAP,
        borderMode=cv.BORDER_REPLICATE,
    )


def slow_turn(times):
    # Zero velocity at the facade, matching normal playback at both ends.
    return times**2 * (2 - times)


def street(dest):
    return_frames = sp.check_output(
        FF
        + [
            "-i",
            "media/walk-1080.mp4",
            "-vf",
            "trim=start_frame=167:end_frame=208,reverse,scale=in_color_matrix=bt709",
            "-pix_fmt",
            "bgr24",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    departure = np.frombuffer(return_frames, np.uint8).reshape(41, H, W, 3)

    with (
        sp.Popen(
            FF
            + [
                "-i",
                "media/masters/street-flight.mp4",
                "-vf",
                "scale=in_color_matrix=bt709",
                "-pix_fmt",
                "bgr24",
                "-f",
                "rawvideo",
                "-",
            ],
            stdout=sp.PIPE,
        ) as reader,
        sp.Popen(
            FF
            + RAW
            + [
                "-pix_fmt",
                "bgr24",
                "-i",
                "-",
                "-vf",
                "scale=out_color_matrix=bt709,format=yuv420p",
                "-f",
                "rawvideo",
                "-",
            ],
            stdin=sp.PIPE,
            stdout=dest,
        ) as writer,
    ):
        images = []
        for start in range(0, 193, 16):
            if start == 192:
                images = departure
                times = 40 * slow_turn(np.arange(40) / 40)
            else:
                times = np.arange(40) * 0.4
                if start == 176:
                    times = 16 * (1 - slow_turn(1 - np.arange(40) / 40))

            while len(images) < 17:
                buf = reader.stdout.read(W * H * 3)
                images.append(np.frombuffer(buf, np.uint8).reshape(H, W, 3))
            if start == 176:
                images[-1] = departure[0]
            gray = [
                cv.cvtColor(
                    cv.resize(f, (640, 360), interpolation=cv.INTER_AREA),
                    cv.COLOR_BGR2GRAY,
                )
                for f in images
            ]
            for j, frame in enumerate(conform(images, gray, times)):
                writer.stdin.write(follow_street(frame, start / 24 + j / 60))
            images = images[-1:]
        assert reader.stdout.read() == b""
    assert reader.returncode == writer.returncode == 0


def render(src, dest, tmp):
    dest.mkdir(exist_ok=True, parents=True)
    raw = tmp / "street.yuv"
    with raw.open("wb", buffering=0) as out:
        sp.run(
            FF
            + [
                "-ss",
                "76.7",
                "-i",
                src / "film-forward.mp4",
                "-frames:v",
                "21",
                "-pix_fmt",
                "yuv420p",
                "-f",
                "rawvideo",
                "-",
            ],
            check=True,
            stdout=out,
        )
        street(out)
        sp.run(
            FF
            + [
                "-i",
                "media/walk-1080.mp4",
                "-vf",
                "trim=end_frame=168,reverse",
                "-frames:v",
                "168",
                "-pix_fmt",
                "yuv420p",
                "-f",
                "rawvideo",
                "-",
            ],
            check=True,
            stdout=out,
        )
    assert raw.stat().st_size == 709 * SIZE
    # Original keyframes at 76.7 s forward and 5.2 s reverse differ by seven frames.
    for direction, offset, count, indices in [
        ("forward", "0", 4602, range(709)),
        ("back", "5.2", 4609, range(708, 6, -1)),
    ]:
        filename = "film-" + direction + ".mp4"
        sp.run(
            FF
            + [
                "-ss",
                offset,
                "-i",
                src / filename,
                "-frames:v",
                str(count),
                "-c",
                "copy",
                tmp / "original.mp4",
            ],
            check=True,
        )
        with (
            raw.open("rb") as data,
            sp.Popen(
                FF
                + RAW
                + [
                    "-pix_fmt",
                    "yuv420p",
                    "-i",
                    "-",
                    "-c:v",
                    "libx264",
                    "-threads",
                    "4",
                    "-preset",
                    "fast",
                    "-crf",
                    "15",
                    "-maxrate",
                    "6250k",
                    "-bufsize",
                    "8M",
                    "-g",
                    "24",
                    "-bf",
                    "0",
                    "-colorspace",
                    "bt709",
                    "-video_track_timescale",
                    "60000",
                    tmp / "flight.mp4",
                ],
                stdin=sp.PIPE,
            ) as proc,
        ):
            for n in indices:
                data.seek(SIZE * n)
                proc.stdin.write(data.read(SIZE))
        assert proc.returncode == 0
        parts = ["original", "flight"]
        if direction == "back":
            parts.reverse()
        manifest = tmp / "list.txt"
        manifest.write_text("".join(f"file {name}.mp4\n" for name in parts))
        sp.run(
            FF
            + [
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                manifest,
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                dest / filename,
            ],
            check=True,
        )
        assert (dest / filename).stat().st_size < 100 * 1024**2
        print(filename, (dest / filename).stat().st_size, flush=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        render(Path(sys.argv[1]), Path(sys.argv[2]), Path(d))
