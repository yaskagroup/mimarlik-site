#!/bin/bash
# Rebuild the original Higgsfield route as one stream in each direction.
# The two original masters share a window frame at 39 seconds. Keep it once.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ -f "media/sections/tour.mp4" ]]; then
  cp "media/sections/tour.mp4" "$work/tour.mp4"
else
  git show "7bc8a41:media/sections/tour.mp4" >"$work/tour.mp4"
fi
join() {
  local dest=$1 first=$2 trim_a=$3 second=$4 trim_b=$5
  ffmpeg -v error -nostdin -y -threads 3 -i "$first" -threads 3 -i "$second" \
    -filter_complex "[0:v]trim=$trim_a,setpts=N/(60*TB)[a];[1:v]trim=$trim_b,setpts=N/(60*TB)[b];[a][b]concat=n=2:v=1:a=0,setsar=1[v]" \
    -map '[v]' -an -c:v libx264 -threads 7 -preset veryfast -crf 16 -maxrate 9400k -bufsize 14500k \
    -pix_fmt yuv420p -r 60 -force_key_frames 39,81.4 -g 24 -bf 0 -video_track_timescale 60000 -movflags +faststart "$work/$dest.mp4"
  test "$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$work/$dest.mp4")" = 4885
}
join film-forward media/walk-1080.mp4 end_frame=2340 "$work/tour.mp4" end_frame=2545
# Decode the same masters in bounded chunks. Earlier standalone reverse
# exports have different exposure and compression near the window.
backwards() {
  local file=$1 end=$2 start
  while ((end>0)); do
    start=$((end>300 ? end-300 : 0))
    ffmpeg -v error -nostdin -threads 3 -ss "$(awk -v n="$start" 'BEGIN {printf "%.8f",n/60}')" -i "$file" \
      -vf "trim=end_frame=$((end-start)),reverse" -an -pix_fmt yuv420p -f rawvideo -
    end=$start
  done
}
{
  backwards "$work/tour.mp4" 2545
  backwards media/walk-1080.mp4 2340
} | ffmpeg -v error -nostdin -f rawvideo -video_size 1920x1080 -pix_fmt yuv420p -framerate 60 -i - \
  -c:v libx264 -threads 5 -preset veryfast -crf 16 -maxrate 9400k -bufsize 14500k \
  -colorspace bt709 -color_range tv -g 24 -bf 0 -video_track_timescale 60000 -movflags +faststart "$work/film-back.mp4"
test "$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$work/film-back.mp4")" = 4885
# Finish on the very same encoded IDR that starts reverse playback. This
# prevents a visible change in detail if the visitor reverses at the end.
ffmpeg -v error -i "$work/film-forward.mp4" -frames:v 4884 -c copy "$work/body.mp4"
ffmpeg -v error -i "$work/film-back.mp4" -frames:v 1 -c copy "$work/arrival.mp4"
printf "file 'body.mp4'\nfile 'arrival.mp4'\n" > "$work/end.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$work/end.txt" -c copy -movflags +faststart "$work/film-forward.mp4"
bash scripts/repair-intro.sh "$work" media
