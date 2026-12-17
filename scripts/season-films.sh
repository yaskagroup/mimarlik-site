#!/usr/bin/env bash
# Make a streamable version and matching first-frame cover from each master.
# Usage: bash scripts/season-films.sh /path/to/{spring,summer,...}.mp4
set -euo pipefail
dest=media/seasons
tmp=$(mktemp -d)
cover=$tmp/cover.png
trap 'rm "$cover"; if [ -f "$tmp/evening" ]; then rm "$tmp/evening"; fi; rmdir "$tmp"' EXIT
mkdir -p "$dest"
for master in "$@"; do
  name=$(basename "$master" .mp4)
  case "$name" in spring|summer|autumn|winter|evening) ;; *) exit 2 ;; esac
  movie="$dest/$name.mp4"
  encode=(-c:v libx264 -threads 4 -preset medium -pix_fmt yuv420p -crf 16
          -g 48 -maxrate 12M -bufsize 12M -movflags +faststart)
  if [[ "$name" == evening ]]; then
    c++ -O3 -std=c++17 scripts/evening.cpp -o "$tmp/evening"
    ffmpeg -nostdin -v error -threads 3 -filter_threads 2 -i "$master" -f rawvideo -pix_fmt rgb24 - |
      "$tmp/evening" |
      ffmpeg -nostdin -v error -threads 2 -filter_threads 2 -f rawvideo -s 1920x1080 \
        -pix_fmt rgb24 -r 24 -i - -vf scale=out_color_matrix=bt709 -colorspace bt709 "${encode[@]}" -y "$movie"
  else
    ffmpeg -nostdin -v error -threads 3 -i "$master" -map 0:v:0 -an "${encode[@]}" -y "$movie"
  fi
  ffmpeg -nostdin -v error -threads 2 -i "$movie" -frames:v 1 -y "$cover"
  cwebp -quiet -q 90 -sharp_yuv "$cover" -o "$dest/$name.webp"
done
