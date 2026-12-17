#!/bin/bash
# Keep only the uninterrupted exterior. Mirror the camera path in the
# bitstream so even the return to the street needs no seek or second load.
set -eu
ffmpeg -y -loglevel error -threads 3 -i media/walk-1080.mp4 \
 -filter_complex "[0:v]trim=end_frame=600,split=2[out][back];[out]setpts=N/(60*TB)[a];[back]reverse,setpts=N/(60*TB)[b];[a][b]concat=n=2:v=1:a=0[v]" \
 -map '[v]' -r 60 -frames:v 1200 -an -c:v libx264 -threads 5 -preset fast -crf 15 -g 20 -pix_fmt yuv420p -movflags +faststart media/project.mp4
