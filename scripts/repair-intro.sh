#!/bin/bash
# Source pair from 74c313e. Only re-encode the two GOP boundaries and the
# five-second exterior flight. All cuts share an exact reference frame.
set -euo pipefail
src=${1:?original film directory}
dest=${2:?output directory}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
ff() { ffmpeg -v error -nostdin -y "$@"; }
cp media/masters/garden-flight.mp4 "$tmp/flight.mp4"
for frame in 2370 2904; do
  ff -ss "$((frame*1000/60))ms" -i "$src/film-forward.mp4" -frames:v 1 "$tmp/key-$frame.png"
done
# Motion-compensated conversion to 60 Hz, including both endpoints.
PYTHONPATH=scripts uv run --offline --with opencv-python-headless --with scipy python - "$tmp" <<'PY' |
from pathlib import Path
import sys
from reel import insert
for frame in insert(Path(sys.argv[1]) / "flight.mp4", 2370, 2904, 300):
    sys.stdout.buffer.write(frame.tobytes())
PY
ffmpeg -v error -y -f rawvideo -pixel_format bgr24 -video_size 1920x1080 -framerate 60 -i - \
  -vf 'scale=out_color_matrix=bt709,format=yuv420p' -f rawvideo "$tmp/pass.yuv"

edit() {
  local input="$src/film-$1.mp4"
  ff -i "$input" -t "$2" -c copy "$tmp/start.mp4"
  if [[ "$1" == back ]]; then
    # Mirror the graded forward edit including both neighbours, so even
    # the independent original IDR exposures match when reversing.
    ff -ss 39.066667 -i "$tmp/forward.mp4" -vf 'trim=end_frame=342,reverse,setpts=PTS-STARTPTS' \
      -c:v libx264 -crf 14 -maxrate 14M -bufsize 22M -preset fast -g 24 -bf 0 -colorspace bt709 -video_track_timescale 60000 "$tmp/bridge.mp4"
  else
    ff -ss "$2" -i "$input" -f rawvideo -s 1920x1080 -pix_fmt yuv420p -framerate 60 -i "$tmp/pass.yuv" \
    -ss "$4" -i "$input" -filter_complex \
    "[0:v]trim=end_frame=$3,setpts=PTS-STARTPTS[a];[1:v]trim=end_frame=300,setpts=PTS-STARTPTS[b];[2:v]trim=end_frame=$5,setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0,setsar=1" \
    -r 60 -c:v libx264 -crf 15 -maxrate 10M -bufsize 15M -preset fast -g 24 -bf 0 -colorspace bt709 -video_track_timescale 60000 "$tmp/bridge.mp4"
  fi
  ff -ss "$6" -i "$input" -c copy "$tmp/end.mp4"
  printf 'file %s.mp4\n' start bridge end > "$tmp/parts.txt"
  ff -f concat -safe 0 -i "$tmp/parts.txt" -c copy -movflags +faststart "$tmp/$1.mp4"
  test "$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$tmp/$1.mp4")" = 4651
}
# 39.50 -> 48.40, mirrored about source frame 4884 at 81.40 seconds.
edit forward 39.4 6 48.4 12 48.6
edit back 32.75 0 0 0 42.35
for dir in forward back; do mv "$tmp/$dir.mp4" "$dest/film-$dir.mp4"; done
