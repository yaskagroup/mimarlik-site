cd "$(dirname "$0")"; B=/Applications/Blender.app/Contents/MacOS/Blender
f(){ grep -E --line-buffered "^(PANO|PLAN|TURN|SHOT)|Error|line [0-9]"; }
$B -b fixed.blend -P pano.py -- 3072 40 pano all 2>&1 | f
[ -f plan.png ] || $B -b fixed.blend -P above.py -- plan plan.png 4096 24 2>&1 | f
$B -b fixed.blend -P above.py -- turn turn 1600 28 all 2>&1 | f
$B -b fixed.blend -P film.py -- film 1600 20 4 all 2>&1 | f
echo QUEUE DONE
