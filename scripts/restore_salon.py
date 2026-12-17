"""Restore the Mittelhaus sequences from the e8ffde1 film and 12-living take.

python3 scripts/restore_salon.py INPUT_DIR OUTPUT_DIR
Both film directions are cut on their existing keyframes. Reuse the corrected
forward frames in reverse, without transcoding the rest of the film.
"""
from pathlib import Path
import sys
import tempfile
import subprocess as sp

base, dest = map(Path, sys.argv[1:])
dest.mkdir(exist_ok=True, parents=True)
stride = 1920 * 1080 * 3 // 2
raw = ['-pix_fmt', 'yuv420p', '-f', 'rawvideo']
x264 = ['-c:v', 'libx264', '-threads', '6', '-colorspace', 'bt709']


def ff(*args):
    return ['ffmpeg', '-v', 'error', '-nostdin', '-y', *map(str, args)]


def restore(source, lo, n, result):
    with result.open('wb') as stream, sp.Popen(
        ff('-ss', lo/60, '-i', base/source, '-frames:v', n, *raw, '-'),
        stdout=sp.PIPE
    ) as dec:
        sp.run([work/'restore', str(lo)], stdin=dec.stdout, stdout=stream, check=True)
        if dec.wait() or result.stat().st_size != n*stride:
            raise IOError(source)


def pack(name, start, end):
    parts = [work/f'{i}.mp4' for i in range(3)]
    for ix, pos, size in [(0, 0, start), (2, end, 5431-end)]:
        sp.run(ff('-ss', pos/60, '-i', base/name, '-frames:v', size,
                  '-c', 'copy', parts[ix]), check=True)
    available = 102500000 - sum(p.stat().st_size for p in parts[::2])
    rate = str(available*8*60//(1000*(end-start))) + 'k'
    with (work/'film.yuv').open('rb') as src, sp.Popen(
        ff(*raw, '-s', '1920x1080', '-r', 60, '-i', '-', *x264, '-crf', 15,
           '-preset', 'fast', '-bf', 0, '-g', 24, '-maxrate', rate,
           '-bufsize', rate, '-video_track_timescale', 60000, parts[1]),
        stdin=sp.PIPE
    ) as enc:
        for i in range(start, end):
            frame = i if name == 'film-forward.mp4' else 5430-i
            src.seek((frame-2676)*stride)
            enc.stdin.write(src.read(stride))
        enc.stdin.close()
        if enc.wait():
            raise IOError(name)
    manifest = work/'concat.txt'
    manifest.write_text(''.join(f"file '{p.name}'\n" for p in parts))
    sp.run(ff('-f', 'concat', '-i', manifest, '-c', 'copy', '-movflags',
              '+faststart', dest/name), check=True)
    if (dest/name).stat().st_size >= 100*1024**2:
        raise ValueError(name)


with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    sp.run(['c++', '-std=c++17', '-O3', Path(__file__).with_name('mittelhaus_wall.cpp'),
            '-o', work/'restore'], check=True)
    restore('12-living.mp4', 0, 96, work/'room.yuv')
    sp.run(ff(*raw, '-s', '1920x1080', '-r', 24, '-i', work/'room.yuv', *x264,
              '-crf', 14, '-movflags', '+faststart', dest/'12-living.mp4'), check=True)
    restore('film-forward.mp4', 2676, 492, work/'film.yuv')
    pack('film-forward.mp4', 2676, 3168)
    pack('film-back.mp4', 2271, 2742)
