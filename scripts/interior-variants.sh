#!/bin/sh
# Keep the lawn out of upstairs dining shots and elevated windows out of
# ground-floor bedrooms. Static framing throughout each four-second clip.
set -eu
cd "$(dirname "$0")/../media/rooms"
frame_room() {
  ffmpeg -v error -y -i "$1.mp4" -an -vf "crop=$3,scale=1920:1080:flags=lanczos" \
    -c:v libx264 -crf 16 -preset fast -movflags +faststart "$2.mp4"
  ffmpeg -v error -y -i "$2.mp4" -frames:v 1 -c:v png -f image2pipe - | magick png:- -quality 90 "$2.webp"
}
frame_room room-dining dining-upper 1536:864:0:164
frame_room project-bed bed-ground 1344:756:0:140
