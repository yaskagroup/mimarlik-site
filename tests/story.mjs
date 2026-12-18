import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  globalTime,
  localTime,
  streamAt,
  mainDuration as duration,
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
    [1280, 720, "24/1", 1231],
  );
  assert.equal(duration, (stream.nb_frames - 1) / 24);
  assert(
    Math.abs(Number(stream.duration) * 24 - Number(stream.nb_frames)) < 0.01,
    "Discontinuous timestamps in " + url,
  );
  assert.equal(closing, 70);
  for (let frame = 0; frame < stream.nb_frames; frame++) {
    const time = frame / 24;
    for (const sign of [1, -1]) {
      const part = streamAt(time, sign, duration);
      assert.equal(part.reverse, sign === -1);
      const local = localTime(time, part);
      assert.equal(Math.round(local * 24), sign === 1 ? frame : 1230 - frame);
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
const frames = decode(path, 1231),
  original = decode(reverse, 1231),
  size = 64 * 36;
assert.equal(frames.length, size * 1231);
for (let f = 0; f < 1231; f++) {
  let diff = 0;
  const index = 1230 - f;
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
// Check both sides of every join: bridge, original approach, exit and winter rise.
// The retimed entry (scripts/retime_entry.py) is one eased move from the
// opening flight into the living room: no step may jump past its neighbours.
for (let f = 44; f < 241; f++) {
  const around = Math.max(change(f - 2, f - 1), change(f + 1, f + 2));
  assert(change(f, f + 1) < 1.6 * around + 2, "Jump at bridge frame " + f);
}
for (const f of [44, 811, 931, 1038, 1182]) {
  console.log(f, change(f - 1, f), change(f, f + 1));
  assert(change(f - 1, f) < 12, "Jump entering shot " + f);
  assert(change(f, f + 1) < 12, "Jump leaving shot " + f);
}
for (let f = 0; f + 24 < 1231; f += 12) {
  assert(change(f, f + 24) > 1, "Static shot at frame " + f);
}
console.log("All 1231 frames match forward and back.");
