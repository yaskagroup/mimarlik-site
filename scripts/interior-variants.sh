#!/bin/sh
# Static framing for the lower bedroom and upper balcony. Keep the terrace
# dining camera isolated to the roof, including its alternate angle.
set -eu
cd "$(dirname "$0")/../media/rooms"
frame_room() {
  ffmpeg -v error -y -ss "$4" -i "$1.mp4" -frames:v 240 -an -vf "crop=$3,scale=1920:1080:flags=lanczos" \
    -c:v libx264 -crf 16 -preset fast -movflags +faststart "$2.mp4"
  ffmpeg -v error -y -i "$2.mp4" -frames:v 1 -c:v png -f image2pipe - | magick png:- -quality 90 "$2.webp"
}
frame_room project-bed bed-ground 1344:756:0:140 0
frame_room room-balcony balcony-og2 1536:864:342:0 0
frame_room ../sections/tour dining-dg 1920:1080:0:0 29.6
