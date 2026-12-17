import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { duration } from "../src/timeline.js";

const frames = Math.round(duration * 24) + 1;
const videos = ["forward", "back"].map((direction) => {
  const path = "media/seasons/winter-" + direction + ".mp4";
  const meta = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      path,
    ]),
  );
  const { width, height, r_frame_rate, nb_frames } = meta.streams[0];
  assert.deepEqual(
    [width, height, r_frame_rate, +nb_frames],
    [1920, 1080, "24/1", frames],
  );
  return execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      path,
      "-vf",
      "scale=64:36,format=gray",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 12e6 },
  );
});
const size = 64 * 36;
const diff = (a, i, b, j) => {
  let sum = 0;
  for (let k = 0; k < size; k++)
    sum += Math.abs(a[i * size + k] - b[j * size + k]);
  return sum / size;
};
const [front, back] = videos;
for (let v of videos) assert.equal(v.length, frames * size);
let worst = 0,
  peak = 0,
  time = 0;
for (let i = 0; i < frames; i++) {
  const error = diff(front, i, back, frames - 1 - i);
  worst = Math.max(error, worst);
  assert.ok(error < 6, "Misaligned reverse video at " + i);
  if (i >= 12) assert.ok(diff(front, i, front, i - 12) > 0.25, "Still at " + i);
  if (i > 0) {
    const step = diff(front, i, front, i - 1);
    if (step > peak) {
      peak = step;
      time = i / 24;
    }
  }
}
console.log({ frames, worst, peak, time });
