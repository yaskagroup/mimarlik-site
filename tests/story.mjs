import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  globalTime,
  localTime,
  streamAt,
  duration,
  closing,
} from "../src/timeline.js";
const path = "media/project.mp4";
const [stream] = JSON.parse(
  execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_streams",
    "-of",
    "json",
    path,
  ]),
).streams;
assert.deepEqual(
  [stream.width, stream.height, stream.r_frame_rate, Number(stream.nb_frames)],
  [1920, 1080, "60/1", 1200],
);
assert.equal(duration, (stream.nb_frames - 1) / 60);
assert.equal(closing, duration / 2);
for (let frame = 0; frame < stream.nb_frames; frame++) {
  const time = frame / 60;
  for (const sign of [1, -1]) {
    const part = streamAt(time, sign);
    assert.equal(part.reverse, sign === -1);
    const local = localTime(time, part);
    assert.equal(Math.round(local * 60), sign === 1 ? frame : 1199 - frame);
    assert(Math.abs(globalTime(local, part) - time) < 1e-9);
  }
}
// Every frame must be the corresponding exterior frame in the camera master.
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
    { maxBuffer: 4000000 },
  );
const frames = decode(path, 1200),
  original = decode("media/walk-1080.mp4", 600),
  size = 64 * 36;
assert.equal(frames.length, size * 1200);
for (let f = 0; f < 1200; f++) {
  let diff = 0;
  const index = Math.min(f, 1199 - f);
  for (let i = 0; i < size; i++)
    diff += Math.abs(frames[f * size + i] - original[index * size + i]);
  assert(diff / size < 2, "Unexpected content at frame " + f);
}
console.log("All 1200 frames follow the exterior master, forward and back.");
