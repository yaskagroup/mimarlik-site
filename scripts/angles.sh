#!/bin/sh
# Follow the cabinetry and internal hall in the original footage. Keep the
# roof access and terrace outside the frame in the smaller apartments.
set -eu
cd "$(dirname "$0")/../media/rooms"
shot() {
 ffmpeg -loglevel error -y -i "$1.mp4" -an -vf "crop=$3,scale=1920:1080:flags=lanczos" -frames:v 240 -c:v libx264 -threads 5 -crf 16 -preset fast -pix_fmt yuv420p -movflags +faststart "$2.mp4"
 ffmpeg -loglevel error -y -i "$2.mp4" -frames:v 1 -c:v png -f image2pipe - | magick png:- -quality 90 "$2.webp"
}
shot project-kitchen line-eg '1184:666:130+440*sin(n/239*PI/2):212'
shot tour-kitchen line-og1 '1024:576:736-380*n/239:223'
shot project-kitchen line-og2 '1088:612:236+350*sin(n/239*PI/2):305'
shot tour-hall passage-eg '1344:756:540:125'
shot tour-hall passage-og1 '1232:694:508+124*n/239:174'
shot tour-hall passage-og2 '1408:792:510:205'
# Interior vanity angle for the first floor, excluding the ground-level garden.
shot room-bath vanity-og1 '1472:828:380-290*n/239:140'
