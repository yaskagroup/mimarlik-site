import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  globalTime,
  localTime,
  streamAt,
  duration,
  closing,
  join,
  interiors,
} from "../src/timeline.js";
assert.equal(join, 39.5);
assert.equal(interiors - join, 5);
const path = "media/film-forward.mp4",
  reverse = "media/film-back.mp4";
for (const url of [path, reverse]) {
  const [stream] = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      url,
    ]),
  ).streams;
  assert.deepEqual(
    [
      stream.width,
      stream.height,
      stream.r_frame_rate,
      Number(stream.nb_frames),
    ],
    [1920, 1080, "60/1", 5311],
  );
  assert.equal(duration, (stream.nb_frames - 1) / 60);
  assert.equal(closing, 66.1);
  for (let frame = 0; frame < stream.nb_frames; frame++) {
    const time = frame / 60;
    for (const sign of [1, -1]) {
      const part = streamAt(time, sign);
      assert.equal(part.reverse, sign === -1);
      const local = localTime(time, part);
      assert.equal(Math.round(local * 60), sign === 1 ? frame : 5310 - frame);
      assert(Math.abs(globalTime(local, part) - time) < 1e-9);
    }
  }
}
// Reversing direction must preserve the exact shot and frame.
// Comparing small gray frames permits minor differences due to AVC encoding.
const decode = (url, n) =>
  execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-threads",
      "3",
      "-i",
      url,
      "-frames:v",
      String(n),
      "-vf",
      "scale=64:36:flags=area,format=gray",
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 14000000 },
  );
const frames = decode(path, 5311),
  original = decode(reverse, 5311),
  size = 64 * 36;
assert.equal(frames.length, size * 5311);
for (let f = 0; f < 5311; f++) {
  let diff = 0;
  const index = 5310 - f;
  for (let i = 0; i < size; i++)
    diff += Math.abs(frames[f * size + i] - original[index * size + i]);
  assert(diff / size < 2, "Unexpected content at frame " + f);
}
// Check for frozen seconds, a hard cut at either match frame, or an
// abrupt reversal as the street shot hands off to the return flight.
function change(a, b) {
  let sum = 0;
  for (let i = 0; i < size; i++)
    sum += Math.abs(frames[a * size + i] - frames[b * size + i]);
  return sum / size;
}
const streetStart = 4623;
const turn = streetStart + 8 * 60;
for (let i = streetStart; i < turn; i += 60)
  assert(change(i, i + 60) > 5, "Static street view at frame " + i);
assert(change(streetStart - 1, streetStart) < 6);
assert(change(turn - 1, turn) < 1 && change(turn, turn + 1) < 1);
console.log(
  "All 5311 frames match across the exterior and indoor shots, forward and back.",
);
