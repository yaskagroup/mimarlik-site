"""Corrections for the forward + reverse 3849ebe 60 Hz films."""

from pathlib import Path
import subprocess as sp
import sys
import cv2 as cv
import numpy as np

from garden_motion import conform

cv.setNumThreads(3)
X, Y = np.meshgrid(np.arange(480, dtype=np.float32), np.arange(1024, dtype=np.float32))


def smooth(v):
    v = np.clip(v, 0.0, 1.0)
    return v * v * (3 - 2 * v)


def wall(image, i):
    # Track the outer jamb at the skirting line and extend the existing
    # plaster from the right, in wall coordinates. Keep the table and lamp.
    x = np.interp(
        i,
        np.arange(16, 125, 4),
        [
            -40,
            12,
            75,
            132,
            177,
            208,
            238,
            259,
            274,
            290,
            305,
            320,
            329,
            335,
            328,
            312,
            299,
            280,
            260,
            237,
            217,
            192,
            165,
            129,
            90,
            40,
            -14,
            -65,
        ],
    )
    if x < -25:
        return
    slope = np.interp(
        i,
        [16, 32, 48, 68, 84, 104, 124],
        [0.194, 0.14, 0.101, 0.086, 0.092, 0.11, 0.14],
    )
    edge = x + slope * (Y - 830)
    # Fit the lower skirting edge from unoccluded floor next to the fridge.
    start = int(max(x + 46, 130))
    gray = cv.cvtColor(image[:1000, :600], cv.COLOR_BGR2GRAY).astype("float32")
    xs = np.arange(start, 595)
    prior = np.interp(
        i, [16, 24, 36, 48, 68, 84, 104, 124], [962, 962, 946, 937, 927, 927, 931, 938]
    )
    pitch = np.interp(
        i, [16, 32, 52, 68, 96, 124], [0.38, 0.325, 0.27, 0.25, 0.27, 0.3]
    )
    idx = np.rint(prior - pitch * xs).astype("int32") + np.arange(-19, 20)[:, None]
    score = gray[idx - 3, xs] - gray[idx + 3, xs]
    ok = score.max(axis=0) > 38
    ys = idx[score.argmax(axis=0), np.arange(len(xs))]
    if ok.sum() > 50:
        a, b = np.polyfit(xs[ok], ys[ok], 1)
        if abs(a + pitch) < 0.04 and abs(b - prior) < 21:
            pitch, prior = -a, b
    base = prior - X * pitch
    alpha = (
        smooth((edge + 64 - X) / 47)
        * smooth((Y - 92) / 24)
        * smooth((base + 13 - Y) / 8)
    )
    sample = np.maximum(X, x + 95 + (X - x) * 0.15)
    # Do not pull the pendant or the electrical outlet into the patch.
    sample = np.maximum(sample, edge + 120)
    high = smooth((305 - Y) / 65)
    sample = sample * (1 - high) + (edge + 44 + 0.05 * X) * high
    # Above the top rail the wall continues uninterrupted beneath the pendant.
    shift = (sample - X) * pitch * smooth((Y - 580) / 190)
    patch = cv.remap(
        image,
        sample.astype("float32"),
        (np.maximum(Y, 229) - shift).astype("float32"),
        cv.INTER_LINEAR,
        borderMode=cv.BORDER_REPLICATE,
    )
    # Carry the illumination smoothly into the existing wall above the jamb.
    top = image[87:94, :480].mean(axis=0, dtype=np.float32)
    top[top[:, 1] > 182] = [138, 147, 153]
    _, lab = cv.connectedComponents((gray[:260, :480] > 195).astype("uint8"))
    lamp = np.unique(lab[0])
    lamp = lamp[lamp != 0]
    if lamp.size:
        keep = cv.dilate(
            np.isin(lab, lamp).astype("float32"), np.ones((9, 9), np.uint8)
        )
        alpha[:260] *= 1 - cv.GaussianBlur(keep, (7, 7), 1.0)
    weight = smooth((Y - 99) / 146)[:, :, None]
    patch[:245] = np.rint(top * (1 - weight[:245]) + patch[:245] * weight[:245])
    # Extrapolate low-frequency wall illumination across the filled area.
    diffuse = cv.blur(patch, (9, 3))
    fix = diffuse.astype("float32") - (sample - X)[:, :, None] * 0.003
    area = image[:1024, :480]
    area[:] = np.clip(area + (fix - area) * alpha[:, :, None] + 0.5, 0, 255)


W, H = 1920, 1080


def extract(video, t, n):
    with sp.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-threads",
            "2",
            "-ss",
            str(t),
            "-i",
            video,
            "-frames:v",
            str(n),
            "-vf",
            "scale=in_color_matrix=bt709",
            "-pix_fmt",
            "bgr24",
            "-f",
            "rawvideo",
            "-",
        ],
        stdout=sp.PIPE,
    ) as proc:
        for _ in range(n):
            yield np.frombuffer(proc.stdout.read(W * H * 3), np.uint8).reshape(H, W, 3)
    assert proc.returncode == 0


def surroundings(clip):
    # Keep the terrace exit moving at the incoming rate. Slow the ascent as
    # the street becomes visible, then settle back on the exact selection view.
    # 264 original intervals and 270 extra ones (4.5 seconds at 60 fps).
    gray = [
        cv.cvtColor(
            cv.resize(a, (640, 360), interpolation=cv.INTER_AREA), cv.COLOR_BGR2GRAY
        )
        for a in clip
    ]
    rate = 1 - smooth((np.arange(534) - 62) / 88)
    rate += (264 - rate.sum()) / (534 - rate.sum()) * (1 - rate)
    times = np.r_[0, np.cumsum(rate)]
    times[-1] = 264
    for j, frame in enumerate(conform(clip, gray, times)):
        # Follow the actual road along the right edge from the terrace.
        # No added architecture. The last frame must match the SVG hit areas.
        pan = smooth((j - 48) / 192) * smooth((534 - j) / 190)
        if pan > 0:
            size = 1 / (1 + 0.49 * pan)
            tx = W * (1 - size)
            ty = H * (1 - size) * (0.55 + 0.39 * smooth((j - 100) / 190))
            frame = cv.warpAffine(
                frame,
                np.float32([[size, 0, tx], [0, size, ty]]),
                (W, H),
                flags=cv.WARP_INVERSE_MAP | cv.INTER_CUBIC,
                borderMode=cv.BORDER_REPLICATE,
            )
            # Open the shaded tarmac without clipping the sunlit facade.
            tone = np.interp(
                np.arange(256), [0, 35, 80, 135, 220, 255], [0, 46, 94, 143, 220, 255]
            )
            frame = cv.LUT(
                frame, np.rint((1 - pan) * np.arange(256) + pan * tone).astype("uint8")
            )
            frame = cv.addWeighted(
                frame,
                1 + 0.24 * pan,
                cv.GaussianBlur(frame, (5, 5), 1.3),
                -0.24 * pan,
                0,
            )
        yield frame


def make(video, folder):
    with (folder / "kitchen.raw").open("wb") as out:
        for j, frame in enumerate(extract(video, 49.1, 168)):
            image = frame.copy()
            if 16 <= j - 18 <= 124:
                wall(image, j - 18)
            out.write(image)
    print("Kitchen completed", flush=True)
    with (folder / "street.raw").open("wb") as out:
        for j, frame in enumerate(surroundings(list(extract(video, 73.1, 265)))):
            out.write(frame)
            if j % 120 == 0:
                print(j, flush=True)


if __name__ == "__main__":
    make(Path(sys.argv[1]), Path(sys.argv[2]))
