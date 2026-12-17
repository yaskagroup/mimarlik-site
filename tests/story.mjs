import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  globalTime,
  localTime,
  streamAt,
  duration,
  closing,
} from "../src/timeline.js";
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
    [1920, 1080, "60/1", 4297],
  );
  assert.equal(duration, (stream.nb_frames - 1) / 60);
  assert.equal(closing, 60.2);
  for (let frame = 0; frame < stream.nb_frames; frame++) {
    const time = frame / 60;
    for (const sign of [1, -1]) {
      const part = streamAt(time, sign);
      assert.equal(part.reverse, sign === -1);
      const local = localTime(time, part);
      assert.equal(Math.round(local * 60), sign === 1 ? frame : 4296 - frame);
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
const frames = decode(path, 4297),
  original = decode(reverse, 4297),
  size = 64 * 36;
assert.equal(frames.length, size * 4297);
for (let f = 0; f < 4297; f++) {
  let diff = 0;
  const index = 4296 - f;
  for (let i = 0; i < size; i++)
    diff += Math.abs(frames[f * size + i] - original[index * size + i]);
  assert(diff / size < 2, "Unexpected content at frame " + f);
}
console.log(
  "All 4297 frames match across the exterior and indoor shots, forward and back.",
);
