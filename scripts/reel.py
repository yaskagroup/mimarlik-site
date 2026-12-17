"""Master the Full HD tour. Requires ffmpeg and a 60 fps restoration of the original.
uv run --with opencv-python-headless --with scipy scripts/reel.py path/to/restoration.mp4 --shots path/to/Cine
"""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import cv2 as cv
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d

if __package__:
    from .lighting import light
else:
    from lighting import light

cv.setNumThreads(4)
W, H, FPS = 1920, 1080, 60
# The original timing analysis covers the approach up to the whip pan.
# The camera then turns and joins a new pullback from the roofline.
END = 2184


def schedule(movement):
    # Output frames allocated per source frame. Spread out the descent and bedroom turn.
    # Contract the long near-static bathroom stop while keeping the same path.
    knots = [
        0,
        80,
        225,
        355,
        438,
        505,
        596,
        628,
        640,
        652,
        677,
        716,
        752,
        800,
        950,
        1025,
        1082,
        1110,
        1142,
        1166,
        1181,
        1191,
        1215,
        1270,
        1390,
        1515,
        1570,
        1600,
        1660,
        1690,
        1725,
        1770,
        1810,
        1880,
        1995,
        2070,
        2115,
        2140,
        2160,
        2184,
    ]
    cost = [
        1,
        1,
        1,
        1.23,
        1.12,
        0.88,
        1,
        1.06,
        1.48,
        1.68,
        1.34,
        0.95,
        0.64,
        0.86,
        0.94,
        0.66,
        0.9,
        1.38,
        1.95,
        2.25,
        2.16,
        2.34,
        1.48,
        1,
        1,
        0.96,
        0.72,
        0.33,
        0.23,
        0.49,
        0.98,
        1.65,
        1.24,
        1,
        1.17,
        1.09,
        0.96,
        0.81,
        1.1,
        2.25,
    ]
    # Correct alternating short/long camera steps without ironing out the major turns.
    m = np.clip(movement, 0.06, 25)
    raw = m / np.maximum(0.15, gaussian_filter1d(m, 4))
    cadence = np.clip(raw, 0.40, 1.8)
    cadence = 1 + (cadence - 1) * np.clip(gaussian_filter1d(m, 5) / 0.7, 0, 0.97)
    pace = PchipInterpolator(knots, cost)(np.arange(END) + 0.5)
    for start, end in [(625, 653), (1183, 1199)]:
        cadence[start:end] = 1
    pts = np.r_[0, np.cumsum(pace * cadence)]
    return np.interp(
        np.linspace(0, pts[-1], round(pts[-1]) + 1), pts, np.arange(END + 1)
    )


