#!/bin/bash
# Patch only the altered GOPs, with independent forward and reverse IDR boundaries.
set -euo pipefail
src=$1
dest=$2
tmp=${3:-$(mktemp -d)}
if [[ -z ${3:-} ]];then trap 'rm -rf "$tmp"' EXIT;fi
ff(){ ffmpeg -v error -nostdin -y "$@"; }
uv run --offline --with opencv-python-headless python scripts/garden_final.py "$src/film-forward.mp4" "$tmp"
encode(){
  ff -f rawvideo -pix_fmt bgr24 -s 1920x1080 -framerate 60 -i "$tmp/$1.raw" -vf 'scale=out_color_matrix=bt709,format=yuv420p' -f rawvideo "$tmp/$1.yuv"
  # Keep the native samples at the GOP boundaries. The two streams have
  # different keyframes. A second RGB round trip on only one direction
  # shifts the exposure when the viewer turns the wheel at a boundary.
  if [[ "$1" = kitchen ]]; then
    ff -ss 49.1 -i "$src/film-forward.mp4" -frames:v 168 -pix_fmt yuv420p -f rawvideo "$tmp/exposure.yuv"
    python3 - "$tmp" <<'PATCH'
from pathlib import Path
import sys
folder=Path(sys.argv[1])
size=1920*1080*3//2
with (folder/"kitchen.yuv").open("r+b") as edit, (folder/"exposure.yuv").open("rb") as base:
    for i in range(168):
        frame=bytearray(base.read(size))
        if 34 <= i <= 142:
            edit.seek(i*size)
            fixed=edit.read(size)
            for offset,width,height in [(0,1920,1024),(2073600,960,512),(2592000,960,512)]:
                for row in range(height):
                    start=offset+row*width
                    end=start+width//4
                    frame[start:end]=fixed[start:end]
        edit.seek(i*size)
        edit.write(frame)
PATCH
  else
    ff -ss 73.1 -i "$src/film-forward.mp4" -frames:v 48 -pix_fmt yuv420p -f rawvideo "$tmp/native.yuv"
    dd if="$tmp/native.yuv" of="$tmp/street.yuv" bs=3110400 count=48 conv=notrunc 2>/dev/null
  fi
  for d in f r; do
    if [[ "$d" == f ]];then
      cat "$tmp/$1.yuv"
    else
      python3 - "$tmp/$1.yuv" "$2" "$3" <<'PY'
import sys
size=1920*1080*3//2
with open(sys.argv[1],'rb') as raw:
    for frame in range(int(sys.argv[2]),int(sys.argv[3])-1,-1):
        raw.seek(frame*size)
        sys.stdout.buffer.write(raw.read(size))
PY
    fi | ffmpeg -v error -y -f rawvideo -pix_fmt yuv420p -s 1920x1080 -framerate 60 -i - \
    -c:v libx264 -threads 4 -preset veryfast -crf 15 -maxrate "$4" -bufsize 12M -g 24 -bf 0 \
    -colorspace bt709 -video_track_timescale 60000 "$tmp/$1$d.mp4"
  done
}
encode kitchen 147 4 8500k
encode street 534 1 7800k
part(){
  ff -ss "$2" -i "$src/film-$1.mp4" -frames:v "$3" -c copy "$tmp/$4.mp4"
}
part forward 0 2946 intro
part forward 51.9 1272 middle
part back 4.4 1293 middleback
part back 28.35 2950 introback
merge(){
  local direction=$1
  shift
  printf 'file %s.mp4\n' "$@" >"$tmp/list"
  ff -f concat -safe 0 -i "$tmp/list" -c copy -movflags +faststart "$dest/film-$direction.mp4"
  test "$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$dest/film-$direction.mp4")" = 4921
}
merge forward intro kitchenf middle streetf
merge back streetr middleback kitchenr introback
