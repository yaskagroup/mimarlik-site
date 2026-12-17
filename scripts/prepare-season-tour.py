"""Prepare referenced video edits without changing the live tour or submitting jobs."""
import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
dest = Path(sys.argv[1]).resolve()
dest.mkdir(parents=True, exist_ok=True)
master = root / "media/film-forward.mp4"
manifest = {"timeline_fps": 60, "frames": 5431, "shots": [], "floors": []}


def check(path, fps, frames):
    raw = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate,nb_frames", "-of", "json", path
    ])
    stream = json.loads(raw)["streams"][0]
    if (stream["width"], stream["height"], stream["r_frame_rate"], int(stream["nb_frames"])) != (1920,1080,f"{fps}/1",frames):
        raise ValueError(f"Unexpected master: {path} {stream}")


check(master, 60, 5431)
for file in sorted((root / "media/rooms").glob("approach-haus-*.mp4")):
    check(file, 30, 90)
    manifest["floors"].append({"source":str(file.relative_to(root)), "key":file.stem.removeprefix("approach-"),"frames":90,"fps":30})
if len(manifest["floors"])!=10:
    raise ValueError("Missing floor source")

# Last interval overlaps the preceding one by half a second. Keep the final
# arrival frame exactly once, so the reverse stream and selectors stay aligned.
starts = [0,5,15,25,35,45,55,65,75,84.5]
for i, start in enumerate(starts):
    length = 5 if i==0 else 6 if i==9 else 10
    file = dest / f"route-{i+1:02d}.mp4"
    if not file.exists():
        subprocess.run(["ffmpeg","-nostdin","-v","error","-ss",str(start),"-i",master,
                        "-t",str(length),"-vf","fps=30","-an","-c:v","libx264",
                        "-crf","15","-preset","fast","-movflags","+faststart",file],check=True)
    check(file,30,30*length)
    first = 60*int(start) if i!=9 else 5100
    end = 60*(int(start)+length) if i!=9 else 5431
    manifest["shots"].append({"file":file.name,"source_start":int(start*60),"keep_start":first,"keep_end_exclusive":end})
    print(file.name, first,end,flush=True)
assert [n for shot in manifest["shots"] for n in range(shot["keep_start"],shot["keep_end_exclusive"])] == list(range(5431))
(dest / "route.json").write_text(json.dumps(manifest,indent=2)+"\n")
