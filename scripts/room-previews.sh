#!/usr/bin/env bash
# Generate the contact sheet from the final, graded movies for each floor.
set -euo pipefail
dest=${PREVIEW_OUTPUT:-media/source/previews}
mkdir -p "$dest"
tmp=$(mktemp -d)
trap 'rm "$tmp/frame.png"; rmdir "$tmp"' EXIT
for movie in "$@"; do
  name=$(basename "$movie" .mp4)
  # Some windows enter late in the shot or move out of frame.
  case "$name" in
    11-dining-*) at=3.6 ;;
    21-bath-*) at=0.25 ;;
    22-bed2-*|03-bed2-*) at=2.65 ;;
    *) at=1.68 ;;
  esac
  ffmpeg -v error -nostdin -y -threads 2 -filter_threads 1 -ss "$at" -i "$movie" \
    -frames:v 1 -vf scale=720:405:flags=lanczos "$tmp/frame.png"
  cwebp -quiet -q 94 -sharp_yuv "$tmp/frame.png" -o "$dest/$name.webp"
done
