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
assert.equal(interiors - join, 10);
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
    [1920, 1080, "60/1", 5431],
  );
  assert.equal(duration, (stream.nb_frames - 1) / 60);
  assert(
    Math.abs(Number(stream.duration) * 60 - Number(stream.nb_frames)) < 0.01,
    "Discontinuous timestamps in " + url,
  );
  assert.equal(closing, 70);
  for (let frame = 0; frame < stream.nb_frames; frame++) {
    const time = frame / 60;
    for (const sign of [1, -1]) {
      const part = streamAt(time, sign);
      assert.equal(part.reverse, sign === -1);
      const local = localTime(time, part);
      assert.equal(Math.round(local * 60), sign === 1 ? frame : 5430 - frame);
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
const frames = decode(path, 5431),
  original = decode(reverse, 5431),
  size = 64 * 36;
assert.equal(frames.length, size * 5431);
for (let f = 0; f < 5431; f++) {
  let diff = 0;
  const index = 5430 - f;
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
// Check both sides of the window approaches, indoor joins and street return.
for (const f of [
  2370, 2670, 2820, 2970, 3068, 3248, 3345, 3525, 3623, 3803, 3900, 4725,
]) {
  assert(change(f - 1, f) < 8, "Jump entering shot " + f);
  assert(change(f, f + 1) < 8, "Jump leaving shot " + f);
  assert(change(f, f + 60) > 1, "Frozen room " + f);
}
const streetStart = 4725;
const turn = 5223;
for (let i = streetStart; i + 60 <= turn; i += 60)
  assert(change(i, i + 60) > 5, "Static street view at frame " + i);
assert(change(streetStart - 1, streetStart) < 6);
assert(change(turn - 1, turn) < 1 && change(turn, turn + 1) < 1);
console.log(
  "All 5431 frames match across the exterior and indoor shots, forward and back.",
);
