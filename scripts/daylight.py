"""Finish the approved 24fps room videos with their matching 3D camera passes."""

from pathlib import Path
import cv2
import numpy as np
import subprocess as sp
import sys, tempfile, concurrent.futures

root = Path(sys.argv[1])
keys = root / "tools/keys"
target = Path("media/source")
rooms = target / "rooms"
rooms.mkdir(exist_ok=True)
windows = {1, 4, 6, 10, 12, 14, 15, 17, 18, 20, 26, 29, 37, 41, 47, 48, 49}
ff = [
    "ffmpeg",
    "-nostdin",
    "-v",
    "error",
    "-y",
    "-threads",
    "2",
    "-filter_threads",
    "2",
]


def job(i):
    (file,) = list((root / "higgsfield/approved").glob(f"{i:02}-*.mp4"))
    name = file.stem[3:]
    frames = 72 if name.split("-")[1] in ("bath", "bed2", "bed3") else 96
    if i == 14:
        file = Path("media/masters/garden-dining.mp4")
        frames = 120  # discard the duplicated reference at the very end
    matte = "-"
    depth = root / "higgsfield" / f"{i}-matte.gray"
    if i == 29:
        # A binary geometry pass disambiguates bright plaster and upholstery.
        assert depth.stat().st_size == 1920 * 1080 * frames
        matte = depth
    elif i in windows - {14, 18, 20, 41, 48}:
        matte = work / f"{i}.gray"
        sp.run(
            ff
            + [
                "-i",
                root / "clips" / file.name,
                "-vf",
                f"setpts={frames / 96}*PTS,fps=24,format=gray,tpad=stop_mode=clone:stop=2",
                "-frames:v",
                str(frames),
                "-f",
                "rawvideo",
                matte,
            ],
            check=True,
        )
    for level in [2, 0, 1] if i in windows else [-1]:
        suffix = "" if level < 0 else "-" + str(level)
        out = rooms / f"{name}{suffix}.mp4"
        if out.exists() and len(sys.argv) == 2:
            continue
        temp = work / out.name
        with (
            sp.Popen(
                ff + ["-i", file, "-frames:v", str(frames), "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
                stdout=sp.PIPE,
            ) as a,
            sp.Popen(
                [
                    work / "daylight",
                    str(i),
                    str(level),
                    str(frames),
                    keys,
                    work / "pano.rgb",
                    matte,
                ],
                stdin=a.stdout,
                stdout=sp.PIPE,
            ) as b,
        ):
            a.stdout.close()
            graph = "scale=out_color_matrix=bt709,format=yuv420p"
            sp.run(
                ff
                + [
                    "-f",
                    "rawvideo",
                    "-s",
                    "1920x1080",
                    "-pix_fmt",
                    "rgb24",
                    "-r",
                    "24",
                    "-i",
                    "-",
                    "-filter_complex_threads",
                    "2",
                    "-filter_complex",
                    graph,
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "16",
                    "-threads",
                    "4",
                    "-maxrate",
                    "10500k",
                    "-bufsize",
                    "14M",
                    "-g",
                    "24",
                    "-colorspace",
                    "bt709",
                    "-color_trc",
                    "bt709",
                    "-color_primaries",
                    "bt709",
                    "-movflags",
                    "+faststart",
                    temp,
                ],
                stdin=b.stdout,
                check=True,
            )
            assert b.wait() == 0 and a.wait() == 0
        info = sp.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "stream=nb_frames",
                "-of",
                "csv=p=0",
                temp,
            ]
        )
        assert int(info) == frames, (info, frames)
        temp.replace(out)
        print(out, flush=True)
        if level in (-1, 1):
            preview = work / (name + ".png")
            sp.run(
                ff
                + [
                    "-ss",
                    str(frames / 48),
                    "-i",
                    out,
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale=720:405:flags=lanczos",
                    preview,
                ],
                check=True,
            )
            sp.run(
                [
                    "cwebp",
                    "-quiet",
                    "-q",
                    "93",
                    preview,
                    "-o",
                    target / "previews" / (name + ".webp"),
                ],
                check=True,
            )
    if matte != "-" and matte != depth:
        matte.unlink()


with tempfile.TemporaryDirectory() as td:
    work = Path(td)
    sp.run(
        ["c++", "-O3", "-std=c++17", "scripts/daylight.cpp", "-o", work / "daylight"],
        check=True,
    )
    # Compress the linear radiance into the range of the BT.709 films.
    # Work in bands, before encoding, to retain leaf detail and sky colour.
    hdr = cv2.imread(str(root / "gamrig_8k.hdr"), cv2.IMREAD_UNCHANGED)
    assert hdr is not None and hdr.shape == (4096, 8192, 3)
    with (work / "pano.rgb").open("wb") as stream:
        for block in np.split(hdr, 32):
            rgb = block[:, :, ::-1] * np.array([9.2, 8.7, 8.1], np.float32)
            mapped = np.power(rgb / (1 + rgb), 1/2.2)
            np.rint(255 * mapped).astype(np.uint8).tofile(stream)
    del hdr
    jobs = list(map(int, sys.argv[2:])) or sorted(
        range(1, 50), key=lambda n: n not in windows
    )
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        list(pool.map(job, jobs))