def measure(path):
    cap = cv.VideoCapture(str(path))
    if (int(cap.get(3)), int(cap.get(4))) != (W, H) or abs(
        cap.get(cv.CAP_PROP_FPS) - 60
    ) > 0.01:
        raise ValueError("Expected a 1920x1080 60Hz master")
    result = []
    prev = None
    for f in range(END + 1):
        ok, im = cap.read()
        assert ok, f
        x = cv.cvtColor(
            cv.resize(im, (640, 360), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )
        if prev is not None:
            p = cv.goodFeaturesToTrack(prev, 200, 0.008, 14)
            q, k, e = cv.calcOpticalFlowPyrLK(
                prev, x, p, None, winSize=(21, 21), maxLevel=2
            )
            d = (q - p)[(k.ravel() > 0) & (e.ravel() < 20), 0]
            speed = (
                np.quantile(np.linalg.norm(d, axis=1), 0.80)
                if len(d) > 10
                else result[-1]
                if result
                else 1
            )
            result.append(speed)
        prev = x
    cap.release()
    return np.array(result)


def smooth(a, b, x):
    u = np.clip((x - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def encode(path):
    return subprocess.Popen(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pixel_format",
            "bgr24",
            "-video_size",
            "1920x1080",
            "-framerate",
            "60",
            "-i",
            "-",
            "-vf",
            "scale=out_color_matrix=bt709,format=yuv420p",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-c:v",
            "libx264",
            "-threads",
            "5",
            "-preset",
            "veryfast",
            "-crf",
            "16",
            "-maxrate",
            "28M",
            "-bufsize",
            "42M",
            "-g",
            "24",
            "-keyint_min",
            "24",
            "-bf",
            "2",
            "-movflags",
            "+faststart",
            str(path),
        ],
        stdin=subprocess.PIPE,
    )


def finish(p):
    p.stdin.close()
    if p.wait():
        raise RuntimeError("Video encoding failed")


# Interpolate along local motion rather than double-exposing moving edges.
grid = np.dstack(
    np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
)
dis = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_FAST)


def motion(a, b):
    def small(im):
        return cv.cvtColor(
            cv.resize(im, (960, 540), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )

    first, second = small(a), small(b)
    field = dis.calc(first, second, None)
    return cv.resize(cv.GaussianBlur(field, (7, 7), 1.6) * 2, (W, H))


def between(a, b, field, k):
    def warp(img, d):
        return cv.remap(
            img,
            cv.addWeighted(grid, 1, field, d, 0),
            None,
            cv.INTER_LINEAR,
            borderMode=cv.BORDER_REPLICATE,
        )

    left = warp(a, -k)
    right = warp(b, 1 - k)
    return cv.addWeighted(left, 1 - k, right, k, 0)


# Keep the same furnishings throughout. The original edit switches into a
# dark blue studio; bring that backdrop into the stone tones of the terrace,
# then let it meet the ceiling before the camera passes through the wall.
def grade(im, f):
    if 602 < f < 1207:
        studio = smooth(605, 657, f) * (1 - smooth(1166, 1206, f))
        b, g, r = cv.split(im)
        # Reduce magenta in the exposed white plaster, hold the garden greens.
        b = cv.convertScaleAbs(b, alpha=1 - 0.055 * studio)
        g = cv.convertScaleAbs(g, alpha=1 + 0.016 * studio)
        r = cv.convertScaleAbs(r, alpha=1 - 0.014 * studio)
        im = cv.merge([b, g, r])
        if 625 < f < 1197:
            blend = smooth(618, 646, f) * (1 - smooth(1181, 1197, f))
            # A soft chroma matte keeps the glazing and the dark railings.
            chroma = cv.subtract(b, r)
            weight = (smooth(7, 22, np.arange(256)) * blend).astype(np.float32)
            mask = cv.GaussianBlur(cv.LUT(chroma, weight), (7, 7), 1.45)
            # Maintain the incoming luminance of the sky and roll it up into the ceiling.
            lift = 52 + 44 * (1 - smooth(639, 744, f)) + 58 * smooth(1086, 1186, f)
            bg = cv.repeat(
                np.linspace(lift + 26, lift, H, dtype=np.uint8).reshape(H, 1), 1, W
            )
            im = cv.blendLinear(
                im, cv.merge([cv.subtract(bg, 4), bg, cv.add(bg, 4)]), 1 - mask, mask
            )
    # Modest contrast in the middle frequencies for wood, foliage and plaster.
    return cv.addWeighted(im, 1.19, cv.GaussianBlur(im, (7, 7), 1.32), -0.19, 0)


# The generated camera paths are conditioned on the two endpoint frames
# of each take. Re-sample to the site clock using optical flow in both
# directions. Do not use the old dissolve frames anywhere in the new take.
def insert(path, start, end, duration):
    source = cv.VideoCapture(str(path))
    if not source.isOpened():
        raise FileNotFoundError(path)
    frames = []
    while True:
        ok, frame = source.read()
        if not ok:
            break
        if frame.shape != (H, W, 3):
            raise ValueError("Expected 1080p")
        frames.append(frame)
    source.release()
    if len(frames) < 2:
        raise ValueError("Incomplete take")
    aerial = end is None
    if aerial:
        # The first half of move-3 has a baked-in dissolve. Use only the
        # clean, continuous flight in reverse, starting at our measured key.
        if len(frames) != 97:
            raise ValueError("Unexpected aerial take")
        frames = frames[:54:-1]
    refs = [
        cv.imread(str(path.parent / f"key-{k}.png"))
        for k in ([start] if aerial else [start, end])
    ]

    # The video generator slightly resizes and offsets its input images.
    # Register both ends before interpolation so the camera does not jump
    # into or out of the shot when the master frame replaces a keyframe.
    def registration(ref, image):
        if ref is None:
            raise ValueError(f"Missing reference for {path}")
        a, b = (cv.cvtColor(im, cv.COLOR_BGR2GRAY) for im in (ref, image))
        p = cv.goodFeaturesToTrack(a, 1500, 0.005, 18)
        q, ok, error = cv.calcOpticalFlowPyrLK(a, b, p, None, winSize=(31, 31))
        good = (ok == 1) & (error < 18)
        matrix, mask = cv.estimateAffine2D(p[good], q[good], ransacReprojThreshold=2)
        if matrix is None or mask.sum() < 50:
            raise ValueError(f"Camera does not match {path}")
        return matrix

    first = registration(refs[0], frames[0])
    last = first if aerial else registration(refs[-1], frames[-1])
    for i, image in enumerate(frames):
        fraction = i / (len(frames) - 1)
        matrix = first * (1 - fraction) + last * fraction
        frames[i] = cv.warpAffine(
            image,
            matrix,
            (W, H),
            flags=cv.INTER_CUBIC | cv.WARP_INVERSE_MAP,
            borderMode=cv.BORDER_REFLECT_101,
        )
    # Prevent an encoding/levels pulse at the boundaries. Correct only
    # low-frequency colour differences, and only near each endpoint.
    for side, ref in enumerate(refs):
        index = 0 if side == 0 else -1
        difference = cv.resize(
            ref.astype(np.float32) - frames[index],
            (32, 18),
            interpolation=cv.INTER_AREA,
        )
        shift = cv.resize(
            np.clip(difference, -10, 10), (W, H), interpolation=cv.INTER_CUBIC
        )
        for n in range(9):
            i = n if side == 0 else -1 - n
            frames[i] = np.clip(
                frames[i] + shift * (1 - smooth(0, 9, n)), 0, 255
            ).astype(np.uint8)
        frames[index] = ref

    if start == 372:
        # Two nearly identical opening samples in the terrace generation.
        del frames[1]

    def gray(im):
        return cv.cvtColor(
            cv.resize(im, (960, 540), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )

    estimator = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)

    # Project a pair of flow fields back to the intermediate pixel grid.
    # A single forward field produces doubled edges at window frames.
    def field(a, b):
        f = estimator.calc(a, b, None)
        return cv.resize(f * 2, (W, H), interpolation=cv.INTER_LINEAR)

    def pull(im, f, k):
        coords = cv.addWeighted(grid, 1, f, -k, 0)
        aligned = cv.remap(
            f, coords, None, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE
        )
        return cv.remap(
            im,
            cv.addWeighted(grid, 1, aligned, -k, 0),
            None,
            cv.INTER_CUBIC,
            borderMode=cv.BORDER_REPLICATE,
        )

    # Some 24 fps generations skip a motion sample every 24 frames.
    # Derive time from the actual visual displacement rather than the codec alone.
    motion_steps = []
    old = None
    for frame in frames:
        image = gray(frame)
        if old is not None:
            p = cv.goodFeaturesToTrack(old, 240, 0.01, 18)
            q, status, error = cv.calcOpticalFlowPyrLK(old, image, p, None)
            valid = (status.ravel() > 0) & (error.ravel() < 25)
            speeds = np.linalg.norm(q - p, axis=-1).ravel()[valid]
            motion_steps.append(np.quantile(speeds, 0.7) if len(speeds) > 15 else 1)
        old = image
    from scipy.ndimage import median_filter

    speeds = np.maximum(motion_steps, 0.05)
    # Repeated input frames must not be allocated a minimum duration.
    # Ignore them before building the interpolation clock. Keep the exact
    # reference frame at either end even if the camera is settling.
    if start == 372:
        keep = speeds > median_filter(speeds, 9, mode="nearest") * 0.16
        keep[-1] = True
        frames = [frames[0]] + [f for f, valid in zip(frames[1:], keep) if valid]
        speeds = speeds[keep]
    normal = median_filter(speeds, 5, mode="nearest")
    cadence = np.clip(speeds / normal, 0.55, 2.25)
    # Ease out of the overhead dolly and accelerate smoothly towards the
    # next move instead of freezing when the final keyframe settles.
    weight = (normal / np.mean(normal)) ** 0.38
    weight = gaussian_filter1d(weight, 4)
    weight[:10] *= np.linspace(
        0.54 if start in [578, 1156] else 1.15 if aerial else 0.88, 1, 10
    )
    pts = np.r_[0, np.cumsum(weight * cadence)]
    clock = np.arange(duration + 1, dtype=float)
    # The approach to the lounge ends in a change of camera direction.
    # Let the dolly settle before the pan starts.
    if aerial:
        # Match the incoming orbital speed. A second ease-in here made the
        # camera almost stop at the join and accelerate again a moment later.
        x = clock / duration
        clock = duration * (1.40 * x - 0.16 * x * x - 0.24 * x * x * x)
        ease_camera(clock, 0, 1, 42, 0.27)
    else:
        # At the railing the camera reverses its lateral direction to rise.
        if start == 578:
            ease_camera(clock, 0, 1, 36, 0.82)
        ease_camera(clock, duration, -1, 32, {2370: 1.0, 372: 0.91, 578: 0.45, 1156: 0.65, 2340: 0.1, 1010: 0.72, 1860: 0.48}[start])
    sample = np.interp(clock * pts[-1] / duration, pts, np.arange(len(frames)))
    last = -1
    for t in sample:
        i = int(t)
        k = t - i
        if k < 0.015:
            yield frames[i]
            continue
        if k > 0.985:
            yield frames[i + 1]
            continue
        if last != i:
            a, b = gray(frames[i]), gray(frames[i + 1])
            ab, ba = field(a, b), field(b, a)
            last = i
        A = pull(frames[i], ab, k)
        B = pull(frames[i + 1], ba, 1 - k)
        yield cv.addWeighted(A, 1 - k, B, k, 0)


def ease_camera(clock, anchor, direction, span, amount):
    # Smooth, monotone local time adjustment. Exact position at the join,
    # unit playback rate and zero acceleration at the outer boundary.
    distance = np.arange(span + 1, dtype=float)
    keys = anchor + direction * distance.astype(int)
    offset = distance * (1 - amount * (1 - distance / span) ** 3)
    clock[keys] = np.interp(offset, distance, clock[keys])


def orbit(master, duration):
    # Preserve the continuous 1080p orbit in the master, unifying its cadence.
    cap = cv.VideoCapture(str(master))
    cap.set(cv.CAP_PROP_POS_FRAMES, 2169)
    motion = []
    old = None
    for f in range(2169, 2491):
        ok, frame = cap.read()
        if not ok:
            raise ValueError(f"Missing frame {f}")
        small = cv.cvtColor(
            cv.resize(frame, (480, 270), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )
        if old is not None:
            motion.append(np.mean(cv.absdiff(old, small)))
        old = small
    cap.release()
    d = np.asarray(motion)
    baseline = gaussian_filter1d(d, 6)
    step = np.clip(d / np.maximum(1, baseline), 0.45, 1.55) * np.clip(
        (baseline / 7) ** 0.78, 0.32, 1.85
    )
    pts = np.r_[0, np.cumsum(step)]
    return np.interp(np.linspace(0, pts[-1], duration + 1), pts, np.arange(2169, 2491))


def edit(base, shots, master):
    # First two takes share the railing key. Emit that image only once.
    cuts = [
        (372, 578, 264, "move-2.mp4", 372, 578),
        (578, 784, 240, "move-1.mp4", 578, 784),
        (1156, 1310, 240, "move-0.mp4", 1156, 1310),
        (2592, 2593, 234, "move-3.mp4", 2490, None),
    ]
    # Frame 2232 of the original cut is at 2169.012 on the master.
    # After the key at 2490 only the chapter clock advances.
    base = np.r_[base[:2233], orbit(master, 360)[1:], 2682.0]
    ease_camera(base, 372, -1, 45, 0.45)
    ease_camera(base, 784, 1, 34, 0.38)
    ease_camera(base, 1156, -1, 40, 0.28)
    ease_camera(base, 1310, 1, 60, 0.93)
    first = 0
    for a, b, duration, name, key_in, key_out in cuts:
        for t in base[first:a]:
            yield t, None
        take = insert(shots / name, key_in, key_out, duration)
        for t, frame in zip(
            np.linspace(base[a], base[b], duration + 1), take, strict=True
        ):
            if first <= a or t > base[a]:
                yield t, frame
        first = b + 1
    for t in base[first:]:
        yield t, None


def render(master, cache, output, shots):
    if not cache.exists():
        np.save(cache, measure(master))
    base = schedule(np.load(cache))
    times = []
    if len(base) != 2260:
        raise ValueError("Master does not match the reference keys")
    output.mkdir(exist_ok=True, parents=True)
    cap = cv.VideoCapture(str(master))
    # Retain uncompressed frames until both directions have been encoded.
    with tempfile.TemporaryFile() as buf:
        forward = encode(output / "walk-1080.mp4")
        idx = -1
        b = None
        for j, (t, shot) in enumerate(edit(base, shots, master)):
            times.append(t)
            while idx <= int(t) and (shot is None or t <= 2490):
                ok, frame = cap.read()
                assert ok, idx
                idx += 1
                # Interior frames fully replaced by new footage are never displayed.
                a, b = (
                    b,
                    (frame if shot is not None and idx < int(t) else grade(frame, idx)),
                )
                flow = None
            k = t - idx + 1
            if shot is not None:
                frame = shot
            elif k < 0.012:
                frame = a
            elif k > 0.988:
                frame = b
            else:
                if flow is None:
                    flow = motion(a, b)
                frame = between(a, b, flow, k)
            # Keep the source pair pristine for optical flow on subsequent frames.
            frame = light(frame.copy(), j)
            if j == 0:
                cv.imwrite(
                    str(output / "arrival.webp"), frame, [cv.IMWRITE_WEBP_QUALITY, 96]
                )
            buf.write(frame)
            forward.stdin.write(frame)
            if j % 300 == 0:
                print("render", j, round(t), flush=True)
        finish(forward)
        cap.release()
        reverse = encode(output / "walk-1080-reverse.mp4")
        for j in reversed(range(len(times))):
            buf.seek(j * W * H * 3)
            reverse.stdin.write(buf.read(W * H * 3))
        finish(reverse)
    (output / "timing.json").write_text(
        json.dumps(np.round(times, 4).tolist(), separators=(",", ":"))
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("master", type=Path)
    parser.add_argument("--output", type=Path, default=Path("media"))
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    render(args.master, args.master.with_suffix(".motion.npy"), args.output, args.shots)
