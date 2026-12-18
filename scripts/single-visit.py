"""Project film with a single apartment visit (Mittelhaus 2. OG).

After the opening flight (shot1 0-44) one Kling 3.0 Omni first/last-frame
shot (bridge.mp4 in media/masters/single-visit) flies from that real frame to
core frame 530 of the original render: the Mittelhaus top storey seen across
the roof in front. Its last 50 source frames speed up to 2.3x, so the flight
reaches the pace of the original footage, then from there the original footage continues unchanged: it
crosses the roof to the real sliding door and enters the living room. No
generated keyframe stands in for the facade. The autumn view rises to the
winter arrival without the street-level passage (winter.mp4).

    python3 scripts/single-visit.py REF OUT

REF holds the edit sources of the previous film (shot1.mp4, core.mp4,
shot2.mp4, joins/1.mp4 and ../v44/film-forward.mp4). OUT receives
film-forward.mp4, film-back.mp4, main-start.webp and main-arrival.webp.
"""

import subprocess as sp
import sys
from pathlib import Path

ref, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
masters = Path("media/masters/single-visit")

# (file, first frame, end frame exclusive)
parts = [
    (ref / "shot1.mp4", 0, 44),  # opening flight up to the approach key
    (masters / "bridge.mp4", 0, 104),  # ends on core frame 530
    (ref / "core.mp4", 530, 1191),  # real approach, Mittelhaus flat and exit
    (ref.parent / "v44/film-forward.mp4", 4389, 4395),  # three bridge frames
    (ref / "joins/1.mp4", 0, 120),  # window exit to the autumn view
    (ref / "shot2.mp4", 0, 107),  # autumn view
    (masters / "winter.mp4", 0, 144),  # ends on shot2 frame 432
    (ref / "shot2.mp4", 432, 481),  # winter arrival
]

cmd = ["ffmpeg", "-v", "error", "-y"]
ops = []
total = 0
for i, (file, a, b) in enumerate(parts):
    cmd += ["-i", str(file)]
    if "v44" in str(file):
        pick = "+".join(f"eq(n\\,{n})" for n in (4389, 4392, 4394))
        ops.append(
            f"[{i}:v]select={pick},settb=1/24,setpts=N,"
            f"scale=1280:720:flags=lanczos,setsar=1,format=yuv420p[v{i}]"
        )
        total += 3
        continue
    ops.append(
        f"[{i}:v]fps=24,trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS,"
        f"scale=1280:720:flags=lanczos,setsar=1,format=yuv420p[v{i}]"
    )
    total += b - a
# The bridge meets the original footage with a 4-frame blend, which hides
# the few pixels its generated end frame differs from core frame 530.
lengths = [3 if "v44" in str(f) else b - a for f, a, b in parts]
groups = [(0, 2), (2, len(parts))]
blend = 4
for g, (a, b) in enumerate(groups):
    ops.append("".join(f"[v{i}]" for i in range(a, b)) + f"concat=n={b - a}:v=1:a=0,fps=24,settb=1/24[g{g}]")
size = sum(lengths[0:2])
ops.append(f"[g0][g1]xfade=transition=fade:duration={blend / 24}:offset={(size - blend) / 24},fps=24,split[f][r]")
total -= blend
ops.append("[r]reverse[b]")
enc = ["-an", "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-g", "12",
       "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709",
       "-color_trc", "bt709", "-movflags", "+faststart"]
sp.run(cmd + ["-filter_complex", ";".join(ops),
              "-map", "[f]", *enc, str(out / "film-forward.mp4"),
              "-map", "[b]", *enc, str(out / "film-back.mp4")], check=True)
for name in ("film-forward.mp4", "film-back.mp4"):
    n = int(sp.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                             "-show_entries", "stream=nb_frames", "-of", "csv=p=0",
                             str(out / name)]))
    assert n == total, (name, n, total)
for name, src in (("main-start.webp", "film-forward.mp4"), ("main-arrival.webp", "film-back.mp4")):
    png = sp.run(["ffmpeg", "-v", "error", "-i", str(out / src), "-frames:v", "1",
                  "-f", "image2pipe", "-c:v", "png", "-"], check=True, capture_output=True).stdout
    sp.run(["magick", "png:-", "-quality", "88", str(out / name)], input=png, check=True)
print(total, "frames")
