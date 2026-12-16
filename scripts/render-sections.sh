#!/usr/bin/env bash
# Run from the repository root. Each floor reuses the previous mesh's disk space.
set -eu
mkdir -p /tmp/yaska-film media/sections
blender="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
./node_modules/.bin/esbuild scripts/section-mesh.mjs --bundle --platform=node --outfile=/tmp/yaska-film/export.cjs
for id in 28 27 30 29; do
  node /tmp/yaska-film/export.cjs "$id"
  nice -n 8 "$blender" --factory-startup -b -t 6 --python-exit-code 1 -P scripts/layers.py -- "$id" 1440 >"/tmp/yaska-film/$id.log" 2>&1
  magick "/tmp/yaska-film/slice$id.png" -trim +repage -quality 94 "media/sections/$id.webp"
done
