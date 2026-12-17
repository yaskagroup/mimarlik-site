#!/bin/bash
# Losslessly copy both sides of the edit. Source pair from 74c313e,
# no B-frames, 60fps. Only the keyframe interval around each join is encoded.
set -eu
src=${1:?original film directory}
dest=${2:?output directory}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
ff() { ffmpeg -v error -nostdin -y "$@"; }
edit() {
  input="$src/film-$1.mp4"
  # Times are in seconds except for the bridge length (frames).
  ff -i "$input" -t "$2" -c copy "$tmp/start.mp4"
  ff -ss "$2" -i "$input" -ss "$3" -i "$input" -filter_complex \
    "[0:v]setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]xfade=transition=fade:duration=0.4:offset=$4,format=yuv420p" \
    -frames:v "$5" -c:v libx264 -crf 14 -preset fast -g 24 -bf 0 -colorspace bt709 -video_track_timescale 60000 "$tmp/bridge.mp4"
  ff -ss "$6" -i "$input" -c copy "$tmp/end.mp4"
  printf 'file %s.mp4\n' start bridge end > "$tmp/parts.txt"
  ff -f concat -safe 0 -i "$tmp/parts.txt" -c copy -movflags +faststart "$dest/film-$1.mp4"
}
# From 38.20 to 38.60, blend into 48.00 to 48.40. Reverse about t=81.40.
edit forward 38.0 48.0 0.20 48 48.6
edit back 32.75 42.8 0.25 60 43.55
