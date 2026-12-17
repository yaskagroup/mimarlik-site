#!/bin/bash
# Input: the 960-frame 60 fps interior camera render from iç.max.
# Encode a continuous stream per direction. Reverse in short blocks to
# bound decoder memory while preserving the exact 60 Hz frame order.
set -eu
render=${1:?Path to the 16-second interior render}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
encode() {
  ffmpeg -loglevel error -nostdin -y -threads 2 "$@" -an -c:v libx264 \
    -crf 17 -preset veryfast -threads 4 -pix_fmt yuv420p -r 60 -g 24 -bf 0 \
    -video_track_timescale 60000 -movflags +faststart "$out"
}
out=$work/front.mp4
encode -i media/walk-1080.mp4 -frames:v 264
out=$work/end.mp4
encode -ss 45 -i media/walk-1080-reverse.mp4 -vf 'trim=start_frame=41,setpts=PTS-STARTPTS' -frames:v 264
out=$work/inside.mp4
encode -i "$render" -frames:v 960
printf 'file front.mp4\nfile inside.mp4\nfile end.mp4\n' >"$work/forward"
printf 'file front.mp4\n' >"$work/back"
for i in 14 12 10 8 6 4 2 0; do
  out="$work/$i.mp4"
  encode -ss "$i" -i "$render" -vf 'trim=end_frame=120,reverse,setpts=N/(60*TB)' -frames:v 120
  echo "file $i.mp4" >>"$work/back"
done
echo 'file end.mp4' >>"$work/back"
for side in forward back; do
  ffmpeg -loglevel error -y -f concat -safe 0 -i "$work/$side" -c copy -movflags +faststart "media/visit-$side.mp4"
done
